import { journalPrices } from './journalPrices.js';
import * as decimal from 'decimal.js-light';
import { z } from 'zod';

// The package exposes a CommonJS constructor in Node and a default export in Vite.
const Decimal = decimal.Decimal ?? decimal.default;
const id = z.string().regex(/^[A-Za-z0-9_.:-]{1,96}$/);
const time = z.iso.datetime({ offset: true }).refine((v) => Date.parse(v) <= Date.now() + 60000);
const price = z.number().positive().max(1e12);
const label = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[^\r\n]+$/);
export const signalSchema = z
  .strictObject({
    signal: id,
    pair: z.string().regex(/^[A-Z0-9][A-Z0-9._/-]{1,29}$/),
    timeframe: z.string().regex(/^[1-9]\d{0,3}[smhdwMHDW]$/),
    direction: z.enum(['long', 'short']),
    at: time,
    stage: z.enum(['possible', 'developing', 'confirmed', 'stopper', 'invalidated']),
    closes: z.number().int().nonnegative().optional(),
    box: z
      .strictObject({ low: price, high: price })
      .refine((b) => b.low < b.high)
      .optional(),
    fib: z
      .record(z.string().regex(/^-?\d{1,4}(\.\d{1,8})?$/), price)
      .refine((f) => Object.keys(f).length <= 40)
      .optional(),
    momentum: label.optional(),
    wave: z.string().max(500).optional(),
    scannerNote: z.string().max(4000).optional(),
    wick: z.strictObject({ low: price, high: price }).optional(),
  })
  .refine((s) => {
    if (s.stage === 'possible') return !s.closes && !!s.scannerNote;
    if (s.stage === 'developing') return s.closes === 3;
    if (s.stage === 'confirmed') return s.closes === 4;
    if (s.stage === 'invalidated') return true;
    const level = s.fib?.['-1.5'];
    return !!level && !!s.wick && s.wick.low <= level && level <= s.wick.high;
  });

const tradeSchema = z
  .strictObject({
    entry: price,
    enteredAt: time,
    initialStop: price,
    currentStop: price,
    target: price,
    size: price,
    margin: price,
    leverage: price.nullish(),
    fees: z.number().nonnegative().max(1e8).optional(),
    status: z.enum(['Open', 'Closed']),
    exit: price.optional(),
    usdToPhp: price.max(999999).min(0.0001).optional(),
    rftAt: time.optional(),
    notes: z.string().max(3000).nullish(),
    screenshots: z
      .array(
        z
          .url({ protocol: /^https$/ })
          .max(1024)
          .refine((v) => {
            const u = new URL(v);
            return !u.username && !u.password;
          }),
      )
      .max(5).nullish(),
  })
  .refine(
    (t) =>
      (!t.rftAt || Date.parse(t.rftAt) >= Date.parse(t.enteredAt)) &&
      (t.status === 'Closed' ? !!t.exit && !!t.usdToPhp : !t.exit),
  );

export const commandSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('decide'), signal: id, decision: z.enum(['Watching', 'Skipped']) }),
  z.strictObject({
    action: z.literal('journal'), signal: id, date: z.iso.date(), prices: journalPrices,
    pnlUsd: z.number().min(-99999999.99).max(99999999.99).multipleOf(0.01),
    usdToPhp: price.max(999999).min(0.0001),
  }),
  z.strictObject({ action: z.literal('trade'), signal: id, trade: tradeSchema }),
  z.strictObject({
    action: z.literal('push'),
    subscription: z
      .strictObject({
        endpoint: z
          .url()
          .max(2048)
          .refine((v) => {
            const u = new URL(v);
            return (
              u.protocol === 'https:' &&
              !u.port &&
              !u.username &&
              !u.password &&
              ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
                u.hostname,
              )
            );
          }),
        expirationTime: z.number().nullish(),
        keys: z.strictObject({ auth: z.base64url().length(22), p256dh: z.base64url().length(87) }),
      })
      .nullable(),
  }),
]);

export type Signal = z.infer<typeof signalSchema>;
export type Trade = z.infer<typeof tradeSchema>;
export type Row = {
  signal: string;
  events: Signal[];
  decision: string | null;
  date: string | null;
  usd_to_php: string | null;
  trade: Record<'entry' | 'initialStop' | 'target', string | number | null> | null;
  pnl_usd: string | null;
};
export function calculate(t: Trade, direction: Signal['direction']) {
  const sign = direction === 'long' ? 1 : -1;
  const risk = new Decimal(t.entry).minus(t.initialStop).times(sign);
  const reward = new Decimal(t.target).minus(t.entry).times(sign);
  if (!risk.gt(0) || !reward.gt(0) || !Number.isFinite(reward.div(risk).toNumber())) return null;
  const pnl =
    t.exit === undefined
      ? null
      : new Decimal(t.exit)
          .minus(t.entry)
          .times(sign)
          .times(t.size)
          .minus(t.fees ?? 0)
          .toFixed(2, Decimal.ROUND_HALF_UP);
  if (pnl !== null && Math.abs(Number(pnl)) >= 1e8) return null;
  return { rr: reward.div(risk).toNumber(), pnl };
}
