import { NextRequest, NextResponse } from "next/server";

import { currentAccount } from "@/lib/server/auth";
import { webNeonInteract } from "@/lib/server/neon-editor";
import { pollRow } from "@manifest/db/interactions";
import { DbError } from "../../../../../packages/db/src/errors";

export const runtime = "nodejs";

// FEAT-011 (ADR-008): polls come from the Neon editor through POST /editor/interact.

function interactionError(error: unknown) {
  if (!(error instanceof DbError)) throw error;
  const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400 : error.kind === "conflict" ? 409
    : error.kind === "network" ? 503 : 500;
  return NextResponse.json({ error: error.message }, { status });
}

// ── GET /api/polls?documentId= ───────────────────────────────────────────────
// Returns all polls for a document, with options and vote counts.

export async function GET(request: NextRequest) {
  const documentId = request.nextUrl.searchParams.get("documentId");
  if (!documentId) {
    return NextResponse.json({ error: "documentId required" }, { status: 400 });
  }

  try {
    const polls = await webNeonInteract({ kind: "polls", documentId });
    return NextResponse.json({ polls: polls.map(pollRow) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return interactionError(error);
  }
}

// ── POST /api/polls — create poll (owner only) ───────────────────────────────
// Body: { documentId, question, afterPageIndex, options: string[] }

export async function POST(request: NextRequest) {
  if (!(await currentAccount().catch(() => null))) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  let body: { documentId?: string; question?: string; afterPageIndex?: number; afterPageId?: string; options?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { documentId, question, afterPageIndex = 0, afterPageId, options } = body ?? {};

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
  if (afterPageId !== undefined && (typeof afterPageId !== "string" || !afterPageId)) {
    return NextResponse.json({ error: "afterPageId must be a page ID" }, { status: 400 });
  }

  try {
    const poll = await webNeonInteract({ kind: "createPoll", documentId, question, afterPageIndex, ...(afterPageId !== undefined && { afterPageId }), options });
    return NextResponse.json({ pollId: poll.id }, { status: 201 });
  } catch (error) {
    return interactionError(error);
  }
}
