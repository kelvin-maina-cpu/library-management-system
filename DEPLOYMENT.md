# Deployment Preparation

The application is prepared for a Vercel frontend and a Render API. This
repository configuration does not deploy the application; complete the
provider setup and verify the resulting URLs before treating it as live.

## 1. Prepare PostgreSQL

Provision a PostgreSQL database with network access from Render. Configure the
pooled connection string as `DATABASE_URL` and the direct connection string as
`DATABASE_URL_UNPOOLED`. Prisma uses the pooled URL for application requests and
the direct URL for migrations. Use SSL-enabled connection strings where
required. Do not commit either string or put them in a frontend environment
variable.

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
   before starting, and checks `GET /health`.
3. Supply the prompted `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and
   `CORS_ORIGINS` values. If the Vercel origin is not known yet, use the local
   development origin temporarily and replace it with the exact production
   origin after the first Vercel deploy. Keep `JWT_SECRET` private; Render
   generates it from the Blueprint.
4. Confirm Render reports the service healthy. `GET /health` checks the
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

## 3. Deploy the frontend to Vercel

1. Import the repository in Vercel and set the project root directory to
   `client/`.
2. Use `npm run build` as the build command and `dist` as the output directory.
   The project uses Vite.
3. Set the Vercel production environment variable `VITE_API_URL` to the
   HTTPS base URL of the Render API, without a trailing slash.
4. Deploy and verify a direct visit or refresh on a nested route such as
   `/books/1`. `client/vercel.json` sends client-side routes back to the SPA.
5. Set Render's `CORS_ORIGINS` to the exact Vercel production origin (and any
   custom production domain), comma-separated, with no trailing slash. Redeploy
   the API after changing this value.

## 4. Environment variables

| Variable | Set in | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Render API | Pooled PostgreSQL connection string |
| `DATABASE_URL_UNPOOLED` | Render API | Direct PostgreSQL connection string for Prisma migrations |
| `JWT_SECRET` | Render API | Signing and verifying access tokens; keep private |
| `JWT_EXPIRES_IN` | Render API | JWT lifetime |
| `CORS_ORIGINS` | Render API | Exact comma-separated browser origins permitted to call the API |
| `FINE_RATE_PER_DAY` | Render API | Server-side overdue fine rate |
| `LOAN_PERIOD_DAYS` | Render API | Loan period set when a request is checked out |
| `MAX_ACTIVE_BORROWS` | Render API | Maximum active requests/loans per patron |
| `VITE_API_URL` | Vercel | Public HTTPS base URL for the Render API |
| `LIBRARIAN_EMAIL`, `LIBRARIAN_NAME`, `LIBRARIAN_PASSWORD` | Temporary seed environment | Initial librarian account |
| `PATRON_EMAIL`, `PATRON_NAME`, `PATRON_PASSWORD` | Temporary seed environment | Initial patron account |

Only variables prefixed with `VITE_` are intended for the browser build; never
put secrets there. Local development placeholders are documented in
`api/.env.example` and `client/.env.example`.

## 5. Production verification

After both providers finish deploying:

- Confirm the Render `/health` endpoint returns HTTP 200 and reports the
  database as connected.
- Confirm `GET /books` and `GET /genres` return API data.
- Confirm the Vercel site loads and direct navigation/refresh works on nested
  routes.
- Test registration, login, and an authenticated API action from the Vercel
  origin.
- Confirm requests from an unlisted browser origin are rejected by CORS.
- Review Render logs for migration or startup failures.

No hosted URLs or live deployment were available during preparation. Record
the actual frontend/API URLs and results here after deployment; do not treat a
successful build as proof of production operation.
