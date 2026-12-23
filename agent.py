"""An agent that investigates one bank alert and prepares a case note for a person.

The reviewer picks a tool, reads the result and picks the next one. When it hands in a note, Python checks every
fact before anyone sees it. The reviewer can be:

  Claude    a real AI model, called through the Anthropic API (needs your own key)
  Practice  fixed rules that stand in for the model, so the project runs offline and costs nothing
"""
import argparse
import json
import os
import sys
from calendar import monthrange
from datetime import date, timedelta

from bank import ROOT, database, queue
from fact_check import check
from tools import TOOLS, Desk

MAX_TURNS, MAX_FIXES = 14, 2
SYSTEM = """You help a bank's financial crime team review alerts. All data is fictional.

Investigate one customer and hand a short case note to a person with submit_note.
- Before each tool call, say in one short sentence what you want to find out.
- Choose the tools that fit the alert. You do not need all of them.
- Ask what is normal for this customer. Look for an ordinary explanation as hard as you look for a worrying one.
- Use only facts the tools returned. Copy transaction IDs, dates and amounts exactly. Do not work out new totals or percentages.
- Never accuse the customer or name a crime. An alert is a reason to look, not proof. The customer may be the victim of a scam.
- You cannot close a case. A person decides.
- Write in plain English for a busy reader."""


class Claude:
    def __init__(self, model):
        import anthropic                          # only needed for live runs
        self.client, self.name, self.tokens = anthropic.Anthropic(), model, [0, 0]

    def respond(self, messages):
        r = self.client.messages.create(model=self.name, max_tokens=4000, system=SYSTEM, tools=TOOLS, messages=messages)
        self.tokens[0] += r.usage.input_tokens
        self.tokens[1] += r.usage.output_tokens
        return r.content, [b.model_dump() for b in r.content], r.stop_reason


class Practice:
    """Fixed rules, not AI. They were written with the planted patterns in mind, so their results prove nothing about judgement."""
    name = "Practice mode"

    def __init__(self):
        self.plan, self.count = None, 0

    def respond(self, messages):
        if len(messages) == 1:
            self.plan = self.steps()
            step = next(self.plan)
        else:
            step = self.plan.send(json.loads(messages[-1]["content"][0]["content"]))
        self.count += 1
        said, tool, arguments = step
        blocks = [{"type": "text", "text": said}, {"type": "tool_use", "id": f"practice_{self.count}", "name": tool, "input": arguments}]
        return blocks, blocks, "tool_use"

    def steps(self):
        alerts = (yield "I will start with the reason for the alert.", "read_alert", {})["alerts"]
        # High income is the most general sign, so look at anything more specific first.
        alert = min(alerts, key=lambda a: a["check"] == "Income far above profile")
        profile = yield "Next, what is normal for this customer?", "read_profile", {}
        write = {"Split cash deposits": self.split, "Money passed straight on": self.passed_on,
                 "Quiet account wakes up": self.quiet, "Income far above profile": self.income}[alert["check"]]
        note = yield from write(alert, profile)
        yield "I have enough to hand this to a person.", "submit_note", note

    @staticmethod
    def note(choice, summary, evidence, innocent, questions):
        return {"recommendation": choice, "summary": summary, "innocent_explanation": innocent, "questions": questions,
                "evidence": [{"txn_id": t["txn_id"], "date": t["date"], "amount": t["amount"], "why": why} for t, why in evidence[:8]]}

    def split(self, a, profile):
        cash = yield "I want to see each cash deposit in this period.", "list_transactions", {
            "start": a["start"], "end": a["end"], "kinds": ["cash_deposit"]}
        similar = yield "Do similar customers use this much cash?", "compare_with_similar", {}
        rows = [t for t in cash["transactions"] if float(t["amount"][1:].replace(",", "")) < 10000]
        expected = "no regular cash" if profile["expected_monthly_cash"] == "$0" else f"about {profile['expected_monthly_cash']} in cash a month"
        return self.note(
            "Look closer",
            f"{a['deposits_under_10000']} cash deposits at {a['branches']} branches came to {a['total']}. Each was under $10,000. The customer told the bank to expect {expected}. "
            f"{similar['paid_in_more_cash'] or 'None'} of the {similar['other_customers']} similar customers paid in more cash over the six months.",
            [(t, f"Cash deposit at the {t['branch']} branch") for t in sorted(rows, key=lambda t: -float(t["amount"][1:].replace(",", "")))],
            "The customer may be selling belongings, or running a small business with old details on file.",
            ["Where did the cash come from, and are there receipts?", "Why were different branches used?", "Is anyone telling the customer what to do with this money?"])

    def passed_on(self, a, profile):
        trail = yield "Where did the money go after it arrived?", "follow_money", {"txn_id": a["txn_id"], "days": 2}
        yield "Was this a one-off or part of a pattern?", "usual_months", {}
        sent = [t for t in trail["what_left"] if t["kind"] == "transfer_out"]
        repeated = a["times_seen"] > 1
        times = f"This happened {a['times_seen']} times." if repeated else "It happened once in six months."
        parts = f"{len(sent)} payments" if len(sent) > 1 else "one payment"
        return self.note(
            "Look closer" if repeated or len(sent) > 1 else "Ask for documents",
            f"{a['received']} arrived and {trail['share_transferred']} of it was sent on within two days, in {parts}. {times} The income on file is {profile['monthly_income']} a month.",
            [(trail["payment"], "The money that arrived")] + [(t, "Sent on soon after") for t in sent],
            "One large payment sent on in one piece can be a house deposit going to a conveyancer." if not repeated else "The customer may be paying bills or buying goods for family.",
            ["Is there a contract or invoice for this payment?", "Who sent the money, and who received it?"] + (["Is the customer moving money for someone they met online?"] if repeated else []))

    def quiet(self, a, profile):
        trail = yield "The account was silent, then money arrived. What happened next?", "follow_money", {"txn_id": a["txn_id"], "days": 30}
        after = yield "I also want to see any ordinary spending after that.", "list_transactions", {
            "start": a["date"], "end": str(date.fromisoformat(a["date"]) + timedelta(days=30))}
        cash = [t for t in trail["what_left"] if t["kind"] == "cash_withdrawal"]
        cards = [t for t in after["transactions"] if t["kind"] == "card_purchase"]
        if len(cash) > 2:
            return self.note(
                "Look closer",
                f"Nothing happened on the account for {a['quiet_days']} days. Then {a['received']} arrived and {trail['taken_as_cash']} was taken out as cash in {len(cash)} withdrawals.",
                [(trail["payment"], "First activity after the silence")] + [(t, "Cash withdrawn soon after") for t in cash],
                "The customer may be back from time away and paying for something in cash.",
                ["Is the real customer using the account?", "Who sent the money?", "What was the cash for?"])
        return self.note(
            "Likely explained",
            f"Nothing happened on the account for {a['quiet_days']} days. Then {a['received']} arrived. No cash was taken out, and the activity after it looks like normal card spending.",
            [(trail["payment"], "First activity after the silence")] + [(t, "Ordinary card spending") for t in cards[:3]],
            "The customer may be back from overseas and using their own savings.",
            ["Did the money come from an account in the customer's own name?"])

    def income(self, a, profile):
        year, month = map(int, a["month"].split("-"))
        got = yield "Which payments made this month so large?", "list_transactions", {
            "start": f"{a['month']}-01", "end": f"{a['month']}-{monthrange(year, month)[1]}", "kinds": ["transfer_in", "cash_deposit"]}
        similar = yield "Is a month like this unusual for similar customers?", "compare_with_similar", {}
        rows = sorted(got["transactions"], key=lambda t: -float(t["amount"][1:].replace(",", "")))
        bigger = f"{similar['had_a_bigger_month'] or 'None'} of the {similar['other_customers']} similar customers had a bigger month."
        if got["found"] > 4:
            return self.note(
                "Look closer",
                f"{a['received']} came in during one month, in {got['found']} payments. The income on file is {a['income_on_file']} a month. {bigger}",
                [(t, "One of many payments received") for t in rows],
                "The customer may have started a new job or a small business and not told the bank.",
                ["Who sent these payments, and what were they for?", "Has the customer's work changed?", "Is someone else using the account?"])
        first = rows[0]
        if first["kind"] == "cash_deposit":
            extra, innocent, ask = "A cash report is due for a deposit this large, whatever the reason.", "The customer may have sold a car or something else of value.", "Is there proof of the sale?"
        else:
            extra, innocent, ask = "Nothing else in the alert stands out.", "It may be a redundancy payment or an insurance payout.", "Is there a letter from the organisation that paid?"
        return self.note("Ask for documents", f"Most of this month's money came from one payment of {first['amount']}. The income on file is {a['income_on_file']} a month. {extra}",
                         [(first, "The payment behind the alert")], innocent, [ask])


def investigate(db, customer_id, reviewer):
    """Run one case. Returns every step, so a person can see how the note was made."""
    desk, outputs, steps, fixes, reminded = Desk(db, customer_id), [], [], 0, False
    case = {"customer_id": customer_id, "status": "Stopped. A person must review this alert from the start.", "note": None, "steps": steps}
    messages = [{"role": "user", "content": f"Review the alert for customer {customer_id}."}]
    for _ in range(MAX_TURNS):
        raw, blocks, stop = reviewer.respond(messages)
        if stop in ("max_tokens", "refusal"):
            return case
        messages.append({"role": "assistant", "content": raw})
        calls = [b for b in blocks if b["type"] == "tool_use"]
        said = " ".join(b["text"] for b in blocks if b["type"] == "text").strip()
        if not calls:
            if reminded:
                return case
            reminded = True
            messages.append({"role": "user", "content": "Please continue, and hand in your note with submit_note."})
            continue
        results = []
        for call in calls:
            step = {"said": said, "tool": call["name"], "input": call["input"]}
            said = ""
            steps.append(step)
            if call["name"] == "submit_note":
                problems = check(call["input"], desk, outputs)
                step["problems"] = problems
                if not problems:
                    return {**case, "status": "Ready for a person to decide", "note": call["input"], "fixes": fixes}
                fixes += 1
                if fixes > MAX_FIXES:
                    return case
                output, failed = {"problems": problems}, True
            else:
                try:
                    output, failed = desk.use(call["name"], call["input"]), False
                    outputs.append(output)
                except (KeyError, TypeError, ValueError) as error:
                    output, failed = {"error": str(error)}, True
                step["output"] = output
            results.append({"type": "tool_result", "tool_use_id": call["id"], "content": json.dumps(output), "is_error": failed})
        messages.append({"role": "user", "content": results})
    return case


def show(case):
    print(f"\n{case['customer_id']}: {case['status']}")
    for i, s in enumerate(case["steps"], 1):
        print(f"  {i}. {s['said']}  [{s['tool']}]" + (f"  sent back: {s['problems']}" if s.get("problems") else ""))
    if case["note"]:
        n = case["note"]
        print(f"\n  Suggestion: {n['recommendation']}\n  {n['summary']}\n  Could be innocent: {n['innocent_explanation']}")
        for q in n["questions"]:
            print(f"  Ask: {q}")


def main():
    p = argparse.ArgumentParser(description="Investigate bank alerts. All data is fictional.")
    p.add_argument("customer", nargs="?", help="a flagged customer, such as C259")
    p.add_argument("--all", action="store_true", help="investigate the whole queue and save results/cases.json")
    p.add_argument("--live", action="store_true", help="use a real Claude model (needs ANTHROPIC_API_KEY, and the API charges for use)")
    p.add_argument("--model", default="claude-haiku-5-5")
    a = p.parse_args()
    if a.live and not os.environ.get("ANTHROPIC_API_KEY"):
        sys.exit("Set ANTHROPIC_API_KEY on your computer first. Never put a key in a file in this project.")
    db = database()
    flagged = [r["customer_id"] for r in queue(db)]
    if not a.all and a.customer not in flagged:
        sys.exit(f"Choose a flagged customer: {', '.join(flagged)}")
    reviewer = Claude(a.model) if a.live else Practice()
    cases = []
    for cid in flagged if a.all else [a.customer]:
        cases.append(investigate(db, cid, reviewer))
        show(cases[-1])
    if a.live:
        print(f"\nTokens used: {reviewer.tokens[0]:,} in, {reviewer.tokens[1]:,} out")
    if a.all:
        text = json.dumps({"reviewer": reviewer.name, "live": a.live, "cases": cases}, ensure_ascii=False, indent=1)
        with (ROOT / "results" / "cases.json").open("w", encoding="utf-8", newline="\n") as f:
            f.write(text + "\n")
        print("\nSaved results/cases.json. Run python run.py to rebuild the dashboard.")


if __name__ == "__main__":
    main()
