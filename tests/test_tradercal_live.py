import json
import sqlite3
import tempfile
import unittest
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from integrations import tradercal_live as bridge


class LiveTests(unittest.TestCase):
    def test_retry_and_duplicate(self):
        alert = SimpleNamespace(symbol="EUR/USD", timeframe="1H", direction="BEARISH",
                                end=datetime.now(timezone.utc), label="POSSIBLE TRADE",
                                box=None, wave_note="")
        with tempfile.TemporaryDirectory() as folder, patch.object(bridge, "DB", Path(folder)/"queue"):
            bridge.enqueue(alert, "Watch only")
            bridge.enqueue(alert, "Watch only")
            with closing(sqlite3.connect(bridge.DB)) as db:
                self.assertTrue(bridge.drain(db, lambda body: {}))
                self.assertFalse(bridge.drain(db))
                rows = db.execute("SELECT body,tries FROM outbox").fetchall()
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0][1], 1)
                self.assertEqual(json.loads(rows[0][0])["stage"], "possible")
                db.execute("UPDATE outbox SET due=0")
                bridge.drain(db, lambda body: {"duplicate": True})
                self.assertFalse(bridge.drain(db))

    def test_confirmed(self):
        alert = SimpleNamespace(symbol="BTCUSDT", timeframe="15m", direction="BULLISH",
                                end=datetime.now(timezone.utc), label="TRADE SIGNAL",
                                box=SimpleNamespace(low=5, high=10, level=lambda d,r: 10*2**(-r)),
                                wave_note="Parent mixed", contexts=2, momentum=1)
        data = bridge.snapshot(alert, "test")
        self.assertEqual((data["stage"], data["closes"]), ("confirmed", 4))
        self.assertIn("-1.5", data["fib"])
        self.assertEqual(data["wave"], alert.wave_note)
