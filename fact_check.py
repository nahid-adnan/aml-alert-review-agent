"""Check a case note against the bank's own records before a person reads it.

This is ordinary Python, not AI. It checks facts and language. It cannot tell whether the reasoning is good,
which is why a person still reads the note.
"""
import json
import re

from tools import CHOICES

DOLLARS = re.compile(r"\$\s?\d[\d,]*(?:\.\d+)?")
PERCENT = re.compile(r"\d+(?:\.\d+)?\s?%")
CUSTOMER = re.compile(r"\bC\d{3}\b")
TXN = re.compile(r"\bT\d{5}\b")
ACCUSING = re.compile(r"\b(launder\w*|criminals?|crimes?|guilty|fraudsters?|fraudulent|illegal\w*|smurf\w*|money mules?|terroris\w*)\b", re.I)
CLOSING = re.compile(r"\b(case (?:is )?closed|close (?:the|this) case|no (?:further|more) (?:action|review)|cleared of|account (?:has been |was |is )?(?:frozen|blocked))\b", re.I)


def number(text):
    return float(re.sub(r"[^\d.]", "", text))


def numbers(pattern, text):
    return {number(x) for x in pattern.findall(text)}


def check(note, desk, outputs):
    """Return a list of problems. An empty list means every fact in the note was found in the records."""
    problems = []
    if note.get("recommendation") not in CHOICES:
        problems.append(f"The recommendation must be one of: {', '.join(CHOICES)}.")
    evidence, questions = note.get("evidence") or [], note.get("questions") or []
    if not evidence:
        problems.append("The note has no evidence.")
    if not questions:
        problems.append("The note has no question for a person to ask.")

    for e in evidence:
        seen = desk.seen.get(e.get("txn_id"))
        if not seen:
            problems.append(f"{e.get('txn_id')} was never returned by a tool for this customer.")
            continue
        if numbers(DOLLARS, str(e.get("amount"))) != {number(seen["amount"])}:
            problems.append(f"{e['txn_id']} was {seen['amount']}, not {e.get('amount')}.")
        if e.get("date") != seen["date"]:
            problems.append(f"{e['txn_id']} was on {seen['date']}, not {e.get('date')}.")

    text = " ".join([note.get("summary", ""), note.get("innocent_explanation", ""), *questions, *(e.get("why", "") for e in evidence)])
    known = json.dumps(outputs, ensure_ascii=False)
    for label, pattern in (("amount", DOLLARS), ("percentage", PERCENT)):
        allowed = numbers(pattern, known) | ({10000.0} if label == "amount" else set())   # $10,000 is the reporting limit
        for found in pattern.findall(text):
            if number(found) not in allowed:
                problems.append(f"The {label} {found.strip()} does not appear in anything the tools returned.")
    for found in sorted(set(TXN.findall(text)) - set(desk.seen)):
        problems.append(f"{found} was never returned by a tool for this customer.")
    for found in sorted(set(CUSTOMER.findall(text)) - {desk.cid}):
        problems.append(f"The note mentions another customer, {found}.")
    for found in ACCUSING.findall(text):
        problems.append(f"Do not accuse the customer. Remove the word '{found}'.")
    for found in CLOSING.findall(text):
        problems.append(f"Only a person can decide. Remove '{found}'.")
    return problems
