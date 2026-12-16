"""Mirror fresh scanner alerts. No Telegram credentials or account data."""
import base64
from contextlib import closing
from hashlib import sha256
from http.client import HTTPSConnection
import json
from pathlib import Path
import sqlite3
import subprocess
from threading import Thread
import time

ROOT = Path.cwd()
DB = ROOT / "data/tradercal-outbox.sqlite3"
KEY = ROOT / ".tradercal-signing.pem"


def snapshot(alert, message):
    confirmed = alert.label == "TRADE SIGNAL"
    stamp = alert.end.isoformat(timespec="milliseconds")
    identity = [alert.symbol, alert.timeframe, alert.direction, stamp, alert.label]
    event = dict(signal="live-" + sha256(json.dumps(identity).encode()).hexdigest()[:32],
                 at=stamp, pair=alert.symbol, timeframe=alert.timeframe,
                 direction={"BULLISH": "long", "BEARISH": "short"}[alert.direction],
                 stage="confirmed" if confirmed else "possible",
                 scannerNote=message)
    if confirmed:
        event["closes"] = 4
    if alert.box:
        event["box"] = dict(low=float(alert.box.low), high=float(alert.box.high))
        event["fib"] = {str(r): float(alert.box.level(alert.direction, r))
                        for r in (1, 0.5, 0, -0.25, -1.5, -3, -5)}
        event["momentum"] = f"{alert.momentum}/{alert.contexts} contexts"
    if alert.wave_note:
        event["wave"] = alert.wave_note[:500]
    return event


def publish(body):
    at = str(int(time.time()))
    signature = subprocess.run(
        ["openssl", "dgst", "-sha256", "-sign", str(KEY)],
        input=f"TraderCal.v1.{at}.{body}".encode(), capture_output=True, check=True,
        timeout=5).stdout
    auth = f"Scanner {at}." + base64.b64encode(signature).decode()
    with closing(HTTPSConnection("trader-cal.vercel.app", timeout=12)) as conn:
        conn.request("POST", "/api/cryo-engine", body.encode(),
                     {"Authorization": auth, "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"TraderCal HTTP {response.status}")
        return json.loads(response.read(8192))


def enqueue(alert, message):
    event = snapshot(alert, message)
    with closing(sqlite3.connect(DB, timeout=1)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS outbox(
            id TEXT PRIMARY KEY, body TEXT, due INTEGER, tries INTEGER, created INTEGER)""")
        db.execute("INSERT OR IGNORE INTO outbox VALUES(?,?,0,0,?)",
                   (event["signal"], json.dumps(event, allow_nan=False), int(time.time())))


def drain(db, send=publish):
    now = int(time.time())
    with db:
        db.execute("DELETE FROM outbox WHERE created < ?", (now - 86400,))
        row = db.execute("SELECT id,body,tries FROM outbox WHERE due<=? ORDER BY created LIMIT 1",
                         (now,)).fetchone()
    if not row:
        return False
    key, body, tries = row
    try:
        receipt = send(body)
        if not (receipt.get("accepted") or receipt.get("duplicate")):
            raise ValueError("Missing receipt")
    except Exception as exc:
        print("TraderCal retry:", type(exc).__name__, flush=True)
        with db:
            db.execute("UPDATE outbox SET tries=tries+1,due=? WHERE id=?",
                       (now + min(900, 10 * 2 ** min(tries, 7)), key))
    else:
        with db:
            db.execute("DELETE FROM outbox WHERE id=?", (key,))
    return True


def run():
    while True:
        try:
            if DB.exists():
                with closing(sqlite3.connect(DB)) as db:
                    if drain(db):
                        continue
        except Exception as exc:
            print("TraderCal queue:", type(exc).__name__, flush=True)
        time.sleep(5)


def start():
    Thread(target=run, daemon=True, name="tradercal").start()


if __name__ == "__main__":
    print(publish('{"probe":true}'))
