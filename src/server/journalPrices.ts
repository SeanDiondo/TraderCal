import { z } from 'zod';

// Keep decimal text intact, including small quotes and trailing zeros.
const price = z.union([z.string().trim(), z.number().positive().transform(String)])
  .nullish()
  .transform(value => value || null)
  .refine(value => value === null || (
    value.length <= 48 && /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
    && Number.isFinite(Number(value)) && Number(value) > 0
  ));

// Use the same trade keys as linked Cryogenesis records.
export const journalPrices = z.object({
  entryPrice: price,
  takeProfit: price,
  stopLoss: price,
}).transform(({ entryPrice, takeProfit, stopLoss }) =>
  entryPrice || takeProfit || stopLoss
    ? { entry: entryPrice, target: takeProfit, initialStop: stopLoss }
    : null
);
