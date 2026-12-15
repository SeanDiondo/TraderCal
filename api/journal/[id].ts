import { db } from '../../src/db/index.js';
import { journal } from '../../src/db/schema.js';
import { and, eq, isNull } from 'drizzle-orm';
import { verifyAuthHeader } from '../../src/server/auth.js';
import { journalPrices } from '../../src/server/journalPrices.js';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const user = verifyAuthHeader(req.headers.get('authorization') ?? undefined);
  
  if (!user) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const { id } = params;
  const entryId = Number(id);
  if (!Number.isInteger(entryId) || entryId < 1) {
    return Response.json({ success: false, message: 'Invalid journal entry ID' }, { status: 400 });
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

    const result = await db.update(journal)
      .set({
        // Older clients omit all three fields when editing.
        trade: ['entryPrice', 'takeProfit', 'stopLoss'].some(key => key in body)
          ? prices.data : undefined,
        date,
        pair: pair.trim().toUpperCase(),
        pnlUsd: String(pnlUsd),
        usdToPhp: String(usdToPhp),
      })
      .where(and(isNull(journal.signalId),eq(journal.id, entryId), eq(journal.userId, user.userId)))
      .returning();

    if (!result.length) return Response.json({ success: false, message: 'Journal entry not found' }, { status: 404 });
    
    return Response.json({ success: true, data: result[0] });
  } catch (error) {
    console.error('Error updating journal entry:', error);
    return Response.json({ success: false, message: 'Error updating journal entry' }, { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const user = verifyAuthHeader(req.headers.get('authorization') ?? undefined);
  
  if (!user) {
    return Response.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }

  const { id } = params;
  const entryId = Number(id);
  if (!Number.isInteger(entryId) || entryId < 1) {
    return Response.json({ success: false, message: 'Invalid journal entry ID' }, { status: 400 });
  }

  try {
    const result = await db.delete(journal)
      .where(and(isNull(journal.signalId),eq(journal.id, entryId), eq(journal.userId, user.userId)))
      .returning({ id: journal.id });
    if (!result.length) return Response.json({ success: false, message: 'Journal entry not found' }, { status: 404 });
    return Response.json({ success: true, message: 'Journal entry deleted' });
  } catch (error) {
    console.error('Error deleting journal entry:', error);
    return Response.json({ success: false, message: 'Error deleting journal entry' }, { status: 500 });
  }
}
