"""Install only the two listener hooks into the reviewed Lightsail runner."""
from pathlib import Path
from hashlib import sha256
import shutil

folder = Path("code/strategies/cryogenesis/research")
runner = folder / "telegram_runner.py"
text = runner.read_text()
if sha256(runner.read_bytes()).hexdigest() != "6419486dad1834dbe1feecd685e7cdc15cb7bfa64ba9edd4756d734f891190b1":
    raise SystemExit("Runner changed. Review hooks before installing.")
text = text.replace("    journal.init(db)", """    journal.init(db)
    tradercal_live.start()""").replace("    message = alert.message()", """    message = alert.message()
    try:
        tradercal_live.enqueue(alert, message)
    except Exception as exc:
        print("TraderCal enqueue:", type(exc).__name__, flush=True)""")
text = text.replace("import argparse", "import argparse\nimport tradercal_live")
assert text.count("tradercal_live.") == 2
compile(text, str(runner), "exec")
src = Path(__file__).with_name("tradercal_live.py")
shutil.copyfile(src, folder / src.name)
tmp = runner.with_suffix(".new")
tmp.write_text(text)
tmp.replace(runner)
