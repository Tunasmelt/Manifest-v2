/**
 * publish-scheduled — Supabase Edge Function
 *
 * Flips content_state → 'public' for any draft document whose
 * scheduled_publish_at timestamp is in the past.
 *
 * Deploy:  supabase functions deploy publish-scheduled
 * Trigger: Supabase cron (Dashboard → Edge Functions → Schedules) — every 5 min
 *          OR pg_cron via migration 20240021000000_scheduled_publish_cron.sql
 *          OR an external cron that POSTs to the function URL with the service key.
 *
 * The function is also callable manually via:
 *   curl -X POST https://<ref>.supabase.co/functions/v1/publish-scheduled \
 *     -H "Authorization: Bearer <service_role_key>"
 */

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req: Request) => {
  // Handle CORS pre-flight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Only allow POST (from cron scheduler) or GET (manual inspection)
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  const supabaseUrl     = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey  = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Use service role to bypass RLS — this function must publish on behalf of any user
  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("documents")
    .update({
      content_state:        "public",
      scheduled_publish_at: null,
      updated_at:           now,
    })
    .eq("content_state", "draft")
    .not("scheduled_publish_at", "is", null)
    .lte("scheduled_publish_at", now)
    .select("id, title, owner_id");

  if (error) {
    console.error("publish-scheduled error:", error.message);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const published = data ?? [];
  console.log(`publish-scheduled: published ${published.length} document(s)`);

  return new Response(
    JSON.stringify({
      ok:        true,
      published: published.length,
      docs:      published.map((d) => ({ id: d.id, title: d.title })),
      timestamp: now,
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
});
