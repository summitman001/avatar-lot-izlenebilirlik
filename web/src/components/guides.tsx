// Sayfa rehberleri: başlığın solundaki "i" düğmesiyle açılır (PageGuide.tsx). Bir sayfanın düğmesi, sütunu veya kuralı
// değişince buradaki metni de güncelleyin. İlk eşleşen yol alınır: ayrıntı sayfaları ("/lotlar/*") listelerin altındadır.
import {
  IconAlertTriangle, IconBuildingFactory2, IconBuildingWarehouse, IconFileInvoice, IconMeat, IconPackage, IconRecycle, IconScale, IconShoppingCart,
  IconSlice, IconStack2, IconTruckDelivery, IconUsers,
} from '@tabler/icons-react'
import { Bars, Flow, Form, Press, Rows, Scan, Stages } from './GuideArt'
import { type Step } from './StepGuide'

export const GUIDES: { path: string; name: string; steps: Step[] }[] = [
  {
    path: '/', name: 'Genel Bakış', steps: [
      {
        title: 'Bütün sayfalar burada',
        art: <Flow items={[[IconTruckDelivery, 'Alış'], [IconMeat, 'Parçalama'], [IconShoppingCart, 'Satış']]} />,
        lines: [
          ['Kartlar', 'Her kart bir sayfayı açar.'],
          ['Sıra', 'Birbirini izleyen işlerin kartları yan yanadır.'],
        ],
      },
      {
        title: 'Sayfayı hızlı bulun',
        art: <Form fields={[['Sayfa ara (Ctrl K)', 'Parçalama']]} />,
        lines: [
          ['Üstteki arama', 'Sayfa adı arar. Lot aramak için Lotlar sayfasını kullanın.'],
          ['Sol menü', 'En üstündeki düğme sayfa adlarını açar. Raporlar ve Ayarlar "Dahası" altındadır.'],
          ['Zil', 'Okunmamış kritik uyarıların sayısını gösterir, Uyarılar sayfasını açar.'],
        ],
      },
      {
        title: 'Takıldığınızda',
        art: <Press text="Lotlar" sub="Her sayfanın başlığında" buttons={['i', 'Asistan']} />,
        lines: [
          ['i düğmesi', 'Bulunduğunuz sayfayı böyle adım adım anlatır.'],
          ['Asistan', 'Sağ alttaki yuvarlak düğme. Aklınıza takılanı yazıp sorabilirsiniz.'],
        ],
      },
    ],
  },
  {
    path: '/urunler', name: 'Ürünler', steps: [
      {
        title: 'Ürün listeniz',
        art: <Rows rows={[['Bütün Kuzu', 'Hammadde'], ['Kuzu But', 'Parça'], ['Narin Sucuk 1 kg', 'Mamul']]} />,
        lines: [
          ['Ne işe yarar', 'Alış, üretim ve satışta seçtiğiniz ürünler bu listeden gelir.'],
          ['Tür düğmeleri', 'Listeyi hammadde, mamul, parça, yan ürün veya fire olarak süzer.'],
          ['Birim', 'Ürünün alış ve stok miktarı bununla tutulur: kg veya adet.'],
        ],
      },
      {
        title: 'Yeni ürün ekleyin',
        art: <Form fields={[['Kod', 'KUZU-BUT'], ['Ad', 'Kuzu But'], ['Tür', 'Parça'], ['Birim', 'kg']]} button="Oluştur" />,
        lines: [
          ['Hammadde kategorisi', 'Et, baharat, bağırsak gibi. Seçilmezse ürün dış üretime gönderilemez.'],
          ['Lot öneki', 'Yeni lot numarasının başındaki harfler. Boşsa kodun ilk parçası kullanılır.'],
        ],
      },
      {
        title: 'Var olan ürünü düzeltin',
        art: <Press text="Kuzu But" sub="KUZU-BUT, kg" buttons={['Düzenle']} />,
        lines: [
          ['Düzenle', 'Ad, tür, birim ve kategori gibi bilgileri değiştirir.'],
          ['Varsayılan satış fiyatı', 'Hayvan alımındaki kâr tahmini bu fiyatla hesaplanır. Düzenle penceresinde yer almaz.'],
        ],
      },
    ],
  },
  {
    path: '/lotlar', name: 'Lotlar', steps: [
      {
        title: 'Lot nedir?',
        art: <Flow items={[[IconTruckDelivery, 'Gelen mal'], [IconStack2, 'Lot'], [IconShoppingCart, 'Satış']]} />,
        lines: [
          ['Lot', 'Birlikte gelen veya birlikte üretilen malın kimlik numarası.'],
          ['Kök', 'O malın en başta hangi alıştan veya hayvandan geldiği.'],
        ],
      },
      {
        title: 'Listeyi okuyun',
        art: <Rows rows={[['KUZ-BUT-2026-001', 'Aktif', 'green'], ['KUZ-KIYMA-2026-001', 'Bloke', 'gold'], ['SUC-2026-045', 'Geri çağrıldı', 'red']]} />,
        lines: [
          ['Eldeki miktar', 'Şu an kalan. Altındaki "ilk" sayısı lotun başlangıç miktarıdır.'],
          ['Durum', 'Aktif lot satılabilir. Bloke ve geri çağrılmış lot satılamaz.'],
          ['Tutar uyuşmazlığı', 'Belgedeki tutarı, miktar × fiyat ile tutmayan lotları gösterir.'],
        ],
      },
      {
        title: 'Satırdaki düğmeler',
        art: <Press text="KUZ-BUT-2026-001" sub="Eldeki 2,5 kg" buttons={['Blokla', 'Transfer', 'Fire']} hit={2} tone="red" />,
        lines: [
          ['Blokla', 'Lotun tamamını satışa kapatır. "Aç" ile geri açılır.'],
          ['Transfer', 'Malı başka depoya taşır, örneğin karantinaya.'],
          ['Fire', 'Bozulan veya atılan miktarı stoktan düşer. Silinemez.'],
          ['Hareketler', 'Lotun bütün giriş ve çıkışlarını açar.'],
        ],
      },
      {
        title: 'Aradığınızı bulun',
        art: <Form fields={[['Lot no veya ürün ara', 'but']]} />,
        lines: [
          ['Arama kutusu', 'Lot numarası veya ürün adı yazın.'],
          ['Sütun başlığı', 'Başlığa basınca o sütunu süzebilirsiniz. Çoğu sayfadaki listede çalışır.'],
          ['Lot numarası', 'Basınca lotun bütün bilgilerini açar.'],
        ],
      },
    ],
  },
  {
    path: '/lotlar/*', name: 'Lot ayrıntısı', steps: [
      {
        title: 'Lotun kimlik kartı',
        art: <Rows rows={[['Eldeki Miktar', '2,5 kg'], ['Birim Maliyet', '13,07 €'], ['Kaynak', 'Parçalama']]} />,
        lines: [
          ['Lot Özeti', 'Ürün, eldeki miktar, maliyet, tedarikçi ve son kullanma tarihi.'],
          ['Depo Bakiyeleri', 'Malın hangi depoda ne kadar olduğu.'],
        ],
      },
      {
        title: 'Nereden geldi, nereye gitti?',
        art: <Flow items={[[IconScale, 'Hayvan alımı'], [IconSlice, 'Parçalama'], [IconUsers, 'Müşteri']]} />,
        lines: [
          ['Hayvan Kökeni', 'Lot bir hayvandan geldiyse alım fişi, tartısı ve maliyeti.'],
          ['Emirler', 'Bu lotu kullanan veya üreten parçalama ve dış üretim emirleri.'],
          ['İzlenebilirlik Özeti', 'Kaynak lotlar, bu lottan üretilenler ve alan müşteriler.'],
        ],
      },
      {
        title: 'Geçmişine bakın',
        art: <Rows rows={[['Parçalama girişi', '+6,6 kg', 'green'], ['Satış', '−3,6 kg', 'red'], ['Fire', '−0,5 kg', 'red']]} />,
        lines: [
          ['Hareketler', 'Sayfanın altında, lotun her giriş ve çıkışı tarihiyle yazar.'],
          ['Üstteki düğmeler', 'Lotu İzlenebilirlik ve Stok Hareketleri sayfalarında açar.'],
        ],
      },
    ],
  },
  {
    path: '/stok-hareketleri', name: 'Stok Hareketleri', steps: [
      {
        title: 'Stoğun defteri',
        art: <Rows rows={[['Alış girişi', '+22 kg', 'green'], ['Satış', '−3 kg', 'red'], ['Fire', '−0,5 kg', 'red']]} />,
        lines: [
          ['Miktar', 'Çıkışlar kırmızı ve eksi yazılır. Eldeki stok bu satırların toplamıdır.'],
          ['Değişmez', 'Satırlar silinemez ve düzeltilemez. Her işlem kendi satırını ekler.'],
        ],
      },
      {
        title: 'Bir satırı okuyun',
        art: <Rows rows={[['Hareket', 'Transfer girişi'], ['Depo', 'WH-QUAR'], ['Lot', 'KUZ-BUT-2026-001']]} hit={2} />,
        lines: [
          ['Hareket', 'Malın neden girdiği veya çıktığı: alış, satış, fire, transfer, parçalama.'],
          ['Belge', 'Satırı oluşturan işlemin türü.'],
          ['Lot', 'Numaraya basınca lotun sayfası açılır.'],
        ],
      },
      {
        title: 'Listeyi daraltın',
        art: <Press text="Stok Hareketleri" sub="Lot: KUZ-BUT-2026-001" buttons={['Hareket tipi', 'Depo']} />,
        lines: [
          ['Hareket tipi ve Depo', 'Sağ üstteki kutulardan seçin.'],
          ['Tek lot', 'Lotlar sayfasında "Hareketler"e basınca yalnız o lot gelir. Çarpı ile kaldırılır.'],
          ['Sınır', 'Listede en yeni 500 hareket görünür.'],
        ],
      },
    ],
  },
  {
    path: '/alislar', name: 'Alışlar', steps: [
      {
        title: 'Alınan malın belgeleri',
        art: <Flow items={[[IconFileInvoice, 'Fatura'], [IconTruckDelivery, 'Alış fişi'], [IconStack2, 'Lot']]} />,
        lines: [
          ['Alış fişi', 'Tedarikçiden gelen malın kaydı. Her satırı bir lot olarak stoğa girer.'],
          ['Satıra basın', 'Fişin içeriği ve oluşan lotlar açılır.'],
          ['Kendiliğinden gelenler', 'Hayvan Alımı ve Fatura Okuma kendi fişini oluşturur, buraya ayrıca girmeyin.'],
        ],
      },
      {
        title: 'Yeni alış girin',
        art: <Form fields={[['Ürün', 'Dana Eti'], ['Depo', 'Ana Depo'], ['Miktar', '100 kg'], ['Birim Fiyat', '9,70 €']]} button="Oluştur" />,
        lines: [
          ['Lot No', 'Ürünü seçince kendiliğinden önerilir.'],
          ['Belge No', 'Boş bırakırsanız sistem numara verir.'],
          ['Beyan Edilen Tutar', 'Faturada yazan tutar. Yazarsanız hesaplananla karşılaştırılır.'],
        ],
      },
      {
        title: 'Tutmayan faturaları görün',
        art: <Rows rows={[['Miktar × fiyat', '287,50 €'], ['Faturada yazan', '351,00 €'], ['Sonuç', 'Uyuşmazlık', 'red']]} />,
        lines: [
          ['Uyuşmazlıklı', 'Hesaplanan tutarı, faturada yazan tutarı tutmayan fişler.'],
          ['Ne yapmalı', 'Fişi açıp kırmızı satırı bulun ve faturayla karşılaştırın.'],
        ],
      },
    ],
  },
  {
    path: '/alislar/*', name: 'Alış fişi', steps: [
      {
        title: 'Fişte ne var?',
        art: <Rows rows={[['Dana Eti', '970,00 €'], ['Baharat', '48,00 €'], ['Toplam Tutar', '1.018,00 €']]} />,
        lines: [
          ['Satırlar', 'Gelen her ürünün miktarı, fiyatı ve tutarı.'],
          ['Kırmızı satır', 'Hesaplanan tutar belgede yazandan farklı. Doğrusuna faturadan bakın.'],
        ],
      },
      {
        title: 'Stoğa ne girdi?',
        art: <Flow items={[[IconTruckDelivery, 'Alış fişi'], [IconStack2, 'Lot'], [IconBuildingWarehouse, 'Depo']]} />,
        lines: [
          ['Oluşan Lotlar', 'Her lotun ilk miktarı, şimdi elde kalanı ve durumu. Numaraya basınca lot açılır.'],
          ['Stok Hareketleri', 'Malın depoya giriş kayıtları.'],
        ],
      },
    ],
  },
  {
    path: '/hayvan-girisi', name: 'Hayvan Alımı', steps: [
      {
        title: 'Kesilmiş hayvan alımı',
        art: <Flow items={[[IconScale, 'Alım fişi'], [IconStack2, 'Karkas lotu'], [IconSlice, 'Parçalama']]} />,
        lines: [
          ['Ne zaman', 'Kesilmiş hayvan (karkas) aldığınızda buradan girin.'],
          ['Alış fişi', 'Malı teslim alınca kendiliğinden oluşur. Alışlar sayfasına ayrıca girmeyin.'],
        ],
      },
      {
        title: 'Yeni fiş açın',
        art: <Form fields={[['Hayvan türü', 'Koyun'], ['Karkas ağırlığı', '22 kg'], ['Fiyat esası', '€/kg karkas'], ['Birim fiyat', '11,50 €']]} button="Kaydet" />,
        lines: [
          ['Fiyat esası', 'Fiyatın kilo başına mı, hayvan başına mı olduğu.'],
          ['Nakliye', 'Yazarsanız toplam maliyete eklenir.'],
          ['Faturadaki Lot No', 'Boş bırakırsanız numara otomatik verilir.'],
        ],
      },
      {
        title: 'Fişin durumu',
        art: <Stages items={['Taslak', 'Teslim alındı', 'Parçalama']} />,
        lines: [
          ['Taslak', 'Kayıtlı ama stokta değil. Kâr tahminine bu aşamada bakabilirsiniz.'],
          ['Teslim alındı', 'Karkas stoğa girdi, parçalamaya hazır.'],
          ['Satıra basın', 'Teslim alma ve parçalama düğmeleri fişin içindedir.'],
        ],
      },
    ],
  },
  {
    path: '/hayvan-girisi/*', name: 'Hayvan alım fişi', steps: [
      {
        title: 'Kaça mal oldu?',
        art: <Rows rows={[['Alış', '253,00 €'], ['Nakliye', '20,00 €'], ['Toplam maliyet', '273,00 €']]} />,
        lines: [
          ['Maliyet Dökümü', 'Alış, nakliye ve kesimhane ücretinin toplamı.'],
          ['Bağlantılar', 'Fişten oluşan lot, alış fişi ve parçalama emri.'],
          ['Yazdır', 'Fişin kâğıt çıktısını hazırlar.'],
        ],
      },
      {
        title: 'Kazandırır mı?',
        art: <Bars bars={[['Toplam maliyet', 77, '273 €'], ['Beklenen ciro', 100, '353 €'], ['Beklenen brüt kâr', 23, '80 €', 'green']]} />,
        lines: [
          ['Parçalama Tahmini', 'Karkastan çıkacak parçaları ve satış değerlerini tahmin eder.'],
          ['Satış fiyatı', 'Ürünler sayfasındaki varsayılan fiyatlar kullanılır.'],
          ['Dikkat', 'Tahmin örnek veriyle eğitilmiş bir modelden gelir, kesin değildir.'],
        ],
      },
      {
        title: 'Sıradaki adım',
        art: <Press text="HG-2026-014" sub="Taslak" buttons={['Düzenle', 'İptal', 'Teslim al']} hit={2} />,
        lines: [
          ['Teslim al', 'Depo seçersiniz, karkas stoğa girer ve alış fişi oluşur.'],
          ['Parçalama emri oluştur', 'Teslimden sonra çıkar, emri bu karkasla açar.'],
          ['İptal', 'Taslak fişi iptal eder. İptal edilen fiş tekrar açılamaz.'],
        ],
      },
    ],
  },
  {
    path: '/fatura-okuma', name: 'Fatura Okuma', steps: [
      {
        title: 'Faturayı sisteme okutun',
        art: <Scan rows={[['Fatura No', 'HY-0105'], ['Miktar', '100 kg'], ['Tutar', '970,00 €']]} />,
        lines: [
          ['Fatura/İrsaliye Yükle', 'Belgenin fotoğrafını (JPG, PNG) veya PDF dosyasını seçin. En fazla 15 MB. Belgeyi Ayarlar’da seçili yapay zeka modeli okur; dosya bunun için dış bir servise gider.'],
          ['Okunanlar', 'Yalnızca öneridir. Siz onaylamadan hiçbir kayıt oluşmaz.'],
          ['El yazısı', 'Okunmaz, basılı belge gerekir.'],
        ],
      },
      {
        title: 'Belgenin durumu',
        art: <Rows rows={[['fatura-kasim.pdf', 'Öneri bekliyor', 'gold'], ['irsaliye-12.jpg', 'Onaylandı', 'green']]} hit={0} />,
        lines: [
          ['Öneri bekliyor', 'Kontrol edip onaylamanızı bekliyor. Satıra basıp açın.'],
          ['Genel Güven', 'Belgenin ne kadar net okunduğu. Düşükse rakamlara daha dikkatli bakın.'],
          ['Oluşan Fiş', 'Onaydan sonra oluşan alış fişini açar.'],
        ],
      },
    ],
  },
  {
    path: '/fatura-okuma/*', name: 'Fatura onayı', steps: [
      {
        title: 'Belgeyle karşılaştırın',
        art: <Scan rows={[['Fatura No', '%96'], ['Miktar', '%91'], ['Tutar', '%64']]} />,
        lines: [
          ['Öneri yüzdesi', 'Kutunun yanındaki yüzde, o bilginin ne kadar net okunduğudur.'],
          ['Sarı çerçeve', 'Zor okunan kutu. Belgeye bakıp düzeltin.'],
        ],
      },
      {
        title: 'Eksikleri tamamlayın',
        art: <Form fields={[['Tedarikçi', 'Yayla Hayvancılık'], ['Ürün', 'Dana Eti'], ['Depo', 'Listeden seçin'], ['SKT', '15.01.2027']]} />,
        lines: [
          ['Tedarikçi ve Ürün', 'Kayıtlarınızda bulunursa seçili gelir, doğru mu diye bakın. Depoyu siz seçersiniz.'],
          ['+ Yeni tedarikçi, + Yeni ürün', 'Listede yoksa sayfadan çıkmadan ekleyin.'],
          ['miktar×fiyat ≠ tutar', 'Satırın hesabı tutmuyor. Rakamları belgeyle karşılaştırın.'],
        ],
      },
      {
        title: 'Onaylayın',
        art: <Flow items={[[IconFileInvoice, 'Belge'], [IconTruckDelivery, 'Alış fişi'], [IconStack2, 'Lotlar']]} />,
        lines: [
          ['Onayla ve alış fişi oluştur', 'Alış fişini ve lotları tek seferde kaydeder.'],
          ['Belgeyi sil', 'Onaylanmamış belgeyi kaldırır. Onaylanan belge silinemez.'],
        ],
      },
    ],
  },
  {
    path: '/dis-uretim', name: 'Dış Üretim', steps: [
      {
        title: 'Üreticiye yaptırılan işler',
        art: <Flow items={[[IconMeat, 'Hammadde'], [IconBuildingFactory2, 'Üretici'], [IconPackage, 'Mamul']]} />,
        lines: [
          ['Ne işe yarar', 'Eti üreticiye gönderip sucuk gibi mamul olarak geri aldığınız işleri tutar.'],
          ['Satıra basın', 'Gönderme, teslim alma ve kapatma siparişin içindedir.'],
        ],
      },
      {
        title: 'Yeni sipariş açın',
        art: <Form fields={[['Mamul', 'Narin Sucuk 1 kg'], ['Dış Üretici', 'Listeden seçin'], ['Planlanan Adet', '85'], ['Hizmet Birim Fiyatı', '5,50 €']]} button="Oluştur" />,
        lines: [
          ['Hizmet Birim Fiyatı', 'Üreticinin adet başına aldığı ücret. Giderleri kalem kalem yazacaksanız 0 bırakın.'],
          ['Satış Fiyatı / VKP', 'Yazarsanız sipariş sonunda kâr da hesaplanır.'],
        ],
      },
      {
        title: 'Siparişin aşamaları',
        art: <Stages items={['Taslak', 'Sevk Edildi', 'Teslim Alındı', 'Kapandı']} />,
        lines: [
          ['Sevk Edildi', 'Hammadde üreticinin deposunda.'],
          ['Teslim Alındı', 'Mamul stokta, maliyet hesaplandı.'],
          ['Kapandı', 'Fatura girildi, maliyet kesinleşti.'],
          ['EKP', 'Bir adet mamulün size maliyeti.'],
        ],
      },
    ],
  },
  {
    path: '/dis-uretim/*', name: 'Dış üretim siparişi', steps: [
      {
        title: '1. Hammaddeyi gönderin',
        art: <Form fields={[['Lot', 'ET-2026-001'], ['Miktar', '100 kg']]} button="Sevk Et" />,
        lines: [
          ['Sevk Et', 'Seçtiğiniz lotlar üreticinin deposuna geçer.'],
          ['Lot listede yoksa', 'Ürünün hammadde kategorisi seçilmemiştir. Ürünler sayfasından düzeltin.'],
        ],
      },
      {
        title: '2. Giderleri yazın',
        art: <Rows rows={[['Baharat', '120,00 €'], ['İşçilik', '347,50 €'], ['Nakliye', '60,00 €']]} />,
        lines: [
          ['Üretici Giderleri', 'Baharat, ambalaj, işçilik gibi. Ürün maliyetine girer, teslim alınca kilitlenir.'],
          ['Genel Giderler', 'Nakliye, depo gibi. Stok değerini değiştirmez, gerçek kârı gösterir. Sipariş kapanınca kilitlenir.'],
        ],
      },
      {
        title: '3. Mamulü teslim alın',
        art: <Form fields={[['Teslim Alınan Adet', '85'], ['Hizmet Fatura No', 'NS-0412']]} button="Teslim Al" />,
        lines: [
          ['Teslim Al', 'Gelen mal yeni bir lot olarak stoğa girer.'],
          ['SKT / MHD', 'Boş bırakırsanız ürünün raf ömründen hesaplanır.'],
          ['Tahmin ve gerçek', 'Beklenen adetle gelen adedi yan yana gösterir.'],
        ],
      },
      {
        title: '4. Siparişi kapatın',
        art: <Bars bars={[['Üretim maliyeti', 73, '18,16 €'], ['Tam maliyet', 76, '18,86 €'], ['Satış fiyatı', 100, '24,90 €', 'green']]} />,
        lines: [
          ['Kapat', 'Hizmet faturası numarası olmadan kapanmaz.'],
          ['Üretim maliyeti', 'Hammadde, hizmet ve üretici giderleri. Stok değeri budur.'],
          ['Tam maliyet', 'Genel giderler de eklenmiş hali. Net kâr buna göre bulunur.'],
        ],
      },
    ],
  },
  {
    path: '/parcalama', name: 'Parçalama', steps: [
      {
        title: 'Karkası parçalara ayırın',
        art: <Flow items={[[IconMeat, 'Karkas'], [IconSlice, 'Parçalama'], [IconStack2, 'Parça lotları']]} />,
        lines: [
          ['Ne işe yarar', 'Karkasın parçalarını stoğa alır ve maliyetini parçalara böler.'],
          ['Satıra basın', 'Tartı girişi ve kapatma emrin içindedir.'],
        ],
      },
      {
        title: 'Yeni emir açın',
        art: <Form fields={[['Reçete', 'Kuzu'], ['Giriş lotu', 'KZ-2026-014'], ['Ağırlık', '22 kg'], ['Dağıtım', 'Satış değerine göre']]} button="Oluştur" />,
        lines: [
          ['Reçete', 'Hangi parçanın ne oranda beklendiğini belirler.'],
          ['Dağıtım Yöntemi', 'Karkasın maliyeti parçalara ağırlığa göre, satış değerine göre veya elle bölünür.'],
          ['Maliyet Esası', 'Yalnızca alış belgesinde tutar uyuşmazlığı varsa seçin ve nedenini yazın.'],
        ],
      },
      {
        title: 'Listeyi okuyun',
        art: <Rows rows={[['CUT-2026-014', 'Taslak', 'gold'], ['CUT-2026-013', 'Kapandı', 'green']]} hit={0} />,
        lines: [
          ['Taslak', 'Parçalar henüz stokta değil.'],
          ['denge tutmuyor', 'Parçaların toplamı giriş ağırlığını tutmuyor, emir kapatılamaz.'],
          ['Reçeteler', 'Sağ üstteki düğme. Parça oranlarını oradan düzenlersiniz.'],
        ],
      },
    ],
  },
  {
    path: '/parcalama/receteler', name: 'Parçalama Reçeteleri', steps: [
      {
        title: 'Reçete nedir?',
        art: <Bars bars={[['But', 100, '%30'], ['Kol', 60, '%18'], ['Kaburga', 40, '%12'], ['Fire', 40, '%12', 'gray']]} />,
        lines: [
          ['Reçete', 'Bir hayvandan hangi parçanın ne oranda çıkacağının listesi.'],
          ['Nerede kullanılır', 'Parçalama emrindeki beklenen ağırlıklar buradan gelir.'],
        ],
      },
      {
        title: 'Reçete oluşturun',
        art: <Form fields={[['Parça', 'Kuzu But'], ['Beklenen oran', '%30'], ['Referans fiyat', '16,00 €/kg'], ['Hayvan türü', 'Kuzu']]} button="Oluştur" />,
        lines: [
          ['Beklenen oran', 'Bütün satırların toplamı %100 olmalı.'],
          ['Referans satış fiyatı', 'Maliyet satış değerine göre dağıtılırken kullanılır. Ürünler sayfasındaki fiyattan ayrıdır.'],
          ['Fire', 'İşaretlenen satır stoğa girmez ve maliyet almaz.'],
          ['Yan ürün', 'Satış değeri kadar maliyet alır, kalanı ana parçalara dağılır.'],
        ],
      },
    ],
  },
  {
    path: '/parcalama/*', name: 'Parçalama emri', steps: [
      {
        title: '1. Tartıları yazın',
        art: <Bars bars={[['But', 100, '6,6 kg'], ['Kol', 60, '3,96 kg'], ['Kaburga', 40, '2,64 kg'], ['Fire', 40, 'otomatik', 'gray']]} />,
        lines: [
          ['Fiili', 'Tartıda çıkan ağırlık. Hepsini yazıp Kaydet’e basın.'],
          ['Beklenen', 'Reçeteye göre çıkması gereken ağırlık.'],
          ['Otomatik fire', 'Girişten diğer parçaları çıkarıp fireyi kendisi yazar.'],
        ],
      },
      {
        title: '2. Sonucu kontrol edin',
        art: <Rows rows={[['Giriş', '22,000 kg'], ['Parçalar ve fire', '22,000 kg'], ['Fark', '0 kg', 'green']]} />,
        lines: [
          ['Ağırlık Dengesi', 'Parçaların toplamı girişi tutmalı. İzin verilen fark Ayarlar sayfasındadır.'],
          ['Parti Sonucu', 'Bu karkasın kârı, verimi ve satılabilir kilosunun maliyeti.'],
        ],
      },
      {
        title: '3. Maliyeti dağıtın',
        art: <Bars bars={[['But', 100, '14,56 €/kg'], ['Kol', 94, '13,65 €/kg'], ['Kaburga', 75, '10,92 €/kg']]} />,
        lines: [
          ['Dağıtım Önizlemesi', 'Her yöntemin parçalara ne kadar maliyet yazdığını yan yana gösterir.'],
          ['Dağıtım yöntemi', 'Emir taslakken değiştirilebilir.'],
          ['Farkı yükle', 'Elle dağıtımda açıkta kalan tutarı seçtiğiniz parçaya ekler.'],
        ],
      },
      {
        title: '4. Emri kapatın',
        art: <Press text="CUT-2026-014" sub="Denge tutuyor" buttons={['Kapat']} />,
        lines: [
          ['Kapat', 'Parça lotları stoğa girer. Ağırlık ve maliyet artık değişmez.'],
          ['Kapanmıyorsa', 'Nedenleri Emri Kapat kutusunda tek tek yazar.'],
        ],
      },
    ],
  },
  {
    path: '/yeniden-isleme', name: 'Yeniden İşleme', steps: [
      {
        title: 'Eldeki maldan yeni ürün',
        art: <Flow items={[[IconStack2, 'Eldeki lotlar'], [IconRecycle, 'İşleme'], [IconPackage, 'Yeni lot']]} />,
        lines: [
          ['Ne zaman', 'Eldeki bir malı başka ürüne çevirdiğinizde, örneğin kolu kıymaya.'],
          ['Ne olur', 'Kullanılan lotlar stoktan düşer, yeni ürün yeni lotla girer.'],
        ],
      },
      {
        title: 'Yeni kayıt girin',
        art: <Form fields={[['Depo', 'Ana Depo'], ['Girdi', 'Kuzu Kol, 4 kg'], ['Çıkan ürün', 'Kuzu Kıyma'], ['Miktar', '4 kg']]} button="Kaydet" />,
        lines: [
          ['Depo', 'Önce bunu seçin. Girdiler buradan düşer, çıkan ürün buraya girer.'],
          ['Girdi ekle', 'Birden çok lot kullandıysanız satır ekleyin.'],
          ['Maliyet', 'Girdilerin maliyeti yeni lota kendiliğinden geçer.'],
        ],
      },
    ],
  },
  {
    path: '/satis-sevkiyat', name: 'Satış / Sevkiyat', steps: [
      {
        title: 'Satışlarınız',
        art: <Flow items={[[IconStack2, 'Lot'], [IconShoppingCart, 'Satış'], [IconTruckDelivery, 'Sevkiyat']]} />,
        lines: [
          ['Ne işe yarar', 'Kime, hangi lottan, ne kadar sattığınızı tutar.'],
          ['Satıra basın', 'Satışın satırları, sevkiyatı ve iade düğmesi açılır.'],
        ],
      },
      {
        title: 'Yeni satış girin',
        art: <Form fields={[['Müşteri', 'Listeden seçin'], ['Depo', 'Ana Depo'], ['Lot', 'SUC-2026-048'], ['Miktar', '3 adet']]} button="Satışı Oluştur" />,
        lines: [
          ['Lot', 'Yalnızca aktif lotlar listelenir.'],
          ['Sevkiyat da oluştur', 'İşaretliyse sevkiyat kaydı da birlikte açılır.'],
          ['Stok yetmezse', 'Satış kaydedilmez, hangi lotta ne kadar kaldığı yazar.'],
        ],
      },
      {
        title: 'İhlalli satışlar',
        art: <Rows rows={[['SAT-2026-012', '410,00 €'], ['SAT-2026-011', 'İhlal', 'red']]} hit={1} />,
        lines: [
          ['İhlalli', 'Telefonda internet yokken bloke lottan veya stok yetmeden yapılan satışlar.'],
          ['Ne yapmalı', 'Satışı açın, kırmızı etikete bakıp malı ve stoğu kontrol edin.'],
        ],
      },
    ],
  },
  {
    path: '/satis-sevkiyat/*', name: 'Satış ayrıntısı', steps: [
      {
        title: 'Ne satıldı?',
        art: <Rows rows={[['SUC-2026-045', '30 adet'], ['Birim Fiyat', '24,90 €'], ['Toplam', '747,00 €']]} />,
        lines: [
          ['Satış Satırları', 'Hangi lottan ne kadar, kaça satıldığı.'],
          ['Sevkiyatlar', 'Satışa bağlı sevkiyat numaraları ve tarihleri.'],
          ['Kırmızı etiket', 'Bloke lottan veya stok yetmeden satılmış satır.'],
        ],
      },
      {
        title: 'İade alın',
        art: <Press text="SUC-2026-045" sub="Satılan 30 adet" buttons={['İade Al']} />,
        lines: [
          ['İade Al', 'Miktarı ve sebebi yazın. Mal aynı lota geri girer.'],
          ['Mal bozuksa', 'Ardından Lotlar sayfasından Fire girin, yoksa satılabilir görünür.'],
        ],
      },
    ],
  },
  {
    path: '/izlenebilirlik', name: 'İzlenebilirlik', steps: [
      {
        title: 'Lotu bulun',
        art: <Form fields={[['Lot ara', 'ET-2026-001']]} />,
        lines: [
          ['Lot ara', 'Lot numarası veya ürün adı yazın, listeden seçin.'],
          ['Aramaya dön', 'Başka bir lota bakmak için.'],
        ],
      },
      {
        title: 'Geriye ve ileriye bakın',
        art: <Flow items={[[IconTruckDelivery, 'Tedarikçi'], [IconStack2, 'Lot'], [IconUsers, 'Müşteri']]} />,
        lines: [
          ['Geri İzleme', 'Lotun nereden geldiği: tedarikçi, fatura ve kullanılan hammaddeler.'],
          ['İleri İzleme', 'Lotun nereye gittiği: ondan üretilen lotlar ve alan müşteriler.'],
          ['Şema', 'Üstteki kutulara basarak bağlı lotlara geçersiniz.'],
        ],
      },
      {
        title: 'Sorunlu mal çıkarsa',
        art: <Press text="ET-2026-001" sub="Dana Eti" buttons={['Bu lottan geri çağırma başlat']} tone="red" />,
        lines: [
          ['Geri çağırma başlat', 'Bu lotu ve ondan üretilen bütün lotları satışa kapatır, aranacak müşterileri listeler.'],
          ['Sebep', 'Yazmanız zorunludur.'],
        ],
      },
    ],
  },
  {
    path: '/geri-cagirma', name: 'Geri Çağırma', steps: [
      {
        title: 'Sorunlu malı toplayın',
        art: <Flow items={[[IconAlertTriangle, 'Sorunlu lot'], [IconStack2, 'Etkilenen lotlar'], [IconUsers, 'Müşteriler']]} />,
        lines: [
          ['Ne işe yarar', 'Sorunlu lottan üretilen her şeyi ve bunları alan müşterileri bulur.'],
          ['Ne olur', 'Etkilenen bütün lotlar satışa kapanır.'],
        ],
      },
      {
        title: 'Yeni geri çağırma',
        art: <Press text="ET-2026-001" sub="1 lot bloke edilecek, 3 müşteri etkilenecek" buttons={['Vazgeç', 'Onayla ve Başlat']} hit={1} tone="red" />,
        lines: [
          ['Önizleme', 'Başlatmadan önce kaç lotun ve hangi müşterilerin etkileneceğini gösterir.'],
          ['Onayla ve Başlat', 'Lotları satışa kapatır ve müşteri takip listesini açar.'],
        ],
      },
      {
        title: 'Takip edin',
        art: <Rows rows={[['RCL-2026-002', 'Açık', 'red'], ['RCL-2026-001', 'Kapalı', 'gray']]} hit={0} />,
        lines: [
          ['Bekleyen Müşteri', 'Henüz "Onaylandı" yapılmamış müşteri sayısı.'],
          ['Satıra basın', 'Müşterilerin telefonları ve arama durumu açılır.'],
        ],
      },
    ],
  },
  {
    path: '/geri-cagirma/*', name: 'Geri çağırma takibi', steps: [
      {
        title: 'Müşterileri arayın',
        art: <Rows rows={[['Market A', 'Onaylandı', 'green'], ['Market B', 'İletişime geçildi', 'gold'], ['Market C', 'Bekliyor', 'red']]} />,
        lines: [
          ['Durum', 'Her görüşmeden sonra müşterinin satırından seçin.'],
          ['Kalan Risk', 'Müşteriye giden maldan henüz geri gelmeyen miktar.'],
          ['İletişim Listesi (CSV)', 'Aranacak müşterileri Excel’de açılan bir dosya olarak indirir.'],
        ],
      },
      {
        title: 'Malın gittiği son yer',
        art: <Flow items={[[IconStack2, 'Siz'], [IconUsers, 'Market'], [IconShoppingCart, 'Marketin alıcısı']]} />,
        lines: [
          ['Etkilenen Lotlar', 'Sizde kalan stok da burada yazar.'],
          ['İkinci Kademe', 'Marketin malı kime dağıttığı. Öğrendiğinizde kaydedin.'],
        ],
      },
      {
        title: 'Geri çağırmayı kapatın',
        art: <Press text="RCL-2026-002" sub="Bütün müşteriler onaylandı" buttons={['Kapat']} />,
        lines: [
          ['Kapat', 'Her müşteri "Onaylandı" olmadan kapanmaz.'],
          ['Lotlar', 'Kapatmak lotları yeniden satışa açmaz.'],
          ['Tekrar Aç', 'Kapatılan kaydı takibe geri alır.'],
        ],
      },
    ],
  },
  {
    path: '/tahminler', name: 'Tahminler', steps: [
      {
        title: 'Tahmin ne kadar tuttu?',
        art: <Bars bars={[['Tahmin', 100, '85 adet'], ['Gerçek', 92, '78 adet', 'gold']]} />,
        lines: [
          ['Bu sayfa', 'Sistemin tahminiyle gerçekte çıkanı karşılaştırır. Yalnızca bakmak içindir.'],
          ['Sapma', 'Aradaki fark. %5 ve üstü sarı, %15 ve üstü kırmızı yazılır.'],
          ['Dikkat', 'Tahminler örnek veriyle eğitilmiş modellerden gelir.'],
        ],
      },
      {
        title: 'Üstteki sayılar',
        art: <Rows rows={[['Gerçeği Girilmiş', '18'], ['MAE', '3,2 adet'], ['MAPE', '%4,1']]} />,
        lines: [
          ['MAE', 'Tahminlerin ortalama kaç adet veya kg şaştığı.'],
          ['MAPE', 'Aynı şaşmanın yüzdesi. Küçük olması iyidir.'],
          ['Ok işareti', 'Parçalama satırına basınca parça parça fark açılır.'],
        ],
      },
    ],
  },
  {
    path: '/uyarilar', name: 'Uyarılar', steps: [
      {
        title: 'Olağan dışı durumlar',
        art: <Rows rows={[['Çevrimdışı eksi stok', 'Kritik', 'red'], ['Yüksek fire', 'Uyarı', 'gold'], ['Maliyet artışı', 'Bilgi', 'gray']]} />,
        lines: [
          ['Ne işe yarar', 'Beklenenden sapan fire, verim, maliyet ve stoğu haber verir.'],
          ['Önem', 'Önce kritik olanlara bakın.'],
          ['İşi durdurmaz', 'Uyarı varken de üretim ve satış devam eder.'],
        ],
      },
      {
        title: 'Bakın ve kapatın',
        art: <Press text="Yüksek fire" sub="Parçalama, CUT-2026-014" buttons={['Okundu İşaretle']} />,
        lines: [
          ['Kaynak', 'Numaraya basınca uyarının çıktığı kayıt açılır.'],
          ['Okundu İşaretle', 'İnceledikten sonra basın. İsterseniz not ekleyin.'],
          ['Durum', 'Sağ üstteki kutudan yalnızca açık uyarıları seçebilirsiniz.'],
        ],
      },
    ],
  },
  {
    path: '/raporlar', name: 'Raporlar', steps: [
      {
        title: 'Dört rapor',
        art: <Bars bars={[['CUT-2026-012', 100, '42,10 €', 'green'], ['CUT-2026-013', 68, '28,50 €', 'green'], ['CUT-2026-014', 25, '10,40 €', 'green']]} />,
        lines: [
          ['Parti Kârlılığı', 'Kapanmış her parçalamanın kârı.'],
          ['Verim Karşılaştırması', 'Partilerin verimi ve ortalamadan farkı.'],
          ['Üretim ve Tam Maliyet', 'Dış üretimin paket başına maliyeti.'],
          ['Ay Sonu Stok Değerleme', 'Eldeki malın maliyet değeri.'],
        ],
      },
      {
        title: 'Süzün ve çıktı alın',
        art: <Press text="Parti Kârlılığı" sub="01.12.2026 – 31.12.2026" buttons={['Yazdır', 'CSV indir']} hit={1} />,
        lines: [
          ['Tarih ve tedarikçi', 'Raporun üstündeki kutulardan seçin.'],
          ['CSV indir', 'Tabloyu Excel’de açılan bir dosya olarak indirir.'],
          ['Yazdır', 'Açık olan raporu kâğıda veya PDF’e basar.'],
        ],
      },
      {
        title: 'Ay sonu stok değeri',
        art: <Form fields={[['Tarih itibarıyla', '31.12.2026']]} />,
        lines: [
          ['Tarih itibarıyla', 'Ayın son gününü yazın. Boşsa bugünkü stok gelir.'],
          ['Önce', 'Açık emirleri kapatın ve atılan malı fire girin, yoksa değer yanlış çıkar.'],
        ],
      },
    ],
  },
  {
    path: '/ayarlar', name: 'Ayarlar', steps: [
      {
        title: 'Parçalama ayarları',
        art: <Form fields={[['Maliyet dağıtımı', 'Satış değerine göre'], ['Tolerans', '0,050 kg']]} button="Kaydet" />,
        lines: [
          ['Dağıtım yöntemi', 'Yeni parçalama emrinde seçili gelir. Emrin içinden değiştirilebilir.'],
          ['Tolerans', 'Giriş ile parçaların toplamı arasında izin verilen fark.'],
          ['Herkes için', 'Buradaki ayarlar paneli kullanan herkeste geçerlidir.'],
        ],
      },
      {
        title: 'Asistan ayarları',
        art: <Form fields={[['API anahtarı', 'sk-or-••••••'], ['Model', 'Listeden seçin']]} button="Kaydet" />,
        lines: [
          ['API anahtarı', 'OpenRouter sitesinden alınır. Kaydedildikten sonra bir daha gösterilmez.'],
          ['Model', 'Yanıtları yazan yapay zekâ. Sorunuza göre okunan kayıtlar ona gönderilir.'],
        ],
      },
    ],
  },
]
