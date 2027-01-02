CREATE TABLE employee_funding (
  id TEXT PRIMARY KEY NOT NULL,
  employee_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  amount REAL NOT NULL CHECK (amount > 0),
  funded_on TEXT NOT NULL,
  note TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX employee_funding_employee_id_idx ON employee_funding(employee_id);
CREATE INDEX employee_funding_funded_on_idx ON employee_funding(funded_on);

