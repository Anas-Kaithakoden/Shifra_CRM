-- Add explicit expense tracking for customer services.
-- Revenue is stored in total_cost (amount charged to the client).
-- Profit can be stored directly or derived as (total_cost - expense).

ALTER TABLE customer_services
  ADD COLUMN expense REAL CHECK (expense IS NULL OR expense >= 0);

ALTER TABLE customers
  ADD COLUMN expense REAL CHECK (expense IS NULL OR expense >= 0);
