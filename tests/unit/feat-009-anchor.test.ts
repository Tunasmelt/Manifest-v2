import { expect, it } from "vitest";
import { anchorQuote } from "../../packages/core/src/anchor";
import { readerBlockText } from "../../packages/types/src/highlight";

it("keeps an exact anchor and refuses to guess among multiple moved quotes", () => {
  const original = { startOffset: 0, endOffset: 4 };
  expect(anchorQuote("gate then gate", "gate", original)).toEqual(original);
  expect(anchorQuote("a gate near another gate", "gate", original)).toBeNull();
  expect(anchorQuote("a gate", "gate", original)).toEqual({ startOffset: 2, endOffset: 6 });
  expect(readerBlockText('{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"🌲"},{"type":"hardBreak"},{"type":"text","text":"gate"}]}]}'))
    .toBe("🌲gate");
});
