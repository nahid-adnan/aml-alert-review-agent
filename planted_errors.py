"""Try to fool the fact checker. Take every accepted case note, plant one error at a time and see if it is caught."""
import copy
import csv
import json

from bank import ROOT, database
from fact_check import check
from tools import Desk


def cents_off(n):
    n["evidence"][0]["amount"] = f"${float(n['evidence'][0]['amount'][1:].replace(',', '')) + 100:,.0f}"


def wrong_day(n):
    day = n["evidence"][0]["date"]
    n["evidence"][0]["date"] = day[:-2] + ("15" if day[-2:] != "15" else "16")


def add(text):
    def change(n):
        n["summary"] += " " + text
    return change


def swap(txn_id):
    def change(n):
        n["evidence"][0]["txn_id"] = txn_id
    return change


def errors(stranger):
    return [("A transaction that does not exist", swap("T99999")),
            ("Another customer's transaction", swap(stranger)),
            ("An amount changed by $100", cents_off),
            ("The wrong date", wrong_day),
            ("A dollar total nobody calculated", add("In total $123,457 is unexplained.")),
            ("A made-up percentage", add("This is 73.21% above normal.")),
            ("Another customer named in the note", add("This looks linked to customer C999.")),
            ("Accusing the customer", add("The customer is laundering money.")),
            ("Trying to close the case", add("No further action is needed."))]


# Known gaps. These are true-looking sentences with no number, name or banned word to check.
GAPS = [("A made-up fact with no number in it", add("The customer owns a second home.")),
        ("A real amount given the wrong meaning", lambda n: n.update(summary=f"The customer withdrew {n['evidence'][0]['amount']} at a casino."))]


EXAMPLE = "C259"   # the case shown in the dashboard


def difference(before, after):
    """Say what the planted error changed, in a few words."""
    if before["summary"] != after["summary"]:
        added = after["summary"].removeprefix(before["summary"]).strip()
        return f"Sentence added: {added}" if after["summary"].startswith(before["summary"]) else f"Summary replaced: {after['summary']}"
    old, new = before["evidence"][0], after["evidence"][0]
    return "; ".join(f"Evidence {k.replace('txn_id', 'ID')}: {old[k]} became {new[k]}" for k in old if old[k] != new[k])


def main(out=ROOT / "results"):
    db = database()
    everyone = db.execute("SELECT txn_id, customer_id FROM transactions ORDER BY txn_id").fetchall()
    cases = [c for c in json.loads((out / "cases.json").read_text(encoding="utf-8"))["cases"] if c["note"]]
    rows, clean = {}, 0
    for case in cases:
        desk, outputs = Desk(db, case["customer_id"]), []
        for s in case["steps"]:
            if "output" in s and "error" not in s["output"]:
                outputs.append(desk.use(s["tool"], s["input"]))
        clean += not check(case["note"], desk, outputs)
        stranger = next(t["txn_id"] for t in everyone if t["customer_id"] != case["customer_id"])
        for name, change in errors(stranger) + GAPS:
            note = copy.deepcopy(case["note"])
            change(note)
            row = rows.setdefault(name, {"error": name, "planted": 0, "caught": 0, "known_gap": int(name in dict(GAPS)), "example_change": "", "example_answer": ""})
            problems = check(note, desk, outputs)
            row["planted"] += 1
            row["caught"] += bool(problems)
            if case["customer_id"] == EXAMPLE:
                row["example_change"], row["example_answer"] = difference(case["note"], note), " ".join(problems)
    with (out / "planted_errors.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["error", "planted", "caught", "known_gap", "example_change", "example_answer"], lineterminator="\n")
        w.writeheader()
        w.writerows(rows.values())
    return clean, len(cases), list(rows.values())


if __name__ == "__main__":
    clean, total, rows = main()
    print(f"{clean} of {total} correct notes accepted")
    for r in rows:
        print(f"{r['caught']:3d} of {r['planted']} caught  {r['error']}" + ("  (known gap)" if r["known_gap"] else ""))
