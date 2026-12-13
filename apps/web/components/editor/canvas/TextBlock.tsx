"use client";

import { useEffect, useState, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import { FloatingToolbar } from "./FloatingToolbar";
import { useBlockDrag } from "./use-block-drag";
import { useEditorStore } from "@manifest/db/stores/editor";
import type { TextBlock as TTextBlock, TypographyPreset } from "@manifest/types";

const PRESET_STYLES: Record<TypographyPreset, React.CSSProperties> = {
  novel:    { fontFamily: "var(--font-serif)",   fontSize: 16, lineHeight: 1.8 },
  journal:  { fontFamily: "var(--font-display)", fontSize: 15, lineHeight: 1.75 },
  magazine: { fontFamily: "var(--font-magazine)",    fontSize: 16, lineHeight: 1.55 },
};

const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

type Props = {
  block: TTextBlock;
  pageId: string;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  typographyPreset: TypographyPreset;
  isSelected: boolean;
};

export function TextBlock({ block, pageId, canvasRef, typographyPreset, isSelected }: Props) {
  const { updateBlock, setSelectedBlockId, removeBlock } = useEditorStore();

  // Live drag position (updates on every mousemove without hitting the store)
  const [livePos, setLivePos] = useState({ x: block.x, y: block.y });

  // Sync live position when block prop changes (e.g. reflow)
  useEffect(() => {
    setLivePos({ x: block.x, y: block.y });
  }, [block.x, block.y]);

  // Listen to canvas drag-move events (emitted by use-block-drag)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function onDragMove(e: Event) {
      const custom = e as CustomEvent<{ x: number; y: number }>;
      if (isSelected) setLivePos(custom.detail);
    }

    canvas.addEventListener("block-drag-move", onDragMove);
    return () => canvas.removeEventListener("block-drag-move", onDragMove);
  }, [canvasRef, isSelected]);

  const { startDrag } = useBlockDrag(
    canvasRef,
    block.x,
    block.y,
    ({ x, y }) => {
      setLivePos({ x, y });
      updateBlock(pageId, block.id, { x, y });
    },
    block.width,  // clamp right edge
    0             // text blocks have dynamic height — don't clamp bottom
  );

  // ── TipTap editor ─────────────────────────────────────────────────────────
  const editor = useEditor({
    extensions: [
      StarterKit,
      Underline,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: (() => {
      try {
        return JSON.parse(block.content || EMPTY_DOC);
      } catch {
        return JSON.parse(EMPTY_DOC);
      }
    })(),
    onUpdate: ({ editor }) => {
      updateBlock(pageId, block.id, {
        content: JSON.stringify(editor.getJSON()),
      });
    },
    editorProps: {
      attributes: {
        class: "outline-none min-h-[1.5em] h-full",
        spellcheck: "true",
      },
    },
  });

  // Keep content in sync when page changes (rare but needed)
  const contentRef = useRef(block.content);
  useEffect(() => {
    if (!editor || block.content === contentRef.current) return;
    contentRef.current = block.content;
    const newDoc = (() => {
      try { return JSON.parse(block.content || EMPTY_DOC); }
      catch { return JSON.parse(EMPTY_DOC); }
    })();
    editor.commands.setContent(newDoc, false);
  }, [editor, block.content]);

  const presetStyle = PRESET_STYLES[typographyPreset];

  return (
    <div
      className="absolute group"
      style={{
        left: `${livePos.x}%`,
        top: `${livePos.y}%`,
        width: `${block.width}%`,
        zIndex: isSelected ? 20 : 10,
      }}
      onClick={() => setSelectedBlockId(block.id)}
    >
      {/* Selection ring */}
      {isSelected && (
        <div
          className="absolute inset-0 rounded-sm pointer-events-none -z-10"
          style={{ boxShadow: "0 0 0 2px #D4A24C" }}
        />
      )}

      {/* ── Drag handle ──────────────────────────────────────────── */}
      <div
        className={[
          "absolute -top-6 left-0 h-6 flex items-center gap-1 px-1.5",
          "opacity-0 transition-opacity cursor-grab active:cursor-grabbing",
          isSelected ? "opacity-100" : "group-hover:opacity-100",
        ].join(" ")}
        onMouseDown={startDrag}
      >
        <DragDotsIcon />
        <span style={{ fontSize: 10, color: "#8A8275", userSelect: "none", fontFamily: "var(--font-mono)" }}>Text</span>

        {/* Delete block button */}
        <button
          style={{
            marginLeft:  4,
            color:       "#5C5648",
            background:  "none",
            border:      "none",
            cursor:      "pointer",
            fontSize:    11,
            lineHeight:  1,
            padding:     "0 2px",
            transition:  "color 0.1s",
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
            removeBlock(pageId, block.id);
          }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          title="Delete block (Delete)"
        >
          ✕
        </button>
      </div>

      {/* ── Editor content ───────────────────────────────────────── */}
      <div style={presetStyle} className="w-full tiptap-content">
        {editor && <FloatingToolbar editor={editor} />}
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function DragDotsIcon() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" fill="none">
      {[0, 4].map((cx) =>
        [2, 6, 10].map((cy) => (
          <circle key={`${cx}-${cy}`} cx={cx + 2} cy={cy} r={1} fill="#6B6B6B" />
        ))
      )}
    </svg>
  );
}
