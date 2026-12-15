import type { JournalTrade } from './journalAnalytics';

export type JournalEntry = JournalTrade & {
  signalId?: string | null;
  entryPrice: string | null;
  takeProfit: string | null;
  stopLoss: string | null;
};

function csvText(value: string) {
  const safe = /^[=+@-]/.test(value.trimStart()) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export function journalCsv(entries: JournalEntry[]) {
  const rows = [...entries].sort((a, b) => a.date.localeCompare(b.date)).map(t => [
    t.id, csvText(t.date), csvText(t.pair), t.entryPrice, t.takeProfit, t.stopLoss,
    t.pnlUsd.toFixed(2), t.usdToPhp.toFixed(4), (t.pnlUsd * t.usdToPhp).toFixed(2),
    csvText(t.signalId ?? ''),
  ].join(','));
  return [
    'Trade ID,Date,Pair,Entry Price,Take Profit,Stop Loss,PnL USD,USD/PHP,PnL PHP,Signal ID',
    ...rows,
  ].join('\r\n') + '\r\n';
}

export function downloadJournal(entries: JournalEntry[], month: string) {
  const blob = new Blob(['\uFEFF', journalCsv(entries)], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `TraderCal-${month === 'all' ? 'all-time' : month}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
