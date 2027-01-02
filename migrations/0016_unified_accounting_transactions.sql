CREATE TABLE accounting_transactions (
  id TEXT PRIMARY KEY NOT NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('revenue', 'expense', 'withdrawal')),
  scope TEXT NOT NULL CHECK (scope IN ('client', 'other')),
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  occurred_on TEXT NOT NULL,
  note TEXT,
  employee_id TEXT NOT NULL DEFAULT 'ACC',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX accounting_transactions_type_idx ON accounting_transactions(transaction_type);
CREATE INDEX accounting_transactions_scope_idx ON accounting_transactions(scope);
CREATE INDEX accounting_transactions_customer_id_idx ON accounting_transactions(customer_id);
CREATE INDEX accounting_transactions_occurred_on_idx ON accounting_transactions(occurred_on);
CREATE INDEX accounting_transactions_employee_id_idx ON accounting_transactions(employee_id);

INSERT INTO accounting_transactions (
  id, transaction_type, scope, customer_id, amount_paise, occurred_on, note, employee_id, created_by, created_at, updated_at
)
SELECT
  id, entry_type, 'client', customer_id, CAST(round(amount * 100) AS INTEGER),
  occurred_on, note, 'ACC', created_by, created_at,
  COALESCE(updated_at, created_at)
FROM customer_accounting_entries
WHERE amount > 0;

INSERT INTO accounting_transactions (
  id, transaction_type, scope, customer_id, amount_paise, occurred_on, note, employee_id, created_by, created_at, updated_at
)
SELECT
  id, 'expense', 'other', NULL, amount_paise, spent_on, description,
  employee_id, created_by, created_at, created_at
FROM other_expenses;

