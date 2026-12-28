# Panel hakkında bilgiler

## Temel kavramlar

- Lot: birlikte gelen veya birlikte üretilen malın kimliği. Bir lot başka lotlardan oluşabilir; sistem aradaki bağı saklar.
- Lot durumları: Aktif (satılabilir), Bloke (elle durdurulmuş, "Aç" ile açılır), Geri çağrıldı (satılamaz). Stoğu biten lot "Aktif" görünmeye devam eder; eldeki miktara bakılmalı.
- Stok elle yazılmaz, hareketlerin toplamıdır. Hareketler değiştirilemez ve silinemez.
- EKP: birim maliyet. VKP: satış fiyatı. SKT: son kullanma tarihi.
- Üretim maliyeti (Herstellkosten): hammadde + hizmet bedeli + üretici giderleri. Stok değeri budur.
- Tam maliyet (Selbstkosten): üretim maliyeti + genel giderler (nakliye, depo). Gerçek kâr buna göre bulunur.
- Verim: satılabilir kg ÷ giriş kg. Fire: satılamayan kayıp.
- Kâr oranı = kâr ÷ maliyet. Marj = kâr ÷ satış.
- Belge numaraları: AF alış fişi, HG hayvan alımı, KZ kuzu karkas lotu, DN dana karkas lotu, CUT parçalama, URT dış üretim, SUC sucuk lotu, SAT satış, SHP sevkiyat, YIS yeniden işleme emri, YIL yeniden işleme lotu, RCL geri çağırma. Numara boş bırakılırsa sistem verir.

## Sayfalar (sol menü)

- Menü dört başlığa ayrılır: Stok, Alış, Üretim, Satış ve Takip. Tahminler, Uyarılar, Raporlar ve Ayarlar menünün altındaki "Dahası" düğmesiyle açılır.
- Ürünler: ürün listesi, birim, satış fiyatı, raf ömrü.
- Lotlar: bütün lotlar; Blokla, Transfer, Fire işlemleri. Lot numarasına tıklayınca detay açılır.
- Stok Hareketleri: her giriş ve çıkış.
- Alışlar: alış fişleri ve elle alış girişi.
- Hayvan Alımı: karkas alımı, maliyet ve kâr tahmini.
- Fatura Okuma: fatura fotoğrafı veya PDF'inden alış fişi hazırlama.
- Dış Üretim: hammaddeyi üreticiye gönderme, mamulü alma, maliyeti kapatma.
- Parçalama: karkası parçalara ayırma, maliyeti dağıtma; Reçeteler de buradadır.
- Yeniden İşleme: eldeki lotlardan yeni ürün yapma.
- Satış/Sevkiyat: satış, sevkiyat, müşteri iadesi.
- İzlenebilirlik: bir lotun nereden geldiği (Geri İzleme) ve nereye gittiği (İleri İzleme).
- Geri Çağırma: etkilenen lotlar, müşteriler, arama takibi.
- Tahminler: beklenen ile gerçekleşenin karşılaştırması.
- Uyarılar: olağan dışı fire, verim, maliyet ve stok.
- Raporlar: Parti Kârlılığı, Verim Karşılaştırması, Üretim ve Tam Maliyet, Ay Sonu Stok Değerleme. CSV indir ve Yazdır düğmeleri vardır.
- Ayarlar: varsayılan maliyet dağıtım yöntemi, tartı toleransı, asistan ayarları.
- Her sayfada başlığın solundaki i düğmesi, o sayfadaki düğme ve sütunların ne işe yaradığını adım adım gösterir.
- Üstteki arama kutusu (Ctrl K) yalnızca sayfa adı arar. Lot aramak için Lotlar veya İzlenebilirlik kullanılır.

## İşler nasıl yapılır

- Fatura okutma: Fatura Okuma > dosyayı yükle (belgeyi Ayarlar'da seçili model okur) > seçili gelen tedarikçi ve ürünü kontrol et, boş olanı ve depoyu seç, rakamları belgeyle karşılaştır > "Onayla ve alış fişi oluştur". JPG, PNG, PDF; en fazla 15 MB; el yazısı okunmaz. Onaylanmadan hiçbir kayıt oluşmaz.
- Elle alış: Alışlar > Yeni Alış.
- Karkas alımı: Hayvan Alımı > Yeni Hayvan Alımı > kaydet (taslak açılır, kâr tahmini görünür) > mal gelince "Teslim al" ve depo seç. Alış fişi kendiliğinden oluşur, Alışlar'a ayrıca girilmez.
- Parçalama: teslim alınan fişte "Parçalama emri oluştur" veya Parçalama > Yeni Parçalama Emri > parçaların tartılan ağırlığını yaz > Kaydet > Kapat. "Otomatik fire" açıksa fire kendiliğinden hesaplanır. Parça lotları emir kapanınca stoğa girer.
- Maliyet dağıtımı: Ağırlığa göre (her kilo aynı), Satış değerine göre (varsayılan, pahalı parça daha çok taşır), Elle (kilo maliyeti yazılır; fark "Farkı yükle" ile bir parçaya verilir). Emir kapandıktan sonra değişmez.
- Dış üretim: Dış Üretim > Yeni Sipariş > hammaddeyi "Sevk Et" > giderleri ekle > "Teslim Al" (gelen adet ve fatura) > Kapat. Üretici giderleri teslim alınınca, genel giderler emir kapanınca kilitlenir. Hizmet faturası numarası olmadan kapanmaz.
- Yeni satış: Satış/Sevkiyat > Yeni Satış > müşteri, depo, ürün, lot, miktar, fiyat > "Satışı Oluştur".
- İade: satışın içinde "İade Al". Mal aynı lota satılabilir olarak döner; bozuksa ayrıca Lotlar'dan Fire girilir.
- Bozulan mal: Lotlar > Fire. Bekletilecek mal: Lotlar > Transfer, hedef Karantina Deposu. Şüpheli lotun tamamı: Lotlar > Blokla.
- Yeniden işleme: Yeniden İşleme > Yeni yeniden işleme > girdi lotları ve çıkan ürün. Maliyet kendiliğinden taşınır.
- Geri çağırma: İzlenebilirlik'te lotu aç > "Bu lottan geri çağırma başlat" > sebep yaz. Her müşteri "Onaylandı" olmadan kapatılamaz. Kapatmak lotları satışa açmaz.
- Uyarı kapatma: Uyarılar > "Okundu İşaretle". Uyarılar hiçbir işi durdurmaz.
- Asistanın hazırladığı kart: fire, bloklama, karantina veya uyarıyı okundu yapma. Karttaki bilgiler kontrol edilip Onayla'ya basılınca kaydedilir; Vazgeç'e basılırsa hiçbir şey olmaz. Onaylanan fire silinemez.
- Eski asistan konuşmaları: asistan penceresinin üstündeki saat simgesi. Konuşmaya tıklayınca kaldığı yerden devam edilir. Son 30 konuşma, yalnızca o tarayıcıda durur.
- Ay sonu: açık emirleri kapat, eksi stokları düzelt, imha edilen malı fire yaz, Raporlar > Ay Sonu Stok Değerleme'de "Tarih itibarıyla" kutusuna ayın son gününü yaz.

## Sık karşılaşılan durumlar

- "Stok yetersiz": seçilen lotta ve depoda o kadar mal yok; satış kaydedilmez.
- Parçalama emri kapanmıyor: parçaların toplamı girişi tutmuyor (varsayılan izin 0,050 kg) veya faturadaki tutar uyuşmazlığı için maliyet esası ve not girilmemiş.
- Hammadde sevk listesinde çıkmıyor: ürünün hammadde kategorisi seçilmemiş (Ürünler > Düzenle).
- Alım tahmini ile parçalama sonucundaki kâr farklı: tahmin Ürünler'deki satış fiyatını, parçalama reçetedeki fiyatı kullanır. İkisi birlikte güncellenmeli.
- Dana kesiminde "Yüksek fire" uyarısı: kural kuzu oranını beklediği için yanlış alarm olabilir; reçetedeki oranla karşılaştırılmalı.
- Telefondaki internetsiz satışlar bağlantı gelince sunucuya işlenir. Bloke lottan veya eksi stokla yapılanlar kaydedilir ama incelemeye düşer: Satış/Sevkiyat > "İhlalli".

## Panelde olmayanlar

- Son kullanma tarihi geçmiş malın satışı engellenmez ve uyarı verilmez.
- Müşteri, depo ve hayvan tedarikçisi ekleme ekranı yoktur.
- Stok hareketini ters kayıtla düzeltme düğmesi yoktur.
- Kullanıcı girişi ve yetki yoktur.
- Canlı hayvan girişi ekranı yoktur; yalnızca kesilmiş karkas girilir.
