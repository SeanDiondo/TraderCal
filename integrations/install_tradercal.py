"""Install only the two listener hooks into the reviewed Lightsail runner."""
from pathlib import Path
from hashlib import sha256
import shutil

folder = Path("code/strategies/cryogenesis/research")
runner = folder / "telegram_runner.py"
text = runner.read_text(encoding="utf8")
legacy = "import argparse\nimport tradercal_live"
if legacy in text:
    text = text.replace(legacy, "import argparse").replace(
        "    tradercal_live.start()\n", "").replace(
        """    try:
        tradercal_live.enqueue(alert, message)
    except Exception as exc:
        print("TraderCal enqueue:", type(exc).__name__, flush=True)
""", "")
if sha256(text.encode()).hexdigest() != "2fd3e24321aae779d73e0d0346a7f914d0ccc20739289697755489a16b15e4d2":
    raise SystemExit("Runner changed. Review hooks before installing.")
text = text.replace("    journal.init(db)", """    journal.init(db)
    if state and tradercal_live.KEY.exists():
        tradercal_live.start()""").replace("    message = alert.message()", """    message = alert.message()
    try:
        if tradercal_live.KEY.exists():
            tradercal_live.enqueue(alert, message)
    except Exception as exc:
        print("TraderCal enqueue:", type(exc).__name__, flush=True)""")
anchor = "from strategies.cryogenesis.research import windows_vault, journal"
text = text.replace(anchor, anchor + ", tradercal_live")
assert text.count("tradercal_live.") == 4
compile(text, str(runner), "exec")
src = Path(__file__).with_name("tradercal_live.py")
shutil.copyfile(src, folder / src.name)
tmp = runner.with_suffix(".new")
tmp.write_text(text, encoding="utf8")
tmp.replace(runner)
