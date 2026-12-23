"""Rebuild every result. Case notes from a live AI run are kept, never overwritten."""
import subprocess
import sys

import dashboard
import planted_errors
import risk_model
from bank import ROOT


def main():
    print("1. Testing the model on data it has not seen (about 30 seconds)")
    risk_model.main()
    if not (ROOT / "results" / "cases.json").exists():
        print("2. Preparing the 34 case notes in practice mode")
        subprocess.run([sys.executable, str(ROOT / "agent.py"), "--all"], check=True, stdout=subprocess.DEVNULL)
    else:
        print("2. Keeping the case notes already in results/cases.json")
    clean, total, rows = planted_errors.main()
    known = [r for r in rows if not r["known_gap"]]
    print(f"3. Fact checker: {clean} of {total} correct notes accepted, "
          f"{sum(r['caught'] for r in known)} of {sum(r['planted'] for r in known)} planted errors caught")
    dashboard.main()
    print("4. Open results/dashboard.html")


if __name__ == "__main__":
    main()
