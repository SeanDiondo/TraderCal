import type { Signal } from './cryoModel.js';

export type Plan = {
  entry?: string;
  stops: { label: string; price: string }[];
  targets: { label: string; price: string }[];
};

// Preserve the scanner's displayed precision. Never infer an entry from a box edge.
export function scannerPlan(note = ''): Plan {
  const plan: Plan = { stops: [], targets: [] };
  for (const line of note.split(/\r?\n/)) {
    const match = /^(Entry reference \(next open\)|Possible SL (edge|midpoint|opposite)|Possible TP (-\d+)) ((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:e[+-]?\d+)?)$/.exec(line.trim());
    if (!match) continue;
    const [, , stop, target, price] = match;
    const value = Number(price.replaceAll(',', ''));
    if (!Number.isFinite(value) || value <= 0) continue;
    if (stop) plan.stops.push({ label: stop, price });
    else if (target) plan.targets.push({ label: target, price });
    else plan.entry = price;
  }
  return plan;
}

export function displayEvent({ scannerNote, ...event }: Signal) {
  if (event.stage === 'confirmed') return { ...event, plan: scannerPlan(scannerNote) };
  if (event.stage === 'possible') {
    const reason = scannerNote?.includes('Steeper trendline broken') ? 'Steeper trendline broken'
      : scannerNote?.includes('Older box.') ? 'Watch for a newer retracement'
      : 'Awaiting confirmation';
    return { ...event, reason };
  }
  return event;
}
