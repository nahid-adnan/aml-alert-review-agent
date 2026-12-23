"""The read-only tools the agent can use.

A Desk is opened for one customer, so the agent cannot look anyone else up. It has no tool that can
change data, contact a customer or close a case. It also never sees the answer key or the model's score.
"""
from datetime import date, datetime, timedelta

from bank import CREDITS, SETTINGS, fetch

KINDS = ["salary", "pension", "transfer_in", "cash_deposit", "transfer_out", "cash_withdrawal", "card_purchase"]
CHOICES = ["Look closer", "Ask for documents", "Likely explained"]


def money(cents):
    return f"${cents / 100:,.0f}"


def share(part, whole):
    return f"{100 * part / whole:.0f}%"


def tool(name, description, properties=None, required=()):
    return {"name": name, "description": description,
            "input_schema": {"type": "object", "properties": properties or {}, "required": list(required), "additionalProperties": False}}


DATE = {"type": "string", "description": "A date as YYYY-MM-DD"}
TOOLS = [
    tool("read_alert", "Read why this customer was flagged: each check that raised an alert, how often, and the dates and amounts behind the "
         "strongest example. Start here. An alert is a reason to look. It is not proof."),
    tool("read_profile", "Read what the customer told the bank when the account opened: customer type, monthly income and expected cash. "
         "Use it to judge what is normal for this customer, not only what is large."),
    tool("usual_months", "See money in and money out for each month, with the number of payments received. Use it to see whether the alert "
         "is a one-off or part of the customer's normal pattern."),
    tool("list_transactions", "List this customer's transactions between two dates, largest first, up to 25 rows. Each row has the transaction ID needed as "
         "evidence. Filter by kind or minimum amount to keep the list short.",
         {"start": DATE, "end": DATE, "kinds": {"type": "array", "items": {"type": "string", "enum": KINDS}},
          "minimum_dollars": {"type": "number"}}, ["start", "end"]),
    tool("follow_money", "Follow one payment the customer received. Shows the transfers and cash that left the account afterwards, and what share "
         "of the payment they add up to. Use it for large credits.",
         {"txn_id": {"type": "string"}, "days": {"type": "integer", "minimum": 1, "maximum": 30}}, ["txn_id", "days"]),
    tool("compare_with_similar", "Compare this customer's biggest month of money in and total cash deposits with other customers of the same type. "
         "Returns counts only, never another customer's details."),
    tool("submit_note", "Hand the finished case note to a person. Every transaction, date, dollar amount and percentage is checked against what the tools returned. "
         "If something is wrong, the errors come back and the note must be corrected. This does not close the case. A person decides.",
         {"recommendation": {"type": "string", "enum": CHOICES,
                             "description": "Look closer: the pattern needs a senior analyst. Ask for documents: one document could settle it. "
                                            "Likely explained: the activity has an ordinary explanation for a person to confirm."},
          "summary": {"type": "string", "description": "What happened and why it matters, in two or three plain sentences."},
          "evidence": {"type": "array", "minItems": 1, "maxItems": 8, "items": {
              "type": "object", "properties": {"txn_id": {"type": "string"}, "date": DATE, "amount": {"type": "string", "description": "Like $8,000"},
                                               "why": {"type": "string"}},
              "required": ["txn_id", "date", "amount", "why"], "additionalProperties": False}},
          "innocent_explanation": {"type": "string", "description": "The most likely ordinary reason for this activity."},
          "questions": {"type": "array", "minItems": 1, "maxItems": 3, "items": {"type": "string"},
                        "description": "What a person should ask or check next."}},
         ["recommendation", "summary", "evidence", "innocent_explanation", "questions"]),
]


class Desk:
    def __init__(self, db, customer_id):
        self.db, self.cid, self.seen = db, customer_id, {}

    def rows(self, sql, *args):
        return fetch(self.db, sql, self.cid, *args)

    def show(self, t):
        """Return one transaction and remember that the agent has seen it."""
        out = {"txn_id": t["txn_id"], "date": t["txn_time"][:10], "time": t["txn_time"][11:], "kind": t["kind"], "amount": money(t["amount_cents"])}
        if t["branch"]:
            out["branch"] = t["branch"]
        self.seen[t["txn_id"]] = out
        return out

    def use(self, name, arguments):
        """Run one tool. Anything not on the list is refused."""
        if name not in {t["name"] for t in TOOLS} - {"submit_note"}:
            raise ValueError(f"There is no tool called {name}")
        return getattr(self, name)(**arguments)

    def read_alert(self):
        out = []
        for a in self.rows("SELECT * FROM alerts WHERE customer_id=? ORDER BY points DESC, check_name"):
            item = {"check": a["check_name"], "times_seen": a["hits"]}
            if a["check_name"] == "Split cash deposits":
                s = self.rows("SELECT * FROM split_alerts WHERE customer_id=? ORDER BY total_cents DESC, window_end LIMIT 1")[0]
                start = date.fromisoformat(s["window_end"]) - timedelta(days=SETTINGS["window_days"] - 1)
                item.update(deposits_under_10000=s["deposits"], branches=s["branches"], total=money(s["total_cents"]),
                            expected_cash_for_this_time=money(s["expected_cents"]), start=str(start), end=s["window_end"])
            elif a["check_name"] == "Money passed straight on":
                p = self.rows("SELECT * FROM pass_through_alerts WHERE customer_id=? ORDER BY amount_cents DESC LIMIT 1")[0]
                item.update(txn_id=p["txn_id"], date=p["txn_time"][:10], received=money(p["amount_cents"]),
                            sent_within_48_hours=money(p["sent_cents"]), share_sent=share(p["sent_cents"], p["amount_cents"]))
            elif a["check_name"] == "Quiet account wakes up":
                q = self.rows("SELECT * FROM quiet_alerts WHERE customer_id=? ORDER BY amount_cents DESC LIMIT 1")[0]
                item.update(txn_id=q["txn_id"], date=q["txn_time"][:10], quiet_days=q["quiet_days"], received=money(q["amount_cents"]))
            else:
                p = self.rows("SELECT * FROM profile_alerts WHERE customer_id=? ORDER BY times_declared DESC LIMIT 1")[0]
                item.update(month=p["month"], received=money(p["credit_cents"]), income_on_file=money(p["declared_monthly_cents"]),
                            times_income=p["times_declared"])
            out.append(item)
        return {"customer": self.cid, "alerts": out}

    def read_profile(self):
        c = self.rows("SELECT * FROM customers WHERE customer_id=?")[0]
        return {"customer": self.cid, "type": c["segment"], "monthly_income": money(c["declared_monthly_cents"]),
                "expected_monthly_cash": money(c["expected_cash_monthly_cents"])}

    def usual_months(self):
        rows = self.rows(f"""SELECT substr(txn_time,1,7) AS month,
            SUM(CASE WHEN kind IN {CREDITS} THEN amount_cents ELSE 0 END) AS money_in,
            SUM(CASE WHEN kind NOT IN {CREDITS} THEN amount_cents ELSE 0 END) AS money_out,
            SUM(kind IN {CREDITS}) AS payments_received FROM transactions WHERE customer_id=? GROUP BY month ORDER BY month""")
        return {"months": [{**r, "money_in": money(r["money_in"]), "money_out": money(r["money_out"])} for r in rows]}

    def list_transactions(self, start, end, kinds=None, minimum_dollars=0):
        start, end = str(date.fromisoformat(start)), str(date.fromisoformat(end))
        kinds = kinds or KINDS
        if set(kinds) - set(KINDS):
            raise ValueError(f"kinds must come from {KINDS}")
        rows = self.rows(f"""SELECT * FROM transactions WHERE customer_id=? AND date(txn_time) BETWEEN ? AND ? AND amount_cents>=?
            AND kind IN ({','.join('?' * len(kinds))}) ORDER BY amount_cents DESC, txn_time, txn_id""", start, end, round(minimum_dollars * 100), *kinds)
        shown = sorted(rows[:25], key=lambda t: t["txn_time"])
        return {"found": len(rows), "total": money(sum(t["amount_cents"] for t in rows)), "transactions": [self.show(t) for t in shown]}

    def follow_money(self, txn_id, days):
        found = self.rows("SELECT * FROM transactions WHERE customer_id=? AND txn_id=?", txn_id)
        if not found or found[0]["kind"] not in CREDITS:
            raise ValueError(f"{txn_id} is not a payment this customer received")
        t = found[0]
        stop = datetime.fromisoformat(t["txn_time"]) + timedelta(days=max(1, min(30, int(days))))
        left = self.rows("""SELECT * FROM transactions WHERE customer_id=? AND kind IN ('transfer_out','cash_withdrawal')
            AND txn_time>=? AND txn_time<=? ORDER BY txn_time, txn_id""", t["txn_time"], stop.strftime("%Y-%m-%d %H:%M"))
        sums = {k: sum(r["amount_cents"] for r in left if r["kind"] == k) for k in ("transfer_out", "cash_withdrawal")}
        return {"payment": self.show(t), "days_followed": days, "sent_by_transfer": money(sums["transfer_out"]),
                "taken_as_cash": money(sums["cash_withdrawal"]), "share_transferred": share(sums["transfer_out"], t["amount_cents"]),
                "share_taken_as_cash": share(sums["cash_withdrawal"], t["amount_cents"]), "what_left": [self.show(r) for r in left[:25]]}

    def compare_with_similar(self):
        kind = self.rows("SELECT segment FROM customers WHERE customer_id=?")[0]["segment"]
        rows = fetch(self.db, f"""SELECT customer_id, MAX(m) AS top, SUM(cash) AS cash FROM (
            SELECT t.customer_id, SUM(CASE WHEN kind IN {CREDITS} THEN amount_cents ELSE 0 END) AS m,
              SUM(CASE WHEN kind='cash_deposit' THEN amount_cents ELSE 0 END) AS cash
            FROM transactions t JOIN customers c USING(customer_id) WHERE c.segment=? GROUP BY t.customer_id, substr(txn_time,1,7))
            GROUP BY customer_id""", kind)
        me = next(r for r in rows if r["customer_id"] == self.cid)
        others = [r for r in rows if r is not me]
        return {"type": kind, "other_customers": len(others),
                "had_a_bigger_month": sum(r["top"] > me["top"] for r in others),
                "paid_in_more_cash": sum(r["cash"] > me["cash"] for r in others),
                "this_customers_biggest_month": money(me["top"]), "this_customers_total_cash": money(me["cash"])}
