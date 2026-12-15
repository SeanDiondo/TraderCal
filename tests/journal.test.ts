import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { createAuthToken } from '../src/server/auth.ts';
import { journalPrices } from '../src/server/journalPrices.ts';
import { journalCsv } from '../src/utils/journalCsv.ts';

test('journal routes save, read and clear prices without changing linked trades', async t => {
  process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
  process.env.JWT_SECRET = 'test-only';
  const pg = new PGlite();
  t.after(() => pg.close());
  const migrations = JSON.parse(readFileSync('src/db/migrations/meta/_journal.json', 'utf8'));
  for (const { tag } of migrations.entries) {
    await pg.exec(readFileSync(`src/db/migrations/${tag}.sql`, 'utf8'));
  }
  await pg.exec("INSERT INTO users(email,password) VALUES ('test','x')");
  const local = drizzle(pg);
  const { db } = await import('../src/db/index.ts');
  for (const method of ['select', 'insert', 'update'] as const) {
    t.mock.method(db, method, local[method].bind(local));
  }
  const { GET, POST } = await import('../api/journal.ts');
  const { PUT } = await import('../api/journal/[id].ts');
  const token = createAuthToken({ userId: 1, email: 'test' });
  const request = (method: string, body?: unknown) => new Request('https://test/api/journal', {
    method, headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
  const base = { pair: 'EURUSD', date: '2026-12-01', pnlUsd: 3, usdToPhp: 55 };
  const params = { params: { id: '1' } };
  const read = async () => (await (await GET(request('GET'))).json()).data[0];
  assert.equal((await POST(request('POST', { ...base, entryPrice: '1.00340' }))).status, 201);
  assert.equal((await read()).entryPrice, '1.00340');
  assert.equal((await PUT(request('PUT', base), params)).status, 200);
  assert.equal((await read()).entryPrice, '1.00340');
  assert.equal((await PUT(request('PUT', { ...base, entryPrice: null, takeProfit: 2, stopLoss: 1 }), params)).status, 200);
  const edited = await read();
  assert.deepEqual([edited.entryPrice, edited.takeProfit, edited.stopLoss], [null, '2', '1']);
  await pg.exec("UPDATE journal SET signal_id='linked'");
  assert.equal((await PUT(request('PUT', base), params)).status, 404);
});

test('optional prices retain precision and can be cleared independently', () => {
  assert.equal(journalPrices.parse({}), null);
  assert.equal(journalPrices.parse({ entryPrice: '', stopLoss: null, takeProfit: ' ' }), null);
  assert.deepEqual(journalPrices.parse({ entryPrice: '0.00000120', takeProfit: 2 }), {
    entry: '0.00000120', target: '2', initialStop: null,
  });
  for (const stopLoss of [-1, 0, false, 'NaN', '1e900', '=2+2', {}]) {
    assert.equal(journalPrices.safeParse({ stopLoss }).success, false);
  }
});

test('CSV includes every page, orders by date, escapes pairs and keeps missing prices blank', () => {
  const trade = {
    id: '1', date: '2026-07-31', pair: 'ABC', entryPrice: null, takeProfit: null,
    stopLoss: null, usdToPhp: 55, pnlUsd: -2,
  };
  const entries = [
    ...Array.from({ length: 11 }, (_, i) => ({ ...trade, id: String(i + 2) })),
    { ...trade, date: '2026-07-01', pair: '=X,"Y"', entryPrice: '1.000005', signalId: 's1' },
  ];
  const lines = journalCsv(entries).trimEnd().split('\r\n');
  assert.equal(lines.length, 13);
  assert.equal(lines[1], `1,"2026-07-01","'=X,""Y""",1.000005,,,-2.00,55.0000,-110.00,"s1"`);
  assert.equal(lines[12], '12,"2026-07-31","ABC",,,,-2.00,55.0000,-110.00,""');
  assert.equal(entries[0].date, '2026-07-31');
});
