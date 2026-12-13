import { expect, it } from "vitest";
import { migrateReview } from "../../scripts/migrate-neon-review.mjs";

it("review migrations reject missing branch metadata before database acquisition", async () => {
  let acquired = false;
  const pool = { connect: async () => { acquired = true; throw new Error("unexpected database access"); } };
  await expect(migrateReview(pool, null)).rejects.toThrow(/review|branch/i);
  expect(acquired).toBe(false);
});
