import { Extension, Mark, Node, mergeAttributes, type AnyExtension } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { isSafeLinkHref } from "./links";

// COMP-11 (FEAT-046): the TipTap extensions for flow content (FlowDocSchema). The web editor and the reader
// (renderFlowHTML) both use them, so both show the same markup.

export const HIGHLIGHT_COLORS = ["gold", "ember", "sage", "stone"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];
export const FLOAT_ALIGNS = ["left", "right", "center"] as const;
export type FloatAlign = (typeof FLOAT_ALIGNS)[number];
export const TEXT_TYPES = ["paragraph", "heading", "highlightParagraph"] as const;

/** The same-origin address of a stored image. */
export const imageSrc = (storagePath: string) => `/api/images/${storagePath}`;

export const clampWidth = (width: number) => Math.min(100, Math.max(20, Math.round(Number.isFinite(width) ? width : 50)));

/** The inline style of a float image: floated left or right at a width percentage, or centered on its own line. */
export function floatImageStyle(align: string, width: number): string {
  const percent = `${clampWidth(width)}%`;
  if (align === "left") return `float: left; width: ${percent}; margin: 0 1em 0.5em 0`;
  if (align === "right") return `float: right; width: ${percent}; margin: 0 0 0.5em 1em`;
  return `display: block; clear: both; width: ${percent}; margin: 0 auto 0.5em`;
}

/** A stable id on text nodes, so comments anchored to a converted block still resolve (EC-1). */
const BlockIds = Extension.create({
  name: "flowBlockIds",
  addGlobalAttributes() {
    return [{
      types: ["paragraph", "heading", "blockquote", "highlightParagraph"],
      attributes: {
        blockId: {
          default: null,
          keepOnSplit: false,
          parseHTML: (element) => element.getAttribute("data-block-id"),
          renderHTML: (attributes) => (attributes.blockId ? { "data-block-id": attributes.blockId } : {}),
        },
      },
    }];
  },
});

/** A quote holds paragraphs only (FlowBlockquoteSchema). */
const FlowBlockquote = Node.create({
  name: "blockquote",
  group: "block",
  content: "paragraph+",
  defining: true,
  parseHTML() { return [{ tag: "blockquote" }]; },
  renderHTML({ HTMLAttributes }) { return ["blockquote", HTMLAttributes, 0]; },
});

const FlowHighlightParagraph = Node.create({
  name: "highlightParagraph",
  group: "block",
  content: "inline*",
  addAttributes() {
    return {
      color: {
        default: "gold",
        rendered: false,
        parseHTML: (element) => {
          const color = element.getAttribute("data-highlight");
          return (HIGHLIGHT_COLORS as readonly string[]).includes(color ?? "") ? color : "gold";
        },
      },
    };
  },
  parseHTML() { return [{ tag: "p[data-highlight]", priority: 60 }]; },
  renderHTML({ node, HTMLAttributes }) {
    const color = String(node.attrs.color);
    return ["p", mergeAttributes({ "data-highlight": color, class: `flow-highlight flow-highlight--${color}` }, HTMLAttributes), 0];
  },
});

/** Only http, https and mailto addresses are kept; others are dropped when pasted and never rendered. */
const FlowLink = Mark.create({
  name: "link",
  priority: 1000,
  inclusive: false,
  keepOnSplit: false,
  addAttributes() {
    return { href: { default: null, rendered: false, parseHTML: (element) => element.getAttribute("href")?.trim() ?? null } };
  },
  parseHTML() {
    const safe = (element: HTMLElement | string) => isSafeLinkHref((element as HTMLElement).getAttribute("href") ?? "");
    return [
      // A link with an unsafe address is dropped with its text.
      { tag: "a[href]", priority: 60, ignore: true, getAttrs: (element) => (safe(element) ? false : null) },
      { tag: "a[href]", getAttrs: (element) => (safe(element) ? null : false) },
    ];
  },
  renderHTML({ mark }) {
    const href = String(mark.attrs.href ?? "").trim();
    return ["a", isSafeLinkHref(href) ? { href, rel: "noopener noreferrer nofollow" } : {}, 0];
  },
});

const pathFromImage = (element: HTMLElement) => {
  const src = element.querySelector("img")?.getAttribute("src") ?? "";
  return src.startsWith("/api/images/") ? decodeURI(src.slice("/api/images/".length)) : element.getAttribute("data-storage-path") ?? "";
};

/** A photo from the photo tray, floated beside the text (FloatImageAttrsSchema). */
export const FloatImage = Node.create({
  name: "floatImage",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      storagePath: { default: "", rendered: false, parseHTML: pathFromImage },
      width: { default: 50, rendered: false, parseHTML: (element) => clampWidth(parseFloat(element.style.width)) },
      align: {
        default: "center",
        rendered: false,
        parseHTML: (element) => {
          const align = element.getAttribute("data-align");
          return (FLOAT_ALIGNS as readonly string[]).includes(align ?? "") ? align : "center";
        },
      },
      alt: { default: null, rendered: false, parseHTML: (element) => element.querySelector("img")?.getAttribute("alt") || null },
      blockId: { default: null, rendered: false, parseHTML: (element) => element.getAttribute("data-block-id") },
    };
  },
  parseHTML() {
    return [{ tag: "figure[data-float-image]", getAttrs: (element) => (pathFromImage(element as HTMLElement) ? null : false) }];
  },
  renderHTML({ node }) {
    const { storagePath, width, align, alt, blockId } = node.attrs;
    return ["figure", {
      "data-float-image": "",
      "data-align": align,
      ...(blockId ? { "data-block-id": blockId } : {}),
      style: floatImageStyle(align, width),
    }, ["img", { src: imageSrc(storagePath), alt: alt ?? "" }]];
  },
});

/** The extensions for flow content; `floatImage` may be replaced by an editor version with a node view. */
export function flowExtensions(floatImage: AnyExtension = FloatImage): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      blockquote: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      code: false,
      codeBlock: false,
      strike: false,
      horizontalRule: false,
      dropcursor: false,
      gapcursor: false,
    }),
    FlowBlockquote,
    FlowHighlightParagraph,
    Underline,
    FlowLink,
    TextAlign.configure({ types: [...TEXT_TYPES], alignments: ["left", "center", "right", "justify"] }),
    BlockIds,
    floatImage,
  ];
}
