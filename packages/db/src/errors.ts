export type DbErrorKind = "not-found" | "forbidden" | "conflict" | "network" | "invalid" | "unknown";

export class DbError extends Error {
  constructor(message: string, readonly kind: DbErrorKind, readonly code?: string) {
    super(message);
    this.name = "DbError";
  }

  static from(_error: unknown): DbError {
    return new DbError("FEAT-002 error classification stub", "unknown");
  }
}