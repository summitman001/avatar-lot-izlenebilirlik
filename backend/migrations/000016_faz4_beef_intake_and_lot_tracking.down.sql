ALTER TABLE lot
  DROP FOREIGN KEY fk_lot_root,
  DROP KEY ix_lot_root,
  DROP COLUMN root_lot_id;

ALTER TABLE animal_intake
  DROP COLUMN manual_lot_no,
  DROP COLUMN carcass_kind;
