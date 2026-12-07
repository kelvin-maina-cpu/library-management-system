# Deployment Preparation

The primary Vercel setup is one project with a public Vite client at `/` and a
public NestJS API under `/api/`. A separate Render API remains supported as an
alternative. This repository configuration does not deploy the application;
complete provider setup and verify the resulting URLs before treating it as
live.

## 1. Prepare PostgreSQL

Provision a PostgreSQL database with network access from Vercel and/or Render.
Configure the pooled connection string as `DATABASE_URL` and the direct
connection string as `DATABASE_URL_UNPOOLED`. Prisma uses the pooled URL for
application requests and the direct URL for migrations. Use SSL-enabled
connection strings where required. Do not commit either string or expose them
through a frontend variable.

### Rehearse migrations on a Neon development branch

Do not test this migration against the production branch. Create a temporary
child branch from `production` in the Neon Console (or with the Neon CLI), with
an expiry date. A normal branch includes production-like data; use an
anonymized or schema-only branch if copying that data is not appropriate.

Keep the existing `.neon` project link and `.env.local` untouched. Create
`api/.env.migration.local` (ignored by Git) and put only the development
branch's URLs in it:

- `DATABASE_URL`: pooled URL for that development branch.
- `DATABASE_URL_UNPOOLED`: direct, non-pooled URL for that same branch.

Before running a command, confirm both URLs belong to the development branch;
the direct hostname must not contain `-pooler`. From `api/`, inspect and apply
only the checked-in migrations:

```powershell
npx dotenv -e .env.migration.local -- prisma migrate status
npx dotenv -e .env.migration.local -- prisma migrate deploy
```

Then verify the migration status again and exercise the API against the
development branch. Do not run `prisma db push` or `prisma migrate reset`, and
do not seed a branch cloned from production unless the seed's account updates
are intended. Remove the temporary env file and branch when validation is
complete.

The current Render `startCommand` runs `prisma migrate deploy` before every
start. That command can apply pending migrations to whichever database Render
is configured to use; do not deploy this Blueprint until the development
branch rehearsal is successful and production migration has been explicitly
approved. Review the data-changing ISBN update in the migration for conflicts
with existing catalog data before any production run.

## 2. Deploy the API to Render

1. Connect the GitHub repository to Render and create a Blueprint from the
   repository's root `render.yaml`.
2. The Blueprint configures `api/` as the service root, builds with
   `npm ci --include=dev && npm run build`, runs `npx prisma migrate deploy`
   before starting, and checks `GET /api/health`.
3. Supply the prompted `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and
   `CORS_ORIGINS` values. If the Vercel origin is not known yet, use the local
   development origin temporarily and replace it with the exact production
   origin after the first Vercel deploy. Keep `JWT_SECRET` private; Render
   generates it from the Blueprint.
4. Confirm Render reports the service healthy. `GET /api/health` checks the
   database as well as the API process.

The Blueprint also sets `JWT_EXPIRES_IN`, `FINE_RATE_PER_DAY`,
`LOAN_PERIOD_DAYS`, and `MAX_ACTIVE_BORROWS`. Update these in Render if the
application policy changes.

### Initial seed

Seeding is not part of the production start command. After the first successful
migration, run `npm run prisma:seed` from the API service shell. Provide
`LIBRARIAN_EMAIL`, `LIBRARIAN_NAME`, `LIBRARIAN_PASSWORD`, `PATRON_EMAIL`,
`PATRON_NAME`, and `PATRON_PASSWORD` as private environment values first.
Use unique strong passwords and remove the password environment variables after
seeding. The seed script hashes passwords before storing them.

## 3. Deploy the Vercel multi-service project

1. Import the repository root in Vercel. The root `vercel.json` defines the
   `library-management-api` NestJS service from `api/` and the `client` Vite
   service from `client/`.
2. The `/api/(.*)` rewrite routes requests to the API service; the catch-all
   routes other public paths to the client. API controllers are mounted under
   `/api`, and the client falls back to `index.html` for SPA routes.
3. Configure the Vercel project environment with the API variables in section
   4, including both database URLs and `JWT_SECRET`. Only the API reads those
   values; do not expose them through `VITE_` variables. Do not define a
   binding variable yourself. `VITE_API_URL` can be omitted when the API and
   client use the same Vercel domain.
4. For a separate Render API, set `VITE_API_URL` to its HTTPS origin without a
   trailing slash; the client adds `/api`. Set Render's `CORS_ORIGINS` to the
   exact client origin if using cross-origin requests.
5. Before enabling production traffic, verify `/api/health`, `/api/books`, and
   `/api/genres`, then directly visit and refresh a client route such as
   `/books/1`. Do not run production migrations or seed production without
   separate approval.

The client makes browser requests through the public `/api/` rewrite. No
service binding is configured: the static client cannot read runtime-only
bindings, and the API has no server-side calls to another Vercel service.

## 4. Environment variables

| Variable | Set in | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Vercel API / Render API | Pooled PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | Vercel API / Render API | Direct PostgreSQL connection string for Prisma migrations |
| `JWT_SECRET` | Vercel API / Render API | Signing and verifying access tokens; keep private |
| `JWT_EXPIRES_IN` | Vercel API / Render API | JWT lifetime |
| `CORS_ORIGINS` | Render API, if used cross-origin | Exact comma-separated browser origins permitted to call the API |
| `FINE_RATE_PER_DAY` | Vercel API / Render API | Server-side overdue fine rate |
| `LOAN_PERIOD_DAYS` | Vercel API / Render API | Loan period set when a request is checked out |
| `MAX_ACTIVE_BORROWS` | Vercel API / Render API | Maximum active requests/loans per patron |
| `VITE_API_URL` | Vercel client build | Optional API origin for a separate Render API; omit for same-origin Vercel services |
| `LIBRARIAN_EMAIL`, `LIBRARIAN_NAME`, `LIBRARIAN_PASSWORD` | Temporary seed environment | Initial librarian account |
| `PATRON_EMAIL`, `PATRON_NAME`, `PATRON_PASSWORD` | Temporary seed environment | Initial patron account |

Only variables prefixed with `VITE_` are intended for the browser build; never
put secrets there. Local development placeholders are documented in
`api/.env.example` and `client/.env.example`.

## 5. Production verification

After the selected provider setup finishes deploying:

- Confirm the API `/api/health` endpoint returns HTTP 200 and reports the
  database as connected.
- Confirm `GET /api/books` and `GET /api/genres` return API data.
- Confirm the Vercel site loads and direct navigation/refresh works on nested
  routes.
- Test registration, login, and an authenticated API action from the Vercel
  origin.
- Confirm requests from an unlisted browser origin are rejected by CORS.
- If using Render, review its logs for migration or startup failures.

No hosted URLs or live deployment were available during preparation. Record
the actual frontend/API URLs and results here after deployment; do not treat a
successful build as proof of production operation.
