import { NextRequest, NextResponse } from "next/server";

import { currentAccount } from "@/lib/server/auth";
import { webNeonInteract } from "@/lib/server/neon-editor";
import { commentRow } from "@manifest/db/interactions";
import { DbError } from "../../../../../packages/db/src/errors";

export const runtime = "nodejs";

// FEAT-011 (ADR-008): comments come from the Neon editor through POST /editor/interact.

function interactionError(error: unknown) {
  if (!(error instanceof DbError)) throw error;
  const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400
    : error.kind === "network" ? 503 : 500;
  return NextResponse.json({ error: error.message }, { status });
}

async function signedIn() {
  return (await currentAccount().catch(() => null)) !== null;
}

// ── GET /api/comments?documentId=&pageId= ────────────────────────────────────
// Returns all comments for a page, with commenter profile info.

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const documentId = searchParams.get("documentId");
  const pageId     = searchParams.get("pageId");

  if (!documentId || !pageId) {
    return NextResponse.json({ error: "documentId and pageId required" }, { status: 400 });
  }

  try {
    const comments = await webNeonInteract({ kind: "comments", documentId, pageId });
    return NextResponse.json({ comments: comments.map(commentRow) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return interactionError(error);
  }
}

// ── POST /api/comments ────────────────────────────────────────────────────────
// Body: { documentId, pageId, blockId, body }

export async function POST(request: NextRequest) {
  if (!(await signedIn())) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  let body: { documentId?: string; pageId?: string; blockId?: string; body?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { documentId, pageId, blockId, body: text } = body ?? {};
  if (typeof documentId !== "string" || !documentId || typeof pageId !== "string" || !pageId ||
      typeof blockId !== "string" || !blockId || typeof text !== "string" || !text.trim()) {
    return NextResponse.json({ error: "documentId, pageId, blockId, body required" }, { status: 400 });
  }

  if (text.trim().length > 500) {
    return NextResponse.json({ error: "Comment too long (max 500 characters)" }, { status: 400 });
  }

  try {
    const comment = await webNeonInteract({ kind: "addComment", documentId, pageId, blockId, body: text });
    return NextResponse.json({ comment: commentRow(comment) }, { status: 201 });
  } catch (error) {
    return interactionError(error);
  }
}

// ── DELETE /api/comments?id= ─────────────────────────────────────────────────

export async function DELETE(request: NextRequest) {
  if (!(await signedIn())) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const documentId = request.nextUrl.searchParams.get("documentId");
  if (!documentId) return NextResponse.json({ error: "documentId required" }, { status: 400 });
  try {
    await webNeonInteract({ kind: "deleteComment", documentId, commentId: id });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return interactionError(error);
  }
}
