import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { calculateJournalAnalytics, filterJournalTrades, journalPairGroup, journalPnlInCurrency } from '../utils/journalAnalytics';
import type { JournalCurrency, JournalTrade } from '../utils/journalAnalytics';
import styles from './styles/Journal.module.css';

type Range = 'today' | '7' | '30' | '90' | 'all' | 'custom';
type SelectedGraph = 'equity' | 'monthly' | 'outcomes' | 'gross' | 'averages' | 'drawdown' | 'pair';

const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function Metric({ label, value, detail, tone, selected, disabled, onClick }: { label: string; value: string; detail?: string; tone?: 'positive' | 'negative'; selected?: boolean; disabled?: boolean; onClick?: () => void }) {
  return <button type="button" className={`${styles.metricCard} ${selected ? styles.metricSelected : ''}`} aria-pressed={selected} disabled={disabled} onClick={onClick}><span className={styles.metricLabel}>{label}</span><strong className={`${styles.metricValue} ${tone ? styles[tone] : ''}`}>{value}</strong>{detail && <span className={styles.metricDetail}>{detail}</span>}</button>;
}

function ChartPanel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className={styles.analysisChart}><h3>{title}</h3>{note && <p>{note}</p>}<div className={styles.analysisChartBody}>{children}</div></section>;
}

export default function JournalAnalytics({ trades, loading, error, currency, onCurrencyChange, openLog }: { openLog: (month:string) => void; trades: JournalTrade[]; loading: boolean; error: string | null; currency: JournalCurrency; onCurrencyChange: (currency: JournalCurrency) => void }) {
  const [range, setRange] = useState<Range>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pair, setPair] = useState('');
  const [selectedGraph, setSelectedGraph] = useState<SelectedGraph>('equity');
  const [selectedCard, setSelectedCard] = useState('pnl');
  const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  const today = localDate(new Date());
  const bounds = useMemo(() => {
    if (range === 'all') return {};
    if (range === 'custom') return { from: from || undefined, to: to || undefined };
    const start = new Date();
    start.setDate(start.getDate() - (range === 'today' ? 0 : Number(range) - 1));
    return { from: localDate(start), to: today };
  }, [range, from, to, today]);
  const pairs = [...new Set(trades.map((trade) => journalPairGroup(trade.pair)).filter(Boolean))].sort();
  const filtered = filterJournalTrades(trades, bounds, pair);
  const convertedTrades = currency === 'PHP' ? filtered.filter((trade) => journalPnlInCurrency(trade, currency) !== null) : filtered;
  const outcomesStats = calculateJournalAnalytics(filtered);
  const monetaryStats = calculateJournalAnalytics(convertedTrades, (trade) => journalPnlInCurrency(trade, currency) ?? 0);
  const stats = { ...monetaryStats, totalTrades: filtered.length, wins: outcomesStats.wins, losses: outcomesStats.losses, breakeven: outcomesStats.breakeven, winRate: outcomesStats.winRate };
  const outcomes = [
    { name: 'Winning', value: outcomesStats.wins, color: 'var(--success)' },
    { name: 'Losing', value: outcomesStats.losses, color: 'var(--danger)' },
    { name: 'Breakeven', value: outcomesStats.breakeven, color: 'var(--muted)' },
  ].filter((item) => item.value > 0);
  const averages = [
    ...(stats.averageWin === null ? [] : [{ name: 'Average win', value: stats.averageWin, color: 'var(--success)' }]),
    ...(stats.averageLoss === null ? [] : [{ name: 'Average loss', value: -stats.averageLoss, color: 'var(--danger)' }]),
  ];
  const profitLoss = [
    { name: 'Gross wins', value: stats.grossProfit, color: 'var(--success)' },
    { name: 'Gross losses', value: -stats.grossLoss, color: 'var(--danger)' },
  ].filter((item) => item.value !== 0);
  const amountAxis = (value: number) => new Intl.NumberFormat('en-US', {style:'currency',currency,currencyDisplay:'narrowSymbol',notation:'compact',maximumFractionDigits:1}).format(value);
  const metricSelection = (card: string, graph: SelectedGraph) => () => {
    setSelectedCard(card);
    setSelectedGraph(graph);
  };
  const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  const maxDrawdownText = convertedTrades.length ? money(stats.maxDrawdown) : '—';
  const latestMonth = stats.monthly.at(-1);

  const daily = new Map<string, number>();
  for (const trade of convertedTrades) {
    const date = trade.date.slice(0,10);
    daily.set(date,(daily.get(date) ?? 0) + (journalPnlInCurrency(trade,currency) ?? 0));
  }
  const days = Array.from(daily, ([date,pnl]) => ({date,pnl}));
  const [calendarMonth, setCalendarMonth] = useState('');
  const month = stats.monthly.some(m => m.month === calendarMonth) ? calendarMonth : latestMonth?.month ?? today.slice(0,7);
  const [selectedDay, setSelectedDay] = useState('');
  const activeDay = selectedDay.startsWith(month) && daily.has(selectedDay) ? selectedDay : '';
  const dayCount = filtered.filter(t => t.date.slice(0,10) === activeDay).length;
  const first = new Date(month+'-01T00:00:00');
  const length = new Date(first.getFullYear(),first.getMonth()+1,0).getDate();
  const index = stats.monthly.findIndex(m => m.month === month);
  const tick = (date:string) => new Date(date+'T00:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
  return (
    <section className={styles.analyticsSection} aria-label="Trading performance analytics">
      <div className={styles.analyticsHeader}>
        <h2>Dashboard</h2>
        <div className={styles.filters}>
          <label>Date range<select value={range} onChange={(event) => setRange(event.target.value as Range)}>
            <option value="today">Today</option><option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="90">Last 90 Days</option><option value="all">All Time</option><option value="custom">Custom</option>
          </select></label>
          <label>Pair<select value={pair} onChange={(event) => setPair(event.target.value)}><option value="">All pairs</option>{pairs.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Currency<span className={styles.currencyToggle} role="group" aria-label="P&amp;L display currency"><button type="button" aria-pressed={currency === 'USD'} className={currency === 'USD' ? styles.currencyActive : ''} onClick={() => onCurrencyChange('USD')}>USD</button><button type="button" aria-pressed={currency === 'PHP'} className={currency === 'PHP' ? styles.currencyActive : ''} onClick={() => onCurrencyChange('PHP')}>PHP</button></span></label>
          {range === 'custom' && <>
            <label>From<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
            <label>To<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
          </>}
        </div>
      </div>
      {loading ? <div className={styles.chartEmpty} role="status">Loading journal analytics…</div> : error ? <div className={styles.analyticsNotice} role="alert">{error} <button type="button" className={styles.retryButton} onClick={() => window.location.reload()}>Retry</button></div> : <>
        <div className={styles.metricGrid}>
          <Metric label="Net P&amp;L" value={convertedTrades.length ? money(stats.netPnl) : '—'} tone={stats.netPnl >= 0 ? 'positive' : 'negative'} selected={selectedCard === 'pnl'} onClick={metricSelection('pnl', 'equity')} detail={stats.totalTrades + " trades"} />
          <Metric label="Monthly P&amp;L" value={latestMonth ? money(latestMonth.pnl) : '—'} tone={latestMonth && latestMonth.pnl >= 0 ? 'positive' : 'negative'} selected={selectedCard === 'monthly'} onClick={metricSelection('monthly', 'monthly')} detail={latestMonth ? `${monthLabel(latestMonth.month)}` : 'No monthly data'} />
          <Metric label="Win rate" value={stats.winRate === null ? '—' : `${stats.winRate.toFixed(1)}%`} detail={`${stats.wins} wins · ${stats.losses} losses · ${stats.breakeven} breakeven`} selected={selectedCard === 'winRate'} onClick={metricSelection('winRate', 'outcomes')} />
          <Metric label="Profit factor" value={stats.profitFactor === null ? (stats.grossProfit > 0 ? '∞' : '—') : stats.profitFactor.toFixed(2)} detail="Gross profit ÷ loss" selected={selectedCard === 'profitFactor'} onClick={metricSelection('profitFactor', 'gross')} />
          <Metric label="Max drawdown" value={maxDrawdownText} tone="negative" detail="From P&amp;L peak" selected={selectedCard === 'drawdown'} onClick={metricSelection('drawdown', 'drawdown')} />
        </div>
        <div className={styles.explore}>
          <button aria-pressed={selectedGraph === 'averages'} onClick={metricSelection('averages','averages')}>Avg win / loss <span className={styles.positive}>{stats.averageWin === null ? '—' : money(stats.averageWin)}</span> / <span className={styles.negative}>{stats.averageLoss === null ? '—' : money(-stats.averageLoss)}</span></button>
          <button aria-pressed={selectedGraph === 'pair'} onClick={metricSelection('pair','pair')}>Compare pairs ↗</button>
        </div>
        {currency === 'PHP' && convertedTrades.length < filtered.length && <p className={styles.analyticsHint}>Entries without a valid stored USD/PHP rate are excluded from PHP analytics.</p>}
        {filtered.length === 0 ? <div className={styles.chartEmpty}>No journal entries match these filters.</div> : selectedGraph !== 'outcomes' && convertedTrades.length === 0 ? <div className={styles.chartEmpty}>Monetary analytics are unavailable because these entries have no valid stored conversion rates.</div> : (
          <div key={`${selectedGraph}-${currency}`} className={`${styles.analyticsGrid} ${styles.chartTransition}`}>
            {selectedGraph === 'equity' && <ChartPanel title="Cumulative P&amp;L">
              <ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.equityCurve}>
                <defs><linearGradient id="journalFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--link)" stopOpacity={0.24}/><stop offset="100%" stopColor="var(--link)" stopOpacity={0.01}/>
                </linearGradient></defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={tick} minTickGap={24} />
                <YAxis tickFormatter={amountAxis} width={58}/><Tooltip formatter={value => money(Number(value))} />
                <Area type="linear" dataKey="equity" name="Cumulative P&amp;L" stroke="var(--link)" fill="url(#journalFill)" strokeWidth={2} dot={{r:2}} />
              </AreaChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'monthly' && <ChartPanel title="Monthly Recorded P&amp;L">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tickFormatter={monthLabel} /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} labelFormatter={(value) => monthLabel(String(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.monthly.map((item) => <Cell key={item.month} fill={item.pnl > 0 ? 'var(--success)' : item.pnl < 0 ? 'var(--danger)' : 'var(--muted)'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'outcomes' && <ChartPanel title="Win / Loss / Breakeven" note={`${stats.totalTrades} recorded entries`}>
              {outcomes.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={outcomes} dataKey="value" nameKey="name" outerRadius="72%" label={({ name, value }) => `${name}: ${value}`}>{outcomes.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No outcomes to chart.</div>}
            </ChartPanel>}
            {selectedGraph === 'gross' && <ChartPanel title="Gross Winning vs. Losing P&amp;L" note="Profit factor divides gross wins by absolute gross losses.">
              {profitLoss.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={profitLoss}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} /><Bar dataKey="value" name="Gross P&amp;L">{profitLoss.map((item) => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No winning or losing entries in this range.</div>}
            </ChartPanel>}
            {selectedGraph === 'averages' && <ChartPanel title="Average Win vs. Average Loss" note="Risk-to-reward needs per-trade risk data.">
              {averages.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={averages}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis tickFormatter={(value: number) => amountAxis(Math.abs(value))} /><Tooltip formatter={(value) => money(Math.abs(Number(value)))} /><Bar dataKey="value" name="Average P&amp;L">{averages.map((item) => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No winning or losing entries in this range.</div>}
            </ChartPanel>}
            {selectedGraph === 'drawdown' && <ChartPanel title="Drawdown from P&amp;L Peak" note={`Drawdown is shown in ${currency}.`}>
              <ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.drawdowns}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} /><Area type="monotone" dataKey="drawdown" name="Drawdown" stroke="var(--danger)" fill="var(--blush)" /></AreaChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'pair' && <ChartPanel title="Performance by Pair">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.byPair} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" tickFormatter={amountAxis} /><YAxis type="category" dataKey="pair" width={85} /><Tooltip formatter={(value) => money(Number(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.byPair.map((item) => <Cell key={item.pair} fill={item.pnl >= 0 ? 'var(--success)' : 'var(--danger)'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>}
            <ChartPanel title="Daily net P&amp;L">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={days}>
                <CartesianGrid vertical={false} strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={tick} minTickGap={24}/>
                <YAxis tickFormatter={amountAxis} width={58}/><Tooltip formatter={value => money(Number(value))}/>
                <Bar dataKey="pnl" name="Daily P&amp;L" radius={[3,3,0,0]} maxBarSize={32}>
                  {days.map(d => <Cell key={d.date} fill={d.pnl < 0 ? 'var(--danger)' : 'var(--success)'}/>)}
                </Bar>
              </BarChart></ResponsiveContainer>
            </ChartPanel>
          </div>
        )}
        {filtered.length > 0 && <div className={styles.lower}>
          <section className={styles.panel}>
            <div className={styles.panelHead}><h3>Recent trades</h3><button onClick={() => openLog('all')}>View all ↗</button></div>
            <table><thead><tr><th>Date</th><th>Pair</th><th>Net P&amp;L</th></tr></thead>
              <tbody>{filtered.slice(-7).reverse().map(trade => {
                const amount = journalPnlInCurrency(trade,currency);
                return <tr key={trade.id}><td>{tick(trade.date.slice(0,10))}</td><td>{journalPairGroup(trade.pair)}</td>
                  <td className={trade.pnlUsd < 0 ? styles.negative : trade.pnlUsd > 0 ? styles.positive : undefined}>
                    <strong>{amount === null ? '—' : money(amount)}</strong></td></tr>;
              })}</tbody>
            </table>
          </section>
          <section className={styles.panel}>
            <div className={styles.panelHead}>
              <h3>P&amp;L calendar</h3>
              <div><button disabled={index <= 0} aria-label="Previous trading month" onClick={() => setCalendarMonth(stats.monthly[index-1].month)}>‹</button>
                <button onClick={() => openLog(month)}>{first.toLocaleDateString('en-US',{month:'short',year:'numeric'})}</button>
                <button disabled={index >= stats.monthly.length-1} aria-label="Next trading month" onClick={() => setCalendarMonth(stats.monthly[index+1].month)}>›</button></div>
            </div>
            <div className={styles.calendar}>
              {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => <span key={d}>{d}</span>)}
              {Array.from({length:first.getDay()},(_,i) => <i key={'pad'+i}/>)}
              {Array.from({length},(_,i) => {
                const date = month+'-'+String(i+1).padStart(2,'0');
                const amount = daily.get(date);
                if (amount === undefined) return <div key={date}>{i+1}</div>;
                return <button key={date} aria-pressed={activeDay === date} aria-label={date + ' ' + money(amount)}
                  onClick={() => setSelectedDay(date)} className={amount > 0 ? styles.up : amount < 0 ? styles.down : undefined}>
                  {i+1}<strong>{money(amount)}</strong>
                </button>;
              })}
            </div>
            {activeDay && <div className={styles.dayDetail} role="status">{tick(activeDay)} · {money(daily.get(activeDay)!)} · {dayCount} {dayCount === 1 ? 'trade' : 'trades'}</div>}
          </section>
        </div>}
      </>}
    </section>
  );
}
