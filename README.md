## Setup

Run the Neon CLI setup from `api/` so it writes `.env.local` beside the Prisma
schema. The API loads that file locally, and `.gitignore` keeps it out of Git.
Then run:

```powershell
cd api
npm install
npm run prisma:local -- migrate deploy
# Add private librarian and patron seed credentials to .env.local before seeding.
npm run prisma:seed:local
npm run start:dev
```

## Schema Decisions

**Why Book references Genre instead of embedding it.**
Each Book stores a `genreId` foreign key pointing at a row in the `Genre` table
(via `@relation`), rather than copying the genre's name/details into the book.

- **Single source of truth:** A genre like "Science Fiction" exists once. Renaming
  it or editing its description is one update, not a change across hundreds of books.
- **Data integrity:** The foreign key guarantees every book belongs to a real genre.
  This prevents typos and inconsistent variants ("Sci-Fi", "SciFi", "Science fiction").
- **Efficient queries:** Fetching all books in a genre, or counting books per genre,
  is an indexed join on `genreId` instead of a scan over duplicated strings.
- **Many books per genre:** Genre-to-Book is one-to-many. Embedding would duplicate
  genre data on every book, and a genre's book list would grow without bound.
- **Extensibility:** Genre can later gain fields (description, shelf location)
  without touching the Book table.

**Other decisions**

- `Role` is a Prisma enum (`PATRON`, `LIBRARIAN`), so invalid roles are rejected by the database.
- `isbn` and `email` are `@unique`, which also makes the seed script safely re-runnable via `upsert`.
- `Review` (stretch) links Book and User, with `@@unique([bookId, userId])` so each user reviews a book once.

## Modeling in Prisma vs. a document database (stretch note)

In a document database like MongoDB, my first instinct would be to embed the genre
(and even reviews) inside each book document for fast single-read access. In Prisma
with PostgreSQL, I had to think in relations first: define the foreign key, then
query related data explicitly with `include`. It felt more rigid up front, but the
schema enforces consistency and the generated types catch mistakes at compile time.

## Commands to run

```bash
npm run prisma:local -- migrate deploy   # apply committed migrations
npm run prisma:seed:local                # insert genres, books, spaces, and accounts
npm run prisma:local -- studio            # optional: inspect the data
```

Make sure `.env` is in `.gitignore` so only `.env.example` is committed. Also, if your PrismaService needs to be injectable elsewhere, create a PrismaModule that provides and exports it.

## Deployment

Deployment configuration and provider-specific setup are documented in
[DEPLOYMENT.md](./DEPLOYMENT.md). The root `vercel.json` configures a Vercel
multi-service deployment for the NestJS API and Vite client; `render.yaml`
remains an alternative API deployment. These files do not deploy the
application or verify production connectivity.
