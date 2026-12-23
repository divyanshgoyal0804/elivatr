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
- **Variants and Range:** on upload the server creates WebP variants (480/960/1600/2400 px wide, only when narrower than the original; GIFs get none). `/media/:id/w960/` etc. serve a variant; an unknown width falls back to the original. Video playback relies on HTTP `Range`: `/media/:id/` answers 206/416 and `Accept-Ranges: bytes`; if you put a CDN or proxy in front, let `Range` and `If-None-Match` through and do not buffer large video responses. Public media are cached `public, max-age=60, stale-while-revalidate=300`; admin-only media `private, no-store`. Next.js omits `Content-Length` on these streamed responses (chunked); a proxy may add it.
- Uploads are verified server-side (magic bytes, size, ffprobe for video). Allowed: JPEG, PNG, WebP, AVIF, GIF, MP4, WebM, WebVTT captions; SVG is refused.
- `ffprobe` comes from the `@ffprobe-installer/ffprobe` optional dependency (installed for the host platform at `npm ci`). If you install on one OS and run on another, set `FFPROBE_PATH` or have `ffprobe` on `PATH`.
- Run `npm run media:cleanup` (dry run) periodically, `-- --apply` to delete failed/pending/unreferenced uploads. Permanently deleting a post does not delete its files; this does.
- **Local MinIO note:** the Docker Hub `minio/minio` image was not pullable when this was built, so `docker-compose.yml` uses `cgr.dev/chainguard/minio` and `cgr.dev/chainguard/minio-client`. The Chainguard free tier publishes only `latest`, so those two are pinned by digest (`latest@sha256:…`, taken from the images this stack was tested with); Mailpit is pinned to `axllent/mailpit:v1.35.1` (verified with `docker pull`; same digest as the tested image). To update a digest: `docker pull <image>:latest`, then `docker image inspect <image>:latest --format '{{index .RepoDigests 0}}'`. Postgres stays on the `postgres:16` major tag. Any S3-compatible store works in production: point the five `S3_*` variables at it.

## SMTP and form routing

- Two forms: `/contact/` and `/career/` (Server Actions, validated with zod). Mail is sent with nodemailer using `SMTP_*`; From = `CONTACT_FROM`.
- **The owner must set `CONTACT_TO`, `CAREER_TO` and `CONTACT_FROM`.** The live site shows four different emails (`hello@elivatr.com`, `work@elivatr.com`, `hr@elivatr.com` and the typo `hello@livatr.com`); none was guessed. Until set, the forms show an honest failure message and send nothing.
- Spam controls: hidden honeypot field, signed minimum-fill-time token (3 s – 2 h, single use, bound to the form), per-form rate limit (5 per 10 min per client), resume restricted to PDF/DOC/DOCX ≤ 5 MB with magic-byte check.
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

The form rate limiter, the single-use form-token (nonce) store and the in-memory caches live in each Node process. With more than one instance (or a restart) limits and replay protection are not shared. For a single small VM this is fine; for several replicas put rate limiting at the proxy/CDN, or move these stores to Redis (not implemented). Better Auth's sign-in limiter uses its own storage.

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
