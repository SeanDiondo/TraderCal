import { Pool } from 'pg';
import { handle } from '../src/server/cryo.js';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 4,
  connectionTimeoutMillis: 5000,
  statement_timeout: 8000,
});
export async function GET(req: Request) {
  try {
    return await handle(req, () => pool.connect());
  } catch {
    console.error('Cryogenesis request failed');
    return Response.json({ message: 'Cryogenesis unavailable' }, { status: 503 });
  }
}
export const POST = GET;
