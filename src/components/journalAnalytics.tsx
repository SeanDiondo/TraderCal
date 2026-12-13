import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { calculateJournalAnalytics, filterJournalTrades, journalPnlInCurrency } from '../utils/journalAnalytics';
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

export default function JournalAnalytics({ trades, loading, error, currency, onCurrencyChange }: { trades: JournalTrade[]; loading: boolean; error: string | null; currency: JournalCurrency; onCurrencyChange: (currency: JournalCurrency) => void }) {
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
  const pairs = [...new Set(trades.map((trade) => trade.pair.trim().toUpperCase()).filter(Boolean))].sort();
  const filtered = filterJournalTrades(trades, bounds, pair);
  const convertedTrades = currency === 'PHP' ? filtered.filter((trade) => journalPnlInCurrency(trade, currency) !== null) : filtered;
  const outcomesStats = calculateJournalAnalytics(filtered);
  const monetaryStats = calculateJournalAnalytics(convertedTrades, (trade) => journalPnlInCurrency(trade, currency) ?? 0);
  const stats = { ...monetaryStats, totalTrades: filtered.length, wins: outcomesStats.wins, losses: outcomesStats.losses, breakeven: outcomesStats.breakeven, winRate: outcomesStats.winRate };
  const outcomes = [
    { name: 'Winning', value: outcomesStats.wins, color: '#16a34a' },
    { name: 'Losing', value: outcomesStats.losses, color: '#dc2626' },
    { name: 'Breakeven', value: outcomesStats.breakeven, color: '#94a3b8' },
  ].filter((item) => item.value > 0);
  const averages = [
    ...(stats.averageWin === null ? [] : [{ name: 'Average win', value: stats.averageWin, color: '#16a34a' }]),
    ...(stats.averageLoss === null ? [] : [{ name: 'Average loss', value: -stats.averageLoss, color: '#dc2626' }]),
  ];
  const profitLoss = [
    { name: 'Gross wins', value: stats.grossProfit, color: '#16a34a' },
    { name: 'Gross losses', value: -stats.grossLoss, color: '#dc2626' },
  ].filter((item) => item.value !== 0);
  const amountAxis = (value: number) => currency === 'USD' ? `$${value}` : `₱${value}`;
  const metricSelection = (card: string, graph: SelectedGraph) => () => {
    setSelectedCard(card);
    setSelectedGraph(graph);
  };
  const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
  const maxDrawdownText = convertedTrades.length ? money(stats.maxDrawdown) : '—';
  const latestMonth = stats.monthly.at(-1);

  return (
    <section className={styles.analyticsSection} aria-label="Trading performance analytics">
      <div className={styles.analyticsHeader}>
        <div><h2 className={styles.monthsTitle}>Performance Analytics</h2><p className={styles.analyticsHint}>Recorded journal P&amp;L in USD. Open/closed status, trading costs, and account equity are not stored, so results use the entered P&amp;L values.</p></div>
        <div className={styles.filters}>
          <label>Date range<select value={range} onChange={(event) => setRange(event.target.value as Range)}>
            <option value="today">Today</option><option value="7">Last 7 Days</option><option value="30">Last 30 Days</option><option value="90">Last 90 Days</option><option value="all">All Time</option><option value="custom">Custom</option>
          </select></label>
          <label>Pair<select value={pair} onChange={(event) => setPair(event.target.value)}><option value="">All pairs</option>{pairs.map((value) => <option key={value}>{value}</option>)}</select></label>
          <label>Currency<span className={styles.currencyToggle} role="group" aria-label="P&amp;L display currency"><button type="button" aria-pressed={currency === 'USD'} className={currency === 'USD' ? styles.currencyActive : ''} onClick={() => onCurrencyChange('USD')}>USD</button><button type="button" aria-pressed={currency === 'PHP'} className={currency === 'PHP' ? styles.currencyActive : ''} onClick={() => onCurrencyChange('PHP')}>PHP</button></span></label>
          <label>Direction<select value="unavailable" disabled><option value="unavailable">Not recorded</option></select></label>
          {range === 'custom' && <>
            <label>From<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
            <label>To<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></label>
          </>}
        </div>
      </div>
      {loading ? <div className={styles.chartEmpty} role="status">Loading journal analytics…</div> : error ? <div className={styles.analyticsNotice} role="alert">{error} <button type="button" className={styles.retryButton} onClick={() => window.location.reload()}>Retry</button></div> : <>
        <div className={styles.metricGrid}>
          <Metric label="Total Recorded P&amp;L" value={convertedTrades.length ? money(stats.netPnl) : '—'} tone={stats.netPnl >= 0 ? 'positive' : 'negative'} selected={selectedCard === 'pnl'} onClick={metricSelection('pnl', 'equity')} detail="Select to view cumulative P&amp;L" />
          <Metric label="Monthly P&amp;L" value={latestMonth ? money(latestMonth.pnl) : '—'} tone={latestMonth && latestMonth.pnl >= 0 ? 'positive' : 'negative'} selected={selectedCard === 'monthly'} onClick={metricSelection('monthly', 'monthly')} detail={latestMonth ? `Latest month: ${monthLabel(latestMonth.month)}` : 'No monthly data'} />
          <Metric label="Win Rate" value={stats.winRate === null ? '—' : `${stats.winRate.toFixed(1)}%`} detail={`${stats.wins} wins · ${stats.losses} losses · ${stats.breakeven} breakeven`} selected={selectedCard === 'winRate'} onClick={metricSelection('winRate', 'outcomes')} />
          <Metric label="Profit Factor" value={stats.profitFactor === null ? (stats.grossProfit > 0 ? '∞' : '—') : stats.profitFactor.toFixed(2)} detail="Gross wins ÷ gross losses" selected={selectedCard === 'profitFactor'} onClick={metricSelection('profitFactor', 'gross')} />
          <Metric label="Journal Entries" value={String(stats.totalTrades)} detail="Select to inspect outcomes" selected={selectedCard === 'trades'} onClick={metricSelection('trades', 'outcomes')} />
          <Metric label="Average Win" value={stats.averageWin === null ? '—' : money(stats.averageWin)} tone="positive" selected={selectedCard === 'averageWin'} onClick={metricSelection('averageWin', 'averages')} />
          <Metric label="Average Loss" value={stats.averageLoss === null ? '—' : money(-stats.averageLoss)} tone="negative" selected={selectedCard === 'averageLoss'} onClick={metricSelection('averageLoss', 'averages')} />
          <Metric label="Maximum Drawdown" value={maxDrawdownText} tone="negative" detail={`From ${currency} P&amp;L peak`} selected={selectedCard === 'drawdown'} onClick={metricSelection('drawdown', 'drawdown')} />
          <Metric label="Avg Risk-to-Reward" value="—" detail="Per-trade risk is not stored" disabled />
          <Metric label="Performance by Pair" value={String(stats.byPair.length)} detail="Select to compare pairs" selected={selectedCard === 'pair'} onClick={metricSelection('pair', 'pair')} />
        </div>
        {currency === 'PHP' && convertedTrades.length < filtered.length && <p className={styles.analyticsHint}>Entries without a valid stored USD/PHP rate are excluded from PHP analytics.</p>}
        {filtered.length === 0 ? <div className={styles.chartEmpty}>No journal entries match these filters.</div> : selectedGraph !== 'outcomes' && convertedTrades.length === 0 ? <div className={styles.chartEmpty}>Monetary analytics are unavailable because these entries have no valid stored conversion rates.</div> : (
          <div key={`${selectedGraph}-${currency}`} className={`${styles.analyticsGrid} ${styles.chartTransition}`}>
            {selectedGraph === 'equity' && <ChartPanel title="Cumulative Recorded P&amp;L" note={`Starts at ${currency} 0; no account starting balance or trade status is stored.`}>
              <ResponsiveContainer width="100%" height="100%"><LineChart data={stats.equityCurve}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} labelFormatter={(value) => `Date: ${value}`} /><Line type="monotone" dataKey="equity" name="Cumulative P&amp;L" stroke="#2563eb" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'monthly' && <ChartPanel title="Monthly Recorded P&amp;L">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.monthly}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="month" tickFormatter={monthLabel} /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} labelFormatter={(value) => monthLabel(String(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.monthly.map((item) => <Cell key={item.month} fill={item.pnl > 0 ? '#16a34a' : item.pnl < 0 ? '#dc2626' : '#94a3b8'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'outcomes' && <ChartPanel title="Win / Loss / Breakeven" note={`${stats.totalTrades} recorded entries`}>
              {outcomes.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={outcomes} dataKey="value" nameKey="name" outerRadius="72%" label={({ name, value }) => `${name}: ${value}`}>{outcomes.map((item) => <Cell key={item.name} fill={item.color} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No outcomes to chart.</div>}
            </ChartPanel>}
            {selectedGraph === 'gross' && <ChartPanel title="Gross Winning vs. Losing P&amp;L" note="Used by Profit Factor: gross wins divided by absolute gross losses.">
              {profitLoss.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={profitLoss}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} /><Bar dataKey="value" name="Gross P&amp;L">{profitLoss.map((item) => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No winning or losing entries in this range.</div>}
            </ChartPanel>}
            {selectedGraph === 'averages' && <ChartPanel title="Average Win vs. Average Loss" note="Risk-to-reward needs per-trade risk data.">
              {averages.length ? <ResponsiveContainer width="100%" height="100%"><BarChart data={averages}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis tickFormatter={(value: number) => amountAxis(Math.abs(value))} /><Tooltip formatter={(value) => money(Math.abs(Number(value)))} /><Bar dataKey="value" name="Average P&amp;L">{averages.map((item) => <Cell key={item.name} fill={item.color} />)}</Bar></BarChart></ResponsiveContainer> : <div className={styles.chartEmpty}>No winning or losing entries in this range.</div>}
            </ChartPanel>}
            {selectedGraph === 'drawdown' && <ChartPanel title="Drawdown from P&amp;L Peak" note={`Absolute ${currency} drawdown; percentage requires account equity.`}>
              <ResponsiveContainer width="100%" height="100%"><AreaChart data={stats.drawdowns}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="date" tickFormatter={(value: string) => value.slice(5)} /><YAxis tickFormatter={amountAxis} /><Tooltip formatter={(value) => money(Number(value))} /><Area type="monotone" dataKey="drawdown" name="Drawdown" stroke="#dc2626" fill="#fecaca" /></AreaChart></ResponsiveContainer>
            </ChartPanel>}
            {selectedGraph === 'pair' && <ChartPanel title="Performance by Pair">
              <ResponsiveContainer width="100%" height="100%"><BarChart data={stats.byPair} layout="vertical"><CartesianGrid strokeDasharray="3 3" /><XAxis type="number" tickFormatter={amountAxis} /><YAxis type="category" dataKey="pair" width={85} /><Tooltip formatter={(value) => money(Number(value))} /><Bar dataKey="pnl" name="Net P&amp;L">{stats.byPair.map((item) => <Cell key={item.pair} fill={item.pnl >= 0 ? '#16a34a' : '#dc2626'} />)}</Bar></BarChart></ResponsiveContainer>
            </ChartPanel>}
          </div>
        )}
      </>}
    </section>
  );
}
