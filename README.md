# SEC EDGAR RAG App (Next.js + Prisma + Vercel-ready)

Production-oriented web app for natural-language search and Q&A over SEC EDGAR filings with verifiable citations.

## Features

- Next.js App Router + TypeScript + Tailwind UI
- Deterministic query planner (rules/regex) with optional LLM planner enhancement (`USE_LLM_PLANNER=true`)
- SEC EDGAR client with:
  - ticker -> CIK resolution
  - filing listing by form/date
  - primary document fetching
  - SEC-compliant rate limiting + exponential backoff
- Caching in DB:
  - filing metadata
  - raw docs + extracted text
  - chunks + embeddings
- On-demand ingestion during `/api/ask`
- Manual ingestion endpoint `/api/ingest`
- Retrieval stack:
  - embedding similarity (default)
  - heuristic reranking (keyword overlap + recency + form preference)
  - fallback behavior when embeddings are unavailable
- RAG answering with strict JSON output and citations
- Conversation history persisted in DB
- Minimal unit test suite (planner, EDGAR helper logic, chunker)

## Stack

- Next.js 14 App Router
- Prisma ORM
- SQLite (local dev) or Vercel Postgres (deploy)
- OpenAI API for embeddings + answer generation

## Data model

Prisma models implemented:

- `Company`
- `Filing`
- `FilingDocument`
- `Chunk`
- `Conversation`
- `Message`

See: `prisma/schema.prisma`.

## Local setup

1. Install Node.js 20+
2. Install dependencies:

```bash
npm install
```

3. Create env file:

```bash
cp .env.example .env
```

4. Update required env vars in `.env`:

- `SEC_USER_AGENT` (required by SEC; must include contact info)
- `OPENAI_API_KEY` (required for Q&A and embeddings)
- `DATABASE_PROVIDER=sqlite`
- `DATABASE_URL=file:./dev.db`

5. Generate Prisma client + push schema:

```bash
npm run prisma:generate
npm run prisma:push
```

6. Start dev server:

```bash
npm run dev
```

7. Run tests:

```bash
npm test
```

## Vercel deployment

1. Push repo to GitHub.
2. Create a Vercel project from the repo.
3. Add Vercel Postgres and copy `DATABASE_URL`.
4. Set env vars in Vercel:

- `DATABASE_PROVIDER=postgresql`
- `DATABASE_URL=<vercel-postgres-url>`
- `SEC_USER_AGENT=<Your Name your.email@domain.com>`
- `OPENAI_API_KEY=<your key>`
- `USE_LLM_PLANNER=false` (or true)
- `EMBEDDING_MODEL=text-embedding-3-small`
- `CHAT_MODEL=gpt-4.1-mini`

5. Run Prisma deploy migration in build/CI step (recommended):

```bash
npx prisma migrate deploy
npx prisma generate
```

6. Deploy.

## API endpoints

- `POST /api/ask`
  - input: `{ question, conversationId?, filters? }`
  - flow: plan -> ingest/cache -> retrieve -> answer with citations
- `POST /api/ingest`
  - input: `{ question? | plan?, filters? }`
  - manual ingestion/cache warmup
- `POST /api/conversation`
  - create conversation id
- `GET /api/conversation/:id`
  - fetch stored message history

## SEC usage notes

- SEC requires a descriptive `User-Agent` with contact info.
- The app rate-limits SEC calls (~5 requests/sec max) and applies exponential backoff.
- Repeated questions are faster because filings/docs/chunks/embeddings are cached in DB.

## Retrieval defaults (MVP)

- Retrieve up to 40 chunks
- Rerank by semantic + keyword + recency + form bias
- Use top 8-12 chunks for final answer context

## Seeded demo queries

UI includes quick buttons for:

- What risks does Apple cite related to China supply chain disruption in the last 2 years?
- Did Tesla change guidance in its most recent 8-K?
- Summarize material weaknesses disclosed by regional banks since 2020.

## Testing coverage

- Planner: forms/dates/tickers inference
- EDGAR helper logic: filing filter + URL construction
- Chunker: heading split + bounded chunking

## Notes

- If `OPENAI_API_KEY` is missing, the app returns a supported "insufficient evidence" answer path.
- Deep-link anchors into SEC filing sections are not guaranteed; citations include heading path + excerpt + filing URL.
