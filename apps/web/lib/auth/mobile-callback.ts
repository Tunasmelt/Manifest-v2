/** Public HTTPS landing point. The verifier is bound to the app's in-memory challenge cookie. */
export function mobileGoogleCallback(request: Request): Response {
  const query = new URL(request.url).searchParams;
  const state = query.get("state");
  const verifier = query.get("neon_auth_session_verifier");
  const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };
  if (query.getAll("state").length !== 1 || !state || !/^[a-f0-9]{32,128}$/.test(state) ||
      query.getAll("neon_auth_session_verifier").length > 1 ||
      (verifier !== null && !/^[A-Za-z0-9._~-]{1,4096}$/.test(verifier))) {
    return new Response("Invalid sign-in callback.", { status: 400, headers });
  }
  const target = new URL("manifest://auth/google");
  target.searchParams.set("state", state);
  if (verifier && !query.has("error") && !query.has("error_description")) {
    target.searchParams.set("neon_auth_session_verifier", verifier);
  } else {
    target.searchParams.set("error", "sign-in-failed");
  }
  return new Response(null, { status: 303, headers: { ...headers, location: target.toString() } });
}
