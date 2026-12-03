import { NextRequest, NextResponse } from "next/server";
import { createServerClient, getUser } from "@/lib/supabase/server";

import { hasFirebaseDiscovery } from "@manifest/db/explore";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { pollRow } from "@manifest/db/interactions";
import { createPoll, listPolls } from "../../../../../functions/src/counters";
import { DbError } from "../../../../../packages/db/src/errors";

export const runtime = "nodejs";

function interactionError(error: unknown) {
  if (!(error instanceof DbError)) throw error;
  const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400 : 500;
  return NextResponse.json({ error: error.message }, { status });
}

// ── GET /api/polls?documentId= ───────────────────────────────────────────────
// Returns all polls for a document, with options and vote counts.

export async function GET(request: NextRequest) {
  const documentId = request.nextUrl.searchParams.get("documentId");
  if (!documentId) {
    return NextResponse.json({ error: "documentId required" }, { status: 400 });
  }

  if (hasFirebaseDiscovery()) {
    try {
      const account = await currentAccount();
      const polls = await listPolls(firebaseDb(), documentId, account?.uid);
      return NextResponse.json({ polls: polls.map(pollRow) }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) {
      return interactionError(error);
    }
  }

  const supabase = await createServerClient();
  const user     = await getUser();

  const { data: polls, error } = await supabase
    .from("chapter_polls")
    .select(
      `id, question, after_page_index, created_at,
       poll_options(id, label, position)`
    )
    .eq("document_id", documentId)
    .order("after_page_index", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!polls || polls.length === 0) return NextResponse.json({ polls: [] });

  const pollIds = polls.map((p) => p.id);

  // Vote counts per option
  const { data: votes } = await supabase
    .from("poll_votes")
    .select("poll_id, option_id")
    .in("poll_id", pollIds);

  // User's own votes
  const myVotes: Record<string, string> = {}; // poll_id → option_id
  if (user) {
    const { data: mine } = await supabase
      .from("poll_votes")
      .select("poll_id, option_id")
      .in("poll_id", pollIds)
      .eq("user_id", user.id);
    for (const v of mine ?? []) {
      myVotes[v.poll_id] = v.option_id;
    }
  }

  // Aggregate votes by option
  const voteCounts: Record<string, number> = {};
  for (const v of votes ?? []) {
    voteCounts[v.option_id] = (voteCounts[v.option_id] ?? 0) + 1;
  }

  const result = polls.map((p) => ({
    id:               p.id,
    question:         p.question,
    after_page_index: p.after_page_index,
    myVotedOption:    myVotes[p.id] ?? null,
    options: [...(p.poll_options ?? [])].sort((a, b) => a.position - b.position).map((o) => ({
      id:    o.id,
      label: o.label,
      votes: voteCounts[o.id] ?? 0,
    })),
  }));

  return NextResponse.json({ polls: result });
}

// ── POST /api/polls — create poll (owner only) ───────────────────────────────
// Body: { documentId, question, afterPageIndex, options: string[] }

export async function POST(request: NextRequest) {
  const firebase = hasFirebaseDiscovery();
  const uid = firebase ? (await currentAccount())?.uid : (await getUser())?.id;
  if (!uid) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  let body: { documentId?: string; question?: string; afterPageIndex?: number; options?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { documentId, question, afterPageIndex = 0, options } = body ?? {};

  if (typeof documentId !== "string" || !documentId || typeof question !== "string" || !question.trim()) {
    return NextResponse.json({ error: "documentId and question required" }, { status: 400 });
  }
  if (!Array.isArray(options) || options.length < 2 || options.length > 6) {
    return NextResponse.json({ error: "2–6 options required" }, { status: 400 });
  }
  if (question.trim().length > 300) {
    return NextResponse.json({ error: "Question too long (max 300 characters)" }, { status: 400 });
  }
  if (!Number.isInteger(afterPageIndex) || afterPageIndex < 0) {
    return NextResponse.json({ error: "afterPageIndex must be a non-negative integer" }, { status: 400 });
  }

  if (firebase) {
    try {
      const poll = await createPoll(firebaseDb(), uid, { documentId, question, afterPageIndex, options });
      return NextResponse.json({ pollId: poll.id }, { status: 201 });
    } catch (error) {
      return interactionError(error);
    }
  }

  const supabase = await createServerClient();

  // Verify ownership
  const { data: doc } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .eq("owner_id", uid)
    .single();
  if (!doc) return NextResponse.json({ error: "Document not found or not yours" }, { status: 403 });

  const { data: poll, error: pollErr } = await supabase
    .from("chapter_polls")
    .insert({ document_id: documentId, question: question.trim(), after_page_index: afterPageIndex, created_by: uid })
    .select("id")
    .single();
  if (pollErr || !poll) return NextResponse.json({ error: pollErr?.message ?? "Failed to create poll" }, { status: 500 });

  const optionRows = options.map((label, i) => ({
    poll_id:  poll.id,
    label:    label.trim().slice(0, 100),
    position: i,
  }));
  const { error: optErr } = await supabase.from("poll_options").insert(optionRows);
  if (optErr) return NextResponse.json({ error: optErr.message }, { status: 500 });

  return NextResponse.json({ pollId: poll.id }, { status: 201 });
}
