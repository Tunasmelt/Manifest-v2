import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { readImageBody, sniffImage } from "../../functions/neon/storage";

const fixture = (name: string) => readFile(new URL(`../acceptance/fixtures/${name}`, import.meta.url));

describe("sniffImage", () => {
  it("reads PNG and JPEG type and size from the bytes", async () => {
    expect(sniffImage(await fixture("pixel.png"))).toEqual({ contentType: "image/png", width: 2, height: 3 });
    expect(sniffImage(await fixture("pixel.jpg"))).toMatchObject({ contentType: "image/jpeg" });
  });

  it("reads a GIF logical screen size", () => {
    const gif = Buffer.from([...Buffer.from("GIF89a"), 4, 0, 5, 0, 0, 0, 0]);
    expect(sniffImage(gif)).toEqual({ contentType: "image/gif", width: 4, height: 5 });
  });

  it("rejects text, SVG, empty and zero-sized GIF bytes", () => {
    expect(sniffImage(Buffer.from("plain text"))).toBeNull();
    expect(sniffImage(Buffer.from("<svg xmlns=\"http://www.w3.org/2000/svg\"/>"))).toBeNull();
    expect(sniffImage(new Uint8Array(0))).toBeNull();
    expect(sniffImage(Buffer.from([...Buffer.from("GIF87a"), 0, 0, 5, 0]))).toBeNull();
  });
});

describe("readImageBody", () => {
  it("returns the bytes up to the limit and rejects larger or empty bodies", async () => {
    const body = (bytes: Uint8Array) => new Request("http://localhost/", { method: "POST", body: bytes });
    expect(await readImageBody(body(new Uint8Array([1, 2, 3])), 3)).toEqual(new Uint8Array([1, 2, 3]));
    await expect(readImageBody(body(new Uint8Array(4)), 3)).rejects.toMatchObject({ kind: "invalid" });
    await expect(readImageBody(new Request("http://localhost/", { method: "POST" }), 3)).rejects.toMatchObject({ kind: "invalid" });
  });
});
