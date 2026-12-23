/* eslint-disable @typescript-eslint/no-explicit-any */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { build } from "esbuild";
import { config } from "dotenv";
import postgres from "postgres";
import { HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN } from "./global-setup";

config({ path: [".env.local", ".env"] });
const DB_URL = process.env.E2E_DATABASE_URL ?? "postgres://elivatr:elivatr@localhost:5433/elivatr_test";
const sql = postgres(DB_URL, { max: 2 });
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
});
const objectExists = (key: string) => s3.send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key })).then(() => true, () => false);
const fx = (n: string) => fs.readFileSync(`tests/fixtures/${n}`);
const b64 = (n: string) => fx(n).toString("base64");
const rowOf = async (id: string) => (await sql`select * from media where id = ${id}`)[0] as { key: string; status: string; error: string | null; variants: Record<string, { key: string }> } | undefined;

test.describe.configure({ mode: "serial" });

let page: Page;
let clientBundle: string;

test.beforeAll(async ({ browser }) => {
  clientBundle = (await build({ entryPoints: ["lib/storage/upload-client.ts"], bundle: true, format: "iife", globalName: "UploadClient", write: false, target: "es2020" })).outputFiles[0]!.text;
  page = await browser.newPage();
  await page.goto("/admin/login/");
  await page.getByLabel("Email").fill(ADMIN.email);
  await page.getByLabel("Password").fill(ADMIN.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/admin/posts/");
  await page.addScriptTag({ content: clientBundle });
});
test.afterAll(async () => {
  execFileSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/publish-with-media.ts", "delete", "x"], { env: { ...process.env, DATABASE_URL: DB_URL }, stdio: "ignore" });
  await sql.end();
  await page.close();
});

interface RunSpec { name: string; type: string; b64?: string; zeros?: number; prefixB64?: string; abortOnProgress?: boolean }
interface RunResult { ok: boolean; media?: Record<string, any>; error?: { code: string; message: string; serverCode?: string }; fractions: number[]; stages: string[] }

/** Runs the REAL browser upload helper (XHR to MinIO) inside the logged-in admin page. */
async function upload(spec: RunSpec): Promise<RunResult> {
  return page.evaluate(async (s) => {
    const dec = (x: string) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
    const parts: BlobPart[] = [];
    if (s.b64) parts.push(dec(s.b64));
    if (s.prefixB64) parts.push(dec(s.prefixB64));
    if (s.zeros) {
      const n = s.zeros;
      if (s.prefixB64) {
        // MP4 'free' box: valid trailing padding so a >100MB file is still a real MP4
        const h = new Uint8Array(8);
        new DataView(h.buffer).setUint32(0, n + 8);
        h.set([0x66, 0x72, 0x65, 0x65], 4);
        parts.push(h);
      }
      parts.push(new Blob([new ArrayBuffer(n)]));
    }
    const file = new File(parts, s.name, { type: s.type });
    const ac = new AbortController();
    const fractions: number[] = [];
    const stages: string[] = [];
    try {
      const media = await (window as any).UploadClient.uploadMedia(file, {
        signal: ac.signal,
        onProgress: (p: { fraction: number }) => { fractions.push(p.fraction); if (s.abortOnProgress && p.fraction > 0) ac.abort(); },
        onStage: (st: string) => stages.push(st),
      });
      return { ok: true, media, fractions, stages };
    } catch (e: any) {
      return { ok: false, error: { code: e.code, message: e.message, serverCode: e.serverCode }, fractions, stages };
    }
  }, spec) as Promise<RunResult>;
}

const origin = (page: Page) => new URL(page.url()).origin;
const adminGet = (path: string, headers: Record<string, string> = {}) => page.request.get(path, { headers });
let pngId: string;
let mp4Id: string;

test("image upload: direct-to-storage with progress, dimensions and webp variants", async ({ request }) => {
  const reqs: string[] = [];
  page.on("request", (r) => { if (r.method() === "PUT") reqs.push(r.url()); });
  const r = await upload({ name: "My Photo.png", type: "image/png", b64: b64("photo-1200.png") });
  expect(r.error).toBeUndefined();
  expect(r.ok).toBe(true);
  expect(reqs.length).toBe(1);
  expect(new URL(reqs[0]!).port).toBe(new URL(process.env.S3_ENDPOINT!).port); // bytes went straight to storage, not through Next
  expect(r.fractions.length).toBeGreaterThanOrEqual(2);
  expect(r.fractions[r.fractions.length - 1]).toBe(1);
  expect([...r.fractions].sort((a, b) => a - b)).toEqual(r.fractions);
  expect(r.stages).toEqual(["preparing", "uploading", "processing", "done"]);
  expect(r.media).toMatchObject({ kind: "image", mime: "image/png", width: 1200, height: 800, variants: [480, 960], filename: "My-Photo.png" });
  expect(JSON.stringify(r.media)).not.toMatch(/X-Amz|blob:/);
  pngId = r.media!.id;
  const row = await rowOf(pngId);
  expect(row!.key).toMatch(/^uploads\/\d{4}\/\d{2}\/[0-9a-f-]{36}\/My-Photo\.png$/);
  expect(row!.status).toBe("ready");

  // unpublished: anonymous 404 (all variants), admin 200
  for (const v of ["", "original/", "w480/", "w960/"]) {
    expect((await request.get(`/media/${pngId}/${v}`)).status()).toBe(404);
    expect((await adminGet(`/media/${pngId}/${v}`)).status()).toBe(200);
  }
  const w480 = await adminGet(`/media/${pngId}/w480/`);
  expect(w480.headers()["content-type"]).toBe("image/webp");
  expect(w480.headers()["cache-control"]).toBe("private, no-store");
  expect(w480.headers()["cdn-cache-control"]).toBe("no-store"); // unpublished media is never edge-cacheable
  expect(w480.headers()["vercel-cdn-cache-control"]).toBe("no-store");
  expect(w480.headers()["x-content-type-options"]).toBe("nosniff");
  expect(w480.headers()["content-disposition"]).toBe("inline");
  expect(w480.headers()["accept-ranges"]).toBe("bytes");
  const sharp = (await import("sharp")).default;
  expect((await sharp(await w480.body()).metadata()).width).toBe(480);
  // original is byte-identical; w1600 wasn't generated (original is 1200 wide) so it falls back to the original
  expect((await (await adminGet(`/media/${pngId}/`)).body()).equals(fx("photo-1200.png"))).toBe(true);
  expect((await adminGet(`/media/${pngId}/w1600/`)).headers()["content-type"]).toBe("image/png");
  expect((await adminGet(`/media/${pngId}/w999/`)).status()).toBe(404);
  expect((await adminGet(`/media/${pngId}/original/extra/`)).status()).toBe(404);
});

test("video upload: duration/dimensions, Range → 206 with exact bytes, 416, HEAD, ETag/304", async ({ request }) => {
  const r = await upload({ name: "clip.mp4", type: "video/mp4", b64: b64("tiny.mp4") });
  expect(r.error).toBeUndefined();
  expect(r.media).toMatchObject({ kind: "video", mime: "video/mp4", width: 64, height: 48 });
  expect(r.media!.duration).toBeGreaterThan(0.8);
  mp4Id = r.media!.id;
  const file = fx("tiny.mp4");
  expect((await request.get(`/media/${mp4Id}/`, { headers: { Range: "bytes=0-99" } })).status()).toBe(404); // anon

  const full = await adminGet(`/media/${mp4Id}/`);
  expect(full.status()).toBe(200);
  expect(full.headers()["content-type"]).toBe("video/mp4");
  expect((await full.body()).equals(file)).toBe(true);

  const part = await adminGet(`/media/${mp4Id}/`, { Range: "bytes=100-299" });
  expect(part.status()).toBe(206);
  expect(part.headers()["content-range"]).toBe(`bytes 100-299/${file.length}`);
  expect((await part.body()).equals(file.subarray(100, 300))).toBe(true);
  const suffix = await adminGet(`/media/${mp4Id}/`, { Range: "bytes=-50" });
  expect(suffix.status()).toBe(206);
  expect((await suffix.body()).equals(file.subarray(file.length - 50))).toBe(true);
  const open = await adminGet(`/media/${mp4Id}/`, { Range: `bytes=${file.length - 10}-` });
  expect((await open.body()).equals(file.subarray(file.length - 10))).toBe(true);
  expect((await adminGet(`/media/${mp4Id}/`, { Range: `bytes=${file.length + 5}-` })).status()).toBe(416);

  const head = await page.request.head(`/media/${mp4Id}/`);
  expect(head.status()).toBe(200);
  expect(head.headers()["accept-ranges"]).toBe("bytes");
  const etag = full.headers()["etag"]!;
  expect((await adminGet(`/media/${mp4Id}/`, { "If-None-Match": etag })).status()).toBe(304);
});

test("once a published post references the media, anonymous can fetch it (short public cache); unpublish revokes", async ({ request }) => {
  const run = (a: string) => execFileSync("npx", ["tsx", "--conditions=react-server", "tests/e2e/publish-with-media.ts", a, pngId], { env: { ...process.env, DATABASE_URL: DB_URL }, stdio: "pipe" });
  expect((await request.get(`/media/${pngId}/`)).status()).toBe(404);
  run("publish");
  const rows = await sql`select count(*)::int as n from post_revision_media where media_id = ${pngId}`;
  expect(rows[0]!.n).toBe(1);
  const res = await request.get(`/media/${pngId}/w960/`);
  expect(res.status()).toBe(200);
  expect(res.headers()["cache-control"]).toBe("public, max-age=60, stale-while-revalidate=300");
  // published post media: short edge window (unpublish cannot purge the edge); a Range request is never edge-cacheable
  expect(res.headers()["cdn-cache-control"]).toBe("public, s-maxage=240, stale-while-revalidate=60");
  expect(res.headers()["vercel-cdn-cache-control"]).toBe("public, s-maxage=240, stale-while-revalidate=60");
  expect((await request.get(`/media/${pngId}/w960/`, { headers: { Range: "bytes=0-9" } })).headers()["cdn-cache-control"]).toBe("no-store");
  expect(res.headers()["content-type"]).toBe("image/webp");
  // a referenced image can't be deleted from the library
  const del = await page.request.delete(`/api/admin/media/${pngId}/`, { headers: { Origin: origin(page) } });
  expect(del.status()).toBe(409);
  run("unpublish");
  expect((await request.get(`/media/${pngId}/w960/`)).status()).toBe(404);
});

test("captions: valid WebVTT accepted, non-VTT text rejected", async () => {
  const ok = await upload({ name: "captions.vtt", type: "text/vtt", b64: b64("captions.vtt") });
  expect(ok.media).toMatchObject({ kind: "track", mime: "text/vtt" });
  const bad = await upload({ name: "x.vtt", type: "text/vtt", b64: Buffer.from("hello, not captions").toString("base64") });
  expect(bad.ok).toBe(false);
  expect(bad.error).toMatchObject({ code: "verify_failed", serverCode: "bad_content" });
});

test("spoofed files are rejected after upload and the object is deleted", async () => {
  // 1. HTML declared as image/png
  let r = await upload({ name: "evil.png", type: "image/png", b64: Buffer.from("<!doctype html><script>alert(1)</script>").toString("base64") });
  expect(r.ok).toBe(false);
  expect(r.error).toMatchObject({ code: "verify_failed", serverCode: "bad_content" });
  expect(r.error!.message).toMatch(/not a recognised media type|not image\/png/);
  let [row] = await sql`select id, key, status, error from media where filename = 'evil.png' order by created_at desc limit 1`;
  expect(row).toMatchObject({ status: "failed", error: "bad_content" });
  expect(await objectExists(row!.key)).toBe(false);

  // 2. real PNG bytes declared as JPEG
  r = await upload({ name: "renamed.jpg", type: "image/jpeg", b64: b64("tiny.png") });
  expect(r.error).toMatchObject({ code: "verify_failed", serverCode: "bad_content" });
  [row] = await sql`select id, key, status from media where filename = 'renamed.jpg' order by created_at desc limit 1`;
  expect(row!.status).toBe("failed");
  expect(await objectExists(row!.key)).toBe(false);

  // 3. PNG bytes declared as MP4
  r = await upload({ name: "fake.mp4", type: "video/mp4", b64: b64("tiny.png") });
  expect(r.error).toMatchObject({ serverCode: "bad_content" });

  // 4. the same PNG declared as PNG is fine (renamed extension only matters when the declared type is wrong)
  r = await upload({ name: "renamed-but-honest.jpg", type: "image/png", b64: b64("tiny.png") });
  expect(r.ok).toBe(true);
  expect(r.media!.variants).toEqual([]); // 40px wide: no variants, original kept
});

test("disallowed types and oversize files are rejected before any byte is uploaded", async () => {
  const puts: string[] = [];
  const onReq = (r: import("@playwright/test").Request) => { if (r.method() === "PUT") puts.push(r.url()); };
  page.on("request", onReq);
  const svg = await upload({ name: "x.svg", type: "image/svg+xml", b64: Buffer.from("<svg/>").toString("base64") });
  expect(svg.error).toMatchObject({ code: "unsupported" });
  const big = await upload({ name: "huge.png", type: "image/png", zeros: 21 * 1024 * 1024 });
  expect(big.error).toMatchObject({ code: "rejected", serverCode: "too_large" });
  expect(big.error!.message).toMatch(/over the 20 MB limit/);
  const bigVideo = await upload({ name: "huge.mp4", type: "video/mp4", zeros: 501 * 1024 * 1024 });
  expect(bigVideo.error).toMatchObject({ serverCode: "too_large" });
  page.off("request", onReq);
  expect(puts).toEqual([]);
  expect((await sql`select count(*)::int as n from media where filename in ('huge.png','huge.mp4')`)[0]!.n).toBe(0);
  // raw API: bad kind / mime / negative bytes
  const post = (data: unknown) => page.request.post("/api/admin/media/", { data, headers: { Origin: origin(page) } });
  expect((await post({ filename: "a.png", mime: "image/png", bytes: -5, kind: "image" })).status()).toBe(422);
  expect((await post({ filename: "a.png", mime: "image/png", bytes: 5, kind: "audio" })).status()).toBe(422);
  expect((await post({ filename: "a.html", mime: "text/html", bytes: 5, kind: "image" })).status()).toBe(422);
});

test("cancel aborts the transfer and removes the pending row + object", async () => {
  const r = await upload({ name: "cancel-me.mp4", type: "video/mp4", zeros: 80 * 1024 * 1024, abortOnProgress: true });
  expect(r.ok).toBe(false);
  expect(r.error).toMatchObject({ code: "aborted" });
  await expect.poll(async () => (await sql`select count(*)::int as n from media where filename = 'cancel-me.mp4'`)[0]!.n, { timeout: 10_000 }).toBe(0);
  // scoped to this file: specs run in parallel and other tests legitimately hold pending rows of their own
  expect(Number((await sql`select count(*)::int as n from media where status = 'pending' and filename = 'cancel-me.mp4'`)[0]!.n)).toBe(0);
});

test("files over 100MB use multipart upload (16MB parts) and still verify", async () => {
  test.setTimeout(240_000);
  const created: any[] = [];
  const onReq = (r: import("@playwright/test").Request) => { if (r.method() === "PUT") created.push(r.url()); };
  page.on("request", onReq);
  const r = await upload({ name: "big.mp4", type: "video/mp4", prefixB64: b64("tiny.mp4"), zeros: 101 * 1024 * 1024 });
  page.off("request", onReq);
  expect(r.error).toBeUndefined();
  expect(created.length).toBe(7); // ceil(101MB / 16MB)
  expect(created.every((u) => /partNumber=\d/.test(u) && /uploadId=/.test(u))).toBe(true);
  expect(r.media).toMatchObject({ kind: "video", width: 64, height: 48 });
  const row = await rowOf(r.media!.id);
  expect(row!.status).toBe("ready");
  expect(r.fractions[r.fractions.length - 1]).toBe(1);
  // cleanup: remove the big object right away
  const del = await page.request.delete(`/api/admin/media/${r.media!.id}/`, { headers: { Origin: origin(page) } });
  expect(del.status()).toBe(200);
  expect(await objectExists(row!.key)).toBe(false);
});

test("concurrent /complete calls on one multipart upload leave exactly one intact ready row", async () => {
  test.setTimeout(240_000);
  const hdr = { Origin: origin(page) };
  const head = fx("tiny.mp4");
  const free = Buffer.alloc(8 + 101 * 1024 * 1024);
  free.writeUInt32BE(free.length, 0);
  free.write("free", 4, "ascii");
  const file = Buffer.concat([head, free]);
  const create = await page.request.post("/api/admin/media/", { data: { filename: "race.mp4", mime: "video/mp4", bytes: file.length, kind: "video" }, headers: hdr });
  expect(create.status()).toBe(201);
  const { id, upload } = await create.json();
  expect(upload.type).toBe("multipart");
  const parts: Array<{ partNumber: number; etag: string }> = [];
  for (const p of upload.parts as Array<{ partNumber: number; url: string; size: number }>) {
    const start = (p.partNumber - 1) * upload.partSize;
    const r = await fetch(p.url, { method: "PUT", body: file.subarray(start, start + p.size) });
    expect(r.ok).toBe(true);
    parts.push({ partNumber: p.partNumber, etag: r.headers.get("etag")! });
  }
  const results = await Promise.all([1, 2, 3].map(() => page.request.post(`/api/admin/media/${id}/complete/`, { data: { parts }, headers: hdr })));
  const codes = results.map((r) => r.status());
  expect(codes.every((c) => c === 200 || c === 409)).toBe(true); // never 422/5xx from a duplicate
  expect(codes).toContain(200);
  const row = await rowOf(id);
  expect(row!.status).toBe("ready");
  expect(row!.error).toBeNull();
  expect(await objectExists(row!.key)).toBe(true);
  // a late duplicate is idempotent and the object is still there
  const late = await page.request.post(`/api/admin/media/${id}/complete/`, { data: { parts }, headers: hdr });
  expect(late.status()).toBe(200);
  expect((await late.json()).media.id).toBe(id);
  expect((await rowOf(id))!.status).toBe("ready");
  expect(await objectExists(row!.key)).toBe(true);
  expect((await page.request.delete(`/api/admin/media/${id}/`, { headers: hdr })).status()).toBe(200);
});

test("admin API: CSRF and auth", async ({ request }) => {
  const body = { filename: "a.png", mime: "image/png", bytes: 100, kind: "image" };
  // logged-in cookies but a foreign Origin → blocked
  const evil = await page.request.post("/api/admin/media/", { data: body, headers: { Origin: "https://evil.example" } });
  expect(evil.status()).toBe(403);
  // no Origin and not a same-origin fetch → blocked
  expect((await page.request.post("/api/admin/media/", { data: body })).status()).toBe(403);
  // form-encoded / text bodies (what a cross-site <form> can send) → blocked even with a same Origin
  const form = await page.request.post("/api/admin/media/", { form: { filename: "a.png" }, headers: { Origin: origin(page) } });
  expect(form.status()).toBe(403);
  const text = await page.request.post("/api/admin/media/", { data: JSON.stringify(body), headers: { Origin: origin(page), "Content-Type": "text/plain" } });
  expect(text.status()).toBe(403);
  // anonymous with a valid origin → 401, nothing created
  const anon = await request.post("/api/admin/media/", { data: body, headers: { Origin: origin(page) } });
  expect(anon.status()).toBe(401);
  expect((await request.get("/api/admin/media/")).status()).toBe(401);
  expect((await request.post(`/api/admin/media/${pngId}/complete/`, { data: {}, headers: { Origin: origin(page) } })).status()).toBe(401);
  expect((await request.delete(`/api/admin/media/${pngId}/`, { headers: { Origin: origin(page) } })).status()).toBe(401);
  // library listing
  const list = await (await page.request.get("/api/admin/media/?kind=image")).json();
  expect(list.media.some((m: { id: string }) => m.id === pngId)).toBe(true);
  expect(JSON.stringify(list)).not.toMatch(/X-Amz|uploads\//);
});

test("presign refresh works for a pending upload; completing without bytes fails cleanly", async () => {
  const create = await page.request.post("/api/admin/media/", { data: { filename: "never.png", mime: "image/png", bytes: 1234, kind: "image" }, headers: { Origin: origin(page) } });
  expect(create.status()).toBe(201);
  const { id, upload } = await create.json();
  expect(upload.type).toBe("single");
  expect(upload.headers["Content-Type"]).toBe("image/png");
  expect(new Date(upload.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(15 * 60 * 1000);
  expect(new URL(upload.url).searchParams.get("X-Amz-SignedHeaders")).toContain("content-length");
  const again = await page.request.post(`/api/admin/media/${id}/presign/`, { data: {}, headers: { Origin: origin(page) } });
  expect(again.status()).toBe(200);
  const done = await page.request.post(`/api/admin/media/${id}/complete/`, { data: {}, headers: { Origin: origin(page) } });
  expect(done.status()).toBe(422);
  expect((await done.json()).error.code).toBe("missing_object");
  expect((await rowOf(id))!.status).toBe("failed");
});

test("storage rejects an upload whose size differs from the declaration", async () => {
  const create = await page.request.post("/api/admin/media/", { data: { filename: "lie.png", mime: "image/png", bytes: 5000, kind: "image" }, headers: { Origin: origin(page) } });
  const { upload } = await create.json();
  const status = await page.evaluate(async ({ url, headers }) => {
    const r = await fetch(url, { method: "PUT", headers, body: new Uint8Array(10) });
    return r.status;
  }, upload);
  expect(status).toBeGreaterThanOrEqual(400); // signed Content-Length mismatch is refused by storage itself
});
