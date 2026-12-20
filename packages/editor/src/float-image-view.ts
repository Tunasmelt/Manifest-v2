import type { Editor, NodeViewRendererProps } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection } from "@tiptap/pm/state";
import { FloatImage, clampWidth, floatImageStyle, imageSrc } from "./extensions";

// The editor's float image (REQ-157): selected on click, moved by dragging the photo, resized from its corner.
// The figure keeps the reader's markup (figure > frame > img, one element per level). While selected the frame is the
// resize handle: it paints a corner square above the photo (`::after`), and a pointer on that square targets the frame.
// A pointer gesture that starts on the photo itself is a move: the browser turns it into a native drag (the photo is
// draggable), which cancels the pending resize. Only a gesture that ends without becoming a drag resizes (ISS-102).

/** The page text width used when layout reports none; a typical editor column. */
const FALLBACK_PAGE_WIDTH = 600;
const HANDLE_CLASS = "flow-float-resize";
const HANDLE_CSS =
  `.${HANDLE_CLASS}{outline:2px solid #1f2937;outline-offset:1px}` +
  `.${HANDLE_CLASS}::after{content:"";position:absolute;right:-7px;bottom:-7px;width:14px;height:14px;z-index:2;` +
  `box-sizing:border-box;border:2px solid #fff;border-radius:3px;background:#1f2937;cursor:nwse-resize;pointer-events:auto}`;

/** The drag type that carries a float image's document position. */
export const FLOAT_DRAG_TYPE = "application/x-manifest-float";
/** The drag type that carries a photo tray photo's storage path. */
export const PHOTO_DRAG_TYPE = "application/x-manifest-photo";

/** Adds the corner handle's stylesheet to the document once. */
function ensureHandleStyle(document: Document) {
  if (document.querySelector(`style[data-${HANDLE_CLASS}]`)) return;
  const style = document.createElement("style");
  style.setAttribute(`data-${HANDLE_CLASS}`, "");
  style.textContent = HANDLE_CSS;
  (document.head ?? document.documentElement).append(style);
}

type Resize = { startX: number; startWidth: number; width: number; pageWidth: number; fromCorner: boolean; cancelled: boolean };

class FloatImageView {
  readonly dom: HTMLElement;
  private readonly frame: HTMLElement;
  private readonly image: HTMLImageElement;
  private node: PMNode;
  private readonly editor: Editor;
  private readonly getPos: () => number | undefined;
  private selected = false;
  private resize: Resize | null = null;

  constructor({ node, editor, getPos }: NodeViewRendererProps) {
    this.node = node;
    this.editor = editor;
    this.getPos = () => (typeof getPos === "function" ? getPos() : undefined);
    const document = editor.view.dom.ownerDocument;
    ensureHandleStyle(document);
    this.dom = document.createElement("figure");
    this.frame = document.createElement("span");
    this.frame.style.display = "block";
    this.frame.style.position = "relative";
    this.image = document.createElement("img");
    this.image.draggable = true;
    this.image.style.display = "block";
    this.image.style.width = "100%";
    this.frame.append(this.image);
    this.dom.append(this.frame);
    this.render();

    this.dom.addEventListener("mousedown", (event) => {
      if (event.button === 0 && !this.resize) this.select();
    });
    this.dom.addEventListener("click", () => { if (!this.resize) this.select(); });
    this.image.addEventListener("dragstart", (event) => {
      const pos = this.getPos();
      if (pos === undefined || !this.editor.isEditable) { event.preventDefault(); return; }
      // The gesture became a move: it is not a resize.
      if (this.resize) { if (this.resize.fromCorner) { event.preventDefault(); return; } this.resize.cancelled = true; }
      event.dataTransfer?.setData(FLOAT_DRAG_TYPE, String(pos));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    this.frame.addEventListener("pointerdown", (event) => this.startResize(event));
  }

  private render() {
    const { storagePath, width, align, alt, blockId } = this.node.attrs;
    this.dom.setAttribute("data-float-image", "");
    this.dom.setAttribute("data-align", String(align));
    if (blockId) this.dom.setAttribute("data-block-id", String(blockId)); else this.dom.removeAttribute("data-block-id");
    this.dom.setAttribute("style", floatImageStyle(String(align), Number(width)));
    const src = imageSrc(String(storagePath));
    if (this.image.getAttribute("src") !== src) this.image.setAttribute("src", src);
    this.image.setAttribute("alt", String(alt ?? ""));
  }

  private select() {
    const pos = this.getPos();
    if (pos === undefined || !this.editor.isEditable) return;
    const { view } = this.editor;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    view.focus();
  }

  /** The page text width in pixels: the editable column's width. */
  private pageWidth() {
    const page = this.editor.view.dom;
    return page.clientWidth || page.getBoundingClientRect().width || FALLBACK_PAGE_WIDTH;
  }

  private startResize(event: PointerEvent) {
    if (!this.selected || !this.editor.isEditable || event.button !== 0 || this.resize) return;
    // On the painted corner the pointer targets the frame; on the photo body it targets the photo.
    const fromCorner = event.target === this.frame;
    if (fromCorner) {
      event.preventDefault();
      event.stopPropagation();
      try { this.frame.setPointerCapture?.(event.pointerId); } catch { /* no active pointer to capture */ }
    }
    const width = Number(this.node.attrs.width);
    this.resize = { startX: event.clientX, startWidth: width, width, pageWidth: this.pageWidth(), fromCorner, cancelled: false };
    const document = this.dom.ownerDocument;
    const move = (moving: PointerEvent) => {
      const resize = this.resize;
      if (!resize || resize.cancelled) return;
      resize.width = clampWidth(resize.startWidth + ((moving.clientX - resize.startX) / resize.pageWidth) * 100);
      // Live feedback only from the corner: a gesture on the photo may still turn into a move.
      if (resize.fromCorner) this.dom.setAttribute("style", floatImageStyle(String(this.node.attrs.align), resize.width));
    };
    const stop = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", cancel);
      const finished = this.resize;
      this.resize = null;
      return finished;
    };
    const cancel = () => { stop(); this.render(); };
    const end = (ending: PointerEvent) => {
      move(ending);
      const finished = stop();
      const pos = this.getPos();
      if (!finished || finished.cancelled || pos === undefined || finished.width === Number(this.node.attrs.width)) { this.render(); return; }
      const { view } = this.editor;
      const tr = view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, width: finished.width });
      view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", cancel);
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (!this.resize) this.render();
    return true;
  }

  selectNode() {
    this.selected = true;
    this.dom.classList.add("ProseMirror-selectednode");
    if (this.editor.isEditable) {
      this.frame.setAttribute("data-resize-handle", "");
      this.frame.setAttribute("aria-label", "Resize image");
      this.frame.classList.add(HANDLE_CLASS);
    }
  }

  deselectNode() {
    this.selected = false;
    this.dom.classList.remove("ProseMirror-selectednode");
    this.frame.removeAttribute("data-resize-handle");
    this.frame.removeAttribute("aria-label");
    this.frame.classList.remove(HANDLE_CLASS);
  }

  stopEvent() { return true; }
  ignoreMutation() { return true; }
}

/** The float image with the editor's node view (select, move, resize). */
export const EditorFloatImage = FloatImage.extend({
  addNodeView() {
    return (props) => new FloatImageView(props);
  },
});
