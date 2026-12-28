# API sözleşmesi (v1)

Android ve ML geliştiricileri için. Makine okunur karşılığı: [`backend/api/openapi.yaml`](../backend/api/openapi.yaml) (OpenAPI 3.1, `GET /api/v1/openapi.yaml` ile de servis edilir). Aşağıdaki örnekler çalışan API'den alınmıştır (`make up` sonrası seed verisiyle).

- **Base URL:** `http://localhost:8080/api/v1`
- **İçerik:** `Content-Type: application/json; charset=utf-8`. İstek gövdesi en fazla 1 MiB; **bilinmeyen alan 400** ile reddedilir.
- **Kimlik doğrulama:** henüz yok (TODO). CORS: `CORS_ORIGINS` (varsayılan `*`).
- **Sağlık:** `GET /api/v1/health` (kök takma adı `GET /health`) — DB ping'i yapar, DB yoksa `503`.

## Temel kurallar

### 1. Decimal'ler JSON'da STRING taşınır

Para ve miktar **asla JSON number değildir**; `float`'a dönüşmemesi için string gider ve string gelir:

```json
{ "qty": "25.000", "unit_cost": "18.1588" }
```

| Tür | Ölçek | Örnek | Not |
|---|---|---|---|
| Miktar (`Qty`) | 3 ondalık | `"25.000"` | `DECIMAL(14,3)` |
| Tutar / birim maliyet (`Amount`) | 4 ondalık | `"18.1588"`, `"287.5000"` | `DECIMAL(14,4)` |

- Yanıtlarda değerler her zaman **sabit ölçekle** yazılır (`"10"` değil `"10.0000"`).
- İstekte ölçekten **fazla ondalık reddedilir** (sessiz yuvarlama yok): `"qty": "1.0001"` → `400`. Eksik ondalık serbesttir (`"11.5"`).
- İstekte **JSON number reddedilir**: `"qty": 25` → `400 bad_request`.
- Android'de `BigDecimal`, ML'de `decimal.Decimal` kullanın; `Double`/`float` ile hesaplamayın.
- Yuvarlama (ROUND_HALF_UP): satır tutarı 2 ondalık, birim maliyet 4 ondalık; ayrıntı ve golden örnekler `docs/assumptions.md`, `docs/golden/*.json`.

### 2. ID'ler UUIDv7

Tüm `id` alanları UUIDv7 string'idir (`"01a16a05-80ac-7c0e-99be-2765fae80e39"`), **istemci tarafında da üretilebilir**: `POST` gövdesindeki opsiyonel `id` verilirse (UUIDv7 değilse `422`) sunucu onu kullanır, verilmezse üretir. İnsan okunur numaralar (`lot_no`, `code`, `doc_no`) ayrı, benzersiz alanlardır.

### 3. Zaman ve tarih

- Zaman damgaları RFC3339 **UTC**, milisaniyeli: `"2026-10-23T18:28:27.957Z"`.
- Takvim günleri (`received_at`, `expiry_date`): `"YYYY-MM-DD"`.

### 4. Hata formatı

```json
{ "error": { "code": "conflict", "message": "hareket zaten geri alinmis (01a1...)" } }
```

| HTTP | `code` | Ne zaman |
|---|---|---|
| 400 | `bad_request` | Bozuk JSON, bilinmeyen alan, decimal'in number gelmesi / fazla ondalık, geçersiz query parametresi |
| 404 | `not_found` | Kayıt yok |
| 405 | `method_not_allowed` | Metot desteklenmiyor |
| 409 | `conflict` | Tekrarlanan `code`/`lot_no`, zaten geri alınmış hareket, yetersiz stok |
| 422 | `validation_error` | Alan doğrulaması (zorunlu alan, enum, UUIDv7 değil, qty ≤ 0 …) |
| 500 | `internal` | Beklenmeyen hata (ayrıntı sızdırılmaz, sunucu logunda) |
| 503 | `unavailable` | Veritabanı erişilemiyor |

### 5. Liste yanıtları ve sayfalama

Listeler `{ "items": [...] }` döner. `limit` (varsayılan 200, en çok 1000) ve `offset` (varsayılan 0) desteklenir. Silme yoktur (`DELETE` yok); ürünü pasifleştirmek için `is_active=false` kullanın.

---

## Ana veriler: `items`, `suppliers`, `customers`, `warehouses`

Her biri için: `GET /{koleksiyon}`, `POST /{koleksiyon}`, `GET /{koleksiyon}/{id}`, `PUT /{koleksiyon}/{id}` (tam güncelleme; gövde varlığın tamamı).

| Koleksiyon | Liste filtreleri | Zorunlu alanlar |
|---|---|---|
| `/items` | `q` (code/name), `item_type`, `is_active` | `code`, `name`, `item_type`, `base_uom` |
| `/suppliers` | `q`, `supplier_type` | `code`, `name`, `supplier_type` |
| `/customers` | `q`, `customer_type` | `code`, `name`, `customer_type` |
| `/warehouses` | `warehouse_type` | `code`, `name`, `warehouse_type` |

Enum'lar: `item_type` ∈ `raw|finished|cut_part|by_product|waste`, `cut_type` ∈ `but|kol|sirt|kaburga|gerdan|kiyma|fire|sucuk|other` (opsiyonel; stok simgesi ve kasap şeması bölgesi) ya da `dana_bonfile|dana_antrikot|dana_roastbeef|dana_but|dana_dos|dana_kaburga|dana_onkol|dana_boyun|dana_kiymalik|dana_kemik_fire` (dana parçasının tahmin grubu), `base_uom` ∈ `kg|adet`, `supplier_type` ∈ `material|external_producer|livestock`, `customer_type` ∈ `market|wholesale|end_customer`, `warehouse_type` ∈ `internal|external_producer|quarantine|vehicle`.

`POST /items` isteği (`is_active` verilmezse `true`):

```json
{
  "code": "SUCUK-NARIN-1KG",
  "name": "Narin Sucuk 1 kg",
  "item_type": "finished",
  "base_uom": "adet",
  "unit_weight_kg": "1.000",
  "default_sale_price": "24.9000"
}
```

`201` yanıtı:

```json
{
  "id": "01a16a05-7ecf-7a76-a746-bda66672b80d",
  "code": "SUCUK-NARIN-1KG",
  "name": "Narin Sucuk 1 kg",
  "item_type": "finished",
  "cut_type": "sucuk",
  "base_uom": "adet",
  "unit_weight_kg": "1.000",
  "default_sale_price": "24.9000",
  "shelf_life_days": 90,
  "is_active": true,
  "created_at": "2026-10-23T18:28:27.473Z"
}
```

`unit_weight_kg` (adet → kg çevrimi, verim hesabı için), `default_sale_price` ve `shelf_life_days` `null` olabilir. `shelf_life_days` (1–3650, raf ömrü): lot oluşurken `expiry_date` verilmezse SKT lot tarihinden türetilir — alışta `received_at + shelf_life_days`, üretim kabulünde ve parçalama çıktısında işlem günü + `shelf_life_days`. Açıkça verilen `expiry_date` her zaman kazanır; raf ömrü tanımsızsa lot SKT'siz kalır. Müşteri/tedarikçi: `contact_name`, `phone`, `email`, `address` opsiyonel (`null`).

`item`, `customer`, `warehouse` ve `lot` değişiklikleri senkron akışına (`change_log`) da yazılır; tedarikçiler yazılmaz.

---

## Lotlar

### `GET /lots`

Filtreler: `item_id`, `status` (`active|blocked|recalled|consumed`), `q` (`lot_no` / ürün kodu / ürün adı / `root_lot.lot_no`), `has_mismatch=true|false` (alış belgesinde tutar uyuşmazlığı), `warehouse_id` (yalnızca o depoda stoğu olan lotlar; yanıtta `balances` da döner), `limit`, `offset`. Sıralama: giriş tarihi yeniden eskiye, sonra `lot_no`. Her lot nesnesi `root_lot_id` ve `root_lot_no` alanlarını taşır (alış lotu kendi kök lotudur; tek köklü parçalama çıktıları aynı kök lota bağlanır).

```json
{
  "items": [
    {
      "id": "01a16a05-80ac-7c0e-99be-2765fae80e39",
      "lot_no": "KZ-2026-001",
      "item_id": "01a16a05-7f03-7b9f-bc0a-dc9c3e78d5ff",
      "item_code": "KUZU-BUTUN",
      "item_name": "Bütün Kuzu",
      "supplier_id": "01a16a05-7e3c-7838-98d3-d75a768ebe1a",
      "supplier_name": "Yayla Hayvancılık",
      "origin_type": "purchase",
      "origin_id": "01a16a05-80b3-77e0-9c40-3dc341f5e096",
      "received_or_produced_at": "2026-03-02",
      "expiry_date": null,
      "initial_qty": "25.000",
      "uom": "kg",
      "unit_cost": "11.5000",
      "status": "active",
      "blocked_reason": null,
      "created_at": "2026-10-23T18:28:27.957Z",
      "purchase": {
        "receipt_id": "01a16a05-80b3-77e0-9c40-3dc341f5e096",
        "doc_no": "PR-KZ-2026-001",
        "invoice_no": "HY-F-0001",
        "unit_price": "11.5000",
        "line_total": "287.5000",
        "declared_line_total": "351.0000",
        "has_mismatch": true
      },
      "qty_on_hand": "25.000"
    }
  ]
}
```

- `purchase` yalnızca alış lotlarında doludur (diğerlerinde `null`). `has_mismatch = true` ⇒ belgede beyan edilen tutar (`declared_line_total`) hesaplanandan (`line_total = round2(qty × unit_price)`) farklı. Örnekte 25 kg × 11,50 = **287,50 €** ama belgede **351,00 €**.
- `qty_on_hand`: lotun tüm depolardaki stoğu (`v_lot_balance` toplamı).

### `GET /lots/{id}`

Liste öğesiyle aynı, ek olarak depo kırılımı:

```json
{
  "id": "01a16a05-db3c-7dcd-9490-f5273155112b",
  "lot_no": "KZ-2026-002",
  "qty_on_hand": "18.500",
  "balances": [
    { "warehouse_id": "01a16a05-7e4b-7b00-887a-35c06e0d9266", "warehouse_code": "WH-MAIN", "qty_on_hand": "18.500" }
  ],
  "...": "(diğer alanlar yukarıdaki gibi)"
}
```

### `GET /lots/{id}/detail` ve `GET /lots/by-no/{lot_no}/detail`

Tek çağrıda lot ve hayvan takip detayını döner (`404` yoksa): `lot` (tam `Lot` nesnesi, `root_lot_id`, `root_lot_no`, `balances` dahil), `root_lot` (kök alış/hayvan lot özeti + `invoice_no`), `animal_origins` (doğrudan ve `WITH RECURSIVE` geriye izleme atalarındaki tüm `animal_intake` kayıtları), `sibling_lots` (aynı parçalama veya aynı `root_lot_id` altındaki kardeş parçalar), `cutting_orders` (`produced_by | consumed_in`), `production_orders` (`produced_by | consumed_in`), `trace_backward`, `trace_forward` ve `movements` (en yeni 100 stok hareketi).

### `POST /lots` — alış lotu oluştur

**Tek transaction:** `purchase_receipt` (yoksa) + `lot` + `purchase_receipt_line` + `purchase_in` stok hareketi + `change_log`. Bir adım hata verirse hiçbiri kalmaz.

```json
{
  "lot_no": "KZ-2026-002",
  "item_id": "01a16a05-7f03-7b9f-bc0a-dc9c3e78d5ff",
  "supplier_id": "01a16a05-7e3c-7838-98d3-d75a768ebe1a",
  "warehouse_id": "01a16a05-7e4b-7b00-887a-35c06e0d9266",
  "received_at": "2026-03-03",
  "qty": "18.500",
  "unit_price": "11.7500"
}
```

Opsiyonel alanlar: `id` (istemci UUIDv7), `expiry_date`, `declared_line_total` (belgede yazan tutar; hesaplanandan farklıysa `has_mismatch=true`), `doc_no` (varsayılan `PR-<lot_no>`; aynı `doc_no` + aynı tedarikçi ⇒ mevcut belgeye satır eklenir), `invoice_no`.

`201` yanıtı `GET /lots/{id}` ile aynı biçimdedir; örnek (`18,5 × 11,75 = 217,375 → 217,38` ROUND_HALF_UP):

```json
{
  "lot_no": "KZ-2026-002",
  "initial_qty": "18.500",
  "uom": "kg",
  "unit_cost": "11.7500",
  "status": "active",
  "purchase": { "doc_no": "PR-KZ-2026-002", "unit_price": "11.7500", "line_total": "217.3800", "declared_line_total": null, "has_mismatch": false },
  "qty_on_hand": "18.500",
  "balances": [ { "warehouse_code": "WH-MAIN", "qty_on_hand": "18.500" } ],
  "...": "..."
}
```

Hatalar: `409` (`lot_no` veya `doc_no` çakışması, belge başka tedarikçiye ait), `422` (`item_id/supplier_id/warehouse_id` yok, ürün pasif, `qty ≤ 0`, UUIDv7 değil).

---

## Stok hareketleri (değiştirilemez defter)

### `GET /stock-movements`

Filtreler: `lot_id`, `ref_type`, `warehouse_id`, `movement_type`, `limit`, `offset`. Yeniden eskiye.

```json
{
  "items": [
    {
      "id": "01a16a05-db4e-751a-bd17-92a1dae9df7e",
      "lot_id": "01a16a05-db3c-7dcd-9490-f5273155112b",
      "lot_no": "KZ-2026-002",
      "warehouse_id": "01a16a05-7e4b-7b00-887a-35c06e0d9266",
      "movement_type": "purchase_in",
      "qty": "18.500",
      "unit_cost": "11.7500",
      "ref_type": "purchase_receipt",
      "ref_id": "01a16a05-db46-7075-8429-9c11036898d5",
      "reverses_movement_id": null,
      "device_id": null,
      "client_created_at": null,
      "note": null,
      "created_at": "2026-10-23T18:28:51.151Z"
    }
  ]
}
```

`qty` **işaretlidir**: giriş `+`, çıkış `−`. `movement_type`: `purchase_in, send_to_producer, production_consume, production_in, cutting_consume, cutting_in, transfer_out, transfer_in, sale_out, return_in, waste_out, reprocess_consume, reprocess_in, adjustment, reversal`.

### `POST /stock-movements/{id}/reverse`

Hareketi ters kayıtla geri alır: aynı lot/depo/birim maliyet, işareti ters `qty`, `movement_type = "reversal"`, `reverses_movement_id` = orijinal. Gövde **opsiyoneldir**:

```json
{ "note": "yanlis giris", "id": "<istemci UUIDv7>", "device_id": "<UUIDv7>" }
```

`201` yanıtı:

```json
{
  "id": "01a16a05-e1d9-7735-bc17-e9e659af88bf",
  "lot_id": "01a16a05-db3c-7dcd-9490-f5273155112b",
  "lot_no": "KZ-2026-002",
  "warehouse_id": "01a16a05-7e4b-7b00-887a-35c06e0d9266",
  "movement_type": "reversal",
  "qty": "-18.500",
  "unit_cost": "11.7500",
  "ref_type": "stock_movement",
  "ref_id": "01a16a05-db4e-751a-bd17-92a1dae9df7e",
  "reverses_movement_id": "01a16a05-db4e-751a-bd17-92a1dae9df7e",
  "note": "yanlis giris",
  "created_at": "2026-10-23T18:28:52.826Z"
}
```

Kurallar: yalnızca tek hareketli belgelerin hareketleri geri alınabilir (bugün `ref_type = purchase_receipt`); çok hareketli bir belgeye bağlı hareket (ör. `production_order` sevk/teslim hareketleri) tek başına geri alınamaz (`422`) — transferin yarısı geri alınırsa stok yoktan oluşur ve belge defterden ayrışır. Bir hareket **en fazla bir kez** geri alınır (tekrar → `409`); bir `reversal` geri alınamaz (`422`); geri alma stoğu **negatife düşürüyorsa** `409` ("geri alma stogu negatife dusurur"); olmayan hareket `404`. İstekte `id` verilip aynı `id` ile tekrar gönderilirse mevcut ters kayıt döner (idempotent).

---

## Alışlar (`purchase-receipts`)

Bir alış fişi (`purchase_receipt`) bir veya daha fazla satır (`purchase_receipt_line`) içerir; her
satır **tek bir lot** + `purchase_in` hareketi doğurur — `POST /purchase-receipts` yazma yolu
`POST /lots` ile **AYNI** fonksiyonu (`createPurchaseLotInTx`) her satır için bir kez çağırır;
tek fark çok satırlı belgenin **tek bir transaction'da** yazılmasıdır (bir satır başarısız olursa
hiçbiri kalmaz).

### `GET /purchase-receipts`

Filtreler: `supplier_id`, `item_id` (en az bir satırında bu ürün olan belgeler), `from`/`to`
(`received_at` tarih aralığı), `has_mismatch` (en az bir satırda tutar uyuşmazlığı). Satır
içermez (performans, diğer liste uç noktalarıyla aynı desen):

```json
{
  "items": [
    {
      "id": "01a1...", "doc_no": "PR-KZ-2026-001", "supplier_id": "01a1...",
      "supplier_name": "Yayla Hayvancılık", "invoice_no": "HY-F-0001", "received_at": "2026-03-02",
      "line_count": 1, "total_amount": "287.5000", "has_mismatch": true, "created_at": "2026-10-28T..."
    }
  ]
}
```

### `GET /purchase-receipts/{id}`

Belge başlığı + satırlar (hesaplanan `line_total` ve beyan edilen `declared_line_total` yan yana,
`has_mismatch`) + satırların oluşturduğu **lotlar** (tam `Lot` görünümü, bakiye dahil) + ilgili
`purchase_in` **stok hareketleri**.

### `POST /purchase-receipts` — çok satırlı alış fişi oluştur

```json
{
  "supplier_id": "01a1...",
  "invoice_no": "HY-F-0001",
  "received_at": "2026-03-02",
  "lines": [
    { "lot_no": "KZ-2026-001", "item_id": "01a1...", "warehouse_id": "01a1...", "qty": "25.000", "unit_price": "11.5000", "declared_line_total": "351.0000" },
    { "lot_no": "KZ-2026-002", "item_id": "01a1...", "warehouse_id": "01a1...", "qty": "18.500", "unit_price": "11.7500" }
  ]
}
```

`doc_no` opsiyoneldir: verilmezse `AF-<yıl>-NNN` **atomik** üretilir ve tüm satırlar bu belgeye
yazılır; verilip aynı `doc_no` + aynı `supplier_id` ile tekrar gönderilirse mevcut belgeye satır
eklenir (`POST /lots` ile aynı kural), başka tedarikçiye aitse `409`. `201` yanıtı
`GET /purchase-receipts/{id}` ile aynı biçimdedir (`lines`/`lots`/`movements` dahil). Hatalar:
`409` (tekrarlanan `lot_no`/`doc_no` çakışması), `422` (`lines` boş, alan doğrulaması).

---

## Fatura/irsaliye okuma (`invoice-imports`) — isteğe bağlı özellik

Ayrıntılı: [`docs/invoice-ocr.md`](invoice-ocr.md). **KESİN KURAL**: asistan sadece **öneri**
üretir; `confirm` olmadan hiçbir lot/stok hareketi/alış fişi oluşmaz.

### `POST /invoice-imports` — fatura/irsaliye yükle, asistana okut

`multipart/form-data`, dosya alanı `file` (jpg/png/pdf, azami 15 MB). Belgeyi
Ayarlar'da seçili asistan modeli okur (en fazla 150 sn); sonuç **öneri** olarak `status=extracted` ile
kaydedilir. **Okunamazsa hiçbir kayıt oluşmaz:** anahtar/model seçilmemişse `409`, model okuyamazsa `503`,
dosya açılamıyorsa veya 10 sayfadan uzunsa `422`.

`201` yanıtı (kısaltılmış):

```json
{
  "id": "01a1...", "file_name": "fatura.jpg", "status": "extracted", "overall_confidence": 0.87,
  "ocr": {
    "supplier_name": { "value": "Yayla Hayvancılık", "confidence": 0.95, "source_text": "Yayla Hayvancılık", "warnings": [] },
    "document_no": { "value": "HY-F-0001", "confidence": 0.9, "source_text": "Fatura No: HY-F-0001", "warnings": [] },
    "document_date": { "value": "2026-03-02", "confidence": 0.9, "source_text": "02.03.2026", "warnings": [] },
    "currency": { "value": "EUR", "confidence": 0.8, "source_text": "€", "warnings": [] },
    "lines": [
      {
        "product_name": { "value": "Bütün Kuzu", "confidence": 0.92, "source_text": "Bütün Kuzu", "warnings": [] },
        "quantity": { "value": "25.000", "confidence": 0.9, "source_text": "25,000 kg", "warnings": [] },
        "unit": { "value": "kg", "confidence": 0.9, "source_text": "kg", "warnings": [] },
        "unit_price": { "value": "11.50", "confidence": 0.9, "source_text": "11,50", "warnings": [] },
        "line_total": { "value": "351.00", "confidence": 0.9, "source_text": "351,00", "warnings": ["TUTAR_UYUSMAZLIGI: ..."] },
        "lot_no": { "value": "KZ-2026-001", "confidence": 0.8, "source_text": "LOT: KZ-2026-001", "warnings": [] },
        "expiry_date": { "value": null, "confidence": 0.0, "source_text": "", "warnings": [] },
        "warnings": ["TUTAR_UYUSMAZLIGI: 25.000 x 11.50 = 287.50, okunan satir tutari 351.00"]
      }
    ],
    "overall_confidence": 0.87, "raw_text": "...", "warnings": []
  },
  "purchase_receipt_id": null, "confirmed_at": null, "discarded_at": null
}
```

### `GET /invoice-imports` / `GET /invoice-imports/{id}`

Liste: dosya adı, tarih, durum (`extracted|confirmed|discarded`), genel güven, onaylandıysa
`purchase_receipt_id`/`purchase_receipt_doc_no`. Detay: yukarıdaki `ocr` + **taze hesaplanan**
(DB'de saklanmaz) `supplier_candidates` ve `line_item_candidates` (basit normalize + Levenshtein
benzerliğiyle mevcut tedarikçi/ürün kayıtlarından en iyi 3 aday, skor `0`–`1`; eşleşme yoksa boş
dizi). Skoru `1` olan aday kesin sayılır, web formunda seçili gelir.

### `GET /invoice-imports/{id}/file`

Yüklenen görseli/PDF'i olduğu gibi döner (web'de sol panel önizlemesi).

### `POST /invoice-imports/{id}/confirm` — onayla, alış fişi oluştur

Gövde **OCR çıktısı DEĞİL, kullanıcının düzelttiği** veridir — `POST /purchase-receipts` ile
**AYNI şekil** (`CreatePurchaseReceiptRequest`) ve **AYNI yazma yolu** kullanılır (ikinci bir alış
fişi oluşturma yolu yoktur). `200` yanıtı `GET /invoice-imports/{id}` ile aynı biçimdedir,
`purchase_receipt_id` artık doludur. `status != extracted` ise `409` (zaten `confirmed` ya da
`discarded`); alan doğrulaması `422`.

### `POST /invoice-imports/{id}/discard` — vazgeç

Sadece `status=extracted` bir kaydı `discarded` yapar; hiçbir lot/hareket/fiş etkilenmez.
`status != extracted` ise `409`.

### `DELETE /invoice-imports/{id}` — belgeyi sil

`extracted` veya `discarded` bir kaydı ve yüklenen dosyasını siler (`204`); hiçbir lot/hareket/fiş
etkilenmez. `confirmed` kayıt alış fişinin kaynak belgesidir, silinemez (`409`).

---

## Satış / Sevkiyat / İade

Ayrıntılı: [`backend/api/openapi.yaml`](../backend/api/openapi.yaml) (`sales` tag'i).

### `POST /sales-orders` — satış oluştur

Online (REST) kurallar: lot `active` olmalı (aksi halde `422`, mesajda `LOT_BLOCKED`), belirtilen depoda
bakiye yeterli olmalı (aksi halde `409`, mesajda `INSUFFICIENT_STOCK`). Aynı istemci `id`'siyle tekrar
gelen istek mevcut siparişi döner (idempotent). `/sync/push`'un `sales_order/create` işlemesiyle **aynı
servis fonksiyonu** kullanılır (bkz. `docs/sync.md`).

```json
{
  "customer_id": "01a1...",
  "warehouse_id": "01a1...",
  "sold_at": "2026-03-10T09:00:00Z",
  "create_shipment": true,
  "lines": [
    { "item_id": "01a1...", "lot_id": "01a1...", "qty": "30.000", "unit_price": "24.9000" }
  ]
}
```

`201` yanıtı satırları (`lines`, her birinde `lot_no`, `line_total`, `stock_movement_id`,
`recall_violation`, `negative_stock_violation`) ve `create_shipment=true` ise oluşan sevkiyatı (`shipments`, her birinde lot/miktar
satırları) içerir. `order_no` boşsa `SAT-<yıl>-NNN` atomik üretilir; sevkiyat `SHP-<yıl>-NNN`.

### `GET /sales-orders` / `GET /sales-orders/{id}`

Liste filtreleri: `customer_id`, `lot_id`, `from`/`to` (sold_at, `YYYY-MM-DD`). Detay satırları +
sevkiyatları içerir; liste yalnızca `has_violation` (en az bir satırda `recall_violation=true` veya
`negative_stock_violation=true`) bayrağını taşır. `negative_stock_violation`: offline satışta bakiye
yetersizdi, satış kaydedildi ve stok negatife düştü (satıra bağlı `NEGATIVE_STOCK_OFFLINE` uyarısı).
Her satır `returned_qty` (o satıra bağlı iadelerin toplamı) taşır; `qty - returned_qty` sıfırsa satır
tamamen iade edilmiştir. Detay, ihlalli satışta `review_status` da döner: `returned` (tüm ihlalli satırlar
tamamen iade edildi), `reviewed` (her ihlalli satır ya iade edildi ya da — geri çağırma ihlali yoksa —
eksi stok uyarısı okundu), aksi halde `open`. İhlalsiz satışta alan yoktur.

### `POST /customer-returns` — müşteri iadesi

`sales_line_id` veya `lot_id`'den en az biri verilmeli. `return_in` hareketi (+qty) aynı lota geri girer.
Satılan miktarın üstünde iade `422`: `sales_line_id` verilmişse o satırın `qty`'sine, verilmemişse lotun
toplam satışına (tüm `sale_out` hareketleri) göre kontrol edilir. `lot_id`'den depo türetimi: o lotun en
son `sale_out` hareketinin deposu (bu lot hiç satılmadıysa `422`).

```json
{ "customer_id": "01a1...", "sales_line_id": "01a1...", "qty": "4.000", "reason": "musteri memnun degil" }
```

## Bloke lot mekanizması

### `POST /lots/{id}/block` / `POST /lots/{id}/unblock`

`block`: gövdede `{"reason": "..."}` zorunlu; `lot.status='blocked'`, `blocked_reason` güncellenir.
`unblock`: gövde yok; `status='active'`, `blocked_reason=null`. İkisi de `change_log`'a yazar (pull'daki
`blocked_lot_ids` her çekmede güncel tam listedir). Geri çağırma servisi (Görev 3) bu uç noktaları
yeniden kullanacaktır.

## Senkron

Ayrıntılı akış ve çakışma kuralları: [`docs/sync.md`](sync.md).

### `POST /sync/push`

```json
{
  "device_id": "0192f6c2-7b1e-7c3a-9d2e-5a1f0c4b8e21",
  "operations": [
    {
      "op_id": "0192f6c2-8a00-7000-8000-000000000001",
      "entity": "sales_order",
      "action": "create",
      "payload": {
        "customer_id": "01a1...", "warehouse_id": "01a1...", "sold_at": "2026-03-02T10:00:00Z",
        "lines": [{ "item_id": "01a1...", "lot_id": "01a1...", "qty": "2.000", "unit_price": "24.9000" }]
      },
      "client_created_at": "2026-03-02T10:00:00Z"
    }
  ]
}
```

Yanıt (`200`):

```json
{
  "results": [
    { "op_id": "0192f6c2-8a00-7000-8000-000000000001", "status": "applied", "message": "satis kaydedildi: SAT-2026-001" }
  ],
  "server_seq": 23
}
```

Aynı `op_id` tekrar gönderilirse: `"status": "duplicate", "message": "op_id daha once islendi (ilk sonuc: applied)"`.
`status` ∈ `applied | duplicate | flagged | rejected`. Desteklenen `entity`/`action`: `sales_order`/`create`,
`customer_return`/`create`. Payload işleme gerçektir (stub değil): ayrıntılı offline kurallar, `flagged`/`rejected`
anlamları ve örnek akış `docs/sync.md`'dedir.

### `GET /sync/pull?since_seq=0&device_id=...&limit=500`

```json
{
  "changes": [
    { "seq": 22, "entity": "lot", "entity_id": "01a16a05-80ac-7c0e-99be-2765fae80e39", "action": "upsert", "payload": { "id": "01a16a05-80ac-7c0e-99be-2765fae80e39", "lot_no": "KZ-2026-001", "initial_qty": "25.000", "...": "..." } }
  ],
  "next_seq": 22,
  "has_more": false,
  "blocked_lot_ids": ["01a16a05-80ac-7c0e-99be-2765fae80e39"]
}
```

`entity` ∈ `item | customer | warehouse | lot`; `payload` ilgili varlığın API JSON'udur (lot payload'ında `qty_on_hand`/`balances` yoktur). `blocked_lot_ids`: bloke/geri çağrılmış tüm lotlar (her çekmede tam liste). `next_seq`'i saklayıp sonraki çekmede `since_seq` olarak gönderin.

---

## Dış üretim siparişleri (Görev 1)

Durum makinesi: `draft → materials_sent → received → closed`. Geçersiz geçişler `409`. Ayrıntılı kurallar ve örnekler: [`docs/assumptions.md`](assumptions.md) ("Dış üretim (Görev 1) servisine ilişkin varsayımlar ve tespitler").

### `POST /production-orders` — sipariş oluştur (durum `draft`)

```json
{
  "product_item_id": "01a174fc-3594-70aa-9633-15f7e5522093",
  "producer_supplier_id": "01a174fc-2e17-7a08-ac08-30badb2fc575",
  "external_warehouse_id": "01a174fc-2fdf-70da-a64b-a8994d461a3c",
  "planned_qty": "85",
  "service_unit_price": "5.5000",
  "sale_price": "24.9000"
}
```

Opsiyonel: `id`, `order_no` (boşsa `URT-<yıl>-NNN` **atomik** üretilir — eş zamanlı isteklerde de çakışmaz). Oluşturulunca ML servisine (`ML_URL`) en iyi gayretle bir tahmin istenir (`prediction`, `stage: "draft"`; malzeme kompozisyonu henüz bilinmediği için yalnızca adet tahmini, `predicted_ekp_unit: null`); ML kapalıysa sipariş yine oluşturulur, `prediction` boş kalır.

### `POST /production-orders/{id}/send-materials` — hammadde sevk et

`draft` veya `materials_sent` durumunda kabul edilir (kısmi/çok partili sevkiyat için tekrar çağrılabilir):

```json
{ "lines": [
  { "lot_id": "01a174fc-3daa-7e29-a6a6-335611b68b22", "qty": "100.000" },
  { "lot_id": "01a174fc-401c-74de-8157-9942629d7faf", "qty": "2.000" },
  { "lot_id": "01a174fc-428f-7e29-bbdd-f963c4344fe6", "qty": "5.000" }
]}
```

Her satır için `send_to_producer` (−) + `transfer_in` (+) hareket çifti ve bir `production_input` satırı oluşur; durum `materials_sent` olur. Başarılı her çağrıdan sonra (en iyi gayret) ML'e GERÇEK sevk edilen et miktarıyla tekrar sorulup yeni bir tahmin satırı eklenir — artık kesin malzeme maliyeti bilindiği için bu satırda `predicted_ekp_unit` doludur (bkz. `GET .../cost-report` örneği). Hatalar: lot aktif değilse (`blocked`/`recalled`/`consumed`) `422`; lotun ürününde `material_category` yoksa `422` (ör. `KUZU-BUTUN`); lotun tek bir depoda yeterli bakiyesi yoksa `409`; aynı lot bu siparişe ikinci kez gönderilirse `409` (bir lot, bir siparişe en fazla bir kez sevk edilir).

### `POST /production-orders/{id}/receive` — mamulü teslim al

Yalnız `materials_sent` durumunda kabul edilir:

```json
{
  "received_qty": "85",
  "output_lot_no": "SUC-2026-045",
  "service_invoice_no": "URT-2026-045-INV",
  "service_invoiced_qty": "85",
  "returns": [{ "lot_id": "01a174fc-3daa-7e29-a6a6-335611b68b22", "qty": "10.000" }]
}
```

`returns` opsiyoneldir (dış üreticiden geri gelen artan hammadde). İade edilmeyen (fire dahil) miktar `production_consume` ile düşülür ve maliyete girer. `200` yanıtı (kısaltılmış, golden `UR-001` ile birebir):

```json
{
  "status": "received",
  "material_cost": "1076.0000",
  "service_cost": "467.5000",
  "total_cost": "1543.5000",
  "ekp_unit": "18.1588",
  "output_lot_id": "01a174fc-51e3-79b8-b35c-a3b67b3b2efd",
  "output_lot_no": "SUC-2026-045",
  "warnings": []
}
```

`INVOICED_QTY_MISMATCH` (`service_invoiced_qty ≠ received_qty`) ve `QTY_VARIANCE` (`|received_qty − planned_qty| / planned_qty > %2`) uyarıları `warnings`'e eklenir. Hatalar: `materials_sent` dışı durumda `409`; iade miktarı sevk edilenden fazlaysa `422`; bir hammaddenin ürününde `material_category` tanımlı değilse `422`.

### `POST /production-orders/{id}/close` — kapat

Yalnız `received` durumunda kabul edilir. Gövde opsiyonel: `receive`'de `service_invoice_no` verilmediyse burada (`{"service_invoice_no": "..."}`) tamamlanabilir; ikisi de boşsa `422`.

### `GET /production-orders/{id}/cost-report` — maliyet raporu

`received` veya `closed` durumunda (aksi halde `422`):

```json
{
  "order_no": "URT-2026-045",
  "lines": [
    { "label": "Dana Eti", "qty": "100.000", "unit_price": "9.7000", "amount": "970.00" },
    { "label": "Sucuk Baharatı", "qty": "2.000", "unit_price": "24.0000", "amount": "48.00" },
    { "label": "Bağırsak", "qty": "5.000", "unit_price": "11.6000", "amount": "58.00" },
    { "label": "Hizmet bedeli", "qty": "85.000", "unit_price": "5.5000", "amount": "467.50" }
  ],
  "ekp_unit": "18.1588", "ekp_display": "18.16", "ekp_per_kg": "18.1588",
  "yield_input_pct": "79.44", "yield_meat_ratio": "0.8500",
  "revenue": "2116.50", "gross_profit_total": "573.00", "margin_pct": "27.07",
  "qty_variance_pct": "0.00", "warnings": [],
  "prediction": {
    "model_name": "production_baseline_supplier_mean", "baseline": true, "stage": "materials_sent",
    "predicted_delivered_qty": "84.87", "predicted_ekp_unit": "18.1783",
    "actual_delivered_qty": "85.000", "actual_ekp_unit": "18.1588",
    "delivered_qty_error_abs": "0.130", "delivered_qty_error_pct": "0.15",
    "ekp_error_abs": "-0.0195", "ekp_error_pct": "0.11"
  }
}
```

`ekp_display` yalnızca gösterim içindir; değerleme `ekp_unit` veya `total_cost` üzerinden yapılır (bkz. `docs/assumptions.md`, yuvarlama notu). `prediction.predicted_ekp_unit` **hibrit bir tahmindir**: ML'in kendisi maliyet bilmez (yalnızca fiziksel verimi/adedi tahmin eder), bu alan sunucuda `(material_cost + round2(predicted_qty × service_unit_price)) / predicted_qty` formülüyle hesaplanır. İki aşamalı: `stage: "draft"` (sipariş oluşunca, malzeme maliyeti henüz bilinmediği için `predicted_ekp_unit: null`) ve `stage: "materials_sent"` (hammadde sevki tamamlanınca, kesin malzeme maliyetiyle hesaplanır — yukarıdaki örnek bu aşamadandır). Ayrıntı: `docs/assumptions.md` ("Hibrit EKP tahmini").

### `GET /production-orders/{id}/movements`

Bu siparişe ait tüm stok hareketlerini (`send_to_producer`, `transfer_in/out`, `production_consume`, `production_in`) kronolojik döner; biçim `GET /stock-movements` ile aynıdır.

---

## İzlenebilirlik (Görev 3)

Ayrıntılı veri modeli, recursive CTE mantığı ve adım adım senaryo: [`docs/traceability.md`](traceability.md).
KRİTİK: bu bölümdeki hiçbir uç nokta ML'e dayanmaz; tüm sonuçlar `lot_link` (kesin kayıt ilişkileri)
üzerinden MySQL 8 `WITH RECURSIVE` ile hesaplanır.

### `GET /lots/{id}/trace-forward` — ileri izleme

Kök lottan türeyen TÜM alt lotları (çok seviyeli, çok yollu) döner. Kök dahil her düğüm için: `lot_no`,
`item_name`, `depth`, `path`, `parent_lot_id`/`qty_from_parent`/`process_type`/`process_id` (kökte null),
`total_produced_qty`, `ratio_from_parent`, güncel depo bakiyesi (`current_stock`/`qty_on_hand_total`),
sevkiyatlar (`shipments`), satışlar (`sales`, `recall_violation` bayraklı) ve `returned_qty`. `summary`:
`affected_lot_count`, depo UOM bazında `remaining_stock`, müşteri bazında `customers`
(`qty_shipped`/`qty_returned`) ve kayıtlı ikinci kademe dağıtımlar (`downstream`). Kayıt yoksa
`downstream_known=false` ve `downstream_note` açıklama taşır (bkz. "İkinci kademe dağıtım").

```json
{
  "root_lot_id": "01a1...", "root_lot_no": "ET-2026-001",
  "nodes": [
    { "lot_id": "01a1...", "lot_no": "SUC-2026-045", "depth": 1, "qty_from_parent": "100.000", "returned_qty": "2.000", "sales": [ { "order_no": "SAT-2026-002", "customer_name": "Market B", "qty": "25.000", "recall_violation": false } ] }
  ],
  "summary": { "affected_lot_count": 2, "customers": [ { "customer_name": "Market A", "qty_shipped": "30.000", "downstream_known": false, "downstream_note": "İkinci kademe dağıtım kaydı yok, market ile iletişime geçilmeli", "downstream": [] } ] }
}
```

### `GET /lots/{id}/trace-backward` — geri izleme

Verilen lottan yukarı, kullanılan TÜM hammadde lotlarını (çok seviyeli) döner: `supplier_name` +
iletişim (`supplier_phone`/`supplier_email`), parti tarihi, SKT, `qty_used`, `process_type`/`process_id`
ve çözülebiliyorsa `order_no` (production/cutting). `summary`: `raw_lot_count`, `supplier_count`.

### `GET /lots/{id}/genealogy`

Tek çağrıda yukarı + aşağı: `nodes` (`level`: negatif=yukarı, 0=kök, pozitif=aşağı) ve `edges`
(`from_lot_id`/`to_lot_id`/`qty`/`uom`/`process_type`/`process_id`) — web'de grafik görselleştirmesi için.

## Geri çağırma (Görev 3)

### `POST /recalls` — geri çağırma başlat

```json
{ "root_lot_id": "01a1...", "reason": "kalite sikayeti" }
```

Tek transaction: `trace-forward` çalıştırılır; kök ve türeyen TÜM lotlar `recall_lot`'a yazılır
(`depth`+`path` dahil) ve `status='recalled'` yapılır (mevcut bloke mekanizması — `POST /lots/{id}/block`
ile AYNI `change_log` deseni — yeniden kullanılır, bkz. `blocked_reason = "<recall_no>: <reason>"`). Her
etkilenen lot için müşteri×lot bazında `recall_customer` satırı oluşur (`qty_shipped` = satış satırları +
siparişsiz sevkiyatların birleşiminden, `qty_returned` = `customer_return`'den), `contact_status='pending'`.
Aynı kök lot için AÇIK bir geri çağırma zaten varsa `409` (mesajda mevcut `recall_no`).

`201` yanıtı `GET /recalls/{id}` ile aynıdır (`affected_lots`, `customers` dahil).

### `GET /recalls` / `GET /recalls/{id}`

Liste: `recall_no`, kök lot, sebep, durum, `affected_lot_count`, `pending_customer_count`. Detay:
yukarıdakilere ek `affected_lots` (lot_no, item_name, depth, status) ve `customers`
(`qty_shipped`/`qty_returned`/`remaining_risk_qty`/`contact_status`/`has_violation`/`downstream_known`).
`has_violation`, geri çağrılan lotun O MÜŞTERİYE satıldığı anlamına gelir. `/sync/push` ile geç düşen satış
`customers`'ı günceller: miktar artar, müşteri yoksa eklenir, `contact_status` `pending` olur, geri çağırma
kapalıysa `open`'a döner. Sonradan gelen iade açık geri çağırmada `qty_returned`'ü günceller.

### `PATCH /recalls/{id}/customers/{recall_customer_id}`

```json
{ "contact_status": "confirmed", "notes": "telefonla ulasildi" }
```

`contact_status` ∈ `pending|contacted|confirmed` ve/veya `notes`; en az biri zorunlu.

### `POST /recalls/{id}/close` / `POST /recalls/{id}/reopen`

`close`: tüm müşteriler `confirmed` değilse `422` (mesajda eksik müşteri/lot listesi); aksi halde
`status='closed'`. `reopen`: kapatılmış geri çağırmayı tekrar `open` yapar (lotların bloke durumu
BUNDAN etkilenmez; kaldırmak için ayrı `POST /lots/{id}/unblock` kullanılır).

### `GET /recalls/{id}/contact-list?format=csv`

Varsayılan JSON (`{"items": [...]}`, `GET /recalls/{id}`'in `customers` alanıyla aynı biçim); `format=csv`
ise market bazlı iletişim listesini CSV olarak indirir (müşteri, telefon, mail, lot, sevk miktarı, iade
miktarı, kalan risk, durum) — jüri demosunda kullanılan uç nokta.

## Parçalama (Görev 2)

Ayrıntılı: [`docs/cutting.md`](cutting.md) (dağıtım yöntemleri, fire/yan ürün muamelesi, kuruş
yuvarlama, ağırlık dengesi kontrolü, dokümandaki 25 kg/22 kg ve 287,50/351,00 tutarsızlıklarının
sistemde nasıl yakalandığı).

### `POST /cutting-recipes` / `GET /cutting-recipes` / `GET /cutting-recipes/{id}` / `PUT /cutting-recipes/{id}`

```json
{
  "code": "REC-KUZU-01",
  "name": "Bütün kuzu parçalama",
  "animal_type": "lamb",
  "lines": [
    { "part_item_id": "01a1...", "expected_ratio": "0.3000", "reference_sale_price": "16.0000", "is_by_product": false, "is_waste": false }
  ]
}
```

`lines[].expected_ratio` toplamı 1,0000 (±0,0005 tolerans) değilse `422`. `PUT` tam güncellemedir
(satırlar silinip yeniden yazılır); var olan parçalama emirlerini etkilemez.

### `POST /cutting-orders` — parçalama emri oluştur (durum `draft`)

```json
{
  "recipe_id": "01a1...",
  "input_lot_id": "01a1...",
  "input_weight_kg": "25.000",
  "allocation_method": "value",
  "cut_at": "2026-03-05T10:00:00Z",
  "cost_basis": "computed",
  "resolution_note": "Birim fiyat (11,50 €/kg) ve ağırlık (25 kg) tutarlı; hatalı olan tek alan beyan edilen toplam."
}
```

`order_no` boşsa `CUT-<yıl>-NNN` atomik üretilir. Giriş lotu `active` olmalı (`422` aksi halde,
`LOT_BLOCKED` değil doğrudan mesajda belirtilir) ve yeterli bakiyeye sahip olmalı (`409`). Giriş
lotunun alış belgesinde tutar uyuşmazlığı varsa (`has_mismatch`), hesaplanan ve beyan edilen toplam
arasındaki karar — `cost_basis` + `resolution_note` — **BURADA, emir oluşturulurken** sabitlenir;
sonraki adımlar bunu değiştiremez. Uyuşmazlık çözümlenmezse (`cost_basis`/`resolution_note`
verilmezse) emir yine oluşur ama `closable=false` kalır (`MISMATCH_RESOLUTION_MISSING`) — düzeltmek
için aynı lotla yeni bir emir açılmalıdır.

`201` yanıtı (kısaltılmış):

```json
{
  "order_no": "CUT-2026-001", "status": "draft", "total_input_cost": "287.5000",
  "cost_basis_used": "computed", "closable": false,
  "outputs": [ { "part_item_code": "KUZU-BUT", "expected_weight_kg": "7.500", "predicted_weight_kg": "7.420", "actual_weight_kg": null } ],
  "warnings": ["PURCHASE_TOTAL_MISMATCH"]
}
```

`outputs[].expected_weight_kg` reçeteden (`input_weight_kg × expected_ratio`); `predicted_weight_kg`
ML'in `/predict/cutting` tahminidir (en iyi gayret; ML kapalıysa `null`).

### `PUT /cutting-orders/{id}/outputs` — fiili ağırlıkları gir/güncelle

```json
{ "outputs": [ { "part_item_id": "01a1...", "actual_weight_kg": "7.500" } ] }
```

Yalnız `draft` durumunda kabul edilir (`409` aksi halde); draft iken birden çok kez çağrılabilir
(UPSERT, her çağrıda üzerine yazılır). Her çağrıda **HER İKİ** dağıtım yöntemi de (`quantity` ve
`value`) taze hesaplanıp `allocation.quantity`/`allocation.value` altında yan yana döner; seçilen
yöntemin (`allocation_method`) `closable`/`balance_diff_kg`/`warnings`'i üst seviyeye de yansır.
`|balance_diff_kg| > 0,05 kg` ⇒ `WEIGHT_IMBALANCE`, `closable=false`.

### `POST /cutting-orders/{id}/close` — kapat

`closable=false` ise `422` (uyarılar mesajda). Tek transaction'da: giriş lotundan `cutting_consume`;
her çıkan parça (`actual_weight_kg > 0`) için yeni lot (`KUZ-<parça>-<yıl>-NNN`, `unit_cost` = dağıtılan
tutar/ağırlık) + `cutting_in` hareketi + `lot_link` (`process_type=cutting`; Görev 3 izlemesi bunun
üzerinden çalışır) + `cutting_output.output_lot_id/allocated_cost/unit_cost` güncellemesi + ML tahmini
varsa `actual_json`/`error_json`. Fire de (sıfır olmayan ağırlıkta) bir lot ve hareket alır — bu,
ağırlık dengesinin defterde de görünmesi için bilinçli bir karardır (bkz. `docs/assumptions.md`).

### `GET /cutting-orders` / `GET /cutting-orders/{id}` / `GET /cutting-orders/{id}/movements`

Liste filtreleri: `status`, `input_lot_id`. Liste görünümü `outputs`/`allocation` içermez (performans,
dış üretim listesiyle aynı desen); detay (`GET /{id}`) ve `PUT .../outputs` yanıtı ikisini de içerir —
her istekte **taze** hesaplanır (DB'de sadece seçilen yöntemin `closable`/`balance_diff_kg`'si saklanır,
liste bunu okur). `movements` bu emre ait `cutting_consume`/`cutting_in` hareketlerini kronolojik döner.

## Anomali uyarıları

Ayrıntılı sözleşme ve Go entegrasyonu: [`docs/anomaly-integration.md`](anomaly-integration.md).
**SADECE BİLGİLENDİRMEDİR**: hiçbir uyarı bir lotu bloke etmez veya bir işlemi reddetmez.

### `GET /anomaly-alerts`

Filtreler: `severity` (`info|warning|critical`), `acknowledged` (`true|false`), `ref_type`
(`production_order|cutting_order|purchase_receipt|sales_line`), `from`/`to` (`created_at`
tarih aralığı, `YYYY-MM-DD`), `limit`, `offset`. Varsayılan sıralama: açık uyarılar önce, sonra
yeniden eskiye.

```json
{
  "items": [
    {
      "id": "01a1...",
      "alert_type": "VERIM_DUSUK",
      "severity": "critical",
      "ref_type": "production_order",
      "ref_id": "01a1...",
      "ref_no": "URT-2026-048",
      "message": "Gercek verim (0.7000) model tahmininden (0.8487) 4.12 sigma asagida.",
      "evidence": { "actual_yield_ratio": "0.7000", "predicted_yield_ratio": "0.8487", "z_score": "4.12" },
      "acknowledged": false,
      "note": null,
      "created_at": "2026-10-23T18:28:27.957Z",
      "updated_at": "2026-10-23T18:28:27.957Z"
    }
  ]
}
```

`ref_no`, `ref_type`'a göre çözülen ilgili sipariş/belge numarasıdır (`production_order.order_no`,
`cutting_order.order_no`, `purchase_receipt.doc_no`, ya da satış için `sales_order.order_no`).

### `PATCH /anomaly-alerts/{id}`

`acknowledged` ve/veya `note`'tan en az biri verilmeli:

```json
{ "acknowledged": true, "note": "fiili tartim tekrar girildi" }
```

`200` yanıtı güncellenen `AnomalyAlert`'tir. Bu işlem SADECE uyarının kendisini etkiler.

### `GET /anomaly-alerts/summary`

```json
{ "critical": 2, "warning": 1, "info": 0, "total": 3 }
```

Severity bazında AÇIK (`acknowledged=false`) uyarı sayısı (web üst çubuk zili ve menü rozeti için).

### Detay yanıtlarına gömülü uyarılar

`GET /production-orders/{id}` ve `GET /cutting-orders/{id}` (ve `PUT .../outputs`) yanıtlarında
`anomaly_alerts` alanı, o emre ait tüm uyarıları (`AnomalyAlert` listesi) içerir.

## Tahminler (`predictions`)

`prediction` tablosunun **TÜM** satırlarını (production + cutting, geçmiş dahil, her aşama/sipariş
ayrı satır) düz bir listede gösterir — `GET /production-orders/{id}`/`GET /cutting-orders/{id}`
içine gömülü "en güncel tahmin" görünümünden farklı olarak **örnek tahminler ve doğruluk
değerlendirmesi** içindir (ayrıntılı rapor: [`docs/ml-report.md`](ml-report.md)).

Genel metrik: production için `predicted_delivered_qty`/`actual_delivered_qty` (adet) —
`docs/ml-report.md`'deki rolling-origin değerlendirmenin asıl hedefi budur; hibrit EKP tahmini
(yalnız `stage=materials_sent`) ayrıca `predicted_ekp_unit`/`actual_ekp_unit`/`ekp_error_*`
alanlarında taşınır. cutting için parça başına kg — özet değer parçalar arası **ortalama** mutlak
hata/yüzdedir, ayrıntı `parts[]`'tadır (web "Tahminler" sayfasında satır genişletilince gösterilir).

### `GET /predictions`

Filtreler: `target_type` (`production|cutting`), `model_name`, `from`/`to` (`created_at` tarih
aralığı), `has_actual` (`true|false`, gerçek değer girilmiş kayıtlar). Yeniden eskiye sıralanır.

```json
{
  "items": [
    {
      "id": "01a1...", "created_at": "2026-10-28T17:29:08Z", "target_type": "production",
      "stage": "materials_sent", "ref_type": "production_order", "ref_id": "01a1...",
      "ref_no": "URT-2026-045", "model_name": "production_baseline_supplier_mean",
      "model_version": "1", "baseline": true, "metric": "delivered_qty", "metric_unit": "adet",
      "predicted_value": "84.87", "actual_value": "85.000", "error_abs": "0.130", "error_pct": "0.15",
      "has_actual": true, "predicted_ekp_unit": "18.1783", "actual_ekp_unit": "18.1588",
      "ekp_error_abs": "-0.0195", "ekp_error_pct": "0.11"
    },
    {
      "id": "01a1...", "created_at": "2026-10-28T17:29:08Z", "target_type": "cutting",
      "stage": null, "ref_type": "cutting_order", "ref_id": "01a1...", "ref_no": "CUT-2026-001",
      "model_name": "cutting_ridge_multi", "model_version": "1", "baseline": false,
      "metric": "part_weight", "metric_unit": "kg", "predicted_value": "21.000", "actual_value": "25.000",
      "error_abs": "2.000", "error_pct": "11.11", "has_actual": true,
      "parts": [
        { "part_key": "but", "predicted_kg": "18.00", "actual_kg": "22.000", "diff_kg": "4.000", "diff_pct": "22.22" },
        { "part_key": "fire", "predicted_kg": "3.00", "actual_kg": "3.000", "diff_kg": "0.000", "diff_pct": "0.00" }
      ]
    }
  ]
}
```

### `GET /predictions/summary`

`target_type` bazında kayıt sayısı, gerçeği girilmiş kayıt sayısı, **MAE** (ortalama mutlak hata,
`metric_unit` biriminde) ve **MAPE** (ortalama mutlak yüzde hata) — yalnızca `has_actual=true`
kayıtlar üzerinden hesaplanır (web "Tahminler" sayfasının üst kartları):

```json
{
  "production": { "count": 8, "count_with_actual": 4, "mae": "5.5100", "mape": "14.99" },
  "cutting": { "count": 3, "count_with_actual": 1, "mae": "2.0000", "mape": "11.11" }
}
```

---

## Depolar arası transfer (`stock-transfers`)

Görev 3: "Depo transferi … hareketleri lot bazında kaydedilir."

### `POST /stock-transfers`

```json
{
  "id": "01a1...",
  "from_warehouse_id": "01a1...",
  "to_warehouse_id": "01a1...",
  "note": "sabah araç yüklemesi",
  "lines": [{ "lot_id": "01a1...", "qty": "30.000" }]
}
```

Her satır aynı transaction'da kaynak depoda `transfer_out` (−) ve hedef depoda `transfer_in` (+) yazar
(`ref_type = stock_transfer`). Lot maliyeti değişmez. `transfer_no` (`TRF-<yıl>-NNN`) atomik üretilir.
Lot bakiyesi değiştiği için `change_log`'a yazılır; cihaz yeni bakiyeyi pull ile görür. Aynı `id` ile
tekrar gelen istek mevcut transferi döner. Hatalar: kaynak depoda yetersiz stok `409`
(`INSUFFICIENT_STOCK`); bloke veya geri çağrılmış lot karantina dışı bir depoya `422` (`LOT_BLOCKED`);
tükenmiş lot `422`; kaynak ve hedef aynıysa `422`; not 400 karakteri aşarsa `422`. **Dış üretici deposu
(`external_producer`) kaynak da hedef de olamaz (`422`):** oradaki stok üretim emrine aittir ve yalnızca
sevk/teslim/iade ile hareket eder (aksi halde teslimdeki tüketim dış depoyu eksiye düşürür).

### `GET /stock-transfers?warehouse_id=&lot_id=` / `GET /stock-transfers/{id}`

Transfer başlığı ve satırlar (`lines`: `lot_id`, `lot_no`, `item_id`, `qty`). `warehouse_id` kaynak
veya hedef depoya göre süzer.

---

## Fire (`POST /lots/{id}/waste`)

Görev 3: "fire hareketleri lot bazında kaydedilir".

```json
{ "id": "01a1...", "warehouse_id": "01a1...", "qty": "5.000", "reason": "bozulma" }
```

Lotun seçilen depodaki miktarı tek bir `waste_out` (−) hareketiyle, lotun birim maliyetiyle düşülür
(`ref_type = lot_waste`, `ref_id` = lot, `note` = sebep). `201` yanıtı oluşan `StockMovement`'tır.
Lot satırı kilitlenir; depo bakiyesi yetmezse `409` (`INSUFFICIENT_STOCK`), sebep boşsa `422`. Bloke
veya geri çağrılmış lotun imhası da bu yoldur. Dış üretici deposundan fire kaydedilemez (`422`; fire üretim
teslimiyle tüketime dahil olur). Aynı `id` ile tekrar gelen istek aynı hareketi döner.

---

## Yeniden işleme (`reprocess-orders`)

Görev 3: "yeniden işleme … hareketleri lot bazında kaydedilir".

### `POST /reprocess-orders`

```json
{
  "id": "01a1...",
  "warehouse_id": "01a1...",
  "inputs": [{ "lot_id": "01a1...", "qty": "10.000" }, { "lot_id": "01a1...", "qty": "5.000" }],
  "output": { "item_id": "01a1...", "qty": "14.000", "lot_no": null, "expiry_date": null },
  "note": "küçük parçalar kıymaya"
}
```

Tek transaction'da: her girdi depodan `reprocess_consume` (−) ile tüketilir, yeni çıktı lotu
(`origin_type = reprocess`, `lot_no` boşsa `YIL-<yıl>-NNN`) `reprocess_in` (+) ile girer, her girdi için
`lot_link` (`process_type = reprocess`) yazılır. Emir numarası `YIS-<yıl>-NNN`. **Maliyet:** her girdi
satırı `round2(miktar × birim maliyet)`, `total_cost` = satır toplamı, çıktı birim maliyeti
`round4(total_cost / çıktı miktarı)` (dış üretimdeki EKP kuralıyla aynı). SKT verilmezse ürünün raf
ömründen türetilir; **yeniden işleme raf ömrünü uzatamaz**: türetilen SKT en erken SKT'li girdiden sonraysa
o girdinin SKT'si kullanılır, açıkça verilen `expiry_date` ondan sonraysa `422`. Hatalar: girdi lotu aktif
değilse `422` (bloke/geri çağrılmış lot yeniden işlenemez), depoda yetersiz stok `409`, pasif ürün `422`,
dış üretici deposu `422`. Aynı `id` ile tekrar gelen istek mevcut emri
döner.

### `GET /reprocess-orders` / `GET /reprocess-orders/{id}`

Emir başlığı, çıktı lotu (`output_lot_no`, `output_qty`, `output_unit_cost`), `total_cost` ve girdiler
(`inputs`: lot, miktar, birim maliyet).

---

## İkinci kademe dağıtım (`downstream-distributions`)

Görev 3: "İkinci kademe dağıtım yalnızca kaydedilmişse kesin olarak gösterilir."

### `POST /downstream-distributions`

```json
{
  "id": "01a1...",
  "customer_id": "01a1...",
  "lot_id": "01a1...",
  "recipient_name": "Şube 1",
  "recipient_phone": "0555 000 00 01",
  "qty": "4.000",
  "distributed_at": "2026-03-11",
  "note": null
}
```

Müşterinin (market) bu lottan kendi alıcısına dağıttığı miktarı kaydeder. Müşteri × lot için toplam
kayıt, müşteriye giden net miktarı aşamaz (`422`). Net miktar geri çağırmayla aynı hesaplanır: satış
satırları + siparişe bağlı olmayan sevkiyatlar − iadeler (sevkiyatsız satışın alıcısı da kaydedebilir). Kayıt sonrasında `trace-forward`
özetinde ve geri çağırma müşteri satırlarında `downstream_known=true` olur ve kayıtlar `downstream`
listesinde döner; kayıtsız kalan miktar için `downstream_note` açıklama taşır. Dağıtım kaydından sonra
iade gelip kayıtlar net miktarı aşarsa kayıtlar yine gösterilir, `downstream_note` teyit gerektiğini
söyler. İletişim listesi CSV'si kayıtlı alıcıları `kademe=2` satırları olarak içerir (`dagitan_musteri`
sütunu dolu); alıcıya giden miktar `sevk_miktari`'dadır, `kalan_risk` boştur (o miktar dağıtan müşterinin
kalan riskinin içindedir, sütun toplanınca iki kez sayılmaz).

### `GET /downstream-distributions?customer_id=&lot_id=`

Kayıtlı ikinci kademe dağıtımlar.

---

## Hayvan girişi (`animal-intakes`)

Tartıya dayalı alış fişi: hayvan **canlı** (`live`) ya da **kesilmiş karkas** (`carcass`) alınır (`species`: `lamb` veya `beef`). Fiş taslak açılır; teslim alınınca (kesilmişte) ya da kesim kaydedilince (canlıda) mevcut alış akışıyla tek satırlı bir alış fişi ve karkas lotu oluşur (`manual_lot_no` / istekteki `lot_no` verilmişse onu, ikisi de boşsa koyun için `KZ-YYYY-NNN`, dana için `DN-YYYY-NNN`). `beef` için `carcass_kind` (`bone_in | boneless`, varsayılan `bone_in`) ile `TOSUN-KEMIKLI` / `TOSUN-KEMIKSIZ`, `lamb` için `KUZU-BUTUN` ürünü kullanılır. Ayrıntılı kurallar: `docs/main-kontrol-raporu-ve-faz4-gorev-dosyasi.md`, Bölüm 3.4.

Fiş numarası `HG-YYYY-NNN`. Tutar alanları (`total_price`, `transport_cost`, `slaughter_cost`, `total_cost`) **2 ondalıklı** string'tir (`"287.50"`); `unit_price` 4, ağırlıklar 3 ondalıklıdır.

| Alan | `live` | `carcass` |
|---|---|---|
| `live_weight_kg` | zorunlu, 0 < x ≤ 3000 | boş |
| `carcass_weight_kg`, `carcass_state` (`hot|cold`) | kesimde girilir | zorunlu, 0 < x ≤ 2000 |
| `slaughter_cost` | opsiyonel | boş |

Ortak: `species` (`lamb|beef`), `supplier_id` (`supplier_type = livestock`), `weighed_at`, `price_basis` (`per_kg|per_head`), `unit_price` (≥ 0) zorunlu; `carcass_kind` (`bone_in|boneless`, `lamb`'da `null`), `invoice_no` (≤ 60), `manual_lot_no` (≤ 40), `transport_cost` (≥ 0), `sex` (`male|female`), `age_class` (`young|yearling|adult`), `fat_class` (`lean|medium|fat`), `note` (≤ 500) opsiyonel. Gözlem alanları boş bırakılabilir ("Bilmiyorum").

Toplamlar sunucuda hesaplanır: `per_kg` → `total_price = round2(ağırlık × unit_price)` (canlıda canlı, kesilmişte karkas ağırlığı); `per_head` → `total_price = round2(unit_price)`. `total_cost = total_price + transport_cost + slaughter_cost`.

### `POST /animal-intakes` — taslak fiş

```json
{
  "mode": "carcass",
  "species": "lamb",
  "supplier_id": "01a16a05-7ecf-7a76-a746-bda66672b801",
  "weighed_at": "2026-12-09T08:30:00Z",
  "carcass_weight_kg": "25.000",
  "carcass_state": "cold",
  "price_basis": "per_kg",
  "unit_price": "11.5000",
  "fat_class": "medium"
}
```

`201` yanıtı (kısaltılmış):

```json
{
  "id": "01a19b00-...",
  "intake_no": "HG-2026-001",
  "mode": "carcass",
  "status": "draft",
  "supplier_name": "Akın Besicilik",
  "total_price": "287.50",
  "transport_cost": null,
  "total_cost": "287.50",
  "lot_id": null,
  "lot_no": null,
  "purchase_receipt_id": null,
  "cutting_order_id": null
}
```

### `GET /animal-intakes?status=&mode=&species=&supplier_id=` / `GET /animal-intakes/{id}`

Liste `weighed_at`, sonra `intake_no` azalan sıralanır; `limit` varsayılan 50, en fazla 200. `cutting_order_no`, fişin lotunu girdi alan en yeni parçalama emridir (çoklu girişli emirler dahil).

### `PATCH /animal-intakes/{id}` — alan düzeltme

Gövde yalnız değişen alanları içerir; gönderilmeyen alan değişmez, `null` gönderilen opsiyonel alan boşaltılır. İzinler duruma bağlıdır:

| Durum | Değiştirilebilir alanlar |
|---|---|
| `draft` | `mode` dışındaki tüm alanlar (`carcass_kind`, `manual_lot_no` dahil) |
| `live` + `received` | `sex`, `age_class`, `fat_class`, `transport_cost`, `slaughter_cost`, `manual_lot_no`, `note` |
| lotu oluşmuş (`carcass` + `received`, `slaughtered`) | `sex`, `age_class`, `fat_class`, `note` (`manual_lot_no` kilitli) |
| `cancelled` | hiçbiri |

Bilinmeyen alan `400`, durumda izinli olmayan alan `409`. Toplamlar her PATCH'te yeniden hesaplanır.

### Durum geçişleri

| Uç nokta | Koşul | Sonuç |
|---|---|---|
| `POST /{id}/receive` | `draft` | `carcass`: gövde `{"warehouse_id": "...", "lot_no"?: "..."}` (`warehouse_id` zorunlu); alış fişi + lot oluşur (`lot_no` çakışırsa `409`). `live`: opsiyonel `lot_no`; yalnız durum `received` olur. |
| `POST /{id}/slaughter` | `live` + `received` | gövde `{carcass_weight_kg, carcass_state, slaughtered_at, slaughter_cost?, warehouse_id, lot_no?}`; toplam maliyet yeniden hesaplanır, alış fişi + lot oluşur, durum `slaughtered` (`lot_no` çakışırsa `409`). |
| `POST /{id}/cancel` | `draft` veya `live` + `received` | durum `cancelled`; lotu oluşmuş fiş iptal edilemez (`409`). |
| `POST /{id}/cutting-order` | lot oluşmuş | tür ve karkas tipinin en yeni reçetesiyle (`lamb`, `beef_bone_in`, `beef_boneless`), tüm lot ve değer yöntemiyle taslak parçalama emri (`201`, `CuttingOrder`). Lot için emir zaten varsa `409`. |

Alış satırı: `qty` = karkas kg, `unit_price` = `round4(total_cost / karkas kg)`, `received_at` = tartım (kesilmiş) veya kesim (canlı) günü, beyan edilen toplam yok. Lot oluştuktan sonra alış maliyeti anomali kontrolü çalışır. İlgili karkas ürünü (`KUZU-BUTUN` / `TOSUN-KEMIKLI` / `TOSUN-KEMIKSIZ`) yoksa `422`.

Örnek: canlı 50 kg × 5,80 + kesimhane 15,00 = **305,00**; kesimde 24 kg soğuk karkas → lot birim maliyeti **12,7083**.

### `GET /animal-intakes/{id}/forecast` — parçalama tahmini

Her çağrıda yeniden hesaplanır, saklanmaz. ML servisi yoksa veya yanıt veremezse `503` (`Tahmin servisi şu an kullanılamıyor`); iptal fişte `409`. Sıcak karkas ML'e soğuk eşdeğeriyle gider: `soğuk = sıcak × 0,98` (25,000 → 24,500).

- `inputs.weight_basis`: `carcass_given` (kesilmiş fiş), `live` (kesilmemiş canlı), `carcass_measured` (kesilmiş canlı, karkas tartılmış).
- `carcass` (`low/mid/high`, `source` ∈ `given|predicted|measured`), canlıda `dressing_ratio` (karkas/canlı oranı).
- `parts`: `lamb` için 7 parça (`but, kol, sirt, kaburga, gerdan, kiyma, fire`; `region` kıyma ve firede `null`); `beef` için 10 parça (`bonfile, antrikot, roastbeef, but, dos, kaburga, onkol, boyun, kiymalik, kemik_fire`; `region` `kiymalik` ve `kemik_fire`'de `null`, `boneless` modunda `kemik_fire` `0.000`). `sale_price` ürünün `default_sale_price`'ı; tanımsızsa grubun kendi ürününün (`DANA-BUT`) `default_sale_price`'ı, o da yoksa reçetedeki referans satış fiyatı (parçalama emrindeki `total_sale_value` ile aynı fiyat). Grup birden çok parçadan oluşuyorsa beklenen orana göre ortalamadır; `fire` / `kemik_fire` `0.0000`.
- Maliyet dağıtımı orta ağırlıklar üzerinden parçalamadaki **değer yöntemiyle** yapılır (`AllocateCutting`; girdi birim maliyeti `round4(total_cost / carcass.mid)`). `cost_per_kg = round4(allocated_cost / kg_mid)`. Fire maliyet almaz.
- `totals.effective_cost_per_kg`: `low = total_cost / carcass.high`, `mid = total_cost / carcass.mid`, `high = total_cost / carcass.low`.
- `totals.revenue` ve `profit` (`low/mid/high`) fire hariç parça kg × satış fiyatıdır; alt ve üst sınır birlikte gerçekleşmesi beklenmeyen kötümser/iyimser sınırlardır. `margin_pct_mid = (revenue.mid − total_cost) / revenue.mid × 100`.
- `supplier_history`: tahminde kullanılan tedarikçi geçmişi sayısı — `cutting` (kapanmış parçalama emirleri), `dressing` (kesilmiş canlı fişler).
- `model.synthetic = true` iken değerler gerçek veriden öğrenilmemiştir; arayüz bunu belirtir.

## Faz III: dış üretim giderleri, izlenebilirlik alanları ve raporlar

- `GET/POST /production-orders/{id}/expenses`, `PUT/DELETE /production-orders/{id}/expenses/{expense_id}`: gövde `{expense_group, category, description, amount}`. `producer` gideri yalnız `draft`/`materials_sent` iken, `overhead` gideri `closed` hariç değişir; aksi 409.
- `POST /production-orders/{id}/receive`: opsiyonel `actual_output_weight_kg` (> 0). Sipariş yanıtında `actual_output_weight_kg`, `producer_expense_total`, `overhead_cost`, `full_cost`, `full_cost_unit`.
- `cost-report` ek alanları: `producer_expense_lines`, `producer_expense_total`, `herstellkosten_*`, `overhead_lines`, `overhead_*`, `selbstkosten_*`, `actual_output_weight_kg`, `drying_loss_kg`, `net_profit_unit`, `net_profit_total`, `net_margin_pct`.
- `trace-backward` düğümü: `purchase_invoice_no`, `purchase_doc_no`. `GET /recalls/{id}`: `affected_lots[].qty_on_hand`, `uom`; `customers[].shipment_nos`.
- Raporlar: `/reports/lot-profitability`, `/reports/yield-comparison`, `/reports/production-costs`, `/reports/inventory-valuation` (bkz. `docs/faz3-eksikler-gorev-dosyasi.md` Bölüm 3.3). Tarihler `YYYY-MM-DD`, geçersizse 422.

## Faz IV: Dana hayvan girişi, manuel/otomatik lot, kök lot ve lot detay API

- `animal-intakes`: `species` (`lamb | beef`), `carcass_kind` (`bone_in | boneless | null`), `manual_lot_no` (≤ 40 karakter); `receive`/`slaughter` isteklerinde opsiyonel `lot_no` (çakışmada `409`).
- `lot`: `root_lot_id` ve `root_lot_no` alanları; `GET /lots?q=...` `root_lot.lot_no` üzerinde de arar.
- `GET /lots/{id}/detail` ve `GET /lots/by-no/{lot_no}/detail`: lot özeti, kök lot, `animal_origins`, `sibling_lots`, `cutting_orders`, `production_orders`, `trace_backward`, `trace_forward` ve `movements`.
- `GET /reports/production-costs`: `summary.total_producer_cost = SUM(service_cost + producer_expense_total)` (`total_material_cost + total_producer_cost == total_herstellkosten`).
