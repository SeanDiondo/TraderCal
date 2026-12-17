# Cryogenesis

The private feed at /cryogenesis is shared across approved accounts. Each user owns their decisions, journal records and exports. Trading is manual. There is no exchange connection. Use Refresh for new signals. Notifications work independently of this page.

## Staging setup

1. Back up the database and review migration 0004. Run npm ci and npm run db:migrate with the staging DATABASE_URL. The new API uses pg transactions over PostgreSQL with the same URL as the Neon HTTP routes. Use a pooled TLS connection with certificate verification. Run migrations before rolling out the new handlers. Keep the new columns if rolling back and avoid running old journal writers against linked rows.
2. Set CRYO_USER_IDS to comma-separated existing numeric user IDs verified by the operator. Registration alone grants no access. An empty list denies all users. Use distinct random secrets for JWT_SECRET, CRON_SECRET and CRYO_ENGINE_SECRET. Use at least 32 random bytes for the engine secret. Keep them out of VITE variables. Set only TRADERCAL_URL (HTTPS site origin) and CRYO_ENGINE_SECRET on the engine.
3. For Telegram set CRYO_TELEGRAM_TOKEN and CRYO_TELEGRAM_CHAT_123 for approved user ID 123, replacing 123 with the actual ID. Verify chat ownership privately and have each recipient start the bot. For Web Push generate keys with the installed web-push CLI generate-vapid-keys command. Set VAPID_SUBJECT (mailto contact), VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY. Only the public key is sent to the browser. Select Enable push on a trusted device. One subscription per account, with Google FCM, Mozilla and Apple endpoints supported. Browser notifications use generic text. Telegram alerts still contain signal details. Explicitly disable push before sharing a device.
4. Run npm test and python -B -m unittest discover -s tests. In staging verify a complete sequence with a test account and devices. Check cryo_audit for delivery results and confirm actual receipt. The request commits the snapshot before sending. Delivery is best effort, with no background retry. A repeated event will not retry a failed transport. Configure ingress throttling for unauthenticated traffic at the host. Authenticated user requests are limited to 60 per minute, exports to 5 and engine writes to 240 across instances.

## Python integration

Put integrations on the Python path. Call the adapter from the engine loop with a MarketStructureEvent, a stable unique setup ID and ordered observations after structure confirmation.

```python
from tradercal import signals, publish

for event in signals(structure, setup_id, observations):
    receipt = publish(event)
    # Inspect receipt.get("delivery", []) for channel failures.
```

Provide ticker, timeframe (such as 1h), BULLISH or BEARISH structure_direction, and timezone-aware confirmed_at. Supply each eligible candle once in sequence with timezone-aware at, close, high, low and the strategy's breakout boundary. Supply consecutive bars without gaps, restarting after missing data. Mark forming updates closed=False with increasing observation times. Supply invalidated=True when the strategy invalidates. Replay from the start of the setup with unchanged observations or keep the generator running. After three closes beyond the boundary a failed fourth close emits invalidation. A confirmed setup checks subsequent wick ranges against the confirmation snapshot's -1.5 level. The engine must supply the actual logarithmic levels and any additional invalidation rules. Never attach later features to earlier bars.

Optional features on each observation are box (low and high), fib (string ratios mapped to price, including "-1.5"), momentum and wave. The bridge maps structure direction to long or short. It does not infer missing features or start the external strategy.

## API and research

POST /api/cryo-engine with Authorization Bearer engine secret and application/json. See src/server/cryoModel.ts for the strict contract. Send signal, pair, timeframe, direction, stage and at (ISO instant). Include closes 3 for developing and 4 for confirmed. Send stopper with wick and fib after confirmation, and invalidated for terminal events. Use a new ID for each setup. Identical signal/stage replays return duplicate. Conflicting versions return 409. The trusted engine verifies consecutive bars. The server validates thresholds and wick contact.

GET /api/cryogenesis and POST decisions, trades and push settings use the HttpOnly session cookie for the website. Select Taken to record the trade date in Philippine time, optional entry, stop loss and take profit prices, and realized USD P&L. The pair comes from the signal. The website captures the latest USD/PHP rate on first save and preserves it on edits. Journal links return to the signal to edit the same record. Older open trades appear in the journal once a realized P&L is saved.

Use ?export=csv or ?export=jsonl with the same authorization. Both contain one row per immutable event with separate latest decision and outcome fields. CSV encodes nested objects as JSON. Keep outcomes, decisions and later stages out of model inputs and group splits by signal. Exports include private notes and screenshot URLs. Exports omit preliminary stages and load confirmed setups and their subsequent events in memory. Restrict database roles, protect backups and monitor table growth.

## Lightsail live mirror

The Linux listener queues the same fresh setup messages sent to Telegram. TraderCal acknowledges possible and developing alerts without storing them or sending notifications. The dashboard lists only currently confirmed setups that the viewer has not saved to the realized journal. Zero P&L counts as saved. Older open trades remain visible until a realized P&L is entered. Linked trades remain accessible from the journal after later status changes. Each distinct market, timeframe, direction, close and alert label has its own stable ID. Open the page or press Refresh to read new alerts. Telegram remains the only Telegram sender for signed alerts. Telegram journal entries and personal breakeven reminders stay private to the bot.

The listener runs from its project root. The owner-only .tradercal-signing.pem file stays on Lightsail. The matching public key is pinned in src/server/cryo.ts. Rotate the public key there when replacing the signing key. Run python3 integrations/tradercal_live.py from the service root for a signed connectivity check without creating a signal. The outbox in data/tradercal-outbox.sqlite3 retries for up to 24 hours. Delivery timestamps on the site refer to candle time. No pre-installation alerts are imported.

integrations/install_tradercal.py expects the reviewed original listener checksum. Back up the runner before using it. Check the two hooks again whenever updating the scanner and retain only one listener process.

## Browser privacy

Login sets an HttpOnly, SameSite=Strict cookie scoped to /api. Production requires HTTPS. Existing browser sessions using local storage must sign in again. Logout clears the browser cookie. Signed tokens remain valid until expiry. Keep authorization headers, cookie headers, login bodies, webhook credentials and exports out of logs.

The regular feed omits skipped rows and raw scanner messages. Confirmed cards display the next-open reference, stops and targets explicitly listed by the scanner. Missing prices remain unavailable. Exports retain the complete private history. Authenticated browsers can inspect the data they receive.

## Database operations

- Apply migration 0005 once using `npm run db:migrate`. It adds four indexes without changing table data.
- Run `npm run db:health` for aggregate connection, storage, feed, news, audit age and index checks. Expect four indexes after migration. This command is read-only and can wake an idle database.
- Review Neon project Usage monthly for billed compute hours and storage. SQL connection counts are a point-in-time diagnostic only.
- Retain the append-only audit log. Review records older than 90 days and total audit size monthly before deciding on archival. The review threshold never deletes records. Never disable the audit or signal triggers for cleanup.
- Check production Backup & Restore before migrations. Confirm the recovery window and snapshot list. When testing recovery, use an isolated branch and verify journal counts and signal links before considering any production restore.
- Feed reads return up to 20 signals. Pass the URL-encoded next token as before for older signals or signal for a single journal link. Exports include full history. Journal reads return up to 250 entries and accept next as after. Continue until next is null for complete analytics and exports.
