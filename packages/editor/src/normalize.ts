import type { FlowDoc } from "@manifest/types";

// Editor JSON → flow content: unset (null) attributes are dropped so the result passes FlowDocSchema.

type Json = { [key: string]: unknown };
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

function cleanAttrs(attrs: unknown): Json | undefined {
  if (!isObject(attrs)) return undefined;
  const kept = Object.fromEntries(Object.entries(attrs).filter(([, value]) => value !== null && value !== undefined));
  return Object.keys(kept).length ? kept : undefined;
}

function cleanNode(node: Json): Json {
  const result: Json = { type: node.type };
  if (node.type === "text") {
    result.text = node.text ?? "";
    const marks = Array.isArray(node.marks)
      ? node.marks.filter(isObject).map((mark) => {
        const attrs = cleanAttrs(mark.attrs);
        return attrs ? { type: mark.type, attrs } : { type: mark.type };
      })
      : [];
    if (marks.length) result.marks = marks;
    return result;
  }
  const attrs = cleanAttrs(node.attrs);
  if (attrs) result.attrs = attrs;
  if (Array.isArray(node.content) && node.content.length) result.content = node.content.filter(isObject).map(cleanNode);
  return result;
}

/** The flow content of an editor's JSON (`editor.getJSON()`). */
export function flowDocFromEditor(json: unknown): FlowDoc {
  const content = isObject(json) && Array.isArray(json.content) ? json.content.filter(isObject).map(cleanNode) : [];
  return { type: "doc", content } as FlowDoc;
}
