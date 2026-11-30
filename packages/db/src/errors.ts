export type DbErrorKind = "not-found" | "forbidden" | "conflict" | "network" | "invalid" | "unknown";

export class DbError extends Error {
  constructor(message: string, readonly kind: DbErrorKind, readonly code?: string) {
    super(message);
    this.name = "DbError";
  }

  static from(error: unknown): DbError {
    if (error instanceof DbError) return error;

    const details = typeof error === "object" && error !== null
      ? error as { code?: unknown; message?: unknown }
      : {};
    const code = typeof details.code === "string" ? details.code : undefined;
    const message = typeof details.message === "string" ? details.message : String(error);

    return new DbError(message, classify(code?.split("/").pop()), code);
  }
}

function classify(code: string | undefined): DbErrorKind {
  switch (code) {
    case "not-found":
    case "object-not-found":
    case "user-not-found":
      return "not-found";
    case "permission-denied":
    case "unauthenticated":
    case "unauthorized":
      return "forbidden";
    case "already-exists":
    case "aborted":
      return "conflict";
    case "deadline-exceeded":
    case "unavailable":
    case "network-request-failed":
      return "network";
    case "invalid-argument":
      return "invalid";
    default:
      return "unknown";
  }
}
