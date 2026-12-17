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
  for (const method of ['select', 'insert', 'update', 'delete'] as const) {
    t.mock.method(db, method, local[method].bind(local));
  }
  const { GET, POST, PUT: update, DELETE: remove } = await import('../api/journal.ts');
  const { PUT, DELETE } = await import('../api/journal/[id].ts');
  const token = createAuthToken({ userId: 1, email: 'test' });
  const request = (method: string, body?: unknown) => new Request('https://test/api/journal' + (['PUT', 'DELETE'].includes(method) ? '/1' : ''), {
    method, headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
  const base = { pair: 'EURUSD', date: '2026-12-01', pnlUsd: 3, usdToPhp: 55 };

  const read = async () => (await (await GET(request('GET'))).json()).data[0];
  assert.equal((await POST(request('POST', { ...base, entryPrice: '1.00340' }))).status, 201);
  assert.equal((await read()).entryPrice, '1.00340');
  assert.equal((await PUT(request('PUT', base))).status, 200);
  assert.equal((await read()).entryPrice, '1.00340');
  assert.equal((await PUT(request('PUT', { ...base, entryPrice: null, takeProfit: 2, stopLoss: 1 }))).status, 200);
  const edited = await read();
  assert.deepEqual([edited.entryPrice, edited.takeProfit, edited.stopLoss], [null, '2', '1']);
  const byId = (method: string, id: string, body?: unknown) => new Request(
    'https://test/api/journal?id=' + id, request(method, body));
  assert.equal((await update(byId('PUT', 'invalid', base))).status, 400);
  assert.equal((await remove(byId('DELETE', '0'))).status, 400);
  const hbar = { date: '2026-12-12', pair: 'HBAR', pnlUsd: -2.17, usdToPhp: 64.1,
    entryPrice: null, stopLoss: null, takeProfit: null };
  assert.equal((await update(byId('PUT', '1', hbar))).status, 200);
  const updated = await read();
  assert.deepEqual([updated.pair, updated.date, Number(updated.pnlUsd), Number(updated.usdToPhp),
    updated.entryPrice, updated.stopLoss, updated.takeProfit], ['HBAR', hbar.date, -2.17, 64.1, null, null, null]);
  await pg.exec("UPDATE journal SET signal_id='linked'");
  assert.equal((await PUT(request('PUT', base))).status, 404);
  assert.equal((await DELETE(request('DELETE'))).status, 404);
  await pg.exec("UPDATE journal SET signal_id=NULL");
  assert.equal((await remove(byId('DELETE', '1'))).status, 200);
  assert.equal(await read(), undefined);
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

test('browser session stays in an HttpOnly cookie and rejects cross-site use', async t => {
  process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
  process.env.JWT_SECRET = 'test-only';
  process.env.VERCEL = '1';
  const { db } = await import('../src/db/index.ts');
  const { default: bcrypt } = await import('bcryptjs');
  const password = await bcrypt.hash('test-password', 4);
  t.mock.method(db, 'select', () => ({ from: () => ({ where: async () =>
    [{ id: 1, email: 'user@example.test', password }] }) }));
  const auth = await import('../api/auth/login.ts');
  const url = 'https://test/api/auth/login';
  const login = await auth.POST(new Request(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'user@example.test', password: 'test-password' }),
  }));
  assert.deepEqual(await login.json(), { success: true });
  const cookie = login.headers.get('set-cookie')!;
  assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=604800; Secure/);
  const req = new Request(url, { headers: { cookie } });
  assert.ok((await auth.GET(req).json()).expiresAt > Date.now());
  const logout = auth.DELETE(req);
  assert.match(logout.headers.get('set-cookie')!, /Max-Age=0/);
  req.headers.set('sec-fetch-site', 'cross-site');
  assert.equal((await auth.GET(req).json()).expiresAt, 0);
  assert.equal(auth.DELETE(req).status, 403);
});
