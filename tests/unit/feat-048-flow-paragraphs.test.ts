import { expect, it } from "vitest";
import { flowParagraphs } from "../../packages/core/src";
import { readOnlyFlowPage } from "../../apps/mobile/lib/flow-page";

it("flowParagraphs turns a hard break into a space and joins a blockquote's paragraphs", () => {
  const doc = { type: "doc", content: [
    { type: "paragraph", content: [{ type: "text", text: "Line" }, { type: "hardBreak" }, { type: "text", text: "two" }] },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "One." }] }, { type: "paragraph", content: [{ type: "text", text: "Two." }] }] },
  ] };
  expect(flowParagraphs(doc)).toEqual(["Line two", "One. Two."]);
});

it("flowParagraphs drops whitespace-only nodes", () => {
  expect(flowParagraphs({ content: [{ type: "paragraph", content: [{ type: "text", text: "   " }] }] })).toEqual([]);
});

it("readOnlyFlowPage ignores a flow whose content is not an array", () => {
  expect(readOnlyFlowPage({ blocks: [], flow: { type: "doc", content: "x" } })).toBeNull();
  expect(readOnlyFlowPage({ blocks: [], flow: null })).toBeNull();
});
