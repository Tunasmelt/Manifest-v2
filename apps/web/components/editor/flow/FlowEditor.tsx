"use client";

import { useEffect, useRef, useState } from "react";
import type { EditorView } from "@tiptap/pm/view";
import {
  Editor, EditorFloatImage, FLOAT_DRAG_TYPE, NodeSelection, PHOTO_DRAG_TYPE, TextSelection,
  flowDocFromEditor, flowExtensions, keptNodeCount, type JSONContent,
} from "@manifest/editor";
import { blocksToFlow, paginateFlow, type FlowMeasure } from "@manifest/core";
import type { CanvasBlock, FlowDoc, FlowNode, TrayPhoto } from "@manifest/types";
import { canvasFormats } from "@manifest/config/theme";
import { useEditorStore, type SaveStatus, type StorePage } from "@manifest/db/stores/editor";
import { appendDocumentPage, reorderPagePositions, savePageContent } from "@/lib/actions/documents";
import { ImageToolbar, SelectionToolbar } from "./SelectionToolbar";

// FEAT-046: the web flowing page editor. A page with flow content (FEAT-045) is one TipTap editor with the shared
// extensions (packages/editor). Text that grows past the page moves to the next page (REQ-158); a block page opens
// converted by blocksToFlow with an Undo (REQ-160). FlowSession keeps flow pages in the editor store and saves them.

type Result = { updatedAt?: string; error?: string; kind?: string };

/** Server actions the flow editor uses (the editor page passes them). */
export type FlowActions = {
  saveFlow: (documentId: string, pageId: string, flow: FlowDoc, expectedUpdatedAt: string, timeZone?: string) => Promise<Result>;
  trayList: (documentId: string) => Promise<{ photos?: TrayPhoto[]; error?: string }>;
  trayUpload: (formData: FormData) => Promise<{ storagePath?: string; error?: string }>;
  trayRemove: (documentId: string, storagePath: string) => Promise<{ ok?: boolean; error?: string; kind?: string }>;
};

type PageContent = { blocks: CanvasBlock[]; flow?: FlowDoc };
type ConversionUndo = { blocks: CanvasBlock[]; dropped: string[]; edited: boolean };
type ActiveEditor = { pageId: string; insertPhoto: (storagePath: string) => void };

const SAVE_DELAY_MS = 400;
const EMPTY_DOC: FlowDoc = { type: "doc", content: [{ type: "paragraph" }] };
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const contentOf = (page: StorePage | undefined) => page?.content as unknown as PageContent | undefined;
const isLoneEmptyParagraph = (content: readonly FlowNode[]) =>
  content.length === 1 && content[0]!.type === "paragraph" && !content[0]!.content?.length;

/**
 * The flow pages of one open document: their flow content lives in the editor store (replaced, never mutated; block
 * autosave skips pages with flow content), saves are queued one at a time, unsent flow content is kept in session
 * storage, and conversion Undo, page overflow and the photo tray go through here.
 */
export class FlowSession {
  private readonly listeners = new Set<() => void>();
  private version = 0;
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  private queue: Promise<void> = Promise.resolve();
  private readonly appending = new Map<string, Promise<boolean>>();
  private saving = 0;
  private failed = false;
  private readonly conflicts = new Set<string>();
  private readonly drafts = new Map<string, FlowDoc>();
  private readonly undos = new Map<string, ConversionUndo>();
  /** Block pages kept as blocks after Undo; they are not converted again while the document is open. */
  private readonly keptBlocks = new Set<string>();
  private caret: { pageId: string; pos: number } | null = null;
  private active: ActiveEditor | null = null;

  constructor(readonly documentId: string, readonly viewerUid: string, readonly actions: FlowActions) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getVersion = () => this.version;
  private notify() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  private pages() { return useEditorStore.getState().pages; }
  private page(pageId: string) { return this.pages().find((page) => page.id === pageId); }

  /** Replaces one page in the editor store with a new page object (content and fields are never mutated). */
  private replacePage(pageId: string, change: (page: StorePage) => StorePage) {
    const { pages, setPages } = useEditorStore.getState();
    setPages(pages.map((page) => (page.id === pageId ? change(page) : page)));
  }

  flowOf(pageId: string): FlowDoc | undefined { return contentOf(this.page(pageId))?.flow; }

  /** A page that opens in the flow editor: flow content, or blocks not kept by Undo. */
  isFlowPage(page: StorePage | undefined): boolean {
    return !!page && (!!contentOf(page)?.flow || !this.keptBlocks.has(page.id));
  }

  undoFor(pageId: string): ConversionUndo | undefined { return this.undos.get(pageId); }

  /** Storage paths of photos placed on any page. */
  placedPaths(): Set<string> {
    const paths = new Set<string>();
    for (const page of this.pages()) {
      for (const node of contentOf(page)?.flow?.content ?? []) if (node.type === "floatImage") paths.add(node.attrs.storagePath);
    }
    return paths;
  }

  attach(editor: ActiveEditor) { this.active = editor; }
  detach(editor: ActiveEditor) { if (this.active === editor) this.active = null; }
  insertPhoto(storagePath: string) { this.active?.insertPhoto(storagePath); }

  takeCaret(pageId: string): number | null {
    if (this.caret?.pageId !== pageId) return null;
    const { pos } = this.caret;
    this.caret = null;
    return pos;
  }

  // ── Flow content and saves ────────────────────────────────────────────────────────────────────
  setFlow(pageId: string, flow: FlowDoc, save = true) {
    if (!this.page(pageId)) return;
    this.replacePage(pageId, (page) => ({ ...page, content: { ...page.content, blocks: [], flow } as StorePage["content"] }));
    if (save) {
      this.drafts.set(pageId, flow);
      this.persist();
      this.schedule(pageId);
    }
    this.notify();
  }

  markEdited(pageId: string) {
    const undo = this.undos.get(pageId);
    if (undo) undo.edited = true;
  }

  private persist() {
    try {
      const key = `manifest:flow-drafts:${this.viewerUid}:${this.documentId}`;
      if (this.drafts.size) window.sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(this.drafts)));
      else window.sessionStorage.removeItem(key);
    } catch {
      // Unsent flow content stays in memory when session storage is blocked.
    }
  }

  private showStatus() {
    const status: SaveStatus = this.conflicts.size ? "conflict"
      : this.failed ? "error"
      : this.saving || this.timers.size ? "saving" : this.drafts.size ? "unsaved" : "saved";
    useEditorStore.getState().setSaveStatus(status);
  }

  private schedule(pageId: string, delay = SAVE_DELAY_MS) {
    clearTimeout(this.timers.get(pageId));
    this.timers.set(pageId, setTimeout(() => { void this.enqueue(pageId); }, delay));
    this.showStatus();
  }

  private enqueue(pageId: string) {
    clearTimeout(this.timers.get(pageId));
    this.timers.delete(pageId);
    this.queue = this.queue.then(() => this.save(pageId)).catch(() => undefined);
    return this.queue;
  }

  private async save(pageId: string) {
    const page = this.page(pageId);
    const flow = contentOf(page)?.flow;
    if (!page || !flow || this.conflicts.has(pageId) || !this.drafts.has(pageId)) return;
    this.saving++;
    this.showStatus();
    const result: Result = await this.actions.saveFlow(this.documentId, pageId, flow, page.updatedAt ?? "", timeZone())
      .catch(() => ({ error: "Couldn't save your changes.", kind: "network" }));
    this.saving--;
    if (result.kind === "conflict" || result.kind === "not-found") {
      this.conflicts.add(pageId);
    } else if (result.error || !result.updatedAt) {
      this.failed = true;
    } else {
      this.failed = false;
      this.setUpdatedAt(pageId, result.updatedAt);
      if (this.flowOf(pageId) === flow) this.drafts.delete(pageId);
      this.persist();
    }
    this.showStatus();
  }

  private setUpdatedAt(pageId: string, updatedAt: string) {
    this.replacePage(pageId, (page) => ({ ...page, updatedAt }));
  }

  /** Saves every scheduled page now (leaving the editor). */
  flush() {
    for (const pageId of [...this.timers.keys()]) void this.enqueue(pageId);
  }

  // ── Conversion (REQ-160) ──────────────────────────────────────────────────────────────────────
  /** Opens a block page as flow content: saved on the first save, with Undo until the document is reopened. */
  convert(pageId: string) {
    const content = contentOf(this.page(pageId));
    if (!content || content.flow || this.keptBlocks.has(pageId)) return;
    const blocks = content.blocks ?? [];
    if (!blocks.length) { this.setFlow(pageId, { type: "doc", content: [] }, false); return; }
    const { doc, dropped } = blocksToFlow(blocks as never);
    const names = dropped.map((id) => {
      const block = blocks.find((candidate) => candidate.id === id) as { alt?: string } | undefined;
      return block?.alt || id;
    });
    this.undos.set(pageId, { blocks, dropped: names, edited: false });
    this.setFlow(pageId, doc as FlowDoc);
    void this.enqueue(pageId);
  }

  async undoConversion(pageId: string) {
    const undo = this.undos.get(pageId);
    if (!undo) return;
    if (undo.edited && !window.confirm("Undo the conversion? Your edits since the conversion will be discarded.")) return;
    clearTimeout(this.timers.get(pageId));
    this.timers.delete(pageId);
    await this.queue;
    const page = this.page(pageId);
    if (!page) return;
    const result: Result = await savePageContent(pageId, { blocks: undo.blocks }, 0, this.documentId, page.position, page.updatedAt, timeZone(), true)
      .catch(() => ({ error: "Couldn't save your changes.", kind: "network" }));
    if (result.kind === "conflict" || result.kind === "not-found") {
      this.conflicts.add(pageId);
      this.showStatus();
      return;
    }
    if (result.error || !result.updatedAt) {
      this.failed = true;
      this.showStatus();
      return;
    }
    // Blocks replace the flow content and the new revision in one store change; block autosave leaves it alone.
    const updatedAt = result.updatedAt;
    this.undos.delete(pageId);
    this.keptBlocks.add(pageId);
    this.drafts.delete(pageId);
    this.persist();
    this.replacePage(pageId, (current) => {
      const { flow: _flow, ...rest } = current.content as unknown as PageContent;
      return { ...current, updatedAt, content: { ...rest, blocks: undo.blocks } as StorePage["content"] };
    });
    this.showStatus();
    this.notify();
  }

  // ── Page overflow (REQ-158) ───────────────────────────────────────────────────────────────────
  /** Whether the page after `pageId` has flow content that overflow can move into. */
  hasNextFlowPage(pageId: string): boolean {
    const pages = this.pages();
    return !!contentOf(pages[pages.findIndex((page) => page.id === pageId) + 1])?.flow;
  }

  /**
   * Puts nodes that overflowed `pageId` at the start of the next page's flow content, in the same change; false (and
   * nothing moved) when there is no next flow page yet (see `addPageAfter`).
   */
  moveOverflow(pageId: string, moved: FlowNode[], caret: number | null): boolean {
    const pages = this.pages();
    const next = pages[pages.findIndex((page) => page.id === pageId) + 1];
    const nextFlow = contentOf(next)?.flow;
    if (!next || !nextFlow) return false;
    const rest = isLoneEmptyParagraph(nextFlow.content) ? [] : nextFlow.content;
    this.setFlow(next.id, { type: "doc", content: [...moved, ...rest] });
    if (caret !== null) this.moveCaret(next.id, caret);
    return true;
  }

  /**
   * Adds an empty flow page right after `pageId` for overflow to move into; one at a time per page. Overflowing
   * content stays on its page (and keeps taking keys) until the new page exists (ISS-103). Resolves whether it was added.
   */
  addPageAfter(pageId: string): Promise<boolean> {
    const pending = this.appending.get(pageId);
    if (pending) return pending;
    const adding = this.appendAfter(pageId).catch(() => false).finally(() => { this.appending.delete(pageId); });
    this.appending.set(pageId, adding);
    return adding;
  }

  private async appendAfter(pageId: string): Promise<boolean> {
    if (this.hasNextFlowPage(pageId)) return true;
    const appended = await appendDocumentPage(this.documentId, this.pages().length).catch(() => ({ page: undefined, error: "network" }));
    if (!appended.page) {
      this.failed = true;
      this.showStatus();
      return false;
    }
    const current = this.pages();
    const at = current.findIndex((page) => page.id === pageId) + 1;
    if (at <= 0) return false;
    const created: StorePage = {
      id: appended.page.id,
      position: appended.page.position,
      ...(appended.page.updatedAt !== undefined && { updatedAt: appended.page.updatedAt }),
      content: { blocks: [], flow: { type: "doc", content: [] } } as unknown as StorePage["content"],
    };
    if (at < current.length) {
      const ordered = [...current.slice(0, at), created, ...current.slice(at)];
      const reordered = await reorderPagePositions(this.documentId, ordered.map((page) => page.id)).catch(() => ({ error: "network" }));
      if (reordered.error) this.failed = true;
    }
    const state = useEditorStore.getState();
    const latest = state.pages;
    const after = latest.findIndex((page) => page.id === pageId) + 1;
    if (after <= 0) return false;
    const withNew = [...latest.slice(0, after), created, ...latest.slice(after)];
    state.setPages(withNew.map((page, position) => (page.position === position ? page : { ...page, position })));
    this.showStatus();
    this.notify();
    return true;
  }

  private moveCaret(pageId: string, pos: number) {
    const index = this.pages().findIndex((page) => page.id === pageId);
    if (index < 0) return;
    this.caret = { pageId, pos };
    useEditorStore.getState().setActivePageIndex(index);
  }
}

// ── Editor ──────────────────────────────────────────────────────────────────────────────────────

const OVERFLOW_META = "flowOverflow";

/** Default page measurement: each top-level node's height in the page. */
function measureNodes(root: HTMLElement): FlowMeasure[] {
  return [...root.children].map((element, index) => {
    const style = window.getComputedStyle(element);
    const margins = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
    const kind = element.tagName === "FIGURE" ? "image" as const : "text" as const;
    return { index, kind, height: element.getBoundingClientRect().height + margins };
  });
}

/**
 * Typed characters go through a transaction (input rules first) rather than the browser's own insertion, at the
 * browser's current caret: native caret moves (arrows, Home/End, a click) report `selectionchange` late, so the
 * editor selection is read from the document selection first (ISS-101).
 */
function insertTyped(view: EditorView, event: KeyboardEvent): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return false;
  const text = event.key;
  if (!text || text.length !== 1 || /[\r\n]/.test(text)) return false;
  if (view.hasFocus()) syncSelection(view);
  const { from, to } = view.state.selection;
  const typed = () => view.state.tr.insertText(text, from, to);
  if (!view.someProp("handleTextInput", (handle) => handle(view, from, to, text, typed))) {
    view.dispatch(typed().scrollIntoView());
  }
  return true;
}

/** Keeps the editor selection in step with the document selection when the browser does not report it. */
function syncSelection(view: EditorView) {
  const selection = view.dom.ownerDocument.getSelection();
  const { anchorNode, focusNode } = selection ?? {};
  if (!selection?.rangeCount || !anchorNode || !focusNode || !view.dom.contains(anchorNode) || !view.dom.contains(focusNode)) return;
  let anchor: number;
  let head: number;
  try {
    anchor = view.posAtDOM(anchorNode, selection.anchorOffset);
    head = view.posAtDOM(focusNode, selection.focusOffset);
  } catch {
    return;
  }
  const current = view.state.selection;
  if (current.anchor === anchor && current.head === head) return;
  // A document selection outside text (around a selected node, or the whole page) is the editor's own; keep it.
  const { doc } = view.state;
  if (!doc.resolve(anchor).parent.inlineContent || !doc.resolve(head).parent.inlineContent) return;
  if (current instanceof NodeSelection && Math.min(anchor, head) === current.from && Math.max(anchor, head) === current.to) return;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)));
}

/** The document position before the top-level node under a drop target. */
function dropPosition(view: EditorView, event: DragEvent): number {
  const doc = view.state.doc;
  let element = event.target as Node | null;
  if (element && element !== view.dom && view.dom.contains(element)) {
    while (element.parentNode && element.parentNode !== view.dom) element = element.parentNode;
    const index = [...view.dom.childNodes].indexOf(element as ChildNode);
    if (index >= 0 && index <= doc.childCount) {
      let pos = 0;
      for (let child = 0; child < index; child++) pos += doc.child(child).nodeSize;
      return pos;
    }
  }
  const found = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (!found) return doc.content.size;
  const $pos = doc.resolve(found.pos);
  return $pos.depth > 0 ? $pos.before(1) : found.pos;
}

type Props = {
  session: FlowSession;
  pageId: string;
  editable: boolean;
  /** Page measurement for overflow; defaults to the laid-out node heights. */
  measure?: (root: HTMLElement) => FlowMeasure[];
};

export function FlowEditor({ session, pageId, editable, measure }: Props) {
  const format = useEditorStore((state) => state.format);
  const sheetRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef(measure ?? measureNodes);
  measureRef.current = measure ?? measureNodes;
  const [editor, setEditor] = useState<Editor | null>(null);

  useEffect(() => {
    const mount = mountRef.current;
    const sheet = sheetRef.current;
    if (!mount || !sheet) return;
    let overflowTimer: ReturnType<typeof setTimeout> | undefined;
    let adding = false;
    const stored = session.flowOf(pageId);

    const checkOverflow = () => {
      if (created.isDestroyed) return;
      const view = created.view;
      const height = mount.clientHeight;
      if (!height) return;
      const splits = paginateFlow(measureRef.current(view.dom), height);
      const keep = keptNodeCount(splits);
      const doc = view.state.doc;
      if (splits.length < 2 || keep <= 0 || keep >= doc.childCount) return;
      // No next flow page yet: the overflow stays here, still taking keys, until the new page exists (ISS-103).
      if (!session.hasNextFlowPage(pageId)) {
        if (!adding) {
          adding = true;
          void session.addPageAfter(pageId).then((added) => {
            adding = false;
            if (added && !created.isDestroyed) checkOverflow();
          });
        }
        return;
      }
      let start = 0;
      for (let index = 0; index < keep; index++) start += doc.child(index).nodeSize;
      const moved = flowDocFromEditor(created.getJSON()).content.slice(keep);
      const { selection } = view.state;
      const caret = selection.empty && selection.from > start ? selection.from - start : null;
      // Both pages change in the same task: the nodes leave this page and start the next one.
      view.dispatch(view.state.tr.delete(start, doc.content.size).setMeta(OVERFLOW_META, true));
      session.moveOverflow(pageId, moved, caret);
    };

    const created = new Editor({
      element: mount,
      extensions: flowExtensions(EditorFloatImage),
      content: (stored?.content.length ? stored : EMPTY_DOC) as unknown as JSONContent,
      editable,
      editorProps: {
        attributes: { class: "flow-content" },
        // Key commands (Backspace, Enter, shortcuts) also act at the browser's current caret (ISS-101).
        handleKeyDown: (view, event) => {
          if (!event.isComposing && view.hasFocus()) syncSelection(view);
          return false;
        },
        handleKeyPress: (view, event) => insertTyped(view, event),
        transformPastedHTML: (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ""),
      },
      onUpdate: ({ editor: updated, transaction }) => {
        session.setFlow(pageId, flowDocFromEditor(updated.getJSON()));
        session.markEdited(pageId);
        if (transaction.getMeta(OVERFLOW_META)) return;
        clearTimeout(overflowTimer);
        overflowTimer = setTimeout(checkOverflow, 0);
      },
    });

    const view = created.view;
    const active: ActiveEditor = {
      pageId,
      insertPhoto: (storagePath) => {
        if (created.isDestroyed || !created.isEditable) return;
        const { state } = created.view;
        const { $from, to } = state.selection;
        const pos = $from.depth > 0 ? $from.after(1) : to;
        const node = state.schema.nodes.floatImage!.create({ storagePath, width: 40, align: "left" });
        created.view.dispatch(state.tr.insert(pos, node));
      },
    };
    if (editable) session.attach(active);

    const onSelectionChange = () => syncSelection(view);
    const document = view.dom.ownerDocument;
    document.addEventListener("selectionchange", onSelectionChange);
    view.dom.addEventListener("mouseup", onSelectionChange);

    const onDragOver = (event: DragEvent) => {
      const types = [...(event.dataTransfer?.types ?? [])];
      if (editable && (types.includes(PHOTO_DRAG_TYPE) || types.includes(FLOAT_DRAG_TYPE))) event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      const data = event.dataTransfer;
      if (!editable || !data || created.isDestroyed) return;
      const photo = data.getData(PHOTO_DRAG_TYPE);
      const from = data.getData(FLOAT_DRAG_TYPE);
      if (!photo && !from) return;
      event.preventDefault();
      event.stopPropagation();
      const { state } = view;
      const pos = dropPosition(view, event);
      if (photo) {
        view.dispatch(state.tr.insert(pos, state.schema.nodes.floatImage!.create({ storagePath: photo, width: 40, align: "left" })));
        return;
      }
      const start = Number(from);
      const node = Number.isInteger(start) ? state.doc.nodeAt(start) : null;
      if (!node || node.type.name !== "floatImage" || pos === start || pos === start + node.nodeSize) return;
      const tr = state.tr.delete(start, start + node.nodeSize);
      const target = tr.mapping.map(pos);
      tr.insert(target, node);
      view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, target)));
    };
    sheet.addEventListener("dragover", onDragOver, true);
    sheet.addEventListener("drop", onDrop, true);

    const caret = session.takeCaret(pageId);
    if (caret !== null) {
      created.commands.setTextSelection(Math.min(caret, view.state.doc.content.size));
      view.focus();
    }
    setEditor(created);

    return () => {
      clearTimeout(overflowTimer);
      document.removeEventListener("selectionchange", onSelectionChange);
      view.dom.removeEventListener("mouseup", onSelectionChange);
      sheet.removeEventListener("dragover", onDragOver, true);
      sheet.removeEventListener("drop", onDrop, true);
      session.detach(active);
      created.destroy();
      setEditor(null);
    };
  }, [session, pageId, editable]);

  const dims = canvasFormats[format ?? "portrait"];
  return (
    <div className="flow-editor" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: 24, height: "100%", overflow: "auto" }}>
      {editable && editor && <SelectionToolbar editor={editor} />}
      {editable && editor && <ImageToolbar editor={editor} />}
      <div
        ref={sheetRef}
        data-flow-sheet=""
        style={{
          position: "relative", width: "100%", maxWidth: 720, aspectRatio: `${dims.width} / ${dims.height}`,
          background: "#F7F3EA", color: "#1C1815", padding: "48px 56px", overflow: "hidden", boxSizing: "border-box",
        }}
      >
        <div ref={mountRef} style={{ height: "100%" }} />
      </div>
    </div>
  );
}

export default FlowEditor;
