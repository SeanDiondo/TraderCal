# TraderCal

See the [Cryogenesis integration guide](CRYOGENESIS.md) for migration 0004, private access, Python signal delivery, notifications and research exports.

TraderCal is a React and TypeScript trading toolkit with forex and leverage calculators, an economic calendar, and a sign-in protected trade journal.

## Requirements

- Node.js 20.19 or newer, or 22.12 or newer
- PostgreSQL database

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, a cryptographically random `JWT_SECRET`, and a separate random `CRON_SECRET`. Leave neither secret blank or use a sample value in production.
3. Set `CORS_ORIGINS` to a comma-separated list of trusted frontend origins if the API is hosted separately; local development defaults to `http://localhost:5173`. XOOMAR currently requires no API key for this personal-use integration. Optional `CALENDAR_WARNING_BEFORE_MINUTES` and `CALENDAR_WARNING_AFTER_MINUTES` values default to `30`.
4. Apply database migrations with `npm run db:migrate` after checking that the migration is appropriate for the target database.
5. Run the API with `npm run server` and the frontend with `npm run dev` in separate terminals.

The Vite development server forwards `/api` requests to the Express server on port 5000. Set `PORT` if the API should listen on another port and update `vite.config.ts` to match.

## Production

The project includes Vercel API handlers under `api/` and a Vite static build. Configure `DATABASE_URL`, `JWT_SECRET`, and `CRON_SECRET` in the deployment environment. Do not use `VITE_` prefixes for server credentials; Vite exposes those values to browser code.

The calendar refreshes daily at 07:00 Asia/Manila (23:00 UTC). Vercel Cron reads `/api/news`, which also checks for missed updates when the page opens. The Express timer and the separate authenticated `/api/cron/calendar` endpoint use the same database claim. A successful check covers the period until the next 07:00. Refreshing the page cannot force an additional provider call during that period.

A five-minute database lease prevents concurrent fetches. After a failed fetch, the next request can retry after 30 minutes. Open, visible tabs check every 15 minutes. An HTTP 304 confirms the saved data. A new nonempty snapshot replaces the previous one in a single Neon transaction. Empty or invalid snapshots leave the previous events available.

### Provider and licensing

The current server-side adapter is XOOMAR (`https://xoomar.com/api/markets/calendar?importance=high`). It maps provider records into an internal event model, so a future provider can be implemented behind `src/server/economicCalendar/provider.ts` without changing the frontend contract. XOOMAR currently supplies no consensus forecast; this appears as unavailable rather than an invented value. Scheduled times are UTC and are displayed in Philippine Time.

XOOMAR's free terms permit personal, academic, and internal use within published limits and prohibit redistribution, resale, sublicensing, and use inside a paid product. Republishing excerpts requires visible XOOMAR credit and a link. The page displays that attribution. Before public deployment or any redistribution, review the latest [XOOMAR terms](https://xoomar.com/terms), the provider's current API documentation, and underlying source terms; obtain the appropriate commercial/redistribution rights or switch to a provider whose licence covers the intended use. No licence permission for public redistribution is assumed here.

Build the frontend with `npm run build`. The Express server in `server.ts` is intended for local development or a Node host; it is not started by the static Vite build.

## Database

Drizzle schema definitions are in `src/db/schema.ts`; migration files are in `src/db/migrations/`. `npm run db:generate` creates a migration and `npm run db:migrate` applies pending migrations. Review generated migrations and existing data before applying them, especially when a migration adds required ownership fields to existing journal rows.

## Scripts

- `npm run dev` — Vite development server
- `npm run server` — Express API server
- `npm run build` — TypeScript project build and Vite production build
- `npm run lint` — ESLint
- `npm run preview` — preview the built frontend
- `npm run db:generate` — generate Drizzle migrations
- `npm run db:migrate` — apply Drizzle migrations
