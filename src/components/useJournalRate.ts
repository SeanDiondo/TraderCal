import { useEffect, useState } from 'react';

export const priceFields = [
  ['entryPrice', 'Entry Price', 'entry'],
  ['stopLoss', 'Stop Loss', 'initialStop'],
  ['takeProfit', 'Take Profit', 'target'],
] as const;

export function useJournalRate() {
  const [rate, setRate] = useState<number>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('https://api.exchangerate-api.com/v4/latest/USD', {
          credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const value = (await response.json()).rates?.PHP;
        if (!Number.isFinite(value) || value <= 0) throw Error();
        if (!controller.signal.aborted) setRate(Number(value.toFixed(4)));
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  return { rate, failed, retry() { setFailed(false); setAttempt(n => n + 1); } };
}
