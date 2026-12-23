# Elivatr

Rebuild of the Elivatr agency website (elivatr.com) plus a private blog editor.

- **Public site**: Next.js 15 (App Router, TypeScript), GSAP motion, all copy and media traced to a snapshot of the live site.
- **Blog CMS** at `/admin`: Tiptap rich-text editor, autosave, revisions, image/video uploads, preview, publish/unpublish. Single-admin, sign-in only (no public sign-up).
- **Stack**: PostgreSQL + Drizzle migrations, Better Auth, S3-compatible storage (MinIO locally), SMTP for the contact/career forms (Mailpit locally).

Hosting on Vercel: see [Deploying on Vercel](docs/production.md#deploying-on-vercel).

Other docs: [production guide](docs/production.md) · [writing guide for the author](docs/writing-guide.md) · [handover: routes, coverage, open decisions, tests](docs/handover.md) · [build plan](docs/plan.md).

## Prerequisites

- Node.js 24 (developed on 24.3) and npm
- Docker with Compose (Postgres, MinIO, Mailpit run as containers)
- `openssl` (to generate the auth secret)

## Local startup

```bash
git clone <repo-url> elivatr && cd elivatr

cp .env.example .env.local
# edit .env.local and set BETTER_AUTH_SECRET to the output of:
openssl rand -base64 32

npm ci
npm run services:up         # Postgres :5433, MinIO :9000 (console :9001), Mailpit SMTP :1025 / UI :8025
npm run db:seed:content     # = db:migrate + import the real blog posts (and their media) into Postgres/MinIO
npm run admin:create        # prompts for email, name and a password of 12+ characters (hidden input)
npm run dev                 # website + blog CMS (/admin) together, on one port
```

After the first setup, `npm run dev` on its own is the whole stack: it starts the Docker services (Postgres, MinIO, Mailpit), applies pending migrations, then starts the site and the CMS as one Next.js app. Docker Desktop must be running. `npm run services:down` stops the containers (data is kept).

Then open <http://localhost:3000> (site) and <http://localhost:3000/admin/login> (sign in with the admin you just created).
Mailpit (<http://localhost:8025>) shows mail sent by the forms; the MinIO console is <http://localhost:9001> (`minioadmin` / `minioadmin`, local only).

Notes
- The defaults in `.env.example` already match `docker-compose.yml`. Only `BETTER_AUTH_SECRET` must be filled in.
- To make the contact form deliver locally, also set `CONTACT_TO` and `CONTACT_FROM` (any addresses; Mailpit catches them). Left unset, the form shows an honest "not available" message. The career form needs `CAREER_TO`.
- `admin:create` refuses to run if an admin exists (add `-- --force` for another). Non-interactive: `ADMIN_EMAIL=… ADMIN_NAME=… ADMIN_PASSWORD=… npm run admin:create`. There is no default password.
- Data persists in Docker volumes `pgdata` and `miniodata`. `docker compose down -v` deletes them.
- `docker compose ps` should show postgres and minio `healthy`; the one-shot `minio-init` creates the private bucket `elivatr-media`.

## After pulling

Run `npm ci && npm run db:migrate` whenever `package-lock.json` or `drizzle/` changed. A database that is behind the code does not fail loudly: for example, a dev database left at an old migration made every `/media/` request return 500.

`npm run dev` has a `predev` hook that starts the Docker services and runs `drizzle-kit migrate` first, so a normal dev start applies pending migrations for you. It uses the `DATABASE_URL` from `.env.local` / `.env` (or your shell), the same database `next dev` will use, and nothing else. `build`, `start` and the e2e suite do not run it; the e2e suite migrates only its own `elivatr_test` database (`tests/e2e/global-setup.ts`). In production, run `npm run db:migrate` as a deploy step (see `docs/production.md`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Next.js dev server / production build / serve the build |
| `npm run db:migrate` | Apply SQL migrations in `drizzle/` to `DATABASE_URL` |
| `npm run db:generate` | Generate a new migration after editing `lib/db/schema.ts` |
| `npm run db:studio` | Drizzle Studio |
| `npm run db:seed:content` | `db:migrate` + `import:posts` |
| `npm run import:posts` | Idempotent import of `content/import/posts.json` into the CMS (skips posts edited in the CMS unless `-- --force`) |
| `npm run admin:create` | One-time admin creation |
| `npm run media:cleanup` | Dry run: lists orphaned/failed/stale uploads. Add `-- --apply` to delete them. Site assets and imported media are never touched |
| `npm run import:source` | Re-crawl elivatr.com and rebuild `content/` (see below) |
| `npm run verify:content` | Compare the rendered site against the source manifest |
| `npm run lint` / `typecheck` / `format` | ESLint / `tsc --noEmit` / Prettier |
| `npm test` | Vitest unit tests |
| `npm run test:e2e` | Playwright end-to-end tests |

## Tests

```bash
npm run lint
npm run typecheck
npm test                      # unit tests (some use the test database)
npm run test:e2e              # builds, starts the app on PORT (default 3100) and runs Playwright
npm run verify:content -- --base http://localhost:3100
```

- **e2e never touches your dev data.** It uses the database `elivatr_test` on the same Postgres, created/migrated/seeded by `tests/e2e/global-setup.ts`. Create it once if it does not exist: `docker compose exec postgres createdb -U elivatr elivatr_test`. To use another database (for example when two checkouts run tests at once) set `E2E_DATABASE_URL=postgres://elivatr:elivatr@localhost:5433/elivatr_test_<suffix>` (keep the `elivatr_test` prefix; the `_<suffix>` is letters/digits). Global setup migrates, seeds and creates the e2e admin, but does not create the database itself. Use another port with `PORT=3200`.
- The e2e server sends form mail to `test-sink@example.test` (visible in Mailpit), leaves `CAREER_TO` unset on purpose to test the failure state, and turns off the sign-in rate limiter only when the database is named `elivatr_test` or `elivatr_test_<suffix>`.
- **A running `next dev` rewrites `.next/`.** If you serve or build production output while `next dev` runs in the same folder, set `NEXT_DIST_DIR=.next-verify` for the build and start commands (`NEXT_DIST_DIR=.next-verify npm run build`, then `scripts/serve-test.sh 3100`). Playwright itself builds into `.next`, so stop `next dev` first.
- Long unattended runs on a laptop: keep the machine awake (`caffeinate -i npm run test:e2e`). A sleeping Mac makes unrelated tests fail with ~15-minute durations.
- `npm run verify:content` needs a built and running site; `scripts/serve-test.sh` starts one against an isolated database (`elivatr_test_int` by default, create it first).

## Re-running the source import

`content/` is generated from a read-only crawl of the live site (Playwright, one request per second, no forms are submitted).

```bash
npm run import:source          # full: crawl -> manifest -> content/site/*.json
npm run import:source:reuse    # rebuild from the frozen snapshot, no network
npm run import:site            # only the final stage that writes content/site
```

The frozen baseline lives in `content/source/snapshot-<date>/`. **Overwrite guard:** the importer refuses to crawl into an existing snapshot and exits with a message; use `--reuse` to rebuild from it, change `SNAPSHOT_DATE` to take a new dated snapshot, or pass `--force` to deliberately re-crawl into the existing one. `content/source/REPORT.md` is the generated import report (URLs covered, contacts, gaps, items needing an owner decision).

## Project structure

```
app/(site)/        public pages (home, work, services, about, blog, archives, contact, career, legal)
app/admin/         login, post list, editor, preview (all behind requireAdmin)
app/api/           admin APIs (posts, media, taxonomy) and Better Auth; all return 401 JSON when anonymous
app/media/         /media/:id/[variant]/ streaming route (Range, ETag, access rules)
components/        site components; components/admin/ = editor (loaded only on /admin routes)
lib/               env, db (Drizzle schema), auth, editor (doc schema, renderer, extensions), posts, storage, forms, security
content/site/      typed JSON the public pages render (every string traced to the source manifest)
content/source/    frozen snapshot, manifest, REPORT.md; content/import/ = imported blog posts
drizzle/           SQL migrations
scripts/           importer, import-posts, setup-admin, media-cleanup, verify-content, evidence capture
tests/             unit (Vitest) and e2e (Playwright)
docs/              plan, production guide, writing guide, handover, evidence (screenshots/video), reference (live-site study)
```
