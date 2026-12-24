import { expect, it } from "vitest";
import { createMobileAuthorController, createMobileFollowingController, createMobileCollectionController } from "../../apps/mobile/lib/public-discovery";

it("reports a failed author read without submitting a follow or inventing profile counts", async () => {
  const commands: string[] = [];
  const controller = createMobileAuthorController({ username: "missing" }, "viewer", async command => {
    commands.push(command.kind);
    throw new Error("Unavailable");
  });
  expect(await controller.load()).toBe(false);
  expect(controller.snapshot()).toMatchObject({ status: "error", profile: null, documents: [], busy: false });
  expect(controller.snapshot().error).toBeTruthy();
  expect(await controller.setFollowing(true)).toBe(false);
  expect(commands).toEqual(["profile"]);
});

it("keeps an unavailable collection distinct from an acknowledged empty collection", async () => {
  const controller = createMobileCollectionController("missing", async () => { throw new Error("Unavailable"); });
  expect(await controller.load()).toBe(false);
  expect(controller.snapshot()).toMatchObject({ status: "error", collection: null, collections: [], busy: false });
  expect(controller.snapshot().error).toBeTruthy();
});

it("does not read a personalized Following feed without a signed-in viewer", async () => {
  let reads = 0;
  const controller = createMobileFollowingController(null, async () => { reads++; throw new Error("must not read"); });
  expect(await controller.load()).toBe(false);
  expect(controller.snapshot()).toMatchObject({ status: "error", documents: [], busy: false });
  expect(controller.snapshot().error).toBeTruthy();
  expect(reads).toBe(0);
});
