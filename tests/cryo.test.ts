import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { PoolClient } from 'pg';
import type * as webpush from 'web-push';
import { generateKeyPairSync, sign } from 'node:crypto';
import { handle, scannerAllowed } from '../src/server/cryo.ts';
import { calculate, signalSchema, type Signal } from '../src/server/cryoModel.ts';
import { deliver } from '../src/server/cryoNotify.ts';
import { scannerPlan } from '../src/server/scannerPlan.ts';
import { createAuthToken } from '../src/server/auth.ts';

const event: Signal = {
  signal: 's1',
  pair: 'BTCUSD',
  direction: 'long',
  timeframe: '1h',
  stage: 'developing',
  closes: 3,
  at: '2025-04-01T18:00:00Z',
};
const trade = {
  entry: 100,
  initialStop: 95,
  currentStop: 100,
  target: 110,
  size: 3,
  margin: 50,
  leverage: 6,
  fees: 1,
  enteredAt: '2025-04-01T19:00:00Z',
  status: 'Closed' as const,
  exit: 110,
  usdToPhp: 55,
  notes: 'private',
  screenshots: [],
};

test('direction, fees, reward/risk and invalid stops', () => {
  assert.deepEqual(calculate(trade, 'long'), { rr: 2, pnl: '29.00' });
  assert.deepEqual(calculate({ ...trade, initialStop: 105, target: 90 }, 'short'), { rr: 2, pnl: '-31.00' });
  assert.equal(calculate(trade, 'short'), null);
  assert.equal(signalSchema.safeParse({ ...event, closes: 2 }).success, false);
  assert.equal(
    signalSchema.safeParse({ ...event, stage: 'stopper', wick: { low: 1, high: 2 }, fib: { '-1.5': 3 } })
      .success,
    false,
  );
});

test('migration, private feed, replay, immutable features, ownership and exports', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const migrate = (tag: string) => db.exec(readFileSync('src/db/migrations/' + tag + '.sql', 'utf8'));
  for (const tag of [
    '0000_unknown_catseye',
    '0001_hard_morg',
    '0002_tricky_rhodey',
    '0003_economic_calendar',
  ])
    await migrate(tag);
  await db.exec(`INSERT INTO users(email,password) VALUES ('a','x'),('b','x'),('c','x');
    INSERT INTO journal(user_id,date,pair,pnl_usd,usd_to_php) VALUES(1,'2024-01-01','legacy',12,50)`);
  const old = await db.query('select id,pnl_usd,user_id from journal');
  await migrate('0004_cryogenesis');
  await migrate('0005_feed_indexes');
  assert.deepEqual((await db.query('select id,pnl_usd,user_id from journal')).rows, old.rows);
  process.env.JWT_SECRET = 'j'.repeat(40);
  process.env.CRYO_USER_IDS = '1,2';
  const key = (process.env.CRYO_ENGINE_SECRET = 'e'.repeat(40));
  const token = (userId: number) => createAuthToken({ userId, email: 'abc'[userId - 1] });
  const connect = async () =>
    ({
      release() {},
      async query(sql: string, args?: unknown[]) {
        const result = await db.query(sql, args);
        return { ...result, rowCount: result.rows.length };
      },
    }) as unknown as PoolClient;
  let sends = 0;
  const call = (auth: string, body?: unknown, path = 'cryogenesis') =>
    handle(
      new Request('https://test/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { authorization: 'Bearer ' + auth, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
      connect,
      async () => {
        sends++;
        return ['telegram.sent'];
      },
    );
  assert.equal((await call('')).status, 401);
  assert.equal((await call(token(3))).status, 403);
  assert.equal((await call(token(1), event, 'cryo-engine')).status, 401);
  const possible = { ...event, stage: 'possible', closes: undefined, scannerNote: 'Watch only' };
  for (const early of [possible, event, { ...event, stage: 'invalidated' }]) {
    assert.equal((await (await call(key, early, 'cryo-engine')).json()).ignored, true);
  }
  assert.equal(sends, 0);
  assert.equal((await db.query('SELECT signal FROM cryo_events')).rows.length, 0);
  await db.query("INSERT INTO cryo_events(signal,stage,snapshot) VALUES ('legacy','possible',$1)", [possible]);
  assert.deepEqual((await (await call(token(2), undefined, 'cryogenesis?signal=legacy')).json()).rows, []);
  assert.equal((await call(token(2), { action: 'trade', signal: 'legacy', trade })).status, 409);
  const confirmed = {
    ...event,
    scannerNote: 'Entry reference (next open) 101.33\nPossible TP -3 110.99\nPossible SL opposite 95.12\nPrivate scanner text',
    stage: 'confirmed',
    at: '2025-04-01T19:00:00Z',
    closes: 4,
    fib: { '-1.5': 110 },
  };
  const stopper = {
    ...confirmed,
    stage: 'stopper',
    at: '2025-04-01T20:00:00Z',
    wick: { low: 109, high: 111 },
  };
  assert.equal((await call(key, stopper, 'cryo-engine')).status, 409);
  assert.equal((await call(key, confirmed, 'cryo-engine')).status, 200);
  assert.equal((await (await call(key, confirmed, 'cryo-engine')).json()).duplicate, true);
  assert.equal(sends, 2);
  assert.equal((await call(token(2), { action: 'decide', decision: 'Watching', signal: 's1' })).status, 200);
  assert.equal((await call(token(1), { action: 'decide', decision: 'Skipped', signal: 's1' })).status, 200);
  const feed = await (await call(token(2))).json();
  assert.equal(feed.rows[0].decision, 'Watching');
  assert.equal(feed.rows[0].events[0].plan.entry, '101.33');
  assert.doesNotMatch(JSON.stringify(feed), /Private scanner text|scannerNote/);
  assert.deepEqual((await (await call(token(1))).json()).rows, []);
  assert.equal((await call(key, { ...confirmed, pair: 'EURUSD' }, 'cryo-engine')).status, 409);
  await assert.rejects(db.exec('DELETE FROM cryo_events'), /append-only/);
  const command = { action: 'trade', signal: event.signal, trade };
  assert.equal(
    (await call(token(1), { ...command, trade: { ...trade, exit: undefined, status: 'Open' } })).status,
    200,
  );
  assert.equal((await db.query('select id from journal where pnl_usd is not null')).rows.length, 1);
  for (let i = 0; i < 2; i++) assert.equal((await call(token(1), command)).status, 200);
  assert.equal((await db.query('select id from journal')).rows.length, 2);
  assert.deepEqual((await (await call(token(1))).json()).rows, []);
  assert.equal((await (await call(token(1), undefined, 'cryogenesis?signal=s1')).json()).rows[0].pnl_usd, '29.00');
  assert.equal((await (await call(token(2))).json()).rows[0].trade, null);
  for (const f of ['csv', 'jsonl']) {
    const path = 'cryogenesis?export=' + f;
    assert.match(await (await call(token(1), undefined, path)).text(), /private/);
    assert.doesNotMatch(await (await call(token(2), undefined, path)).text(), /private/);
  }
  // Follow an open trade through the actual realized-journal read endpoint.
  process.env.DATABASE_URL = 'postgresql://test:test@localhost/test';
  const { drizzle } = await import('drizzle-orm/pglite');
  const local = drizzle(db);
  const { db: journalDb } = await import('../src/db/index.ts');
  t.mock.method(journalDb, 'select', local.select.bind(local));
  const { GET } = await import('../api/journal.ts');
  const realized = async () => (await (await GET(new Request('https://test/api/journal', {
    headers: { authorization: 'Bearer ' + token(2) },
  }))).json()).data;
  const minimal = { ...trade, leverage: null, notes: null, screenshots: null, fees: undefined };
  const open = { ...minimal, status: 'Open', exit: undefined, usdToPhp: undefined };
  assert.equal((await call(token(2), { ...command, trade: open })).status, 200);
  assert.deepEqual(await realized(), []);
  const saved = (await (await call(token(2))).json()).rows[0].trade;
  assert.deepEqual([saved.status, saved.leverage, saved.notes, saved.screenshots, saved.fees],
    ['Open', null, null, null, 0]);
  for (let i = 0; i < 2; i++)
    assert.equal((await call(token(2), { ...command, trade: minimal })).status, 200);
  const entries = await realized();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].signalId, event.signal);
  assert.equal(Number(entries[0].pnlUsd), 30);
  assert.equal(entries[0].date, '2025-04-02');
  assert.equal((await call(token(1), { ...command, trade: minimal })).status, 200);
  assert.deepEqual((await (await call(token(1))).json()).rows, []);
  assert.equal((await (await call(token(1), undefined, 'cryogenesis?signal=s1')).json()).rows[0].pnl_usd, '29.00');
  assert.equal((await call(key, { ...confirmed, signal: 's2' }, 'cryo-engine')).status, 200);
  const record = { action: 'journal', signal: 's2', date: '2025-04-03', pnlUsd: -5.25, usdToPhp: 58.25,
    prices: { entryPrice: '101.2500', stopLoss: '95', takeProfit: '110' } };
  assert.equal((await call(token(2), record)).status, 200);
  assert.deepEqual((await (await call(token(2))).json()).rows, []);
  assert.equal((await (await call(token(1))).json()).rows[0].signal, 's2');
  const linked = (await realized()).find((r: { signalId: string }) => r.signalId === 's2');
  assert.deepEqual([linked.date, linked.pair, linked.entryPrice, linked.stopLoss, linked.takeProfit,
    Number(linked.pnlUsd), Number(linked.usdToPhp)], [record.date, event.pair, '101.2500', '95', '110', -5.25, 58.25]);
  assert.equal((await call(token(2), { ...record, prices: {}, pnlUsd: 0, usdToPhp: 60 })).status, 200);
  const updated = (await realized()).filter((r: { signalId: string }) => r.signalId === 's2');
  assert.equal(updated.length, 1);
  assert.deepEqual([updated[0].entryPrice, Number(updated[0].pnlUsd), Number(updated[0].usdToPhp)], [null, 0, 58.25]);
  for (const stage of [stopper, { ...stopper, stage: 'invalidated' }]) {
    assert.equal((await call(key, stage, 'cryo-engine')).status, 200);
  }
  await db.exec(`INSERT INTO cryo_events(signal,stage,snapshot,received)
    SELECT 'test'||n,stage,snapshot,'2030-01-01T01:01:01.123456Z' FROM cryo_events,generate_series(1,23) n
    WHERE signal='s2';
    INSERT INTO cryo_decisions(owner,signal,decision) VALUES(2,'test9','Skipped');
    INSERT INTO journal(user_id,date,pair,pnl_usd,usd_to_php)
    SELECT 2,'2025-04-01','test',1,55 FROM generate_series(1,250)`);
  const page = async (suffix = '') => (await call(token(2), undefined, 'cryogenesis' + suffix)).json();
  const first = await page();
  assert.equal(first.rows.length, 20);
  const second = await page('?before=' + encodeURIComponent(first.next));
  assert.equal(second.next, null);
  const ids = new Set([...first.rows, ...second.rows].map(row => row.signal));
  assert.equal(ids.size, 22);
  assert.ok(!ids.has('s2'));
  assert.equal((await page('?signal=s2')).rows[0].pnl_usd, '0.00');
  assert.ok(!ids.has('test9') && !ids.has('s1') && !ids.has('legacy'));
  assert.equal((await page('?signal=s1')).rows[0].events.length, 3);
  assert.equal((await call(token(2), undefined, 'cryogenesis?before=invalid')).status, 400);
  assert.match(await (await call(token(2), undefined, 'cryogenesis?export=jsonl')).text(), /test9/);
  const batch = async (after: number) => (await GET(new Request('https://test/api/journal?after=' + after, {
    headers: { authorization: 'Bearer ' + token(2) },
  }))).json();
  const initial = await batch(0);
  assert.equal(initial.data.length, 250);
  const remaining = await batch(initial.next);
  assert.equal(remaining.data.length, 2);
  assert.equal(remaining.next, null);
  assert.ok(remaining.data[0].id > initial.next);
  await assert.rejects(db.exec('DELETE FROM cryo_audit'), /append-only/);
  await db.exec("update cryo_limits set hits=100 where actor='1'");
  assert.equal((await call(token(1))).status, 429);
});

test('Telegram and browser transport success and rejection, no live messages', async (t) => {
  process.env.CRYO_TELEGRAM_CHAT_1 = '1';
  process.env.CRYO_TELEGRAM_TOKEN = 'test';
  process.env.VAPID_PUBLIC_KEY = 'test';
  process.env.VAPID_PRIVATE_KEY = 'test';
  process.env.VAPID_SUBJECT = 'mailto:test@example.org';
  const sub = { endpoint: 'https://fcm.googleapis.com/test', keys: { auth: 'x', p256dh: 'x' } };
  const send = t.mock.fn(async () => ({}));
  const post = t.mock.method(globalThis, 'fetch', async () => Response.json({ ok: true }));
  for (const stage of ['developing', 'confirmed', 'stopper', 'invalidated'] as const)
    assert.deepEqual(
      await deliver({ ...event, stage }, 1, sub, send as unknown as typeof webpush.sendNotification),
      ['telegram.sent', 'push.sent'],
    );
  assert.match(post.mock.calls[2].arguments[1].body, /breakeven/);
  assert.equal(send.mock.callCount(), 4);
  assert.deepEqual(await deliver(event, 1, undefined, undefined, true), []);
  assert.equal(post.mock.callCount(), 4);
  post.mock.mockImplementation(async () => Response.json({ ok: false }));
  send.mock.mockImplementation(async () => {
    throw Error();
  });
  assert.deepEqual(await deliver(event, 1, sub, send as unknown as typeof webpush.sendNotification), [
    'telegram.failed',
    'push.failed',
  ]);
});

test('scanner signatures bind time and payload, and possible alerts need no four-close claim', () => {
  const keys = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const key = keys.publicKey.export({ format: 'pem', type: 'spki' }).toString();
  const possible = { ...event, stage: 'possible', closes: undefined, scannerNote: 'Watch only' };
  assert.equal(signalSchema.safeParse(possible).success, true);
  const body = JSON.stringify(possible);
  const now = Math.floor(Date.now() / 1000);
  const auth = (ts: number) => 'Scanner ' + ts + '.' + sign('sha256',
    Buffer.from('TraderCal.v1.' + ts + '.' + body), keys.privateKey).toString('base64');
  assert.ok(scannerAllowed(auth(now), body, key));
  assert.ok(!scannerAllowed(auth(now), body + ' ', key));
  assert.ok(!scannerAllowed(auth(now - 300), body, key));
});

test('reference prices preserve precision, multiple options and missing entries', () => {
  const plan = scannerPlan([
    'Entry reference (next open) 67,000.01', 'Possible SL edge 68,100.00',
    'Possible SL midpoint 69,000.02', 'Possible TP -3 64,001.32', 'Possible TP -5 60,000.00',
  ].join('\n'));
  assert.equal(plan.entry, '67,000.01');
  assert.equal(plan.stops.length, 2);
  assert.equal(plan.targets.length, 2);
  assert.equal(scannerPlan('Next open 88 back inside or through box. No entry.').entry, undefined);
});
