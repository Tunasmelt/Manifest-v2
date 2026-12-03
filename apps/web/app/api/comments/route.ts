import { NextRequest, NextResponse } from "next/server";
import { createServerClient, getUser } from "@/lib/supabase/server";

import { hasFirebaseDiscovery } from "@manifest/db/explore";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { commentRow } from "@manifest/db/interactions";
import { addComment, deleteComment, listComments } from "../../../../../functions/src/counters";
import { DbError } from "../../../../../packages/db/src/errors";

export const runtime = "nodejs";

function interactionError(error: unknown) {
  if (!(error instanceof DbError)) throw error;
  const status = error.kind === "forbidden" ? 403 : error.kind === "not-found" ? 404 : error.kind === "invalid" ? 400 : 500;
  return NextResponse.json({ error: error.message }, { status });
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

  if (hasFirebaseDiscovery()) {
    try {
      const comments = await listComments(firebaseDb(), documentId, pageId);
      return NextResponse.json({ comments: comments.map(commentRow) }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      return interactionError(error);
    }
  }

  const supabase = await createServerClient();

  const { data, error } = await supabase
    .from("paragraph_comments")
    .select(
      `id, block_id, body, created_at, user_id,
       profiles(username, display_name, avatar_url)`
    )
    .eq("document_id", documentId)
    .eq("page_id", pageId)
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ comments: data ?? [] });
}

// ── POST /api/comments ────────────────────────────────────────────────────────
// Body: { documentId, pageId, blockId, body }

export async function POST(request: NextRequest) {
  const firebase = hasFirebaseDiscovery();
  const uid = firebase ? (await currentAccount())?.uid : (await getUser())?.id;
  if (!uid) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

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

  if (firebase) {
    try {
      const comment = await addComment(firebaseDb(), uid, { documentId, pageId, blockId, body: text });
      return NextResponse.json({ comment: commentRow(comment) }, { status: 201 });
    } catch (error) {
      return interactionError(error);
    }
  }

  const supabase = await createServerClient();
  const { data, error } = await supabase
    .from("paragraph_comments")
    .insert({
      document_id: documentId,
      page_id:     pageId,
      block_id:    blockId,
      user_id:     uid,
      body:        text.trim(),
    })
    .select(
      `id, block_id, body, created_at, user_id,
       profiles(username, display_name, avatar_url)`
    )
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ comment: data }, { status: 201 });
}

// ── DELETE /api/comments?id= ─────────────────────────────────────────────────

export async function DELETE(request: NextRequest) {
  const firebase = hasFirebaseDiscovery();
  const uid = firebase ? (await currentAccount())?.uid : (await getUser())?.id;
  if (!uid) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  if (firebase) {
    const documentId = request.nextUrl.searchParams.get("documentId");
    if (!documentId) return NextResponse.json({ error: "documentId required" }, { status: 400 });
    try {
      await deleteComment(firebaseDb(), uid, documentId, id);
      return NextResponse.json({ ok: true });
    } catch (error) {
      return interactionError(error);
    }
  }

  const supabase = await createServerClient();

  const { error } = await supabase
    .from("paragraph_comments")
    .delete()
    .eq("id", id)
    .eq("user_id", uid); // RLS double-check

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
