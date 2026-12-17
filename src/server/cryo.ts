import { timingSafeEqual, verify } from 'node:crypto';
import { displayEvent } from './scannerPlan.js';
import { verifyRequest } from './auth.js';
import { signalSchema, commandSchema, calculate, type Signal, type Row } from './cryoModel.js';
import { deliver, publicKey } from './cryoNotify.js';
import type { PoolClient } from 'pg';

const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
function reply(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}
function owners() {
  return [
    ...new Set(
      (process.env.CRYO_USER_IDS ?? '')
        .split(',')
        .map(Number)
        .filter((n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647),
    ),
  ];
}
// Only the Lightsail service holds the matching private key.
const scannerKey = `-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEHKqiqbly2p4VDh06xTJi/wUhbp5D
ESGUeeS1ZCTvzIpg1fQe6adSoUpueZftG12PHymNzNhE3zBat5T8BngQSg==
-----END PUBLIC KEY-----`;

export function scannerAllowed(auth: string, body: string, publicKey = scannerKey) {
  const match = /^Scanner (\d{10})\.([A-Za-z0-9+/=]{80,104})$/.exec(auth);
  if (!match || Math.abs(Date.now() - Number(match[1]) * 1000) > 120000) return false;
  return verify('sha256', Buffer.from(`TraderCal.v1.${match[1]}.${body}`), publicKey, Buffer.from(match[2], 'base64'));
}

function engineAllowed(auth: string) {
  const key = process.env.CRYO_ENGINE_SECRET;
  if (!key || key.length < 32 || key === process.env.JWT_SECRET || key === process.env.CRON_SECRET)
    return false;
  const expected = Buffer.from('Bearer ' + key);
  return expected.length === Buffer.byteLength(auth) && timingSafeEqual(expected, Buffer.from(auth));
}
function download(rows: Row[], format: string) {
  const csv = format === 'csv';
  const records = rows.flatMap((r) =>
    r.events.map((event) => ({
      signal: r.signal,
      stage: event.stage,
      at: event.at,
      features: event,
      decision: r.decision,
      outcome: r.trade,
      realizedUsd: r.pnl_usd,
      date: r.date, usdToPhp: r.usd_to_php,
    })),
  );
  const quote = (x: unknown) => {
    const s = typeof x === 'string' ? x : JSON.stringify(x ?? null);
    return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
  };
  const body = csv
    ? [
        'signal,stage,at,features,decision,outcome,realizedUsd,date,usdToPhp',
        ...records.map((r) => Object.values(r).map(quote).join(',')),
      ].join('\r\n')
    : records.map((r) => JSON.stringify(r)).join('\n');
  return new Response(body, {
    headers: {
      ...headers,
      'Content-Type': csv ? 'text/csv; charset=utf-8' : 'application/x-ndjson',
      'Content-Disposition': 'attachment; filename="cryogenesis.' + format + '"',
    },
  });
}

export async function handle(req: Request, connect: () => Promise<PoolClient>, notify = deliver) {
  const url = new URL(req.url);
  const engine = url.pathname === '/api/cryo-engine';
  const auth = req.headers.get('authorization') ?? '';
  const signed = engine && auth.startsWith('Scanner ');
  let signedBody = '';
  if (signed) {
    if (Number(req.headers.get('content-length')) > 32768) return reply(413, 'Request too large');
    signedBody = await req.text();
    if (Buffer.byteLength(signedBody) > 32768 || !scannerAllowed(auth, signedBody))
      return reply(401, 'Access denied');
  }
  const user = engine ? null : verifyRequest(req);
  const owner = user?.userId;
  const ids = owners();
  if (engine ? !signed && !engineAllowed(auth) : !owner || !ids.includes(owner)) {
    console.warn('Cryogenesis access denied', engine ? 'engine' : 'user');
    return reply(user ? 403 : 401, 'Access denied');
  }
  const actor = engine ? 'engine' : String(owner);
  const db = await connect();
  const q = db.query.bind(db);
  const audit = (action: string, signal?: string, who = actor) =>
    q('INSERT INTO cryo_audit(actor,action,signal) VALUES ($1,$2,$3)', [who, action, signal ?? null]);
  try {
    const format = url.searchParams.get('export');
    const rate = await q(
      `INSERT INTO cryo_limits VALUES ($1,floor(extract(epoch from now())/60)::int,1)
      ON CONFLICT(actor) DO UPDATE SET bucket=excluded.bucket,
      hits=CASE WHEN cryo_limits.bucket=excluded.bucket THEN cryo_limits.hits+1 ELSE 1 END RETURNING hits`,
      [actor + (format ? ':export' : '')],
    );
    const limit = format ? 5 : engine ? 240 : 60;
    if (rate.rows[0].hits > limit) {
      if (rate.rows[0].hits === limit + 1) await audit('rate-limited');
      return reply(429, 'Try again next minute');
    }
    if (!engine && !(await q('SELECT 1 FROM users WHERE id=$1 AND email=$2', [owner, user?.email])).rowCount)
      return reply(403, 'Access denied');
    if (req.method === 'GET' && !engine) {
      if (format && !['csv', 'jsonl'].includes(format)) return reply(400, 'Invalid format');
      const focus = url.searchParams.get('signal');
      const cursor = url.searchParams.get('before');
      const match = cursor?.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z)~([A-Za-z0-9_.:-]{1,96})$/);
      if ((cursor !== null && (!match || !Number.isFinite(Date.parse(match[1])))) ||
          (focus !== null && !/^[A-Za-z0-9_.:-]{1,96}$/.test(focus)) ||
          (focus && cursor) || (format && (focus || cursor))) return reply(400, 'Invalid feed parameters');
      const size = 20;
      // Identify one latest row per signal before reading its full event history.
      const { rows } = await q(
        `WITH page AS (
          SELECT e.signal,e.received,d.decision
          FROM cryo_events e LEFT JOIN cryo_decisions d ON d.signal=e.signal AND d.owner=$1
          WHERE EXISTS (SELECT 1 FROM cryo_events c WHERE c.signal=e.signal AND c.stage='confirmed')
            AND (e.stage='confirmed' OR $2::boolean OR ($3::text IS NOT NULL AND EXISTS (
              SELECT 1 FROM journal linked WHERE linked.user_id=$1 AND linked.signal_id=e.signal)))
            AND ($2::boolean OR d.decision IS DISTINCT FROM 'Skipped')
            AND ($2::boolean OR $3::text IS NOT NULL OR NOT EXISTS (
              SELECT 1 FROM journal saved WHERE saved.user_id=$1 AND saved.signal_id=e.signal
                AND saved.pnl_usd IS NOT NULL))
            AND ($3::text IS NULL OR e.signal=$3)
            AND ($4::timestamptz IS NULL OR (e.received,e.signal)<($4,$5))
            AND NOT EXISTS (SELECT 1 FROM cryo_events newer WHERE newer.signal=e.signal
              AND (newer.received,newer.stage)>(e.received,e.stage))
          ORDER BY e.received DESC,e.signal DESC LIMIT $6)
        SELECT p.signal,p.decision,j.trade,j.pnl_usd,j.date,j.usd_to_php,
          to_char(p.received AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS stamp,
          (SELECT jsonb_agg(snapshot ORDER BY received,stage) FROM cryo_events WHERE signal=p.signal AND stage NOT IN ('possible','developing')) events
        FROM page p LEFT JOIN journal j ON j.signal_id=p.signal AND j.user_id=$1
        ORDER BY p.received DESC,p.signal DESC`,
        [owner, !!format, focus, match?.[1] ?? null, match?.[2] ?? null, format ? null : size + 1],
      );
      if (format) {
        await audit('export.' + format);
        return download(rows, format);
      }
      await audit('read');
      const last = rows[size - 1];
      const next = rows.length > size ? last.stamp + '~' + last.signal : null;
      const visible = rows.slice(0, size)
        .map((row: Row) => ({
          signal: row.signal, decision: row.decision, trade: row.trade,
          date: row.date, pnl_usd: row.pnl_usd, usd_to_php: row.usd_to_php,
          events: row.events.map(displayEvent),
        }));
      return Response.json({ rows: visible, next, key: publicKey() }, { headers });
    }
    if (req.method !== 'POST') return reply(405, 'Unsupported method');
    if (!req.headers.get('content-type')?.startsWith('application/json')) return reply(415, 'Expected JSON');
    const raw = signed ? signedBody : await req.text();
    if (signed && raw === '{"probe":true}') {
      const check = await q('SELECT count(*) AS owners FROM users WHERE id=ANY($1::int[])', [ids]);
      return Response.json({ ready: Number(check.rows[0].owners) > 0 }, { headers });
    }
    if (Buffer.byteLength(raw) > 32768) return reply(413, 'Request too large');
    const parsed = (engine ? signalSchema : commandSchema).safeParse(JSON.parse(raw));
    if (!parsed.success) {
      await audit('invalid-input');
      return reply(400, 'Check fields, timestamps and signal conditions');
    }
    const input = parsed.data;
    // Acknowledge preliminary alerts so the bridge can discard them without retries.
    if ('stage' in input && (input.stage === 'possible' || input.stage === 'developing'))
      return Response.json({ accepted: true, ignored: true }, { headers });
    await q('BEGIN');
    async function reject(message: string) {
      await q('ROLLBACK');
      await audit('conflict');
      return reply(409, message);
    }
    if ('signal' in input) await q('SELECT pg_advisory_xact_lock(hashtext($1))', [input.signal]);
    if ('stage' in input) {
      const { rows } = await q('SELECT snapshot FROM cryo_events WHERE signal=$1 ORDER BY received', [
        input.signal,
      ]);
      const history: Signal[] = rows.map((r) => r.snapshot);
      if (input.stage === 'invalidated' && !history.some(e => e.stage === 'confirmed')) {
        await q('COMMIT');
        return Response.json({ accepted: true, ignored: true }, { headers });
      }
      const old = history.find((e) => e.stage === input.stage);
      if (old) {
        const same = await q('SELECT $1::jsonb=$2::jsonb AS ok', [old, input]);
        if (!same.rows[0].ok) return await reject('Conflicting snapshot');
        await q('COMMIT');
        return Response.json({ duplicate: true }, { headers });
      }
      const last = history.at(-1);
      if (
        (last &&
          (last.direction !== input.direction ||
            last.pair !== input.pair ||
            last.timeframe !== input.timeframe ||
            Date.parse(input.at) < Date.parse(last.at) ||
            last.stage === 'invalidated')) ||
        (input.stage === 'stopper' &&
          (last?.stage !== 'confirmed' ||
            (last.fib?.['-1.5'] !== undefined && last.fib['-1.5'] !== input.fib?.['-1.5'])))
      )
        return await reject('Unexpected signal transition');
      await q('INSERT INTO cryo_events(signal,stage,snapshot,received) VALUES ($1,$2,$3,clock_timestamp())', [
        input.signal,
        input.stage,
        input,
      ]);
      await audit(input.stage, input.signal);
      await q('COMMIT');
      const targets = await q(
        'SELECT id,subscription FROM users LEFT JOIN cryo_push ON owner=id WHERE id=ANY($1::int[])',
        [ids],
      );
      const results = await Promise.all(
        targets.rows.map(async (r) => {
          const statuses = await notify(input, r.id, r.subscription, undefined, signed);
          for (const state of statuses) await audit(state, input.signal, String(r.id));
          return statuses;
        }),
      );
      return Response.json({ accepted: true, delivery: results.flat() }, { headers });
    }
    if (input.action === 'push') {
      if (input.subscription && !publicKey()) return await reject('Push disabled');
      if (input.subscription)
        await q(
          `INSERT INTO cryo_push VALUES ($1,$2)
        ON CONFLICT(owner) DO UPDATE SET subscription=excluded.subscription`,
          [owner, input.subscription],
        );
      else await q('DELETE FROM cryo_push WHERE owner=$1', [owner]);
      await audit(input.subscription ? 'subscribe' : 'unsubscribe');
    } else {
      const signal = input.signal;
      const events = await q('SELECT snapshot FROM cryo_events WHERE signal=$1 AND stage=\'confirmed\' ORDER BY received DESC', [
        signal,
      ]);
      const event: Signal = events.rows[0]?.snapshot;
      if (!event) return await reject('Unknown signal');
      const existing = await q('SELECT trade,usd_to_php FROM journal WHERE user_id=$1 AND signal_id=$2', [
        owner,
        signal,
      ]);
      const decision = input.action === 'decide' ? input.decision : 'Taken';
      if (input.action === 'journal') {
        const day = (time: number) => new Date(time + 8 * 3600000).toISOString().slice(0, 10);
        if (input.date < day(Date.parse(events.rows.at(-1).snapshot.at)) || input.date > day(Date.now()))
          return await reject('Check the trade date in Philippine time');
        const previous = existing.rows[0];
        const rate = Number(previous?.usd_to_php ?? input.usdToPhp);
        const trade = {
          ...previous?.trade, status: 'Closed', direction: event.direction, timeframe: event.timeframe,
          entry: input.prices?.entry ?? null, initialStop: input.prices?.initialStop ?? null,
          target: input.prices?.target ?? null, usdToPhp: rate, rr: undefined,
        };
        await q(
          `INSERT INTO journal(user_id,signal_id,pair,date,pnl_usd,usd_to_php,trade)
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT(user_id,signal_id) DO UPDATE SET date=excluded.date,pnl_usd=excluded.pnl_usd,
          usd_to_php=excluded.usd_to_php,trade=excluded.trade`,
          [owner, signal, event.pair, input.date, input.pnlUsd.toFixed(2), rate, trade],
        );
      } else if (input.action === 'trade') {
        const t = {
          ...input.trade,
          fees: input.trade.fees ?? existing.rows[0]?.trade?.fees ?? 0,
        };
        const values = calculate(t, event.direction);
        if (!values || Date.parse(t.enteredAt) < Date.parse(events.rows.at(-1).snapshot.at))
          return await reject('Check entry time, risk, target and P&L');
        const trade = {
          ...t,
          rr: values.rr,
          rft: !!t.rftAt,
          timeframe: event.timeframe,
          direction: event.direction,
        };
        await q(
          `INSERT INTO journal(user_id,signal_id,pair,date,pnl_usd,usd_to_php,trade)
          VALUES ($1,$2,$3,to_char($4::timestamptz AT TIME ZONE 'Asia/Manila','YYYY-MM-DD'),$5,$6,$7)
          ON CONFLICT(user_id,signal_id) DO UPDATE SET date=excluded.date,pnl_usd=excluded.pnl_usd,
          usd_to_php=excluded.usd_to_php,trade=excluded.trade`,
          [owner, signal, event.pair, t.enteredAt, values.pnl, t.usdToPhp ?? null, trade],
        );
      } else if (existing.rowCount) return await reject('Trade already recorded');
      await q(
        `INSERT INTO cryo_decisions(owner,signal,decision) VALUES ($1,$2,$3)
        ON CONFLICT(owner,signal) DO UPDATE SET decision=excluded.decision,updated=now()`,
        [owner, signal, decision],
      );
      await audit(decision, signal);
    }
    await q('COMMIT');
    return reply(200, 'Saved');
  } catch (error) {
    await q('ROLLBACK');
    if (error instanceof SyntaxError) return reply(400, 'Invalid JSON');
    throw error;
  } finally {
    db.release();
  }
}
