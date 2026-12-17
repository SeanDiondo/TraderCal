import { priceFields, useJournalRate } from './useJournalRate';
import css from './styles/Cryo.module.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Row as StoredRow, Signal } from '../server/cryoModel';
import type { Plan } from '../server/scannerPlan';

type Row = Omit<StoredRow, 'events'> & { events: (Signal & { plan?: Plan; reason?: string })[] };

type Feed = { rows: Row[]; next?: string; key?: string };
const clock = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const stamp = (v: string) => clock.format(new Date(v)) + ' PHT';
const local = (v?: string) => (v ? new Date(Date.parse(v) + 8 * 3600000).toISOString().slice(0, 10) : '');
async function request(body?: unknown, format = '') {
  const response = await fetch('/api/cryogenesis' + format, {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 401) {
    window.location.replace('/login');
    throw Error('Sign in again to continue');
  }
  if (response.status >= 500) throw Error('Cryogenesis unavailable. Please retry.');
  if (!response.ok) throw Error((await response.json()).message || 'Request failed');
  return response;
}
type CardProps = { row: Row; save: (body: unknown) => Promise<void>; fx: ReturnType<typeof useJournalRate> };

function TradeEditor({ row, save, fx }: CardProps) {
  const t = row.trade;
  const today = local(new Date().toISOString());
  const rate = Number(row.usd_to_php) || fx.rate;
  return (
    <details open={location.hash.slice(1) === row.signal}>
      <summary>{t ? 'Review or edit trade' : 'Taken · record trade'}</summary>
      <form onSubmit={e => {
        e.preventDefault();
        if (!rate) return;
        const data = new FormData(e.currentTarget);
        void save({
          action: 'journal', signal: row.signal, date: data.get('date'), usdToPhp: rate,
          pnlUsd: Number(data.get('pnlUsd')),
          prices: Object.fromEntries(priceFields.map(([name]) => [name, data.get(name)])),
        });
      }}>
        <div className={css.grid}>
          <label>Date (PHT)
            <input type="date" name="date" min={local(row.events[0].at)} max={today}
              required defaultValue={row.date || today} />
          </label>
          <div>USD to PHP (automatic)
            <p>{rate?.toFixed(4) ?? (fx.failed
              ? <button type="button" onClick={fx.retry}>Retry rate</button> : 'Loading…')}</p>
          </div>
          {priceFields.map(([name, label, key]) => (
            <label key={name}>{label} (optional)
              <input type="number" step="any" min="0" name={name} defaultValue={t?.[key] ?? ''} />
            </label>
          ))}
          <label>P&L (USD)
            <input type="number" name="pnlUsd" step="0.01" required defaultValue={row.pnl_usd ?? ''} />
          </label>
        </div>
        <button type="submit" disabled={!rate}>Save to journal</button>
      </form>
    </details>
  );
}
function Card({ row, save, fx }: CardProps) {
  const s = row.events.at(-1)!;
  const confirmed = row.events.find((e) => e.stage === 'confirmed');
  const plan = confirmed?.plan;
  const t = row.trade;
  const info = Object.assign({}, ...row.events) as typeof s;
  const levels = Object.assign({}, ...row.events.map((e) => e.fib)) as Record<string, number>;
  return (
    <article id={row.signal} className={css.card}>
      <div className={css.bar}>
        <strong>
          {s.pair} · {s.timeframe} · {s.direction.toUpperCase()}
        </strong>
        <span className={css.badge} data-stage={s.stage}>
          {s.stage}
        </span>
        <b>{row.decision}</b>
      </div>
      <small>
        {stamp(s.at)}
      </small>
      {s.stage === 'stopper' && (
        <p role="alert">Market Stopper (−1.5) touched. Move your stop-loss to breakeven manually.</p>
      )}
      {confirmed && (
        <section aria-label="Scanner price references" className={css.plan}>
          <strong>Scanner references</strong>
          <dl className={css.grid}>
            <div><dt>Entry · next open</dt><dd>{plan?.entry ?? 'Unavailable'}</dd></div>
            <div><dt>Take profit</dt>
              {plan?.targets.length ? plan.targets.map(({ label, price }) => (
                <dd key={label}>{price} <small>Fib {label}</small></dd>
              )) : <dd>Unavailable</dd>}
            </div>
            <div><dt>Stop loss</dt>
              {plan?.stops.length ? plan.stops.map(({ label, price }) => (
                <dd key={label}>{price} <small>{label}</small></dd>
              )) : <dd>Unavailable</dd>}
            </div>
          </dl>
          {!plan?.entry && <small>The scanner supplied no eligible entry for this setup.</small>}
        </section>
      )}
      {s.reason && <p>{s.reason}</p>}
      <dl className={css.grid}>
        <div>
          <dt>Confirmed</dt>
          <dd>{confirmed ? stamp(confirmed.at) : '—'}</dd>
        </div>
        <div>
          <dt>Darvas Box</dt>
          <dd>{info.box ? info.box.low + ' – ' + info.box.high : '—'}</dd>
        </div>
        <div>
          <dt>Momentum</dt>
          <dd>{info.momentum ?? '—'}</dd>
        </div>
        <div>
          <dt>Elliott Wave bias</dt>
          <dd>{info.wave ?? '—'}</dd>
        </div>
      </dl>
      {info.fib && (
        <details>
          <summary>Log Fibonacci levels</summary>
          <dl className={css.grid}>
            {Object.entries(levels).map(([level, value]) => (
              <div key={level}><dt>{level}</dt><dd>{Number(value.toPrecision(8))}</dd></div>
            ))}
          </dl>
        </details>
      )}
      {t && (
        <section aria-label="Recorded trade">
          {row.pnl_usd === null ? 'Open trade · Enter realized P&L to add to journal' :
            <Link to={'/journal?month=' + row.date?.slice(0, 7)}>View saved trade in journal</Link>}
          <dl className={css.grid}>
            <div><dt>Date</dt><dd>{row.date}</dd></div>
            <div><dt>USD to PHP</dt><dd>{row.usd_to_php ?? '—'}</dd></div>
            {priceFields.map(([name, label, key]) => (
              <div key={name}><dt>{label}</dt><dd>{t[key] ?? '—'}</dd></div>
            ))}
            <div><dt>P&L (USD)</dt><dd>{row.pnl_usd ?? '—'}</dd></div>
          </dl>
        </section>
      )}
      <div className={css.bar}>
        {!t &&
          ['Watching', 'Skipped'].map((decision) => (
            <button
              key={decision}
              aria-pressed={decision === row.decision}
              onClick={() => save({ action: 'decide', signal: s.signal, decision })}
            >
              {decision}
            </button>
          ))}
        <Link
          to="/leverage-calculator"
          state={{ direction: s.direction, entry: t?.entry, stop: t?.initialStop, target: t?.target }}
        >
          Leverage calculator
        </Link>
        <Link to="/calculator" state={{ pair: s.pair, entry: t?.entry, stop: t?.initialStop }}>
          Forex calculator
        </Link>
      </div>
      <TradeEditor row={row} save={save} fx={fx} />
    </article>
  );
}

export default function Cryogenesis() {
  const fx = useJournalRate();
  const [feed, setFeed] = useState<Feed>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }
  const [pages, setPages] = useState<string[]>(['']);
  async function load(history: string[] = ['']) {
    setFeed(await (await request(undefined, history.at(-1))).json());
    setPages(history);
    if (history.length > 1 || !history[0]) window.scrollTo(0, 0);
  }
  useEffect(() => {
    const start = setTimeout(() => void run(() => load(location.hash
      ? ['?signal=' + encodeURIComponent(location.hash.slice(1))] : [''])), 0);
    return () => clearTimeout(start);
  }, []);
  useEffect(() => {
    if (feed && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [feed]);
  const save = (body: unknown) =>
    run(async () => {
      await request(body);
      await load(pages);
      setMessage('Saved');
    });
  function download(format: string) {
    void run(async () => {
      const file = await request(undefined, '?export=' + format);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await file.blob());
      a.download = 'cryogenesis.' + format;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  }
  function push(key?: string) {
    void run(async () => {
      const worker = await navigator.serviceWorker.register('/cryo-sw.js', { scope: '/cryogenesis' });
      if (key) {
        if ((await Notification.requestPermission()) !== 'granted') throw Error('Notifications disabled');
        const ready = await navigator.serviceWorker.ready;
        const subscription = await ready.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await request({ action: 'push', subscription });
      } else {
        await request({ action: 'push', subscription: null });
        await (await worker.pushManager.getSubscription())?.unsubscribe();
      }
      setMessage(key ? 'Push enabled on this browser' : 'Push disabled');
    });
  }
  const visibleRows = feed?.rows.filter(row => row.decision !== 'Skipped' &&
    (row.events.at(-1)?.stage === 'confirmed' || (pages[0] && row.trade && row.events.some(e => e.stage === 'confirmed')))) ?? [];
  if (!feed)
    return (
      <p className="container" role="status">
        {message || 'Checking Cryogenesis access…'}
      </p>
    );
  return (
    <section className={'container ' + css.page}>
      <h1>Cryogenesis</h1>
      <p>Private signal monitor · Philippine time · Manual trades only</p>
      <fieldset disabled={busy}>
        <div className={css.bar}>
          <button onClick={() => run(() => load(pages))}>Refresh</button>
          {pages[0] && <button onClick={() => {
            history.replaceState(null, '', location.pathname);
            void run(() => load());
          }}>Confirmed signals</button>}
          <Link to="/journal">Trading journal</Link>
          {['csv', 'jsonl'].map((f) => (
            <button key={f} onClick={() => download(f)}>
              Export {f.toUpperCase()}
            </button>
          ))}
          {feed.key && 'PushManager' in window && (
            <>
              <button onClick={() => push(feed.key)}>Enable push</button>
              <button onClick={() => push()}>Disable push</button>
            </>
          )}
        </div>
        <div className={css.status} role="status">
          {busy ? 'Updating…' : message}
        </div>
        {!feed.rows.length && <p>No confirmed signals to display.</p>}
        {feed.rows.length > 0 && !visibleRows.length && <p>All signals have been skipped.</p>}
        {visibleRows.map((row) => (
          <Card key={row.signal} row={row} save={save} fx={fx} />
        ))}
        <div className={css.bar}>
          {pages.length > 1 && <button onClick={() => run(() => load(pages.slice(0, -1)))}>Newer signals</button>}
          {feed.next && <button onClick={() => run(() => load([...pages, '?before=' + encodeURIComponent(feed.next!)]))}>
            Older signals
          </button>}
        </div>
      </fieldset>
    </section>
  );
}
