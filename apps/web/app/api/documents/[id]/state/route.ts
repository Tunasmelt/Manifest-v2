import { NextRequest, NextResponse } from "next/server";
import { patchPublication } from "@/lib/actions/publish";
import { ContentStateSchema } from "@manifest/types";
import type { DbErrorKind } from "../../../../../../../packages/db/src/errors";

const statusByError: Record<DbErrorKind, number> = {
  "not-found": 404,
  forbidden: 403,
  invalid: 400,
  conflict: 409,
  network: 503,
  unknown: 500,
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const { content_state, scheduled_publish_at } = body as Record<string, unknown>;
  const state = ContentStateSchema.safeParse(content_state);
  if (!state.success || (scheduled_publish_at != null && typeof scheduled_publish_at !== "string")) {
    return NextResponse.json({ error: "Invalid publication settings." }, { status: 400 });
  }
  const { id } = await params;
  const result = await patchPublication(id, state.data, scheduled_publish_at as string | null | undefined);
  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: statusByError[result.kind] });
  }
  return NextResponse.json({
    ok: true,
    content_state: result.publication.contentState,
    draft_token: result.publication.draftToken,
    scheduled_publish_at: result.publication.scheduledPublishAt,
    published_at: result.publication.publishedAt,
  });
}
