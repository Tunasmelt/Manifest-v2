import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@/lib/supabase/server";

const RESERVED = new Set([
  "admin", "manifest", "support", "help", "api", "www",
  "static", "explore", "create", "read", "editor",
]);

export async function GET(request: NextRequest) {
  const username = request.nextUrl.searchParams.get("username") ?? "";

  if (!/^[a-z0-9_]{3,30}$/.test(username)) {
    return NextResponse.json({ available: false });
  }

  if (RESERVED.has(username)) {
    return NextResponse.json({ available: false });
  }

  const supabase = await createServerClient();
  const { count } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("username", username);

  return NextResponse.json({ available: (count ?? 0) === 0 });
}
