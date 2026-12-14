# Hayvan Girişi ve Parçalama Tahmini — Ekip Görev Dosyası (v1)

Bu dosya üç kişilik ekibin bu özelliği **paralel** geliştirip sonunda **tek noktada birleştirmesi** için yazıldı.
Her ekip üyesi bu dosyanın tamamını kendi yapay zekâ asistanına verir ve yalnızca kendi bölümünü uygular.

---

## 0. Bu dosyayı okuyan yapay zekâya talimat

1. Bu dosya **bağlayıcı sözleşmedir**. Bölüm 4'teki tablolar, alan adları, değer kümeleri, uç noktalar ve JSON
   şekilleri birebir uygulanır. Ad değiştirme, alan ekleme/çıkarma, tip değiştirme yapma.
2. Kullanıcın hangi kişi olduğunu (Kişi 1, 2 veya 3) ondan öğren ve **yalnızca o kişinin bölümündeki** işleri yap.
   Bölüm 5'teki dosya sahipliği tablosunda başka kişiye ait dosyalara dokunma.
3. Burada açıkça yazmayan bir ayrıntıda, depodaki mevcut kodun kalıbını izle (aynı paketteki benzer dosyaya bak).
   Sözleşmeyi değiştirmek gerektiğine karar verirsen **kodu yazmadan önce** kullanıcına söyle; sözleşme değişikliği
   bu dosyayı güncelleyen ayrı bir PR ile yapılır ve diğer iki kişiye haber verilir.
4. Mevcut davranışı bozma: mevcut uç noktalar, mevcut ML uç noktası `/predict/cutting`, golden dosyalar ve mevcut
   testler aynen çalışmaya devam etmeli. Bu özellik **eklemedir**.
5. Seed kayıt sayısı değişmez: `docker compose logs seed` çıktısı yine `olusturulan=49` olmalı. Seed'e yeni kayıt
   ekleme; yalnızca Bölüm 7'de yazılan alan güncellemesi yapılır.
6. Kendi bölümünün sonundaki "Bitti tanımı" maddelerinin hepsi sağlanmadan işi bitmiş sayma.

---

## 1. Amaç ve kapsam

İşletme hayvanı **bütün olarak** alır ve kendisi parçalar. Hayvan iki şekilde alınabilir:

- **Canlı** alım: hayvan canlı tartılır, fiyat çoğunlukla canlı kg veya baş başına belirlenir. Kesimden sonra karkas
  tartılır.
- **Kesilmiş (karkas)** alım: hayvan kesilmiş hâlde, karkas olarak tartılır; fiyat karkas kg veya baş başına.

Bu sürümde (v1) yapılacaklar:

| # | Parça | Açıklama |
|---|---|---|
| A | Hayvan Giriş Fişi | Tartıya dayalı, fatura benzeri belge. İki mod, her modun kendi parametre ekranı. |
| B | Parçalama tahmini | Fişteki bilgilerle parça başına kg **aralığı**, karkas tahmini (canlıda), maliyet ve kâr. |
| C | Fişten stoğa | Kesilmiş modda "Teslim al", canlı modda "Kesimi kaydet" ile mevcut alış akışından karkas lotu oluşur. |
| D | Kendi kesimlerinden öğrenme | Kapanan parçalama emirlerinin gerçek ağırlıkları, aynı tedarikçinin sonraki tahminlerini düzeltir. |
| E | Stok simgeleri ve stok haritası | Ürünlere kesim tipi; Android'de simgeli stok ve kasap şeması üzerinde stok haritası. |

Bu sürümde **yapılmayacaklar** (kimse başlamaz): talebe göre parçalama planı (doğrusal programlama), dana/sığır
ve diğer türler, fotoğraftan tahmin, bir fişte birden çok hayvan, canlı hayvanın stok olarak tutulması, sakatat/deri
gibi yan ürünlerin tahmini, internetten veri toplama. Bunlar Bölüm 12'de "sonraki sürüm" olarak listelendi.

Ayrıntılar (örneğin fişe eklenecek yeni alanlar) sonradan eklenecek; bu sürüm genel mantığı kurar ve genişlemeye
açık olacak şekilde, yeni alanların migration ile eklenmesine uygun tasarlanır.

---

## 2. Terimler

| Terim | Anlamı | Sistemdeki karşılığı |
|---|---|---|
| Hayvan Giriş Fişi | Bir hayvanın alımına ait tartı ve fiyat belgesi | `animal_intake` tablosu, numara `HG-YYYY-NNN` |
| Canlı ağırlık | Kesim öncesi tartılan ağırlık (kg) | `live_weight_kg` |
| Karkas ağırlığı | Kesilmiş, iç organları alınmış gövdenin ağırlığı (kg) | `carcass_weight_kg` |
| Karkas randımanı | karkas ağırlığı ÷ canlı ağırlık | ML'de `dressing_ratio` |
| Sıcak / soğuk karkas | Kesimden hemen sonra (sıcak) veya soğutulduktan sonra (soğuk) tartım | `carcass_state` = `hot` / `cold` |
| Soğuk eşdeğeri | Sıcak karkas ağırlığının soğuma firesi düşülmüş hâli: sıcak × (1 − 0,02) | Backend hesaplar, ML'e hep soğuk eşdeğeri gider |
| Bilmiyorum | İsteğe bağlı gözlem alanının boş bırakılması | Alan değeri `null` |
| Tahmin aralığı | Gerçek değerin yaklaşık %80 olasılıkla düştüğü aralık | `low`, `mid`, `high` |
| Tedarikçi geçmişi | Aynı tedarikçiden önceki hayvanların gerçek sonuçları | Backend toplar, ML'e istekte gönderir |
| Kesim tipi | Bir ürünün hangi kesim/parça olduğu | `item.cut_type` |

---

## 3. Uçtan uca akış

### 3.1 Kesilmiş (karkas) alım

```
Taslak fiş (draft)  --"Teslim al" (depo seçilir)-->  Teslim alındı (received)
   |                                                    |  alış fişi (AF-...) + karkas lotu (KZ-...) oluşur
   |                                                    v
   +--"İptal"--> İptal (cancelled)          "Parçalama emri oluştur" --> mevcut parçalama akışı (CUT-...)
                                                         emir kapanınca gerçek ağırlıklar öğrenmeye girer
```

### 3.2 Canlı alım

```
Taslak (draft) --"Teslim al"--> Teslim alındı (received) --"Kesimi kaydet" (karkas tartılır, depo seçilir)--> Kesildi (slaughtered)
   |                                |                                        alış fişi + karkas lotu oluşur
   +--"İptal"--> İptal              +--"İptal"--> İptal                       "Parçalama emri oluştur" --> mevcut akış
```

Canlı modda "Teslim al" stok oluşturmaz (canlı hayvan stok değildir); yalnızca durumu değiştirir. Stok, kesim
kaydedilince karkas lotu olarak oluşur.

### 3.3 Tahmin

Tahmin her durumda (İptal hariç) fiş sayfasında görünür ve her açılışta yeniden hesaplanır (saklanmaz):

- Kesilmiş modda karkas ağırlığı bilinir; parçalar tahmin edilir.
- Canlı modda kesim öncesi karkas ağırlığı ve randıman da tahmin edilir; kesimden sonra ölçülen karkas kullanılır.
- Gözlem alanları (cinsiyet, yaş sınıfı, yağlılık) boşsa aralık geniş, doluysa daha dar olur.
- Aynı tedarikçiden önceki kesimler varsa aralık zamanla daralır.

---

## 4. Ortak sözleşme (bağlayıcı)

### 4.1 Değer kümeleri ve Türkçe etiketler

| Alan | Değerler (API ve DB) | Ekranda |
|---|---|---|
| `mode` | `live`, `carcass` | Canlı, Kesilmiş (karkas) |
| `status` | `draft`, `received`, `slaughtered`, `cancelled` | Taslak, Teslim alındı, Kesildi, İptal |
| `species` | `lamb` (v1'de tek değer) | Kuzu |
| `price_basis` | `per_kg`, `per_head` | Kg başına, Baş başına |
| `carcass_state` | `hot`, `cold` | Sıcak, Soğuk |
| `sex` | `male`, `female`, `null` | Erkek, Dişi, Bilmiyorum |
| `age_class` | `young`, `yearling`, `adult`, `null` | Kuzu (12 aydan küçük), Toklu (12–24 ay), Koyun (24 aydan büyük), Bilmiyorum |
| `fat_class` | `lean`, `medium`, `fat`, `null` | Az yağlı, Orta, Yağlı, Bilmiyorum |
| `cut_type` | `but`, `kol`, `sirt`, `kaburga`, `gerdan`, `kiyma`, `fire`, `sucuk`, `other`, `null` | But, Kol, Sırt (pirzola), Kaburga, Gerdan, Kıyma, Fire, Sucuk, Diğer |
| Parça anahtarı (`part`) | `but`, `kol`, `sirt`, `kaburga`, `gerdan`, `kiyma`, `fire` (bu sırayla) | But, Kol, Sırt, Kaburga, Gerdan, Kıyma, Fire |
| Şema bölgesi (`region`) | `gerdan`, `kol`, `sirt`, `kaburga`, `but` | Kıyma ve fire şemada bölge değildir |

Parça anahtarları mevcut `ml/app/datasets.py` içindeki `CUTTING_PARTS` ve backend'deki `partMLKey` ile aynıdır.

Sabitler (kodda tek yerde tanımlanır, Bölüm 5'teki sahibi tarafından):

| Sabit | Değer | Nerede |
|---|---|---|
| Soğuma firesi | `0.02` | Backend: `domain.HotToColdShrink` |
| Tahmin kapsamı | `0.80` | ML: `INTAKE_COVERAGE` |
| Tedarikçi geçmişi üst sınırı | son 50 kayıt | Backend sorguları |
| Öğrenme büzülme katsayısı `k` | `5` | ML |
| Kendi hatasını kullanma eşiği | geçmiş ≥ 10 kayıt | ML |
| Tür → karkas ürünü | `lamb` → ürün kodu `KUZU-BUTUN` | Backend: `domain.SpeciesCarcassItemCode` |
| Tür → parçalama reçetesi | `cutting_recipe.animal_type` = `lamb`, birden çoksa en yeni (`created_at` en büyük) | Backend |

### 4.2 Veritabanı: migration `000013_animal_intake` (sahibi Kişi 2)

`backend/migrations/000013_animal_intake.up.sql`:

```sql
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
```

`000013_animal_intake.down.sql`:

```sql
ALTER TABLE item DROP COLUMN cut_type;
DROP TABLE animal_intake;
```

Notlar:
- `stock_movement` ve `lot` tablolarına dokunulmaz. Lot, mevcut alış akışıyla (`origin_type = 'purchase'`) oluşur.
- `cut_type` değer kontrolü uygulama katmanında yapılır (Bölüm 4.1 kümesi), DB'de ENUM değildir (yeni tipler migration'sız eklenebilsin).
- Numara: `nextSequenceNo(ctx, tx, "HG")` ve `repo/production.go` içindeki `sequenceOwners` haritasına `"HG": "animal_intake.intake_no"` eklenir. Karkas lot numarası `nextSequenceNo(ctx, tx, "KZ")` ile üretilir (haritada yok, `lot.lot_no` sayılır; seed'deki KZ-2026-001/002 atlanır, mevcut davranış).

### 4.3 Alan kuralları ve hesaplar (sahibi Kişi 2, `backend/internal/domain/animal_intake.go`)

Oluşturma (`POST`) doğrulaması; ihlalde 422 `validation_error`, mesaj Türkçe:

| Kural | Canlı (`live`) | Kesilmiş (`carcass`) |
|---|---|---|
| `species` | `lamb` olmalı | `lamb` olmalı |
| `supplier_id` | var olmalı ve `supplier_type = 'livestock'` | aynı |
| `weighed_at` | zorunlu | zorunlu |
| `live_weight_kg` | zorunlu, 0 < x ≤ 1500 | gönderilmemeli (`null`) |
| `carcass_weight_kg` | gönderilmemeli | zorunlu, 0 < x ≤ 1000 |
| `carcass_state` | gönderilmemeli | zorunlu |
| `price_basis` | zorunlu | zorunlu |
| `unit_price` | zorunlu, ≥ 0, en çok 4 ondalık | aynı |
| `transport_cost` | isteğe bağlı, ≥ 0 | aynı |
| `slaughter_cost` | isteğe bağlı, ≥ 0 | gönderilmemeli |
| `sex`, `age_class`, `fat_class` | isteğe bağlı, Bölüm 4.1 kümesi | aynı |
| `invoice_no` | isteğe bağlı, en çok 60 karakter | aynı |
| `note` | isteğe bağlı, en çok 500 karakter | aynı |

Hesaplar (her yazmada yeniden hesaplanır, istemciden gelmez):

- `total_price`:
  - `per_kg` ise `round2(ağırlık × unit_price)`; ağırlık canlıda `live_weight_kg`, kesilmişte `carcass_weight_kg`.
  - `per_head` ise `round2(unit_price)`.
- `total_cost = total_price + (transport_cost ?? 0) + (slaughter_cost ?? 0)`.
- Yuvarlama mevcut `domain.Round2` (ROUND_HALF_UP).

Durum geçişleri ve izinler:

| İşlem | İzinli olduğu durum | Sonuç | Aksi halde |
|---|---|---|---|
| `PATCH` | `draft`: tüm alanlar (`mode` hariç). Canlı ve `received` (henüz kesilmemiş): gözlemler, `transport_cost`, `slaughter_cost`, `note`. Lotu oluşmuş fişler (kesilmiş `received`, canlı `slaughtered`): yalnız gözlemler ve `note` | Alanlar güncellenir, toplamlar yeniden hesaplanır | 409 `conflict` |
| `receive` | `draft` | Kesilmiş: alış fişi + lot, durum `received`. Canlı: yalnız durum `received` | 409 |
| `slaughter` | canlı ve `received` | Karkas yazılır, alış fişi + lot, durum `slaughtered` | 409 |
| `cancel` | `draft`, ayrıca canlı ve `received` | durum `cancelled` | 409 (lot oluşmuşsa iptal edilemez) |
| `cutting-order` | lot oluşmuş (`received` kesilmiş veya `slaughtered`) | taslak parçalama emri | 409 |

`mode` sonradan değiştirilemez (yanlış modda açılan fiş iptal edilip yenisi açılır).

Alış fişi ve lot oluşturma (receive kesilmiş / slaughter canlı), tek transaction içinde mevcut
`createPurchaseReceiptInTx` çağrılarak:

- `supplier_id` = fişin tedarikçisi, `invoice_no` = fişin `invoice_no`, `received_at` = kesilmişte `weighed_at`'in tarihi,
  canlıda `slaughtered_at`'in tarihi.
- Tek satır:
  - `lot_no` = `nextSequenceNo("KZ")`
  - `item_id` = `KUZU-BUTUN` kodlu ürün (yoksa 422 "KUZU-BUTUN ürünü tanımlı değil")
  - `warehouse_id` = istekteki depo
  - `qty` = `carcass_weight_kg` (sıcaksa da tartılan değer; stok tartılanı yansıtır)
  - `unit_price` = `round4(total_cost / carcass_weight_kg)`
  - `declared_line_total` = `null`
  - `expiry_date` = `null` (mevcut davranış: ürünün raf ömründen hesaplanır)
- Oluşan alış fişi ve lot kimlikleri fişe yazılır (`purchase_receipt_id`, `lot_id`).
- Alış satırı toplamı ile `total_cost` arasında birim fiyat yuvarlamasından en çok birkaç kuruş fark olabilir. Bu kabul edilir; maliyetin esası lotun birim maliyetidir.
- `createPurchaseReceiptInTx` sonrası mevcut `CreatePurchaseReceipt`'teki maliyet anomali kontrolü (`detectPurchaseCostAnomaly`) aynı şekilde çağrılır.

Parçalama emri oluşturma (`POST .../cutting-order`):
- Mevcut `CreateCuttingOrder` şu istekle çağrılır:
  - `recipe_id` = Bölüm 4.1'deki reçete
  - `input_lot_id` = fişin lotu
  - `input_weight_kg` = lotun `initial_qty`
  - `allocation_method` = `value`
  - `cut_at` = şimdi
  - `cost_basis` ve `resolution_note` = `null`
- Lot için zaten bir parçalama emri varsa yenisi açılmaz, 409 döner ve mesajda mevcut emrin numarası yazar.

### 4.4 Backend REST API (sahibi Kişi 2)

Genel kurallar (mevcut sözleşmeyle aynı):
- Ön ek `/api/v1`. Ondalıklar JSON'da **string**: miktar 3, para 2, birim fiyat ve maliyet 4 ondalık.
- Kimlikler UUIDv7. Zaman RFC3339 UTC, tarih `YYYY-MM-DD`.
- Hata gövdesi `{"error": {"code": "...", "message": "..."}}`. Kodlar: `bad_request` 400, `validation_error` 422, `not_found` 404, `conflict` 409, `unavailable` 503.

#### `AnimalIntake` nesnesi

```json
{
  "id": "01a19b00-0000-7000-8000-000000000001",
  "intake_no": "HG-2026-001",
  "mode": "carcass",
  "status": "draft",
  "species": "lamb",
  "supplier_id": "01a19b00-0000-7000-8000-0000000000aa",
  "supplier_name": "Yayla Hayvancılık",
  "invoice_no": "HY-F-0105",
  "weighed_at": "2026-12-09T08:30:00Z",
  "slaughtered_at": null,
  "live_weight_kg": null,
  "carcass_weight_kg": "25.000",
  "carcass_state": "cold",
  "price_basis": "per_kg",
  "unit_price": "11.5000",
  "total_price": "287.50",
  "transport_cost": null,
  "slaughter_cost": null,
  "total_cost": "287.50",
  "sex": null,
  "age_class": "young",
  "fat_class": null,
  "lot_id": null,
  "lot_no": null,
  "purchase_receipt_id": null,
  "purchase_doc_no": null,
  "cutting_order_id": null,
  "cutting_order_no": null,
  "note": null,
  "created_at": "2026-12-09T08:31:02.120Z",
  "updated_at": "2026-12-09T08:31:02.120Z"
}
```

`cutting_order_id` ve `cutting_order_no`, fişin lotunu girdi alan en yeni parçalama emridir; yoksa `null`.

#### Uç noktalar

| Yöntem ve yol | Gövde | Yanıt |
|---|---|---|
| `GET /animal-intakes?status=&mode=&supplier_id=&limit=&offset=` | — | `200 {"items": [AnimalIntake]}`; sıralama `weighed_at` azalan, sonra `intake_no` azalan; `limit` varsayılan 50, en çok 200 |
| `POST /animal-intakes` | Oluşturma gövdesi (aşağıda) | `201 AnimalIntake` |
| `GET /animal-intakes/{id}` | — | `200 AnimalIntake` |
| `PATCH /animal-intakes/{id}` | Değişen alanlar; yalnız Bölüm 4.3'te izin verilenler. Gönderilmeyen alan değişmez, `null` gönderilen isteğe bağlı alan boşaltılır. Go'da eksik ile `null`'ı ayırmak için gövde `map[string]json.RawMessage` olarak okunur; izinsiz alan 409, bilinmeyen alan 400 | `200 AnimalIntake` |
| `POST /animal-intakes/{id}/receive` | Kesilmiş: `{"warehouse_id": "..."}` zorunlu. Canlı: `{}` | `200 AnimalIntake` |
| `POST /animal-intakes/{id}/slaughter` | `{"carcass_weight_kg": "24.000", "carcass_state": "cold", "slaughtered_at": "...", "slaughter_cost": "15.00", "warehouse_id": "..."}`; `slaughter_cost` isteğe bağlı, verilirse fişteki değerin yerine geçer | `200 AnimalIntake` |
| `POST /animal-intakes/{id}/cancel` | `{}` | `200 AnimalIntake` |
| `POST /animal-intakes/{id}/cutting-order` | `{}` | `201` mevcut `CuttingOrder` nesnesi |
| `GET /animal-intakes/{id}/forecast` | — | `200 AnimalIntakeForecast`; ML erişilemezse `503 unavailable` "Tahmin servisi şu an kullanılamıyor"; iptal edilmiş fişte 409 |

Oluşturma gövdesi:

```json
{
  "id": null,
  "mode": "live",
  "species": "lamb",
  "supplier_id": "01a19b00-0000-7000-8000-0000000000aa",
  "invoice_no": "HY-F-0106",
  "weighed_at": "2026-12-09T07:10:00Z",
  "live_weight_kg": "50.000",
  "carcass_weight_kg": null,
  "carcass_state": null,
  "price_basis": "per_kg",
  "unit_price": "5.8000",
  "transport_cost": null,
  "slaughter_cost": "15.00",
  "sex": "male",
  "age_class": "young",
  "fat_class": null,
  "note": null
}
```

Bu örneğin hesapları: `total_price` = 50 × 5,80 = **290.00**; `total_cost` = 290 + 15 = **305.00**.

#### `AnimalIntakeForecast` nesnesi

```json
{
  "intake_id": "01a19b00-0000-7000-8000-000000000001",
  "computed_at": "2026-12-09T08:32:10Z",
  "inputs": {
    "mode": "carcass",
    "species": "lamb",
    "weight_basis": "carcass_given",
    "live_weight_kg": null,
    "carcass_weight_kg": "25.000",
    "carcass_state": "cold",
    "carcass_weight_cold_kg": "25.000",
    "sex": null,
    "age_class": "young",
    "fat_class": null,
    "supplier_id": "01a19b00-0000-7000-8000-0000000000aa",
    "supplier_name": "Yayla Hayvancılık"
  },
  "unknown_fields": ["sex", "fat_class"],
  "supplier_history": { "cutting": 0, "dressing": 0 },
  "carcass": { "low": "25.000", "mid": "25.000", "high": "25.000", "source": "given" },
  "dressing_ratio": null,
  "parts": [
    { "part": "but", "region": "but", "item_id": "…", "item_code": "KUZU-BUT", "item_name": "Kuzu But",
      "kg_low": "7.285", "kg_mid": "7.750", "kg_high": "8.215",
      "sale_price": "16.0000", "allocated_cost": "111.49", "cost_per_kg": "14.3858" }
  ],
  "totals": {
    "total_cost": "287.50",
    "effective_cost_per_kg": { "low": "11.5000", "mid": "11.5000", "high": "11.5000" },
    "revenue": { "low": "300.58", "mid": "319.75", "high": "338.95" },
    "profit": { "low": "13.08", "mid": "32.25", "high": "51.45" },
    "margin_pct_mid": "10.09"
  },
  "model": { "name": "intake_stub", "version": "0.1.0", "coverage": "0.80", "synthetic": true },
  "warnings": ["Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."]
}
```

Alan anlamları ve hesap kuralları (backend):

- `parts`: yedi parça, Bölüm 4.1 sırasıyla. Örnekte yalnız `but` gösterildi.
  - `region`: kiyma ve fire için `null`.
  - `item_*`: reçete satırından (parça anahtarı `partMLKey(item_code)` ile eşleşir).
  - `sale_price`: ürünün `default_sale_price` değeri; fire için `"0.0000"`.
- `weight_basis`:
  - `carcass_given`: kesilmiş mod.
  - `live`: canlı mod, kesim öncesi.
  - `carcass_measured`: canlı mod, kesimden sonra.
  - `carcass_measured` durumunda ML'e kesilmiş mod gibi ölçülen karkas gönderilir ve `carcass.source = "measured"` döner.
- `carcass_weight_cold_kg`:
  - Soğuk karkasta ağırlığın kendisi.
  - Sıcak karkasta `round3(ağırlık × (1 − 0.02))`.
  - Canlı modda kesim öncesi `null`.
  - ML'e giden karkas ağırlığı her zaman bu değerdir.
- `allocated_cost` ve `cost_per_kg`:
  - Orta (`kg_mid`) değerler üzerinden `domain.AllocateCutting` ile hesaplanır. Girdi:
    - `InputWeightKg` = `carcass.mid`
    - `Parts` = yedi parça; `ReferencePrice` = `sale_price`, fire için `IsWaste = true`
    - `Method` = `"value"`
    - `UnitCostPerKg` = `round4(total_cost / carcass.mid)`
    - `DeclaredTotal`, `CostBasis` ve `ResolutionNote` = `nil`
  - `cost_per_kg = round4(allocated_cost / kg_mid)`; fire için `"0.0000"`.
  - Örnekteki maliyet değerleri temsilîdir; gerçek değerleri `AllocateCutting` üretir.
- `effective_cost_per_kg` (karkas kg başına):
  - `low = round4(total_cost / carcass.high)`
  - `mid = round4(total_cost / carcass.mid)`
  - `high = round4(total_cost / carcass.low)`
- Ciro ve kâr:
  - `revenue.low/mid/high = round2(Σ (kg_low/kg_mid/kg_high × sale_price))`, fire hariç.
  - `profit.x = revenue.x − total_cost`.
  - `margin_pct_mid = round2(profit.mid / revenue.mid × 100)`; `revenue.mid` sıfırsa `"0.00"`.
  - Not: `low` ve `high` toplamları birlikte gerçekleşmesi beklenmeyen kötümser ve iyimser sınırlardır. Arayüz bunu "en kötü / en iyi" diye etiketler.
- `supplier_history`: ML'e gönderilen geçmiş kayıt sayıları (Bölüm 4.6).
- `model` ve `warnings`: ML yanıtından aynen aktarılır.

### 4.5 ML API: `POST /predict/intake` (sahibi Kişi 1)

Mevcut `/predict/cutting` değişmez. Yeni uç nokta durumsuzdur, geçmişi istekte alır.

İstek:

```json
{
  "species": "lamb",
  "mode": "live",
  "live_weight_kg": "50.000",
  "carcass_weight_kg": null,
  "sex": "male",
  "age_class": "young",
  "fat_class": null,
  "supplier_cutting_history": [
    { "carcass_kg": "25.000",
      "parts": { "but": "7.500", "kol": "4.500", "sirt": "2.500", "kaburga": "3.000",
                 "gerdan": "2.000", "kiyma": "2.500", "fire": "3.000" } }
  ],
  "supplier_dressing_history": [ { "live_kg": "50.000", "carcass_kg": "24.100" } ]
}
```

Kurallar:
- `mode = "carcass"` ise `carcass_weight_kg` zorunlu ve `live_weight_kg` yok sayılır.
- `mode = "live"` ise `live_weight_kg` zorunlu ve `carcass_weight_kg` gönderilmez.
- `species` yalnız `lamb`; başka değer 422.
- Geçmiş listeleri boş olabilir, en çok 50'şer kayıt.
- Karkas değerleri soğuk eşdeğerdir; dönüştürmeyi backend yapar.

Yanıt:

```json
{
  "model": { "name": "intake_stub", "version": "0.1.0", "coverage": "0.80", "synthetic": true },
  "carcass": { "low": "23.000", "mid": "24.000", "high": "25.000", "source": "predicted" },
  "dressing_ratio": { "low": "0.4600", "mid": "0.4800", "high": "0.5000" },
  "parts": [
    { "part": "but",     "low": "6.702", "mid": "7.440", "high": "8.215" },
    { "part": "kol",     "low": "3.675", "mid": "4.080", "high": "4.505" },
    { "part": "sirt",    "low": "2.270", "mid": "2.520", "high": "2.783" },
    { "part": "kaburga", "low": "2.594", "mid": "2.880", "high": "3.180" },
    { "part": "gerdan",  "low": "1.838", "mid": "2.040", "high": "2.253" },
    { "part": "kiyma",   "low": "2.162", "mid": "2.400", "high": "2.650" },
    { "part": "fire",    "low": "2.378", "mid": "2.640", "high": "2.915" }
  ],
  "unknown_fields": ["fat_class"],
  "supplier_history_used": { "cutting": 1, "dressing": 1 },
  "warnings": ["Model sentetik veriyle eğitildi; aralıklar gerçek kesimlerle daralacak."]
}
```

Yukarıdaki yanıt, bu isteğe stub'ın (aşağıda) verdiği yanıttır. Gerçek modelde sayılar farklı olur, şekil aynı kalır.

Garantiler (testle doğrulanır):
- Her parça ve karkas için `low ≤ mid ≤ high`.
- Parçaların `mid` toplamı tam olarak `carcass.mid` (3 ondalık; yuvarlama artığı en büyük parçaya eklenir).
- Kesilmiş modda `carcass.low = mid = high = istekteki karkas`, `source = "given"`, `dressing_ratio = null`.
- Değerler string; kg 3, oran 4 ondalık. Parça sırası Bölüm 4.1.
- `unknown_fields`, istekte `null` gelen gözlem alanlarının adları; sıra `sex`, `age_class`, `fat_class`.

**Sahte yanıt (stub) davranışı.** Gün 1–2'de main'e girer, diğerleri buna göre geliştirir:
- `model.name = "intake_stub"`, `version = "0.1.0"`.
- Kesilmiş modda karkas istekteki değerdir.
- Canlı modda randıman `low/mid/high = 0.46/0.48/0.50`, karkas = canlı × oran.
- Parça `mid` = `BASE_RATIO[p] × carcass.mid`. `BASE_RATIO` = but 0.31, kol 0.17, sirt 0.105, kaburga 0.12, gerdan 0.085, kiyma 0.10, fire 0.11.
- Canlı modda parça `low` = `BASE_RATIO × carcass.low × 0.94`, `high` = `BASE_RATIO × carcass.high × 1.06`; kesilmiş modda `mid × 0.94` ve `mid × 1.06`.
- Tüm kg değerleri 3 ondalığa ROUND_HALF_UP ile yuvarlanır; `mid` yuvarlama artığı `but`'a eklenir.
- Geçmiş yok sayılır, `supplier_history_used` gelen liste uzunluklarıdır.

Bölüm 4.4'teki örnek forecast bu stub'ın 25 kg kesilmiş karkas için ürettiği değerlerdir.

### 4.6 Tedarikçi geçmişi sorguları (sahibi Kişi 2)

- **Parçalama geçmişi:**
  - Kaynak: `cutting_order.status = 'closed'` olan emirler.
  - Koşul: girdi lotunun (`lot.supplier_id`) tedarikçisi fişin tedarikçisi ve reçetenin `animal_type`'ı fişin türü (`lamb`).
  - Her emir için: `carcass_kg = input_weight_kg` ve `parts` = `cutting_output.actual_weight_kg`, `partMLKey(item.code)` ile anahtarlanır. Yedi anahtardan biri eksik olan emir atlanır.
  - Sıralama `cut_at` azalan, en çok 50.
  - Not: emrin girdi ağırlığı lotun tartılan ağırlığıdır. Sıcak karkas lotlarında bu sürümde düzeltme yapılmaz.
- **Randıman geçmişi:**
  - Kaynak: `animal_intake` tablosunda `supplier_id` ve `species` eşleşen, `mode = 'live'`, `status = 'slaughtered'` kayıtlar (mevcut fiş hariç).
  - `live_kg = live_weight_kg`; `carcass_kg` = soğuk eşdeğeri (sıcaksa × 0,98).
  - Sıralama `slaughtered_at` azalan, en çok 50.

### 4.7 Paylaşılan görsel varlıklar (sahibi Kişi 3)

Dosyalar, içerik ve kurallar:

1. **Kasap şeması:** `web/src/assets/carcass/lamb.json` ve **birebir aynı kopyası** `android/app/src/main/assets/carcass/lamb.json`:

```json
{
  "species": "lamb",
  "viewBox": [0, 0, 640, 300],
  "outline": "M128 84C150 70 ... Z",
  "regions": [
    { "id": "gerdan",  "label": "Gerdan",  "d": "M... Z", "labelAt": [165, 140] },
    { "id": "kol",     "label": "Kol",     "d": "M... Z", "labelAt": [252, 150] },
    { "id": "sirt",    "label": "Sırt",    "d": "M... Z", "labelAt": [377, 100] },
    { "id": "kaburga", "label": "Kaburga", "d": "M... Z", "labelAt": [377, 190] },
    { "id": "but",     "label": "But",     "d": "M... Z", "labelAt": [520, 150] }
  ],
  "decor": [ { "d": "M... Z" } ]
}
```

   - `regions[].d`, `outline` içinde kalan kapalı yollardır; kırpma gerektirmez.
   - `decor`: baş, bacaklar, kuyruk; nötr renkte çizilir.
   - Bölge kimlikleri yalnız Bölüm 4.1'deki beş değer.
2. **Kesim simgeleri (web):** `web/src/assets/cuts/{but,kol,sirt,kaburga,gerdan,kiyma,fire,sucuk,other}.svg`. 24×24 viewBox, tek renk (`fill="currentColor"`), dolgu biçimi.
3. **Kesim simgeleri (Android):** `android/app/src/main/res/drawable/ic_cut_{but,kol,sirt,kaburga,gerdan,kiyma,fire,sucuk,other}.xml`. 24dp vector, `android:fillColor="@android:color/white"` (renk koddan `tint` ile verilir; mevcut ikon kalıbı).
4. **Yağlılık çizimleri (web):** `web/src/assets/fat/{lean,medium,fat}.svg`. 96×64 viewBox, karkas kesitinde yağ tabakasının ince, orta ve kalın görünümü, `currentColor` ile.

Varlıklar kendimiz tarafından çizilir; hazır görsel kopyalanmaz.

---

## 5. Dosya sahipliği (çakışmayı önler)

| Alan | Sahibi | Dosyalar |
|---|---|---|
| ML servisi | Kişi 1 | `ml/**`, `docs/ml-report.md` (yeni bölüm) |
| Backend | Kişi 2 | `backend/**` (migration 000013, domain, repo, http, mlclient, seed, integration testleri, `backend/api/openapi.yaml`) |
| Web | Kişi 2 | `web/src/**` **hariç** `web/src/assets/carcass/**`, `web/src/assets/cuts/**`, `web/src/assets/fat/**` |
| Paylaşılan görseller | Kişi 3 | `web/src/assets/carcass/**`, `web/src/assets/cuts/**`, `web/src/assets/fat/**`, `android/app/src/main/assets/carcass/**` |
| Android | Kişi 3 | `android/**` |
| Sözleşme dokümanı | Kişi 2 | `docs/api-contract.md` (yeni "Hayvan girişi" bölümü) |
| Bu dosya | Ortak | Değişiklik yalnız ortak kararla, ayrı PR ile |
| README | Ortak, en son | Bölüm 10'daki buluşmada tek PR |

Kişi 1, backend'deki `mlclient` tiplerini yazmaz; Kişi 2 bu dosyadaki ML sözleşmesine göre yazar.

---

## 6. Kişi 1 — ML ve veri

Amaç: Bölüm 4.5'teki `/predict/intake` uç noktasını önce sahte (stub), sonra gerçek modelle sağlamak.

### 6.1 Adımlar

1. **Stub (Gün 1–2, ilk PR).**
   - `ml/app/main.py`'ye Pydantic modelleri ile `/predict/intake` ekle; Bölüm 4.5'teki stub davranışını aynen uygula.
   - Doğrulama hataları 422 dönmeli (FastAPI varsayılanı).
   - PR'ı hemen main'e al: Kişi 2 ve 3 buna bağlı.
2. **Sentetik veri üreteci.**
   - Yeni dosya `ml/data/generate_intake.py`; çıktılar `ml/data/out/intake_cutting.csv` ve `ml/data/out/dressing.csv`.
   - Tohum `20261209`, 400 hayvan. Mevcut `generate_cutting.py`'ye dokunma.
   - Dağılımlar:
     - Tedarikçi `S1..S5` eşit olasılık.
     - `sex` male/female 0,5/0,5.
     - `age_class` young/yearling/adult 0,7/0,2/0,1.
     - `fat_class` lean/medium/fat 0,3/0,5/0,2.
   - Canlı ağırlık (kg), alt ve üst sınırlarla kırpılır:
     - young: N(45, 6), 30–60
     - yearling: N(55, 7), 40–75
     - adult: N(65, 8), 45–90
   - Randıman:
     - `0.48 + fat{lean:−0.02, medium:0, fat:+0.02} + age{young:0, yearling:+0.01, adult:+0.015} + sex{male:+0.005, female:−0.005} + supplier{S1:+0.01, S2:0, S3:−0.01, S4:+0.005, S5:−0.005} + N(0, 0.015)`
     - Karkas = canlı × randıman, 1 ondalığa yuvarlanır.
   - Parça oranları:
     - Temel: Bölüm 4.5'teki `BASE_RATIO`. Etkiler oran üzerine eklenir, her etki grubunun toplamı 0'dır:

| Etki | but | kol | sirt | kaburga | gerdan | kiyma | fire |
|---|---|---|---|---|---|---|---|
| fat=lean | +0.010 | +0.010 | 0 | 0 | 0 | −0.010 | −0.010 |
| fat=fat | −0.010 | −0.010 | 0 | 0 | 0 | +0.010 | +0.010 |
| age=yearling | −0.003 | 0 | 0 | +0.003 | 0 | 0 | 0 |
| age=adult | −0.005 | 0 | 0 | +0.005 | 0 | 0 | 0 |
| sex=male | +0.005 | 0 | 0 | −0.005 | 0 | 0 | 0 |
| sex=female | −0.005 | 0 | 0 | +0.005 | 0 | 0 | 0 |
| supplier S1 | +0.005 | 0 | 0 | 0 | 0 | −0.005 | 0 |
| supplier S3 | −0.005 | 0 | 0 | 0 | 0 | +0.005 | 0 |
| supplier S4 | +0.003 | 0 | 0 | 0 | 0 | −0.003 | 0 |
| supplier S5 | −0.003 | 0 | 0 | 0 | 0 | +0.003 | 0 |

     - Gürültü: her parça oranına N(0, 0.004) eklenir.
     - Sonra oranlar ≥ 0,01'e kırpılır, toplamları 1 olacak şekilde normalize edilir.
     - Kg değerleri mevcut `distribute` yaklaşımıyla 3 ondalık, toplam = karkas olacak şekilde dağıtılır.

   Bu sayılar sentetik varsayımdır; ML raporunda açıkça yazılır.
3. **Modeller.**
   - `intake_cutting`: çok çıktılı Ridge. Girdi `carcass_kg` + `sex`, `age_class`, `fat_class` one-hot (tedarikçi **girdi değildir**). Hedef 7 parça **oranı**.
   - `dressing`: Ridge. Girdi `live_kg` + aynı one-hot'lar. Hedef randıman.
   - Mevcut `ml/train/train_models.py` kalıbıyla eğit, `ml/models/` altına `intake_cutting__intake_ridge.joblib` ve `dressing__dressing_ridge.joblib` olarak kaydet. `metadata.json` aynı biçimde güncellenir.
   - Mevcut `cutting` ve `production` görevleri ve dosyaları değişmez.
4. **Aralıklar (split conformal).**
   - 5 katlı çapraz doğrulamada her parça için mutlak oran hatalarını topla, `q_p` = sonlu örnek düzeltmeli 0,80 kantili, yani sıralı hataların `ceil((n+1)·0.80)`'inci değeri. Randıman için `q_d` aynı şekilde hesaplanır.
   - Bu değerler `metadata.json`'da model kaydının altına `residual_quantiles` olarak yazılır.
   - Bilinen girdilerde parça aralığı `(oran_mid ∓ q_p) × karkas` olur; alt sınır 0'ın altına inmez.
5. **"Bilmiyorum" desteği.**
   - `null` gelen her gözlem alanı için alanın tüm değerleri denenir; bilinen alanlar sabit tutulur.
   - Her kombinasyon `c` için orta oran `m_c` hesaplanır. Kombinasyon ağırlığı `w_c` = eğitim verisindeki marjinal frekansların çarpımı.
   - `mid = Σ w_c·m_c`, `low = min_c(m_c) − q`, `high = max_c(m_c) + q` (oran uzayında, sonra × karkas).
   - Randıman için de aynı yöntem kullanılır.
6. **Canlı mod hattı.**
   - Randıman aralığı × canlı ağırlık = karkas `low/mid/high`.
   - Parçalar: `mid`, `carcass.mid` ile; `low`, `carcass.low` ile ve oranın alt sınırıyla; `high`, `carcass.high` ile ve oranın üst sınırıyla hesaplanır.
7. **Tedarikçi geçmişinden öğrenme** (`n` = gelen geçmiş sayısı, `k = 5`).
   - Her geçmiş kaydı için, o kaydın karkas ağırlığı ve tüm gözlemler "Bilmiyorum" kabul edilerek model ortası hesaplanır.
   - Parça başına ortalama artık `r_p = ortalama(gerçek_oran − tahmin_oran)` bulunur.
   - Düzeltme: `oran_mid += r_p × n/(n+k)`; ardından oranlar ≥ 0'a kırpılıp toplamı 1'e normalize edilir.
   - Aralık:
     - `n < 10` ise küresel `q_p` kullanılır.
     - `n ≥ 10` ise `q_p_eff = min(q_p, max(0.5·q_p, geçmişin düzeltilmiş artıklarının sonlu örnek 0,80 kantili))`.
     - Üst sınır `q_p` gereklidir: geçmiş kayıtlarında gözlem alanları olmadığı için artıklar cinsiyet, yaş ve yağlılık etkisini de taşır; sınır olmazsa geçmiş 10 kayda ulaşınca aralık çoğu parçada genişler.
   - Randıman geçmişi için aynı formül (tek değişken).
8. **Tutarlılık.** Orta oranlar toplamı 1'e normalize edilir. Kg değerleri 3 ondalığa yuvarlanır; yuvarlama artığı en büyük orta değerli parçaya eklenir ki toplam `carcass.mid`'e eşit olsun.
9. **Model servisi.** Gerçek model hazır olunca `/predict/intake` stub yerine modelleri kullanır. `model.name = "intake_ridge"`, `version = "1.0.0"`, `synthetic = true`, uyarı metni Bölüm 4.5'teki gibi.
10. **Rapor.** `docs/ml-report.md`'ye "Hayvan girişi tahmini" bölümü ekle:
    - Veri üreteci varsayımları (yukarıdaki tablolar).
    - CV hata ölçüleri.
    - **Kapsama ölçümü:** CV'de gerçek değerlerin aralığa düşme oranı; hedef 0,80 ± 0,05.
    - Öğrenmenin etkisi: n = 0, 5, 10, 20 geçmişle ortalama aralık genişliği ve kapsama. S1 tedarikçisi üzerinde, ayrılmış test hayvanlarıyla.

### 6.2 Testler (`ml/tests/test_intake.py`)

- Şema ve sözleşme: Bölüm 4.5'teki örnek istek 200 döner; alanlar, tipler, parça sırası ve ondalık sayıları doğru.
- `low ≤ mid ≤ high` her parça ve karkas için; parça ortaları toplamı = `carcass.mid`.
- Kesilmiş modda karkas üç değeri istekteki değere eşit; `dressing_ratio` null.
- "Bilmiyorum" testi: aynı hayvanda bir alanın `null` olduğu aralık, alanın dolu olduğu aralığı kapsar (genişliği ≥).
- Öğrenme testi: S1'den 20 geçmişle ortalama aralık genişliği, 0 geçmişe göre küçük veya eşit; `mid` S1'in gerçek ortalamasına daha yakın.
- Kapsama testi: CV kapsaması 0,75–0,85 arasında (rapordaki ölçümle aynı fonksiyon).
- Mevcut testler (`pytest`) yeşil; `/predict/cutting` yanıtı değişmedi.

### 6.3 Bitti tanımı

- [ ] Stub PR main'de (Gün 2).
- [ ] Gerçek model PR main'de, `pytest` yeşil, `ml-docker-build` CI işi yeşil.
- [ ] `docs/ml-report.md` bölümü yazıldı, kapsama sonucu içinde.
- [ ] `docker compose up --build` ile ML servisi açılıyor ve Bölüm 4.5 örneği yanıtlanıyor.

---

## 7. Kişi 2 — Backend ve web

### 7.1 Backend adımları

1. **Migration ve sabitler.**
   - Bölüm 4.2'deki iki dosyayı yaz.
   - `sequenceOwners`'a `"HG"` ekle.
   - `domain` içine `HotToColdShrink = 0.02` ve `SpeciesCarcassItemCode = map[string]string{"lamb": "KUZU-BUTUN"}` tanımla.
2. **`cut_type`.**
   - `domain.Item`'a `CutType *string` ekle (`json:"cut_type"`); `Validate` içinde Bölüm 4.1 kümesi kontrolü.
   - `repo/master.go`'da select, insert ve update sorgularına ekle.
   - Sync pull'daki item payload'u `domain.Item`'dan üretildiği için `cut_type` kendiliğinden gider; Android eski cihazlar alanı yok sayar.
   - Web ürün formunda (`Products.tsx`) "Kesim tipi" seçimi ekle.
3. **Seed (kayıt sayısı değişmez).** `backend/cmd/seed` içindeki mevcut ürün tanımlarına `CutType` değerlerini ekle:

   | Kod | `cut_type` |
   |---|---|
   | `KUZU-BUT` | `but` |
   | `KUZU-KOL` | `kol` |
   | `KUZU-SIRT` | `sirt` |
   | `KUZU-KABURGA` | `kaburga` |
   | `KUZU-GERDAN` | `gerdan` |
   | `KUZU-KIYMA` | `kiyma` |
   | `KUZU-FIRE` | `fire` |
   | Narin Sucuk mamulü | `sucuk` |

   Diğer ürünler `null` kalır. Kontrol: `olusturulan=49`.
4. **Domain.** `domain/animal_intake.go`:
   - Tipler: `AnimalIntake`, `CreateAnimalIntakeRequest`, `PatchAnimalIntakeRequest`, `ReceiveRequest`, `SlaughterRequest`, `AnimalIntakeForecast`.
   - `Validate()` kuralları Bölüm 4.3'ten.
   - Toplam hesabı fonksiyonu.
   - Birim testleri `domain/animal_intake_test.go`: her kural için bir olumlu ve bir olumsuz durum; toplamlar (50 × 5,80 + 15 = 305,00; 25 × 11,50 = 287,50; baş başına 2.900,00); soğuk eşdeğeri (24 × 0,98 = 23,520).
5. **Repo.** `repo/animal_intake.go`:
   - Okuma ve yazma: `List`, `Get`, `Create`, `Patch`, `Receive`, `Slaughter`, `Cancel`, `CreateCuttingOrderFromIntake`.
   - Tahmin: `Forecast` ve Bölüm 4.6 sorguları.
   - Tüm yazmalar `InTx` içinde. Durum kontrolü için fiş satırı `SELECT ... FOR UPDATE` ile kilitlenir.
   - Lot ve alış fişi Bölüm 4.3'teki gibi `createPurchaseReceiptInTx` ile oluşur.
6. **ML istemcisi.** `mlclient`'a `PredictIntake(ctx, in IntakePredictionInput) (*IntakePrediction, error)` ekle; tipler Bölüm 4.5 JSON'una birebir.
   - ML istemcisi yoksa veya istek başarısızsa `Forecast` `domain.Unavailable("Tahmin servisi şu an kullanılamıyor")` döner (503).
7. **HTTP.** `http/animal_intake_handlers.go` + `router.go` kaydı, Bölüm 4.4'teki yollar.
8. **Sözleşme dokümanları.** `backend/api/openapi.yaml`'a şemalar ve yollar; `docs/api-contract.md`'ye "Hayvan girişi" bölümü.
9. **Entegrasyon testleri** `backend/internal/integration/animal_intake_test.go`. Sahte ML: `newEnvAnomalyML` kalıbıyla, Bölüm 4.5 stub davranışını uygulayan bir `httptest` sunucusu.
   - Kesilmiş fiş: oluştur → forecast (7 parça, `total_cost` 287.50, `effective_cost_per_kg.mid` 11.5000) → receive (fixture deposu) → alış fişi ve lot var. Lot numarası `KZ-<yıl>-` ile başlar, birim maliyet 11.5000, miktar 25.000, `origin_type = 'purchase'`.
   - Canlı fiş: oluştur (50 kg, 5.80, kesimhane 15.00) → forecast (`weight_basis = live`, `dressing_ratio` dolu) → receive (lot yok) → slaughter (24.000, cold) → lot birim maliyeti 12.7083, durum `slaughtered`.
   - Durum hataları: draft olmayan fişte receive 409; kesilmiş fişte slaughter 409; lotu oluşmuş fişte cancel 409; iptal fişte forecast 409.
   - Doğrulama: canlı fişte `carcass_weight_kg` gönderilirse 422; `livestock` olmayan tedarikçi 422.
   - Sıcak karkas: 25.000 hot → forecast `carcass_weight_cold_kg = 24.500`, ML'e giden karkas 24.500.
   - Geçmiş: bir fiş → lot → parçalama emri (`cutting-order` uç noktası) → fiili ağırlıklar → kapat. İkinci fişin forecast'ında `supplier_history.cutting = 1`.
   - ML kapalı (istemci nil): forecast 503, CRUD çalışıyor.
   - Mevcut tüm Go testleri yeşil (`go test -count=1 -timeout 45m ./...`).

### 7.2 Web adımları

Mevcut kalıpları kullan: `web/src/lib/api.ts` (`apiGet`, `apiSend`), `components/Page.tsx` (`PageHeader`, `StatCard`, `FilterChips`), Mantine bileşenleri, `lib/format.ts` (sayı biçimi). Sayı girişleri virgüllü giriş kabul eder (mevcut davranış).

Kişi 3'ün varlıkları şöyle kullanılır:
- Şema: `import lamb from '../assets/carcass/lamb.json'`.
- SVG'ler: `import icon from '../assets/cuts/but.svg?raw'` ile metin olarak alınır ve küçük bir `components/InlineSvg.tsx` bileşeniyle (`dangerouslySetInnerHTML`, yalnız kendi depomuzdaki dosyalar için) basılır. Böylece `currentColor` temaya uyar.
- Yeni paket eklenmez.

1. **Tipler.** `api.ts`'ye `AnimalIntake`, `AnimalIntakeForecast` ve ilgili tipler, Bölüm 4.4'e birebir.
2. **Menü.** `App.tsx`'te `Alışlar`'ın hemen altına `{ path: '/hayvan-girisi', label: 'Hayvan Girişi', icon: IconScale, ready: true }`. Rotalar `/hayvan-girisi` ve `/hayvan-girisi/:id`.
3. **Liste sayfası `pages/AnimalIntakes.tsx`.**
   - Başlık "Hayvan Girişi", açıklama "Canlı veya kesilmiş alınan hayvanın tartı fişi".
   - Özet kartları: Taslak, Teslim alındı, Kesildi sayıları. Filtre çipleri: durum ve mod.
   - Tablo sütunları: Fiş No, Tartım tarihi, Tedarikçi, Mod, Ağırlık (canlıda "50 kg canlı", kesilmişte "25 kg karkas"), Toplam maliyet, Durum, Lot. Satıra tıklayınca detay.
   - Sağ üstte "Yeni Hayvan Girişi" butonu.
4. **Yeni fiş penceresi `components/NewAnimalIntakeModal.tsx`.**
   - En üstte mod seçimi: `SegmentedControl` "Kesilmiş (karkas)" (varsayılan) / "Canlı". Mod değişince aşağıdaki form değişir.
   - Ortak alanlar:
     - Tedarikçi: yalnız `supplier_type = livestock`, `GET /suppliers?supplier_type=livestock`.
     - Fatura no.
     - Tartım zamanı (`datetime-local`, yerel saat → RFC3339 UTC).
   - **Kesilmiş form:**
     - Karkas ağırlığı (kg, zorunlu).
     - Karkas durumu: Soğuk (varsayılan) / Sıcak. Sıcak seçilince altta "Tahminde %2 soğuma firesi düşülür" notu.
     - Fiyat esası: Kg başına / Baş başına.
     - Birim fiyat; etiket "€/kg karkas" veya "€/baş".
     - Nakliye (isteğe bağlı).
   - **Canlı form:**
     - Canlı ağırlık (kg, zorunlu).
     - Fiyat esası; etiket "€/kg canlı" veya "€/baş".
     - Birim fiyat.
     - Nakliye (isteğe bağlı).
     - Kesimhane ücreti (isteğe bağlı).
   - **Gözlemler bölümü** (iki modda aynı, başlık "Hayvana bakarak (isteğe bağlı)"):
     - Cinsiyet, Yaş sınıfı, Yağlılık. Her biri `SegmentedControl`, son seçenek "Bilmiyorum" ve varsayılan o.
     - Yağlılık seçenekleri Kişi 3'ün üç çizimiyle (`assets/fat/*.svg`) gösterilir.
   - Not.
   - Altta canlı hesap: "Toplam alış: X €, toplam maliyet: Y €" (Bölüm 4.3 formülüyle istemcide; kaydedilen değer backend'inkidir).
   - "Kaydet" → `POST` → detay sayfasına git.
5. **Detay sayfası `pages/AnimalIntakeDetail.tsx`.**
   - **Fiş kartı** (fatura görünümü):
     - Üstte fiş no, mod ve durum rozetleri.
     - Tedarikçi adı ve fatura no; tartım tarihi.
     - Ağırlıklar: canlıda canlı ve (kesimden sonra) karkas; kesilmişte karkas ve durumu.
     - Maliyet satırları tablosu: Alış (ağırlık × birim veya baş), Nakliye, Kesimhane, **Toplam maliyet**.
     - Gözlemler; "Bilmiyorum" olanlar "—".
     - Lot ve alış fişi bağlantıları (oluştuysa).
     - Sayfada "Yazdır" butonu (`window.print`, yalnız fiş kartı yazdırılır).
   - **Eylemler** (durum ve moda göre yalnız izinli olanlar):
     - Düzenle (aynı modal, PATCH; izin verilmeyen alanlar kapalı).
     - Teslim al (kesilmişte depo seçimi penceresi).
     - Kesimi kaydet (canlı `received`: karkas ağırlığı, durumu, kesim zamanı, kesimhane ücreti, depo).
     - İptal (onay penceresi).
     - Parçalama emri oluştur. Emir varsa onun yerine "Parçalama emrini aç" bağlantısı.
   - **Tahmin paneli** (`components/IntakeForecast.tsx`; iptal fişte gösterilmez):
     - Kasap şeması: `assets/carcass/lamb.json` okunur, SVG çizilir. Bölge rengi parçanın `kg_mid`'ine göre marka renginin açık–koyu tonu. Bölgede ad ve "7,3–8,2 kg".
     - Parça tablosu: Parça, Aralık (kg), Orta (kg), Satış €/kg, Maliyet €/kg.
     - Toplam kutuları: Toplam maliyet, Karkas kg maliyeti (canlıda aralık), Beklenen ciro (en kötü – en iyi, ortası büyük), Beklenen brüt kâr (aynı), Marj.
     - Canlı modda kesim öncesi üstte: "Tahmini karkas 23,0–25,0 kg (randıman %46–50)".
     - Rozetler:
       - "Sentetik veriyle eğitilmiş model" (`model.synthetic`).
       - "Bu tedarikçiden N kesim" (`supplier_history.cutting`).
       - Bilinmeyen alanlar varsa: "Cinsiyet ve yağlılık girilirse aralık daralabilir".
     - 503'te uyarı kutusu: "Tahmin servisi şu an kullanılamıyor; fiş işlemleri çalışmaya devam eder."
6. **Doğrulama.** `npm run build` (tip kontrolü dahil) Docker içinde geçmeli.

### 7.3 Bitti tanımı

- [ ] Migration + CRUD + receive/slaughter + forecast (stub ML ile) PR'ı Gün 4'te main'de (Kişi 3'ün Android'i buna bağlı).
- [ ] Bölüm 7.1'deki tüm entegrasyon testleri ve mevcut Go testleri yeşil.
- [ ] Web sayfaları çalışıyor; `npm run build` yeşil.
- [ ] `openapi.yaml` ve `docs/api-contract.md` güncel.
- [ ] Seed `olusturulan=49`.

---

## 8. Kişi 3 — Android ve görseller

### 8.1 Görsel varlıklar (önce, Gün 1–3, ayrı PR)

Bölüm 4.7'deki tüm dosyalar.
- Kasap şeması kuzunun yandan görünümüdür; bölgeler soldan sağa gerdan, kol, sırt (üst orta), kaburga (alt orta), but.
- Simgeler sade, tek renk ve 24px'te okunur olmalı.
- JSON'un iki kopyası birebir aynı olmalı. Android'de bunu doğrulayan birim testi yazılır: iki dosyanın içeriği eşit.

### 8.2 Android adımları

Mevcut mimariyi izle: Room (`data/db`), Retrofit (`data/net`), Hilt (`di/AppModule.kt`), Compose ekranları (`ui/`), tema (`ui/Theme.kt`), metinler `res/values/strings.xml`'de Türkçe.

1. **Room ve senkron.**
   - `ItemEntity`'ye `@ColumnInfo(name = "cut_type") val cutType: String? = null`.
   - `AppDatabase` sürümü 2 → 3; `MIGRATION_2_3`: `ALTER TABLE items ADD COLUMN cut_type TEXT`.
   - `ItemDto`'ya `@SerialName("cut_type") val cutType: String? = null`; `SyncRepository`'deki item eşlemesine ekle.
   - `FakeApiInterceptor`'daki sahte ürünlere Bölüm 7.1 adım 3'teki `cut_type` değerleri.
   - `MigrationTest`'e 2→3 testi ekle.
2. **Simgeli stok.**
   - `ui/CutIcons.kt`: `fun cutIconRes(cutType: String?): Int?` (bilinmeyen/`null` → `null`).
   - `LotsScreen.kt` içindeki `LotIcon`:
     - Bloke lot → kilit simgesi (mevcut).
     - `cutIconRes` varsa simge, `primaryContainer` kutuda `primary` renkle.
     - Yoksa baş harfler (mevcut).
   - Ad ve miktar metinleri aynen kalır.
   - `LotView`'e `cutType` taşınır: `buildLotViews` ürünün `cutType`'ını ekler.
3. **Stok haritası** (`ui/StockMapScreen.kt`).
   - Lotlar sekmesinin özet ekranında "Lot listesini aç" butonunun altına ikincil (tonal) "Stok haritası" butonu ekle. Yeni rota `StockMapRoute` (`AppRoot.kt`): Lotlar sekmesinde sayılır, üst barda geri oku vardır.
   - Şema `assets/carcass/lamb.json`'dan okunur ve Compose `Canvas`'ta `PathParser().parsePathString(d).toPath()` ile çizilir; ekran genişliğine sığacak biçimde ölçeklenir.
   - Bölge durumu, o `cut_type`'taki satışa uygun lotlardan (`LotView.forSale`) hesaplanır:
     - Satılabilir kg = 0 → `surfaceVariant` (gri), "Stok yok".
     - Satılabilir kg > 0 ve en az bir lotu kritik SKT (`ExpiryLevel <= CRITICAL`) → `tertiary` (turuncu).
     - Satılabilir kg > 0 → `primary` (mavi).
     - Yalnız bloke lotlar varsa → `error` (kırmızı).
   - Bölge üstünde ad ve toplam kg yazar.
   - Bölgeye dokununca şemanın altında o bölgenin lotları listelenir: ad, lot no, kalan miktar, SKT rozeti (mevcut `StatusPill` mantığı).
   - Kıyma, Sucuk, Fire şemada bölge değildir; şemanın altında simgeli çipler olarak toplam kg ile gösterilir.
   - Hesap saf fonksiyon olarak yazılır: `fun aggregateByCut(lots: List<LotView>, today: LocalDate): Map<String, CutStock>`. Birim testi yazılır.
4. **Parçalama tahminleri** (yalnız görüntüleme, internet gerekir).
   - `data/net/PlannerApi.kt`: `@GET("animal-intakes") suspend fun list(@Query("limit") limit: Int = 50): IntakeListDto` ve `@GET("animal-intakes/{id}/forecast") suspend fun forecast(@Path("id") id: String): ForecastDto`. DTO'lar Bölüm 4.4'e birebir; ondalıklar `BigDecimal` (mevcut serializer).
   - `AppModule.kt`'de mevcut Retrofit örneğinden `PlannerApi` sağla.
   - Özet ekranına "Parçalama tahminleri" butonu ekle; yeni rotalar `IntakesRoute` (liste) ve `IntakeForecastRoute(id)` (detay), Lotlar sekmesinde.
   - Liste: fiş no, tedarikçi, mod rozeti (Canlı/Kesilmiş), ağırlık, durum.
   - Detay:
     - Üstte toplam maliyet, beklenen ciro ve kâr aralığı.
     - Şema (stok haritasıyla aynı çizim bileşeni; bölge etiketi "7,3–8,2 kg").
     - Parça listesi.
     - Rozetler: sentetik model, "Bu tedarikçiden N kesim", bilinmeyen alanlar.
   - Çevrimdışıysa (mevcut `ConnectivityObserver`) "Bu ekran için internet gerekir" boş durumu. 503'te "Tahmin servisi şu an kullanılamıyor".
   - Android'de fiş oluşturma ve düzenleme bu sürümde **yok**.
5. **Testler.**
   - `MigrationTest` 2→3.
   - `CutIconsTest` (tüm anahtarlar ve `null`).
   - `aggregateByCut` testi: renk kuralının dört durumu.
   - `ForecastDto` ayrıştırma testi (Bölüm 4.4 örnek JSON'u test kaynağına kopyalanır).
   - JSON kopyaları eşitlik testi.
   - Mevcut testler yeşil (`gradlew testDebugUnitTest`).

### 8.3 Bitti tanımı

- [ ] Varlık PR'ı Gün 3'te main'de (Kişi 2'nin web sayfası buna bağlı).
- [ ] Android PR'ı: simgeli stok, stok haritası, tahmin ekranları; tüm testler yeşil; `android-test` CI işi yeşil.
- [ ] Emülatörde gösterim: sync sonrası Lotlar'da simgeler, stok haritası renkleri, tahmin ekranı açılıyor.

---

## 9. Takvim, PR sırası ve bağımlılıklar

Her kişi kendi dalında çalışır:

| Kişi | Dal adı |
|---|---|
| Kişi 1 | `feat/hayvan-girisi-ml` |
| Kişi 2 | `feat/hayvan-girisi-backend-web` |
| Kişi 3 | `feat/hayvan-girisi-android` |

Ara PR'lar için dal adının sonuna `-stub`, `-assets` gibi ek konur. Her PR'dan önce `main` ile güncellenir.

| Gün | Kişi 1 | Kişi 2 | Kişi 3 |
|---|---|---|---|
| 1 | Bu dosyayı oku, stub'ı yaz | Bu dosyayı oku, migration + domain | Bu dosyayı oku, şema JSON'u |
| 2 | **PR-1: ML stub → main** | domain testleri, repo CRUD | simgeler, yağlılık çizimleri |
| 3 | Veri üreteci | receive/slaughter, mlclient | **PR-2: varlıklar → main** |
| 4 | Modeller, aralıklar | **PR-3: backend çekirdek → main** (stub ML ile forecast) | Room 3, sync, simgeli stok |
| 5–6 | "Bilmiyorum", canlı hattı | Web liste + yeni fiş penceresi | Stok haritası |
| 7 | Öğrenme | Web detay + tahmin paneli | Tahmin ekranları |
| 8 | Testler, rapor | Entegrasyon testleri, openapi | Testler |
| 9 | **PR-4: gerçek model → main** | **PR-5: web + testler → main** | **PR-6: Android → main** |
| 10 | Ortak buluşma (Bölüm 10) | Ortak buluşma | Ortak buluşma |

Bağımlılık kuralları:
- Kişi 2 ve 3, gerçek model gelene kadar PR-1 stub'ı ile çalışır. Sözleşme aynı olduğu için PR-4 sonrası başka değişiklik gerekmez.
- Kişi 2'nin web tahmin paneli PR-2'deki şema JSON'una bağlıdır. PR-2 gecikirse geçici olarak dikdörtgen bölgeler çizilir, PR-2 gelince değiştirilir.
- Kişi 3'ün tahmin ekranı PR-3'e bağlıdır. Öncesinde Bölüm 4.4 örnek JSON'u ile sahte veriyle geliştirilir (debug derlemede `FakeApiInterceptor`'a `animal-intakes` yanıtları eklenebilir).
- Bir PR başka kişinin dosyasına dokunuyorsa birleştirilmez (Bölüm 5).

---

## 10. Ortak buluşma: kabul senaryosu

Üç PR'ın hepsi main'deyken üçünüz birlikte, temiz kurulumda aşağıdakileri sırayla yaparsınız. Her adımın beklenen sonucu yazılıdır; biri tutmazsa sahibi düzeltir ve senaryo baştan koşulur.

1. `docker compose down -v` → `docker compose up --build -d --wait` → `docker compose logs seed` çıktısında `olusturulan=49`.
2. Web → Hayvan Girişi → Yeni → **Kesilmiş**. Değerler:
   - Tedarikçi Yayla Hayvancılık
   - 25 kg, Soğuk
   - Kg başına 11,50
   - Yaş "Kuzu", diğerleri Bilmiyorum

   Kaydet. Beklenen:
   - Fiş `HG-<yıl>-001`, toplam maliyet 287,50 €.
   - Tahmin panelinde 7 parça aralıkla görünüyor; karkas kg maliyeti 11,5000.
   - Rozetlerde bilinmeyen alanlar (cinsiyet, yağlılık) ve "Bu tedarikçiden 0 kesim".
3. "Teslim al" → WH-MAIN. Beklenen:
   - Durum Teslim alındı; lot `KZ-2026-003` (seed KZ-2026-001/002'yi kullandığı için; başka yılda `KZ-<yıl>-001`), birim maliyet 11,5000.
   - Alışlar sayfasında yeni AF fişi.
4. "Parçalama emri oluştur" → emir açılır. Fiili ağırlıkları gir, toplamı 25 kg olacak şekilde (örneğin but 7,6 / kol 4,3 / sırt 2,6 / kaburga 3,0 / gerdan 2,1 / kıyma 2,5 / fire 2,9). Emri kapat.
5. Aynı tedarikçiyle ikinci kesilmiş fiş (22 kg). Beklenen: tahminde "Bu tedarikçiden 1 kesim".
6. **Canlı** fiş. Değerler:
   - 50 kg canlı, kg başına 5,80
   - Kesimhane 15,00
   - Erkek, Kuzu

   Beklenen:
   - Toplam maliyet 305,00 €.
   - Tahminde "Tahmini karkas … kg (randıman …)" ve karkas kg maliyeti aralık olarak.
   - "Teslim al" → lot oluşmaz, durum Teslim alındı.
   - "Kesimi kaydet": 24 kg, Soğuk, WH-MAIN → durum Kesildi, lot birim maliyeti 12,7083.
7. Android emülatör: uygulama verisini temizle (`pm clear`), WH-MAIN seç, senkronla. Beklenen:
   - Lotlar listesinde kuzu parçaları simgeli.
   - Stok haritasında bölgeler renkli (kuzu parçaları kritik SKT'de olduğu için turuncu).
   - Parçalama tahminleri ekranında 3 fiş; açılan fişin tahmini web'dekiyle aynı.
8. `docker compose stop ml` → web'de bir fişin tahmin paneli 503 uyarısını gösteriyor; fiş listesi ve detay çalışıyor; Android tahmin ekranı aynı uyarıyı veriyor. `docker compose start ml`.
9. Tüm test takımları yeşil:
   - Go: `go test -count=1 -timeout 45m ./...`
   - ML: `pytest`
   - Web: `npm run build`
   - Android: `gradlew testDebugUnitTest`
   - Ayrıca CI'daki altı iş.
10. README gereksinim tablosuna "Hayvan girişi ve parçalama tahmini" ve "Stok simgeleri ve stok haritası" satırları eklenir (tek PR, Kişi 2 açar, diğerleri onaylar).

---

## 11. Genel kurallar

- **Diller:** kullanıcıya görünen metinler Türkçe. Go ve Python yorumları mevcut dosyalardaki gibi ASCII Türkçe; Kotlin ve TypeScript'te dosyanın mevcut üslubu.
- **Para ve miktar:** backend'de para ve miktar asla `float` değildir (`shopspring/decimal`, mevcut `Qty` ve `Amount` tipleri). ML içeride `float` kullanabilir, dışarıya Bölüm 4.5 ondalıklarıyla string verir.
- **Kimlik:** UUIDv7 (`domain.NewID()`).
- **Commit ve PR:** her PR'ın açıklamasında hangi bölümü kapattığı ve test komutlarının çıktısı yazılır. Commit ve PR metinlerine yapay zekâ ortak yazar satırı eklenmez.
- **Kapsam dışı:** kapsam dışı bir şeye ihtiyaç doğarsa koda girmeden önce ekibe sorulur.

---

## 12. Sonraki sürüm (şimdi yapılmayacak)

- Talebe göre parçalama planı: bölge → ürün kuralları + doğrusal programlama, eksik ve gereken hayvan sayısı.
- Dana/sığır ve diğer türler: tür başına reçete, şema, veri ve model.
- Bir fişte birden çok hayvan; canlı hayvanın stok olarak izlenmesi; sakatat, deri ve baş gibi yan ürünler.
- Fiş alanlarının genişletilmesi (ör. kesimhane bilgisi, veteriner belgesi, kulak küpe no); bu sürümün tablosu migration ile genişletilir.
- Kesimlerde fotoğraf + yağlılık + gerçek ağırlık toplayıp yağlılık tahmini denemek.
- Android'den fiş oluşturma ve düzenleme.
