import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { calculateJournalAnalytics, filterJournalTrades } from '../utils/journalAnalytics';
import type { JournalTrade } from '../utils/journalAnalytics';
import styles from './styles/Journal.module.css';

type Range = 'today' | '7' | '30' | '90' | 'all' | 'custom';

const money = (value: number) => `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const localDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

function Metric({ label, value, detail, tone }: { label: string; value: string; detail?: string; tone?: 'positive' | 'negative' }) {
  return <div className={styles.metricCard}><span className={styles.metricLabel}>{label}</span><strong className={`${styles.metricValue} ${tone ? styles[tone] : ''}`}>{value}</strong>{detail && <span className={styles.metricDetail}>{detail}</span>}</div>;
}

function ChartPanel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return <section className={styles.analysisChart}><h3>{title}</h3>{note && <p>{note}</p>}<div className={styles.analysisChartBody}>{children}</div></section>;
}

export default function JournalAnalytics({ trades, loading, error }: { trades: JournalTrade[]; loading: boolean; error: string | null }) {
  const [range, setRange] = useState<Range>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [pair, setPair] = useState('');
  const today = localDate(new Date());
  const bounds = useMemo(() => {
    if (range === 'all') return {};
    if (range === 'custom') return { from: from || undefined, to: to || undefined };
    const start = new Date();
    start.setDate(start.getDate() - (range === 'today' ? 0 : Number(range) - 1));
    return { from: localDate(start), to: today };
  }, [range, from, to, today]);
  const pairs = [...new Set(trades.map((trade) => trade.pair.trim().toUpperCase()).filter(Boolean))].sort();
  const filtered = filterJournalTrades(trades, bounds, pair);
  const stats = calculateJournalAnalytics(filtered);
  const outcomes = [
    { name: 'Winning', value: stats.wins, color: '#16a34a' },
    { name: 'Losing', value: stats.losses, color: '#dc2626' },
    { name: 'Breakeven', value: stats.breakeven, color: '#94a3b8' },
  ].filter((item) => item.value > 0);
  const averages = [
    ...(stats.averageWin === null ? [] : [{ name: 'Average win', value: stats.averageWin, color: '#16a34a' }]),
    ...(stats.averageLoss === null ? [] : [{ name: 'Average loss', value: -stats.averageLoss, color: '#dc2626' }]),
  ];
  const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  const maxDrawdownText = stats.totalTrades ? money(stats.maxDrawdown) : '—';

  return (
    <section className={styles.analyticsSection} aria-label="Trading performance analytics">
      <div className={styles.analyticsHeader}>
        <div><h2 className={styles.monthsTitle}>Performance Analytics</h2><p className={styles.analyticsHint}>Recorded journal P&amp;L in USD. Open/closed status, trading costs, and account equity are not stored, so results use the entered P&amp;L values.</p></div>
        <div className={styles.filters}>
          <label>Date range<select value={range} onChange={(event) => setRange(event.target.value as Range)}>
            <option value="today">Today</option><option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="90">Last 90 Days</option><option value="all">All Time</option><option value="custom">Custom</option>
          </select></label>
          <label>Pair<select value={pair} onChange={(event) => setPair(event.target.value)}><option value="">All pairs</option>{pairs.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Direction<select value="unavailable" disabled><option value="unavailable">Not recorded</option></select></label>
          {range === 'custom' && <>
            <label>From<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
            <label>To<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
          </>}
        </div>
      </div>
      {loading ? <div className={styles.chartEmpty} role="status">Loading journal analytics…</div> : error ? <div className={styles.analyticsNotice} role="alert">{error} <button type="button" className={styles.retryButton} onClick={() => window.location.reload()}>Retry</button></div> : <>
        <div className={styles.metricGrid}>
          <Metric label="Total Recorded P&amp;L" value={stats.totalTrades ? money(stats.netPnl) : '—'} tone={stats.netPnl >= 0 ? 'positive' : 'negative'} />
          <Metric label="Win Rate" value={stats.winRate === null ? '—' : `${stats.winRate.toFixed(1)}%`} detail={`${stats.wins} wins · ${stats.losses} losses · ${stats.breakeven} breakeven`} />
          <Metric label="Profit Factor" value={stats.profitFactor === null ? (stats.grossProfit > 0 ? '∞' : '—') : stats.profitFactor.toFixed(2)} detail="Gross wins ÷ gross losses" />
          <Metric label="Journal Entries" value={String(stats.totalTrades)} detail="Realized status is not stored" />
          <Metric label="Average Win" value={stats.averageWin === null ? '—' : money(stats.averageWin)} tone="positive" />
          <Metric label="Average Loss" value={stats.averageLoss === null ? '—' : money(-stats.averageLoss)} tone="negative" />
          <Metric label="Maximum Drawdown" value={maxDrawdownText} tone="negative" detail="USD from realized P&amp;L peak" />
          <Metric label="Avg Risk-to-Reward" value="—" detail="Per-trade risk is not stored" />
        </div>
        {filtered.length === 0 ? <div className={styles.chartEmpty}>No journal entries match these filters.</div> : (
          <div className={styles.analyticsGrid}>
            <ChartPanel title="Cumulative Recorded P&amp;L" note="Starts at $0; no account starting balance or trade status is stored.">
              <ResponsiveContainer width="100%" height="100%"><LineChart data={stats.equityCurve}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} /><YAxis tickFormatter={(value: number) => `$${value}`} /><Tooltip formatter={(value) => money(Number(value))} labelFormatter={(value) => `Date: ${value}`} /><Line type="monotone" dataKey="equity" name="Cumulative P&amp;L" stroke="#2563eb" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Monthly Recorded P&amp;L">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tickFormatter={monthLabel} /><YAxis tickFormatter={(value: number) => `$${value}`} /><Tooltip formatter={(value) => money(Number(value))} labelFormatter={(value) => monthLabel(String(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.monthly.map((item) => <Cell key={item.month} fill={item.pnl > 0 ? '#16a34a' : item.pnl < 0 ? '#dc2626' : '#94a3b8'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Win / Loss / Breakeven" note={`${stats.totalTrades} recorded entries`}>
              {outcomes.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={outcomes} dataKey="value" nameKey="name" outerRadius="72%" label={({ name, value }) => `${name}: ${value}`}>{outcomes.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No outcomes to chart.</div>}
            </ChartPanel>
            <ChartPanel title="Drawdown from P&amp;L Peak" note="Absolute USD drawdown; percent requires account equity.">
              <ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.drawdowns}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} /><YAxis tickFormatter={(value: number) => `$${value}`} /><Tooltip formatter={(value) => money(Number(value))} /><Area type="monotone" dataKey="drawdown" name="Drawdown" stroke="#dc2626" fill="#fecaca" /></AreaChart></ResponsiveContainer>
            </ChartPanel>
            <ChartPanel title="Average Win vs. Average Loss" note="Risk-to-reward needs per-trade risk data.">
              {averages.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={averages}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis tickFormatter={(value: number) => `$${Math.abs(value)}`} /><Tooltip formatter={(value) => money(Math.abs(Number(value)))} /><Bar dataKey="value" name="Average P&amp;L">{averages.map((item) => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No winning or losing entries in this range.</div>}
            </ChartPanel>
            <ChartPanel title="Performance by Pair">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.byPair} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" tickFormatter={(value: number) => `$${value}`} /><YAxis type="category" dataKey="pair" width={85} /><Tooltip formatter={(value) => money(Number(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.byPair.map((item) => <Cell key={item.pair} fill={item.pnl >= 0 ? '#16a34a' : '#dc2626'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>
          </div>
        )}
      </>}
    </section>
  );
}
