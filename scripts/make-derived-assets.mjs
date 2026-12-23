/**
 * Derived (not replacement) image assets, generated from the originals in public/media/source with sharp. Originals are never modified.
 *   node scripts/make-derived-assets.mjs
 * 1. public/media/derived/logos/<same name>.webp: each client logo as a one-colour (ink) mark on a transparent background
 *    (alpha comes from the logo's darkness), so it sits on the lime field with no blend mode and survives any compositing/motion state.
 *    Same basename as the source, so source traceability (verify:content media keys) is unchanged.
 * 2. public/media/derived/hero-phone-*.webp: portrait crops (600x850, the source's full height) of the three hero artworks, centred on the
 *    product, used only by the phone stage (<picture> art direction) so the whole product reads in a portrait frame.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const src = (f) => path.join(root, "public/media/source", f);
const out = (...p) => path.join(root, "public/media/derived", ...p);
fs.mkdirSync(out("logos"), { recursive: true });

const home = JSON.parse(fs.readFileSync(path.join(root, "content/site/home.json"), "utf8"));
for (const l of home.clients.logos) {
  const file = path.basename(l.path);
  const { data, info } = await sharp(src(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buf = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3] / 255;
    const dark = 1 - (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const alpha = Math.max(0, Math.min(1, a * Math.pow(dark, 0.8) * 1.45));
    buf[i * 4] = 20; buf[i * 4 + 1] = 20; buf[i * 4 + 2] = 20; buf[i * 4 + 3] = Math.round(alpha * 255);
  }
  await sharp(buf, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality: 95, alphaQuality: 100, effort: 5 }).toFile(out("logos", file));
}

const crops = [
  ["hero-phone-tubes.webp", "2025-08-Fineart-4.webp", 443],
  ["hero-phone-nasha.webp", "2025-08-Nasha-Nawab.webp", 440],
  ["hero-phone-saldah.webp", "2025-08-Saldah-AD-1.webp", 431],
];
for (const [name, file, left] of crops) {
  await sharp(src(file)).extract({ left, top: 0, width: 600, height: 850 }).webp({ quality: 92 }).toFile(out(name));
}
console.log("derived assets written to public/media/derived");
