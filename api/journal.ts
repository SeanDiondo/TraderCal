import { db } from '../src/db/index.js';
import { journal } from '../src/db/schema.js';
import { eq, and, isNotNull, sql } from 'drizzle-orm';
import { journalPrices } from '../src/server/journalPrices.js';
import { verifyAuthHeader } from '../src/server/auth.js';

export async function GET(req: Request) {
  const user = verifyAuthHeader(req.headers.get('authorization') ?? undefined);
  
  if (!user) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const entries = await db.select({
      id:journal.id,date:journal.date,pair:journal.pair,pnlUsd:journal.pnlUsd,
      usdToPhp:journal.usdToPhp,createdAt:journal.createdAt,userId:journal.userId,signalId:journal.signalId,
      entryPrice: sql<string | null>`${journal.trade}->>'entry'`,
      takeProfit: sql<string | null>`${journal.trade}->>'target'`,
      stopLoss: sql<string | null>`${journal.trade}->>'initialStop'`,
    }).from(journal).where(and(eq(journal.userId, user.userId),isNotNull(journal.pnlUsd))).orderBy(journal.createdAt);
    return Response.json({ success: true, data: entries },{headers:{'Cache-Control':'private, no-store'}});
  } catch (error) {
    console.error('Error fetching journal entries:', error);
    return Response.json({ success: false, message: 'Error fetching journal entries' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = verifyAuthHeader(req.headers.get('authorization') ?? undefined);
  
  if (!user) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const prices = journalPrices.safeParse(body);
    if (!prices.success) {
      return Response.json({ success: false, message: 'Enter positive prices or leave them blank.' }, { status: 400 });
    }
    const { date, pair, pnlUsd, usdToPhp } = body;

    if (typeof date !== 'string' || !date || typeof pair !== 'string' || !pair.trim() ||
        !Number.isFinite(Number(pnlUsd)) || !Number.isFinite(Number(usdToPhp)) || Number(usdToPhp) <= 0) {
      return Response.json({ success: false, message: 'Invalid journal entry' }, { status: 400 });
    }

    const result = await db.insert(journal).values({
      userId: user.userId,
      trade: prices.data,
      date,
      pair: pair.trim().toUpperCase(),
      pnlUsd: String(pnlUsd),
      usdToPhp: String(usdToPhp),
    }).returning();
    
    return Response.json({ success: true, data: result[0] }, { status: 201 });
  } catch (error) {
    console.error('Error creating journal entry:', error);
    return Response.json({ success: false, message: 'Error creating journal entry' }, { status: 500 });
  }
}
