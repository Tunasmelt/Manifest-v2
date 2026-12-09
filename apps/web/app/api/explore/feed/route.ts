import { NextResponse } from "next/server";
import { discoveryCard } from "@manifest/db/explore";
import { currentAccount } from "@/lib/server/auth";
import { webNeonDiscover } from "@/lib/server/neon-editor";

export const runtime = "nodejs";

export async function GET() {
  const account = await currentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const items = await webNeonDiscover({ kind: "followingFeed", pageSize: 24 });
  return NextResponse.json({ items: items.map(discoveryCard) }, { headers: { "Cache-Control": "private, no-store" } });
}
