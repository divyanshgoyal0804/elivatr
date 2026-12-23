import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { formatPostDate } from "@/lib/format";
import { archiveExcerpt } from "@/components/site/blog/archive-view";

describe("formatPostDate (IST)", () => {
  it("prints the IST calendar day for a timestamp between 00:00 and 05:29 IST", () => {
    // 2026-12-23 19:45 UTC = 2026-12-24 01:15 IST
    expect(formatPostDate("2026-12-23T19:45:00.000Z")).toBe("December 24, 2026");
  });
});

describe("archiveExcerpt", () => {
  const entry = { text: "long wp excerpt […]", importedExcerpt: "short imported" };
  it("uses the frozen source excerpt while the CMS excerpt is the imported one", () => {
    expect(archiveExcerpt(entry, "short imported")).toBe("long wp excerpt […]");
  });
  it("falls back to the CMS excerpt once an editor changed it", () => {
    expect(archiveExcerpt(entry, "edited by editor")).toBeUndefined();
  });
  it("is undefined without an entry", () => {
    expect(archiveExcerpt(undefined, "x")).toBeUndefined();
  });
});
