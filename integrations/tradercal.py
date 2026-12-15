"""Bridge for Cryogenesis MarketStructureEvent and chronological engine candles."""
import json
import os
from datetime import timezone
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def publish(event):
    url = os.environ["TRADERCAL_URL"].rstrip("/") + "/api/cryo-engine"
    if urlsplit(url).scheme != "https":
        raise ValueError("Use HTTPS for TraderCal")
    request = Request(url, json.dumps(event, allow_nan=False).encode(), {
        "Authorization": "Bearer " + os.environ["CRYO_ENGINE_SECRET"],
        "Content-Type": "application/json",
    })
    with build_opener(NoRedirect).open(request, timeout=20) as response:
        return json.load(response)


def timestamp(value):
    if value.utcoffset() is None:
        raise ValueError("Supply timezone-aware timestamps")
    return value.astimezone(timezone.utc).isoformat(timespec="milliseconds")


def signals(structure, signal_id, candles):
    """Replay one setup from its first eligible bar. Each bar supplies features as known then."""
    direction = {"BULLISH": "long", "BEARISH": "short"}[structure.structure_direction]
    base = dict(signal=signal_id, pair=structure.ticker, timeframe=structure.timeframe,
                direction=direction)
    count = 0
    previous = structure.confirmed_at
    level = None
    touched = False
    for bar in candles:
        if bar["at"] <= previous:
            raise ValueError("Expected ordered bars after structure confirmation")
        previous = bar["at"]
        event = dict(base, at=timestamp(previous), **bar.get("features", {}))
        if bar.get("invalidated"):
            if count >= 3:
                yield dict(event, stage="invalidated")
            return
        if count == 4:
            if not touched and level is not None and bar["low"] <= level <= bar["high"]:
                touched = True
                yield dict(event, stage="stopper", fib={"-1.5": level},
                           wick={"low": bar["low"], "high": bar["high"]})
            continue
        if not bar.get("closed", True):
            continue
        beyond = (bar["close"] > bar["boundary"] if direction == "long"
                  else bar["close"] < bar["boundary"])
        if not beyond and count == 3:
            yield dict(event, stage="invalidated")
            return
        count = count + 1 if beyond else 0
        if count == 3:
            yield dict(event, stage="developing", closes=count)
        elif count == 4:
            level = event.get("fib", {}).get("-1.5")
            yield dict(event, stage="confirmed", closes=count)
