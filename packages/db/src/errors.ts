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

    const kind = code === undefined && /^(Connection terminated|Client has encountered a connection error)/.test(message)
      ? "network"
      : classify(code?.split("/").pop());
    return new DbError(message, kind, code);
  }
}

function classify(code: string | undefined): DbErrorKind {
  if (code !== undefined && /^08[0-9A-Z]{3}$/.test(code)) return "network";
  switch (code) {
    case "23505":
    case "40001":
    case "40P01":
      return "conflict";
    case "23503":
    case "23514":
    case "22P02":
      return "invalid";
    case "42501":
      return "forbidden";
    case "57P01":
    case "ECONNREFUSED":
    case "ECONNRESET":
    case "ETIMEDOUT":
      return "network";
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
