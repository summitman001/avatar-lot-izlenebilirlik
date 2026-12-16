# Güncel `main` Kontrol Raporu ve Faz IV Ekip Görev Dosyası (v1)

Bu dosya iki bölümden oluşur:

1. **Güncel `origin/main` (`f2d2b48`, PR #45–#51) kontrol ve test raporu** — yüklenen PDF (`Et_Parcalama_Gorevi_261209_182412.pdf`) ve Excel (`Parcalama_Hesap_Kemikli_ve_Kemiksiz.xlsx`) gereksinimlerinin karşılanıp karşılanmadığının gerçek test çıktılarıyla doğrulanması ve yalnızca **önemli** bulgular.
2. **Faz IV bağlayıcı sözleşme ve 3 kişilik paralel görev dağılımı** — tespit edilen önemli düzeltmeler + kullanıcının eklenmesini istediği 4 yeni özellik (Dana/Koyun hayvan ekleme, manuel/otomatik lot ve her sekmeden lot/hayvan takip detayı, aydınlık modda beyaz sol menü, tüm sayfalarda `Lotlar` ekranı tasarım dili).

---

## 0. Bu dosyayı okuyan yapay zekâya talimat

1. Bu dosya **bağlayıcı sözleşmedir**. Bölüm 3'teki migration SQL'leri, alan adları, değer kümeleri, HTTP uç noktaları, JSON şekilleri ve tema/CSS değişkenleri birebir uygulanır.
2. Kullanıcının hangi kişi olduğunu (**Kişi 1**, **Kişi 2** veya **Kişi 3**) öğren ve **yalnızca o kişinin bölümündeki** işleri yap. Bölüm 4'teki dosya sahipliği tablosunda başka kişiye ait dosyalara dokunma.
3. Mevcut davranışı bozma: mevcut golden testler (`UR-001..006`, `PDF-PROD-001`, `KZ-2026-001..007`, `PDF-CUT-001/002`, `XLS-CUT-001/002`), mevcut `lamb` hayvan girişi ve Android sync akışı kırılmamalıdır.
4. Para ve miktar hesabında `float` yasaktır: Python oracle `Decimal`, Go backend `shopspring/decimal`, yuvarlama `ROUND_HALF_UP`.
5. Commit ve PR açıklamalarına yapay zekâ ortak yazar satırı eklenmez.
6. Gerçek `avatar` veritabanını sıfırlama (`TRUNCATE`, `docker compose down -v`) işlemini kullanıcı açıkça istemeden çalıştırma; entegrasyon testleri `avatar_test` üzerinde koşar.
7. Kendi bölümünün sonundaki **Bitti tanımı** maddelerinin tamamı sağlanmadan işi bitmiş sayma.

---

## 1. Güncel `origin/main` (`f2d2b48`) test ve durum raporu

### 1.1 Koşturulan gerçek test sonuçları

- **Go domain ve golden testleri (`go test -v -count=1 ./internal/domain/...`):** **BAŞARILI** (`0.745s`)
  - `TestGoldenProduction`: `UR-001..006` ve `PDF-PROD-001` (7/7 PASS)
  - `TestGoldenCutting`: `KZ-2026-001..007`, `PDF-CUT-001/002`, `XLS-CUT-001/002` (15/15 PASS)
  - `TestAnimalIntake*`, `TestDecimal*`, `TestLineTotalAndMismatch`, `TestDistributeSumsExactly`, `TestReviewStatus` (hepsi PASS)
- **Go entegrasyon testleri (gerçek MySQL `avatar_test` üzerinde `TEST_DATABASE_URL` ile):** **21/21 BAŞARILI**
  - `TestAnimalIntakeCarcassFlow`, `TestAnimalIntakeLiveFlow`, `TestAnimalIntakeStatusErrors`, `TestAnimalIntakeValidationAndCutType`, `TestAnimalIntakeHotCarcassColdEquivalent`, `TestAnimalIntakeSupplierHistory`, `TestAnimalIntakeMLDisabled`
  - `TestCuttingFaz3GoldenEndToEnd` (`PDF-CUT-001`, `PDF-CUT-002`, `XLS-CUT-001`, `XLS-CUT-002`)
  - `TestCuttingManualMismatchBlocksCloseAndPatch`, `TestCuttingManualUnitCostIsReturned`, `TestCuttingMultipleInputLots`, `TestCuttingPredictionOnlyForSingleInputLamb`
  - `TestProductionPDFExpensesAndFullCost`, `TestProductionSendRawWithoutCategoryRejected`
  - `TestReportsCuttingProfitabilityAndYield`, `TestReportsProductionCostsAndInventoryValuation`
  - `TestSettingsDefaultsAndUpdate`, `TestSettingsAffectCuttingOrders`
  - `TestLotSuggestNo`, `TestItemLotFields`
  - `TestFaz3TraceChainInvoiceStockAndShipments`
- **Python Oracle doğrulaması (`ml/oracle/`):** **BAŞARILI**
  - `PDF-CUT-001`: giriş `253.00`, satış değeri `360.76`, brüt kâr `107.76`, kâr oranı `%42.59`, verim `%96.00`, Kuzu but `78.25` (`12.6210`).
  - `XLS-CUT-001`: `8500.00`, efektif `8.5000`.
  - `XLS-CUT-002`: `8580.00`, Bonfile `19.6000` (`980.00`), efektif `8.5800`, verim `%83.33`.
  - `PDF-PROD-001`: `Herstellkosten 1866.00 (19.64)`, `Selbstkosten 2346.00 (24.69)`.
  - Not: `ml` üretim konteynerinde `pytest` kurulu değil ve yerel `python.exe` sandbox dışında kısıtlı olduğundan tam `pytest` paketi burada koşulmadı; oracle modülleri Docker `ml` imajında doğrudan çalıştırılarak doğrulandı.
- **PDF aritmetik notu (hata değildir — bilinçli düzeltme):**
  - Orijinal PDF Bölüm 2.2'deki üretici gider kalemlerinin gerçek toplamı `48 + 58 + 80 + 20 + 450 = 656,00 €`'dur (PDF tablosunda yazım hatasıyla `630,00 €` yazılmıştır).
  - Sistem doğru aritmetikle **`656,00 €`** (`Herstellkosten = 1.210 + 656 = 1.866,00 € / 19,64 €`, `Selbstkosten = 1.866 + 480 = 2.346,00 € / 24,69 €`) hesaplamaktadır (`ml/oracle/cli.py:109-111`).

### 1.2 PDF ve Excel gereksinimleri karşılama özeti

| Gereksinim | `origin/main` (`f2d2b48`) Karşılığı | Durum |
|---|---|---|
| Mal kabul otomatik lot önerisi (`LAMM-YYYY-NNNN`) | `GET /lots/suggest-no`, `item.lot_prefix`/`lot_tracked`, `Purchases.tsx` | **Karşılıyor** |
| Çoklu giriş lotlu parçalama | `cutting_input`, oransal `lot_link`, `CuttingOrders.tsx` çoklu satır | **Karşılıyor** |
| Fire stoğa girmez + otomatik fire hesabı | `repo/cutting.go:906-914` (`output_lot_id = NULL`), `CuttingOrderDetail.tsx` | **Karşılıyor** |
| Sistem ayarları (dağıtım yöntemi ve tolerans) | `app_setting`, `GET/PUT /settings`, `Settings.tsx` (`/ayarlar`) | **Karşılıyor** |
| Ağırlık / Satış değeri / Elle (kalkülasyon) dağıtım + Excel Kemiksiz & Kemikli | `ALLOCATION_TOTAL_MISMATCH`, "Farkı yükle", `XLS-CUT-001` (`8.500 €`), `XLS-CUT-002` (`8.580 € / 8,58 €/kg`) | **Karşılıyor** |
| Dana/Tosun ürünleri & reçeteleri + Reçete CRUD UI | Seed 13 yeni ürün + 2 Tosun reçetesi, `CuttingRecipes.tsx` (`/parcalama/receteler`) | **Karşılıyor** |
| Parti kârlılığı (alış, satış değeri, brüt kâr, kâr oranı `%`, verim `%`) | `CuttingResult` + `BatchResultCard` (`%42,59`, `%96,00`) | **Karşılıyor** |
| Parçalama çıktılarının (`cut_part`) dış üretime et girdisi olması | Seed `material_category='meat'`, `SendMaterialsForm` kategori filtresi | **Karşılıyor** |
| Dış üretim kalemli üretici giderleri (`Herstellkosten`) ve 8 genel gider (`Selbstkosten`) + MHD & tartılan kg | `production_expense`, `ProductionOrderDetail.tsx` iki kademeli maliyet dökümü (`1.866 € / 19,64 €`, `2.346 € / 24,69 €`) | **Karşılıyor** |
| Geri izlemede alış fatura no; ileri izleme & geri çağırmada irsaliye no ve kalan stok | `TraceBackwardNode.purchase_invoice_no`, `RecallLot.qty_on_hand`, `RecallCustomerView.shipment_nos` (`TestFaz3TraceChainInvoiceStockAndShipments`) | **Karşılıyor** (ancak Web'den `cut_part` satışı yapılamıyor — bkz. Bulgu 1) |
| 4 Rapor (`/raporlar` + CSV + Yazdır) | `LotProfitability`, `YieldComparison`, `ProductionCosts`, `InventoryValuation` | **Büyük ölçüde karşılıyor** (özet toplamda `service_cost` eksiği — bkz. Bulgu 2) |

### 1.3 Tespit edilen önemli sorunlar (küçük detaylar es geçilmiştir)

1. **[KRİTİK — Web Satış]** `web/src/pages/SalesOrders.tsx:84`: `NewSaleModal` yalnızca `item_type: 'finished'` ürünlerini listeliyor; parçalamadan çıkan `cut_part` (Kuzu But, Pirzola, Dana Bonfile vb.) ve `by_product` ürünleri Web üzerinden **satılamıyor**. Ayrıca `/lots?status=active` çağrısında `limit` parametresi olmadığı için varsayılan 50 lot sınırına takılabiliyor. → **Faz IV (F0), Kişi 3.**
2. **[ÖNEMLİ — Rapor Özeti]** `backend/internal/repo/reports.go:246`: `ReportProductionCosts` özetinde `TotalProducerCost` yalnızca `ProducerExpenseTotal` toplamını alıyor, `ServiceCost` alanını eklemiyor. Sabit hizmet fiyatlı siparişlerde (ör. seed `URT-2026-045`, `467,50 €`) özet kartında `Malzeme + Üretici giderleri ≠ Üretim maliyeti` tutarsızlığı oluşuyor. → **Faz IV (F0), Kişi 2.**
3. **[ORTA — Dış Üretim UX]** `web/src/pages/ProductionOrders.tsx:151`: Yeni dış üretim modalında `Hizmet Birim Fiyatı (€/adet)` alanı boş ve zorunlu başlıyor; kalemli üretici gideri (PDF `P-2001`) akışında `0` girilmesi gerektiği kullanıcıya açık değil. → **Faz IV (F0), Kişi 3.**
4. **[ORTAM NOTU — Kod Hatası Değil]** Yerel çalışma ağacı şu an `feat/faz3-zincir-testi` dalındadır (`origin/main` = `f2d2b48` ile arasında PR #51 `web/` değişiklikleri vardır) ve çalışan Docker konteynerleri Faz III öncesinden kalmıştır (`/api/v1/settings` ve `/api/v1/reports/*` canlıda `404` dönmektedir). Canlı test için `main` çekilip `docker compose up --build -d --wait` (`-v` olmadan) çalıştırılmalıdır.

---

## 2. Faz IV kapsamı (önemli düzeltmeler + 4 yeni özellik)

| Kod | Başlık | Kısa Özet |
|---|---|---|
| **F0** | Önemli hata düzeltmeleri | `SalesOrders` `cut_part`/`by_product` satışı + `SUMMARY_LIMIT`; `ReportProductionCosts` `TotalProducerCost` düzeltmesi (`service_cost + producer_expense_total`); `ProductionOrders` `service_unit_price` varsayılan `0` + ipucu |
| **F1** | Hayvan eklemede **Dana + Koyun** seçimi | Hayvan Girişi modalında tür seçimi (`Koyun` / `Dana`), Dana için `Kemikli` / `Kemiksiz` seçimi, `2000 kg` karkas / `3000 kg` canlı sınırı, Dana ML parçalama tahmini ve Dana kasap şeması (`beef.json`) |
| **F2** | Manuel / otomatik lot + kök lot bağı + her sekmeden lot & hayvan takibi | Hayvan girişinde faturadaki lot numarasını elle girme (boşsa sistem otomatik `KZ-YYYY-NNN` / `DN-YYYY-NNN` üretir); parçalanan tüm et parçalarının aynı `root_lot_id`'ye bağlanması; `GET /lots/{id}/detail` ve `GET /lots/by-no/{lot_no}/detail`; tüm sekmelerde `<LotLink>` ve `/lotlar/:id` detay sayfası |
| **F3** | Aydınlık modda **beyaz sol menü** | Aydınlık temada sol kenar çubuğu beyaz (`#ffffff`), koyu yazı/ikon kontrastlı; koyu modda mevcut koyu kenar çubuğu korunur |
| **F4** | Tüm sayfalarda **`Lotlar` ekranı tasarım dili** | Butonlarda başlangıçta arka plan yok (`variant="subtle"`, hover'da yuvarlak arka plan çıkar); normal durum rozetleri zeminsiz renkli yazı (`StatusText`), yalnız kritik ihlaller dolu kırmızı rozet; özellikle **Dış Üretim** ve **Parçalama** başta olmak üzere tüm sayfalar sadeleştirilir |

---

## 3. Bağlayıcı ortak sözleşme (Faz IV)

### 3.1 Değer kümeleri, sabitler ve etiketler

| Alan | Değerler (API / DB) | Ekranda |
|---|---|---|
| `species` | `lamb`, `beef` | Koyun, Dana |
| `carcass_kind` | `bone_in`, `boneless`, `null` | Kemikli, Kemiksiz (`beef` için varsayılan `bone_in`; `lamb` için `null` zorunlu) |
| `age_class` (`lamb`) | `young`, `yearling`, `adult` | Kuzu (`<12 ay`), Toklu (`12–24 ay`), Koyun (`>24 ay`) |
| `age_class` (`beef`) | `young`, `yearling`, `adult` | Buzağı (`<12 ay`), Dana (`12–24 ay`), Tosun / Sığır (`>24 ay`) |

**Sabitler ve eşlemeler:**
- `maxCarcassWeightKg = 2000` (koyun ve dana için ortak üst sınır)
- `maxLiveWeightKg = 3000`

| `species` | `carcass_kind` | Karkas Ürün Kodu | Reçete `animal_type` | Oto Lot Öneki |
|---|---|---|---|---|
| `lamb` | `null` | `KUZU-BUTUN` | `lamb` (`REC-KUZU-01`) | `KZ` (`KZ-YYYY-NNN`) |
| `beef` | `bone_in` | `TOSUN-KEMIKLI` | `beef_bone_in` (`REC-TOSUN-KEMIKLI`) | `DN` (`DN-YYYY-NNN`) |
| `beef` | `boneless` | `TOSUN-KEMIKSIZ` | `beef_boneless` (`REC-TOSUN-KEMIKSIZ`) | `DN` (`DN-YYYY-NNN`) |

**Parça anahtarları (`part`) ve şema bölgeleri:**
- **`lamb` (değişmez):** `["but", "kol", "sirt", "kaburga", "gerdan", "kiyma", "fire"]`. Şema bölgeleri (`lamb.json`): `gerdan`, `kol`, `sirt`, `kaburga`, `but`.
- **`beef`:** `["bonfile", "antrikot", "roastbeef", "but", "dos", "kaburga", "onkol", "boyun", "kiymalik", "kemik_fire"]`.
  - `boneless` modunda `kemik_fire` tahmini `0.000` döner (et parçaları toplamı = karkas).
  - `bone_in` modunda `kemik_fire` temel oranı Excel `Tüm Tosun Kemikli` referansıyla uyumludur (`~0.1667`).
  - Dana şema bölgeleri (`beef.json` `regions`): `boyun`, `onkol`, `antrikot`, `roastbeef`, `bonfile`, `kaburga`, `dos`, `but` (`kiymalik` ve `kemik_fire` şemada bölge değil, altta/tabloda gösterilir).

### 3.2 Veritabanı: migration `000016_faz4_beef_intake_and_lot_tracking` (sahibi: Kişi 2)

`backend/migrations/000016_faz4_beef_intake_and_lot_tracking.up.sql`:

```sql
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
```

`backend/migrations/000016_faz4_beef_intake_and_lot_tracking.down.sql`:

```sql
ALTER TABLE lot
  DROP FOREIGN KEY fk_lot_root,
  DROP KEY ix_lot_root,
  DROP COLUMN root_lot_id;

ALTER TABLE animal_intake
  DROP COLUMN manual_lot_no,
  DROP COLUMN carcass_kind;
```

### 3.3 ML sözleşmesi (`POST /predict/intake`, sahibi: Kişi 1)

- `IntakeRequest` güncellemesi:
  - `species: Literal["lamb", "beef"]`
  - `carcass_kind: Literal["bone_in", "boneless"] | None = None` (`beef` için boşsa `bone_in`; `lamb` için gönderilmemeli)
  - `carcass_weight_kg`: `<= 2000`, `live_weight_kg`: `<= 3000`
  - `supplier_cutting_history[].parts: dict[str, PartKg]` (`lamb` için 7 anahtar, `beef` için 10 anahtar; eski `lamb` istemcileri birebir uyumlu kalır)
- `IntakeResponse`: mevcut şekil değişmez (`model`, `carcass`, `dressing_ratio`, `parts[]`, `unknown_fields`, `supplier_history_used`, `warnings`).
  - `beef` + `bone_in`: `parts` 10 elemanlı sabit sırada (`bonfile`..`kiymalik`, `kemik_fire`).
  - `beef` + `boneless`: `parts` 10 elemanlı (`kemik_fire` `low=mid=high="0.000"`).
- Veri ve model:
  - `400` sentetik dana (`250–1200 kg` canlı / orantılı karkas; Excel temel oranları + cinsiyet/yaş/yağlılık/tedarikçi etkileri).
  - `IntakeCuttingBeefRidge` ve `DressingBeefRidge` modelleri + %80 conformal kantiller + tedarikçi geçmişinden öğrenme (`k=5`, `n>=10` kendi hatası).

### 3.4 Backend REST API sözleşmesi (sahibi: Kişi 2)

1. **`POST /api/v1/animal-intakes` ve `PATCH /api/v1/animal-intakes/{id}`:**
   - Ek alanlar: `"species": "lamb" | "beef"`, `"carcass_kind": "bone_in" | "boneless" | null`, `"manual_lot_no": "FAT-DANA-2026-01" | null`.
   - `manual_lot_no`: opsiyonel, `trim`, en fazla `40` karakter; `draft` ve (canlı) `received` durumunda değiştirilebilir, lot oluştuktan sonra kilitlidir (`409`).
2. **`POST /api/v1/animal-intakes/{id}/receive` ve `.../slaughter`:**
   - Opsiyonel istek alanı: `"lot_no": "..."` (verilirse `manual_lot_no`'yu ezer).
   - `lot_no` ve `manual_lot_no` ikisi de boşsa sistem otomatik üretir (`KZ-YYYY-NNN` koyun, `DN-YYYY-NNN` dana).
   - Seçilen manuel lot no veritabanında zaten varsa **`409 Conflict`** döner (`lot_no` çakışması).
   - Oluşan alış lotunun `root_lot_id` değeri kendisidir (`id`).
3. **Kök lot yayılımı (`repo/cutting.go`, `repo/lots.go`):**
   - `createPurchaseLotInTx`: yeni alış lotunda `root_lot_id = lotID`.
   - `CloseCuttingOrder`: tüm giriş lotlarının aynı `root_lot_id` değeri varsa çıktı parçalarının `root_lot_id` alanı o değere atanır (birden çok farklı kök hayvan birleştirilmişse `NULL` kalır; izlenebilirlik `lot_link` üzerinden tüm kökleri zaten verir).
   - `Lot` JSON ek alanları: `"root_lot_id": string | null`, `"root_lot_no": string | null`.
   - `GET /api/v1/lots?q=...`: `lot_no`, `item.code`, `item.name` yanında **`root_lot.lot_no`** eşleşmesinde de arama yapar (bir hayvanın lot no'su arandığında parçalanmış tüm parçaları döner).
4. **Lot ve Hayvan Takip Detayı uç noktaları:**
   - `GET /api/v1/lots/{id}/detail`
   - `GET /api/v1/lots/by-no/{lot_no}/detail`
   - Yanıt JSON şekli:

```json
{
  "lot": { "...tam Lot nesnesi (root_lot_id, root_lot_no, balances dahil)..." },
  "root_lot": {
    "id": "...", "lot_no": "FAT-DANA-2026-01", "item_code": "TOSUN-KEMIKLI",
    "item_name": "Tüm Tosun (Kemikli)", "received_or_produced_at": "2026-12-16",
    "supplier_name": "Yayla Hayvancılık", "invoice_no": "INV-2026-01"
  },
  "animal_origins": [{
    "intake_id": "...", "intake_no": "HG-2026-001", "species": "beef",
    "carcass_kind": "bone_in", "mode": "carcass", "status": "received",
    "supplier_id": "...", "supplier_name": "Yayla Hayvancılık", "invoice_no": "INV-2026-01",
    "weighed_at": "2026-12-16T09:00:00Z", "carcass_weight_kg": "1200.000", "carcass_state": "cold",
    "total_cost": "8580.00", "sex": "male", "age_class": "yearling", "fat_class": "medium",
    "lot_id": "...", "lot_no": "FAT-DANA-2026-01"
  }],
  "sibling_lots": [{
    "lot_id": "...", "lot_no": "DAN-ANTRIKOT-2026-001", "item_code": "DANA-ANTRIKOT",
    "item_name": "Dana Antrikot", "qty_on_hand": "100.000", "initial_qty": "100.000",
    "uom": "kg", "unit_cost": "11.0000", "status": "active"
  }],
  "cutting_orders": [{ "id": "...", "order_no": "CUT-2026-001", "recipe_name": "Tüm tosun parçalama (kemikli)", "role": "produced_by", "cut_at": "...", "status": "closed" }],
  "production_orders": [{ "id": "...", "order_no": "URT-2026-001", "product_name": "Narin Sucuk 1 kg", "role": "consumed_in", "status": "closed" }],
  "trace_backward": { "...TraceBackwardResponse..." },
  "trace_forward": { "...TraceForwardResponse..." },
  "movements": [ "...en yeni 100 StockMovement..." ]
}
```

   Not: `animal_origins` hem lotun kendisiyle hem de `WITH RECURSIVE` geriye izleme atasındaki tüm lotlarla eşleşen `animal_intake` kayıtlarını döner (sucuk paketinden bile kaynak dana/koyun fişlerine ulaşılır).
5. **Rapor düzeltmesi (F0):**
   - `GET /api/v1/reports/production-costs`: `summary.total_producer_cost = SUM(service_cost + producer_expense_total)` (böylece `total_material_cost + total_producer_cost == total_herstellkosten`).

### 3.5 Görsel tasarım ve tema sözleşmesi (F3 + F4, sahibi: Kişi 3; `beef.json` sahibi: Kişi 1)

1. **Aydınlık modda beyaz sol menü (`web/src/app.css`):**
   - `:root` (aydınlık mod):
     ```css
     --side-bg: #ffffff;
     --side-text: #141210;
     --side-dim: #6b6458;
     --side-hover: rgb(20 18 16 / 0.06);
     --side-line: var(--app-border);
     ```
   - `[data-mantine-color-scheme='dark']` (koyu mod — korunur):
     ```css
     --side-bg: var(--mantine-color-dark-9);
     --side-text: #f3efe6;
     --side-dim: rgb(243 239 230 / 0.62);
     --side-hover: rgb(243 239 230 / 0.08);
     --side-line: rgb(243 239 230 / 0.1);
     ```
2. **Global `Lotlar` tasarım dili (`web/src/theme.ts` ve `components/StatusText.tsx`):**
   - `Button` ve `ActionIcon` varsayılanı: **`variant: 'subtle'`**, **`radius: 'xl'`** → başlangıçta arka plan şeffaftır, yalnızca fareyle üzerine gelindiğinde (`:hover`) yuvarlak arka plan belirir.
   - Modal içi ikincil "Vazgeç" düğmeleri de `variant="subtle"` olur.
   - Yeni ortak bileşen `StatusText`: normal durumlar (Taslak, Sevk Edildi, Teslim Alındı, Kapandı, Aktif, Açık, İncelendi vb.) **arka plansız düz renkli kalın metin** olarak gösterilir (`LotStatusBadge` mantığıyla birebir aynı).
   - Dolu kırmızı `Badge variant="filled"` **yalnızca** kritik uyarı/ihlallerde kullanılır (`Bloke`, `Geri çağrıldı`, `Tutar uyuşmazlığı`, `Bloke lot satışı`, `Eksi stok ihlali`).
   - Gereksiz `Badge variant="light"`, `Button variant="filled" / "default" / "light"` ve gereksiz kutu arka planları başta **Dış Üretim** ve **Parçalama** olmak üzere tüm 25 sayfadan temizlenir.
   - Tablolar `Lots.tsx` kalıbını kullanır (`striped highlightOnHover withTableBorder`, sade hücre hiyerarşisi, `compact-sm` hover satır eylemleri).
3. **Evrensel `<LotLink>` kuralı:**
   - Ortak bileşen `web/src/components/LotLink.tsx`: `<LotLink lotId={...} lotNo={...} />` → `lotId` varsa `/lotlar/${lotId}`, yoksa `/lotlar/no/${encodeURIComponent(lotNo)}` bağlantısı üretir.
   - Uygulamadaki hiçbir sekmede (Parçalama, Dış Üretim, Satış/Sevkiyat, Stok Hareketleri, Alışlar, Hayvan Girişi, Raporlar, Yeniden İşleme, İzlenebilirlik, Geri Çağırma) düz metin veya `/lotlar?q=...` aramasına giden lot numarası kalmaz.

---

## 4. Dosya sahipliği tablosu (çakışmasız 3 kişilik dağılım)

| Kişi | Alan | Sahip Olduğu Dosyalar |
|---|---|---|
| **Kişi 1** | ML Dana Modeli + `beef.json` Kasap Şeması + Android Uyumu | `ml/data/generate_intake.py` (veya `generate_intake_beef.py`), `ml/app/datasets.py`, `ml/app/intake.py`, `ml/app/main.py`, `ml/train/train_intake.py`, `ml/models_store/*`, `ml/tests/test_intake_beef.py`, `ml/tests/test_api.py`, `docs/ml-report.md`<br>`web/src/assets/carcass/beef.json`, `android/app/src/main/assets/carcass/beef.json`<br>`android/app/src/main/java/com/avatar/lotsales/data/net/PlannerApi.kt`, `ui/CarcassDiagram.kt`, `ui/IntakesScreen.kt`, `res/values/strings.xml`, `test/.../CarcassAssetsTest.kt` |
| **Kişi 2** | Backend (Migration `000016`, Dana Hayvan Girişi, Manuel/Oto Lot, Kök Lot, Lot Detay API, Rapor Özeti Düzeltmesi) | `backend/migrations/000016_faz4_beef_intake_and_lot_tracking.{up,down}.sql`<br>`backend/internal/domain/animal_intake.go`, `entities.go`, `lot_detail.go`<br>`backend/internal/mlclient/*`<br>`backend/internal/repo/animal_intake.go`, `cutting.go`, `lots.go`, `reports.go`<br>`backend/internal/http/lot_detail_handlers.go`, `router.go`<br>`backend/internal/integration/animal_intake_test.go`, `lot_detail_test.go`, `cutting_test.go`, `reports_test.go`<br>`backend/api/openapi.yaml`, `docs/api-contract.md` |
| **Kişi 3** | Web (Beyaz Sol Menü + Tüm Sayfalarda `Lotlar` Tasarım Dili + Dana/Koyun & Manuel Lot Formu + `/lotlar/:id` Takip + F0 Web Düzeltmeleri) | `web/src/` dizininin tamamı (**`web/src/assets/carcass/beef.json` hariç** — Kişi 1'den PR-1 ile gelir): `app.css`, `theme.ts`, `App.tsx`, `lib/api.ts`, `lib/animalIntake.ts`, `lib/messages.ts`, `components/StatusText.tsx`, `components/LotLink.tsx`, `components/CarcassDiagram.tsx`, `components/NewAnimalIntakeModal.tsx`, `components/IntakeForecast.tsx`, `components/IntakePrintForecast.tsx`, `pages/LotDetail.tsx` ve tüm mevcut sayfalar |

---

## 5. Kişi 1 — ML Dana Modeli, `beef.json` ve Android

### 5.1 Adım adım görevler

1. **Dana kasap şeması (`beef.json` — PR-1):**
   - `web/src/assets/carcass/beef.json` ve `android/app/src/main/assets/carcass/beef.json` dosyalarını birebir aynı içerikle oluştur.
   - 8 bölge: `boyun`, `onkol`, `antrikot`, `roastbeef`, `bonfile`, `kaburga`, `dos`, `but` (`species: "beef"`, `viewBox`, `outline`, `decor`, `labelAt`).
   - `CarcassAssetsTest.kt` içine `beef.json` web/android eşitlik ve bölge doğrulama testini ekle.
2. **ML `/predict/intake` Dana sözleşmesi (PR-1):**
   - `ml/app/main.py`: `species: Literal["lamb", "beef"]`, `carcass_kind: Literal["bone_in", "boneless"] | None = None`, `carcass_weight_kg <= 2000`, `live_weight_kg <= 3000`, `supplier_cutting_history[].parts: dict[str, PartKg]`.
   - `lamb` mevcut davranışına dokunma.
3. **Sentetik Dana verisi ve gerçek model (PR-3):**
   - `400` dana üreticisi: ağırlık `250–1200 kg`, Excel `Kemikli`/`Kemiksiz` temel oranları + cinsiyet/yaş/yağlılık/tedarikçi etkileri.
   - `IntakeCuttingBeefRidge` + `DressingBeefRidge` eğitimi, %80 conformal kantiller, `metadata.json` kaydı.
   - `ml/app/intake.py`: `beef` için `bone_in` (10 parça, `kemik_fire` dahil) ve `boneless` (`kemik_fire = 0.000`, kalan 9 parça toplamı = karkas).
4. **Android uyumu (PR-3):**
   - `PlannerApi.kt`: `IntakeDto` içine opsiyonel `carcassKind: String? = null` ve `manualLotNo: String? = null`.
   - `CarcassDiagram.kt` ve `IntakesScreen.kt`: `species == "beef"` ise `beef.json` çiz, `Dana` rozeti/etiketi ve 10 parçayı göster.
5. **Testler ve dokümantasyon:**
   - `ml/tests/test_intake_beef.py` (`bone_in` ve `boneless`, ağırlık toplamı korunumu, tedarikçi geçmişi öğrenmesi), `ml/tests/test_api.py`, `docs/ml-report.md` (Dana kapsama metrikleri).

### 5.2 Kişi 1 — Bitti tanımı

- [ ] PR-1 (`beef.json` + `/predict/intake` Dana sözleşmesi) Gün 2'de `main`'de.
- [ ] PR-3 (gerçek Dana modeli + Android + testler + rapor) Gün 7'de `main`'de.
- [ ] `pytest` ve `gradlew testDebugUnitTest` yeşil.
- [ ] `lamb` için eski API/test yanıtları değişmeden çalışıyor.

---

## 6. Kişi 2 — Backend (`000016`, Dana, Manuel/Oto Lot, Kök Lot, Lot Detay ve F0)

### 6.1 Adım adım görevler

1. **Migration `000016_faz4_beef_intake_and_lot_tracking`:** Bölüm 3.2 DDL'ini birebir yaz; `up` → `down` → `up` doğrula.
2. **Rapor özet düzeltmesi (F0):** `backend/internal/repo/reports.go:246` içinde `TotalProducerCost` değerini `service_cost + producer_expense_total` olarak topla (`TotalMaterialCost + TotalProducerCost == TotalHerstellkosten`); `reports_test.go` ile sabit hizmet fiyatlı (`service_unit_price > 0`) senaryoyu doğrula.
3. **Dana hayvan girişi ve manuel/otomatik lot (`domain/animal_intake.go`, `repo/animal_intake.go`):**
   - `intakeSpecies = set("lamb", "beef")`, `carcassKinds = set("bone_in", "boneless")`.
   - `SpeciesCarcassItemCode`: `lamb` → `KUZU-BUTUN`, `beef`+`bone_in` → `TOSUN-KEMIKLI`, `beef`+`boneless` → `TOSUN-KEMIKSIZ`.
   - `maxCarcassWeightKg = 2000`, `maxLiveWeightKg = 3000`.
   - `manual_lot_no` alanı: `POST`/`PATCH` ile alınır (`draft` veya canlı `received`); `receive`/`slaughter` istekte `lot_no` gönderirse onu, yoksa `manual_lot_no`'yu, ikisi de boşsa `nextSequenceNo("KZ")` / `nextSequenceNo("DN")` kullanır. Çakışan lot numarasında `409`.
   - `latestRecipeID` ve `recipePartInfo` `beef` için `beef_bone_in` / `beef_boneless` reçetesini ve 10 parça anahtarını (`bonfile`..`kemik_fire`) destekler.
   - `mlclient`: `carcass_kind` alanını ve `dict[str, string]` geçmiş parça haritasını destekler.
4. **Kök lot (`root_lot_id`) yayılımı (`repo/lots.go`, `repo/cutting.go`, `domain/entities.go`):**
   - `Lot` struct ve `lotSelect` sorgusuna `root_lot_id`, `root_lot_no` ekle.
   - `createPurchaseLotInTx`: alış lotunda `root_lot_id = lotID`.
   - `CloseCuttingOrder`: tüm giriş lotlarının `root_lot_id` (yoksa kendi `id`) değeri ortaksa çıktı lotlarına aynı `root_lot_id` değerini yaz.
   - `ListLots`: `q` filtresine `root_lot.lot_no LIKE ?` ekle.
5. **Lot ve Hayvan Takip Detay API (`domain/lot_detail.go`, `repo/lots.go`, `http/lot_detail_handlers.go`, `router.go`):**
   - `GET /api/v1/lots/{id}/detail` ve `GET /api/v1/lots/by-no/{lot_no}/detail` uç noktalarını Bölüm 3.4 JSON şekline birebir uygula.
   - `animal_origins` listesini hem doğrudan lotun `animal_intake` kaydından hem `WITH RECURSIVE` geriye izleme atalarındaki tüm `animal_intake` kayıtlarından üret.
   - `sibling_lots` listesini aynı `cutting_order` (veya aynı `root_lot_id`) altındaki kardeş parçalardan üret.
   - Açık `rows` varken aynı bağlantıda/tx'te iç içe sorgu açmama kuralına uy.
6. **Sözleşme ve testler:**
   - `backend/api/openapi.yaml` ve `docs/api-contract.md` güncelle.
   - `integration/animal_intake_test.go`: Dana `bone_in` (`1200 kg`) ve `boneless` (`1000 kg`), manuel lot `FAT-DANA-2026-01`, boş bırakılınca oto `DN-<yıl>-001`, çakışan manuel lot `409`.
   - `integration/lot_detail_test.go`: `FAT-DANA-2026-01` → parçalama → tüm parçalarda aynı `root_lot_id`; `GET /lots?q=FAT-DANA-2026-01` tüm parçaları getirir; `GET /lots/{danaBonfileID}/detail` içinde Dana hayvan fişi, fatura no ve kardeş parçalar görünür; sucuk lotunun `detail` yanıtında hem Koyun hem Dana hayvan fişi görünür.
   - `integration/reports_test.go`: sabit `service_unit_price` içeren siparişte `total_material_cost + total_producer_cost == total_herstellkosten`.

### 6.2 Kişi 2 — Bitti tanımı

- [ ] PR-2 Gün 5'te `main`'de.
- [ ] Migration `000016` `up` → `down` → `up` sorunsuz.
- [ ] `go test -count=1 ./...` (gerçek `avatar_test` ile) tamamen yeşil.
- [ ] `openapi.yaml` ve `docs/api-contract.md` güncel.

---

## 7. Kişi 3 — Web (Beyaz Sol Menü, `Lotlar` Tasarım Dili, Dana/Koyun, Manuel Lot, `/lotlar/:id` ve F0)

Web derlemesi Docker (`node:22-alpine`) veya kurulu yerel `web/node_modules` üzerinden `npm.cmd run typecheck` ve `npm run build` ile doğrulanır.

### 7.1 Adım adım görevler

1. **Aydınlık mod beyaz sol menü (F3 — `web/src/app.css`):**
   - Bölüm 3.5.1'deki `:root` `--side-*` token'larını uygula.
   - Koyu mod token'larını koru; her iki temada aktif satır, hover ve uyarı sayacı (`rail-count`) kontrastını doğrula.
2. **Global `Lotlar` tasarım dili (F4 — `web/src/theme.ts`, `components/StatusText.tsx`):**
   - `Button` ve `ActionIcon` varsayılanını `variant: 'subtle'`, `radius: 'xl'` yap (başlangıçta arka plan görünmez, hover'da yuvarlak arka plan çıkar).
   - `StatusText` bileşenini ekle: normal durumlar zeminsiz renkli kalın metin; yalnız kritik ihlaller (`Bloke`, `Geri çağrıldı`, `Tutar uyuşmazlığı`, `Bloke lot satışı`, `Eksi stok ihlali`) kırmızı dolu `Badge`.
   - Özellikle **Dış Üretim** (`ProductionOrders.tsx`, `ProductionOrderDetail.tsx`) ve **Parçalama** (`CuttingOrders.tsx`, `CuttingOrderDetail.tsx`, `CuttingRecipes.tsx`) olmak üzere **tüm sayfalarda** gereksiz `Badge variant="light"`, `Button variant="filled" / "default" / "light"` ve gereksiz kutu/şerit arka planlarını temizle.
3. **Önemli hata düzeltmeleri (F0):**
   - `web/src/pages/SalesOrders.tsx`: `NewSaleModal` ürün sorgusunda `finished` yanında `cut_part` ve `by_product` ürünlerini de listele; `/lots?status=active` çağrısına `limit: String(SUMMARY_LIMIT)` ekle.
   - `web/src/pages/ProductionOrders.tsx`: `NewOrderModal` içinde `serviceUnitPrice` varsayılanını `0` yap ve `"Kalemli üretici gideri kullanacaksanız 0 bırakın"` açıklaması ekle.
4. **Dana + Koyun hayvan ekleme ve manuel lot (F1 + F2):**
   - `lib/api.ts`, `lib/animalIntake.ts`: `AnimalSpecies = 'lamb' | 'beef'`, `CarcassKind = 'bone_in' | 'boneless'`, türe göre `age_class` etiketleri, Dana 10 parça etiketleri, `manual_lot_no` alanları.
   - `components/NewAnimalIntakeModal.tsx`: en üstte **Hayvan türü** `SegmentedControl` (**Koyun** / **Dana**); `Dana` seçilince **Kemikli / Kemiksiz** seçimi ve **Faturadaki Lot No (opsiyonel — boşsa otomatik oluşturulur)** alanı.
   - `pages/AnimalIntakes.tsx`: tabloya `Tür` sütunu, tür filtre çipleri (`Koyun` / `Dana`).
   - `pages/AnimalIntakeDetail.tsx`: "Teslim al" ve "Kesimi kaydet" modallarında `Lot No` alanı (fişteki `manual_lot_no` ön dolu, değiştirilebilir, boşsa otomatik); fişte tür + kemikli/kemiksiz bilgisi.
   - `components/CarcassDiagram.tsx`, `components/IntakeForecast.tsx`, `components/IntakePrintForecast.tsx`: `species === 'beef'` olduğunda Kişi 1'in `beef.json` şemasını ve 10 parçayı çiz (`kiymalik` + `kemik_fire` altta/tabloda).
5. **Lot & Hayvan Takip Detay sayfası ve evrensel `<LotLink>` (F2):**
   - `App.tsx`: `/lotlar/:id` ve `/lotlar/no/:lotNo` rotaları.
   - `components/LotLink.tsx`: ortak tıklanabilir lot bağlantısı.
   - `pages/LotDetail.tsx`: tek ekranda:
     - Lot özeti (lot no, ürün, durum, kalan/ilk miktar, birim maliyet, depo bakiyeleri, `Kök lot` bağlantısı).
     - **Kaynak Hayvan(lar)** kartı (`animal_origins`: tür, kemikli/kemiksiz, tedarikçi, fatura no, tartım tarihi, karkas ağırlığı, maliyet, cinsiyet/yaş/yağlılık + fişe git bağlantısı).
     - **Aynı Hayvandan Çıkan Kardeş Parçalar** tablosu (`sibling_lots`, hepsi tıklanabilir `<LotLink>`).
     - **İlgili İşlemler** (parçalama ve dış üretim emirleri).
     - **İleri / Geri İzleme** ve **Stok Hareketleri**.
   - **Tüm sayfalardaki** (`Lots`, `CuttingOrders`, `CuttingOrderDetail`, `ProductionOrders`, `ProductionOrderDetail`, `SalesOrders`, `SalesOrderDetail`, `StockMovements`, `PurchaseReceiptDetail`, `AnimalIntakes`, `AnimalIntakeDetail`, `Traceability`, `RecallDetail`, `Recalls`, `Reprocess`, `components/reports/*`) lot numaralarını `<LotLink>` ile değiştir.
   - `Lots.tsx` satırlarında parça lotlarının altında küçük `Kök: <LotLink>` bilgisi göster.

### 7.2 Kişi 3 — Bitti tanımı

- [ ] PR-4 Gün 8'de `main`'de.
- [ ] Aydınlık modda sol menü beyaz; koyu modda koyu; kontrast sorunu yok.
- [ ] Tüm sayfalarda (özellikle Dış Üretim ve Parçalama) butonların arka planı başta görünmüyor, hover'da çıkıyor; gereksiz arka plan/rozet yok.
- [ ] Web'den `cut_part` (ör. `Dana Bonfile`) satışı yapılabiliyor.
- [ ] Herhangi bir sekmeden herhangi bir et parçası/lot tıklandığında `/lotlar/:id` açılıyor ve kaynak hayvan + kardeş parçalar görünüyor.
- [ ] `npm run build` (Docker `node:22-alpine`) sıfır hata ile geçiyor.

---

## 8. Dal adları, takvim ve PR sırası

| Kişi | Dal | Teslim |
|---|---|---|
| Kişi 1 | `feat/faz4-dana-ml-assets` | PR-1 (Gün 2: `beef.json` + ML Dana sözleşmesi), PR-3 (Gün 7: gerçek Dana modeli + Android) |
| Kişi 2 | `feat/faz4-backend-dana-lot` | PR-2 (Gün 5: `000016` + Dana backend + manuel/oto lot + kök lot + `/lots/{id}/detail` + rapor düzeltmesi) |
| Kişi 3 | `feat/faz4-web-tasarim-takip` | PR-4 (Gün 8: beyaz sol menü + `Lotlar` tasarımı + Dana/Koyun + manuel lot + `/lotlar/:id` + `<LotLink>` + F0) |

Bağımlılık kuralları:
- PR-1 (`beef.json` + ML API şekli) önce `main`'e girer; Kişi 2 (PR-2) ve Kişi 3 (PR-4) bunun üzerine çalışır.
- Kişi 3, PR-2 gelene kadar Bölüm 3.4 sözleşme JSON'larıyla tasarım ve bileşenleri geliştirir; PR-2 `main`'e girince gerçek API'ye karşı uçtan uca doğrular.

---

## 9. Ortak kabul senaryosu (PR'lar `main`'e girdikten sonra)

1. `main` çekilir, `docker compose up --build -d --wait` (`-v` olmadan) ile `000016` uygulanır; tüm servisler sağlıklı.
2. **Aydınlık / koyu mod sol menü:** Aydınlık modda sol menü beyaz ve tüm simgeler/yazılar yüksek kontrastlı; koyu modda koyu.
3. **`Lotlar` tasarım dili:** Dış Üretim, Parçalama ve diğer tüm sekmeler `Lotlar` ile aynı sade görünümde; butonların arka planı başta görünmez, hover'da yuvarlak arka plan çıkar; gereksiz kutu/rozet arka planı yok.
4. **Dana + manuel lot:** Hayvan Girişi → Yeni → **Dana** → `Kemikli`, `1200 kg`, faturadaki lot no **`FAT-DANA-2026-01`** → Dana kasap şeması ve 10 parça tahmini görünür → Teslim Al → oluşan lot no birebir `FAT-DANA-2026-01`.
5. **Dana + otomatik lot:** İkinci Dana girişinde lot alanı boş bırakılır → Teslim Al → sistem otomatik `DN-<yıl>-001` üretir.
6. **Kök lot bağı:** `FAT-DANA-2026-01` parçalanır (`REC-TOSUN-KEMIKLI`) → oluşan 9 et parçasının hepsinin `root_lot_id` değeri `FAT-DANA-2026-01` olur; `Lotlar` aramasında `FAT-DANA-2026-01` yazılınca tüm parçalar gelir.
7. **Parça satışı (F0):** Satış/Sevkiyat → Yeni Satış → `Dana Bonfile` (`cut_part`) seçilip satılabiliyor.
8. **Evrensel lot & hayvan takibi:** Parçalama, Dış Üretim, Satış, Stok Hareketleri, Raporlar veya İzlenebilirlik sekmelerinin herhangi birinden bir parça et veya sucuk lotuna tıklayınca `/lotlar/:id` açılır; kaynak Dana/Koyun fişi, fatura no, tedarikçi, kardeş parçalar ve ileri/geri zincir tek ekranda görünür.
9. **Rapor özeti (F0):** Raporlar → Üretim ve Tam Maliyet sekmesinde sabit hizmet fiyatlı siparişler dahil `Malzeme + Üretici giderleri == Üretim maliyeti`.
10. **Tüm test takımları yeşil:** `go test -count=1 ./...` (`avatar_test` ile), `pytest`, Web `npm run build`, Android `gradlew testDebugUnitTest`.
