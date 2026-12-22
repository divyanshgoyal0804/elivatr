# Elivatr

Next.js 15 site + private blog CMS.

## Local startup

```bash
npm install
cp .env.example .env.local   # then set BETTER_AUTH_SECRET, CONTACT_TO, CONTACT_FROM
docker compose up -d         # Postgres :5433, MinIO :9000/:9001, Mailpit :1025/:8025
npm run db:migrate
npm run dev                  # http://localhost:3000
```

## Scripts

`dev`, `build`, `start`, `lint`, `typecheck`, `test` (Vitest), `test:e2e` (Playwright),
`db:generate`, `db:migrate`, `db:studio`.

Full handover documentation is added in a later task.
