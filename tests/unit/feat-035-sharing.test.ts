import { expect, it } from "vitest";
import { copyMobileDraftLink, createMobileSharingController, openMobileEditing } from "../../apps/mobile/lib/sharing";

it("keeps a rejected save and never refreshes or copies its draft link", async () => {
  const failure = new Error("Writing is still recoverable");
  let sideEffects = 0;
  await expect(copyMobileDraftLink("document", "author", "https://review.example", {
    flush: async () => { throw failure; },
    open: async () => { sideEffects++; throw new Error("must not open"); },
    copy: async () => { sideEffects++; return true; },
  })).rejects.toBe(failure);
  expect(sideEffects).toBe(0);
});

it("keeps an exact retry input when a collaborator read is unavailable", async () => {
  const controller = createMobileSharingController("document", async () => { throw new Error("Unavailable"); });
  controller.setUsername("  Writer_Name  ");
  controller.setRole("commenter");
  expect(await controller.load()).toBe(false);
  expect(controller.snapshot()).toMatchObject({ status: "error", username: "  Writer_Name  ", role: "commenter", busy: false });
  expect(controller.snapshot().error).toBeTruthy();
});

it("does not substitute a shared-list grant for a rejected authenticated document read", async () => {
  const failure = new Error("Document access was revoked");
  let sharedReads = 0;
  await expect(openMobileEditing("document", "editor", {
    open: async () => { throw failure; },
    shared: async () => { sharedReads++; return []; },
  })).rejects.toBe(failure);
  expect(sharedReads).toBe(0);
});
