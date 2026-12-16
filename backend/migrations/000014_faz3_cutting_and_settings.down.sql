DROP TABLE cutting_input;
ALTER TABLE cutting_output DROP COLUMN manual_unit_cost;
ALTER TABLE cutting_order MODIFY COLUMN allocation_method ENUM('quantity','value') NOT NULL;
ALTER TABLE item DROP COLUMN lot_tracked, DROP COLUMN lot_prefix;
DROP TABLE app_setting;
