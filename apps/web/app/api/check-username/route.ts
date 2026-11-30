import { isClaimableUsername } from "@manifest/db/profiles";
import { NextResponse, type NextRequest } from "next/server";
import { firebaseDb } from "@/lib/server/firebase";

export async function GET(request: NextRequest) {
  const username = request.nextUrl.searchParams.get("username") ?? "";
  if (!isClaimableUsername(username)) return NextResponse.json({ available: false });
  const reservation = await firebaseDb().collection("usernames").doc(username).get();
  return NextResponse.json({ available: !reservation.exists }, { headers: { "cache-control": "no-store" } });
}
