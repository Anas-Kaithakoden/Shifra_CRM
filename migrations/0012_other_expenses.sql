CREATE TABLE other_expenses (
  id TEXT PRIMARY KEY NOT NULL,
  description TEXT NOT NULL,
  spent_on TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
