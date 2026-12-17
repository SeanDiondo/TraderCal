export interface JournalTrade {
  id: string;
  date: string;
  pair: string;
  pnlUsd: number;
  usdToPhp: number;
}

export interface DateBounds {
  from?: string;
  to?: string;
}

export type JournalCurrency = 'USD' | 'PHP';

export function journalPnlInCurrency(trade: JournalTrade, currency: JournalCurrency): number | null {
  if (currency === 'USD') return Number.isFinite(trade.pnlUsd) ? trade.pnlUsd : null;
  if (!Number.isFinite(trade.pnlUsd) || !Number.isFinite(trade.usdToPhp) || trade.usdToPhp <= 0) return null;
  return trade.pnlUsd * trade.usdToPhp;
}

const dateKey = (value: string): string | null => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  if (!match || Number.isNaN(Date.parse(`${match[1]}T00:00:00Z`)) || new Date(`${match[1]}T00:00:00Z`).toISOString().slice(0, 10) !== match[1]) return null;
  return match[1];
};

const compareIds = (left: string, right: string) => {
  const leftNumber = Number(left);
  const rightNumber = Number(right);
  return Number.isFinite(leftNumber) && Number.isFinite(rightNumber)
    ? leftNumber - rightNumber
    : left.localeCompare(right);
};

// Keep currency crosses explicit. Group dollar-quoted assets by their full ticker.
const forexBases = new Set(['EUR', 'GBP', 'AUD', 'NZD', 'CAD', 'JPY', 'CHF', 'USD']);

export function journalPairGroup(raw: string): string {
  const symbol = raw.trim().toUpperCase();
  const match = /^([A-Z0-9]{2,})[\s/_-]*(USDT?)$/.exec(symbol);
  if (!match) return symbol;
  const base = match[1];
  return forexBases.has(base) ? base + 'USD' : base;
}

export function filterJournalTrades(
  trades: JournalTrade[],
  bounds: DateBounds,
  pair: string,
): JournalTrade[] {
  const selected = journalPairGroup(pair);
  const unique = new Map<string, JournalTrade>();
  for (const trade of trades) {
    if (!trade || !trade.id || !Number.isFinite(trade.pnlUsd)) continue;
    const date = dateKey(trade.date);
    if (!date || (bounds.from && date < bounds.from) || (bounds.to && date > bounds.to)) continue;
    if (selected && journalPairGroup(trade.pair) !== selected) continue;
    if (!unique.has(trade.id)) unique.set(trade.id, trade);
  }
  return [...unique.values()].sort((a, b) =>
    (dateKey(a.date) ?? '').localeCompare(dateKey(b.date) ?? '') || compareIds(a.id, b.id),
  );
}

export function calculateJournalAnalytics(
  trades: JournalTrade[],
  getPnl: (trade: JournalTrade) => number = (trade) => trade.pnlUsd,
) {
  const ordered = [...trades].sort((a, b) =>
    (dateKey(a.date) ?? '').localeCompare(dateKey(b.date) ?? '') || compareIds(a.id, b.id),
  );
  const winners = ordered.filter((trade) => getPnl(trade) > 0);
  const losers = ordered.filter((trade) => getPnl(trade) < 0);
  const breakeven = ordered.filter((trade) => getPnl(trade) === 0);
  const grossProfit = winners.reduce((sum, trade) => sum + getPnl(trade), 0);
  const grossLoss = Math.abs(losers.reduce((sum, trade) => sum + getPnl(trade), 0));
  const netPnl = ordered.reduce((sum, trade) => sum + getPnl(trade), 0);

  let cumulative = 0;
  let peak = 0;
  let maxDrawdown = 0;
  const equityCurve = ordered.map((trade) => {
    cumulative += getPnl(trade);
    peak = Math.max(peak, cumulative);
    const drawdown = cumulative - peak;
    maxDrawdown = Math.min(maxDrawdown, drawdown);
    return { date: dateKey(trade.date) ?? trade.date, equity: cumulative, drawdown };
  });

  const monthly = new Map<string, number>();
  const byPair = new Map<string, number>();
  for (const trade of ordered) {
    const date = dateKey(trade.date);
    if (!date) continue;
    const month = date.slice(0, 7);
    monthly.set(month, (monthly.get(month) ?? 0) + getPnl(trade));
    const asset = journalPairGroup(trade.pair) || 'Unknown';
    byPair.set(asset, (byPair.get(asset) ?? 0) + getPnl(trade));
  }

  return {
    totalTrades: ordered.length,
    netPnl,
    wins: winners.length,
    losses: losers.length,
    breakeven: breakeven.length,
    winRate: ordered.length ? (winners.length / ordered.length) * 100 : null,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss > 0 ? grossProfit / grossLoss : null,
    averageWin: winners.length ? grossProfit / winners.length : null,
    averageLoss: losers.length ? grossLoss / losers.length : null,
    // Risk-based metrics and percentage drawdown require fields the journal does not store.
    averageRiskReward: null as number | null,
    maxDrawdown,
    equityCurve,
    drawdowns: equityCurve.map(({ date, drawdown }) => ({ date, drawdown })),
    monthly: [...monthly].sort(([a], [b]) => a.localeCompare(b)).map(([month, pnl]) => ({ month, pnl })),
    byPair: [...byPair].sort(([, a], [, b]) => b - a).map(([pair, pnl]) => ({ pair, pnl })),
  };
}
