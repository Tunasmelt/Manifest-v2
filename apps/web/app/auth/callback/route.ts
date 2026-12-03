import { NextResponse } from "next/server";
import { sanitiseNext } from "@/lib/auth-navigation";

export function GET(request: Request) {
  const url = new URL(request.url);
  const target = new URL("/login", url);
  target.searchParams.set("next", sanitiseNext(url.searchParams.get("next")));
  return NextResponse.redirect(target);
}
