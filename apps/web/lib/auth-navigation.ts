export function sanitiseNext(value?: string | null, fallback = "/explore"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }
  try {
    // Classify the decoded, normalized path only; preserve the original query string.
    const origin = "https://manifest.invalid";
    const path = decodeURIComponent(new URL(value, origin).pathname);
    if (/[\\\u0000-\u001f\u007f]/.test(path)) return fallback;
    const destination = new URL(path, origin);
    if (destination.origin !== origin || /^\/(?:login|signup|forgot-password|auth|onboarding|api)(?:\/|$)/i.test(destination.pathname.replace(/\/{2,}/g, "/"))) {
      return fallback;
    }
  } catch {
    return fallback;
  }
  return value;
}

export function onboardingPath(step: "username" | "interests", next?: string | null): string {
  const destination = sanitiseNext(next);
  return "/onboarding/" + step + "?next=" + encodeURIComponent(destination);
}

// Absolute same-origin URL Neon Auth returns to after sign-in; onboarding forwards to `next`.
export function signedInCallbackURL(origin: string, next?: string | null): string {
  return new URL(onboardingPath("username", next), origin).toString();
}
