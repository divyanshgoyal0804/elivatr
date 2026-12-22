import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cleanPastedHtml } from "@/lib/editor/paste";

const fx = (n: string) => fs.readFileSync(path.join(__dirname, "../fixtures/paste", n), "utf8");

describe("paste cleaner — Word", () => {
  const out = cleanPastedHtml(fx("word.html"));
  it("removes Word junk", () => {
    for (const bad of ["mso-", "<o:p", "o:p", "MsoNormal", "class=", "<!--", "supportLists", "Symbol", "xmlns", "<meta", "<style", "Calibri", "lfo1", "javascript", "onclick"]) expect(out).not.toContain(bad);
  });
  it("keeps headings without Word's size/colour noise", () => {
    expect(out).toContain("<h1>Quarterly Review</h1>");
  });
  it("maps inline formatting", () => {
    expect(out).toContain("<strong>Bold centred line</strong>");
    expect(out).toMatch(/<p style="text-align: center"><strong>Bold centred line<\/strong><\/p>/);
    expect(out).toContain("<em>italic words</em>");
    expect(out).toContain("<u>underlined</u>");
    expect(out).toContain("<s>struck</s>");
    expect(out).toMatch(/<span style="font-size: 28px; color: #ff0000">big red<\/span>/);
    expect(out).toMatch(/<span style="font-family: var\(--font-jetbrains-mono\)[^"]*">monospace<\/span>/);
    expect(out).toMatch(/<mark data-color="#ffff00"[^>]*>Highlighted<\/mark>/);
  });
  it("keeps safe links and drops javascript: links", () => {
    expect(out).toContain('<a href="https://elivatr.com/work">our work</a>');
    expect(out).toContain("a bad link");
    expect(out).not.toContain("alert(1)");
  });
  it("turns mso-list paragraphs into real nested lists", () => {
    expect(out).toContain("<ul><li><p>First bullet</p><ul><li><p>Nested bullet</p></li></ul></li><li><p>Second bullet</p></li></ul>");
    expect(out).toContain("<ol><li><p>Step one</p></li><li><p>Step two</p></li></ol>");
  });
  it("maps margin-left to indent", () => {
    expect(out).toContain('<p data-indent="1">Indented paragraph</p>');
  });
});

describe("paste cleaner — Google Docs", () => {
  const out = cleanPastedHtml(fx("gdocs.html"));
  it("unwraps the docs-internal-guid wrapper and drops active content", () => {
    for (const bad of ["docs-internal-guid", "<script", "alert(1)", "<img", "iframe", "onclick", "class=", "data:image", "dir=", "role="]) expect(out).not.toContain(bad);
  });
  it("maps heading h2 and drops default body fonts and colours", () => {
    expect(out).toContain("<h2>Launch notes</h2>");
    expect(out).not.toContain("font-size: 14px");
    expect(out).not.toContain("#000000");
    expect(out).not.toContain("Arial");
  });
  it("maps weight/style/decoration spans to marks", () => {
    expect(out).toContain("<strong>Bold start, </strong>");
    expect(out).toContain("<em>italic middle, </em>");
    expect(out).toContain("<u>underlined end</u>");
    expect(out).toMatch(/<p style="text-align: justify">/);
  });
  it("maps serif, colour, highlight and size", () => {
    expect(out).toMatch(/font-family: var\(--font-source-serif\)/);
    expect(out).toContain("color: #e31e27");
    expect(out).toContain('<mark data-color="#c1f915"');
    expect(out).toMatch(/font-size: 32px">\s*large/);
  });
  it("keeps real lists, links (without the underline mark), and centred breaks", () => {
    expect(out).toContain("<ul><li><p>");
    expect(out).toContain("Docs bullet one");
    expect(out).toMatch(/<a href="https:\/\/www\.google\.com\/url\?q=https:\/\/elivatr\.com\/&amp;sa=D">/);
    expect(out).toMatch(/<p style="text-align: center">Centred<br>after break<\/p>/);
    expect(out).toContain("Clean <strong>me</strong>");
  });
});

describe("paste cleaner — misc", () => {
  it("returns empty for empty or active-only input", () => {
    expect(cleanPastedHtml("")).toBe("");
    expect(cleanPastedHtml("<script>alert(1)</script><style>p{}</style>")).toBe("");
  });
  it("maps h5/h6 to h4 and drops images", () => {
    expect(cleanPastedHtml("<h6>Small</h6><p><img src='https://x.test/a.png'>t</p>")).toBe("<h4>Small</h4><p>t</p>");
  });
  it("wraps inline-only html in a paragraph", () => {
    expect(cleanPastedHtml("<b>x</b> y")).toBe("<p><strong>x</strong> y</p>");
  });
  it("normalises size to the nearest allowed px and drops default pt sizes", () => {
    expect(cleanPastedHtml('<p><span style="font-size:21px">a</span><span style="font-size:11pt">b</span><span style="font-size:30pt">c</span></p>')).toBe('<p><span style="font-size: 20px">a</span>b<span style="font-size: 40px">c</span></p>');
  });
});
