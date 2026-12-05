import { describe, expect, it } from "vitest";
import { DbError } from "@manifest/db/sql";

describe("DbError.from for Postgres and socket errors", () => {
  it.each([
    ["23505", "conflict"], ["40001", "conflict"], ["40P01", "conflict"],
    ["23503", "invalid"], ["23514", "invalid"], ["22P02", "invalid"],
    ["42501", "forbidden"],
    ["08006", "network"], ["08001", "network"], ["57P01", "network"],
    ["ECONNREFUSED", "network"], ["ECONNRESET", "network"], ["ETIMEDOUT", "network"],
  ])("maps %s to %s", (code, kind) => {
    expect(DbError.from(Object.assign(new Error("x"), { code })).kind).toBe(kind);
  });

  it("maps a pg connection terminated error without a code to network", () => {
    expect(DbError.from(new Error("Connection terminated unexpectedly")).kind).toBe("network");
  });

  it("maps a pg client that already lost its connection to network", () => {
    expect(DbError.from(new Error("Client has encountered a connection error and is not queryable")).kind).toBe("network");
  });

  it("keeps Firebase codes", () => {
    expect(DbError.from({ code: "firestore/permission-denied", message: "no" }).kind).toBe("forbidden");
  });

  it("leaves other errors unknown", () => {
    expect(DbError.from(new Error("boom")).kind).toBe("unknown");
  });
});
