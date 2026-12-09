import { expect, it } from "vitest";
import { readerPaperTones } from "../../packages/config/theme";

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/i);
  const toLinear = (offset: number) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(1) + 0.7152 * toLinear(3) + 0.0722 * toLinear(5);
}

it("[REQ-039.a] all five paper tones have a text contrast ratio of at least 4.5 to 1", () => {
  const names = ["cream", "sepia", "paper", "night", "truedark"] as const;
  for (const name of names) {
    const { bg, fg } = readerPaperTones[name];
    const background = luminance(bg);
    const foreground = luminance(fg);
    const ratio = (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
    expect.soft(ratio, name).toBeGreaterThanOrEqual(4.5);
  }
});
