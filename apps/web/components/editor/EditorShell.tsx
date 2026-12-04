"use client";

import type { DocumentView } from "@/lib/view-types";
import { useCallback, useState, useEffect, useRef } from "react";
import { useEditorStore, type SaveStatus } from "@manifest/db/stores/editor";
import { useAutosave } from "@/hooks/use-autosave";
import { updateDocumentTitle, updateTypographyPreset } from "@/lib/actions/documents";
import { SaveIndicator } from "@/components/editor/SaveIndicator";
import { TypographyToggle } from "@/components/editor/TypographyToggle";
import { FormatBadge } from "@/components/editor/FormatBadge";
import { ContentStateToggle } from "@/components/editor/ContentStateToggle";
import type { ComponentProps } from "react";
import { CollaboratorPanel } from "./CollaboratorPanel";
import { PublishModal } from "@/components/editor/PublishModal";
import { FocusMode } from "@/components/editor/FocusMode";
import { Canvas } from "@/components/editor/canvas/Canvas";
import { PageSidebar } from "@/components/editor/sidebar/PageSidebar";
import { PollCreator } from "@/components/editor/PollCreator";
import { loadFocusStreak } from "@/lib/actions/writing";
import type { CanvasContent } from "@manifest/types";
import type { Publication } from "@manifest/db/publish";

type Document = Pick<DocumentView, "id" | "title" | "content_state" | "scheduled_publish_at" | "format" | "typography_preset" | "draft_token"> & { published_at?: string | null };
type Page = { id: string; position: number; content: unknown; updatedAt?: string };
type TypographyPreset = NonNullable<Document["typography_preset"]>;

type Props = {
  document: Document;
  viewerUid: string;
  initialPages: Page[];
  canPublish?: boolean;
  preview?: boolean;
  collaborators?: ComponentProps<typeof CollaboratorPanel>["initial"];
};

export function EditorShell({ document: doc, viewerUid, initialPages, canPublish = true, preview = false, collaborators }: Props) {
  const [title, setTitle]               = useState(doc.title);
  const titleRef                        = useRef<string | null>(doc.title);
  const [metadataError, setMetadataError] = useState(false);
  const previewTitle = useRef(doc.title);
  const titleSave = useRef<Promise<boolean> | null>(null);
  const presetSave = useRef<Promise<boolean> | null>(null);
  const [presetSaving, setPresetSaving] = useState(false);
  const isReturning = useRef(false);
  const [titleStatus, setTitleStatus] = useState<SaveStatus>("saved");
  const [publication, setPublication] = useState<Publication>({
    contentState: doc.content_state,
    draftToken: doc.draft_token,
    scheduledPublishAt: doc.scheduled_publish_at,
    publishedAt: doc.published_at ?? null,
  });
  const { contentState, draftToken, scheduledPublishAt: scheduledAt } = publication;
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [focusMode, setFocusMode]               = useState(false);
  const [streak, setStreak]                     = useState(0);

  const { setDocument, setPages, setTypographyPreset, typographyPreset, saveStatus, pages } =
    useEditorStore();

  const { reset } = useEditorStore();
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

  const savePreviewTitle = useCallback(() => {
    if (titleSave.current) return titleSave.current;
    if (previewTitle.current === titleRef.current) return Promise.resolve(true);

    async function saveLatest() {
      while (previewTitle.current !== titleRef.current) {
        const submitted = previewTitle.current;
        const result = await updateDocumentTitle(doc.id, submitted).catch(() => null);
        if (!result || !("title" in result) || result.title === undefined) {
          titleRef.current = null;
          if (previewTitle.current !== submitted) continue;
          setTitleStatus("error");
          return false;
        }
        titleRef.current = result.title;
        if (previewTitle.current === submitted) {
          previewTitle.current = result.title;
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
    if (title === titleRef.current) return;
    const t = setTimeout(async () => {
      if (preview) {
        await savePreviewTitle();
        return;
      }
      try {
        const result = await updateDocumentTitle(doc.id, title);
        setMetadataError(Boolean(result.error));
        if (!result.error) titleRef.current = title;
      } catch {
        setMetadataError(true);
      }
    }, 2000);
    return () => clearTimeout(t);
  }, [title, doc.id, preview, savePreviewTitle]);

  useAutosave(doc.id, viewerUid);

  useEffect(() => {
    if (preview || !focusMode) return;
    let active = true;
    void loadFocusStreak(Intl.DateTimeFormat().resolvedOptions().timeZone).then(
      (count) => { if (active) setStreak(count); },
      (error) => { console.error("Unable to load the writing streak", error); },
    );
    return () => { active = false; };
  }, [focusMode, preview]);

  // Keyboard shortcut: Ctrl/Cmd+Shift+F → toggle focus mode
  useEffect(() => {
    if (preview) return;
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "F") {
        e.preventDefault();
        setFocusMode((f) => !f);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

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
    if (!preview) {
      void savePreset(preset);
      return;
    }
    if (presetSave.current || isReturning.current) return;
    setMetadataError(false);
    setPresetSaving(true);
    presetSave.current = savePreset(preset).finally(() => {
      presetSave.current = null;
      setPresetSaving(false);
    });
  }

  const metadataStatus = metadataError ? "error" : titleStatus === "saved" && presetSaving ? "saving" : titleStatus;

  return (
    <div
      className="h-screen flex flex-col overflow-hidden"
      style={{ background: "#14110F" }}
    >

      {/* ══ Top toolbar — dark ink ═══════════════════════════════════════════ */}
      <header
        className="flex-shrink-0 h-12 flex items-center gap-3 px-4"
        style={{
          background:   "#1C1815",
          borderBottom: "1px solid #332C25",
        }}
      >

        {/* Back */}
        <a
          href={preview ? "/create" : "/explore"}
          onClick={preview ? async (event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (isReturning.current) return;
            isReturning.current = true;
            try {
              const [titleSaved, presetSaved] = await Promise.all([savePreviewTitle(), presetSave.current ?? true]);
              if (titleSaved && presetSaved) window.location.assign("/create");
            } finally {
              isReturning.current = false;
            }
          } : undefined}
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
            if (preview) {
              previewTitle.current = nextTitle;
              if (!titleSave.current) setTitleStatus(nextTitle === titleRef.current ? "saved" : "unsaved");
            }
          }}

          placeholder="Untitled"
          maxLength={120}
          spellCheck={false}
          className="flex-1 bg-transparent outline-none min-w-0"
          style={{
            fontFamily: "var(--font-sans)",
            fontSize:   13,
            fontWeight: 500,
            color:      "#F2EDE3",
          }}
        />

        {/* Typography preset toggle */}
        <TypographyToggle value={typographyPreset} disabled={presetSaving} onChange={handlePresetChange} />

        <Divider />

        {/* Save indicator */}
        <SaveIndicator status={saveStatus === "saved" ? metadataStatus : saveStatus} />

        <Divider />

        {collaborators && <CollaboratorPanel documentId={doc.id} initial={collaborators} />}
        {canPublish && (
          <>
            {/* Publish modal trigger */}
            <button
              onClick={() => setShowPublishModal(true)}
              style={{
                display: "flex", alignItems: "center", gap: 5,
                padding: "4px 10px", borderRadius: 8,
                fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.08em",
                color: "#5C5648", background: "transparent", border: "0.5px solid #332C25",
                cursor: "pointer", transition: "color 0.1s, background 0.1s",
              }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#26211C"; (e.currentTarget as HTMLElement).style.color = "#C4BBA9"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; (e.currentTarget as HTMLElement).style.color = "#5C5648"; }}
            >
              {scheduledAt ? "⏱ Scheduled" : "Publish"}
            </button>

            {/* State pill */}
            <ContentStateToggle
              documentId={doc.id}
              state={contentState}
              draftToken={draftToken}
              scheduledAt={scheduledAt}
              onPublicationChange={setPublication}
            />
          </>
        )}

        {/* Focus mode */}
        {!preview && <button
          onClick={() => setFocusMode(true)}
          title="Focus mode (⌘⇧F)"
          style={{
            display: "flex", alignItems: "center", gap: 5,
            padding: "4px 10px", borderRadius: 8,
            fontFamily: "var(--font-mono)", fontSize: 10, letterSpacing: "0.08em",
            color: "#5C5648", background: "transparent", border: "0.5px solid #332C25",
            cursor: "pointer", transition: "color 0.1s, background 0.1s",
          }}
          onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = "#26211C"; (e.currentTarget as HTMLElement).style.color = "#D4A24C"; }}
          onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = "transparent"; (e.currentTarget as HTMLElement).style.color = "#5C5648"; }}
        >
          ✦ Focus
        </button>}

        {/* Preview */}
        {!preview && <a
          href={`/read/${doc.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-1 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors shrink-0"
          style={{
            fontFamily: "var(--font-sans)",
            color:      "#8A8275",
            border:     "1px solid #332C25",
            background: "transparent",
            textDecoration: "none",
          }}
          onMouseEnter={(e) => {
            (e.currentTarget as HTMLElement).style.background = "#26211C";
            (e.currentTarget as HTMLElement).style.color = "#F2EDE3";
          }}
          onMouseLeave={(e) => {
            (e.currentTarget as HTMLElement).style.background = "transparent";
            (e.currentTarget as HTMLElement).style.color = "#8A8275";
          }}
        >
          Preview
        </a>}
      </header>

      {/* ══ Body: page sidebar + canvas + polls panel ═══════════════════════ */}
      <div className="flex flex-1 overflow-hidden">
        <PageSidebar format={doc.format} documentId={doc.id} preview={preview} />
        <div className="flex-1 overflow-hidden">
          <Canvas
            format={doc.format}
            typographyPreset={typographyPreset}
            documentId={doc.id}
            textOnly={preview}
          />
        </div>

        {canPublish && showPublishModal && (
          <PublishModal
            documentId={doc.id}
            state={contentState}
            draftToken={draftToken}
            scheduledAt={scheduledAt}
            onPublicationChange={setPublication}
            onClose={() => setShowPublishModal(false)}
          />
        )}

        {/* Polls sidebar — only visible when doc is draft or public */}
        {canPublish && (contentState === "draft" || contentState === "public") && (
          <aside
            style={{
              width:       220,
              background:  "#1C1815",
              borderLeft:  "1px solid #332C25",
              overflowY:   "auto",
              flexShrink:  0,
              padding:     "14px 12px",
            }}
          >
            <p
              style={{
                fontFamily:    "var(--font-mono)",
                fontSize:      9.5,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color:         "#5C5648",
                marginBottom:  10,
              }}
            >
              Reader Polls
            </p>
            <PollCreator
              documentId={doc.id}
              pageCount={pages.length}
            />
          </aside>
        )}
      </div>

      {/* ══ Focus mode overlay ══════════════════════════════════════════════ */}
      {focusMode && (
        <FocusMode
          documentId={doc.id}
          format={doc.format}
          typographyPreset={typographyPreset}
          streak={streak}
          onExit={() => setFocusMode(false)}
        />
      )}
    </div>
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
