import { getSchema } from "@tiptap/core";
import { DOMParser, type DOMOutputSpec, type Mark as PMMark, type Node as PMNode, type Schema } from "@tiptap/pm/model";
import type { FlowDoc } from "@manifest/types";
import { flowExtensions } from "./extensions";
import { flowDocFromEditor } from "./normalize";

// renderFlowHTML: flow content as HTML through the shared extensions' renderHTML, without a DOM (server or client).

let schema: Schema | undefined;
/** The ProseMirror schema of flow content. */
export function flowSchema(): Schema {
  schema ??= getSchema(flowExtensions());
  return schema;
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const escapeText = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");
const escapeAttribute = (value: string) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\u00a0/g, "&nbsp;");

function isAttributes(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !("nodeType" in value);
}

/** Serialises a DOMOutputSpec; `hole` is the HTML of the content that goes where the spec has 0. */
function specToHTML(spec: DOMOutputSpec, hole: string): string {
  if (typeof spec === "string") return escapeText(spec);
  if (!Array.isArray(spec)) throw new Error("Flow markup must be an array spec.");
  const [rawTag, ...rest] = spec as unknown as [string, ...unknown[]];
  const tag = String(rawTag).split(" ").pop()!.toLowerCase();
  let children = rest;
  let attributes = "";
  if (isAttributes(children[0])) {
    for (const [name, value] of Object.entries(children[0])) {
      if (value === null || value === undefined || value === false) continue;
      attributes += ` ${name}="${escapeAttribute(String(value))}"`;
    }
    children = children.slice(1);
  }
  if (VOID_TAGS.has(tag)) return `<${tag}${attributes}>`;
  const inner = children.map((child) => (child === 0 ? hole : specToHTML(child as DOMOutputSpec, hole))).join("");
  return `<${tag}${attributes}>${inner}</${tag}>`;
}

function markToHTML(mark: PMMark, inner: string): string {
  const toDOM = mark.type.spec.toDOM;
  return toDOM ? specToHTML(toDOM(mark, true), inner) : inner;
}

function nodeToHTML(node: PMNode): string {
  if (node.isText) {
    let html = escapeText(node.text ?? "");
    for (const mark of [...node.marks].reverse()) html = markToHTML(mark, html);
    return html;
  }
  let inner = "";
  node.forEach((child) => { inner += nodeToHTML(child); });
  const toDOM = node.type.spec.toDOM;
  return toDOM ? specToHTML(toDOM(node), inner) : inner;
}

/** The HTML of each top-level node of flow content, in order. */
export function renderFlowNodesHTML(doc: unknown): string[] {
  const node = flowSchema().nodeFromJSON(doc);
  const parts: string[] = [];
  node.forEach((child) => { parts.push(nodeToHTML(child)); });
  return parts;
}

/** HTML (a DOM element) as flow content, through the same parse rules the editor uses for pasted HTML. */
export function parseFlowDOM(element: Node): FlowDoc {
  return flowDocFromEditor(DOMParser.fromSchema(flowSchema()).parse(element).toJSON());
}

/** Flow content as HTML, the markup the editor shows for the same content. */
export function renderFlowHTML(doc: unknown): string {
  return renderFlowNodesHTML(doc).join("");
}
