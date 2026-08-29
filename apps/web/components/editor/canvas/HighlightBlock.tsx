"use client";

import { useEffect, useState, useRef } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { FloatingToolbar } from "./FloatingToolbar";
import { useBlockDrag } from "./use-block-drag";
import { useEditorStore } from "@manifest/db/stores/editor";
import type { HighlightBlock as THighlightBlock, HighlightBlockColor } from "@manifest/types";


const EMPTY_DOC = JSON.stringify({ type: "doc", content: [{ type: "paragraph" }] });

const COLOR_PALETTES: Record<HighlightBlockColor, { bg: string; border: string; fg: string; dot: string }> = {
  gold:  { bg: "rgba(212,162,76,0.10)",  border: "rgba(212,162,76,0.35)",  fg: "#1A1A1A", dot: "#D4A24C" },
  ember: { bg: "rgba(199,90,58,0.08)",   border: "rgba(199,90,58,0.30)",   fg: "#1A1A1A", dot: "#C75A3A" },
  sage:  { bg: "rgba(122,148,114,0.10)", border: "rgba(122,148,114,0.30)", fg: "#1A1A1A", dot: "#7A9472" },
  stone: { bg: "rgba(138,130,117,0.10)", border: "rgba(138,130,117,0.25)", fg: "#1A1A1A", dot: "#8A8275" },
};

type Props = {
  block: THighlightBlock;
  pageId: string;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  isSelected: boolean;
};

export function HighlightBlock({ block, pageId, canvasRef, isSelected }: Props) {
  const { updateBlock, setSelectedBlockId, removeBlock } = useEditorStore();
  const color: HighlightBlockColor = block.color ?? "gold";
  const palette = COLOR_PALETTES[color];

  const [livePos, setLivePos] = useState({ x: block.x, y: block.y });

  useEffect(() => {
    setLivePos({ x: block.x, y: block.y });
  }, [block.x, block.y]);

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
      updateBlock(pageId, block.id, { x, y } as Partial<THighlightBlock>);
    },
    block.width,
    0
  );

  const editor = useEditor({
    extensions: [StarterKit],
    content: (() => {
      try { return JSON.parse(block.content || EMPTY_DOC); }
      catch { return JSON.parse(EMPTY_DOC); }
    })(),
    onUpdate: ({ editor }) => {
      updateBlock(pageId, block.id, { content: JSON.stringify(editor.getJSON()) } as Partial<THighlightBlock>);
    },
    editorProps: {
      attributes: { class: "outline-none min-h-[1.5em]", spellcheck: "true" },
    },
  });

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

  return (
    <div
      className="absolute group"
      style={{
        left:   `${livePos.x}%`,
        top:    `${livePos.y}%`,
        width:  `${block.width}%`,
        zIndex: isSelected ? 20 : 10,
      }}
      onClick={() => setSelectedBlockId(block.id)}
    >
      {isSelected && (
        <div
          className="absolute inset-0 rounded-sm pointer-events-none -z-10"
          style={{ boxShadow: "0 0 0 2px #D4A24C" }}
        />
      )}

      {/* Drag handle */}
      <div
        className={[
          "absolute -top-6 left-0 h-6 flex items-center gap-1 px-1.5",
          "opacity-0 transition-opacity cursor-grab active:cursor-grabbing",
          isSelected ? "opacity-100" : "group-hover:opacity-100",
        ].join(" ")}
        onMouseDown={startDrag}
      >
        <DragDotsIcon />
        <span style={{ fontSize: 10, color: "#8A8275", userSelect: "none", fontFamily: "var(--font-mono)" }}>Callout</span>

        {/* Color swatches */}
        {(["gold", "ember", "sage", "stone"] as HighlightBlockColor[]).map((c) => (
          <button
            key={c}
            title={c}
            onMouseDown={(e) => {
              e.stopPropagation();
              updateBlock(pageId, block.id, { color: c } as Partial<THighlightBlock>);
            }}
            style={{
              width:        10,
              height:       10,
              borderRadius: 99,
              background:   COLOR_PALETTES[c].dot,
              border:       color === c ? "1.5px solid #F2EDE3" : "1px solid transparent",
              cursor:       "pointer",
              padding:      0,
            }}
          />
        ))}

        <button
          style={{ marginLeft: 2, color: "#5C5648", background: "none", border: "none", cursor: "pointer", fontSize: 11, lineHeight: 1, padding: "0 2px", transition: "color 0.1s" }}
          onMouseDown={(e) => { e.stopPropagation(); removeBlock(pageId, block.id); }}
          onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.color = "#C75A3A")}
          onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.color = "#5C5648")}
          title="Delete block"
        >✕</button>
      </div>

      {/* Callout box */}
      <div
        style={{
          background:   palette.bg,
          border:       `1px solid ${palette.border}`,
          borderRadius: 8,
          padding:      "12px 16px",
        }}
      >
        {/* Dot indicator */}
        <span
          style={{
            display:      "inline-block",
            width:        6,
            height:       6,
            borderRadius: 99,
            background:   palette.dot,
            marginBottom: 8,
          }}
        />
        <div
          style={{
            fontFamily: "var(--font-sans)",
            fontSize:   15,
            lineHeight: 1.6,
            color:      palette.fg,
          }}
          className="tiptap-content"
        >
          {editor && <FloatingToolbar editor={editor} />}
          <EditorContent editor={editor} />
        </div>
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
