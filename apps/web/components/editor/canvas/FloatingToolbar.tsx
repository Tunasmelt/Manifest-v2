"use client";

import { BubbleMenu, type Editor } from "@tiptap/react";

type Props = { editor: Editor };

export function FloatingToolbar({ editor }: Props) {
  return (
    <BubbleMenu
      editor={editor}
      tippyOptions={{ duration: 100, placement: "top-start" }}
      className="flex items-center gap-0.5 bg-ink rounded-lg px-1.5 py-1 shadow-lg"
    >
      {/* ── Marks ─────────────────────────────────────────────────── */}
      <ToolbarBtn
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
        title="Bold (⌘B)"
      >
        <strong className="text-[11px]">B</strong>
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        title="Italic (⌘I)"
      >
        <em className="text-[11px]">I</em>
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        title="Underline (⌘U)"
      >
        <span className="text-[11px] underline">U</span>
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        title="Strikethrough"
      >
        <span className="text-[11px] line-through">S</span>
      </ToolbarBtn>

      <Divider />

      {/* ── Headings ──────────────────────────────────────────────── */}
      <ToolbarBtn
        active={editor.isActive("heading", { level: 1 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        title="Heading 1"
      >
        <span className="text-[10px] font-bold">H1</span>
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive("heading", { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        title="Heading 2"
      >
        <span className="text-[10px] font-bold">H2</span>
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive("heading", { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        title="Heading 3"
      >
        <span className="text-[10px] font-bold">H3</span>
      </ToolbarBtn>

      <Divider />

      {/* ── Alignment ─────────────────────────────────────────────── */}
      <ToolbarBtn
        active={editor.isActive({ textAlign: "left" })}
        onClick={() => editor.chain().focus().setTextAlign("left").run()}
        title="Align left"
      >
        <AlignIcon align="left" />
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive({ textAlign: "center" })}
        onClick={() => editor.chain().focus().setTextAlign("center").run()}
        title="Align center"
      >
        <AlignIcon align="center" />
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive({ textAlign: "right" })}
        onClick={() => editor.chain().focus().setTextAlign("right").run()}
        title="Align right"
      >
        <AlignIcon align="right" />
      </ToolbarBtn>

      <ToolbarBtn
        active={editor.isActive({ textAlign: "justify" })}
        onClick={() => editor.chain().focus().setTextAlign("justify").run()}
        title="Justify"
      >
        <AlignIcon align="justify" />
      </ToolbarBtn>
    </BubbleMenu>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ToolbarBtn({
  children,
  active,
  onClick,
  title,
}: {
  children: React.ReactNode;
  active: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      onMouseDown={(e) => {
        e.preventDefault(); // prevent editor blur before command fires
        onClick();
      }}
      title={title}
      className={[
        "w-7 h-7 rounded-md flex items-center justify-center transition-colors text-paper",
        active ? "bg-paper/20" : "hover:bg-paper/10",
      ].join(" ")}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="w-px h-4 bg-paper/20 mx-0.5" />;
}

function AlignIcon({ align }: { align: "left" | "center" | "right" | "justify" }) {
  const lines = {
    left:    [[2, 8], [2, 6], [2, 7], [2, 5]],
    center:  [[3, 6], [1, 6], [2, 6], [2, 4]],
    right:   [[4, 8], [2, 6], [3, 7], [3, 5]],
    justify: [[2, 8], [2, 6], [2, 7], [2, 6]],
  } as const;

  const widths = lines[align];

  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      {[2, 4, 6, 8].map((y, i) => (
        <rect
          key={y}
          x={widths[i]![0]}
          y={y - 1}
          width={widths[i]![1]}
          height={1.2}
          rx={0.5}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
