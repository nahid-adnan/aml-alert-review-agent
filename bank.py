"""Load the fictional bank data and run the four SQL checks. Shared by the model, the agent and the dashboard."""
import csv
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent

# The same settings as the first project, bank-transaction-monitoring.
SETTINGS = {
    "cash_report_cents": 1_000_000, "window_days": 21, "min_deposits": 3, "expected_cash_multiple": 1.5,
    "large_credit_cents": 500_000, "pass_hours": 48, "pass_pct": 90, "pass_income_multiple": 0.5,
    "quiet_days": 90, "profile_multiple": 3,
}
SCHEMA = """
CREATE TABLE customers(
  customer_id TEXT PRIMARY KEY, segment TEXT NOT NULL,
  declared_monthly_cents INTEGER NOT NULL, expected_cash_monthly_cents INTEGER NOT NULL);
CREATE TABLE transactions(
  txn_id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(customer_id), txn_time TEXT NOT NULL,
  kind TEXT NOT NULL, amount_cents INTEGER NOT NULL, channel TEXT NOT NULL, branch TEXT NOT NULL);
CREATE INDEX by_customer ON transactions(customer_id, kind, txn_time);
"""
CREDITS = ("transfer_in", "cash_deposit", "salary", "pension")


def read(name):
    with (ROOT / "data" / f"{name}.csv").open(encoding="utf-8", newline="") as f:
        rows = csv.reader(f)
        next(rows)
        return list(rows)


def database(source=None):
    """Build the database in memory. The answer key is never loaded into it."""
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript(SCHEMA)
    db.execute(f"CREATE TABLE settings({', '.join(SETTINGS)})")
    db.execute(f"INSERT INTO settings VALUES({', '.join('?' * len(SETTINGS))})", list(SETTINGS.values()))
    customers, transactions = source or (read("customers"), read("transactions"))
    db.executemany("INSERT INTO customers VALUES(?,?,?,?)", customers)
    db.executemany("INSERT INTO transactions VALUES(?,?,?,?,?,?,?)", transactions)
    db.executescript((ROOT / "checks.sql").read_text(encoding="utf-8"))
    for view in ("split_alerts", "pass_through_alerts", "quiet_alerts", "profile_alerts"):
        # A temporary table with the same name is used instead of the view, so each check runs once.
        db.execute(f"CREATE TEMP TABLE {view} AS SELECT * FROM main.{view}")
    return db


def fetch(db, sql, *args):
    return [dict(r) for r in db.execute(sql, args)]


def queue(db):
    """The customers flagged by the SQL checks, in the order the first project ranks them."""
    return fetch(db, "SELECT * FROM review_queue ORDER BY points DESC, largest_cents DESC, customer_id")


def answer_key():
    """Used only to score results after the work is done. The agent and its tools never call this."""
    return {r[0]: {"pattern": r[1], "needs_review": int(r[2]), "story": r[3]} for r in read("answer_key")}
