import type { CanvasBlock, ImageZoneBlock, TextBlock } from "@manifest/types";

/**
 * Reflows text blocks around image zones on a canvas.
 *
 * For each text block, we find all image zones that overlap it vertically
 * (using the text block's starting Y as the reference point and assuming
 * text extends ~40% of the canvas height by default).
 *
 * When overlap is detected, the text block is shifted horizontally to the
 * side with the most available space.
 *
 * Returns a new blocks array with updated text block coordinates.
 * Image zone coordinates are never mutated.
 */
export function reflowTextBlocks(blocks: CanvasBlock[]): CanvasBlock[] {
  const images = blocks.filter((b): b is ImageZoneBlock => b.type === "image");
  if (images.length === 0) return blocks;

  return blocks.map((block) => {
    if (block.type !== "text") return block;

    const TEXT_HEIGHT_ESTIMATE = 40; // % of canvas
    const textTop    = block.y;
    const textBottom = block.y + TEXT_HEIGHT_ESTIMATE;
    const textLeft   = block.x;
    const textRight  = block.x + block.width;

    let availLeft  = textLeft;
    let availRight = textRight;

    for (const img of images) {
      const imgTop    = img.y;
      const imgBottom = img.y + img.height;
      const imgLeft   = img.x;
      const imgRight  = img.x + img.width;

      // Vertical overlap?
      if (imgBottom < textTop || imgTop > textBottom) continue;

      // Horizontal overlap?
      if (imgRight <= textLeft || imgLeft >= textRight) continue;

      // Compute which side has more usable space
      const spaceIfLeft  = imgLeft - textLeft;         // text width if placed left of image
      const spaceIfRight = textRight - imgRight;        // text width if placed right of image

      if (spaceIfLeft >= spaceIfRight && spaceIfLeft > 5) {
        // Keep text on the left — shrink right edge
        availRight = Math.min(availRight, imgLeft);
      } else if (spaceIfRight > 5) {
        // Push text to the right — push left edge
        availLeft = Math.max(availLeft, imgRight);
      }
      // If neither side has >5% available, leave the block as-is
    }

    const newWidth = availRight - availLeft;
    if (newWidth < 5) return block; // don't collapse block to nothing

    // Only emit an update if coordinates actually changed
    if (availLeft === textLeft && newWidth === block.width) return block;

    return { ...block, x: availLeft, width: newWidth } satisfies TextBlock;
  });
}
