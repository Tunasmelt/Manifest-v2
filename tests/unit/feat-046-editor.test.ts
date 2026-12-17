import { expect, it } from "vitest";
import { FlowDocSchema } from "../../packages/types/src/flow";

// FEAT-046 packages/editor (COMP-11): link safety, page overflow moves and the shared flow markup.

it("isSafeLinkHref accepts only http, https and mailto addresses", async () => {
  const { isSafeLinkHref } = await import("../../packages/editor/src");
  for (const href of ["https://example.com/page", "http://example.com", "mailto:ada@example.com", "  HTTPS://Example.com "]) {
    expect(isSafeLinkHref(href), href).toBe(true);
  }
  for (const href of ["javascript:alert(1)", " JavaScript:alert(1)", "ftp://files.example/report", "data:text/html,x", "/relative", "", "java\nscript:alert(1)"]) {
    expect(isSafeLinkHref(href), href).toBe(false);
  }
});

const p = (text: string) => ({ type: "paragraph" as const, content: [{ type: "text" as const, text }] });
const doc = (...content: ReturnType<typeof p>[]) => ({ type: "doc" as const, content });

it("moveOverflow moves the nodes after the first split to the start of the next page, or to a new page after it", async () => {
  const { moveOverflow } = await import("../../packages/editor/src");
  const splits = [{ items: [{ index: 0 }] }, { items: [{ index: 1 }] }, { items: [{ index: 2 }] }];
  const into = moveOverflow([doc(p("a"), p("b"), p("c")), doc(p("d"))], 0, splits);
  expect(into).toEqual({ pages: [doc(p("a")), doc(p("b"), p("c"), p("d"))], created: false });
  const appended = moveOverflow([doc(p("x")), doc(p("a"), p("b"))], 1, [{ items: [{ index: 0 }] }, { items: [{ index: 1 }] }]);
  expect(appended).toEqual({ pages: [doc(p("x")), doc(p("a")), doc(p("b"))], created: true });
  // A node split by lines stays whole on the page where it starts; one split moves nothing.
  const lines = moveOverflow([doc(p("a"), p("b"))], 0, [{ items: [{ index: 0 }, { index: 1, toLine: 2 }] }, { items: [{ index: 1, fromLine: 2 }] }]);
  expect(lines).toEqual({ pages: [doc(p("a"), p("b"))], created: false });
  // A fresh next page holding one empty paragraph is replaced by the moved nodes.
  const fresh = moveOverflow([doc(p("a"), p("b")), { type: "doc", content: [{ type: "paragraph" }] }], 0, splits.slice(0, 2));
  expect(fresh.pages[1]).toEqual(doc(p("b")));
});

const flow = {
  type: "doc" as const,
  content: [
    { type: "heading" as const, attrs: { level: 2 as const, blockId: "h" }, content: [{ type: "text" as const, text: "Title <script>" }] },
    { type: "paragraph" as const, attrs: { textAlign: "center" as const }, content: [
      { type: "text" as const, text: "bold", marks: [{ type: "bold" as const }] },
      { type: "text" as const, text: "link", marks: [{ type: "link" as const, attrs: { href: "https://example.com/?a=1&b=\"2\"" } }] },
      { type: "text" as const, text: "unsafe", marks: [{ type: "link" as const, attrs: { href: "javascript:alert(1)" } }] },
    ] },
    { type: "floatImage" as const, attrs: { storagePath: "document-images/u/d/tray/p.png", width: 35, align: "right" as const, alt: "A \"photo\"" } },
    { type: "highlightParagraph" as const, attrs: { color: "sage" as const }, content: [{ type: "text" as const, text: "sage" }] },
    { type: "blockquote" as const, content: [{ type: "paragraph" as const, content: [{ type: "text" as const, text: "quoted" }] }] },
  ],
};

it("renderFlowHTML renders flow content through the shared extensions with escaped text and safe links only", async () => {
  const { renderFlowHTML } = await import("../../packages/editor/src");
  const html = renderFlowHTML(flow);
  expect(html).toContain('<h2 data-block-id="h">Title &lt;script&gt;</h2>');
  expect(html).toContain('style="text-align: center"');
  expect(html).toContain("<strong>bold</strong>");
  expect(html).toContain('href="https://example.com/?a=1&amp;b=&quot;2&quot;"');
  expect(html).not.toContain("javascript:");
  expect(html).toMatch(/<figure [^>]*style="[^"]*float: right[^"]*width: 35%[^"]*"[^>]*><img src="\/api\/images\/document-images\/u\/d\/tray\/p\.png" alt="A &quot;photo&quot;"/);
  expect(html).toMatch(/<p [^>]*data-highlight="sage"[^>]*>sage<\/p>/);
  expect(html).toContain("<blockquote><p>quoted</p></blockquote>");
});

it("pasted HTML parses to flow content with safe links only and no unknown nodes or marks", async () => {
  const { Window } = await import("happy-dom");
  const { parseFlowDOM } = await import("../../packages/editor/src");
  const window = new Window();
  const root = window.document.createElement("div");
  root.innerHTML = '<p>Pasted <strong>strong words</strong> and <a href="javascript:alert(1)">unsafe link</a> and ' +
    '<a href="https://safe.example/">safe link</a></p><table><tbody><tr><td>Cell words</td></tr></tbody></table>' +
    '<p><s>struck words</s> <span style="color:red" data-x="1">span words</span></p>';
  const flow = parseFlowDOM(root as never);
  expect(FlowDocSchema.safeParse(flow).success).toBe(true);
  const runs = flow.content.flatMap((node) => ("content" in node ? node.content ?? [] : []) as { text?: string; marks?: { type: string; attrs?: { href?: string } }[] }[]);
  expect(runs.find((run) => run.text === "safe link")?.marks).toEqual([{ type: "link", attrs: { href: "https://safe.example/" } }]);
  expect(runs.some((run) => run.text?.includes("unsafe link")), "an unsafe link is dropped with its text").toBe(false);
  expect(JSON.stringify(flow)).not.toMatch(/javascript:|color:red|"strike"|"table"|data-x/);
  await window.happyDOM.close();
});

it("flowDocFromEditor turns editor JSON into flow content that passes FlowDocSchema", async () => {
  const { flowDocFromEditor } = await import("../../packages/editor/src");
  const editorJson = {
    type: "doc",
    content: [
      { type: "paragraph", attrs: { textAlign: null, blockId: null }, content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "https://x.example/" } }] }] },
      { type: "floatImage", attrs: { storagePath: "document-images/p.png", width: 40, align: "left", alt: null, blockId: null } },
      { type: "highlightParagraph", attrs: { color: "gold", textAlign: "right", blockId: "b" } },
    ],
  };
  const result = flowDocFromEditor(editorJson);
  expect(FlowDocSchema.safeParse(result).success).toBe(true);
  expect(result.content[0]).toEqual({ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "https://x.example/" } }] }] });
  expect(result.content[1]).toEqual({ type: "floatImage", attrs: { storagePath: "document-images/p.png", width: 40, align: "left" } });
  expect(result.content[2]).toEqual({ type: "highlightParagraph", attrs: { color: "gold", textAlign: "right", blockId: "b" } });
});
