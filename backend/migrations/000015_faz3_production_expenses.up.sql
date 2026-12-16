CREATE TABLE production_expense (
  id                  CHAR(36)      NOT NULL,
  production_order_id CHAR(36)      NOT NULL,
  expense_group       ENUM('producer','overhead') NOT NULL,
  category            VARCHAR(40)   NOT NULL,
  description         VARCHAR(160)  NOT NULL,
  amount              DECIMAL(14,2) NOT NULL,
  created_at          DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY ix_pe_order_group (production_order_id, expense_group),
  CONSTRAINT fk_pe_order FOREIGN KEY (production_order_id) REFERENCES production_order (id),
  CONSTRAINT ck_pe_amount CHECK (amount >= 0)
) ENGINE=InnoDB;

ALTER TABLE production_order
  ADD COLUMN actual_output_weight_kg DECIMAL(14,3) NULL AFTER received_qty,
  ADD COLUMN producer_expense_total  DECIMAL(14,4) NULL AFTER service_cost,
  ADD COLUMN overhead_cost           DECIMAL(14,4) NULL AFTER total_cost,
  ADD COLUMN full_cost               DECIMAL(14,4) NULL AFTER overhead_cost,
  ADD COLUMN full_cost_unit          DECIMAL(14,4) NULL AFTER full_cost;
