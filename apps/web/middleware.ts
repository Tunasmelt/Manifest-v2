import { NextResponse, type NextRequest } from "next/server";

export async function middleware(_request: NextRequest) {
  return NextResponse.next();
}

export function sanitiseNext(value: string | null): string {
  return value && /^\/(?!\/)/.test(value) ? value : "/explore";
}
