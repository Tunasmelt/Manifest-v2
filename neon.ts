import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: true,
  // FEAT-006 (ADR-008): image zones are private, read through the editor; avatars are public.
  buckets: {
    "document-images": { access: "private" },
    avatars: { access: "public_read" },
  },
  // FEAT-007 (ADR-008): scheduled publish runs every minute, so a due draft is public within 60 seconds.
  functions: {
    publish: { name: "Scheduled publish", source: "./functions/neon/publish-entry.ts" },
  },
  triggers: {
    publisheveryminute: { type: "schedule", function: "publish", cron: "* * * * *" },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
