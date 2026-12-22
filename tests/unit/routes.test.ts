import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { activeTabFor, SERVICE_PATHS, WORK_DETAIL_PATHS } from "@/lib/routes";
import { REDIRECTS } from "@/lib/redirects";
import { getNavigation, getFooter, getOffcanvasContact, listPages, mailHref, telHref } from "@/lib/content";

describe("active tab matching", () => {
  it.each([
    ["/", null],
    ["/work/", "work"],
    ["/work", "work"],
    ["/whisky-packging-design/", "work"],
    ["/brand-identity/", "services"],
    ["/seo/", "services"],
    ["/about/", "about"],
    ["/case-studies/", "case-studies"],
    ["/portfolio-item/about-intraglobe/", "case-studies"],
    ["/contact/", "contact"],
    ["/blog/", null],
    ["/how-to-choose-the-right-social-media-marketing-agency-in-noida/", null],
    ["/career/", null],
  ])("%s -> %s", (p, tab) => expect(activeTabFor(p)).toBe(tab));
});

describe("route map vs content", () => {
  const pages = listPages().map((p) => p.path);
  it("service routes exist in content and navigation", () => {
    for (const s of SERVICE_PATHS) expect(pages).toContain(s);
    expect(getNavigation().services.map((s) => s.href)).toEqual([...SERVICE_PATHS]);
  });
  it("work detail paths match content/site/work", () => {
    const files = readdirSync("content/site/work").map((f) => `/${f.replace(".json", "")}/`);
    expect([...WORK_DETAIL_PATHS].sort()).toEqual(files.sort());
  });
  it("footer links all resolve to real pages", () => {
    for (const l of getFooter().links) expect(pages).toContain(l.href);
  });
});

describe("redirects", () => {
  it("are permanent", () => REDIRECTS.forEach((r) => expect(r.permanent).toBe(true)));
  it("are one hop: no destination is itself a source", () => {
    const sources = new Set(REDIRECTS.map((r) => r.source));
    for (const r of REDIRECTS) expect(sources.has(r.destination)).toBe(false);
  });
  it("destinations are real pages", () => {
    const pages = listPages().map((p) => p.path);
    for (const r of REDIRECTS) expect(pages).toContain(r.destination);
  });
  it("legacy project1 path redirects to about-intraglobe", () => {
    expect(REDIRECTS[0]).toMatchObject({ source: "/portfolio-item/project1/", destination: "/portfolio-item/about-intraglobe/" });
  });
});

describe("contact derivation (never the placeholder hrefs)", () => {
  it("derives tel/mailto from visible text", () => {
    expect(telHref("+919310766684")).toBe("tel:+919310766684");
    expect(telHref("+91 9310766684")).toBe("tel:+919310766684");
    expect(mailHref("hello@elivatr.com")).toBe("mailto:hello@elivatr.com");
    const c = getOffcanvasContact(getNavigation());
    expect(c).toEqual({ phone: "+91 9310766684", email: "hello@elivatr.com" });
    expect(JSON.stringify(getFooter())).not.toMatch(/18884567890|loremips/);
  });
});
