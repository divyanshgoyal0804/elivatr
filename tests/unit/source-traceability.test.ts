import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const manifestPath = path.join(ROOT, "content/source/manifest.json");
const siteDir = path.join(ROOT, "content/site");

interface Block {
  id: string;
  text: string;
  href?: string;
  newDestination?: string | null;
  media?: { src: string; localPath?: string };
}

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walkFiles(p) : p.endsWith(".json") ? [p] : [];
  });
}

/** Keys whose string values are structural (routes, ids, asset paths), not public copy. */
const STRUCTURAL_KEYS = new Set([
  "src", "href", "hrefSrc", "path", "slug", "id", "kind", "route", "target", "platform", "type", "role",
  "surface", "textTransform", "localPath", "assetId", "sourceUrl", "tel", "mailto", "action", "method", "key",
  "width", "height", "hiddenState", "rel", "group", "variant", "note", "origin", "dateISO", "source", "srcset", "canonical", "robots", "ogImage", "homeHref", "legacyPath", "file", "classification", "container", "importedExcerpt" /* comparison key only, never rendered */,
]);

type Hit = { file: string; ptr: string; text: string; src: string };

function collect(node: unknown, file: string, ptr: string, hits: Hit[], strays: Array<{ file: string; ptr: string; value: string }>): void {
  if (Array.isArray(node)) {
    node.forEach((v, i) => collect(v, file, `${ptr}/${i}`, hits, strays));
    return;
  }
  if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (typeof o.text === "string" && typeof o.src === "string") hits.push({ file, ptr, text: o.text, src: o.src });
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "string") {
        const isRef = k === "text" && typeof o.src === "string";
        if (!isRef && !STRUCTURAL_KEYS.has(k)) strays.push({ file, ptr: `${ptr}/${k}`, value: v });
      } else collect(v, file, `${ptr}/${k}`, hits, strays);
    }
  }
}

const haveManifest = fs.existsSync(manifestPath);
const manifest: Block[] = haveManifest ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : [];
const byId = new Map(manifest.map((b) => [b.id, b]));
const files = walkFiles(siteDir);

describe("content/site traceability", () => {
  it("has a manifest and site files", () => {
    expect(haveManifest, "run npm run import:source first").toBe(true);
    expect(files.length).toBeGreaterThan(5);
  });

  it("manifest block ids are unique", () => {
    expect(new Set(manifest.map((b) => b.id)).size).toBe(manifest.length);
  });

  const hits: Hit[] = [];
  const strays: Array<{ file: string; ptr: string; value: string }> = [];
  for (const f of files) collect(JSON.parse(fs.readFileSync(f, "utf8")), path.relative(ROOT, f), "", hits, strays);

  it("every {text, src} resolves to a manifest block with identical text", () => {
    expect(hits.length).toBeGreaterThan(50);
    const bad = hits.filter((h) => byId.get(h.src)?.text !== h.text).map((h) => `${h.file}${h.ptr}: "${h.text}" vs ${byId.has(h.src) ? `"${byId.get(h.src)!.text}"` : `missing block ${h.src}`}`);
    expect(bad).toEqual([]);
  });

  it("no free-floating copy: every string leaf is a traced text or a structural key", () => {
    expect(strays.map((s) => `${s.file}${s.ptr}: ${s.value.slice(0, 60)}`)).toEqual([]);
  });

  it("every link/media reference points at a real manifest block", () => {
    const missing: string[] = [];
    for (const f of files) {
      const walk = (n: unknown, ptr: string) => {
        if (Array.isArray(n)) n.forEach((v, i) => walk(v, `${ptr}/${i}`));
        else if (n && typeof n === "object") {
          const o = n as Record<string, unknown>;
          for (const key of ["src", "hrefSrc"]) {
            const v = o[key];
            if (typeof v === "string" && !byId.has(v)) missing.push(`${path.relative(ROOT, f)}${ptr}/${key}: ${v}`);
          }
          for (const [k, v] of Object.entries(o)) walk(v, `${ptr}/${k}`);
        }
      };
      walk(JSON.parse(fs.readFileSync(f, "utf8")), "");
    }
    expect(missing).toEqual([]);
  });

  it("link hrefs in site data equal the manifest block destination", () => {
    const bad: string[] = [];
    for (const f of files) {
      const walk = (n: unknown, ptr: string) => {
        if (Array.isArray(n)) n.forEach((v, i) => walk(v, `${ptr}/${i}`));
        else if (n && typeof n === "object") {
          const o = n as Record<string, unknown>;
          if (typeof o.href === "string" && typeof o.hrefSrc === "string") {
            const b = byId.get(o.hrefSrc);
            const expected = b ? (b.newDestination ?? b.href) : undefined;
            if (b && o.href !== expected && o.href !== b.href) bad.push(`${path.relative(ROOT, f)}${ptr}: ${o.href} vs ${expected}`);
          }
          for (const [k, v] of Object.entries(o)) walk(v, `${ptr}/${k}`);
        }
      };
      walk(JSON.parse(fs.readFileSync(f, "utf8")), "");
    }
    expect(bad).toEqual([]);
  });
});
