import { expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";
import { createDocument } from "../../functions/src/documents";

it("rejects a missing document actor before consulting the database", async () => {
  await expect(createDocument({} as Firestore, "", {
    format: "portrait", typographyPreset: "novel",
  })).rejects.toMatchObject({ kind: "forbidden" });
});

it("rejects incomplete cursor requests before consulting Firestore", async () => {
  const { listAuthorDocuments } = await import("@manifest/db/documents");
  await expect(listAuthorDocuments({} as Parameters<typeof listAuthorDocuments>[0], "author", {
    pageSize: 0,
  })).rejects.toMatchObject({ kind: "invalid" });
});
