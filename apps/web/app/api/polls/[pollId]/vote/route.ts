import { NextRequest, NextResponse } from "next/server";

import { currentAccount } from "@/lib/server/auth";
import { webNeonInteract } from "@/lib/server/neon-editor";
import { pollRow } from "@manifest/db/interactions";
import { DbError } from "../../../../../../../packages/db/src/errors";

export const runtime = "nodejs";

// FEAT-011 (ADR-008): votes go to the Neon editor through POST /editor/interact.

async function neonVote(documentId: string | null | undefined, pollId: string, optionId: string | null) {
  if (!(await currentAccount().catch(() => null))) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
  if (typeof documentId !== "string" || !documentId) {
    return NextResponse.json({ error: "documentId required" }, { status: 400 });
  }
  try {
    const poll = await webNeonInteract({ kind: "vote", documentId, pollId, optionId });
    return NextResponse.json({ ok: true, poll: pollRow(poll) });
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400
      : error.kind === "network" ? 503 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

// ── POST /api/polls/[pollId]/vote ────────────────────────────────────────────
// Body: { optionId, documentId }
// Casts or moves the reader's one vote.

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
  return neonVote(documentId, pollId, optionId);
}

// ── DELETE /api/polls/[pollId]/vote — retract vote ───────────────────────────

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ pollId: string }> }
) {
  const { pollId } = await params;
  return neonVote(request.nextUrl.searchParams.get("documentId"), pollId, null);
}
