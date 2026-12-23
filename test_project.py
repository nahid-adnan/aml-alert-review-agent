"""Run with: python -m unittest -v"""
import copy
import csv
import json
import math
import unittest

from agent import Practice, investigate
from bank import ROOT, database, queue
from fact_check import check
from tools import TOOLS, Desk


class Scripted:
    """Plays a fixed list of replies, so the loop can be tested without a model."""

    def __init__(self, *replies):
        self.replies, self.heard = list(replies), []

    def respond(self, messages):
        self.heard.append(copy.deepcopy(messages[-1]))
        reply = self.replies.pop(0) if self.replies else []
        if isinstance(reply, str):
            return [], [], reply
        blocks = [{"type": "tool_use", "id": f"t{len(self.heard)}{i}", "name": n, "input": a} for i, (n, a) in enumerate(reply)]
        return blocks, blocks, "tool_use" if blocks else "end_turn"


class ProjectTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = database()
        cls.good = investigate(cls.db, "C259", Practice())["note"]
        cls.read = [[("read_alert", {})], [("follow_money", {"txn_id": "T05352", "days": 2})], [("read_profile", {})], [("usual_months", {})]]

    def problems(self, **change):
        desk, outputs = Desk(self.db, "C259"), []
        for reply in self.read:
            outputs.append(desk.use(*reply[0]))
        return check({**copy.deepcopy(self.good), **change}, desk, outputs)

    # The data
    def test_same_queue_as_the_first_project(self):
        rows = queue(self.db)
        self.assertEqual(len(rows), 34)
        self.assertEqual([r["customer_id"] for r in rows[:3]], ["C259", "C127", "C071"])

    def test_answer_key_is_not_in_the_database(self):
        names = " ".join(r[0] for r in self.db.execute("SELECT name FROM sqlite_master"))
        self.assertNotIn("answer", names)

    # The tools
    def test_agent_cannot_read_another_customer(self):
        other = self.db.execute("SELECT txn_id FROM transactions WHERE customer_id='C020' AND kind='cash_deposit' LIMIT 1").fetchone()[0]
        with self.assertRaises(ValueError):
            Desk(self.db, "C259").follow_money(other, 2)

    def test_tools_change_nothing(self):
        before = self.db.total_changes
        investigate(self.db, "C020", Practice())
        self.assertEqual(self.db.total_changes, before)

    def test_unknown_tool_is_refused(self):
        for name in ("close_case", "rows", "show", "__init__", "submit_note"):
            with self.assertRaises(ValueError):
                Desk(self.db, "C259").use(name, {})

    def test_no_tool_can_close_a_case_or_show_the_score(self):
        names = {t["name"] for t in TOOLS}
        self.assertEqual(names, {"read_alert", "read_profile", "usual_months", "list_transactions", "follow_money", "compare_with_similar", "submit_note"})
        seen = json.dumps(investigate(self.db, "C259", Practice())["steps"]).lower()
        for word in ("model_score", "needs_review", "family gift paid on"):
            self.assertNotIn(word, seen)

    # The fact checker
    def test_correct_note_passes(self):
        self.assertEqual(self.problems(), [])

    def test_wrong_facts_are_caught(self):
        first = self.good["evidence"][0]
        for change in ({"txn_id": "T99999"}, {"amount": "$81,001"}, {"amount": "a lot"}, {"date": "2026-02-12"}):
            self.assertTrue(self.problems(evidence=[{**first, **change}]), change)

    def test_invented_numbers_are_caught(self):
        self.assertTrue(self.problems(summary="In total $123,456 arrived."))
        self.assertTrue(self.problems(summary="About 97% of it left."))
        self.assertEqual(self.problems(summary="About 98% of the $81,000 left."), [])

    def test_accusing_or_closing_is_caught(self):
        for text in ("This is money laundering.", "The customer is a criminal.", "No further action is needed.", "The case is closed."):
            self.assertTrue(self.problems(summary=text), text)

    # The loop
    def test_error_goes_back_and_the_note_is_corrected(self):
        bad = copy.deepcopy(self.good)
        bad["evidence"][0]["amount"] = "$1"
        reviewer = Scripted(*self.read, [("submit_note", bad)], [("submit_note", self.good)])
        case = investigate(self.db, "C259", reviewer)
        self.assertEqual((case["note"], case["fixes"]), (self.good, 1))
        self.assertTrue(reviewer.heard[-1]["content"][0]["is_error"])

    def test_three_bad_notes_stop_the_case(self):
        bad = {**self.good, "evidence": []}
        case = investigate(self.db, "C259", Scripted(*[[("submit_note", bad)]] * 5))
        self.assertIsNone(case["note"])
        self.assertEqual(len(case["steps"]), 3)

    def test_bad_tool_use_does_not_crash(self):
        reviewer = Scripted([("close_case", {})], [("follow_money", {"txn_id": "T99999", "days": 2})], [("follow_money", {})], *self.read, [("submit_note", self.good)])
        case = investigate(self.db, "C259", reviewer)
        self.assertEqual(sum("error" in s.get("output", {}) for s in case["steps"]), 3)
        self.assertIsNotNone(case["note"])

    def test_refusal_silence_and_endless_loops_end_safely(self):
        for reviewer in (Scripted("refusal"), Scripted("max_tokens"), Scripted(), Scripted(*[[("read_alert", {})]] * 50)):
            self.assertIsNone(investigate(self.db, "C259", reviewer)["note"])

    # The saved results
    def test_model_reasons_add_up_to_the_score(self):
        def rows(name):
            with (ROOT / "results" / f"{name}.csv").open(encoding="utf-8", newline="") as f:
                return {r.pop("customer_id"): r for r in csv.DictReader(f)}
        scores = rows("ranking")
        for cid, r in rows("reasons").items():
            total = sum(float(v) for v in r.values())
            self.assertAlmostEqual(1 / (1 + math.exp(-total)), float(scores[cid]["model_score"]), delta=0.001)

    def test_saved_cases_are_complete(self):
        work = json.loads((ROOT / "results" / "cases.json").read_text(encoding="utf-8"))
        self.assertEqual([c["customer_id"] for c in work["cases"]], [r["customer_id"] for r in queue(self.db)])
        self.assertEqual(work["live"], work["reviewer"] != "Practice mode")


if __name__ == "__main__":
    unittest.main()
