# TraderCal

TraderCal is a React and TypeScript trading toolkit with forex and leverage calculators, an economic calendar, and a sign-in protected trade journal.

## Requirements

- Node.js 20.19 or newer, or 22.12 or newer
- PostgreSQL database

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and a long, unique `JWT_SECRET`.
3. Set `RAPIDAPI_KEY` in the server environment for live economic-calendar data. Keep it server-side; do not use a `VITE_` prefix. If the key is missing or the provider is unavailable, the calendar displays an error instead of sample events.
4. Apply database migrations with `npm run db:migrate` after checking that the migration is appropriate for the target database.
5. Run the API with `npm run server` and the frontend with `npm run dev` in separate terminals.

The Vite development server forwards `/api` requests to the Express server on port 5000. Set `PORT` if the API should listen on another port and update `vite.config.ts` to match.

## Production

The project includes Vercel API handlers under `api/` and a Vite static build. Configure `DATABASE_URL`, `JWT_SECRET`, and optionally `RAPIDAPI_KEY` in the deployment environment. Do not use `VITE_` prefixes for server credentials; Vite exposes those values to browser code.

The economic calendar response is normalized and cached in the API process for five minutes. A manual page refresh is available; failed provider calls return a useful error and are not cached as successful data.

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
