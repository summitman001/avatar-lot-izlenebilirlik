-- Hayvan giris fisi (canli / kesilmis alim, tartiya dayali) ve urunlerde kesim tipi.
-- Sozlesme: docs/hayvan-girisi-gorev-dosyasi.md, Bolum 4.2.

CREATE TABLE animal_intake (
  id                  CHAR(36)      NOT NULL,
  intake_no           VARCHAR(40)   NOT NULL,
  mode                ENUM('live','carcass') NOT NULL,
  status              ENUM('draft','received','slaughtered','cancelled') NOT NULL DEFAULT 'draft',
  species             VARCHAR(40)   NOT NULL,
  supplier_id         CHAR(36)      NOT NULL,
  invoice_no          VARCHAR(60)   NULL,
  weighed_at          DATETIME(3)   NOT NULL,
  slaughtered_at      DATETIME(3)   NULL,
  live_weight_kg      DECIMAL(14,3) NULL,
  carcass_weight_kg   DECIMAL(14,3) NULL,
  carcass_state       ENUM('hot','cold') NULL,
  price_basis         ENUM('per_kg','per_head') NOT NULL,
  unit_price          DECIMAL(14,4) NOT NULL,
  total_price         DECIMAL(14,2) NOT NULL,
  transport_cost      DECIMAL(14,2) NULL,
  slaughter_cost      DECIMAL(14,2) NULL,
  total_cost          DECIMAL(14,2) NOT NULL,
  sex                 ENUM('male','female') NULL,
  age_class           ENUM('young','yearling','adult') NULL,
  fat_class           ENUM('lean','medium','fat') NULL,
  lot_id              CHAR(36)      NULL,
  purchase_receipt_id CHAR(36)      NULL,
  note                VARCHAR(500)  NULL,
  created_at          DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at          DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_animal_intake_no (intake_no),
  KEY ix_ai_supplier (supplier_id, species, mode, status),
  KEY ix_ai_lot (lot_id),
  CONSTRAINT fk_ai_supplier FOREIGN KEY (supplier_id)         REFERENCES supplier (id),
  CONSTRAINT fk_ai_lot      FOREIGN KEY (lot_id)              REFERENCES lot (id),
  CONSTRAINT fk_ai_receipt  FOREIGN KEY (purchase_receipt_id) REFERENCES purchase_receipt (id)
) ENGINE=InnoDB;

ALTER TABLE item ADD COLUMN cut_type VARCHAR(20) NULL AFTER item_type;
