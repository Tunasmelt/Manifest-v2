"use client";

import { useEffect, useReducer, useRef, useState, type FormEvent, type ReactNode } from "react";
import { HIGHLIGHT_COLORS, NodeSelection, isSafeLinkHref, type Editor } from "@manifest/editor";

// FEAT-046 REQ-155/157: the selection toolbar (marks, headings, quote, highlight paragraph, alignment, link) shown
// for a text range, and the image toolbar (align, remove) shown for a selected float image.

export const LINK_ERROR = "Use an address that starts with http://, https:// or mailto:";

const barStyle = {
  display: "flex", flexWrap: "wrap", alignItems: "center", gap: 4, padding: 4, borderRadius: 8,
  background: "#1C1815", border: "1px solid #332C25", color: "#F2EDE3", fontSize: 12,
} as const;

function useEditorState(editor: Editor, onSelection?: () => void) {
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const selectionChanged = useRef(onSelection);
  selectionChanged.current = onSelection;
  useEffect(() => {
    const update = () => rerender();
    const moved = () => selectionChanged.current?.();
    editor.on("transaction", update);
    editor.on("selectionUpdate", moved);
    return () => {
      editor.off("transaction", update);
      editor.off("selectionUpdate", moved);
    };
  }, [editor]);
}

function ToolButton({ label, active, onPress, children, expanded, disabled }: {
  label: string; active?: boolean; onPress: () => void; children: ReactNode; expanded?: boolean; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      aria-expanded={expanded}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
      style={{
        minHeight: 32, minWidth: 32, padding: "0 8px", borderRadius: 6, cursor: "pointer", border: "none",
        background: active ? "#D4A24C" : "transparent", color: active ? "#14110F" : "#F2EDE3",
      }}
    >
      {children}
    </button>
  );
}

/** Sets the text block type, keeping its blockId and alignment; the same type again goes back to a paragraph. */
function setTextBlock(editor: Editor, type: string, attrs: Record<string, unknown>) {
  const parent = editor.state.selection.$from.parent;
  const keep = { blockId: parent.attrs.blockId ?? null, textAlign: parent.attrs.textAlign ?? null };
  const same = parent.type.name === type && Object.entries(attrs).every(([key, value]) => parent.attrs[key] === value);
  editor.chain().setNode(same ? "paragraph" : type, same ? keep : { ...keep, ...attrs }).run();
}

const capital = (value: string) => value[0]!.toUpperCase() + value.slice(1);

export function SelectionToolbar({ editor }: { editor: Editor }) {
  const [menu, setMenu] = useState<"heading" | "highlight" | "link" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  useEditorState(editor, () => { setMenu(null); setError(null); });

  const { selection } = editor.state;
  if (!editor.isEditable || selection.empty || selection.toJSON().type !== "text") return null;

  const linked = editor.isActive("link");
  const toggle = (next: typeof menu) => { setError(null); setMenu(menu === next ? null : next); };
  function submitLink(event: FormEvent) {
    event.preventDefault();
    const href = (linkInput.current?.value ?? "").trim();
    if (!isSafeLinkHref(href)) { setError(LINK_ERROR); return; }
    editor.chain().setMark("link", { href }).run();
    setError(null);
    setMenu(null);
  }

  return (
    <div role="toolbar" aria-label="Text formatting" style={barStyle}>
      <ToolButton label="Bold" active={editor.isActive("bold")} onPress={() => editor.chain().toggleBold().run()}><strong>B</strong></ToolButton>
      <ToolButton label="Italic" active={editor.isActive("italic")} onPress={() => editor.chain().toggleItalic().run()}><em>I</em></ToolButton>
      <ToolButton label="Underline" active={editor.isActive("underline")} onPress={() => editor.chain().toggleUnderline().run()}><u>U</u></ToolButton>
      <ToolButton label="Heading" expanded={menu === "heading"} active={editor.isActive("heading")} onPress={() => toggle("heading")}>H</ToolButton>
      {menu === "heading" && ([1, 2, 3] as const).map((level) => (
        <ToolButton key={level} label={`Heading ${level}`} active={editor.isActive("heading", { level })}
          onPress={() => { setTextBlock(editor, "heading", { level }); setMenu(null); }}>{`H${level}`}</ToolButton>
      ))}
      <ToolButton label="Quote" active={editor.isActive("blockquote")} onPress={() => editor.chain().toggleWrap("blockquote").run()}>“</ToolButton>
      <ToolButton label="Highlight" expanded={menu === "highlight"} active={editor.isActive("highlightParagraph")} onPress={() => toggle("highlight")}>Highlight</ToolButton>
      {menu === "highlight" && HIGHLIGHT_COLORS.map((color) => (
        <ToolButton key={color} label={capital(color)} active={editor.isActive("highlightParagraph", { color })}
          onPress={() => { setTextBlock(editor, "highlightParagraph", { color }); setMenu(null); }}>{capital(color)}</ToolButton>
      ))}
      {(["left", "center", "right"] as const).map((align) => (
        <ToolButton key={align} label={`Align ${align}`} active={editor.isActive({ textAlign: align })}
          onPress={() => editor.chain().setTextAlign(align).run()}>{capital(align)}</ToolButton>
      ))}
      <ToolButton label="Link" expanded={menu === "link"} active={linked} onPress={() => toggle("link")}>Link</ToolButton>
      {linked && <ToolButton label="Remove link" onPress={() => editor.chain().extendMarkRange("link").unsetMark("link").run()}>Unlink</ToolButton>}
      {menu === "link" && (
        <form onSubmit={submitLink} style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <input
            ref={linkInput}
            aria-label="Link address"
            name="href"
            placeholder="https://"
            defaultValue={String(editor.getAttributes("link").href ?? "")}
            onChange={() => setError(null)}
            style={{ minHeight: 32, padding: "0 8px", borderRadius: 6, border: "1px solid #50463A", background: "#14110F", color: "#F2EDE3" }}
          />
          <button type="submit" style={{ minHeight: 32, padding: "0 8px", borderRadius: 6 }}>Apply</button>
          {error && <p role="alert" style={{ margin: 0, color: "#E8A08A" }}>{error}</p>}
        </form>
      )}
    </div>
  );
}

export function ImageToolbar({ editor }: { editor: Editor }) {
  useEditorState(editor);
  const { selection } = editor.state;
  if (!editor.isEditable || !(selection instanceof NodeSelection) || selection.node.type.name !== "floatImage") return null;
  const { node, from } = selection;
  const setAlign = (align: string) => {
    const { state, view } = editor;
    const tr = state.tr.setNodeMarkup(from, undefined, { ...node.attrs, align });
    view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, from)));
  };
  return (
    <div role="toolbar" aria-label="Image" style={barStyle}>
      {(["left", "center", "right"] as const).map((align) => (
        <ToolButton key={align} label={capital(align)} active={node.attrs.align === align} onPress={() => setAlign(align)}>{capital(align)}</ToolButton>
      ))}
      <ToolButton label="Remove" onPress={() => editor.chain().deleteSelection().run()}>Remove</ToolButton>
    </div>
  );
}
