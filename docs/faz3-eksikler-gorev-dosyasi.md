# Faz III: Et Parçalama, Dış Üretim Maliyetleri, İzlenebilirlik ve Raporlar — Eksiklik Analizi ve Ekip Görev Dosyası (v1)

Bu dosya, yüklenen iki gereksinim belgesi ile güncel `main` (`c79bfe0`) kod tabanının karşılaştırmalı eksiklik analizini ve tüm eksikliklerin **üç kişilik ekip** tarafından **paralel** geliştirilip çakışmadan birleştirilmesi için bağlayıcı görev bölümünü içerir.

Kaynak belgeler:

- `Et_Parcalama_Gorevi_261209_182412.pdf` — *Görev: Et parçalama, sucuk üretimi ve parti takibi* (Nakis Food, Teklif Faz III, Nisan 2027)
- `Parcalama_Hesap_Kemikli_ve_Kemiksiz.xlsx` — *Tüm Tosun Kemiksiz & Kemikli* parçalama kalkülasyon tabloları

Her ekip üyesi bu dosyanın tamamını kendi yapay zekâ asistanına verir ve **yalnızca kendi bölümündeki** işleri uygular.

---

## 0. Bu dosyayı okuyan yapay zekâya talimat

1. Bu dosya **bağlayıcı sözleşmedir**. Bölüm 3'teki migration SQL'leri, alan adları, değer kümeleri, HTTP uç noktaları ve JSON şekilleri birebir uygulanır. Ad değiştirme, alan ekleme/çıkarma, tip değiştirme yapma.
2. Kullanıcının hangi kişi olduğunu (**Kişi 1**, **Kişi 2** veya **Kişi 3**) öğren ve **yalnızca o kişinin bölümündeki** işleri yap. Bölüm 4'teki dosya sahipliği tablosunda başka kişiye ait dosyalara dokunma.
3. Mevcut davranışı bozma: mevcut golden testler (`UR-001..006`, `KZ-2026-001..007`), `animal_intake` (PR #34/#35), `/sync/push` + `/sync/pull` ve mevcut Android istemcisi kırılmamalıdır. Bilinçli kural değişiklikleri (fire'nin stoğa girmemesi ve seed'e dana/tosun kayıtlarının eklenmesi) Bölüm 1.3'te açıkça tanımlanmıştır.
4. Para ve miktar hesabında `float` yasaktır: Python oracle `Decimal`, Go backend `shopspring/decimal`, yuvarlama `ROUND_HALF_UP`. Toplamlar daima yuvarlanmamış/kesin kaynak tutarlardan veya satırların yuvarlanmış değerlerinden sözleşmeye uygun biçimde hesaplanır.
5. Burada açıkça yazmayan bir ayrıntıda depodaki mevcut kodun kalıbını izle. Sözleşmeyi değiştirmek gerektiğine karar verirsen **kodu yazmadan önce** kullanıcına söyle; sözleşme değişikliği bu dosyayı güncelleyen ayrı bir PR ile yapılır ve diğer iki kişiye haber verilir.
6. Commit ve PR açıklamalarına yapay zekâ ortak yazar satırı eklenmez.
7. Gerçek `avatar` veritabanını sıfırlama (`TRUNCATE`, `docker compose down -v`) işlemini kullanıcı açıkça istemeden çalıştırma.
8. Kendi bölümünün sonundaki **Bitti tanımı** maddelerinin tamamı sağlanmadan işi bitmiş sayma.

---

## 1. Mevcut program vs. istenenler — eksiklik analizi

### 1.1 Mevcut programda zaten güçlü olan (korunacak) parçalar

- **Mal kabul ve alış fişi:** `purchase_receipt`, `purchase_receipt_line`, beyan edilen toplam ile hesaplanan toplam arasındaki uyuşmazlık bayrağı (`has_mismatch`).
- **Tek giriş lotlu kuzu parçalama:** `cutting_order`, `cutting_output`, `cutting_recipe`, `±0,05 kg` ağırlık dengesi kontrolü, `quantity` (ağırlığa göre) ve `value` (satış değerine göre) maliyet dağıtımı, kuruş farkını en büyük satıra yansıtma (`domain.Distribute`).
- **Dış üretim yaşam döngüsü:** `draft → materials_sent → received → closed`, çoklu hammadde sevki, iade, tek kalem hizmet bedeli, `ekp_unit` (4 ondalık) ve `ekp_display` (2 ondalık), atomik numaralandırma (`number_sequence`).
- **Çok seviyeli ileri/geri izleme ve geri çağırma:** `lot_link` + MySQL 8 `WITH RECURSIVE` CTE (`trace-forward`, `trace-backward`, `genealogy`), `recalls`, `downstream_distribution`, döngü koruması.
- **Hayvan girişi ve ML tahmin:** Canlı/kesilmiş fiş, `HG-YYYY-NNN` akışı, tedarikçinin kapalı kesimlerinden öğrenen ML kuzu parçalama tahmini (PR #34/#35).

### 1.2 Kapsamlı eksiklik matrisi (18 madde)

Durum etiketleri: **Var** (eksiksiz), **Kısmen Var** (altyapı var ama istenen alan/UI/davranış eksik), **Eksik** (henüz yok), **Çelişkili** (mevcut kod istenen kuralın tersini yapıyor veya akışı engelliyor).

| # | İstenen Özellik | Kaynak | Mevcut Kod Referansı | Durum | Gereken İş | Sorumlu |
|---|---|---|---|---|---|---|
| 1 | Çoklu giriş lotlu parçalama emri (1 veya N giriş lotu) | PDF 1.2, 4.1 | `cutting_order.input_lot_id` tek kolon (`migrations/000001_init.up.sql:292`) | **Eksik** | `cutting_input` tablosu + oransal `lot_link` + geriye dönük tek-lot uyumu + Web çoklu lot seçici | Kişi 1 + Kişi 3 |
| 2 | Fire (`Zerlegeverlust`) ayrı satır olarak tutulur, **stoğa girmez** | PDF 1.2 | `repo/cutting.go:728-784` fire için `lot` + `cutting_in` + `lot_link` yazıyor (`cutting_test.go:298` 7 `lot_link` bekliyor) | **Çelişkili** | `is_waste=true` için `cutting_output` satırı tutulur ama `output_lot_id=NULL`; `lot`/`stock_movement`/`lot_link` üretilmez | Kişi 1 + Kişi 3 |
| 3 | Parçalama ekranında otomatik fire hesabı (`giriş − diğer parçalar`) | PDF 4.3 | `web/src/pages/CuttingOrderDetail.tsx` fireyi elle istiyor | **Eksik** | Varsayılan açık "Otomatik fire" hesabı, dengesizlikte kapanış kilidi | Kişi 3 |
| 4 | Sistem ayarları (`app_setting`): varsayılan dağıtım yöntemi ve ağırlık toleransı | PDF 1.3, 4.5, 5.1 | Ayar tablosu/API/sayfası yok; `CuttingOrders.tsx` `'value'` sabitliyor | **Eksik** | `app_setting` tablosu + `GET/PUT /settings` + `/ayarlar` sayfası | Kişi 1 + Kişi 3 |
| 5 | Manuel / Kalkülasyon maliyet dağıtım yöntemi (`manual`) | Excel `Kemiksiz` & `Kemikli` | `cutting_order.allocation_method` yalnız `ENUM('quantity','value')` | **Eksik** | `manual` yöntemi + `cutting_output.manual_unit_cost` + `SUM == total_input_cost` kontrolü + UI "Kalan farkı bu parçaya yükle" | Kişi 1 + Kişi 3 |
| 6 | Dana / Tosun (Kemiksiz & Kemikli) kesim desteği ve `KUZU-` sabit kodunun kaldırılması | Excel, PDF 5.2 | `repo/cutting.go:28-40` `KUZU-`/`KUZ-` sabit; dana ürünü/reçetesi yok; `predictOnCuttingCreate` tüm türlerde kuzu ML çağırıyor | **Eksik** | Genel lot önek kuralı, yalnız `animal_type='lamb'` (tek girişli) için ML çağrısı, 12 dana/tosun ürünü + `KUZU-GULAS` + `REC-TOSUN-KEMIKSIZ` & `REC-TOSUN-KEMIKLI`, `effective_sellable_unit_cost` (`8,58 €/kg`) | Kişi 1 + Kişi 3 |
| 7 | Parçalama reçete yönetim arayüzü (CRUD) | PDF 4.4 | Backend `GET/POST/PUT /cutting-recipes` var (`router.go:108-123`), Web UI yok | **Kısmen Var** | `/parcalama/receteler` yönetim ekranı (kuzu, tosun kemiksiz, tosun kemikli düzenleme/oluşturma) | Kişi 3 |
| 8 | Parti kârlılığı metrikleri (satış değeri, brüt kâr, alışa göre kâr oranı `%`, verim `%`) | PDF 1.4, 4.8 | `domain.CuttingResult` satış değeri, brüt kâr, alışa göre kâr oranı (`%42,59`) ve verim (`%96`) döndürmüyor | **Eksik** | `CuttingResult` alan genişletmesi + `CuttingOrderDetail.tsx` parti sonucu özet kartı | Kişi 1 + Kişi 3 |
| 9 | Mal kabulde ürün kategorisine göre otomatik lot numarası önerisi ve zorunluluk | PDF 1.1, 4.2 | `item` tablosunda `lot_prefix`/`lot_tracked` yok; `Purchases.tsx` lot numarasını elle istiyor | **Eksik** | `item.lot_prefix` (`LAMM`, `DANA`, `SUC`, ...), `item.lot_tracked`, `GET /lots/suggest-no` + `Purchases.tsx` otomatik öneri | Kişi 1 + Kişi 3 |
| 10 | Parçalama çıktılarının (`cut_part`) dış üretime et girdisi olarak sevk edilebilmesi | PDF 2.1, 4.6 | `repo/production.go:640,755` `material_category == nil` olan lotları 422 ile reddediyor; `KUZU-KIYMA` gibi `cut_part` ürünlerde `material_category = NULL` | **Çelişkili** | `item.Validate()` içinde `raw`/`cut_part`/`by_product` için `material_category` izni + seed kuzu/dana parçalarına `meat` ataması (kategorisiz `raw` hâlâ 422) + Web lot seçicide `cut_part` gösterimi | Kişi 1 + Kişi 2 + Kişi 3 |
| 11 | Dış üretim kalemli üretici giderleri (`Herstellkosten`) | PDF 2.2, 2.3, 4.6 | `production_order` yalnız `service_unit_price × qty` tutuyor; baharat/bağırsak/ambalaj/etiket/işçilik kalemleri yok | **Eksik** | `production_expense` (`expense_group='producer'`) CRUD + `Herstellkosten = material_cost + service_cost + producer_expense_total` | Kişi 2 + Kişi 3 |
| 12 | Dış üretim genel giderleri (`genel giderler`) ve Tam Maliyet (`Selbstkosten`) | PDF 2.4, 4.7 | 8 genel gider kalemi ve `Selbstkosten` yok | **Eksik** | `production_expense` (`expense_group='overhead'`) + `Selbstkosten = Herstellkosten + overhead_cost` + paket başı döküm | Kişi 2 + Kişi 3 |
| 13 | Üretim teslim almada MHD (`expiry_date`) ve tartılan toplam ağırlık (`actual_output_weight_kg`) | PDF 2.3, 4.6, 5.4 | Backend `expiry_date` kabul ediyor ama Web `ReceiveForm`'da yok; tartılan toplam kg alanı hiç yok | **Kısmen Var** | `production_order.actual_output_weight_kg` + `ProductionOrderDetail.tsx` MHD ve opsiyonel tartılan kg girişi | Kişi 2 + Kişi 3 |
| 14 | Geri izlemede alış fatura numaraları (`purchase_invoice_no`) | PDF 3 | `repo/traceability.go:360-387` `lot.Purchase.InvoiceNo`'yu çekiyor ama `TraceBackwardNode`'a yazmıyor | **Kısmen Var** | `TraceBackwardNode.purchase_invoice_no` & `purchase_doc_no` + `Traceability.tsx` sütunu | Kişi 2 + Kişi 3 |
| 15 | İleri izleme ve geri çağırma tek ekranda irsaliye no (`shipment_no`) ve kalan stok | PDF 3 | API `shipments` dönüyor ama `Traceability.tsx` göstermiyor; `RecallDetail.tsx` lot kalan stok ve irsaliye no göstermiyor | **Kısmen Var** | `RecallLot.qty_on_hand`/`uom`, `RecallCustomerView.shipment_nos` + `Traceability.tsx` & `RecallDetail.tsx` güncellemesi | Kişi 2 + Kişi 3 |
| 16 | 4 rapor: Parti Kârlılığı, Verim Karşılaştırması, Üretim & Tam Maliyet, Ay Sonu Stok Değerleme | PDF 4.8, 5.5 | Yalnız tek siparişlik eski `cost-report` var; 4 rapor yok | **Eksik** | `/reports/lot-profitability`, `/reports/yield-comparison`, `/reports/production-costs`, `/reports/inventory-valuation` + `/raporlar` sayfası + CSV/yazdırma | Kişi 2 + Kişi 3 |
| 17 | PDF ve Excel rakamlarıyla otomatik Golden ve Entegrasyon Testleri | PDF 4.9, Excel | Mevcut golden'lar eski yarışma senaryolarını kapsıyor; PDF (`LAMM-2026-0001`, `P-2001`) ve Excel (`8.500 €`, `8.580 €`) testleri yok | **Eksik** | `ml/oracle/` + `docs/golden/` yeni senaryolar + Go `domain` ve `integration` testleri (uçtan uca zincir dahil) | Kişi 1 + Kişi 2 |
| 18 | Açık konular (PDF Bölüm 5: dağıtım tercihi, kemik/deri, paket ağırlığı, stok değerleme) | PDF 5 | Sabit/katı kurallar | **Kısmen Var** | Esnek şema ve varsayılanlarla çözümlendi; müşteri onayı gereken noktalar Bölüm 10'da listelendi | Ortak |

### 1.3 Bilinçli mimari ve uyumluluk kararları

1. **Fire stoğa girmez:** `is_waste = true` olan satırlar `cutting_output` tablosunda `actual_weight_kg`, `allocated_cost = 0.0000`, `unit_cost = 0.0000`, **`output_lot_id = NULL`** olarak saklanır; fire için `lot`, `stock_movement` (`cutting_in`) veya `lot_link` **oluşturulmaz**. Ağırlık dengesi (`giriş − toplam(tüm çıktı satırları, fire dahil)`) bozulmaz. `animal_intake` tedarikçi öğrenmesi (`cutting_output` okuduğu için) etkilenmez. Mevcut `cutting_test.go:298` (7 yerine 6 `lot_link` + fire satırında `output_lot_id == nil`) ve `docs/assumptions.md` / `docs/cutting.md` güncellenir.
2. **Stok değerleme sınırı (`Herstellkosten` vs `Selbstkosten`):** Üretilen mamul lotunun `lot.unit_cost` alanı **`Herstellkosten`** birim maliyetidir (`1.840,00 / 95 = 19,3684`). Genel giderler (`overhead`) muhasebe/tam maliyet raporunda **`Selbstkosten`** (`2.320,00 / 95 = 24,4211 → 24,42 €`) olarak eklenir, stok defter değerini şişirmez. Mevcut `UR-001..006` senaryolarında `producer_expenses=[]` ve `overhead_expenses=[]` olduğu için `Herstellkosten == Selbstkosten == total_cost` — geriye dönük uyumluluk %100'dür.
3. **`cut_part` ve `by_product` malzeme kategorisi:** `domain.Item.Validate()`, `material_category` alanına `item_type IN ('raw', 'cut_part', 'by_product')` için izin verir. Kategorisiz `raw` lotların (ör. `KUZU-BUTUN`) dış üretime sevki hâlâ `422` ile reddedilir (`production_test.go:477` korunur).
4. **Çoklu girişli parçalama geriye dönük uyumluluğu:** `cutting_order.input_lot_id` sütunu `NOT NULL` olarak korunur ve birincil (ilk) giriş lotunu tutar; **tüm giriş lotları** yeni `cutting_input` tablosunda tutulur. `POST /cutting-orders` hem eski `input_lot_id + input_weight_kg` hem yeni `inputs: [{lot_id, input_weight_kg}, ...]` şeklini kabul eder. Kapanışta her satılabilir çıktı lotu için her giriş lotundan oransal `lot_link` (`qty_from_parent = Distribute(output_kg, input_weights, 3)`) yazılır.
5. **ML çağrı koruması:** `repo/cutting.go` `predictOnCuttingCreate` yalnızca `recipe.AnimalType == "lamb"` ve tek girişli (`len(inputs) == 1`) emirlerde `/predict/cutting` çağırır; dana/tosun reçetelerinde veya çoklu girişlerde sessizce atlar (hata vermez).
6. **Seed kayıt sayısı (`49 → 64`):** Mevcut 49 kayıt korunur; `KUZU-BUTUN`/`ET-DANA`/`SUCUK-NARIN-1KG` lot önekleri ve `KUZU-*` parçalarının `material_category="meat"` değeri güncellenir. Bölüm 3.4'teki **13 yeni ürün** (`KUZU-GULAS`, `TOSUN-KEMIKSIZ`, `TOSUN-KEMIKLI`, 9 dana kesimi, `DANA-KEMIK-FIRE`) ve **2 yeni reçete** (`REC-TOSUN-KEMIKSIZ`, `REC-TOSUN-KEMIKLI`) eklenerek toplam `olusturulan=64` olur (idempotent).
7. **Hayvan girişi (`animal_intake`) kapsamı:** Mevcut PR #34/#35 davranışı korunur; canlı/kesilmiş fişler şimdilik `lamb` ile çalışmaya devam eder. `animal_intake` ile açılan parçalama emri de `cutting_input` tablosuna tek satır olarak otomatik yazılır.

---

## 2. Sayısal referans değerleri (PDF & Excel doğrulama tabloları)

Aşağıdaki rakamlar oracle, Go domain, Go entegrasyon testleri ve ortak kabul senaryosu için **kesin referans** değerlerdir.

### 2.1 PDF kuzu parçalama (`LAMM-2026-0001` / `Z-1001`)

- Giriş: `22,000 kg × 11,5000 €/kg = 253,00 €`

| Parça | Kg | Ref. Satış €/kg | Satış Değeri (€) | Değer Dağıtımı (€) | Birim Maliyet `unit_cost` (4 ond.) | Gösterim €/kg |
|---|---|---|---|---|---|---|
| Kuzu but | `6,200` | `18,00` | `111,60` | `78,25`* | `12,6210` | `12,62` |
| Kuzu pirzola | `3,400` | `24,00` | `81,60` | `57,23` | `16,8324` | `16,83` |
| Kuzu kol | `4,100` | `16,00` | `65,60` | `46,01` | `11,2220` | `11,22` |
| Kuzu kaburga | `2,600` | `12,00` | `31,20` | `21,88` | `8,4154` | `8,42` |
| Kuzu gulaşlık | `2,700` | `16,00` | `43,20` | `30,30` | `11,2222` | `11,22` |
| Kuzu kıymalık | `2,120` | `13,00` | `27,56` | `19,33` | `9,1179` | `9,12` |
| Fire (`is_waste=true`, **stoğa girmez**) | `0,880` (`%4,00`) | `0,00` | `0,00` | `0,00` | `0,0000` | `0,00` |
| **Toplam** | **`22,000`** | — | **`360,76`** | **`253,00`** | — | — |

\* Yuvarlama öncesi ham toplam `253,01 €`; 1 cent kuruş farkı en büyük satırdan (`78,26 → 78,25`) düşülür.

- **`PDF-CUT-001` (`allocation_method = "value"`):** Satılabilir `21,120 kg`, Verim `%96,00`, Alış `253,00 €`, Satış değeri `360,76 €`, Brüt kâr `107,76 €`, **Alışa göre kâr oranı (`markup_pct`) `%42,59`**, Satışa göre marj (`margin_pct`) `%29,87`.
- **`PDF-CUT-002` (`allocation_method = "quantity"`):** Efektif/birim maliyet `253,00 / 21,120 = 11,9792 €/kg` (gösterim `11,98 €/kg`), dağıtılan toplam `253,00 €`.

### 2.2 Excel Tüm Tosun — Kemiksiz (`XLS-CUT-001`) ve Kemikli (`XLS-CUT-002`)

`allocation_method = "manual"` (kalkülasyon).

| Parça | Kemiksiz Kg | Kemiksiz €/kg | Kemiksiz Toplam (€) | Kemikli Kg | Kemikli €/kg | Kemikli Toplam (€) |
|---|---|---|---|---|---|---|
| Bonfile | `50,000` | `18,0000` | `900,00` | `50,000` | **`19,6000`** | **`980,00`** |
| Antrikot | `100,000` | `11,0000` | `1.100,00` | `100,000` | `11,0000` | `1.100,00` |
| Roastbeef | `100,000` | `11,0000` | `1.100,00` | `100,000` | `11,0000` | `1.100,00` |
| But | `150,000` | `9,0000` | `1.350,00` | `150,000` | `9,0000` | `1.350,00` |
| Döş | `150,000` | `8,0000` | `1.200,00` | `150,000` | `8,0000` | `1.200,00` |
| Kaburga | `100,000` | `6,0000` | `600,00` | `100,000` | `6,0000` | `600,00` |
| Ön Kol | `100,000` | `7,0000` | `700,00` | `100,000` | `7,0000` | `700,00` |
| Boyun | `150,000` | `7,0000` | `1.050,00` | `150,000` | `7,0000` | `1.050,00` |
| Kıymalık | `100,000` | `5,0000` | `500,00` | `100,000` | `5,0000` | `500,00` |
| Kemik / Fire (`is_waste=true`, **stoğa girmez**) | — | — | — | `200,000` | `0,0000` | `0,00` |
| **Toplam / Fatura** | **`1.000,000`** | **`8,5000`** | **`8.500,00`** | **`1.200,000` → `1.000,000`** | **`7,1500` → `8,5800`*** | **`8.580,00`** |

\* Kemikli alışta `+80,00 €` fark Bonfile'ye (`18,00 → 19,60 €/kg`) yüklenir; `effective_sellable_unit_cost = 8.580,00 / 1.000,000 = 8,5800 €/kg`, verim `%83,33` (`1.000 / 1.200`).

### 2.3 PDF dış üretim sucuk (`PDF-PROD-001` — `P-2001` → `SUC-2026-0001`)

| Grup | Kalem | Miktar / Birim | Birim Fiyat (€) | Tutar (€) |
|---|---|---|---|---|
| **Et Girdileri** | Kuzu kıymalık + gulaşlık (`LAMM-2026-0001..0018`) | `80,000 kg` | `12,1250` | `970,00` |
| **Et Girdileri** | Dana eti (`DANA-2026-0007`) | `20,000 kg` | `12,0000` | `240,00` |
| **Et Toplamı (`material_cost`)** | | **`100,000 kg`** | — | **`1.210,00`** |
| **Üretici Gideri (`producer`)** | Baharat (`spice`) | — | — | `48,00` |
| **Üretici Gideri (`producer`)** | Bağırsak (`casing`) | — | — | `58,00` |
| **Üretici Gideri (`producer`)** | Ambalaj (`packaging`) | — | — | `80,00` |
| **Üretici Gideri (`producer`)** | Etiket (`label`) | — | — | `20,00` |
| **Üretici Gideri (`producer`)** | Üretim işçiliği (`labor`) | — | — | `450,00` |
| **Üretici Toplamı (`producer_expense_total`)** | | — | — | **`630,00`** |
| **Üretim Maliyeti (`Herstellkosten`)** | `95 paket × 1 kg` (kuruma `5,000 kg`, verim `%95,00`) | `95 paket` | **`19,3684`** (`19,37`) | **`1.840,00`** |
| **Genel Gider (`overhead`)** | Üreticiye nakliye (`transport_out`) | — | — | `100,00` |
| **Genel Gider (`overhead`)** | Geri nakliye (`transport_in`) | — | — | `120,00` |
| **Genel Gider (`overhead`)** | Mal kabul ve kalite kontrol (`receiving_qc`) | — | — | `35,00` |
| **Genel Gider (`overhead`)** | Depo ve soğutma (`storage_cooling`) | — | — | `60,00` |
| **Genel Gider (`overhead`)** | Sipariş işleme (`order_processing`) | — | — | `25,00` |
| **Genel Gider (`overhead`)** | Fatura ve muhasebe (`invoicing_accounting`) | — | — | `20,00` |
| **Genel Gider (`overhead`)** | Satış (`sales`) | — | — | `70,00` |
| **Genel Gider (`overhead`)** | Genel yönetim (`general_admin`) | — | — | `50,00` |
| **Genel Gider Toplamı (`overhead_total`)** | | `95 paket` | **`5,0526`** (`5,05`) | **`480,00`** |
| **Tam Maliyet (`Selbstkosten`)** | `Herstellkosten + Genel Gider` | `95 paket` | **`24,4211`** (`24,42`) | **`2.320,00`** |

Not: `service_unit_price = 0.0000` (üretici işçiliği ve sarfları kalemli `producer` gideri olarak girildiğinde çifte sayım olmaz).

---

## 3. Bağlayıcı ortak sözleşme

### 3.1 Değer kümeleri, sabitler ve formüller

| Alan | Değerler | Ekranda |
|---|---|---|
| `allocation_method` | `quantity`, `value`, `manual` | Ağırlığa göre, Satış değerine göre, Elle (kalkülasyon) |
| `animal_type` | `lamb`, `beef_boneless`, `beef_bone_in` (esnek `VARCHAR(40)`) | Kuzu, Tosun (Kemiksiz), Tosun (Kemikli) |
| `expense_group` | `producer`, `overhead` | Üretici gideri, Genel gider |
| `category` (`producer`) | `spice`, `casing`, `packaging`, `label`, `labor`, `other_producer` | Baharat, Bağırsak, Ambalaj, Etiket, Üretim işçiliği, Diğer üretici gideri |
| `category` (`overhead`) | `transport_out`, `transport_in`, `receiving_qc`, `storage_cooling`, `order_processing`, `invoicing_accounting`, `sales`, `general_admin`, `other_overhead` | Üreticiye nakliye, Geri nakliye, Mal kabul ve kalite kontrol, Depo ve soğutma, Sipariş işleme, Fatura ve muhasebe, Satış, Genel yönetim, Diğer genel gider |

**`manual` dağıtım kuralı:**
- Fire (`is_waste = true`) daima `0.00` maliyet ve `0.0000` birim maliyet alır.
- Her ana ve yan ürün parçası için `allocated = round2(kg × manual_unit_cost)`. (Eğer `manual_unit_cost` girilmemişse `0.00` sayılır.)
- `allocation_diff = total_input_cost - SUM(allocated)`.
- `allocation_diff != 0.00` ise uyarı listesine **`ALLOCATION_TOTAL_MISMATCH`** eklenir ve **`closable = false`** olur.
- Her parça için `unit_cost = round4(allocated / kg)` (`kg > 0` ise).

**Yeni parçalama metrikleri (`CuttingResult`):**
- `total_sale_value = SUM(round2(kg × reference_sale_price))` (yalnız `is_waste = false` parçalar)
- `gross_profit = round2(total_sale_value - total_input_cost)`
- `markup_pct = round2(gross_profit / total_input_cost × 100)` (`total_input_cost > 0` ise, aksi hâlde `null`)
- `margin_pct = round2(gross_profit / total_sale_value × 100)` (`total_sale_value > 0` ise, aksi hâlde `null`)
- `yield_pct = round2(sellable_kg / input_weight_kg × 100)`
- `fire_kg = round3(SUM(kg where is_waste = true))`
- `fire_pct = round2(fire_kg / input_weight_kg × 100)`
- `effective_sellable_unit_cost = round4(total_input_cost / sellable_kg)` (`sellable_kg > 0` ise, aksi hâlde `null`)

**Yeni dış üretim metrikleri (`ProductionResult` / `ProductionCostReport`):**
- `producer_expense_total = SUM(round2(amount))` (`expense_group = 'producer'`)
- `herstellkosten_total = material_cost + service_cost + producer_expense_total` (mevcut `total_cost` ile aynı)
- `herstellkosten_unit = round4(herstellkosten_total / delivered_qty)` (mevcut `ekp_unit` ile aynı; **`lot.unit_cost` bu değere eşittir**)
- `herstellkosten_display = round2(herstellkosten_total / delivered_qty)` (mevcut `ekp_display` ile aynı; ikinci yuvarlama yapılmaz)
- `overhead_total = SUM(round2(amount))` (`expense_group = 'overhead'`)
- `overhead_unit = round4(overhead_total / delivered_qty)`
- `overhead_display = round2(overhead_total / delivered_qty)`
- `selbstkosten_total = herstellkosten_total + overhead_total` (veritabanında `full_cost`)
- `selbstkosten_unit = round4(selbstkosten_total / delivered_qty)` (veritabanında `full_cost_unit`)
- `selbstkosten_display = round2(selbstkosten_total / delivered_qty)`
- `output_kg`: `actual_output_weight_kg` verilmişse o, verilmemişse `delivered_qty × unit_weight_kg`
- `drying_loss_kg = round3(input_kg_total - output_kg)` (`output_kg != null` ise)
- `net_profit_unit = sale_price - (selbstkosten_total / delivered_qty)` (4 ond., `sale_price != null` ise)
- `net_profit_total = revenue - selbstkosten_total` (`sale_price != null` ise)
- `net_margin_pct = round2(net_profit_total / revenue × 100)` (`sale_price != null` ve `revenue > 0` ise)

### 3.2 Veritabanı migration'ları

#### Migration `000014_faz3_cutting_and_settings` (sahibi: Kişi 1)

`backend/migrations/000014_faz3_cutting_and_settings.up.sql`:

```sql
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
```

`backend/migrations/000014_faz3_cutting_and_settings.down.sql`:

```sql
DROP TABLE cutting_input;
ALTER TABLE cutting_output DROP COLUMN manual_unit_cost;
ALTER TABLE cutting_order MODIFY COLUMN allocation_method ENUM('quantity','value') NOT NULL;
ALTER TABLE item DROP COLUMN lot_tracked, DROP COLUMN lot_prefix;
DROP TABLE app_setting;
```

#### Migration `000015_faz3_production_expenses` (sahibi: Kişi 2)

`backend/migrations/000015_faz3_production_expenses.up.sql`:

```sql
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
```

`backend/migrations/000015_faz3_production_expenses.down.sql`:

```sql
ALTER TABLE production_order
  DROP COLUMN full_cost_unit,
  DROP COLUMN full_cost,
  DROP COLUMN overhead_cost,
  DROP COLUMN producer_expense_total,
  DROP COLUMN actual_output_weight_kg;
DROP TABLE production_expense;
```

### 3.3 API uç noktaları ve JSON şekilleri

Tüm ondalık alanlar API'de string olarak taşınır (mevcut sözleşme).

#### Ayarlar (Kişi 1)

- `GET /api/v1/settings`
- `PUT /api/v1/settings`

```json
{
  "cutting_default_allocation_method": "value",
  "cutting_weight_tolerance_kg": "0.050"
}
```

Doğrulama: `cutting_default_allocation_method` ∈ `quantity|value|manual`; `cutting_weight_tolerance_kg` ≥ `0.000` ve ≤ `5.000`.

#### Otomatik lot numarası önerisi (Kişi 1)

- `GET /api/v1/lots/suggest-no?item_id=<uuid>`

```json
{
  "lot_no": "LAMM-2026-0001",
  "prefix": "LAMM"
}
```

Kurallar:
- Sayaç tüketmez (sadece okur: `number_sequence` + `lot.lot_no` dolu mu kontrolüyle bir sonraki boş `PREFIX-YYYY-NNNN` değerini önerir).
- `item.lot_prefix` doluysa onu, boşsa `item.code`'un ilk `-` öncesi segmentini kullanır.

#### Parçalama (Kişi 1)

- `POST /api/v1/cutting-orders`:
  - Yeni çoklu giriş: `"inputs": [{"lot_id": "...", "input_weight_kg": "12.000"}, {"lot_id": "...", "input_weight_kg": "10.000"}]` (en az 1 satır, benzersiz `lot_id`).
  - Eski tekli giriş (uyumluluk): `"input_lot_id": "...", "input_weight_kg": "22.000"`. (İkisi de verilirse `422`.)
  - `"allocation_method"` opsiyonel; boş bırakılırsa `app_setting.cutting_default_allocation_method` kullanılır.
- `PATCH /api/v1/cutting-orders/{id}`:
  - Yalnız `status = 'draft'` iken `{"allocation_method": "quantity|value|manual"}` güncellenir; kapalı emirde `409`.
- `PUT /api/v1/cutting-orders/{id}/outputs`:
  - Her satır: `{"part_item_id": "...", "actual_weight_kg": "50.000", "manual_unit_cost": "19.6000"}` (`manual_unit_cost` opsiyonel, yalnız `manual` yöntemde kullanılır).
- `CuttingOrder` yanıt ekleri:
  - `"inputs": [{"lot_id": "...", "lot_no": "...", "item_code": "...", "item_name": "...", "input_weight_kg": "22.000", "unit_cost": "11.5000", "computed_cost": "253.0000", "declared_cost": null}]`
  - `"allocation": {"quantity": {...}, "value": {...}, "manual": {...}}` (`manual` yalnızca en az bir `manual_unit_cost` girildiğinde veya seçili yöntem `manual` olduğunda doldurulur).
  - `CuttingResult` içindeki yeni alanlar: `"total_sale_value"`, `"gross_profit"`, `"markup_pct"`, `"margin_pct"`, `"yield_pct"`, `"fire_kg"`, `"fire_pct"`, `"effective_sellable_unit_cost"`, `"allocation_diff"` (manual için).

#### Dış üretim giderleri ve teslim alma (Kişi 2)

- `GET /api/v1/production-orders/{id}/expenses` → `{"items": [ProductionExpense]}`
- `POST /api/v1/production-orders/{id}/expenses` → `201 ProductionExpense`
- `PUT /api/v1/production-orders/{id}/expenses/{expense_id}` → `200 ProductionExpense`
- `DELETE /api/v1/production-orders/{id}/expenses/{expense_id}` → `204`

```json
{
  "id": "...",
  "production_order_id": "...",
  "expense_group": "producer",
  "category": "spice",
  "description": "Baharat karışımı",
  "amount": "48.00",
  "created_at": "..."
}
```

Durum kuralları:
- `expense_group = 'producer'`: yalnız `draft` veya `materials_sent` durumunda eklenebilir/güncellenebilir/silinebilir. `received` ve `closed` durumunda **`409`** (çünkü mamul lotun `Herstellkosten` stok maliyeti kesinleşmiştir).
- `expense_group = 'overhead'`: `draft`, `materials_sent` veya `received` durumunda eklenebilir/güncellenebilir/silinebilir. `closed` durumunda **`409`**. Sipariş `received` durumundaysa her değişiklik `production_order.overhead_cost`, `full_cost`, `full_cost_unit` kolonlarını aynı transaction'da günceller.
- `POST /api/v1/production-orders/{id}/receive`: mevcut alanlara ek olarak opsiyonel `"actual_output_weight_kg": "95.000"` (`> 0`).
- `GET /api/v1/production-orders/{id}/cost-report`: mevcut tüm alanlar **aynen korunur** + şu alanlar eklenir:
  - `producer_expense_lines` (`CostReportLine[]`), `producer_expense_total`
  - `herstellkosten_total`, `herstellkosten_unit`, `herstellkosten_display`
  - `overhead_lines` (`CostReportLine[]`), `overhead_total`, `overhead_unit`, `overhead_display`
  - `selbstkosten_total`, `selbstkosten_unit`, `selbstkosten_display`
  - `drying_loss_kg`, `net_profit_unit`, `net_profit_total`, `net_margin_pct`

#### İzlenebilirlik ve geri çağırma ek alanları (Kişi 2)

- `GET /api/v1/lots/{id}/trace-backward` → `TraceBackwardNode` ek alanları:
  - `"purchase_invoice_no": "FAT-2026-001"` (veya `null`)
  - `"purchase_doc_no": "AF-2026-001"` (veya `null`)
- `GET /api/v1/recalls/{id}`:
  - `RecallLot` ek alanları: `"qty_on_hand": "12.500"`, `"uom": "kg"`
  - `RecallCustomerView` ek alanı: `"shipment_nos": ["SHP-2026-001"]`

#### 4 Rapor uç noktası (Kişi 2)

1. **`GET /api/v1/reports/lot-profitability?from=&to=&animal_type=&supplier_id=&q=`**
   ```json
   {
     "items": [{
       "cutting_order_id": "...", "order_no": "CUT-2026-001", "cut_at": "...",
       "animal_type": "lamb", "input_lot_nos": ["LAMM-2026-0001"], "supplier_names": ["..."],
       "allocation_method": "value", "input_weight_kg": "22.000", "sellable_kg": "21.120",
       "fire_kg": "0.880", "yield_pct": "96.00", "purchase_cost": "253.00",
       "total_sale_value": "360.76", "gross_profit": "107.76",
       "markup_pct": "42.59", "margin_pct": "29.87", "effective_sellable_unit_cost": "11.9792"
     }],
     "summary": {
       "order_count": 1, "total_input_kg": "22.000", "total_sellable_kg": "21.120",
       "total_purchase_cost": "253.00", "total_sale_value": "360.76",
       "total_gross_profit": "107.76", "avg_markup_pct": "42.59", "avg_yield_pct": "96.00"
     }
   }
   ```
   (Yalnız `status = 'closed'` emirler dahil edilir.)

2. **`GET /api/v1/reports/yield-comparison?from=&to=&animal_type=&item_id=&supplier_id=`**
   ```json
   {
     "items": [{
       "cutting_order_id": "...", "order_no": "CUT-2026-001", "cut_at": "...",
       "animal_type": "lamb", "input_item_code": "KUZU-BUTUN", "input_lot_nos": ["LAMM-2026-0001"],
       "supplier_names": ["..."], "input_weight_kg": "22.000", "sellable_kg": "21.120",
       "fire_kg": "0.880", "yield_pct": "96.00", "fire_pct": "4.00", "diff_from_avg_pct": "0.00"
     }],
     "summary": {
       "order_count": 1, "avg_yield_pct": "96.00", "min_yield_pct": "96.00",
       "max_yield_pct": "96.00", "avg_fire_pct": "4.00"
     }
   }
   ```

3. **`GET /api/v1/reports/production-costs?from=&to=&product_item_id=&producer_supplier_id=&status=`**
   ```json
   {
     "items": [{
       "production_order_id": "...", "order_no": "URT-2026-001", "status": "closed",
       "product_code": "SUCUK-NARIN-1KG", "product_name": "Narin Sucuk 1 kg",
       "producer_name": "...", "output_lot_no": "SUC-2026-0001", "received_qty": "95.000",
       "input_kg_total": "100.000", "output_kg": "95.000", "yield_input_pct": "95.00",
       "material_cost": "1210.00", "service_cost": "0.00", "producer_expense_total": "630.00",
       "herstellkosten_total": "1840.00", "herstellkosten_display": "19.37",
       "overhead_total": "480.00", "overhead_display": "5.05",
       "selbstkosten_total": "2320.00", "selbstkosten_display": "24.42"
     }],
     "summary": {
       "order_count": 1, "total_received_qty": "95.000",
       "total_material_cost": "1210.00", "total_producer_cost": "630.00",
       "total_herstellkosten": "1840.00", "total_overhead": "480.00",
       "total_selbstkosten": "2320.00"
     }
   }
   ```

4. **`GET /api/v1/reports/inventory-valuation?as_of=&warehouse_id=&item_type=`**
   ```json
   {
     "as_of": "2026-12-31",
     "items": [{
       "lot_id": "...", "lot_no": "KUZ-BUT-2026-001", "item_code": "KUZU-BUT",
       "item_name": "Kuzu But", "item_type": "cut_part", "warehouse_code": "WH-MAIN",
       "uom": "kg", "qty_on_hand": "6.200", "unit_cost": "12.6210",
       "total_value": "78.25", "expiry_date": "2026-12-19", "status": "active"
     }],
     "summary": {
       "lot_count": 1, "total_value": "78.25",
       "by_item_type": [{"item_type": "cut_part", "lot_count": 1, "total_value": "78.25"}]
     }
   }
   ```
   (`as_of` verilirse `stock_movement.created_at <= <as_of> 23:59:59.999` toplamı; verilmezse `v_lot_balance > 0` güncel stok. Değerleme daima `round2(qty_on_hand × lot.unit_cost)`.)

### 3.4 Seed ve ürün/reçete sözleşmesi (`olusturulan=64`)

**Mevcut ürün alan güncellemeleri (idempotent — mevcut DB'de varsa `UPDATE`, yeni DB'de doğrudan yaz):**
- `KUZU-BUTUN`: `lot_prefix = "LAMM"`, `lot_tracked = true`
- `ET-DANA`: `lot_prefix = "DANA"`, `lot_tracked = true`
- `SUCUK-NARIN-1KG`: `lot_prefix = "SUC"`, `lot_tracked = true`
- `KUZU-BUT`, `KUZU-KOL`, `KUZU-SIRT`, `KUZU-KABURGA`, `KUZU-GERDAN`, `KUZU-KIYMA`: `material_category = "meat"`

**Yeni 13 ürün:**

| Kod | Ad | `item_type` | `material_category` | `lot_prefix` | Varsayılan Satış €/kg | Raf Ömrü (gün) |
|---|---|---|---|---|---|---|
| `KUZU-GULAS` | Kuzu Gulaşlık | `cut_part` | `meat` | `LAMM` | `16.0000` | `5` |
| `TOSUN-KEMIKSIZ` | Tüm Tosun (Kemiksiz) | `raw` | `null` | `TOSUN` | `null` | `7` |
| `TOSUN-KEMIKLI` | Tüm Tosun (Kemikli) | `raw` | `null` | `TOSUN` | `null` | `7` |
| `DANA-BONFILE` | Dana Bonfile | `cut_part` | `meat` | `DANA` | `18.0000` | `7` |
| `DANA-ANTRIKOT` | Dana Antrikot | `cut_part` | `meat` | `DANA` | `11.0000` | `7` |
| `DANA-ROASTBEEF` | Dana Roastbeef | `cut_part` | `meat` | `DANA` | `11.0000` | `7` |
| `DANA-BUT` | Dana But | `cut_part` | `meat` | `DANA` | `9.0000` | `7` |
| `DANA-DOS` | Dana Döş | `cut_part` | `meat` | `DANA` | `8.0000` | `7` |
| `DANA-KABURGA` | Dana Kaburga | `cut_part` | `meat` | `DANA` | `6.0000` | `7` |
| `DANA-ONKOL` | Dana Ön Kol | `cut_part` | `meat` | `DANA` | `7.0000` | `7` |
| `DANA-BOYUN` | Dana Boyun | `cut_part` | `meat` | `DANA` | `7.0000` | `7` |
| `DANA-KIYMALIK` | Dana Kıymalık | `cut_part` | `meat` | `DANA` | `5.0000` | `3` |
| `DANA-KEMIK-FIRE` | Dana Kemik / Fire | `waste` | `null` | `null` | `null` | `null` |

**Yeni 2 reçete:**
- `REC-TOSUN-KEMIKSIZ` (`animal_type = "beef_boneless"`): 9 et satırı (`expected_ratio`: `0.0500`, `0.1000`, `0.1000`, `0.1500`, `0.1500`, `0.1000`, `0.1000`, `0.1500`, `0.1000`; `reference_sale_price`: Excel değerleri).
- `REC-TOSUN-KEMIKLI` (`animal_type = "beef_bone_in"`): aynı 9 et satırı (`expected_ratio`: `50/1200..150/1200`, 4 ondalık) + `DANA-KEMIK-FIRE` (`is_waste = true`, `expected_ratio = 0.1667`, `reference_sale_price = 0.0000`).

**Not:** Mevcut `REC-KUZU-STD` reçetesi (`cutting_case.json`) değiştirilmez; eski `KZ-2026-001..007` testleri ve `animal_intake` 7 parça ML eşlemesi bozulmaz.

### 3.5 Android ve senkron uyumluluğu

- `item` yanıtına eklenen `lot_prefix` ve `lot_tracked` alanları isteğe bağlı JSON alanlarıdır; mevcut Android Room/Retrofit sürümü bunları yok sayar, sync pull/push kırılmaz.
- Fire lotlarının artık oluşturulmaması Android'in satış listesini olumlu etkiler (satılmayan fire lotları cihaza düşmez).

---

## 4. Dosya sahipliği tablosu (çakışmasız paralel dağılım)

Her dosya/dizin **tek bir kişiye** aittir. Başka kişinin dosyasına dokunulmaz.

| Kişi | Alan | Sahip Olduğu Dosyalar |
|---|---|---|
| **Kişi 1** | Parçalama, Dana/Tosun, Ayarlar, Otomatik Lot Önerisi & Cutting Oracle | `ml/oracle/cutting_allocation.py`, `docs/golden/cutting_cases.json`<br>`backend/migrations/000014_faz3_cutting_and_settings.up.sql`, `.down.sql`<br>`backend/internal/domain/settings.go`, `cutting.go`, `cutting_order.go`, `entities.go`, `golden_test.go` (yalnız cutting)<br>`backend/internal/repo/settings.go`, `cutting.go`, `master.go`, `lots.go` (`SuggestLotNo`)<br>`backend/internal/http/settings_handlers.go`, `cutting_handlers.go`, `purchase_handlers.go` (yalnız lot suggest)<br>`backend/cmd/seed/main.go`<br>`backend/internal/integration/cutting_test.go`, `settings_test.go`, `lot_suggest_test.go`<br>`docs/cutting.md` |
| **Kişi 2** | Dış Üretim (`Herstellkosten`/`Selbstkosten`), İzlenebilirlik, 4 Rapor & Production Oracle | `ml/oracle/production_cost.py`, `docs/golden/production_cases.json`<br>`backend/migrations/000015_faz3_production_expenses.up.sql`, `.down.sql`<br>`backend/internal/domain/production_cost.go`, `production.go`, `traceability.go`, `reports.go`<br>`backend/internal/repo/production.go`, `traceability.go`, `reports.go`<br>`backend/internal/http/production_expense_handlers.go`, `report_handlers.go`, `handlers.go` (yalnız production receive/cost-report), `traceability_handlers.go`<br>`backend/internal/integration/production_test.go`, `traceability_test.go`, `reports_test.go`<br>`backend/api/openapi.yaml`, `docs/api-contract.md`, `docs/assumptions.md` |
| **Kişi 3** | Web Arayüzü (tüm yeni ve güncellenen ekranlar) | `web/` dizininin tamamı (`App.tsx`, `lib/api.ts`, `lib/format.ts`, `lib/messages.ts`, `pages/Settings.tsx`, `pages/CuttingRecipes.tsx`, `pages/Reports.tsx`, `pages/Products.tsx`, `components/NewItemModal.tsx`, `pages/Purchases.tsx`, `pages/CuttingOrders.tsx`, `pages/CuttingOrderDetail.tsx`, `pages/ProductionOrders.tsx`, `pages/ProductionOrderDetail.tsx`, `pages/Traceability.tsx`, `pages/RecallDetail.tsx`, `components/reports/*`) |

**İki küçük ortak birleşme noktası (sırayla düzenlenir):**
1. `ml/oracle/cli.py`: Kişi 1 **PR-1**'de cutting senaryolarını, Kişi 2 **PR-2**'de (PR-1 main'e girdikten sonra rebase ederek) production senaryolarını ekler.
2. `backend/internal/http/router.go`: Kişi 1 **PR-3**'te kendi 4 rotasını (`/settings` GET/PUT, `/lots/suggest-no`, `/cutting-orders/{id}` PATCH), Kişi 2 **PR-4**'te kendi 8 rotasını (`/production-orders/{id}/expenses` CRUD + 4 `/reports/*`) ayrı yorum blokları hâlinde ekler.

---

## 5. Kişi 1 — Parçalama, Dana/Tosun, Ayarlar, Otomatik Lot ve Cutting Oracle

### 5.1 Adım adım görevler

1. **Oracle ve Golden (PR-1):**
   - `ml/oracle/cutting_allocation.py`: `manual` yöntem (`manual_unit_costs` + `ALLOCATION_TOTAL_MISMATCH` uyarısı + `allocation_diff`) ve yeni kârlılık/verim alanlarını (`total_sale_value`, `gross_profit`, `markup_pct`, `margin_pct`, `yield_pct`, `fire_kg`, `fire_pct`, `effective_sellable_unit_cost`) ekle.
   - `ml/oracle/cli.py` içine Bölüm 2'deki 4 yeni golden senaryoyu ekle: `PDF-CUT-001`, `PDF-CUT-002`, `XLS-CUT-001`, `XLS-CUT-002`.
   - `cd ml && python -m oracle.cli` ile `docs/golden/cutting_cases.json` dosyasını yeniden üret (mevcut `KZ-2026-001..007` sonuçları değişmemelidir; yalnızca yeni alanlar eklenir).
2. **Migration `000014_faz3_cutting_and_settings`:** Bölüm 3.2'deki `.up.sql` ve `.down.sql` dosyalarını birebir yaz; `up` → `down` → `up` doğrula.
3. **Domain ve `Item` güncellemeleri:**
   - `domain/entities.go`: `Item` içine `LotPrefix *string` (`json:"lot_prefix"`) ve `LotTracked bool` (`json:"lot_tracked"`, varsayılan `true`). `Item.Validate()` içinde `material_category` kontrolünü `raw|cut_part|by_product` için genişlet.
   - `domain/settings.go`: `AppSettings`, `UpdateAppSettingsRequest`, doğrulama kuralları.
   - `domain/cutting.go` ve `cutting_order.go`: `MethodManual = "manual"`, `WarnAllocationTotalMismatch = "ALLOCATION_TOTAL_MISMATCH"`, `manual` dağıtım hesabı, yeni kârlılık/verim metrikleri, çoklu `inputs` doğrulaması, `CuttingOrderPatchRequest`.
   - `domain/golden_test.go`: `PDF-CUT-001`, `PDF-CUT-002`, `XLS-CUT-001`, `XLS-CUT-002` senaryolarını doğrula.
4. **Ayarlar repo ve HTTP:** `repo/settings.go` (`GetSettings`, `UpdateSettings`) ve `http/settings_handlers.go` (`GET/PUT /api/v1/settings`).
5. **Master ve lot önerisi:**
   - `repo/master.go`: `item` SELECT/INSERT/UPDATE sorgularına `lot_prefix` ve `lot_tracked` ekle.
   - `repo/lots.go`: `SuggestLotNo(ctx, itemID)` (sayaç tüketmeden `PREFIX-YYYY-NNNN` önerir).
   - `http/purchase_handlers.go`: `GET /api/v1/lots/suggest-no?item_id=...`.
6. **Parçalama repo (`repo/cutting.go`) ve HTTP (`http/cutting_handlers.go`):**
   - `partShortCode`/`cuttingPartLotPrefix`: `KUZU-` sabitini kaldır; ürün kodunun ilk `-` öncesi segmentinden genel kısa kod ve lot öneki üret (`DANA-BONFILE` → `DAN-BONFILE` veya `item.lot_prefix` + `-` + parça kısa kodu; kuzu için mevcut `KUZ-<PARCA>` biçimi korunur).
   - `predictOnCuttingCreate`: yalnızca `recipe.AnimalType == "lamb"` ve tek girişli emirde ML çağır.
   - `CreateCuttingOrder`: `inputs` (1..N) veya tek `input_lot_id` kabul et; `allocation_method` boşsa `app_setting`'den oku; `cutting_order.input_lot_id` ilk giriş lotunu tutar, tüm girişler `cutting_input` tablosuna yazılır; her girişin bakiye ve `ResolveCostBasis` hesabı birleştirilir.
   - `PatchCuttingOrder`: yalnız `draft` iken `allocation_method` günceller.
   - `UpdateCuttingOutputs`: `manual_unit_cost` değerini UPSERT eder; ağırlık toleransını `app_setting`'den okur.
   - `CloseCuttingOrder`:
     - **Fire stoğa girmez:** `is_waste = true` satırlarında `output_lot_id = NULL`, `allocated_cost = 0.00`, `unit_cost = 0.0000` yaz; `lot`/`stock_movement`/`lot_link` üretme.
     - **Çoklu giriş tüketimi:** her giriş lotu için ayrı `cutting_consume` hareketi ve `appendLotBalance` yaz; her satılabilir çıktı lotu için her giriş lotundan oransal `lot_link` (`domain.Distribute(actualKg, inputWeights, 3)`) oluştur.
7. **Seed güncellemesi (`backend/cmd/seed/main.go`):** Bölüm 3.4'teki mevcut ürün alan güncellemeleri (idempotent `UPDATE`) + 13 yeni ürün + 2 yeni Tosun reçetesi (`olusturulan=64`).
8. **Testler ve dokümantasyon:**
   - `integration/settings_test.go`: `GET/PUT /settings`, varsayılan dağıtım yöntemi ve tolerans değişikliğinin `cutting_order`'a etkisi.
   - `integration/lot_suggest_test.go`: `LAMM-YYYY-0001`, `DANA-YYYY-0001` önerileri, sayaç tüketmeme doğrulaması.
   - `integration/cutting_test.go`: fire'nin stoğa girmemesi (`6 lot_link`, fire `output_lot_id == nil`, stokta fire lotu yok), çoklu giriş lotlu parçalama + oransal `lot_link`, `PDF-CUT-001` / `PDF-CUT-002` / `XLS-CUT-001` / `XLS-CUT-002` gerçek HTTP uçtan uca testleri, `ALLOCATION_TOTAL_MISMATCH` ile kapatma 422, dana emrinde ML çağrılmaması, `PATCH` ile yöntem değişimi.
   - `docs/cutting.md`: fire-stoğa-girmez, çoklu giriş, `manual` kalkülasyon ve dana önek kuralları.

### 5.2 Kişi 1 — Bitti tanımı

- [ ] PR-1 (`ml/oracle/cutting_allocation.py`, `cutting_cases.json`, `000014`) Gün 2'de main'de.
- [ ] PR-3 (backend + seed + testler + `router.go` rotaları + `docs/cutting.md`) Gün 6'da main'de.
- [ ] `pytest` (ML cutting oracle) ve `go test -count=1 ./internal/domain ./internal/integration` yeşil.
- [ ] Seed temiz DB'de `olusturulan=64`, ikinci çalıştırmada `olusturulan=0 atlanan=64`.
- [ ] `PDF-CUT-001` (`253,00 / 360,76 / 107,76 / %42,59 / %96,00`) ve `XLS-CUT-001/002` (`8.500,00 €` ve `8.580,00 € / 8,5800 €/kg`) testlerde birebir geçiyor.

---

## 6. Kişi 2 — Dış Üretim (`Herstellkosten`/`Selbstkosten`), İzlenebilirlik, 4 Rapor ve Production Oracle

### 6.1 Adım adım görevler

1. **Oracle ve Golden (PR-2, PR-1 main'e girdikten sonra rebase ederek):**
   - `ml/oracle/production_cost.py`: opsiyonel `producer_expenses` (`list[Expense]`) ve `overhead_expenses` (`list[Expense]`) ile `Herstellkosten` ve `Selbstkosten` alanlarını ekle. Varsayılan boş liste olduğundan `UR-001..006` değerleri korunur.
   - `ml/oracle/cli.py`: `PDF-PROD-001` senaryosunu ekle (Bölüm 2.3'teki birebir rakamlar).
   - `cd ml && python -m oracle.cli` ile `docs/golden/production_cases.json` dosyasını yeniden üret.
2. **Migration `000015_faz3_production_expenses`:** Bölüm 3.2'deki `.up.sql` ve `.down.sql` dosyalarını birebir yaz; `up` → `down` → `up` doğrula.
3. **Domain:**
   - `domain/production_cost.go`: `ExpenseLine`, `producer_expenses` / `overhead_expenses`, `Herstellkosten` / `Selbstkosten` / `drying_loss_kg` / `net_profit_*` alanları.
   - `domain/production.go`: `ProductionExpense`, `CreateProductionExpenseRequest`, kategori sabitleri, `ReceiveProductionRequest.ActualOutputWeightKg`.
   - `domain/traceability.go`: `TraceBackwardNode.PurchaseInvoiceNo` / `PurchaseDocNo`, `RecallLot.QtyOnHand` / `UOM`, `RecallCustomerView.ShipmentNos`.
   - `domain/reports.go`: Bölüm 3.3'teki 4 rapor yanıt tipleri.
   - `domain/golden_test.go`: `PDF-PROD-001` ve mevcut `UR-001..006` doğrula.
4. **Dış üretim repo (`repo/production.go`) ve HTTP (`http/production_expense_handlers.go`, `http/handlers.go`):**
   - `ListProductionExpenses`, `CreateProductionExpense`, `UpdateProductionExpense`, `DeleteProductionExpense` (Bölüm 3.3 durum kilidi kurallarıyla).
   - `ReceiveProduction`: `producer_expenses` ve `overhead_expenses` yükle, `CalculateProductionCost`'a ver, `actual_output_weight_kg` kaydet; mamul lot `unit_cost = herstellkosten_unit` (`ekp_unit`), `production_order.producer_expense_total`, `overhead_cost`, `full_cost`, `full_cost_unit` kolonlarını yaz.
   - `received` iken `overhead` gideri eklendiğinde/güncellendiğinde/silindiğinde `overhead_cost`, `full_cost`, `full_cost_unit` aynı transaction'da yeniden hesaplansın.
   - `GetProductionCostReport`: Bölüm 3.3'teki yeni tüm alanları döndür.
   - `SendMaterials`: `cut_part` olup `material_category = "meat"` olan lotların kabul edildiğini doğrula (kategorisiz `raw` lotlarda hâlâ `422`).
5. **İzlenebilirlik repo (`repo/traceability.go`) ve HTTP (`http/traceability_handlers.go`):**
   - `TraceBackward`: `lot.Purchase != nil` ise `PurchaseInvoiceNo` ve `PurchaseDocNo` alanlarını doldur.
   - `loadRecallLots`: her lot için güncel toplam `qty_on_hand` (tüm depolar `v_lot_balance` toplamı) ve `uom` döndür.
   - `loadRecallCustomers`: müşteri × lot için ilişkili `shipment.shipment_no` listesini `shipment_nos` olarak döndür.
   - Açık `rows` varken aynı `*sql.Tx` üzerinde iç içe sorgu açmama kuralına (bkz. `docs/assumptions.md`) uy.
6. **4 Rapor repo (`repo/reports.go`) ve HTTP (`http/report_handlers.go`):**
   - `ReportLotProfitability` (yalnız `closed` parçalama emirleri; tarih, tür, tedarikçi, arama filtreleri).
   - `ReportYieldComparison` (aynı ürün/türün dönem içi verim karşılaştırması, min/max/ort ve ortalamadan fark).
   - `ReportProductionCosts` (dış üretim `Herstellkosten` ve `Selbstkosten` özet tablosu).
   - `ReportInventoryValuation` (`as_of` tarihli veya güncel stok değerleme, depo ve ürün tipi kırılımı, `round2(qty_on_hand × lot.unit_cost)`).
   - Tüm para/oran hesapları `shopspring/decimal`, SQL'de `float` yok.
7. **Sözleşme dokümanları:** `backend/api/openapi.yaml`, `docs/api-contract.md` ve `docs/assumptions.md` (fire stoğa girmez, `Herstellkosten` vs `Selbstkosten`, `cut_part` `material_category`, 4 rapor).
8. **Entegrasyon testleri:**
   - `integration/production_test.go`: `PDF-PROD-001` (`1.210 + 630 = 1.840 / 19,37` ve `+ 480 = 2.320 / 24,42`), `producer` giderinin `received` sonrası 409 ile kilitlenmesi, `overhead` giderinin `received` iken eklenip `Selbstkosten` güncellemesi, `actual_output_weight_kg`, `cut_part` (`KUZU-KIYMA`) sevk edilip sucuk üretilmesi, kategorisiz `raw` (`KUZU-BUTUN`) sevkinin hâlâ 422 dönmesi.
   - `integration/traceability_test.go`: **PDF tam uçtan uca zincir testi** (`LAMM-2026-0001` alış fatura no `INV-LAMM-01` → `Z-1001` parçalama → `KUZU-KIYMA` + `DANA-2026-0007` → `P-2001` → `SUC-2026-0001` → satış/sevkiyat → geri izlemede fatura noları, ileri izlemede kalan stok + irsaliye no + recall ekranı doğrulaması).
   - `integration/reports_test.go`: 4 raporun her biri için filtreleme ve sayısal doğrulama.

### 6.2 Kişi 2 — Bitti tanımı

- [ ] PR-2 (`ml/oracle/production_cost.py`, `production_cases.json`, `000015`) Gün 3'te main'de.
- [ ] PR-4 (backend giderler + izlenebilirlik + 4 rapor + testler + `openapi.yaml` + dokümanlar) Gün 7'de main'de.
- [ ] `pytest` (ML production oracle) ve `go test -count=1 ./...` yeşil.
- [ ] PDF tam uçtan uca zincir testi ve `PDF-PROD-001` (`1.840,00 / 19,3684`, `2.320,00 / 24,4211`) yeşil.
- [ ] `UR-001..006` geriye dönük uyumlu ve yeşil.

---

## 7. Kişi 3 — Web Arayüzü (tüm yeni ve güncellenen ekranlar)

Mevcut kalıpları izle: Mantine bileşenleri, `PageHeader`/`StatCard`/`FilterChips`, `apiGet`/`apiPost`/`apiPut`/`apiPatch`/`apiDelete`, `lib/format.ts` (Türkçe virgül uyumlu sayı gösterimi). Web derlemesi Docker `node:22-alpine` içinde çalıştırılır (yerel Node 14 uyumlu değildir). Yeni ağır paket ekleme.

### 7.1 Adım adım görevler

1. **API tipleri, biçimlendiriciler ve menü (`web/src/lib/api.ts`, `format.ts`, `messages.ts`, `App.tsx`):**
   - Bölüm 3.3'teki tüm yeni tipleri ekle (`AppSettings`, `CuttingInputLine`, `ProductionExpense`, 4 rapor tipi, genişletilmiş `CuttingResult`, `ProductionCostReport`, `TraceBackwardNode`, `RecallLot`, `RecallCustomerView`).
   - `messages.ts`: yeni yöntem (`manual`), gider grup/kategori etiketleri, yeni uyarı (`ALLOCATION_TOTAL_MISMATCH`), `animal_type` Türkçe etiketleri (`Kuzu`, `Tosun (Kemiksiz)`, `Tosun (Kemikli)`).
   - `App.tsx` menü ve rotalar:
     - `/ayarlar` (**Ayarlar**, `IconSettings`)
     - `/parcalama/receteler` (Parçalama içinden bağlantılı **Reçeteler** ekranı)
     - `/raporlar` (**Raporlar**, `IconReportAnalytics`)
2. **Ayarlar sayfası (`web/src/pages/Settings.tsx`):**
   - Varsayılan parçalama maliyet dağıtım yöntemi (`quantity` / `value` / `manual`).
   - Ağırlık dengesi toleransı (kg, varsayılan `0,050`).
   - Kaydetme bildirimi ve doğrulama hataları.
3. **Ürünler (`web/src/pages/Products.tsx`, `components/NewItemModal.tsx`):**
   - `lot_prefix` (ör. `LAMM`, `DANA`, `SUC`), `lot_tracked` anahtarı.
   - `material_category` alanı `raw`, `cut_part` ve `by_product` ürün tipleri için açık.
4. **Mal kabul otomatik lot önerisi (`web/src/pages/Purchases.tsx`):**
   - Satırda ürün seçildiğinde `lot_tracked = true` ise `GET /lots/suggest-no?item_id=...` çağrılıp `lot_no` alanı otomatik doldurulsun (kullanıcı isterse değiştirebilir; `lot_tracked = true` iken boş bırakılırsa form gönderilmesin).
5. **Parçalama reçeteleri yönetim sayfası (`web/src/pages/CuttingRecipes.tsx`):**
   - Liste (kod, ad, hayvan türü, parça sayısı).
   - Oluştur / Düzenle penceresi: kod, ad, tür (`lamb`, `beef_boneless`, `beef_bone_in`), dinamik parça satırları (ürün seçimi, beklenen oran, referans satış fiyatı, `Yan ürün`, `Fire`).
   - `CuttingOrders.tsx` başlığına **"Reçeteler"** bağlantısı.
6. **Parçalama emirleri (`web/src/pages/CuttingOrders.tsx`, `CuttingOrderDetail.tsx`):**
   - Yeni emir modalı: **çoklu giriş lotu satırları** (`+ Lot ekle` / sil, toplam giriş kg canlı hesap); varsayılan `allocation_method` `GET /settings` üzerinden gelir.
   - Detay ekranı:
     - Giriş lotları tablosu (her lotun ağırlığı, birim maliyeti, payı).
     - `draft` iken dağıtım yöntemi değiştirici (`PATCH /cutting-orders/{id}`).
     - Çıktı tablosu: **Otomatik fire** anahtarı (varsayılan açık; fire satırını `toplam_giriş − diğer_parçalar` olarak canlı hesaplar ve `Fire stoğa girmez` rozeti gösterir).
     - `manual` yönteminde parça başına **Birim Maliyet (€/kg)** girişi, canlı toplam/fark göstergesi ve **"Kalan farkı bu parçaya yükle"** butonu (Excel `Kemikli` Bonfile `19,60 €` senaryosunu tek tıkla yapar).
     - **Parti Sonucu** özet kartı: Alış maliyeti, Satış değeri, Brüt kâr, **Alışa göre kâr oranı (%)**, Satışa göre marj (%), Verim (%), Fire (kg / %), **Efektif satılabilir/kemiksiz kg maliyeti (€/kg)**.
     - `ALLOCATION_TOTAL_MISMATCH` ve `WEIGHT_IMBALANCE` uyarıları kapatma butonunu kilitler ve net Türkçe mesaj verir.
7. **Dış üretim (`web/src/pages/ProductionOrders.tsx`, `ProductionOrderDetail.tsx`):**
   - Hammadde sevk modalında **`cut_part`** (ör. `KUZU-KIYMA`, `KUZU-GULAS`) ve `material_category` dolu tüm lotlar seçilebilsin.
   - **Üretici Giderleri** kartı (hazır kategori dropdown: Baharat, Bağırsak, Ambalaj, Etiket, Üretim işçiliği, Diğer; `received`/`closed` iken salt okunur + "Stok maliyeti kesinleştiği için kilitli" ipucu).
   - **Genel Giderler** kartı (8 hazır kategori dropdown: Üreticiye nakliye, Geri nakliye, Mal kabul/KK, Depo/soğutma, Sipariş işleme, Fatura/muhasebe, Satış, Genel yönetim; `received` iken düzenlenebilir, `closed` iken salt okunur).
   - **Teslim al** modalına **SKT / MHD (`expiry_date`)** ve opsiyonel **Tartılan toplam ağırlık (`actual_output_weight_kg`)** alanlarını ekle.
   - İki kademeli maliyet döküm kartı:
     1. **Üretim Maliyeti (`Herstellkosten`)** — et + hizmet + üretici giderleri, paket başı (`1.840,00 €` / `19,37 €/paket`)
     2. **Tam Maliyet (`Selbstkosten`)** — `+ genel giderler` (`480,00 €` / `5,05 €/paket`) → toplam (`2.320,00 €` / `24,42 €/paket`), kuruma kaybı kg ve verim %.
8. **İzlenebilirlik ve geri çağırma (`web/src/pages/Traceability.tsx`, `RecallDetail.tsx`):**
   - `Traceability.tsx` geri izleme tablosuna **Alış Fatura No** (`purchase_invoice_no`) ve belge no (`purchase_doc_no`) sütunlarını ekle.
   - `Traceability.tsx` ileri izleme düğümlerinde **Sevkiyat / İrsaliye No** (`shipments[].shipment_no`) tablosunu göster.
   - `RecallDetail.tsx` etkilenen lotlar tablosuna **Kalan Stok** (`qty_on_hand`), müşteri tablosuna **İrsaliye No** (`shipment_nos`) sütunlarını ekle.
9. **Raporlar sayfası (`web/src/pages/Reports.tsx` + `components/reports/*`):**
   - 4 sekme: **Parti Kârlılığı**, **Verim Karşılaştırması**, **Üretim & Tam Maliyet**, **Ay Sonu Stok Değerleme**.
   - Her sekmede ilgili filtreler (tarih aralığı, hayvan türü, tedarikçi/üretici, depo, ürün tipi, `as_of`), özet KPI kartları, **CSV indir** (istemci tarafında UTF-8 BOM'lu güvenli CSV export) ve **Yazdır** (`window.print`).

### 7.2 Kişi 3 — Bitti tanımı

- [ ] PR-5 (`web/`) Gün 9'da main'de.
- [ ] Docker içinde `npm run build` (TypeScript + Vite) sıfır hata ile geçiyor.
- [ ] Tüm yeni ekranlar (`/ayarlar`, `/parcalama/receteler`, `/raporlar`) ve güncellenen akışlar gerçek API'ye karşı elle doğrulandı.
- [ ] Açık ve koyu temada taşma/okunabilirlik hatası yok.

---

## 8. Takvim, dal adları, PR sırası ve bağımlılıklar

| Kişi | Dal adı |
|---|---|
| Kişi 1 | `feat/faz3-parcalama-ayarlar` |
| Kişi 2 | `feat/faz3-uretim-raporlar` |
| Kişi 3 | `feat/faz3-web` |

| Gün | Kişi 1 | Kişi 2 | Kişi 3 |
|---|---|---|---|
| 1 | Oracle `manual` + metrikler, `000014` | `000015` taslağı, domain modelleri | `api.ts`, `messages.ts`, `App.tsx`, `Settings.tsx` |
| 2 | **PR-1: Cutting oracle + `000014` → main** | PR-1 rebase, production oracle + `000015` | `Products.tsx`, `Purchases.tsx`, `CuttingRecipes.tsx` |
| 3 | Settings & lot suggest repo/HTTP | **PR-2: Production oracle + `000015` → main** | `CuttingOrders.tsx` & `CuttingOrderDetail.tsx` |
| 4–5 | Çoklu girişli cutting + fire + dana seed | `production_expense` + `Herstellkosten`/`Selbstkosten` + izlenebilirlik | `ProductionOrderDetail.tsx` (mock veya PR-4 paralel) |
| 6 | **PR-3: Kişi 1 backend + testler → main** | 4 rapor + tam zincir testleri + `openapi.yaml` | `Traceability.tsx` & `RecallDetail.tsx` |
| 7 | İnceleme / düzeltme | **PR-4: Kişi 2 backend + raporlar → main** | `Reports.tsx` (4 sekme + CSV/yazdır) |
| 8 | İnceleme / düzeltme | İnceleme / düzeltme | Gerçek API ile uçtan uca UI doğrulama + build |
| 9 | İnceleme | İnceleme | **PR-5: Web → main** |
| 10 | Ortak buluşma (Bölüm 9) | Ortak buluşma | Ortak buluşma |

Bağımlılık kuralları:
- Kişi 2'nin PR-2'si PR-1 main'e girdikten sonra rebase edilir (`ml/oracle/cli.py`).
- Kişi 1'in PR-3'ü ile Kişi 2'nin PR-4'ü birbirinden bağımsızdır (`router.go` sırasıyla eklenir; PR-4 önce PR-3'ü rebase eder).
- Kişi 3, PR-3 ve PR-4 gelene kadar Bölüm 3.3 sözleşme JSON'larıyla geliştirir; PR-3/PR-4 main'e girince gerçek API ile uçtan uca doğrular.

---

## 9. Ortak buluşma: uçtan uca kabul senaryosu

Üç PR'ın hepsi `main`'deyken temiz/izole test ortamında birlikte sırayla doğrulanır (gerçek `avatar` DB'ye dokunmadan ayrı doğrulama ortamında):

1. Migration `000014` ve `000015` uygulanır; seed `olusturulan=64`, ikinci çalıştırmada `olusturulan=0 atlanan=64`.
2. **Ayarlar:** `/ayarlar` sayfasından varsayılan dağıtım yöntemi `Satış değerine göre` seçilir, tolerans `0,050 kg` doğrulanır.
3. **Mal kabul (otomatik lot):** `/alislar` → Yeni Alış → `Bütün Kuzu` seçilince `LAMM-YYYY-0001` önerilir; fatura no `INV-LAMM-01`, `22,000 kg × 11,5000 = 253,00 €` kaydedilir.
4. **PDF kuzu parçalama (`Z-1001`):** Bölüm 2.1 ağırlıkları girilir → otomatik fire `0,880 kg` (`%4,00`, "Stoğa girmez") hesaplanır → kapatılır.
   - Beklenen: Brüt kâr `107,76 €`, Alışa göre kâr oranı **`%42,59`**, Verim **`%96,00`**, Kuzu but maliyet `78,25 €` (`12,62 €/kg`); stokta **fire lotu yok** (6 yeni lot).
5. **Excel Tosun Kemiksiz & Kemikli:**
   - `TOSUN-KEMIKSIZ` `1.000,000 kg × 8,5000 = 8.500,00 €` → `manual` kalkülasyon → `8.500,00 €`, efektif `8,5000 €/kg`.
   - `TOSUN-KEMIKLI` `1.200,000 kg × 7,1500 = 8.580,00 €` → `manual` kalkülasyon → `+80,00 €` fark Bonfile'ye (`19,60 €/kg`) yüklenir, Kemik/Fire `200,000 kg` (stoğa girmez) → toplam `8.580,00 €`, **efektif kemiksiz maliyet `8,5800 €/kg`**, verim `%83,33`.
6. **Çoklu girişli dış üretim (`P-2001` → `SUC-2026-0001`):**
   - Kuzu parçalama çıktıları (80 kg, toplam `970,00 €`) + Dana eti `20,000 kg × 12,0000 = 240,00 €` sevk edilir.
   - 5 üretici gideri girilir (`48+58+80+20+450 = 630,00 €`).
   - Teslim al: `95 paket`, MHD girilir, tartılan ağırlık `95,000 kg`. Beklenen `Herstellkosten`: **`1.840,00 €` (`19,37 €/paket`)**.
   - 8 genel gider girilir (`100+120+35+60+25+20+70+50 = 480,00 €`). Beklenen `Selbstkosten`: **`2.320,00 €` (`24,42 €/paket`)**.
   - Üretici gideri ekleme/düzenleme denemesi `received` durumunda reddedilir (`409`).
7. **Satış/sevkiyat ve izlenebilirlik:**
   - `SUC-2026-0001` müşteriye satılır.
   - Geri izleme: `SUC-2026-0001` → `P-2001` → kuzu + dana lotları + tedarikçiler + **alış fatura no (`INV-LAMM-01`)**.
   - İleri izleme & geri çağırma: `LAMM-2026-0001` → kesim parçaları + `SUC-2026-0001` + müşteriler + **irsaliye no (`SHP-...`)** + **kalan stok**.
8. **Raporlar (`/raporlar`):** 4 sekmenin (Parti Kârlılığı, Verim Karşılaştırması, Üretim & Tam Maliyet, Ay Sonu Stok Değerleme) değerleri yukarıdaki rakamlarla birebir örtüşür; CSV indirilir ve yazdırılır.
9. **Test takımları:**
   - Go: `go test -count=1 -timeout 45m ./...`
   - ML: `pytest`
   - Web: `npm run build` (Docker `node:22-alpine`)
   - Android (uyumluluk kontrolü): `gradlew testDebugUnitTest`
10. Tüm PR'lar ve kabul sonucu PR açıklamasına test çıktılarıyla birlikte eklenir.

---

## 10. Müşteri / ekip onayı gereken açık konular (PDF Bölüm 5)

Kodlama esnek tasarlandı; ancak canlı kullanımdan önce aşağıdaki iş kararlarının müşteri tarafından teyidi önerilir:

| Konu | Geçici Varsayılan (bu v1 sözleşmesinde) | Müşteriden Alınacak Karar |
|---|---|---|
| Varsayılan parçalama maliyet dağıtım yöntemi | `value` (satış değerine göre); `/ayarlar`'dan değiştirilebilir | `value`, `quantity` veya `manual` hangisi şirket standardı olacak? |
| Kemik, deri ve satılamayan yan ürünler | `DANA-KEMIK-FIRE` `is_waste=true` (stoğa girmez, `0,00 €`) | Kemik/deri ayrı stoklanıp satılacak mı (`by_product`), yoksa fire olarak mı kalacak? |
| Üretim çıktı paket ağırlığı | Sabit (`qty × unit_weight_kg`), opsiyonel `actual_output_weight_kg` girişi | Her üretim partisinde kantar ağırlığı zorunlu mu olacak? |
| Ay sonu stok değerleme yöntemi | Lot bazlı `Herstellkosten` (`lot.unit_cost`) | Genel gider payı (`Selbstkosten`) stok değerlemesine dahil edilecek mi (muhasebe standardına göre)? |
| Üretici gider faturaları | `received` öncesi zorunlu değil; `received` sonrası kilitli | Fatura geç gelirse (fark oluşursa) düzeltme için ayrı bir mahsup/ek maliyet kaydı istenecek mi? |
