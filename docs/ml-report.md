# ML Modelleri Raporu (Gorev A ve B)

> Bu rapor, yarisma dokumanindaki iki zorunlu YZ maddesi icin baseline'in yanina
> gercek modeller koyan, durust bir degerlendirme protokoluyle karsilastiran calismayi
> ozetler. **DURUSTLUK KURALI:** veri sentetiktir; metrikleri guzellestirmek icin
> gurultu azaltilmadi, veri ureteci modele yakinlastirilmadi, test seti secilmedi.
> Asagida gorulecegi gibi **bir gorevde model baseline'i gecemedi** ve bu acikca
> yazilmistir.

## 1. Problem tanimi

Yarisma dokumani iki zorunlu YZ maddesi istiyor:

- **Madde A (dis uretim):** beklenen mamul miktarini VE birim maliyetini (EKP) tahmin
  eden bir model. Burada ML servisi yalnizca fiziksel verimi (`yield_ratio` = cikti
  kg / et kg) tahmin eder; EKP tahmini Go backend'inde ML'in verim tahmini ile KESIN
  malzeme maliyetinin birlestirildigi hibrit bir formulle uretilir (bkz.
  `docs/assumptions.md` madde 11-12). Bu raporda modelin verim tahminine ek olarak, bu
  hibrit formulden turetilen EKP hatasi da olculur (bolum 4.3).
- **Madde B (parcalama):** karkastan parca basina beklenen agirligi/orani tahmin eden
  bir model.

Her iki gorev icin de "ogrenme yok, gecmis ortalama" bir **baseline** zaten vardi
(sirasiyla tedarikci bazinda ortalama verim, irk bazinda ortalama parca oranlari). Bu
iste amac, bu baseline'in yanina gercekten ogrenen modeller (Ridge, gradient boosting)
koymak ve ikisini de AYNI, durust bir protokolle karsilastirmak.

## 2. Veri

Veri tamamen sentetiktir, `ml/data/generate_production.py` ve `ml/data/generate_cutting.py`
ile uretilir (ayrintili parametre tablolari: `docs/ml-data.md`). Ozet:

| | Uretim emirleri | Kuzu parcalama |
|---|---|---|
| Kayit sayisi | 120 (bu iste 60'tan cikarildi) | 200 |
| Seed | `20250101` (sabit) | `20260101` (sabit) |
| Hedef | `delivered_qty` (adet) / `yield_ratio` (kg/kg) | parca basina kg (but, kol, sirt, kaburga, gerdan, kiyma, fire) |
| Bilinen etkiler | tedarikci, tedarikci x uretici etkilesimi, mevsim, et lotu yasi, gurultu (sigma=0,012) | irk, cinsiyet, irk x agirlik etkilesimi, gurultu (parca basina farkli sigma) |

**Neden sentetik:** Yarismada gercek isletme verisi saglanmadi. Sentetik veri, boru
hattinin (uretim, egitim, degerlendirme, servis) uctan uca calistigini ve modelin
ureteçteki BILINEN etkileri (baseline'in yakalayamadigi mevsim/etkilesim/agirlik gibi
nonlinear etkiler) yakalayip yakalayamadigini gosterir; gercek dunya performansini
KANITLAMAZ (bkz. bolum 6).

## 3. Yontem

### 3.1 Baseline (degismedi)

- **Uretim:** tedarikci bazinda gecmis ortalama verim x et_kg.
- **Parcalama:** irk bazinda ortalama parca oranlari x karkas kg, satilabilir toplam
  karkas x (1 - beklenen fire orani) olacak sekilde normalize edilir.

### 3.2 Yeni modeller

| Model | Gorev | Ozellikler | Not |
|---|---|---|---|
| `production_ridge` | A | et_kg, tedarikci (one-hot), dis uretici (one-hot), ay (sin/cos), lot yasi, baharat/bagirsak orani | StandardScaler + Ridge; alpha, GridSearchCV ile DIS CV'ye sizmadan, yalnizca o katmanin egitim verisiyle secilir |
| `production_gbm` | A | ayni ozellikler | HistGradientBoostingRegressor; az veri icin muhafazakar parametreler (max_depth=3, learning_rate=0.05, early stopping yalnizca egitim >= 20 kayitta acik) |
| `cutting_ridge_multi` | B | karkas kg, irk (one-hot), cinsiyet (one-hot), irk x agirlik etkilesimi | parca basina (but, kol, sirt, kaburga, gerdan, kiyma, fire) AYRI bir Ridge; tahminler `oracle.rounding.distribute` ile karkasa (fiziksel kisit) normalize edilir |
| `cutting_gbm_multi` | B | ayni ozellikler | parca basina ayri HistGradientBoostingRegressor, ayni normalizasyon |

Butun ogrenen modeller `yield_ratio`/parca ORANINI tahmin eder (kg degil), boylece
baseline ile ayni olcekte, dogrudan karsilastirilabilir. Backend sozlesmesi
(`/predict/production` yalnizca et_kg/supplier_id/producer_id/unit_weight_kg/order_date
gonderir) DEGISMEDI; lot_age_days/spice_kg/casing_kg gibi ek ozellikler opsiyoneldir,
verilmezse model egitim ortalamasini kullanir (bkz. `app/models/features.py`).

### 3.3 Degerlendirme protokolu (DURUSTLUK icin en onemli bolum)

**Eskiden tek bir train/test bolmesi kullaniliyordu; bu ARTIK KULLANILMIYOR** (120/200
kayitlik kucuk bir veri setinde tek bolme, hangi kayitlarin test'e dustugune asiri
duyarli, gurultulu bir sonuc verir).

- **Uretim: rolling-origin CV.** Zaman sirali, genisleyen pencere. Ilk 40 kayitla
  basla, sonraki 10 kaydi test et; egitim setini 10'ar kayit genisleterek ilerle.
  Toplam **8 katman** (egitim boyutu 40'tan 110'a, her katmanda 10 test kaydi). Zaman
  sizintisi yok: her katmanin test kayitlari, o katmanin egitim kayitlarindan DAHA
  SONRAKI tarihlidir (`train/cv.py:rolling_origin_folds`, test edilir).
- **Parcalama: 5-fold CV.** Rastgele (shuffle, sabit seed=42), kayitlari 5 esit
  parcaya bolup her birini sirayla test seti yapar.
- **Ogrenme egrisi** (bolum 5) AYNI protokolu kullanir: uretimde sabit BOYUTLU kayan
  pencere (farkli `n_train` degerleri icin ayri zaman dilimleri uzerinden ortalanir,
  boylece "egitim boyutunun etkisi" ile "hangi donemin test edildigi" karismaz),
  parcalamada 5-fold'un her birinde ic ice altkumeler (sabit seed ile).
- **Istatistiksel anlamlilik:** model ile baseline'in katman-bazli ortalama mutlak
  hatalari eslestirilip **paired t-test** uygulanir (`scipy.stats.ttest_rel`). Katman
  sayisi 3'ten azsa test anlamli sayilmaz (bu veri setinde butun gorevler >=5 katman
  oldugu icin bu durum olusmadi).
- **EKP hata metrigi** (yalnizca uretim, bolum 4.3): her test kaydi icin hibrit
  formulle (`predicted_ekp_unit = (material_cost[KESIN] + round2(predicted_qty x
  service_unit_price)) / predicted_qty`) tahmin edilen EKP, gercek EKP ile
  karsilastirilir.
- **Normalizasyon etkisi** (yalnizca `*_multi` modelleri, bolum 4.4): parca basina
  regressor'lerin HAM (karkasa toplanmasi garanti olmayan) tahminleriyle, fiziksel
  kisitla normalize edilmis NIHAI tahminlerin MAE'si ayri ayri raporlanir.

Kod: `ml/train/cv.py` (katman ureticileri + paired test), `ml/train/evaluate.py`
(protokolu her modele uygulayan ortak fonksiyonlar). Cikti: `reports/model_comparison.json`
(ozet), `reports/cv_folds.json` (katman detayi), `reports/learning_curve.json`.

## 4. Sonuclar

### 4.1 Model karsilastirma tablosu - Uretim (Madde A)

Rolling-origin CV, 8 katman, hedef `delivered_qty` (adet):

| Model | MAE (adet) | MAPE (%) | Std (katmanlar arasi) | Baseline'a gore iyilesme | p degeri |
|---|---|---|---|---|---|
| `production_baseline_supplier_mean` | **1,0835** | 1,31 | 0,2804 | - | - |
| `production_ridge` | 1,1401 | 1,38 | 0,2560 | **-%5,23** (daha kotu) | 0,249 |
| `production_gbm` | 1,2449 | 1,51 | 0,3090 | **-%14,89** (daha kotu) | 0,237 |

**Sonuc: Uretim gorevinde HICBIR ML modeli baseline'i GECEMEDI.** Fark istatistiksel
olarak da anlamli degil (p > 0,2, 0,05 esiginin cok uzerinde) -- yani gordugumuz kucuk
fark gurultu ile tamamen tutarli, gercek bir kotulesme oldugunu bile iddia edemeyiz.
Bu yuzden **aktif model baseline olarak birakildi** (`registry.DEFAULT_ACTIVE`).

**Neden boyle oldu (yorum, iddia degil):** Ureteçteki verim etkileri (tedarikci,
mevsim, etkilesim, lot yasi) kucuk genlikli (en buyugu +-0,02) ve gurultu (sigma=0,012)
bu etkilere yakin buyuklukte; 120 kayit + 8 katmanlik CV, Ridge/GBM'in bu kucuk
etkileri gurultuden ayirt edip ogrenmesi icin yeterli sinyal/gurultu orani saglamiyor
olabilir. Tedarikci bazinda ortalama almak (baseline) zaten en guclu tek etkiyi (+-0,02)
dogrudan yakaliyor; geri kalan etkiler o kadar kucuk ki ekstra ozellikler gurultuyu
ogrenme riskini (overfitting) getiriyor, sinyali degil.

### 4.2 Model karsilastirma tablosu - Parcalama (Madde B)

5-fold CV, hedef parca kg (but, kol, sirt, kaburga, gerdan, kiyma, fire):

| Model | MAE (kg) | MAPE (%) | Std (katmanlar arasi) | Baseline'a gore iyilesme | p degeri |
|---|---|---|---|---|---|
| `cutting_baseline_breed_mean` | 0,0634 | 2,29 | 0,0033 | - | - |
| `cutting_ridge_multi` | **0,0530** | **1,98** | 0,0026 | **+%16,40** | **0,0096** |
| `cutting_gbm_multi` | 0,0556 | 2,07 | 0,0017 | **+%12,36** | **0,0111** |

**Sonuc: Parcalama gorevinde her iki model de baseline'i ISTATISTIKSEL OLARAK ANLAMLI
sekilde gecti** (p < 0,05). `cutting_ridge_multi` hem daha iyi (%16,4 iyilesme) hem de
daha basit/yorumlanabilir oldugu icin **aktif model olarak secildi**.

**Neden boyle oldu:** Parcalama ureteçindeki karkas agirligi etkisi (but/kol agirlikla
duser, kaburga/kiyma artar, irka gore farkli hizda) DOGRUSAL ve carpimsal bir yapi
(irk x agirlik etkilesimi); Ridge'in ozellik kumesi (karkas kg, irk, cinsiyet, irk x
agirlik etkilesimi) bu yapiyi BIREBIR modelliyor. 200 kayit da (160 egitim/fold) bu
dogrusal iliskiyi ogrenmeye yetiyor. Bu, modelin "kendi kurdugu yapiyi yeniden
kesfetmesi" anlamina gelir (bkz. bolum 6, SINIRLILIKLAR).

### 4.3 EKP hata metrigi (yalnizca uretim)

Hibrit formulle tahmin edilen EKP'nin gercek EKP'ye ortalama mutlak hatasi (CV
katmanlari ortalamasi):

| Model | EKP MAE (EUR) | EKP MAPE (%) |
|---|---|---|
| `production_baseline_supplier_mean` | **0,1627** | 0,908 |
| `production_ridge` | 0,1713 | 0,956 |
| `production_gbm` | 0,1861 | 1,038 |

Fiziksel verim metrigiyle (4.1) tutarli: EKP hatasi da baseline'da en dusuk. Bu, Madde
A'nin "birim maliyet tahmini" kismi icin olculebilir kanit saglar; ML'in kendisi
maliyet bilmedigi icin bu metrik aslinda "ML'in verim tahmini + kesin malzeme
maliyeti" hibrit boru hattinin ucuzdan uca hata payini gosterir.

### 4.4 Normalizasyon etkisi (yalnizca parcalama *_multi modelleri)

Parca basina regressor'lerin HAM tahminleri (karkasa toplanmasi garanti degil) ile,
`oracle.rounding.distribute` ile fiziksel kisita (toplam = karkas) normalize edilmis
NIHAI tahminlerin MAE'si:

| Model | Ham MAE (kg) | Normalize MAE (kg) |
|---|---|---|
| `cutting_ridge_multi` | 0,0530 | 0,0530 |
| `cutting_gbm_multi` | 0,0556 | 0,0556 |

**Gozlem:** bu veri olceginde normalizasyonun MAE uzerindeki etkisi olculemeyecek
kadar kucuk (4 ondalikta ayni). Bunun nedeni, parca basina egitilen oranlarin
ORTALAMADA zaten ~1'e yakin toplanmasi (ureteç her kayitta oranlari 1'e normalize
ederek uretiyor, model bu yapiyi ogreniyor); normalizasyon adimi esas olarak TEK TEK
kayitlardaki kucuk tutarsizliklari duzeltiyor (ki fiziksel olarak ZORUNLU, bkz. Madde
B'nin "toplam = karkas" kisitlamasi), ortalama hatayi degil. Yani normalizasyon METRIK
icin degil, CIKTININ FIZIKSEL OLARAK GECERLI olmasi icin gerekli.

## 5. Ogrenme egrisi

![Ogrenme egrisi](screenshots/ml/learning_curve.png)

Her iki grafikte de kucuk egitim boyutlarinda (uretimde n=5-10, parcalamada n=10-25)
MAE hem YUKSEK hem de katmanlar arasinda YUKSEK VARYANSLI (golgeli bant genis) --
yani az veriyle tahminler GUVENILMEZ. Parcalamada `ridge_multi` ve `gbm_multi`, n
arttikca baseline'in ALTINA iner ve stabil kalir (Madde B'nin tutarli kazanci burada
da goruluyor). Uretimde ise uc model de benzer bir aralikta kalir ve n=40'ta bile
ridge/gbm baseline'i GECEMIYOR -- 4.1'deki sonucla tutarli.

## 6. Tahmin vs gercek, parca bazinda hata, kalinti dagilimi

![Tahmin vs gercek](screenshots/ml/pred_vs_actual.png)

Sol: uretim verimi (baseline, CV'nin son katmani). Noktalar birebir-dogru cizgisinin
(kesikli) etrafinda GENIS dagiliyor -- zayif tahmin gucu, 4.1'deki sonuclarla tutarli.
Sag: parcalama (ridge_multi, ilk katman, tum parcalar). Noktalar cizgiye cok yakin --
guclu tahmin gucu.

![Parca bazinda hata](screenshots/ml/per_part_error.png)

En buyuk mutlak hata hem baseline'da hem ridge_multi'de "but" parcasinda (en buyuk
parca, dolayisiyla mutlak kg hatasi da buyuk); `ridge_multi` but, kol, kaburga ve
kiymada baseline'i acik farkla geciyor, sirt ve gerdanda neredeyse ayni.

![Kalinti histogrami](screenshots/ml/residual_hist.png)

Uretim verimi kalintilari (sol) sifir etrafinda genis ve biraz sag-carpik; parcalama
fire orani kalintilari (sag) cok daha dar ve sifir etrafinda simetrik -- iki gorev
arasindaki tahmin edilebilirlik farkini gorsel olarak dogruluyor.

## 7. SINIRLILIKLAR (kritik, lutfen okuyun)

1. **Veri sentetiktir.** Parametreler (etkiler, gurultu, olasiliklar) secilmis
   varsayimlardir, gercek isletme verisinden ogrenilmedi (bkz. `docs/ml-data.md`).
2. **Modeller, ureteçin KENDI kurdugu yapiyi yeniden kesfediyor.** Ozellikle
   parcalamada ridge_multi'nin basarisi, ureteçin dogrusal/carpimsal yapisinin
   (irk x agirlik etkilesimi) Ridge'in varsayimlarina (dogrusallik) tam oturmasindandir.
   Bu, GERCEK dunyada ayni basarinin tekrarlanacagini KANITLAMAZ -- gercek karkas
   parcalama iliskileri bu kadar temiz dogrusal olmayabilir.
3. **Gercek dunya performansi KANITLANMIS DEGILDIR.** Bu raporun tum metrikleri
   sentetik veri uzerindedir; gercek veriyle yeniden egitim ve degerlendirme olmadan
   uretimde guvenilir sayilamaz.
4. **Gurultu tabani nedeniyle MAE'nin inebilecegi bir ALT SINIR vardir, baseline zaten
   ona yakin.** Uretimde gurultu sigma=0,012 (yield_ratio biriminde); hicbir model,
   sistematik (tahmin edilebilir) sinyali tukettikten sonra bu gurultuyu daha fazla
   azaltamaz. Baseline'in MAE'si (1,08 adet) zaten bu tabana yakinsa, Ridge/GBM'in
   onu GECEMEMESI sasirtici degildir (bkz. 4.1 yorumu).
5. **Az veriyle (5-20 kayit) tahminler guvenilmez, ogrenme egrisi (bolum 5) bunu
   gosteriyor.** Katmanlar arasi std bu boljede en yuksek.
6. **Lot izlenebilirligi ve geri cagirma sonuclari ML'E DAYANMAZ, kesin kayit
   iliskilerine dayanir.** `docs/traceability.md`'de belgelendigi gibi, Gorev 3
   servisi (`repo/traceability.go`) ML istemcisine hic referans vermez; tum
   entegrasyon testleri ML kapaliyken de gecer. Bu rapordaki ML sinirliliklari
   izlenebilirlik/geri cagirma dogrulugunu ETKILEMEZ.
7. **Anomali tespiti (opsiyonel ozellik) de bu sinirliliklara tabidir.** `VERIM_DUSUK`/
   `FIRE_YUKSEK` kurallarinin sigma esikleri sentetik veri uzerinden hesaplanan CV
   kalinti standart sapmalaridir (bkz. `docs/anomaly-integration.md`).

## 8. Gercek veriye gecis

Gercek isletme verisiyle yeniden egitim icin minimum gereksinimler:

- **Uretim:** her dis uretim emri icin gercek `et_kg`, tedarikci/uretici kimligi, et
  lotu alis/kullanim tarihleri (lot yasi icin), baharat/bagirsak sarfiyati, VE
  gerceklesen `delivered_qty`. Mevsimsellik ve tedarikci etkilerinin anlamli
  olcülebilmesi icin **en az 2 tam yillik, haftada bir uretim ritminde ~100+ kayit**
  (bu raporun kullandigi hacimle ayni buyuklukte) onerilir; rolling-origin CV'nin
  8 katiminin anlamli kalmasi icin bu asagi inilmemelidir.
- **Parcalama:** her kuzu icin irk, cinsiyet, karkas agirligi VE gerceklesen parca
  agirliklari (but, kol, sirt, kaburga, gerdan, kiyma, fire). **En az 150-200 kayit**
  (5-fold CV'nin her katmaninda >=30 test kaydi kalmasi icin) onerilir; irk basina en
  az 30-40 kayit olmazsa irk x agirlik etkilesimi guvenilir tahmin edilemez.
- **Ikisi icin de:** zaman damgali, duzenli araliklarla toplanan veri (rolling-origin
  CV'nin anlamli olmasi icin), ve mumkunse ML tahmini ile gerceklesen sonuc arasindaki
  sapmanin (bu raporun EKP/verim hata metrikleri gibi) SUREKLI izlenmesi -- boylece
  model zamanla (`train.train_models` yeniden calistirilarak) gercek veriyle
  guncellenebilir.

## 9. Hayvan girisi tahmini

`POST /predict/intake`, bir kuzunun karkasindan (veya canli agirligindan) yedi parcanin kg
**araligini** tahmin eder. Sozlesme ve hesap kurallari: `docs/hayvan-girisi-gorev-dosyasi.md`
Bolum 4.5 ve 6.1. Bu bolumdeki tum veriler sentetiktir; bolum 7'deki sinirliliklar burada da
gecerlidir.

Sayilari yeniden uretmek icin (`ml/` icinde):

```
python -m data.generate_intake     # veri
python -m train.train_intake       # modeller, 9.2'deki tablo
python -m train.intake_learning    # 9.3 ve 9.4'teki tablolar
```

### 9.1 Veri ureteci varsayimlari

`ml/data/generate_intake.py`, 400 hayvan, seed `20261209`. **Asagidaki sayilar olcum degil,
varsayimdir.**

| Degisken | Dagilim |
|---|---|
| Tedarikci | S1..S5, esit olasilik |
| Cinsiyet | male 0,5 / female 0,5 |
| Yas sinifi | young 0,7 / yearling 0,2 / adult 0,1 |
| Yaglilik | lean 0,3 / medium 0,5 / fat 0,2 |
| Canli agirlik, young | N(45, 6), 30-60 kg |
| Canli agirlik, yearling | N(55, 7), 40-75 kg |
| Canli agirlik, adult | N(65, 8), 45-90 kg |

Randiman = 0,48 + etkiler + N(0, 0,015):

| Etki | Deger |
|---|---|
| Yaglilik | lean -0,02 / medium 0 / fat +0,02 |
| Yas sinifi | young 0 / yearling +0,01 / adult +0,015 |
| Cinsiyet | male +0,005 / female -0,005 |
| Tedarikci | S1 +0,01 / S2 0 / S3 -0,01 / S4 +0,005 / S5 -0,005 |

Parca orani = temel oran + etkiler + N(0, 0,004); sonra toplam 1'e normalize edilir:

| | but | kol | sirt | kaburga | gerdan | kiyma | fire |
|---|---|---|---|---|---|---|---|
| Temel oran | 0,310 | 0,170 | 0,105 | 0,120 | 0,085 | 0,100 | 0,110 |
| lean | +0,010 | +0,010 | 0 | 0 | 0 | -0,010 | -0,010 |
| fat | -0,010 | -0,010 | 0 | 0 | 0 | +0,010 | +0,010 |
| yearling | -0,003 | 0 | 0 | +0,003 | 0 | 0 | 0 |
| adult | -0,005 | 0 | 0 | +0,005 | 0 | 0 | 0 |
| male | +0,005 | 0 | 0 | -0,005 | 0 | 0 | 0 |
| female | -0,005 | 0 | 0 | +0,005 | 0 | 0 | 0 |
| S1 | +0,005 | 0 | 0 | 0 | 0 | -0,005 | 0 |
| S3 | -0,005 | 0 | 0 | 0 | 0 | +0,005 | 0 |
| S4 | +0,003 | 0 | 0 | 0 | 0 | -0,003 | 0 |
| S5 | -0,003 | 0 | 0 | 0 | 0 | +0,003 | 0 |

### 9.2 Modeller, hata ve kapsama

- `intake_ridge`: karkas kg, cinsiyet, yas sinifi, yaglilik -> yedi parcanin orani (cok ciktili
  Ridge).
- `dressing_ridge`: canli kg ve ayni gozlemler -> randiman (Ridge).
- Tedarikci model girdisi DEGILDIR; etkisi yalnizca istekte gelen gecmisten ogrenilir (9.3).

Olcum 5-fold CV iledir. `q`, araligin yari genisligidir (split conformal, 0,80 kantili). Kapsama,
her katmanda **diger katmanlarin** hatalarindan hesaplanan `q` ile olculur; ayni hatalarla
olculseydi tanim geregi 0,80 cikardi. Hedef 0,80 +/- 0,05.

| Hedef (oran) | MAE | Sabit ortalamanin MAE'si | q | Kapsama |
|---|---|---|---|---|
| but | 0,0044 | 0,0084 | 0,0068 | 0,807 |
| kol | 0,0030 | 0,0071 | 0,0050 | 0,805 |
| sirt | 0,0030 | 0,0030 | 0,0050 | 0,802 |
| kaburga | 0,0031 | 0,0056 | 0,0049 | 0,802 |
| gerdan | 0,0031 | 0,0031 | 0,0051 | 0,800 |
| kiyma | 0,0043 | 0,0074 | 0,0068 | 0,800 |
| fire | 0,0032 | 0,0070 | 0,0052 | 0,792 |
| randiman | 0,0143 | 0,0195 | 0,0228 | 0,802 |

**Sirt ve gerdanda model sabit ortalamayi GECEMEZ.** Uretecte bu iki parcaya hicbir etki tanimli
degildir; ogrenilecek bir sey yoktur.

### 9.3 Tedarikci gecmisinden ogrenme

Egitimde kullanilmayan hayvanlarla olculdu (ayni uretec, seed `20261210`). Her satir 40 tekrar x 50
test hayvanidir; test hayvanlarinin gozlemleri bilinir. Yanlilik =
|ortalama tahmin - ortalama gercek|. Parca genisligi ve kapsamasi yedi parcanin ortalamasidir.

S1, ortalamadan sapan bir tedarikcidir (but +0,005, kiyma -0,005, randiman +0,01):

| Gecmis (n) | Parca genisligi | Parca kapsamasi | But kapsamasi | But yanliligi | Randiman genisligi | Randiman kapsamasi | Randiman yanliligi |
|---|---|---|---|---|---|---|---|
| 0 | 0,0111 | 0,778 | 0,66 | 0,0050 | 0,0456 | 0,789 | 0,0097 |
| 5 | 0,0111 | 0,791 | 0,78 | 0,0028 | 0,0456 | 0,816 | 0,0046 |
| 10 | 0,0109 | 0,792 | 0,83 | 0,0019 | 0,0447 | 0,815 | 0,0032 |
| 20 | 0,0109 | 0,803 | 0,85 | 0,0011 | 0,0453 | 0,827 | 0,0015 |

Kontrol olarak, hicbir etkisi olmayan S2'de gecmis tahmini bozmaz: n=0'dan n=20'ye but yanliligi
0,0001 -> 0,0002, parca kapsamasi 0,845 -> 0,812.

- **Gecmis tahminin ortasini duzeltir, araligi belirgin daraltmaz.** 20 kayitta but yanliligi
  yaklasik beste birine iner, ortalama genislik ise yalnizca %2 azalir.
- **Neden daralmiyor:** gecmis kayitlarinda cinsiyet, yas ve yaglilik yoktur. Tedarikcinin kendi
  hatasi bu etkileri de tasir ve cogu parcada `q`'dan buyuk cikar; aralik bu yuzden `q` ile
  sinirlanir (sinir olmasa genislerdi). Belirgin daralma icin gecmise gozlem alanlari eklenmelidir.

### 9.4 Aralik hangi durumda ne kadar genis

1000 ayrilmis hayvan, tum tedarikciler, gecmis yok:

| Mod | Gozlemler | Ortalama parca araligi | Parca kapsamasi |
|---|---|---|---|
| Kesilmis | biliniyor | 0,26 kg | 0,810 |
| Kesilmis | hepsi Bilmiyorum | 0,69 kg | 0,948 |
| Canli | biliniyor | 0,59 kg | 0,935 |
| Canli | hepsi Bilmiyorum | 1,48 kg | 0,997 |

**0,80 hedefi yalnizca karkas ve gozlemler biliniyorken tutar.** Diger durumlarda aralik gereginden
genistir: "Bilmiyorum" tum degerlerin en uc noktalarini alir, canli modda da karkas ve parca
belirsizlikleri en kotu durumda birlestirilir. Yanittaki `coverage = 0.80` bu durumlarda alt sinir
gibi okunmalidir.

### 9.5 Sinirliliklar

1. **Yeni ve ortalamadan sapan tedarikcide ilk tahminler fazla iyimserdir.** S1'de gecmis yokken but
   ve kiyma kapsamasi 0,66-0,67'dir; 5 kayitla 0,78-0,81'e cikar.
2. **Egitim araligi disindaki agirliklar guvenilmez.** Model 13,1-42,0 kg karkas ve 30,0-87,5 kg canli
   agirlikla egitildi. Bu araligin disinda en yakin sinirdaki oranlar kullanilir; sinirlama olmadan
   1000 kg karkasta kiyma orani negatif cikiyordu. Yanit bu durumu ayrica bildirmez.
3. **Kapsama, uretecin dagilimlari icin gecerlidir.** Gercek kesimlerde hem hata hem kapsama yeniden
   olculmelidir.

## 10. Hayvan girisi tahmini: dana

`POST /predict/intake`, `species = "beef"` ile on parcanin kg araligini doner. `carcass_kind`
`bone_in` (bos ise bu) veya `boneless` olabilir; kemiksizde `kemik_fire` her zaman `0.000`'dir.
Hesap ve aralik kurallari bolum 9 ile aynidir. **Tum veriler sentetiktir.**

Sayilari yeniden uretmek icin (`ml/` icinde):

```
python -m data.generate_intake_beef          # veri
python -m train.train_intake --species beef  # modeller, 10.2'deki tablo
```

### 10.1 Veri ureteci varsayimlari

`ml/data/generate_intake_beef.py`, 400 hayvan, seed `20261216`. Parca temel oranlari isletmenin gercek
parcalama hesabindan gelir (25.11.2026: 3887,18 kg kemiksiz, 5233 kg kemikli kesim). Hayvanlar arasi
dagilimlar ve cinsiyet/yas/yag/tedarikci etkileri olcum degil, varsayimdir.

Gercek parcalarin tahmin gruplarina dagilimi (varsayim; urunun `cut_type` alanindan degistirilir) ve kesimlerdeki pay:

| Grup | Gercek parcalar | Kemiksiz, ete orani | Kemikli, ete orani | Kemikli, karkasa orani |
|---|---|---|---|---|
| bonfile | Filet | 0,0146 | 0,0181 | 0,0151 |
| antrikot | Antrikot (Ribeye) | 0,0298 | 0,0394 | 0,0329 |
| roastbeef | Roastbeef, Falsches Roastbeef | 0,0340 | 0,0390 | 0,0325 |
| but | Oberschale, Unterschale, Semerrolle, Kugel, Hüfte, Tafelspitz, Bürgermeisterstück | 0,2242 | 0,2095 | 0,1749 |
| dos | Brust, Lappen | 0,1679 | 0,2257 | 0,1883 |
| kaburga | Hochrippe | 0,0570 | 0,0510 | 0,0425 |
| onkol | Schaufelstück, Dickerbug, Falsches Filet | 0,1154 | 0,0810 | 0,0676 |
| boyun | Hals | 0,0923 | 0,0675 | 0,0563 |
| kiymalik | Trimming, Wadenfleisch, Fett | 0,2648 | 0,2689 | 0,2244 |
| kemik_fire | kemik/kayip, "mit Knochen", Sehne | - | - | 0,1654 |

| Degisken | Dagilim |
|---|---|
| Tedarikci | S1..S5, esit olasilik |
| Cinsiyet | male 0,6 / female 0,4 |
| Yas sinifi | young 0,2 / yearling 0,5 / adult 0,3 |
| Yaglilik | lean 0,3 / medium 0,5 / fat 0,2 |
| Canli agirlik, young | N(340, 50), 250-450 kg |
| Canli agirlik, yearling | N(600, 90), 400-800 kg |
| Canli agirlik, adult | N(860, 140), 600-1200 kg |
| Randiman | 0,55 + etkiler + N(0, 0,017) |
| Kemik + fire payi (kemikli) | 0,1654 + etkiler + N(0, 0,008) |

Temel net et paylari iki kesimin et agirliklari toplanarak bulunur (toplam 1,0000; kemikli karkasta 0,8346
ile carpilir): `bonfile` 0,0164, `antrikot` 0,0349, `roastbeef` 0,0366, `but` 0,2164, `dos` 0,1985,
`kaburga` 0,0538, `onkol` 0,0972, `boyun` 0,0792, `kiymalik` 0,2670. Gurultu (`MEAT_SIGMA`) parca buyukluguyle orantilidir (0,0012-0,0045).

### 10.2 Modeller

- `intake_beef_ridge`: kemikli karkas -> on parcanin orani.
- `intake_beef_boneless_ridge`: kemiksiz karkas -> dokuz et parcasinin orani (ayni hayvanlar, hedef
  parcanin toplam ete orani).
- `dressing_beef_ridge`: canli kg -> randiman.

5-fold CV; `q` ve kapsama bolum 9.2'deki yontemle hesaplanir.

| Hedef (oran) | MAE, kemikli | q | Kapsama | MAE, kemiksiz | q | Kapsama |
|---|---|---|---|---|---|---|
| bonfile | 0,0008 | 0,0013 | 0,800 | 0,0009 | 0,0015 | 0,807 |
| antrikot | 0,0015 | 0,0023 | 0,802 | 0,0018 | 0,0029 | 0,807 |
| roastbeef | 0,0013 | 0,0021 | 0,802 | 0,0016 | 0,0026 | 0,797 |
| but | 0,0059 | 0,0090 | 0,800 | 0,0058 | 0,0089 | 0,802 |
| dos | 0,0024 | 0,0039 | 0,802 | 0,0022 | 0,0036 | 0,795 |
| kaburga | 0,0018 | 0,0030 | 0,805 | 0,0021 | 0,0036 | 0,805 |
| onkol | 0,0023 | 0,0038 | 0,792 | 0,0026 | 0,0042 | 0,805 |
| boyun | 0,0019 | 0,0030 | 0,800 | 0,0022 | 0,0038 | 0,812 |
| kiymalik | 0,0040 | 0,0065 | 0,797 | 0,0055 | 0,0086 | 0,807 |
| kemik_fire | 0,0078 | 0,0128 | 0,800 | - | - | - |

Randiman: MAE 0,0152 (sabit ortalama 0,0211), q 0,0234, kapsama 0,807.

Iyilesme, ureticide etki tanimli parcalardadir (but, dos, onkol, boyun, kiymalik, antrikot, kemik_fire). Etkisi
olmayan parcalarda (bonfile, roastbeef, kaburga) model sabit ortalama ile ayni duzeydedir.

### 10.3 Tedarikci gecmisinden ogrenme

Egitimde kullanilmayan hayvanlar (ayni uretec, seed `20261217`), ortalamadan sapan tedarikci S1; her satir
40 tekrar x 50 test hayvani, gozlemler biliniyor. Genislik ve ortalama kapsama tum parcalarin ortalamasidir.

| Gecmis (n) | Kemikli: parca kapsamasi | Kemik payi yanliligi | Kemiksiz: parca kapsamasi | But yanliligi | Randiman kapsamasi | Randiman yanliligi |
|---|---|---|---|---|---|---|
| 0 | 0,949 | 0,0080 | 0,974 | 0,0082 | 0,731 | 0,0103 |
| 5 | 0,949 | 0,0032 | 0,967 | 0,0039 | 0,771 | 0,0049 |
| 10 | 0,898 | 0,0025 | 0,903 | 0,0028 | 0,765 | 0,0035 |
| 20 | 0,896 | 0,0019 | 0,902 | 0,0018 | 0,798 | 0,0024 |

Parca araligi iki paydan olusur: hayvanlar arasi hata (`q`, 10.2) ve gercek kesimler arasi sapma
(`metadata.json` `real_cut_spread`: her et parcasinda iki gercek kesimin model tabanindan en buyuk sapmasi, ornegin
kemikli `dos` 0,0255, `onkol` 0,0152). Ikinci pay tedarikcinin n kapali kesimiyle `5/(n+5)` oraninda azalir; 10
kesimden sonra tedarikcinin kendi hatasi kullanilir. Ortalama aralik genisligi kemiklide 0,0236 -> 0,0166 (n=5) ->
0,0128 (n=10) -> 0,0119 (n=20). Kapsama 0,80'in ustunde cikar, cunku sentetik test hayvanlarinda kesimler arasi sapma yoktur.

Kemikli tahminde kemik payi sifir olan (kemiksiz) gecmis kayitlari atlanir; kemiksiz tahminde kemikli
kayitlar et parcalarina oranlanarak kullanilir. `supplier_history_used.cutting` kullanilan kayit sayisidir.

### 10.4 Sinirliliklar

1. **Egitim araligi disindaki agirliklar guvenilmez.** Model 130,6-677,5 kg karkas ve 250-1200 kg canli
   agirlikla egitildi. API 2000 kg karkasa kadar kabul eder; aralik disinda en yakin sinirdaki oranlar
   kullanilir. Secilen yas sinifi icin tipik araligin disindaki agirliklarda `warnings` alanina
   engelleyici olmayan bir uyari eklenir (ornek: `adult` icin 280 kg alti karkas).
2. **Oranlar yalniz iki toplu kesimden gelir.** Hayvan basina olcum yoktur; iki kesim bile gruplarda 5-6 puana
   kadar ayrisir (`dos`). Bu sapma araliga eklenir (10.3), ama yalniz iki kesimden olculdugu icin %80 kapsama gercek
   veride dogrulanmis degildir. Kemik payi tek kesimde bilindigi icin onun araligi yalniz sentetik hatadan gelir.
   Gercek kesimler birikince hata ve kapsama yeniden olculmelidir.
