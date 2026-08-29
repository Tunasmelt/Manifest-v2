import { NextRequest, NextResponse } from "next/server";
import { createServerClient, getUser } from "@/lib/supabase/server";

export const runtime = "nodejs";

// ── POST /api/polls/[pollId]/vote ────────────────────────────────────────────
// Body: { optionId }
// Replaces any existing vote (delete + insert).

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ pollId: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  const { pollId } = await params;

  let body: { optionId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { optionId } = body;
  if (!optionId) return NextResponse.json({ error: "optionId required" }, { status: 400 });

  const supabase = await createServerClient();

  // Verify the option belongs to this poll
  const { data: option } = await supabase
    .from("poll_options")
    .select("id")
    .eq("id", optionId)
    .eq("poll_id", pollId)
    .single();
  if (!option) return NextResponse.json({ error: "Option not found in this poll" }, { status: 400 });

  // Delete previous vote (if any) then insert new one
  await supabase
    .from("poll_votes")
    .delete()
    .eq("poll_id", pollId)
    .eq("user_id", user.id);

  const { error } = await supabase
    .from("poll_votes")
    .insert({ poll_id: pollId, option_id: optionId, user_id: user.id });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}

// ── DELETE /api/polls/[pollId]/vote — retract vote ───────────────────────────

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ pollId: string }> }
) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  const { pollId } = await params;
  const supabase   = await createServerClient();

  const { error } = await supabase
    .from("poll_votes")
    .delete()
    .eq("poll_id", pollId)
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
