// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearMirror, mirrorKey, readMirror, writeMirror } from "@/lib/editor/local-mirror";

const settings = {} as never;
const good = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "ok" }] }] };
beforeEach(() => localStorage.clear());

describe("local mirror validation", () => {
  it("returns a valid copy", () => {
    writeMirror("p1", { base: 1, at: 5, title: "T", doc: good, settings });
    expect(readMirror("p1")?.title).toBe("T");
  });
  it("silently discards copies whose doc fails the schema (and removes them)", () => {
    localStorage.setItem(mirrorKey("p2", 1), JSON.stringify({ base: 1, at: 9, title: "T", doc: { type: "doc", content: [{ type: "script" }] }, settings }));
    expect(readMirror("p2")).toBeNull();
    expect(localStorage.getItem(mirrorKey("p2", 1))).toBeNull();
    localStorage.setItem(mirrorKey("p3", 1), "{broken");
    expect(readMirror("p3")).toBeNull();
    clearMirror("p3");
  });
  it("falls back to an older valid copy when the newest is invalid", () => {
    writeMirror("p4", { base: 1, at: 1, title: "old", doc: good, settings });
    localStorage.setItem(mirrorKey("p4", 2), JSON.stringify({ base: 2, at: 99, title: "new", doc: 42, settings }));
    expect(readMirror("p4")?.title).toBe("old");
  });
});
