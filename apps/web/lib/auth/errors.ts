// FEAT-004 user text for Neon Auth errors. The SDK can return an empty message, so read the code first.
export interface AuthFailure {
  code?: string | undefined;
  message?: string | undefined;
}

export function authErrorText(failure: AuthFailure | null | undefined, fallback: string): string {
  const code = failure?.code ?? "";
  if (code === "INVALID_EMAIL_OR_PASSWORD") return "Wrong email or password.";
  if (code.startsWith("USER_ALREADY_EXISTS")) return "An account with this email already exists.";
  return failure?.message || fallback;
}
