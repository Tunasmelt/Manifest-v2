// FEAT-004 user text for Neon Auth errors. Works on a returned `{ error }` and on the error the
// @neon/auth client throws for a non-2xx response: that one carries a normalized top-level code
// (`invalid_credentials`) and the server's body, with its own code, under `error`. Codes win over
// the message, because the SDK's message can be empty or worded for developers.
function strings(value: unknown, key: "code" | "message"): string[] {
  if (typeof value !== "object" || value === null) return [];
  const found: string[] = [];
  const direct = (value as Record<string, unknown>)[key];
  if (typeof direct === "string" && direct) found.push(direct);
  const nested = (value as { error?: unknown }).error;
  if (typeof nested === "object" && nested !== null) {
    const inner = (nested as Record<string, unknown>)[key];
    if (typeof inner === "string" && inner) found.push(inner);
  }
  return found;
}

export function authErrorText(failure: unknown, fallback: string): string {
  const codes = strings(failure, "code").map((code) => code.toUpperCase());
  if (codes.some((code) => code === "INVALID_EMAIL_OR_PASSWORD" || code === "INVALID_CREDENTIALS")) {
    return "Wrong email or password.";
  }
  if (codes.some((code) => code.startsWith("USER_ALREADY_EXISTS"))) return "An account with this email already exists.";
  return strings(failure, "message")[0] ?? fallback;
}
