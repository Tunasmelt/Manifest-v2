// FEAT-007 Neon Function `publish`, run every minute by a schedule trigger in neon.ts (ADR-008).
// Publishing due drafts is idempotent, so the endpoint needs no caller check. Imports no Firebase module.
import { createEditorPool } from "./editor";
import { createScheduledPublishHandler } from "./publish";

const { DATABASE_URL, MANIFEST_NEON_RUNTIME_DATABASE_URL } = process.env;
const connectionString = MANIFEST_NEON_RUNTIME_DATABASE_URL ?? DATABASE_URL;
if (!connectionString) throw new Error("Scheduled publish requires a database URL.");

export default {
  fetch: createScheduledPublishHandler(createEditorPool(connectionString)),
};
