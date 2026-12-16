ALTER TABLE production_order
  DROP COLUMN full_cost_unit,
  DROP COLUMN full_cost,
  DROP COLUMN overhead_cost,
  DROP COLUMN producer_expense_total,
  DROP COLUMN actual_output_weight_kg;
DROP TABLE production_expense;
