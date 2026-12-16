ALTER TABLE animal_intake
  ADD COLUMN carcass_kind  ENUM('bone_in','boneless') NULL AFTER species,
  ADD COLUMN manual_lot_no VARCHAR(40)                NULL AFTER invoice_no;

ALTER TABLE lot
  ADD COLUMN root_lot_id CHAR(36) NULL AFTER origin_id,
  ADD KEY ix_lot_root (root_lot_id),
  ADD CONSTRAINT fk_lot_root FOREIGN KEY (root_lot_id) REFERENCES lot (id);

-- Mevcut alim lotlari kendi kok lotudur.
UPDATE lot SET root_lot_id = id WHERE origin_type = 'purchase' AND root_lot_id IS NULL;

-- Mevcut tek-ebeveynli parcalama ciktilari kok lota baglanir (coklu girisli eski kayitlar NULL kalabilir).
UPDATE lot child
JOIN (
  SELECT child_lot_id, MIN(parent_lot_id) AS parent_id
  FROM lot_link
  WHERE process_type = 'cutting'
  GROUP BY child_lot_id
  HAVING COUNT(DISTINCT parent_lot_id) = 1
) ll ON ll.child_lot_id = child.id
JOIN lot parent ON parent.id = ll.parent_id
SET child.root_lot_id = COALESCE(parent.root_lot_id, parent.id)
WHERE child.origin_type = 'cutting' AND child.root_lot_id IS NULL;
