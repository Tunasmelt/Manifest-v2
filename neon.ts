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
    profile: { name: "Profile API", source: "./functions/lib/profile", bundler: "none" },
    editor: { name: "Editor API", source: "./functions/lib/editor", bundler: "none" },
    publish: { name: "Scheduled publish", source: "./functions/lib/publish", bundler: "none" },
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
    return {
      ...(!branch.exists ? { ttl: "7d" } : {}),
      functions: {
        profile: { runtime: "nodejs24" },
        editor: { runtime: "nodejs24" },
        publish: { runtime: "nodejs24" },
      },
    };
  },
});
