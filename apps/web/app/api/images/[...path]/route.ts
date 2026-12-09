// FEAT-006: same-origin image reads, forwarded to the Neon editor with the session's access token (ADR-008).
// FEAT-009 ISS-1: signed out, the request is forwarded without a session, passing `draftToken` through;
// the editor serves public documents and matching draft links and answers 401 otherwise.
import { currentAccount } from "@/lib/server/auth";

export async function GET(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) return new Response("Image storage is unavailable.", { status: 503 });
  const account = await currentAccount().catch(() => null);
  const { path } = await params;
  if (!path.length || path.some((segment) => !segment || segment === "." || segment === "..")) {
    return new Response("Image not found.", { status: 404 });
  }

  const target = new URL(`/editor/images/${path.map(encodeURIComponent).join("/")}`, endpoint);
  const draftToken = new URL(request.url).searchParams.get("draftToken");
  if (draftToken) target.searchParams.set("draftToken", draftToken);
  const headers: Record<string, string> = {};
  if (account?.token) headers.authorization = `Bearer ${account.token}`;

  let upstream: Response;
  try {
    upstream = await fetch(target, { headers, cache: "no-store" });
  } catch {
    return new Response("Couldn't reach image storage.", { status: 502 });
  }
  if (!upstream.ok) return new Response(null, { status: upstream.status });
  return new Response(upstream.body, {
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
