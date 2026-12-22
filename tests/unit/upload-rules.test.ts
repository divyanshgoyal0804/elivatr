import { describe, expect, it } from "vitest";
import fs from "node:fs";
import { fileTypeFromBuffer } from "file-type";
import {
  buildKey, detectedMatches, isWebVtt, parseRange, resolveVariant, sanitiseFilename, validateDeclared, variantWidthsFor, variantKey,
} from "@/lib/storage/upload-rules";
import { containerMatches } from "@/lib/storage/probe";
import { safeParseDoc } from "@/lib/editor/schema";
import { revisionMediaIds } from "@/lib/posts/publish";

const limits = { imageMb: 20, videoMb: 500 };
const fx = (n: string) => fs.readFileSync(`tests/fixtures/${n}`);

describe("validateDeclared", () => {
  const ok = { filename: "a.png", mime: "image/png", bytes: 1000, kind: "image" };
  it("accepts allow-listed types", () => {
    expect(validateDeclared(ok, limits).ok).toBe(true);
    expect(validateDeclared({ ...ok, mime: "video/mp4", kind: "video", filename: "a.mp4" }, limits).ok).toBe(true);
    expect(validateDeclared({ ...ok, mime: "text/vtt", kind: "track", filename: "a.vtt" }, limits).ok).toBe(true);
  });
  it("rejects types outside the allow-list or mismatched with the kind", () => {
    for (const mime of ["image/svg+xml", "text/html", "application/pdf", "image/tiff", "video/quicktime"]) {
      const r = validateDeclared({ ...ok, mime }, limits);
      expect(r.ok).toBe(false);
    }
    expect(validateDeclared({ ...ok, kind: "video" }, limits).ok).toBe(false);
    expect(validateDeclared({ ...ok, kind: "document" }, limits).ok).toBe(false);
  });
  it("enforces per-kind size limits and empties", () => {
    const over = validateDeclared({ ...ok, bytes: 21 * 1024 * 1024 }, limits);
    expect(over).toMatchObject({ ok: false, error: { code: "too_large" } });
    expect(validateDeclared({ ...ok, bytes: 20 * 1024 * 1024 }, limits).ok).toBe(true);
    expect(validateDeclared({ ...ok, mime: "video/mp4", kind: "video", bytes: 501 * 1024 * 1024 }, limits).ok).toBe(false);
    expect(validateDeclared({ ...ok, mime: "text/vtt", kind: "track", bytes: 1024 * 1024 + 1 }, limits).ok).toBe(false);
    expect(validateDeclared({ ...ok, bytes: 0 }, limits)).toMatchObject({ ok: false, error: { code: "empty" } });
    expect(validateDeclared({ ...ok, bytes: 1.5 }, limits).ok).toBe(false);
    expect(validateDeclared({ ...ok, bytes: "10" }, limits).ok).toBe(false);
  });
  it("honours configured limits", () => {
    expect(validateDeclared({ ...ok, bytes: 3 * 1024 * 1024 }, { imageMb: 2, videoMb: 5 }).ok).toBe(false);
  });
});

describe("keys", () => {
  it("sanitises names so nothing can escape the key prefix", () => {
    expect(sanitiseFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitiseFilename("My Photo (1).JPG")).toBe("My-Photo-1.jpg");
    expect(sanitiseFilename("..hidden")).not.toMatch(/^\./);
    expect(sanitiseFilename("é à ü.png")).toBe("e-a-u.png");
    expect(sanitiseFilename("🔥🔥")).toBe("file");
    expect(sanitiseFilename("a".repeat(500) + ".png").length).toBeLessThanOrEqual(85);
    expect(sanitiseFilename("x\u0000y.png")).not.toContain("\u0000");
  });
  it("builds uploads/yyyy/mm/uuid/name", () => {
    const k = buildKey(new Date(Date.UTC(2026, 2, 5)), "11111111-2222-3333-4444-555555555555", "Hello World.PNG");
    expect(k).toBe("uploads/2026/03/11111111-2222-3333-4444-555555555555/Hello-World.png");
    expect(variantKey(k, 480)).toBe("uploads/2026/03/11111111-2222-3333-4444-555555555555/variants/w480.webp");
  });
});

describe("magic bytes", () => {
  it("png fixture is detected as png, only matching when declared png", async () => {
    const d = await fileTypeFromBuffer(fx("tiny.png"));
    expect(detectedMatches("image/png", d?.mime)).toBe(true);
    expect(detectedMatches("image/jpeg", d?.mime)).toBe(false); // a .png renamed .jpg and declared jpeg is rejected
  });
  it("html declared as png is rejected", async () => {
    const d = await fileTypeFromBuffer(Buffer.from("<!doctype html><script>alert(1)</script>"));
    expect(d).toBeUndefined();
    expect(detectedMatches("image/png", d?.mime)).toBe(false);
  });
  it("svg and text never pass as images", async () => {
    const d = await fileTypeFromBuffer(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    expect(detectedMatches("image/png", d?.mime)).toBe(false);
  });
  it("mp4 fixture matches video/mp4 only", async () => {
    const d = await fileTypeFromBuffer(fx("tiny.mp4").subarray(0, 4100));
    expect(detectedMatches("video/mp4", d?.mime)).toBe(true);
    expect(detectedMatches("video/webm", d?.mime)).toBe(false);
    expect(detectedMatches("image/png", d?.mime)).toBe(false);
  });
  it("vtt requires a WEBVTT header", () => {
    expect(isWebVtt(fx("captions.vtt"))).toBe(true);
    expect(isWebVtt(Buffer.from("\ufeffWEBVTT\n"))).toBe(true);
    expect(isWebVtt(Buffer.from("WEBVTTX"))).toBe(false);
    expect(isWebVtt(Buffer.from("<html>"))).toBe(false);
  });
  it("container check", () => {
    expect(containerMatches("video/mp4", "mov,mp4,m4a,3gp,3g2,mj2")).toBe(true);
    expect(containerMatches("video/webm", "matroska,webm")).toBe(true);
    expect(containerMatches("video/mp4", "matroska,webm")).toBe(false);
  });
});

describe("variants", () => {
  it("generates only widths below the original", () => {
    expect(variantWidthsFor(300)).toEqual([]);
    expect(variantWidthsFor(480)).toEqual([]);
    expect(variantWidthsFor(1200)).toEqual([480, 960]);
    expect(variantWidthsFor(5000)).toEqual([480, 960, 1600, 2400]);
  });
  it("resolves the URL segment", () => {
    const have = { w480: {}, w960: {} };
    expect(resolveVariant(undefined, have)).toBe("original");
    expect(resolveVariant("original", have)).toBe("original");
    expect(resolveVariant("w480", have)).toBe("w480");
    expect(resolveVariant("w1600", have)).toBe("original"); // not generated: falls back
    expect(resolveVariant("w123", have)).toBeNull();
    expect(resolveVariant("../x", have)).toBeNull();
  });
});

describe("range parsing", () => {
  it("handles forms", () => {
    expect(parseRange(null, 100)).toBeUndefined();
    expect(parseRange("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=90-", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange("bytes=50-500", 100)).toEqual({ start: 50, end: 99 });
    expect(parseRange("bytes=100-", 100)).toBeNull();
    expect(parseRange("bytes=9-3", 100)).toBeUndefined(); // RFC 9110: ignored → full 200
    expect(parseRange("bytes=5-2", 100)).toBeUndefined();
    expect(parseRange("garbage", 100)).toBeUndefined();
  });
});

describe("link hrefs and media references", () => {
  const withHref = (href: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href } }] }] }] });
  it("rejects protocol-relative and backslash hrefs, accepts normal ones, stores trimmed", () => {
    expect(safeParseDoc(withHref("//evil.example/x")).success).toBe(false);
    expect(safeParseDoc(withHref("  //evil.example/x")).success).toBe(false);
    expect(safeParseDoc(withHref("/\\evil.example")).success).toBe(false);
    expect(safeParseDoc(withHref("javascript:alert(1)")).success).toBe(false);
    for (const h of ["/about/", "https://a.test", "mailto:a@b.test", "#top"]) expect(safeParseDoc(withHref(h)).success).toBe(true);
    const r = safeParseDoc(withHref("  https://a.test/x  "));
    expect(r.success && JSON.stringify(r.data)).toContain('"href":"https://a.test/x"');
  });
  it("collects exactly the structurally referenced ids", () => {
    const [a, b, c, d, e] = [1, 2, 3, 4, 5].map((n) => `00000000-0000-4000-8000-00000000000${n}`);
    const doc = { content: [{ type: "paragraph", content: [{ type: "text", text: `mentions ${e} in text only` }] }, { type: "image", attrs: { mediaId: a } }, { type: "video", attrs: { mediaId: b, posterId: c, tracks: [{ mediaId: d }] } }] };
    expect(revisionMediaIds(doc as never, { coverMediaId: null, ogImageMediaId: null }).sort()).toEqual([a, b, c, d]);
    expect(revisionMediaIds(doc as never, { coverMediaId: e!, ogImageMediaId: a! })).toContain(e);
  });
});
