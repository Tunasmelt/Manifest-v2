import { NextRequest, NextResponse } from "next/server";

import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { pollRow } from "@manifest/db/interactions";
import { setPollVote } from "../../../../../../../functions/src/counters";
import { DbError } from "../../../../../../../packages/db/src/errors";

export const runtime = "nodejs";

async function firebaseVote(documentId: string | null | undefined, pollId: string, optionId: string | null) {
  const account = await currentAccount();
  if (!account) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (typeof documentId !== "string" || !documentId) {
    return NextResponse.json({ error: "documentId required" }, { status: 400 });
  }
  try {
    const poll = await setPollVote(firebaseDb(), account.uid, { documentId, pollId, optionId });
    return NextResponse.json({ ok: true, poll: pollRow(poll) });
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

// ── POST /api/polls/[pollId]/vote ────────────────────────────────────────────
// Body: { optionId }
// Replaces any existing vote (delete + insert).

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await params;

  let body: { optionId?: string; documentId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { optionId, documentId } = body ?? {};
  if (typeof optionId !== "string" || !optionId) return NextResponse.json({ error: "optionId required" }, { status: 400 });
  return firebaseVote(documentId, pollId, optionId);
}

// ── DELETE /api/polls/[pollId]/vote — retract vote ───────────────────────────

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await params;
  return firebaseVote(request.nextUrl.searchParams.get("documentId"), pollId, null);
}
