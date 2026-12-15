import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from integrations.tradercal import signals


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.start = datetime(2025, 1, 1, tzinfo=timezone.utc)
        self.setup = SimpleNamespace(ticker="BTCUSD", timeframe="1h",
                                     structure_direction="BULLISH", confirmed_at=self.start)

    def bars(self, closes):
        return [dict(at=self.start + timedelta(hours=i + 1), close=p, boundary=100,
                     high=112, low=101, features={"fib": {"-1.5": 110}})
                for i, p in enumerate(closes)]

    def test_thresholds_contact_and_invalidation(self):
        bars = self.bars([101, 100, 101, 101, 101, 101, 101, 101, 101])
        bars[-1]["invalidated"] = True
        result = list(signals(self.setup, "s1", bars))
        self.assertEqual([r["stage"] for r in result],
                         ["developing", "confirmed", "stopper", "invalidated"])
        self.assertTrue(result[0]["at"].startswith("2025-01-01T05:00"))

    def test_incomplete_bar_and_failed_fourth_close(self):
        self.setup.structure_direction = "BEARISH"
        bars = self.bars([99, 99, 99, 99, 101])
        bars[3]["closed"] = False
        self.assertEqual([r["stage"] for r in signals(self.setup, "s2", bars)],
                         ["developing", "invalidated"])
