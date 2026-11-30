export function sanitiseNext(value?: string | null, fallback = "/explore"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) {
    return fallback;
  }
  return value;
}

export function onboardingPath(step: "username" | "interests", next?: string | null): string {
  const destination = sanitiseNext(next);
  return "/onboarding/" + step + "?next=" + encodeURIComponent(destination);
}
