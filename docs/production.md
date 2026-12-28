# Production guide

Deploying is out of scope of this repository's tests; this is what the app needs. Build once (`npm run build`) and serve with `npm start` (Node 24) behind a TLS-terminating reverse proxy. No database is needed at build time (`DATABASE_URL=… npm run build` succeeds with an unreachable database), but `SITE_URL` must be set when you run `npm run build`: the root layout uses it as `metadataBase` (absolute canonicals and `og:image`), validated by `getSiteUrl()` in `lib/env.ts`. The other runtime variables are read lazily.

## Environment variables

Copy `.env.example`; set these in the host's secret store, never in git. Validation lives in `lib/env.ts` (the app fails fast with a clear error on a bad value).

| Variable | Purpose | Required | Example shape |
| --- | --- | --- | --- |
| `DATABASE_URL` | Postgres connection string | **Yes** | `postgres://user:pass@host:5432/elivatr` (add `?sslmode=require` for managed DBs) |
| `BETTER_AUTH_SECRET` | Signs sessions/cookies; also the fallback key for form tokens. Min 32 chars | **Yes** | output of `openssl rand -base64 32`. Changing it signs everyone out |
| `BETTER_AUTH_URL` | Public origin of the site (used for auth callbacks and as an allowed origin for admin writes) | **Yes** | `https://elivatr.com` (no path) |
| `SITE_URL` | Public origin for sitemap, robots and canonical links; also an allowed admin origin | **Yes** | `https://elivatr.com` |
| `S3_ENDPOINT` | S3 API endpoint | **Yes** | `https://s3.eu-west-1.amazonaws.com`, `https://<acct>.r2.cloudflarestorage.com`, `http://minio:9000` |
| `S3_REGION` | Signing region | No (default `us-east-1`) | `eu-west-1`; `auto` for R2 |
| `S3_BUCKET` | Bucket name (must exist and be private) | **Yes** | `elivatr-media` |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | Credentials with read/write/delete + multipart on that bucket | **Yes** | provider keys. Never use the `minioadmin` defaults |
| `S3_FORCE_PATH_STYLE` | `true` = `endpoint/bucket/key` (MinIO, many self-hosted); `false` = virtual-hosted (AWS) | No (default `true`) | `false` for AWS S3 |
| `SMTP_HOST` | Mail server | **Yes** (validated even if forms are unused) | `smtp.provider.com` |
| `SMTP_PORT` | SMTP port | No (default 1025) | `587` |
| `SMTP_USER` / `SMTP_PASS` | SMTP auth | If your provider needs it | |
| `CONTACT_FROM` | From/envelope address for all form mail. Must be allowed by the SMTP provider | **Yes in practice**: unset → send fails | `website@elivatr.com` |
| `CONTACT_TO` | Recipient of the `/contact/` enquiry form. **Owner must choose; never guessed.** Unset → the form shows "This form is not available right now…" | **Owner decision** | one address |
| `CAREER_TO` | Recipient of `/career/` applications. **Owner must choose; no fallback to `CONTACT_TO`.** Unset → same honest failure state | **Owner decision** | one address |
| `FORM_SECRET` | HMAC key (≥16 chars) for the forms' signed min-time token. Falls back to `BETTER_AUTH_SECRET` | No | random string |
| `TRUST_PROXY` | See below | No | `1` |
| `UPLOAD_MAX_IMAGE_MB` | Image upload limit | No (default 20) | `20` |
| `UPLOAD_MAX_VIDEO_MB` | Video upload limit (videos > 100 MB use multipart) | No (default 500) | `500` |
| `ADMIN_EMAIL` / `ADMIN_NAME` / `ADMIN_PASSWORD` | Only read by `npm run admin:create` for non-interactive use | No | |
| `E2E_DATABASE_URL`, `NEXT_DIST_DIR`, `PORT`, `FORM_MIN_FILL_MS`, `E2E_DISABLE_AUTH_RATE_LIMIT` | Test-only. Do **not** set in production | No | |

Empty values are treated as unset.

## PostgreSQL

- Use Postgres 16+ (developed on 16). Create an empty database and a dedicated user.
- **Migrations on deploy:** run `npm run db:migrate` (SQL files in `drizzle/`, currently 0000–0003, idempotent) as a release step before starting the new version. It needs `DATABASE_URL`, the repo checkout and dev dependencies (`drizzle-kit`); do it from CI or a release container. Never edit applied migration files.
- **First content:** `npm run import:posts` (or `npm run db:seed:content`, which migrates first) loads the two real blog posts and their images. It is re-runnable and skips posts that were edited in the CMS unless `--force` is passed.
- **Backups:** the database holds all posts, drafts, revisions, users and media metadata. Take a daily `pg_dump -Fc` (or the provider's point-in-time recovery) and test a restore. Back up the S3 bucket too (enable versioning or replication): media files live only there, and a database backup alone cannot restore images and videos. Restore both together.
- Old autosave revisions are never pruned (at most one per 5 minutes while editing); expect slow growth.

## S3 bucket (media)

- Create the bucket **private**: no public ACL, no anonymous policy. The app serves every file itself through `/media/:id/…`, which decides per request whether it is public (it is used by a *published* post, or is a site asset), admin-only (drafts) or 404.
- The browser uploads **directly** to the bucket with presigned URLs (15 min validity), so the bucket needs a CORS rule allowing `PUT` from the site origin and exposing `ETag` (multipart uploads for files over 100 MB read each part's ETag; without it uploads of big videos fail with a clear error):

```json
[
  {
    "AllowedOrigins": ["https://elivatr.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

  AWS S3: Permissions → CORS. Cloudflare R2: bucket Settings → CORS policy. MinIO: set `MINIO_API_CORS_ALLOW_ORIGIN=https://elivatr.com`.
- The IAM user needs `s3:GetObject`, `PutObject`, `DeleteObject`, `ListBucket`, `AbortMultipartUpload`, `ListMultipartUploadParts` on the bucket. The app creates no lifecycle rules; consider a rule aborting incomplete multipart uploads after 7 days.
- **Variants and Range:** on upload the server creates WebP variants (480/960/1600/2400 px wide, only when narrower than the original; GIFs get none). `/media/:id/w960/` etc. serve a variant; an unknown width falls back to the original. Video playback relies on HTTP `Range`: `/media/:id/` answers 206/416 and `Accept-Ranges: bytes`; if you put a CDN or proxy in front, let `Range` and `If-None-Match` through and do not buffer large video responses. Public media are cached `public, max-age=60, stale-while-revalidate=300`; admin-only media `private, no-store`. Public non-video media also carry `CDN-Cache-Control` / `Vercel-CDN-Cache-Control` (see "Deploying on Vercel"). Next.js omits `Content-Length` on these streamed responses (chunked); a proxy may add it.
- Uploads are verified server-side (magic bytes, size, ffprobe for video). Allowed: JPEG, PNG, WebP, AVIF, GIF, MP4, WebM, WebVTT captions; SVG is refused.
- `ffprobe` comes from the `@ffprobe-installer/ffprobe` optional dependency (installed for the host platform at `npm ci`). If you install on one OS and run on another, set `FFPROBE_PATH` or have `ffprobe` on `PATH`.
- Run `npm run media:cleanup` (dry run) periodically, `-- --apply` to delete failed/pending/unreferenced uploads. Permanently deleting a post does not delete its files; this does.
- **Local MinIO note:** the Docker Hub `minio/minio` image was not pullable when this was built, so `docker-compose.yml` uses `cgr.dev/chainguard/minio` and `cgr.dev/chainguard/minio-client`. The Chainguard free tier publishes only `latest`, so those two are pinned by digest (`latest@sha256:…`, taken from the images this stack was tested with); Mailpit is pinned to `axllent/mailpit:v1.35.1` (verified with `docker pull`; same digest as the tested image). To update a digest: `docker pull <image>:latest`, then `docker image inspect <image>:latest --format '{{index .RepoDigests 0}}'`. Postgres stays on the `postgres:16` major tag. Any S3-compatible store works in production: point the five `S3_*` variables at it.

## SMTP and form routing

- Two forms: `/contact/` and `/career/` (Server Actions, validated with zod). Mail is sent with nodemailer using `SMTP_*`; From = `CONTACT_FROM`.
- **The owner must set `CONTACT_TO`, `CAREER_TO` and `CONTACT_FROM`.** The live site shows four different emails (`hello@elivatr.com`, `work@elivatr.com`, `hr@elivatr.com` and the typo `hello@livatr.com`); none was guessed. Until set, the forms show an honest failure message and send nothing.
- Spam controls: hidden honeypot field, signed minimum-fill-time token (3 s – 2 h, single use, bound to the form), per-form rate limit (5 per 10 min per client), resume restricted to PDF/DOC/DOCX ≤ 5 MB with magic-byte check. The CV is **not** posted through the form: the browser asks `/api/career/resume/` for a presigned PUT to a private `career/<token nonce>/<uuid>.<ext>` key in the S3 bucket (type, size and token checked; content-type and length are part of the signature), uploads it directly, and the form action receives only the key. The action re-checks size and magic bytes on the stored object, attaches it to the mail, then deletes it. Add a bucket lifecycle rule expiring `career/` after 1–7 days for abandoned uploads.
- Use a provider on port 587/465 with credentials; make sure SPF/DKIM exist for the sending domain so enquiries do not land in spam.

## TRUST_PROXY

Server Actions cannot read the client address reliably, so rate limiting uses `X-Forwarded-For` only if you say how many proxies are yours:

- unset or `0`: nothing client-supplied is trusted; each form uses **one shared bucket** (30 submissions / 10 min across all visitors). Safe, but one abuser can lock everyone out.
- `N` (e.g. `1` for one reverse proxy/CDN; `true` = 1): the client key is the **Nth entry from the right** of `X-Forwarded-For`, i.e. the hop your own proxy appended. `x-real-ip` is never trusted.
- If the chain has fewer than N entries the shared bucket is used. Set N to your real number of hops and make sure your proxy appends (not forwards blindly) the header.

## Auth secret, URL and the first admin

- `BETTER_AUTH_SECRET`: ≥ 32 random characters, unique per environment. `BETTER_AUTH_URL` must equal the public origin exactly (scheme + host): cookies are `Secure` over https, and admin writes (`POST/PUT/DELETE` on `/api/admin/*`) are accepted only from the origins configured in `BETTER_AUTH_URL` / `SITE_URL` and only as `application/json` (CSRF defence).
- Public sign-up is disabled. Create the first admin once, from a shell with the production env: `npm run admin:create` (interactive, hidden password ≥ 12 chars) or with `ADMIN_EMAIL`/`ADMIN_NAME`/`ADMIN_PASSWORD` set for that one command. Prefer interactive so the password never lands in shell history. It refuses if an admin already exists (`-- --force` for another). There is no default password anywhere.
- Sign-in is rate limited by Better Auth. No password-reset email flow is built; to reset, run `admin:create -- --force` with a new account or change the hash in the database.

## Publishing without a rebuild

Public blog pages read only the **published revision** of a post. Publish, Update, Unpublish, Trash and permanent delete each call `revalidateTag`/`revalidatePath` for the article, its old slug if renamed, `/blog/`, `/`, the sitemap and the category/tag/author archives (cache tags `posts`, `post:<slug>`, `sitemap`). Changes are live immediately, no redeploy.
The homepage `/` is rendered at request time (`force-dynamic`), so its "latest post" card always reflects the database; other post-dependent pages use tagged `unstable_cache` plus a 60-second fallback. If you change posts outside a request (for example `import:posts --force` against a running server), allow up to 60 s. A renamed published post leaves a one-hop 308 redirect from the old slug. Media become public when the post is published and 404 again when it is unpublished.

## Security headers, indexing

- `/admin/*` (pages and APIs) get `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`; the preview page also sets noindex. `robots.txt` disallows `/admin`, `/api` and `/preview` and lists `SITE_URL/sitemap.xml`. Drafts, previews and private media are never in the sitemap and return 401/404 to anonymous visitors.
- Media responses carry `X-Content-Type-Options: nosniff`, `Content-Disposition: inline` and `Content-Security-Policy: default-src 'none'; sandbox`.
- The app does **not** set site-wide HSTS, CSP or frame headers. Add them at your proxy/CDN (at least `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`/`frame-ancestors`). The contact page embeds a Google Maps iframe and the editor preview embeds the site itself in an iframe; account for both when writing a CSP.

## Things that are per instance

**Unpublish timing:** public media responses are cacheable for 60 s plus 300 s stale-while-revalidate (`Cache-Control: public, max-age=60, stale-while-revalidate=300`), so a file or image of an unpublished article can still be served by a CDN or browser for up to about 6 minutes. Revalidation after publish/unpublish clears the cache of the instance that handled the request only; with several Node instances the others catch up within the 60 s fallback.

The form rate limiter, the single-use form-token (nonce) store and the in-memory caches live in each Node process. With more than one instance (or a restart) limits and replay protection are not shared. For a single small VM this is fine; for several replicas put rate limiting at the proxy/CDN, or switch them to the shared stores: `RATE_LIMIT_STORE=postgres` (table `form_rate_limits` / `form_nonces`, no new service) or Upstash Redis (`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`). Better Auth's sign-in limiter then uses its `rate_limit` table in the same database. The default stays in-memory (local dev, tests); on Vercel it defaults to Postgres.

## Deployment checklist

1. Postgres created; backups scheduled; restore tested.
2. Private S3 bucket created; CORS rule (PUT from site origin, expose ETag) applied; keys scoped to the bucket; bucket versioning/backup on.
3. All required env vars set (table above); `BETTER_AUTH_SECRET` freshly generated; `BETTER_AUTH_URL` = `SITE_URL` = final https origin.
4. SMTP credentials set; **owner supplied `CONTACT_TO`, `CAREER_TO`, `CONTACT_FROM`**; send a test enquiry and a test application.
5. `TRUST_PROXY` set to the real number of proxies.
6. `npm ci && npm run build`; `npm run db:migrate`; `npm run db:seed:content` the first time; `npm start` behind TLS.
7. `npm run admin:create` run once; sign in at `/admin/login/`; create, preview and publish a throwaway post, check it appears on `/blog/` and `/`, unpublish it and check it is gone; upload an image and a video (tests CORS and Range).
8. `robots.txt`, `sitemap.xml` correct for the production origin; `/admin/` returns `X-Robots-Tag: noindex`.
9. Proxy security headers added; Range and `If-None-Match` pass through for `/media/`.
10. Owner decisions in [handover.md](handover.md) reviewed (contact email typo, Google Maps consent, privacy policy text, orphan pages).
11. 301/308 redirects from the old WordPress URLs checked (`/2026/12/…` → `/blog/`, `/portfolio-item/project1/`).


## Deploying on Vercel

Nothing here has been deployed or exercised on Vercel: the code changes are covered by unit and e2e tests on `next start`, and "What is not verified" lists the rest. Do these in order.

### 1. Plan
Use **Pro** (or above). Hobby is for non-commercial use only, and its function limits (60 s) are below what the upload-verification route needs (`maxDuration = 120` in `app/api/admin/media/[id]/complete/route.ts`; Pro allows up to 300 s).

### 2. Services (all external, none provided by Vercel)
- **Postgres**: Neon or Supabase. Use the *pooled* connection string as `DATABASE_URL` at runtime and the *direct* one for migrations if you can (set `DATABASE_URL` to the direct URL only in the Build environment, see step 4). Each warm function instance holds its own pool: it defaults to 3 connections on Vercel (`DB_POOL_MAX` overrides). Behind a pooler without prepared-statement support (Supabase transaction pooler, port 6543) set `DB_PREPARE=false`. Add `?sslmode=require`.
- **Object storage**: S3 or Cloudflare R2 (private bucket). Set the five `S3_*` variables (R2: `S3_ENDPOINT=https://<acct>.r2.cloudflarestorage.com`, `S3_REGION=auto`; AWS: `S3_FORCE_PATH_STYLE=false`). **CORS must allow `PUT` (and `GET`/`HEAD`) from the production origin, with `ETag` exposed and `Content-Type` allowed**: both the admin media uploads and the career CV upload are presigned browser PUTs. Add a lifecycle rule that aborts incomplete multipart uploads after 7 days and one that expires the `career/` prefix after 1–7 days.
- **SMTP**: any provider on port 587/465 with credentials (outbound SMTP is allowed from Vercel functions). SPF/DKIM on the sending domain.
- Optional **Upstash Redis** for the form limiters; not needed, Postgres is the default on Vercel.

### 3. Environment variables (Project → Settings → Environment Variables)
Set every variable in the table at the top of this guide for **Production**. In addition on Vercel:

| Variable | Value |
| --- | --- |
| `BETTER_AUTH_URL`, `SITE_URL` | the final `https://` origin (at **build** time too: `SITE_URL` feeds `metadataBase`). If unset they fall back to Vercel's own domain variables (`VERCEL_PROJECT_PRODUCTION_URL` in production, the branch URL in previews); set them explicitly once the custom domain is attached |
| `TRUST_PROXY` | `1`. Vercel overwrites `X-Forwarded-For` with the real client address, so one hop is the client. Without it every visitor shares one rate-limit bucket |
| `RATE_LIMIT_STORE` | leave unset (defaults to `postgres` when `VERCEL=1`); `memory` would be per cold instance and effectively no limit |
| `DB_POOL_MAX`, `DB_PREPARE` | only if your pooler needs them (above) |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | optional, switch the form limits to Redis |
| `FFPROBE_PATH` | not needed: the linux-x64 binary is bundled (see 5) |
| `CONTACT_TO`, `CAREER_TO`, `CONTACT_FROM` | owner decisions, as above |

Preview deployments must **not** point at production data: give the *Preview* environment its own database (a Neon branch) and bucket/prefix, or leave the secrets unset there so the app fails closed.

### 4. Migrations as a deploy step
`package.json` has a `vercel-build` script, which Vercel runs instead of `npm run build`: **only when `VERCEL_ENV=production`** it runs `scripts/vercel-preflight.mjs` (names any variable that is missing, points at localhost, or a database that cannot be reached) and `npm run db:migrate`, then `next build`. A failed migration fails the build and nothing is promoted. Preview builds never touch a database. Notes:
- Migrations in this repo are additive; keep them so, because the previous deployment keeps serving while the new one builds and the migration runs ahead of it.
- `drizzle-kit` reads `DATABASE_URL` from the Build environment; use the direct (non-pooled) URL there if your provider's pooler blocks DDL.
- `db:seed:content` (import of the existing posts) is a one-time manual step: `DATABASE_URL=<prod direct URL> npm run db:seed:content` from a trusted machine.

### 5. Functions: size, memory, duration
- `next.config.ts` sets `outputFileTracingIncludes` for `/api/admin/media/[id]/complete` only: `@ffprobe-installer/*` (the binary is found with a computed `require.resolve`, which the tracer cannot follow), `@img/*` and `sharp`. `serverExternalPackages` already keeps both out of the bundle.
- Expected added size for that one function: ffprobe linux-x64 roughly 20–30 MB (the darwin-arm64 binary here is 17 MB) plus sharp/libvips linux-x64 roughly 20 MB, on top of the Next server bundle; well under Vercel's 250 MB unzipped limit. Other routes do not carry them.
- Set Function Memory to at least **2 GB** (Project → Settings → Functions): sharp decodes up to 100 megapixels (a `MAX_INPUT_PIXELS` guard) which needs several hundred MB, and ffprobe runs alongside. `maxDuration` is 120 s on the upload-complete route; the default for other routes is fine.
- Request bodies are capped at **4.5 MB** on Vercel. Draft saves, form actions and presign calls are tiny; media and CVs go directly to the bucket (that is why the career CV no longer goes through a server action, and why `serverActions.bodySizeLimit` was removed).

### 6. First admin
`admin:create` is not run by the build. Once, from your machine: `DATABASE_URL=<prod direct URL> BETTER_AUTH_SECRET=… BETTER_AUTH_URL=https://… S3_*… SMTP_HOST=… SITE_URL=… npm run admin:create` (interactive prompt for the password, or `ADMIN_EMAIL`/`ADMIN_NAME`/`ADMIN_PASSWORD`). It only needs the database, but the shared env validation wants the other variables to be present.

### 7. Media delivery and the unpublish window
`/media/:id/…` still streams from the bucket through a function (access is checked against the database on every uncached request). To avoid paying for that on every view:
- **Public non-video media** get `CDN-Cache-Control` and `Vercel-CDN-Cache-Control`, so Vercel's edge stores the bytes and the function runs only on a miss:
  - site assets (the imported marketing images, `source_ref` `site:…`, which are never unpublished): `s-maxage=31536000, stale-while-revalidate=86400`;
  - media of blog posts (public only while a published revision references it): `s-maxage=240, stale-while-revalidate=60`.
- **Unpublish trade-off.** The app has no purge call for the edge cache, so an image of an article you just unpublished can still be served from Vercel's edge for at most **5 minutes** (240 s + 60 s). That is why post media is not given a long window; the bytes were public until that moment, the id is an unguessable UUID, and nothing private is ever stored at the edge. Drafts, unpublished media, trashed posts and admin previews are **never** edge-cached: those responses carry `private, no-store` and `CDN-Cache-Control: no-store`, and 404s are `no-store`. (If you need an instant takedown, delete the media row or change the file: a new id is a new cache key.) Page HTML is unaffected: publish/unpublish call `revalidateTag`/`revalidatePath`, and on Vercel the Next data cache is shared across instances, so that propagates (the single-instance limitation noted above does not apply).
- **Video** (and anything requested with a `Range` header) is *not* edge-cached: partial-content responses must not be stored under a URL-only key. Video keeps streaming through the function, so long videos cost function time and bandwidth. If video volume grows, serve the bucket through a public CDN domain for site videos (R2 custom domain) instead.
- Why not a redirect to a signed S3 URL: each view would produce a unique URL (uncacheable at the edge and in browsers), the redirect still runs a function, and the access check would stay per request; the CDN header approach is simpler and keeps the bucket private.

### 8. After the first deploy
Checklist items 6–11 above still apply. In addition: upload an image and a video in the editor (CORS + ffprobe on Vercel), submit a test application with a CV (CORS + `career/` prefix), hit the contact form six times (shared limiter), and look at the `Vercel-Cache` response header on a public `/media/…/` image (`MISS` then `HIT`).

### What is not verified
Not deployed and no Vercel account touched. Unverified: that ffprobe's executable bit and sharp's native addon survive the Vercel bundle and run (the include globs follow Vercel's documented pattern for such binaries); the real function size; that Vercel's CDN honours `Vercel-CDN-Cache-Control` for these responses and `Vary: Range` as intended; function memory/duration under a 100 MP image or a 500 MB video probe; behaviour behind Neon/Supabase poolers (`DB_PREPARE`); that the Postgres limiter's latency per form submission (one upsert) is acceptable; and that `vercel-build` migrations work with your provider's direct connection URL.
