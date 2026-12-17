import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateJournalAnalytics, filterJournalTrades, journalPairGroup, journalPnlInCurrency } from './journalAnalytics.ts';
import type { JournalTrade } from './journalAnalytics.ts';

const records: JournalTrade[] = [
  { id: '1', date: '2025-01-02', pair: 'EURUSD', pnlUsd: 100, usdToPhp: 56 },
  { id: '2', date: '2025-01-04', pair: 'EURUSD', pnlUsd: -30, usdToPhp: 56 },
  { id: '3', date: '2025-02-01', pair: 'GBPUSD', pnlUsd: 10, usdToPhp: 57 },
  { id: '4', date: '2025-02-02', pair: 'GBPUSD', pnlUsd: -100, usdToPhp: 57 },
  { id: '5', date: '2025-02-03', pair: 'EURUSD', pnlUsd: 0, usdToPhp: 57 },
];

test('calculates net P&L, wins, losses, breakeven, win rate, factor, and averages', () => {
  const result = calculateJournalAnalytics(records);
  assert.equal(result.netPnl, -20);
  assert.equal(result.totalTrades, 5);
  assert.equal(result.wins, 2);
  assert.equal(result.losses, 2);
  assert.equal(result.breakeven, 1);
  assert.equal(result.winRate, 40);
  assert.equal(result.grossProfit, 110);
  assert.equal(result.grossLoss, 130);
  assert.equal(result.profitFactor, 110 / 130);
  assert.equal(result.averageWin, 55);
  assert.equal(result.averageLoss, 65);
});

test('builds an ordered cumulative curve and calculates maximum drawdown', () => {
  const result = calculateJournalAnalytics([...records].reverse());
  assert.deepEqual(result.equityCurve.map((point) => point.equity), [100, 70, 80, -20, -20]);
  assert.deepEqual(result.drawdowns.map((point) => point.drawdown), [0, -30, -20, -120, -120]);
  assert.equal(result.maxDrawdown, -120);
});

test('aggregates monthly and per-pair net performance', () => {
  const result = calculateJournalAnalytics(records);
  assert.deepEqual(result.monthly, [{ month: '2025-01', pnl: 70 }, { month: '2025-02', pnl: -90 }]);
  assert.deepEqual(result.byPair, [{ pair: 'EURUSD', pnl: 70 }, { pair: 'GBPUSD', pnl: -90 }]);
});

test('filters by inclusive date range and pair and deduplicates record IDs', () => {
  const result = filterJournalTrades([...records, records[0]], { from: '2025-02-01', to: '2025-02-03' }, 'GBPUSD');
  assert.deepEqual(result.map((trade) => trade.id), ['3', '4']);
});

test('empty records do not invent zeros for unavailable win and risk metrics', () => {
  const result = calculateJournalAnalytics([]);
  assert.equal(result.totalTrades, 0);
  assert.equal(result.winRate, null);
  assert.equal(result.averageWin, null);
  assert.equal(result.averageLoss, null);
  assert.equal(result.averageRiskReward, null);
  assert.equal(result.profitFactor, null);
});

test('a profitable history with no losses has no finite profit factor', () => {
  const result = calculateJournalAnalytics([records[0]]);
  assert.equal(result.grossLoss, 0);
  assert.equal(result.profitFactor, null);
});

test('converts each record using its saved exchange rate without mutating source P&L', () => {
  const first = { ...records[0], usdToPhp: 50 };
  const second = { ...records[1], usdToPhp: 60 };
  assert.equal(journalPnlInCurrency(first, 'PHP'), 5000);
  assert.equal(journalPnlInCurrency(second, 'PHP'), -1800);
  assert.equal(journalPnlInCurrency(first, 'USD'), 100);
  assert.equal(journalPnlInCurrency(first, 'PHP'), 5000);
  assert.equal(first.pnlUsd, 100);
  assert.equal(calculateJournalAnalytics([first, second], (trade) => journalPnlInCurrency(trade, 'PHP') ?? 0).netPnl, 3200);
});

test('does not claim a PHP value when a record lacks a valid stored rate', () => {
  assert.equal(journalPnlInCurrency({ ...records[0], usdToPhp: 0 }, 'PHP'), null);
});

test('group USD and USDT quotes without losing trades or changing the recorded symbol', () => {
  const trades = ['XAU', 'XAUUSD', 'XAUUSDT', ' xau/usdt ', 'HBAR-USD', 'HBARUSDT'].map(
    (pair, index) => ({ ...records[0], pair, id: String(index + 1), pnlUsd: index - 1 }),
  );
  assert.deepEqual(calculateJournalAnalytics(trades).byPair, [
    { pair: 'HBAR', pnl: 7 }, { pair: 'XAU', pnl: 2 },
  ]);
  for (const alias of ['XAU', 'xauusd', 'XAU/USDT']) {
    const filtered = filterJournalTrades(trades, {}, alias);
    assert.equal(filtered.length, 4);
    assert.equal(filtered[2].pair, 'XAUUSDT');
    assert.equal(calculateJournalAnalytics(filtered).netPnl, 2);
  }
  assert.deepEqual(['EUR/USD', 'EURJPY', 'BTCUSDT', 'BTCDOMUSDT', 'AAVEUSDT', 'BTCETH'].map(journalPairGroup),
    ['EURUSD', 'EURJPY', 'BTC', 'BTCDOM', 'AAVE', 'BTCETH']);
});
