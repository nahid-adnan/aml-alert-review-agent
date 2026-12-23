"""Put the results into one offline HTML page."""
import csv
import json

from bank import ROOT, answer_key, database, fetch, queue
from risk_model import features


def table(out, name):
    with (out / f"{name}.csv").open(encoding="utf-8", newline="") as f:
        return [{k: int(v) if v.isdigit() else v for k, v in r.items()} for r in csv.DictReader(f)]


def main(out=ROOT / "results"):
    db, key = database(), answer_key()
    work = json.loads((out / "cases.json").read_text(encoding="utf-8"))
    ranks = {r["customer_id"]: r for r in table(out, "ranking")}
    largest = {q["customer_id"]: q["largest_cents"] for q in queue(db)}
    cases = []
    for c in work["cases"]:
        cid = c["customer_id"]
        who = fetch(db, "SELECT * FROM customers WHERE customer_id=?", cid)[0]
        used = {e["txn_id"] for e in c["note"]["evidence"]} if c["note"] else set()
        r = ranks[cid]
        cases.append({"id": cid, "type": who["segment"], "income": who["declared_monthly_cents"], "status": c["status"], "note": c["note"],
                      "steps": c["steps"], "largest": largest[cid], "points": r["points_rank"], "model": r["model_rank"], "facts": features(db, cid),
                      "real": key[cid]["needs_review"], "answer": key[cid]["story"],
                      "txns": [[t["txn_time"], t["kind"], t["amount_cents"], t["branch"], int(t["txn_id"] in used)] for t in
                               fetch(db, "SELECT * FROM transactions WHERE customer_id=? ORDER BY txn_time, txn_id", cid)]})
    data = {"reviewer": work["reviewer"], "live": work["live"], "cases": cases, "ranking": table(out, "ranking_test"),
            "hidden": table(out, "hidden_story_test"), "planted": table(out, "planted_errors"), "model": json.loads((out / "model.json").read_text(encoding="utf-8")),
            "types": dict(db.execute("SELECT segment, COUNT(*) FROM customers GROUP BY segment").fetchall()),
            "customers": db.execute("SELECT COUNT(*) FROM customers").fetchone()[0]}
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False).replace("</", "<\\/")
    page, style, script = ((ROOT / "web" / name).read_text(encoding="utf-8") for name in ("page.html", "style.css", "app.js"))
    page = page.replace("/*STYLE*/", style).replace("/*SCRIPT*/", script.replace("/*DATA*/ null", text))
    with (out / "dashboard.html").open("w", encoding="utf-8", newline="\n") as f:
        f.write(page)


if __name__ == "__main__":
    main()
