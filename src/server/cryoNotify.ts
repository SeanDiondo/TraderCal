import * as webpush from 'web-push';
import type { Signal } from './cryoModel.js';

const messages = {
  possible: 'Possible trade · Watch only',
  developing: 'Developing · 3 consecutive breakout closes',
  confirmed: 'Confirmed · 4 consecutive breakout closes',
  stopper: 'Market Stopper (−1.5) wick contact · Move your stop-loss to breakeven manually.',
  invalidated: 'Setup invalidated',
};
export function publicKey() {
  return process.env.VAPID_PRIVATE_KEY && process.env.VAPID_SUBJECT
    ? process.env.VAPID_PUBLIC_KEY
    : undefined;
}
export async function deliver(
  event: Signal,
  owner: number,
  subscription?: webpush.PushSubscription,
  sendPush = webpush.sendNotification,
  skipTelegram = false,
) {
  const text = [event.pair, event.timeframe, event.direction, messages[event.stage], event.at].join(' · ');
  const jobs: Record<string, () => Promise<unknown>> = {};
  const chat = process.env['CRYO_TELEGRAM_CHAT_' + owner];
  const token = process.env.CRYO_TELEGRAM_TOKEN;
  if (!skipTelegram && chat && token)
    jobs.telegram = async () => {
      const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        body: JSON.stringify({ chat_id: chat, text }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok || !(await res.json()).ok) throw Error('Rejected');
    };
  const key = publicKey();
  if (subscription && key)
    jobs.push = () =>
      sendPush(subscription, JSON.stringify({ text: 'A private signal update is available. Open TraderCal to review.' }), {
        TTL: 300,
        timeout: 5000,
        vapidDetails: {
          subject: process.env.VAPID_SUBJECT!,
          publicKey: key,
          privateKey: process.env.VAPID_PRIVATE_KEY!,
        },
      });
  return Promise.all(
    Object.entries(jobs).map(async ([channel, send]) => {
      try {
        await send();
        return channel + '.sent';
      } catch {
        return channel + '.failed';
      }
    }),
  );
}
