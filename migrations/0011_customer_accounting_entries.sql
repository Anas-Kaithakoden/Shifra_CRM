-- Manually recorded, dated revenue and expense entries for customers.
-- These amounts are added to the service-derived financials in reports.

CREATE TABLE IF NOT EXISTS customer_accounting_entries (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('revenue', 'expense')),
  amount REAL NOT NULL CHECK (amount > 0),
  occurred_on TEXT NOT NULL CHECK (date(occurred_on) = occurred_on),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL
    DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS customer_accounting_entries_customer_id_idx
  ON customer_accounting_entries(customer_id);

CREATE INDEX IF NOT EXISTS customer_accounting_entries_occurred_on_idx
  ON customer_accounting_entries(occurred_on);

CREATE INDEX IF NOT EXISTS customer_accounting_entries_customer_date_idx
  ON customer_accounting_entries(customer_id, occurred_on);

CREATE INDEX IF NOT EXISTS customer_accounting_entries_created_by_idx
  ON customer_accounting_entries(created_by);
