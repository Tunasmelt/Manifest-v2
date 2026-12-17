import { expect, it } from "vitest";
import { changeMobilePublication, publicationTime } from "../../apps/mobile/lib/publication";

it("preserves a rejected pending save without calling publication", async () => {
  const failure = new Error("Recoverable save failed");
  let sent = false;
  await expect(changeMobilePublication({ kind: "cancelSchedule", documentId: "document" }, {
    flush: async () => { throw failure; },
    send: async () => { sent = true; throw new Error("must not send"); },
  })).rejects.toBe(failure);
  expect(sent).toBe(false);
});

it("requires exact local date and clock input rather than normalizing it", () => {
  const now = Date.parse("2029-01-01T00:00:00Z");
  for (const [date, time] of [["2030-1-01", "12:00"], ["2030-01-01", "1:00"], ["2030-04-31", "12:00"]]) {
    expect(() => publicationTime(date!, time!, now)).toThrow();
  }
  const local = new Date(2030, 0, 2, 12, 34);
  expect(publicationTime("2030-01-02", "12:34", now)).toBe(local.toISOString());
});
