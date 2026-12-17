"use client";

import type { DocumentView } from "@/lib/view-types";
import { useCallback, useState, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useEditorStore, type SaveStatus } from "@manifest/db/stores/editor";
import { useAutosave } from "@/hooks/use-autosave";
import { updateDocumentTitle, updateTypographyPreset } from "@/lib/actions/documents";
import { SaveIndicator } from "@/components/editor/SaveIndicator";
import { TypographyToggle } from "@/components/editor/TypographyToggle";
import { FormatBadge } from "@/components/editor/FormatBadge";
import { Canvas } from "@/components/editor/canvas/Canvas";
import { PageSidebar } from "@/components/editor/sidebar/PageSidebar";
import { ContentStateToggle } from "@/components/editor/ContentStateToggle";
import { SchedulePublishButton } from "@/components/editor/SchedulePublishButton";
import { CollaboratorPanel } from "@/components/editor/CollaboratorPanel";
import { PollCreator } from "@/components/editor/PollCreator";
import { FocusMode } from "@/components/editor/FocusMode";
import { FlowEditor, FlowSession, type FlowActions } from "@/components/editor/flow/FlowEditor";
import { PhotoTray } from "@/components/editor/flow/PhotoTray";
import type { Collaborator } from "@/lib/server/neon-editor";
import type { CanvasContent, ContentState } from "@manifest/types";

// FEAT-005 (ADR-008): the editor reads and writes through the Neon editor only. FEAT-007: the owner
// sees the publish controls (state toggle, schedule picker, rollback). FEAT-008: the owner manages
// collaborators and chapter polls. Focus mode keeps the existing canvas/save flow mounted.

export type Publication = {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
};

type Document = Pick<DocumentView, "id" | "title" | "format" | "typography_preset">;
type Page = { id: string; position: number; content: unknown; updatedAt?: string };
type TypographyPreset = NonNullable<Document["typography_preset"]>;

type Props = {
  document: Document;
  viewerUid: string;
  initialPages: Page[];
  /** The owner's publication from `open`; null hides the publish controls. */
  publication: Publication | null;
  /** The owner's collaborators; null hides the collaborator controls. */
  collaborators?: Collaborator[] | null;
  /** FEAT-046: flow pages (flow content, block pages converted on open); absent keeps the block canvas only. */
  flow?: { actions: FlowActions; canEdit: boolean; isOwner: boolean } | null;
};

const noSubscription = () => () => {};
const noVersion = () => 0;

export function EditorShell({
  document: doc, viewerUid, initialPages, publication: initialPublication, collaborators = null, flow = null,
}: Props) {
  const flowSession = useRef<FlowSession | null>(null);
  if (flow && !flowSession.current) flowSession.current = new FlowSession(doc.id, viewerUid, flow.actions);
  const session = flowSession.current;
  useSyncExternalStore(session?.subscribe ?? noSubscription, session?.getVersion ?? noVersion, session?.getVersion ?? noVersion);
  const [publication, setPublication] = useState<Publication | null>(initialPublication);
  const [title, setTitle] = useState(doc.title);
  const savedTitle = useRef<string | null>(doc.title);
  const latestTitle = useRef(doc.title);
  const titleSave = useRef<Promise<boolean> | null>(null);
  const presetSave = useRef<Promise<boolean> | null>(null);
  const [presetSaving, setPresetSaving] = useState(false);
  const [metadataError, setMetadataError] = useState(false);
  const isReturning = useRef(false);
  const [titleStatus, setTitleStatus] = useState<SaveStatus>("saved");
  const [focused, setFocused] = useState(false);
  const focusTrigger = useRef<HTMLButtonElement>(null);
  const exitFocus = useCallback(() => {
    setFocused(false);
    requestAnimationFrame(() => focusTrigger.current?.focus());
  }, []);

  const { setDocument, setPages, setTypographyPreset, typographyPreset, saveStatus, reset, pages, activePageIndex } = useEditorStore();

  useEffect(() => {
    reset();
    setDocument(doc.id, doc.format);
    setTypographyPreset(doc.typography_preset);
    setPages(
      initialPages.map((p) => ({
        id:       p.id,
        position: p.position,
        ...(p.updatedAt !== undefined && { updatedAt: p.updatedAt }),
        content:  (p.content ?? { blocks: [] }) as CanvasContent,
      }))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveTitle = useCallback(() => {
    if (titleSave.current) return titleSave.current;
    if (latestTitle.current === savedTitle.current) return Promise.resolve(true);

    async function saveLatest() {
      while (latestTitle.current !== savedTitle.current) {
        const submitted = latestTitle.current;
        const result = await updateDocumentTitle(doc.id, submitted).catch(() => null);
        if (!result || !("title" in result) || result.title === undefined) {
          savedTitle.current = null;
          if (latestTitle.current !== submitted) continue;
          setTitleStatus("error");
          return false;
        }
        savedTitle.current = result.title;
        if (latestTitle.current === submitted) {
          latestTitle.current = result.title;
          setTitle(result.title);
        }
      }
      setTitleStatus("saved");
      return true;
    }

    setTitleStatus("saving");
    titleSave.current = saveLatest().finally(() => { titleSave.current = null; });
    return titleSave.current;
  }, [doc.id]);

  // Debounced title autosave (2 s)
  useEffect(() => {
    if (title === savedTitle.current) return;
    const t = setTimeout(() => { void saveTitle(); }, 2000);
    return () => clearTimeout(t);
  }, [title, saveTitle]);

  useAutosave(doc.id, viewerUid);

  // FEAT-046: the active page opens in the flow editor when it has flow content; an editor opens a block page
  // converted to flow content (REQ-160) unless Undo kept it as blocks.
  const activePage = pages[activePageIndex];
  const activeFlow = (activePage?.content as { flow?: unknown } | undefined)?.flow;
  const flowMode = !!session && !!activePage && (!!activeFlow || (!!flow?.canEdit && session.isFlowPage(activePage)));
  const conversion = session && activePage ? session.undoFor(activePage.id) : undefined;
  useLayoutEffect(() => {
    if (flowMode && !activeFlow && activePage) session?.convert(activePage.id);
  }, [flowMode, activeFlow, activePage, session]);
  useEffect(() => () => session?.flush(), [session]);

  async function savePreset(preset: TypographyPreset) {
    try {
      const result = await updateTypographyPreset(doc.id, preset);
      setMetadataError(Boolean(result.error));
      if (result.error) return false;
      setTypographyPreset(preset);
      return true;
    } catch {
      setMetadataError(true);
      return false;
    }
  }

  function handlePresetChange(preset: TypographyPreset) {
    if (presetSave.current || isReturning.current) return;
    setMetadataError(false);
    setPresetSaving(true);
    presetSave.current = savePreset(preset).finally(() => {
      presetSave.current = null;
      setPresetSaving(false);
    });
  }

  async function handleBack(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (isReturning.current) return;
    isReturning.current = true;
    try {
      const [titleSaved, presetSaved] = await Promise.all([saveTitle(), presetSave.current ?? true]);
      if (titleSaved && presetSaved) window.location.assign("/create");
    } finally {
      isReturning.current = false;
    }
  }

  const metadataStatus = metadataError ? "error" : titleStatus === "saved" && presetSaving ? "saving" : titleStatus;
  const combinedSaveStatus = saveStatus === "saved" ? metadataStatus : saveStatus;

  return (
    <FocusMode active={focused} onExit={exitFocus} saveStatus={combinedSaveStatus}>
    <div
      className="flex flex-col overflow-hidden"
      style={{ background: "#14110F", flex: 1, minWidth: 0, minHeight: 0 }}
    >

      {/* ══ Top toolbar — dark ink ═══════════════════════════════════════════ */}
      <header
        className="flex-shrink-0 items-center gap-3 px-4"
        style={{
          display: focused ? "none" : "flex", flexWrap: "wrap", minHeight: 48, paddingTop: 2, paddingBottom: 2,
          background:   "#1C1815",
          borderBottom: "1px solid #332C25",
        }}
      >

        {/* Back — flushes title and preset saves first */}
        <a
          href="/create"
          onClick={handleBack}
          className="flex items-center gap-1 transition-colors shrink-0 mr-1"
          style={{ color: "#8A8275", fontFamily: "var(--font-sans)", fontSize: 13, textDecoration: "none" }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#F2EDE3")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#8A8275")}
        >
          <BackChevron />
          Back
        </a>

        <Divider />

        {/* Format badge */}
        <FormatBadge format={doc.format} />

        {/* Editable title */}
        <input
          type="text"
          aria-label="Document title"
          value={title}
          onChange={(e) => {
            const nextTitle = e.target.value;
            setTitle(nextTitle);
            latestTitle.current = nextTitle;
            if (!titleSave.current) setTitleStatus(nextTitle === savedTitle.current ? "saved" : "unsaved");
          }}
          placeholder="Untitled"
          maxLength={120}
          spellCheck={false}
          className="flex-1 bg-transparent outline-none min-w-0"
          style={{
            minWidth: 120,
            fontFamily: "var(--font-sans)",
            fontSize:   13,
            fontWeight: 500,
            color:      "#F2EDE3",
          }}
        />

        {/* Typography preset toggle */}
        <TypographyToggle value={typographyPreset} disabled={presetSaving} onChange={handlePresetChange} />

        <Divider />

        {/* Publish controls — state toggle with rollback, and the schedule picker */}
        {publication && (
          <>
            <SchedulePublishButton
              key={`${publication.contentState}:${publication.scheduledPublishAt ?? ""}`}
              documentId={doc.id}
              scheduledAt={publication.scheduledPublishAt}
              contentState={publication.contentState}
              onPublicationChange={setPublication}
            />
            <ContentStateToggle
              documentId={doc.id}
              state={publication.contentState}
              draftToken={publication.draftToken}
              scheduledAt={publication.scheduledPublishAt}
              onPublicationChange={setPublication}
            />
            <Divider />
          </>
        )}

        {collaborators && (
          <>
            <CollaboratorPanel documentId={doc.id} initial={collaborators} />
            <Divider />
          </>
        )}

        {/* Save indicator */}
        {publication && <PollCreator documentId={doc.id} pages={pages} activePageId={pages[activePageIndex]?.id ?? null} />}
        <button ref={focusTrigger} onClick={() => setFocused(true)} style={{ minHeight: 44, padding: "0 12px", color: "#F2EDE3", background: "transparent", border: "1px solid #50463A", borderRadius: 6, cursor: "pointer", fontSize: 12 }}>Focus mode</button>
        <SaveIndicator status={combinedSaveStatus} />
      </header>

      {/* ══ Body: page sidebar + canvas ═════════════════════════════════════ */}
      <div className="flex flex-1 overflow-hidden">
        <div style={{ display: focused ? "none" : "flex", flexShrink: 0 }}><PageSidebar format={doc.format} documentId={doc.id} /></div>
        <div className="flex-1 overflow-hidden" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          {conversion && activePage && session && (
            <div role="note" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 16px", background: "#1C1815", color: "#F2EDE3", fontSize: 12, borderBottom: "1px solid #332C25" }}>
              <span>This page now flows as one text.</span>
              {conversion.dropped.length > 0 && <span>Empty image zones were removed: {conversion.dropped.join(", ")}.</span>}
              <button type="button" onClick={() => void session.undoConversion(activePage.id)} style={{ minHeight: 32, padding: "0 10px", borderRadius: 6, border: "1px solid #50463A", background: "transparent", color: "#F2EDE3", cursor: "pointer" }}>
                Undo conversion
              </button>
            </div>
          )}
          <div style={{ flex: 1, minHeight: 0 }}>
            {flowMode && session && activePage
              ? activeFlow ? <FlowEditor key={activePage.id} session={session} pageId={activePage.id} editable={!!flow?.canEdit} /> : null
              : (
                <Canvas
                  format={doc.format}
                  typographyPreset={typographyPreset}
                  documentId={doc.id}
                />
              )}
          </div>
        </div>
        {flow?.isOwner && session && !focused && <PhotoTray documentId={doc.id} session={session} />}
      </div>
    </div>
    </FocusMode>
  );
}

function Divider() {
  return <div style={{ width: 1, height: 16, background: "#332C25", flexShrink: 0 }} />;
}

function BackChevron() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
      <path d="M10 12L6 8l4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
