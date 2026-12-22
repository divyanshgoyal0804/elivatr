import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { DIRS, FILES, MAX_ORIGINAL_BYTES } from "./config";
import { exists, politeFetch, readJson, sha256, writeJson } from "./util";

export interface AssetRecord {
  id: string;
  sourceUrl: string;
  chosenFrom: string[];
  mime: string;
  bytes: number;
  sha256: string;
  width?: number;
  height?: number;
  originalPath?: string; // repo-relative
  originalSkipped?: string;
  publicPath?: string; // url path, e.g. /media/source/foo.webp
  derivatives: Array<{ path: string; width: number; format: string }>;
  usedBy: string[];
  kind: string;
}
export interface AssetFailure {
  sourceUrl: string;
  reason: string;
  usedBy: string[];
}
export interface AssetsFile {
  generated: string;
  assets: AssetRecord[];
  failures: AssetFailure[];
  externalNotDownloaded: Array<{ url: string; kind: string; usedBy: string[] }>;
  oversize: Array<{ sourceUrl: string; bytes: number }>;
}

const sizeSuffix = /-(\d{2,5})x(\d{2,5})(?=\.[A-Za-z0-9]+$)/;
const scaledSuffix = /-scaled(?=\.[A-Za-z0-9]+$)/;

/** Candidate list ordered best-first: unsized WordPress original, then largest by encoded dimensions. */
export function rankCandidates(cands: string[]): string[] {
  const area = (u: string) => {
    const m = sizeSuffix.exec(u.split("?")[0]!);
    return m ? Number(m[1]) * Number(m[2]) : Number.MAX_SAFE_INTEGER;
  };
  const stripped: string[] = [];
  for (const c of cands) {
    const clean = c.split("?")[0]!;
    if (sizeSuffix.test(clean)) stripped.push(clean.replace(sizeSuffix, ""));
    if (scaledSuffix.test(clean)) stripped.push(clean.replace(scaledSuffix, ""));
  }
  const uniq = [...new Set([...stripped, ...[...cands].sort((a, b) => area(b) - area(a))])];
  return uniq;
}

function safeName(u: string): string {
  const url = new URL(u);
  let p = decodeURIComponent(url.pathname).replace(/^\/wp-content\/uploads\//, "").replace(/^\//, "");
  if (url.hostname !== "elivatr.com") p = url.hostname + "-" + p;
  p = p.replace(/\//g, "-").replace(/[^A-Za-z0-9._-]/g, "_");
  return p;
}

const headCache = new Map<string, { ok: boolean; mime: string; bytes: number }>();
async function probe(url: string): Promise<{ ok: boolean; mime: string; bytes: number }> {
  const hit = headCache.get(url);
  if (hit) return hit;
  let r = { ok: false, mime: "", bytes: 0 };
  try {
    const res = await politeFetch(url, { method: "HEAD" });
    r = { ok: res.ok, mime: res.headers.get("content-type") ?? "", bytes: Number(res.headers.get("content-length") ?? 0) };
  } catch {
    /* ignore */
  }
  headCache.set(url, r);
  return r;
}

export function loadAssets(): AssetsFile | null {
  return exists(FILES.assets) ? readJson<AssetsFile>(FILES.assets) : null;
}

export interface AssetRequest {
  ownerId: string;
  kind: string;
  candidates: string[];
}

export async function importAssets(requests: AssetRequest[]): Promise<AssetsFile> {
  fs.mkdirSync(DIRS.assetsOriginal, { recursive: true });
  fs.mkdirSync(DIRS.publicMedia, { recursive: true });
  const prev = loadAssets();
  const bySource = new Map<string, AssetRecord>();
  for (const a of prev?.assets ?? []) for (const c of a.chosenFrom) bySource.set(c, a);
  const failures: AssetFailure[] = [];
  const external: AssetsFile["externalNotDownloaded"] = [];
  const oversize: AssetsFile["oversize"] = [...(prev?.oversize ?? [])];
  const wantByUrl = new Map<string, { cands: string[]; usedBy: string[]; kind: string }>();
  const external2 = new Map<string, { kind: string; usedBy: string[] }>();

  for (const r of requests) {
    const cands = r.candidates.filter(Boolean);
    if (!cands.length) continue;
    if (r.kind === "embed") {
      const e = external2.get(cands[0]!) ?? { kind: "embed", usedBy: [] };
      e.usedBy.push(r.ownerId);
      external2.set(cands[0]!, e);
      continue;
    }
    const origin = cands.filter((c) => {
      try {
        return new URL(c).hostname.replace(/^www\./, "") === "elivatr.com";
      } catch {
        return false;
      }
    });
    if (!origin.length) {
      const e = external2.get(cands[0]!) ?? { kind: r.kind, usedBy: [] };
      e.usedBy.push(r.ownerId);
      external2.set(cands[0]!, e);
      continue;
    }
    const ranked = rankCandidates(origin);
    const key = ranked.join("|");
    const w = wantByUrl.get(key) ?? { cands: ranked, usedBy: [], kind: r.kind };
    w.usedBy.push(r.ownerId);
    wantByUrl.set(key, w);
  }
  for (const [url, e] of external2) external.push({ url, kind: e.kind, usedBy: e.usedBy });

  const assets: AssetRecord[] = [];
  let n = 0;
  for (const [, want] of wantByUrl) {
    n++;
    let chosen: string | null = null;
    let buf: Buffer | null = null;
    let mime = "";
    for (const c of want.cands) {
      const known = bySource.get(c);
      if (known && (known.originalPath ? exists(path.join(DIRS.assetsOriginal, path.basename(known.originalPath))) : true) && (known.publicPath ? exists(path.join(DIRS.publicMedia, path.basename(known.publicPath))) : true)) {
        chosen = c;
        break;
      }
      const p = await probe(c);
      if (!p.ok || !/^(image|video|application\/(pdf|octet-stream))/.test(p.mime)) continue;
      const res = await politeFetch(c);
      if (!res.ok) continue;
      buf = Buffer.from(await res.arrayBuffer());
      mime = res.headers.get("content-type") ?? p.mime;
      chosen = c;
      break;
    }
    if (!chosen) {
      failures.push({ sourceUrl: want.cands[0] ?? "", reason: "no candidate returned an image (HTTP error or non-image)", usedBy: want.usedBy });
      continue;
    }
    const rec = bySource.get(chosen);
    if (!buf) {
      if (!rec) continue;
      const already = assets.find((a) => a.id === rec.id);
      if (already) {
        already.usedBy.push(...want.usedBy);
      } else {
        assets.push({ ...rec, usedBy: [...want.usedBy] });
      }
      continue;
    }
    const name = safeName(chosen);
    const ext = path.extname(name).toLowerCase();
    const stem = name.slice(0, name.length - ext.length);
    const hash = sha256(buf);
    const dupe = assets.find((a) => a.sha256 === hash);
    if (dupe) {
      dupe.usedBy.push(...want.usedBy);
      dupe.chosenFrom.push(chosen);
      continue;
    }
    const record: AssetRecord = {
      id: `asset-${hash.slice(0, 10)}`,
      sourceUrl: chosen,
      chosenFrom: [chosen],
      mime,
      bytes: buf.length,
      sha256: hash,
      derivatives: [],
      usedBy: [...want.usedBy],
      kind: want.kind,
    };
    if (buf.length <= MAX_ORIGINAL_BYTES) {
      fs.writeFileSync(path.join(DIRS.assetsOriginal, name), buf);
      record.originalPath = `content/source/assets-original/${name}`;
    } else {
      record.originalSkipped = `>${MAX_ORIGINAL_BYTES} bytes (${buf.length}); not committed`;
      oversize.push({ sourceUrl: chosen, bytes: buf.length });
    }
    try {
      if (ext === ".svg") {
        fs.writeFileSync(path.join(DIRS.publicMedia, name), buf);
        record.publicPath = `/media/source/${name}`;
      } else if (/^video\//.test(mime)) {
        if (buf.length <= MAX_ORIGINAL_BYTES) {
          fs.writeFileSync(path.join(DIRS.publicMedia, name), buf);
          record.publicPath = `/media/source/${name}`;
        }
      } else if (ext === ".gif" || ext === ".ico") {
        fs.writeFileSync(path.join(DIRS.publicMedia, name), buf);
        record.publicPath = `/media/source/${name}`;
        if (ext === ".gif") {
          const meta = await sharp(buf, { animated: false }).metadata();
          record.width = meta.width;
          record.height = meta.height;
        }
      } else if (/^image\//.test(mime)) {
        const img = sharp(buf, { failOn: "none" }).rotate();
        const meta = await sharp(buf, { failOn: "none" }).metadata();
        record.width = meta.width;
        record.height = meta.height;
        const maxW = 2560;
        const full = `${stem}.webp`;
        const lossless = ext === ".png" && (meta.hasAlpha ?? false) && buf.length < 400_000;
        await img.clone().resize({ width: Math.min(meta.width ?? maxW, maxW), withoutEnlargement: true }).webp({ quality: 84, lossless, effort: 5 }).toFile(path.join(DIRS.publicMedia, full));
        record.publicPath = `/media/source/${full}`;
        record.derivatives.push({ path: `/media/source/${full}`, width: Math.min(meta.width ?? maxW, maxW), format: "webp" });
        for (const w of [1280, 640]) {
          if ((meta.width ?? 0) > w * 1.15) {
            const f = `${stem}-${w}.webp`;
            await img.clone().resize({ width: w, withoutEnlargement: true }).webp({ quality: 82, lossless: false, effort: 5 }).toFile(path.join(DIRS.publicMedia, f));
            record.derivatives.push({ path: `/media/source/${f}`, width: w, format: "webp" });
          }
        }
      }
    } catch (e) {
      failures.push({ sourceUrl: chosen, reason: `sharp failed: ${(e as Error).message.split("\n")[0]}`, usedBy: want.usedBy });
    }
    assets.push(record);
    if (n % 20 === 0) console.log(`[assets] ${n}/${wantByUrl.size}`);
  }
  const out: AssetsFile = { generated: new Date().toISOString(), assets, failures, externalNotDownloaded: external, oversize };
  writeJson(FILES.assets, out);
  return out;
}
