"""Rank flagged customers with a model that can explain itself, then try to break it.

The model never sees the published customers during training. It learns from 20 other generated datasets
and is tested on 20 more. The hidden-story test removes one story from training to see what happens
when the model meets something new.
"""
import csv
import json
from datetime import datetime

import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from bank import CREDITS, ROOT, SETTINGS, answer_key, database, fetch, queue
from generate import build

TRAIN, TEST = range(1, 21), range(21, 41)

# Customer type is left out on purpose. Being a student or a retiree is not a warning sign.
FEATURES = {
    "credit_vs_income": "Biggest month of credits, compared with income",
    "payments_in_month": "Payments received in that month, not counting pay",
    "split_branches": "Branches used for cash deposits under $10,000",
    "cash_vs_expected": "Cash compared with what the bank was told to expect",
    "times_passed_on": "Times a large transfer was sent straight on",
    "parts_sent": "Payments used to send the money on",
    "quiet_days": "Days of silence before a large credit",
    "cash_out_after": "Share of the largest credit withdrawn as cash",
}


def when(text):
    return datetime.strptime(text, "%Y-%m-%d %H:%M")


def features(db, cid):
    """Turn one customer's six months into eight numbers."""
    income = fetch(db, "SELECT declared_monthly_cents AS c FROM customers WHERE customer_id=?", cid)[0]["c"]
    txns = fetch(db, "SELECT * FROM transactions WHERE customer_id=? ORDER BY txn_time, txn_id", cid)
    out = dict.fromkeys(FEATURES, 0)

    months = {}
    for t in txns:
        if t["kind"] in CREDITS:
            months.setdefault(t["txn_time"][:7], []).append(t)
    top = max(months.values(), key=lambda m: sum(t["amount_cents"] for t in m))
    out["credit_vs_income"] = sum(t["amount_cents"] for t in top) / income
    out["payments_in_month"] = sum(t["kind"] in ("transfer_in", "cash_deposit") for t in top)

    split = fetch(db, "SELECT * FROM split_alerts WHERE customer_id=? ORDER BY total_cents DESC, window_end LIMIT 1", cid)
    if split:
        s = split[0]
        floor = income * SETTINGS["window_days"] / 30 * 0.1   # avoids dividing by an expected cash of zero
        out.update(split_branches=s["branches"], cash_vs_expected=s["total_cents"] / max(s["expected_cents"], floor))

    passed = fetch(db, "SELECT * FROM pass_through_alerts WHERE customer_id=? ORDER BY amount_cents DESC", cid)
    if passed:
        start = when(passed[0]["txn_time"])
        out["times_passed_on"] = len(passed)
        out["parts_sent"] = sum(t["kind"] == "transfer_out" and
                                0 <= (when(t["txn_time"]) - start).total_seconds() <= SETTINGS["pass_hours"] * 3600 for t in txns)

    out["quiet_days"] = fetch(db, "SELECT MAX(quiet_days) AS d FROM quiet_alerts WHERE customer_id=?", cid)[0]["d"] or 0
    big = max((t for t in txns if t["kind"] in ("transfer_in", "cash_deposit")), key=lambda t: t["amount_cents"])
    cash_out = sum(t["amount_cents"] for t in txns if t["kind"] == "cash_withdrawal"
                   and 0 <= (when(t["txn_time"]) - when(big["txn_time"])).days <= 30)
    out["cash_out_after"] = min(1.0, cash_out / big["amount_cents"])
    return [float(v) for v in out.values()]


def dataset(seed=None):
    """The flagged customers of one dataset. No seed means the published one."""
    if seed is None:
        db, answers = database(), {k: (v["pattern"], v["needs_review"]) for k, v in answer_key().items()}
    else:
        customers, transactions, key = build(seed)
        db, answers = database((customers, transactions)), {a[0]: (a[1], a[2]) for a in key}
    rows = queue(db)
    story = [answers.get(r["customer_id"], ("Ordinary customer", 0)) for r in rows]
    return {"ids": [r["customer_id"] for r in rows], "x": np.array([features(db, r["customer_id"]) for r in rows]),
            "y": np.array([s[1] for s in story]), "story": np.array([s[0] for s in story]),
            # Points first, then the largest amount: the order used in the first project.
            "points": np.array([r["points"] + r["largest_cents"] / 1e10 for r in rows])}


def logistic():
    return make_pipeline(StandardScaler(), LogisticRegression(max_iter=5000))


def forest():
    return RandomForestClassifier(300, min_samples_leaf=5, random_state=0, n_jobs=1)


def stack(sets, name):
    return np.concatenate([d[name] for d in sets])


def first_ten(sets, scores):
    """Of the first 10 customers a person opens in each dataset, how many needed the review?"""
    return float(np.mean([d["y"][np.argsort(-s, kind="stable")[:10]].sum() for d, s in zip(sets, scores)]))


def right(model, x, y):
    """Correct when a customer who needs a review scores 0.5 or more, and an honest one scores less."""
    return int(((model.predict_proba(x)[:, 1] >= 0.5) == y).sum())


def explain(model, x):
    """How far each number pushed this customer's score up or down, compared with the average flagged customer."""
    return model[-1].coef_[0] * model[0].transform(x.reshape(1, -1))[0]


def save(path, rows):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, rows[0], lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def main(out=ROOT / "results"):
    train, test, published = [dataset(s) for s in TRAIN], [dataset(s) for s in TEST], dataset()
    x, y, story = stack(train, "x"), stack(train, "y"), stack(train, "story")
    xt, yt, story_t = stack(test, "x"), stack(test, "y"), stack(test, "story")
    model, trees = logistic().fit(x, y), forest().fit(x, y)

    ranking = [("Points only", [d["points"] for d in test]),
               ("Random forest", [trees.predict_proba(d["x"])[:, 1] for d in test]),
               ("Logistic regression (chosen)", [model.predict_proba(d["x"])[:, 1] for d in test])]
    save(out / "ranking_test.csv", [
        {"method": name, "first_10_needing_review": f"{first_ten(test, s):.2f}",
         "auc": f"{np.mean([roc_auc_score(d['y'], v) for d, v in zip(test, s)]):.3f}",
         "datasets": len(test), "customers": len(yt)} for name, s in ranking])

    hidden = []
    for name in sorted(set(story_t)):
        keep, here = story != name, story_t == name
        row = {"story": name, "needs_review": int(yt[here][0]), "customers": int(here.sum()),
               "right_when_seen": right(model, xt[here], yt[here]),
               "right_when_hidden": right(logistic().fit(x[keep], y[keep]), xt[here], yt[here]),
               "forest_right_when_hidden": right(forest().fit(x[keep], y[keep]), xt[here], yt[here])}
        hidden.append(row)
    save(out / "hidden_story_test.csv", sorted(hidden, key=lambda r: (r["right_when_hidden"] / r["customers"], r["story"])))

    score = model.predict_proba(published["x"])[:, 1]
    place = {cid: i for i, cid in enumerate((published["ids"][i] for i in np.argsort(-score, kind="stable")), 1)}
    rows, reasons = [], []
    for i, cid in enumerate(published["ids"]):
        push = explain(model, published["x"][i])
        # The base and the eight pushes add up to the model's score, before it is squeezed to between 0 and 1.
        reasons.append({"customer_id": cid, "base": f"{model[-1].intercept_[0]:.4f}", **{f: f"{p:.4f}" for f, p in zip(FEATURES, push)}})
        up, down = int(np.argmax(push)), int(np.argmin(push))
        rows.append({"customer_id": cid, "points_rank": i + 1, "model_rank": place[cid], "model_score": f"{score[i]:.3f}",
                     "pushed_up_by": list(FEATURES.values())[up], "pushed_down_by": list(FEATURES.values())[down]})
    save(out / "reasons.csv", reasons)
    # The whole model fits in a small file, so the dashboard can run it when you change the facts.
    with (out / "model.json").open("w", encoding="utf-8", newline="\n") as f:
        json.dump({"intercept": model[-1].intercept_[0], "measures": [
            {"name": n, "label": FEATURES[n], "mean": m, "scale": s, "weight": w}
            for n, m, s, w in zip(FEATURES, model[0].mean_, model[0].scale_, model[-1].coef_[0])]}, f, indent=1)
        f.write("\n")
    save(out / "ranking.csv", sorted(rows, key=lambda r: r["model_rank"]))
    return rows


if __name__ == "__main__":
    main()
    for name in ("ranking_test", "hidden_story_test"):
        print((ROOT / "results" / f"{name}.csv").read_text(encoding="utf-8"))
