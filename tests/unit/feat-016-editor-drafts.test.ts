import { expect, it } from "vitest";
import { buildPageContent, getPageText } from "../../apps/mobile/lib/editor-drafts";

it("reads soft returns and paragraph breaks back from mobile page content", () => {
  const text = "First line\nSecond line\n\nA new paragraph";

  expect(getPageText(buildPageContent({ blocks: [] }, text))).toBe(text);
});
