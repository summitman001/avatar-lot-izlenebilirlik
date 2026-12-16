CREATE TABLE app_setting (
  key_name   VARCHAR(60)  NOT NULL,
  value_str  VARCHAR(255) NOT NULL,
  updated_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (key_name)
) ENGINE=InnoDB;

INSERT INTO app_setting (key_name, value_str) VALUES
  ('cutting_default_allocation_method', 'value'),
  ('cutting_weight_tolerance_kg', '0.050');

ALTER TABLE item
  ADD COLUMN lot_prefix  VARCHAR(20) NULL AFTER cut_type,
  ADD COLUMN lot_tracked BOOLEAN     NOT NULL DEFAULT TRUE AFTER lot_prefix;

ALTER TABLE cutting_order
  MODIFY COLUMN allocation_method ENUM('quantity','value','manual') NOT NULL;

ALTER TABLE cutting_output
  ADD COLUMN manual_unit_cost DECIMAL(14,4) NULL AFTER sale_price_basis;

CREATE TABLE cutting_input (
  id               CHAR(36)      NOT NULL,
  cutting_order_id CHAR(36)      NOT NULL,
  lot_id           CHAR(36)      NOT NULL,
  input_weight_kg  DECIMAL(14,3) NOT NULL,
  unit_cost        DECIMAL(14,4) NOT NULL,
  computed_cost    DECIMAL(14,4) NOT NULL,
  declared_cost    DECIMAL(14,4) NULL,
  created_at       DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ci_order_lot (cutting_order_id, lot_id),
  KEY ix_ci_lot (lot_id),
  CONSTRAINT fk_ci_order FOREIGN KEY (cutting_order_id) REFERENCES cutting_order (id),
  CONSTRAINT fk_ci_lot   FOREIGN KEY (lot_id)           REFERENCES lot (id)
) ENGINE=InnoDB;

INSERT INTO cutting_input (id, cutting_order_id, lot_id, input_weight_kg, unit_cost, computed_cost, declared_cost)
SELECT UUID(), co.id, co.input_lot_id, co.input_weight_kg, l.unit_cost,
       ROUND(co.input_weight_kg * l.unit_cost, 2),
       CASE
         WHEN prl.declared_line_total IS NOT NULL AND l.initial_qty > 0
           THEN ROUND(prl.declared_line_total * co.input_weight_kg / l.initial_qty, 2)
         ELSE NULL
       END
FROM cutting_order co
JOIN lot l ON l.id = co.input_lot_id
LEFT JOIN purchase_receipt_line prl ON prl.lot_id = l.id;
