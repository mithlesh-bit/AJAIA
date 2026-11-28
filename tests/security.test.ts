import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { isAllowedOrigin, parseJson } from "@/lib/api";
import { safeNextPath } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { fileToDocument } from "@/lib/import";
import { clientIp } from "@/lib/rateLimit";

const req = (method: string, headers: Record<string, string> = {}, body?: string) =>
  new Request("https://docs.example.com/api/documents", { method, headers, body });

async function statusOf(p: Promise<unknown>) {
  const err = await p.then(() => null, (e) => e);
  return err instanceof HttpError ? err.status : null;
}

describe("CSRF protection", () => {
  it("blocks state-changing requests from another site, allows same-site and non-browser ones", () => {
    expect(isAllowedOrigin(req("POST", { origin: "https://evil.example" }))).toBe(false);
    expect(isAllowedOrigin(req("DELETE", { origin: "https://docs.example.com.evil.example" }))).toBe(false);
    expect(isAllowedOrigin(req("POST", { origin: "https://docs.example.com" }))).toBe(true);
    expect(isAllowedOrigin(req("PATCH"))).toBe(true); // no Origin: not a browser riding cookies
    expect(isAllowedOrigin(req("GET", { origin: "https://evil.example" }))).toBe(true); // reads are safe
  });

  it("only accepts JSON bodies (HTML forms can't send them cross-site)", async () => {
    const schema = z.object({ a: z.number() });
    expect(await statusOf(parseJson(req("POST", { "content-type": "text/plain" }, '{"a":1}'), schema))).toBe(415);
    expect(await statusOf(parseJson(req("POST", { "content-type": "application/x-www-form-urlencoded" }, "a=1"), schema))).toBe(415);
    expect(await statusOf(parseJson(req("POST", { "content-type": "application/json" }, "{oops"), schema))).toBe(400);
    await expect(parseJson(req("POST", { "content-type": "application/json; charset=utf-8" }, '{"a":1}'), schema)).resolves.toEqual({ a: 1 });
  });
});

describe("post-login redirects", () => {
  it("never leave the site", () => {
    for (const evil of ["//evil.com", "/\\evil.com", "/%09/evil.com", "/%5Cevil.com", "https://evil.com", "javascript:alert(1)", "evil.com", "/\t/evil.com"]) {
      expect(safeNextPath(evil), evil).toBe("/");
    }
    expect(safeNextPath("/docs/abc?x=1#top")).toBe("/docs/abc?x=1#top");
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("rate-limit keys", () => {
  it("prefer Vercel's own client-IP header and group IPv6 by /64", () => {
    const r = (h: Record<string, string>) => new Request("https://x.test", { headers: h });
    expect(clientIp(r({ "x-vercel-forwarded-for": "1.2.3.4", "x-forwarded-for": "9.9.9.9" }))).toBe("1.2.3.4");
    const a = clientIp(r({ "x-real-ip": "2001:db8:abcd:12:1::1" }));
    const b = clientIp(r({ "x-real-ip": "2001:db8:abcd:12:ffff:ffff:ffff:ffff" }));
    expect(a).toBe(b);
    expect(a).toBe("2001:db8:abcd:12::/64");
  });
});

describe("zip bombs", () => {
  it("rejects a .docx that would inflate far beyond its upload size", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", "a".repeat(40 * 1024 * 1024)); // 40 MB of text compresses to ~40 KB
    const bomb = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    expect(await statusOf(fileToDocument("bomb.docx", bomb))).toBe(413);
  });
});
