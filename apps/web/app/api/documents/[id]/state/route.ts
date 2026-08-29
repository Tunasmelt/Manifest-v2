import { NextRequest, NextResponse } from "next/server";
import { createServerClient, getUser } from "@/lib/supabase/server";

// PATCH /api/documents/[id]/state
// Body: { content_state: "private"|"draft"|"public", scheduled_publish_at?: string|null }
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  let body: unknown;
  try { body = await req.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { content_state, scheduled_publish_at } = body as {
    content_state?: string;
    scheduled_publish_at?: string | null;
  };

  if (!["private", "draft", "public"].includes(content_state ?? "")) {
    return NextResponse.json({ error: "Invalid content_state" }, { status: 400 });
  }

  const supabase = await createServerClient();

  // Verify ownership
  const { data: doc } = await supabase
    .from("documents")
    .select("owner_id, draft_token")
    .eq("id", id)
    .single();

  if (!doc || doc.owner_id !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Build update payload — typed to match the documents row
  type DocUpdate = {
    content_state:        "private" | "draft" | "public";
    scheduled_publish_at: string | null;
    draft_token?:         string;
  };

  const newToken = (content_state === "draft" && !doc.draft_token)
    ? crypto.randomUUID()
    : undefined;

  let scheduledAt: string | null = null;
  if (content_state === "draft" && scheduled_publish_at) {
    const parsed = new Date(scheduled_publish_at);
    if (isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Invalid scheduled_publish_at" }, { status: 400 });
    }
    scheduledAt = parsed.toISOString();
  }

  const update: DocUpdate = {
    content_state:        content_state as "private" | "draft" | "public",
    scheduled_publish_at: scheduledAt,
    ...(newToken ? { draft_token: newToken } : {}),
  };

  const { error } = await supabase
    .from("documents")
    .update(update)
    .eq("id", id)
    .eq("owner_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, draft_token: newToken ?? doc.draft_token });
}
