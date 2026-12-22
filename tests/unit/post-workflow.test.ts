import { describe, expect, it } from "vitest";
import { AUTOSAVE_REVISION_INTERVAL_MS, autosaveRevisionDue, deriveExcerpt, deriveSlug, hasUnpublishedChanges, isAutoSlug, isValidSlug, revisionKindForSave, slugify, uniqueSlug, validateCanonical, validateLength, LIMITS } from "@/lib/posts/derive";
import { canSend, initialSave, retryDelay, saveReducer, type SaveEvent, type SaveMachine } from "@/lib/editor/save-machine";
import { BodyTooLarge, readTextLimited } from "@/lib/security/body";
import { mirrorKey, sameContent } from "@/lib/editor/local-mirror";

const run = (m: SaveMachine, ...e: SaveEvent[]) => e.reduce(saveReducer, m);

describe("slug and excerpt derivation", () => {
  it("slugifies titles to lowercase-hyphen", () => {
    expect(slugify("How to Choose the RIGHT Agency in Noida?")).toBe("how-to-choose-the-right-agency-in-noida");
    expect(slugify("Café & Crème — it’s 2026!")).toBe("cafe-and-creme-its-2026");
    expect(slugify("  --Hello__World--  ")).toBe("hello-world");
    expect(slugify("日本語")).toBe("");
  });
  it("validates slugs and refuses reserved ones", () => {
    expect(isValidSlug("a-b-c1")).toBe(true);
    for (const bad of ["", "A-b", "a--b", "-a", "a-", "a b", "a/b", "admin", "blog", "api"]) expect(isValidSlug(bad), bad).toBe(false);
    expect(deriveSlug("Blog")).toBe("");
    expect(deriveSlug("My first post")).toBe("my-first-post");
    expect(isAutoSlug("untitled-0123456789")).toBe(true);
    expect(isAutoSlug("untitled-notes")).toBe(false);
  });
  it("picks the next free slug", () => {
    const taken = new Set(["post", "post-2"]);
    expect(uniqueSlug("post", (s) => taken.has(s))).toBe("post-3");
    expect(uniqueSlug("fresh", (s) => taken.has(s))).toBe("fresh");
  });
  it("excerpt = first ~30 words of the first non-empty paragraph", () => {
    const words = Array.from({ length: 50 }, (_, i) => `w${i + 1}`).join(" ");
    const doc = { type: "doc", content: [{ type: "heading", content: [{ type: "text", text: "Heading is skipped" }] }, { type: "paragraph" }, { type: "paragraph", content: [{ type: "text", text: words.slice(0, 20) }, { type: "text", text: words.slice(20), marks: [{ type: "bold" }] }, { type: "hardBreak" }] }, { type: "paragraph", content: [{ type: "text", text: "second" }] }] };
    const ex = deriveExcerpt(doc);
    expect(ex.endsWith("…")).toBe(true);
    expect(ex.slice(0, -1).split(" ")).toHaveLength(30);
    expect(ex.startsWith("w1 w2 w3")).toBe(true);
    expect(deriveExcerpt({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Short one." }] }] })).toBe("Short one.");
    expect(deriveExcerpt({ type: "doc", content: [] })).toBe("");
  });
});

describe("canonical and length validation", () => {
  it("accepts empty and absolute https URLs only", () => {
    expect(validateCanonical("")).toEqual({ ok: true, value: null });
    expect(validateCanonical(null)).toEqual({ ok: true, value: null });
    expect(validateCanonical(" https://example.com/post/ ")).toEqual({ ok: true, value: "https://example.com/post/" });
    for (const bad of ["http://example.com/", "//example.com/x", "/relative/", "example.com", "javascript:alert(1)", "https://user:pw@example.com/", "https://localhost/", "ftp://example.com/", "https://" + "a".repeat(LIMITS.canonical) + ".com"]) {
      expect(validateCanonical(bad).ok, bad).toBe(false);
    }
  });
  it("limits SEO fields", () => {
    expect(validateLength("SEO title", "x".repeat(LIMITS.seoTitle), LIMITS.seoTitle)).toBeNull();
    expect(validateLength("SEO title", "x".repeat(LIMITS.seoTitle + 1), LIMITS.seoTitle)).toMatch(/too long/);
    expect(validateLength("SEO description", null, LIMITS.seoDescription)).toBeNull();
  });
});

describe("revision selection", () => {
  const t0 = new Date("2026-01-01T10:00:00Z");
  const at = (ms: number) => new Date(t0.getTime() + ms);
  it("snapshots an autosave at most every 5 minutes", () => {
    expect(autosaveRevisionDue(null, t0)).toBe(true);
    expect(autosaveRevisionDue(t0, at(AUTOSAVE_REVISION_INTERVAL_MS - 1))).toBe(false);
    expect(autosaveRevisionDue(t0, at(AUTOSAVE_REVISION_INTERVAL_MS))).toBe(true);
  });
  it("manual saves always create a manual revision; autosaves only when due; otherwise none", () => {
    expect(revisionKindForSave({ manual: true, lastAutosave: t0, now: at(1000) })).toBe("manual");
    expect(revisionKindForSave({ manual: false, lastAutosave: null, now: t0 })).toBe("autosave");
    expect(revisionKindForSave({ manual: false, lastAutosave: t0, now: at(60_000) })).toBeNull();
    expect(revisionKindForSave({ manual: false, lastAutosave: t0, now: at(6 * 60_000) })).toBe("autosave");
  });
  it("flags unpublished changes only for live posts whose draft moved past the published revision", () => {
    const base = { status: "published", publishedRevisionId: "r", draftRevision: 3, publishedDraftRevision: 3 };
    expect(hasUnpublishedChanges(base)).toBe(false);
    expect(hasUnpublishedChanges({ ...base, draftRevision: 4 })).toBe(true);
    expect(hasUnpublishedChanges({ ...base, publishedDraftRevision: null, draftRevision: 0 })).toBe(false); // imported, untouched
    expect(hasUnpublishedChanges({ ...base, publishedDraftRevision: null, draftRevision: 1 })).toBe(true); // imported, edited
    expect(hasUnpublishedChanges({ ...base, status: "draft", publishedRevisionId: null, draftRevision: 9 })).toBe(false);
  });
});

describe("autosave sequencing (conflict reducer)", () => {
  it("a late response for an older request never overwrites newer local state", () => {
    let m = initialSave(5);
    m = run(m, { type: "edit" }, { type: "start" }); // request #1 in flight (seq 1)
    m = run(m, { type: "edit" }, { type: "edit" }); // typing continues (seq 3)
    expect(m.status).toBe("saving");
    m = run(m, { type: "ok", sentSeq: 1, revision: 6 });
    expect(m.revision).toBe(6);
    expect(m.status).toBe("unsaved"); // newer edits exist, so NOT "saved"
    expect(canSend(m)).toBe(true);
    m = run(m, { type: "start" }); // request #2 (seq 3)
    m = run(m, { type: "ok", sentSeq: 3, revision: 7 });
    expect(m.status).toBe("saved");
    // a duplicate/late ack for seq 1 arriving now is ignored
    const late = saveReducer(m, { type: "ok", sentSeq: 1, revision: 6 });
    expect(late.revision).toBe(7);
    expect(late.savedSeq).toBe(3);
    expect(late.status).toBe("saved");
  });
  it("409 moves to conflict, blocks sending, and keeps the local seq", () => {
    let m = run(initialSave(2), { type: "edit" }, { type: "start" }, { type: "conflict", sentSeq: 1, serverRevision: 9 });
    expect(m.status).toBe("conflict");
    expect(m.serverRevision).toBe(9);
    expect(canSend(m)).toBe(false);
    m = run(m, { type: "edit" });
    expect(m.status).toBe("conflict"); // typing never leaves the conflict state by itself
    expect(m.seq).toBe(2);
    m = run(m, { type: "keepMine" }); // overwrite: rebase on the server revision
    expect(m.revision).toBe(9);
    expect(m.status).toBe("unsaved");
    expect(canSend(m)).toBe(true);
  });
  it("load latest adopts the server revision and clears everything pending", () => {
    const m = run(initialSave(2), { type: "edit" }, { type: "start" }, { type: "conflict", sentSeq: 1, serverRevision: 9 }, { type: "loadedLatest", revision: 9 });
    expect(m).toMatchObject({ status: "saved", revision: 9, serverRevision: null, inflightSeq: null });
    expect(canSend(m)).toBe(false);
  });
  it("401 and network failures keep the edit pending and retry with exponential backoff", () => {
    let m = run(initialSave(1), { type: "edit" }, { type: "start" }, { type: "unauthorized", sentSeq: 1 });
    expect(m.status).toBe("signedout");
    expect(canSend(m)).toBe(true); // still has unsaved work → keeps retrying
    m = run(m, { type: "start" }, { type: "network", sentSeq: 1 });
    expect(m.status).toBe("offline");
    expect([1, 2, 3, 4, 5, 6, 7].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    m = run(m, { type: "start" }, { type: "ok", sentSeq: 1, revision: 2 });
    expect(m).toMatchObject({ status: "saved", retries: 0, revision: 2 });
  });
  it("edits while offline or signed out keep that status", () => {
    expect(run(initialSave(1), { type: "edit" }, { type: "start" }, { type: "network", sentSeq: 1 }, { type: "edit" }).status).toBe("offline");
    expect(run(initialSave(1), { type: "edit" }, { type: "start" }, { type: "unauthorized", sentSeq: 1 }, { type: "edit" }).status).toBe("signedout");
  });
  it("a rejected save (422) is a hard failure until the next edit", () => {
    const m = run(initialSave(1), { type: "edit" }, { type: "start" }, { type: "rejected", sentSeq: 1 });
    expect(m.status).toBe("failed");
    expect(run(m, { type: "edit" }).status).toBe("unsaved");
  });
});

describe("local mirror helpers", () => {
  it("keys by post id and revision; compares title+doc+settings", () => {
    expect(mirrorKey("abc", 4)).toBe("elivatr:draft:abc:4");
    const a = { title: "T", doc: { a: 1 }, settings: { x: 1 } };
    expect(sameContent(a, { ...a })).toBe(true);
    expect(sameContent(a, { ...a, title: "U" })).toBe(false);
    expect(sameContent(a, { ...a, doc: { a: 2 } })).toBe(false);
  });
});

describe("body size is enforced on the bytes actually read", () => {
  const mk = (chunks: string[], headers: Record<string, string> = {}) =>
    new Request("http://x.test/", {
      method: "POST",
      headers,
      body: new ReadableStream({ start(c) { for (const s of chunks) c.enqueue(new TextEncoder().encode(s)); c.close(); } }),
      // @ts-expect-error Node's fetch requires duplex for stream bodies
      duplex: "half",
    });
  it("reads a body within the limit", async () => {
    expect(await readTextLimited(mk(["ab", "cd"]), 10)).toBe("abcd");
  });
  it("rejects when the streamed bytes exceed the limit although no content-length was declared", async () => {
    await expect(readTextLimited(mk(["x".repeat(6), "y".repeat(6)]), 10)).rejects.toBeInstanceOf(BodyTooLarge);
  });
  it("rejects when content-length lies low but the stream is large", async () => {
    await expect(readTextLimited(mk(["z".repeat(50)], { "content-length": "3" }), 10)).rejects.toBeInstanceOf(BodyTooLarge);
  });
  it("rejects early on an honest oversized content-length", async () => {
    await expect(readTextLimited(new Request("http://x.test/", { method: "POST", body: "x".repeat(20) }), 10)).rejects.toBeInstanceOf(BodyTooLarge);
  });
});
