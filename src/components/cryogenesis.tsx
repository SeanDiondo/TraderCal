import css from './styles/Cryo.module.css';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Row as StoredRow, Signal } from '../server/cryoModel';
import type { Plan } from '../server/scannerPlan';

type Row = Omit<StoredRow, 'events'> & { events: (Signal & { plan?: Plan; reason?: string })[] };

type Feed = { rows: Row[]; key?: string };
const clock = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const stamp = (v: string) => clock.format(new Date(v)) + ' PHT';
const local = (v?: string) => (v ? new Date(Date.parse(v) + 8 * 3600000).toISOString().slice(0, 19) : '');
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
const fields = {
  entry: 'Entry price',
  initialStop: 'Initial stop',
  currentStop: 'Current stop',
  target: 'Take profit',
  size: 'Position size (units)',
  margin: 'Margin (USD)',
  leverage: 'Leverage (×, optional)',
  exit: 'Exit price',
  usdToPhp: 'USD to PHP',
};
function TradeEditor({ row, save }: { row: Row; save: (body: unknown) => Promise<void> }) {
  const t = row.trade;
  const [closed, setClosed] = useState(t?.status === 'Closed');
  return (
    <details open={location.hash.slice(1) === row.signal}>
      <summary>{t ? 'Review or edit trade' : 'Taken · record trade'}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const trade: Record<string, unknown> = {
            status: closed ? 'Closed' : 'Open',
            leverage: null,
            notes: String(data.get('notes') ?? '').trim() || null,
            screenshots: String(data.get('screenshots')).trim() ? String(data.get('screenshots')).split(/\s+/).filter(Boolean) : null,
          };
          for (const name of Object.keys(fields)) if (data.get(name)) trade[name] = Number(data.get(name));
          for (const name of ['enteredAt', 'rftAt'])
            if (data.get(name)) trade[name] = new Date(data.get(name) + '+08:00').toISOString();
          void save({ action: 'trade', signal: row.signal, trade });
        }}
      >
        <p>Linear USD trades only. Open trades stay here until closed. Closed trades appear in the Trading Journal.</p>
        <div className={css.grid}>
          <label>
            Status
            <select
              value={closed ? 'Closed' : 'Open'}
              onChange={(e) => setClosed(e.target.value === 'Closed')}
            >
              <option>Open</option>
              <option>Closed</option>
            </select>
          </label>
          <label>
            Actual entry (PHT)
            <input
              required
              type="datetime-local"
              step="1"
              name="enteredAt"
              defaultValue={local(t?.enteredAt)}
            />
          </label>
          <label>
            RFT activated (PHT, optional)
            <input type="datetime-local" step="1" name="rftAt" defaultValue={local(t?.rftAt)} />
          </label>
          {Object.entries(fields).map(([name, title]) =>
            !closed && ['exit', 'usdToPhp'].includes(name) ? null : (
              <label key={name}>
                {title}
                <input
                  name={name}
                  type="number"
                  min="0"
                  step="any"
                  required={name !== 'leverage'}
                  defaultValue={t?.[name as keyof typeof fields] ?? ''}
                />
              </label>
            ),
          )}
        </div>
        <label>
          Notes (optional)
          <textarea name="notes" maxLength={3000} defaultValue={t?.notes ?? ''} />
        </label>
        <label>
          Screenshot links (optional, up to five private HTTPS URLs, one per line)
          <textarea name="screenshots" defaultValue={t?.screenshots?.join('\n')} />
        </label>
        <button type="submit">Save to journal</button>
      </form>
    </details>
  );
}
function Card({ row, save }: { row: Row; save: (body: unknown) => Promise<void> }) {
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
        <p>
          {t.status} · Risk/reward 1 to {t.rr.toFixed(2)} ·{' '}
          {row.pnl_usd === null ? 'Unrealized' : 'Net USD ' + row.pnl_usd}
        </p>
      )}
      {t?.screenshots?.map((url, i) => (
        <p key={i}>
          <a href={url} target="_blank" rel="noreferrer">
            Screenshot {i + 1}
          </a>
        </p>
      ))}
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
      {s.stage === 'possible' ? <p>Watch only · No confirmed entry</p> : <TradeEditor row={row} save={save} />}
    </article>
  );
}

export default function Cryogenesis() {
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
  async function load() {
    try {
      setFeed(await (await request()).json());
    } catch (e) {
      setFeed(undefined);
      throw e;
    }
  }
  useEffect(() => {
    const start = setTimeout(() => void run(load), 0);
    return () => clearTimeout(start);
  }, []);
  useEffect(() => {
    if (feed && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [feed]);
  const save = (body: unknown) =>
    run(async () => {
      await request(body);
      await load();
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
  const visibleRows = feed?.rows.filter(row => row.decision !== 'Skipped') ?? [];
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
          <button onClick={() => run(load)}>Refresh</button>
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
        {!feed.rows.length && <p>No active signals to display.</p>}
        {feed.rows.length > 0 && !visibleRows.length && <p>All signals have been skipped.</p>}
        {visibleRows.map((row) => (
          <Card key={row.signal} row={row} save={save} />
        ))}
      </fieldset>
    </section>
  );
}
