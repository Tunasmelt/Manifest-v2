import { NextResponse } from "next/server";
import { discoveryCard, hasFirebaseDiscovery } from "@manifest/db/explore";
import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { listFollowingFeed } from "../../../../../../functions/src/follows";

export const runtime = "nodejs";

export async function GET() {
  if (!hasFirebaseDiscovery()) return NextResponse.json({ error: "Feed unavailable." }, { status: 404 });
  const account = await currentAccount();
  if (!account) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const items = await listFollowingFeed(firebaseDb(), account.uid, 24);
  return NextResponse.json({ items: items.map(discoveryCard) }, { headers: { "Cache-Control": "private, no-store" } });
}
