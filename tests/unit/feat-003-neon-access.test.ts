import { describe, expect, it } from "vitest";
import {
  documentAccess, documentChangeAllowed, ownRecordAccess, storageUploadAllowed, writingSessionChangeAllowed,
} from "../../functions/neon/access";

const doc = { ownerId: "a", contentState: "draft" as const, collaborators: { b: "editor" as const } };

describe("FEAT-003 Neon access policy", () => {
  it("the owner manages; an editor writes but does not manage; a stranger gets nothing on a draft", () => {
    expect(documentAccess(doc, "a")).toEqual({ read: true, comment: true, write: true, manage: true });
    expect(documentAccess(doc, "b")).toEqual({ read: true, comment: true, write: true, manage: false });
    expect(documentAccess(doc, "c")).toEqual({ read: false, comment: false, write: false, manage: false });
  });

  it("a private document with no collaborators reaches only its owner", () => {
    const own = { ownerId: "a", contentState: "private" as const };
    expect(documentAccess(own, "a").write).toBe(true);
    expect(documentAccess(own, null).read).toBe(false);
  });

  it("an owner change is denied with a reason", () => {
    const result = documentChangeAllowed(doc, { ...doc, ownerId: "b" }, "a");
    expect(result.ok).toBe(false);
  });

  it("own records and writing sessions", () => {
    expect(ownRecordAccess("a", "a")).toEqual({ ok: true });
    expect(ownRecordAccess("a", null).ok).toBe(false);
    expect(writingSessionChangeAllowed(3, 4)).toEqual({ ok: true });
    expect(writingSessionChangeAllowed(3, 2).ok).toBe(false);
  });

  it("uploads only images into the caller's folder", () => {
    expect(storageUploadAllowed({ path: "avatars/a/x.png", contentType: "image/png", size: 1 }, "a")).toEqual({ ok: true });
    expect(storageUploadAllowed({ path: "avatars/a/sub/x.png", contentType: "image/png", size: 1 }, "a").ok).toBe(false);
  });
});
