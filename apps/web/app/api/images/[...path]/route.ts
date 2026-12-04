// FEAT-006: same-origin image reads, forwarded to the Neon editor with the session's access token (ADR-008).
import { currentAccount } from "@/lib/server/auth";

export async function GET(_request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const endpoint = process.env.MANIFEST_NEON_EDITOR_URL;
  if (!endpoint) return new Response("Image storage is unavailable.", { status: 503 });
  const account = await currentAccount();
  if (!account) return new Response("Sign in to see this image.", { status: 401 });
  const { path } = await params;
  if (!path.length || path.some((segment) => !segment || segment === "." || segment === "..")) {
    return new Response("Image not found.", { status: 404 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(new URL(`/editor/images/${path.map(encodeURIComponent).join("/")}`, endpoint), {
      headers: { authorization: `Bearer ${account.token}` },
      cache: "no-store",
    });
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
