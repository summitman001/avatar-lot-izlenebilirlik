// Sayfa rehberleri: başlığın solundaki "i" düğmesiyle açılır (PageGuide.tsx). Bir sayfanın düğmesi, sütunu veya kuralı
// değişince buradaki metni de güncelleyin. İlk eşleşen yol alınır: ayrıntı sayfaları ("/lotlar/*") listelerin altındadır.
import {
  IconAlertTriangle, IconBuildingFactory2, IconBuildingWarehouse, IconFileInvoice, IconMeat, IconPackage, IconRecycle, IconScale, IconShoppingCart,
  IconSlice, IconStack2, IconTruckDelivery, IconUsers,
} from '@tabler/icons-react'
import { Bars, Flow, Form, Press, Rows, Scan, Stages } from './GuideArt'
import {
  PanelAnimalIntake, PanelAnimalIntakeView, PanelCuttingDetail, PanelDashboard, PanelDetailCards,
  PanelOcrReview, PanelOcrReviewView, PanelProductionDetail, PanelReports, PanelSequence, PanelSettings,
  PanelTableAction, PanelTraceability,
} from './GuidePanelArt'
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
      {
        title: 'Panelde gezinme',
        art: <PanelDashboard />,
        lines: [
          ['Üst arama', 'Ctrl K ile arama kutusuna geçip sayfa adını yazın; Enter doğrudan açar.'],
          ['Kart ızgarası', 'İş akışı sırasına göre dizili kartlardan ilgili modüle tek tıkla geçersiniz.'],
          ['Sağ üst köşe', 'Zil ikonu açık kritik uyarı sayısını, nokta ise API bağlantı durumunu gösterir.'],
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
      {
        title: 'Panelde ürün ekleme ve süzme',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/urunler"
                rail="lots"
                eyebrow="Hammadde, mamul ve parçaların ana kaydı"
                title="Ürünler"
                primaryBtn="+ Yeni Ürün"
                primaryHit={680}
                chips={[
                  { label: 'Tümü', count: '18' },
                  { label: 'Parça', count: '6', dot: 'red', active: true },
                  { label: 'Mamul', count: '4' },
                ]}
                columns={[
                  { label: 'Kod', width: '24%' },
                  { label: 'Ad', width: '32%' },
                  { label: 'Tür', width: '20%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'KUZU-KOL' }, { text: 'Kuzu Kol' }, { text: 'Parça' }, { text: 'Aktif', status: 'green' }] },
                  { cells: [{ text: 'DANA-ET' }, { text: 'Dana Eti' }, { text: 'Hammadde' }, { text: 'Aktif', status: 'green' }], dim: true },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Ürün',
                  fields: [['Kod', 'KUZU-BUT'], ['Ad', 'Kuzu But'], ['Tür', 'Parça'], ['Birim', 'kg']],
                  submit: 'Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={2750}
                route="Güncellendi"
                routeTone="green"
                rail="lots"
                eyebrow="Hammadde, mamul ve parçaların ana kaydı"
                title="Ürünler"
                primaryBtn="+ Yeni Ürün"
                chips={[
                  { label: 'Tümü', count: '19' },
                  { label: 'Parça', count: '7', dot: 'red', active: true },
                  { label: 'Mamul', count: '4' },
                ]}
                columns={[
                  { label: 'Kod', width: '22%' },
                  { label: 'Ad', width: '28%' },
                  { label: 'Tür', width: '16%' },
                  { label: 'Durum', width: '18%' },
                  { label: '', width: '16%' },
                ]}
                rows={[
                  { cells: [{ text: 'KUZU-BUT' }, { text: 'Kuzu But' }, { text: 'Parça' }, { text: 'Aktif', status: 'green' }, { action: 'Düzenle' }], isNew: true },
                  { cells: [{ text: 'KUZU-KOL' }, { text: 'Kuzu Kol' }, { text: 'Parça' }, { text: 'Aktif', status: 'green' }, { action: 'Düzenle' }] },
                ]}
                toast={{ text: 'KUZU-BUT listeye eklendi (Parça: 6 → 7)', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Pencere kapanır, yeni ürün listede yeşil vurgulu satır olarak belirir.'],
          ['Sayılar güncellenir', 'İlgili tür çipindeki kayıt sayısı (6 → 7) otomatik artar.'],
          ['Satır işlemi', 'Her satırın sonundaki Düzenle düğmesi o ürünün bilgilerini günceller.'],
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
      {
        title: 'Panelde lot süzme ve işlem',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/lotlar"
                rail="lots"
                eyebrow="Her lotun kaynağı, eldeki miktarı ve durumu"
                title="Lotlar"
                chips={[
                  { label: 'Tümü', count: '24', active: true },
                  { label: 'Aktif', count: '19', dot: 'green' },
                  { label: 'Tutar uyuşmazlığı', count: '1', dot: 'red' },
                ]}
                columns={[
                  { label: 'Lot no', width: '30%' },
                  { label: 'Ürün', width: '22%' },
                  { label: 'Eldeki', right: true, width: '16%' },
                  { label: 'Durum', width: '16%' },
                  { label: '', width: '16%' },
                ]}
                rows={[
                  { cells: [{ text: 'KUZ-BUT-2026-001', link: true }, { text: 'Kuzu But' }, { text: '2,5 kg', right: true }, { text: 'Aktif', status: 'green' }, { action: 'Fire', actionTone: 'red', actionHit: 680 }], hot: true },
                  { cells: [{ text: 'KZ-2026-001', link: true }, { text: 'Bütün Kuzu' }, { text: '0,0 kg', right: true }, { text: 'Tüketildi', status: 'gray' }, { action: 'Hareket' }], alert: true },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Fire Girişi',
                  sub: 'KUZ-BUT-2026-001 · Eldeki 2,5 kg',
                  fields: [['Depo', 'Ana Depo'], ['Miktar (kg)', '0,5'], ['Sebep', 'Bozulma']],
                  submit: 'Fire Kaydet',
                  submitTone: 'red',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={2750}
                route="Stok Güncellendi"
                routeTone="red"
                rail="lots"
                eyebrow="Her lotun kaynağı, eldeki miktarı ve durumu"
                title="Lotlar"
                chips={[
                  { label: 'Tümü', count: '24', active: true },
                  { label: 'Aktif', count: '19', dot: 'green' },
                  { label: 'Tutar uyuşmazlığı', count: '1', dot: 'red' },
                ]}
                columns={[
                  { label: 'Lot no', width: '28%' },
                  { label: 'Ürün', width: '20%' },
                  { label: 'Eldeki', right: true, width: '24%' },
                  { label: 'Durum', width: '16%' },
                  { label: '', width: '12%' },
                ]}
                rows={[
                  { cells: [{ text: 'KUZ-BUT-2026-001', link: true }, { text: 'Kuzu But' }, { prevText: '2,5', text: '2,0 kg', right: true, tone: 'red' }, { text: 'Aktif', status: 'green' }, { action: 'Hareket' }], isNew: true },
                  { cells: [{ text: 'KZ-2026-001', link: true }, { text: 'Bütün Kuzu' }, { text: '0,0 kg', right: true }, { text: 'Tüketildi', status: 'gray' }, { action: 'Hareket' }], alert: true },
                ]}
                toast={{ text: '0,5 kg fire düşüldü (2,5 → 2,0 kg)', tone: 'red', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Fire Kaydet sonrası', 'Pencere kapanır ve lotun eldeki miktarı listede anında düşer (2,5 → 2,0 kg).'],
          ['Uyuşmazlık filtresi', 'Tutar uyuşmazlığı çipi, faturasıyla hesaplananı tutmayan lotları öne çıkarır.'],
          ['Değişmez kayıt', 'Fire kaydı silinemez; stok hareketi olarak geçmişe eklenir.'],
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
      {
        title: 'Panelde lot ayrıntısı',
        art: (
          <PanelSequence
            swapMs={1850}
            act1={
              <PanelDetailCards
                embedded
                route="/lotlar/KUZ-BUT-2026-001"
                rail="lots"
                eyebrow="Lotlar · Kuzu But (KUZU-BUT)"
                title="KUZ-BUT-2026-001"
                badges={[{ label: 'Aktif', tone: 'green' }]}
                secondaryBtn="Hareketler"
                primaryBtn="İzlenebilirlik"
                primaryHit={1050}
                leftTitle="Lot Özeti"
                leftItems={[
                  ['Eldeki Miktar', '2,500 kg'],
                  ['Birim Maliyet', '13,07 €/kg'],
                  ['Kaynak', 'CUT-2026-001'],
                ]}
                rightTitle="Depo Bakiyeleri"
                rightItems={[
                  ['WH-MAIN (Ana Depo)', '2,500 kg'],
                  ['Tedarikçi', 'Yayla Hayvancılık'],
                  ['SKT', '12.01.2027'],
                ]}
                columns={[
                  { label: 'Tarih', width: '28%' },
                  { label: 'Hareket', width: '36%' },
                  { label: 'Miktar', right: true, width: '36%' },
                ]}
                rows={[
                  { cells: [{ text: '26.12.2026' }, { text: 'Parçalama girişi' }, { text: '+6,600 kg', right: true, tone: 'green' }] },
                  { cells: [{ text: '28.12.2026' }, { text: 'Fire' }, { text: '−0,500 kg', right: true, tone: 'red' }] },
                ]}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={1950}
                route="→ /izlenebilirlik"
                routeTone="green"
                rail="trace"
                eyebrow="İzlenebilirlik · KUZ-BUT-2026-001"
                title="Soy Ağacı Açıldı"
                badges={[{ label: 'İleri + Geri İzleme', tone: 'green' }]}
                leftTitle="Nereden Geldi?"
                leftItems={[
                  ['Karkas Lotu', 'KZ-2026-001'],
                  ['Parçalama Emri', 'CUT-2026-001'],
                  ['Tedarikçi', 'Yayla Hayvancılık'],
                ]}
                rightTitle="Nereye Gitti?"
                rightItems={[
                  ['Market A', '3,600 kg'],
                  ['Stokta kalan', '2,500 kg'],
                  ['Fire', '0,500 kg', 'red'],
                ]}
                columns={[
                  { label: 'Kaynak', width: '32%' },
                  { label: 'Hedef', width: '32%' },
                  { label: 'Miktar', right: true, width: '36%' },
                ]}
                rows={[
                  { cells: [{ text: 'KZ-2026-001', link: true }, { text: 'KUZ-BUT-2026-001', link: true }, { text: '6,600 kg', right: true }], isNew: true },
                ]}
                toast={{ text: 'Lot izlenebilirlik ekranında açıldı', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Özet kartları', 'Sol kartta miktar ve maliyet, sağ kartta depo bakiyeleri ve tedarikçi bulunur.'],
          ['İzlenebilirlik geçişi', 'Düğmeye basınca bu lotun geldiği karkas ve gittiği müşteriler doğrudan açılır.'],
          ['Hareket geçmişi', 'Alttaki tabloda her giriş yeşil, her çıkış kırmızı ve eksi olarak sıralanır.'],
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
      {
        title: 'Panelde hareket süzme',
        art: (
          <PanelSequence
            swapMs={1800}
            act1={
              <PanelTableAction
                embedded
                route="/stok-hareketleri"
                rail="lots"
                eyebrow="Değiştirilemez stok defteri"
                title="Stok Hareketleri"
                badges={[{ label: 'Lot: KUZ-BUT-2026-001 ×' }]}
                chips={[
                  { label: 'Depo: Tümü', active: true },
                  { label: 'WH-MAIN' },
                  { label: 'WH-QUAR', hit: 950 },
                ]}
                columns={[
                  { label: 'Tarih', width: '20%' },
                  { label: 'Lot', width: '26%' },
                  { label: 'Depo', width: '16%' },
                  { label: 'Hareket', width: '20%' },
                  { label: 'Miktar', right: true, width: '18%' },
                ]}
                rows={[
                  { cells: [{ text: '28.12.2026' }, { text: 'KUZ-BUT-2026-001', link: true }, { text: 'WH-MAIN' }, { text: 'Fire' }, { text: '−0,500 kg', right: true, tone: 'red' }] },
                  { cells: [{ text: '27.12.2026' }, { text: 'KUZ-BUT-2026-001', link: true }, { text: 'WH-QUAR' }, { text: 'Transfer girişi' }, { text: '+1,000 kg', right: true, tone: 'green' }], hot: true },
                  { cells: [{ text: '26.12.2026' }, { text: 'KUZ-BUT-2026-001', link: true }, { text: 'WH-MAIN' }, { text: 'Parçalama girişi' }, { text: '+6,600 kg', right: true, tone: 'green' }] },
                ]}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={1900}
                route="Süzüldü: WH-QUAR"
                routeTone="green"
                rail="lots"
                eyebrow="Değiştirilemez stok defteri"
                title="Stok Hareketleri"
                badges={[{ label: 'Lot: KUZ-BUT-2026-001 ×' }]}
                chips={[
                  { label: 'Depo: Tümü' },
                  { label: 'WH-MAIN' },
                  { label: 'WH-QUAR', active: true },
                ]}
                columns={[
                  { label: 'Tarih', width: '20%' },
                  { label: 'Lot', width: '26%' },
                  { label: 'Depo', width: '16%' },
                  { label: 'Hareket', width: '20%' },
                  { label: 'Miktar', right: true, width: '18%' },
                ]}
                rows={[
                  { cells: [{ text: '27.12.2026' }, { text: 'KUZ-BUT-2026-001', link: true }, { text: 'WH-QUAR' }, { text: 'Transfer girişi' }, { text: '+1,000 kg', right: true, tone: 'green' }], isNew: true },
                ]}
                toast={{ text: 'Yalnızca WH-QUAR kayıtları gösteriliyor', tone: 'green', atMs: 360 }}
              />
            }
          />
        ),
        lines: [
          ['Anında süzme', 'Depo seçtiğinizde tablo yalnızca o depodaki giriş ve çıkış satırlarını bırakır.'],
          ['Etkin lot etiketi', 'Tek lota bakarken başlıkta çarpılı lot rozeti görünür; çarpıyla kaldırılır.'],
          ['Bağlantılı lotlar', 'Lot numarasına tıklamak doğrudan o lotun ayrıntı kartını açar.'],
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
      {
        title: 'Panelde alış fişi oluşturma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/alislar"
                rail="purchases"
                eyebrow="Tedarikçiden gelen hammadde ve malzeme belgeleri"
                title="Alışlar"
                primaryBtn="+ Yeni Alış"
                primaryHit={680}
                chips={[
                  { label: 'Tümü', count: '12', active: true },
                  { label: 'Tutar uyuşmazlığı', count: '1', dot: 'red' },
                ]}
                columns={[
                  { label: 'Belge No', width: '26%' },
                  { label: 'Tedarikçi', width: '30%' },
                  { label: 'Toplam', right: true, width: '20%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'PR-KZ-2026-001', link: true }, { text: 'Yayla Hayvancılık' }, { text: '287,50 €', right: true }, { text: 'Uyuşmazlık', status: 'red' }], alert: true },
                  { cells: [{ text: 'PR-ET-2026-001', link: true }, { text: 'Palandöken Et' }, { text: '970,00 €', right: true }, { text: 'Tamam', status: 'green' }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Alış Fişi',
                  fields: [['Ürün', 'Dana Eti'], ['Depo', 'Ana Depo'], ['Miktar', '100 kg'], ['Birim Fiyat', '9,70 €']],
                  submit: 'Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="→ /alislar/PR-ET-2026-002"
                routeTone="green"
                rail="purchases"
                eyebrow="Alışlar · Palandöken Et — 29.12.2026"
                title="PR-ET-2026-002"
                badges={[{ label: 'Oluşturuldu', tone: 'green' }]}
                leftTitle="Fiş Özeti"
                leftItems={[
                  ['Tedarikçi', 'Palandöken Et'],
                  ['Toplam Tutar', '970,00 €', 'green'],
                ]}
                rightTitle="Oluşan Lot"
                rightItems={[
                  ['Lot No', 'ET-2026-002'],
                  ['Depo', 'WH-MAIN (100 kg)', 'green'],
                ]}
                columns={[
                  { label: 'Ürün', width: '28%' },
                  { label: 'Lot', width: '28%' },
                  { label: 'Miktar', right: true, width: '20%' },
                  { label: 'Tutar', right: true, width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'Dana Eti' }, { text: 'ET-2026-002', link: true }, { text: '100 kg', right: true }, { text: '970,00 €', right: true, tone: 'green' }], isNew: true },
                ]}
                toast={{ text: 'Alış fişi ve ET-2026-002 oluşturuldu', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Sistem doğrudan açılan alış fişi sayfasına geçer ve yeni lotu stoğa alır.'],
          ['Lot bağlantısı', 'Oluşan ET-2026-002 lotuna basarak stok ve hareket ayrıntısını görebilirsiniz.'],
          ['Uyuşmazlık kontrolü', 'Beyan edilen tutar hesaplanandan farklıysa fiş kırmızı işaretlenir.'],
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
      {
        title: 'Panelde uyuşmazlık kontrolü',
        art: (
          <PanelSequence
            swapMs={1850}
            act1={
              <PanelDetailCards
                embedded
                route="/alislar/PR-KZ-2026-001"
                routeTone="red"
                rail="purchases"
                eyebrow="Alışlar · Yayla Hayvancılık — 24.12.2026"
                title="PR-KZ-2026-001"
                badges={[{ label: 'Tutar uyuşmazlığı', tone: 'red', filled: true }]}
                leftTitle="Belge Özeti"
                leftItems={[
                  ['Hesaplanan', '287,50 €'],
                  ['Beyan Edilen', '351,00 €', 'red'],
                ]}
                rightTitle="Oluşan Lotlar"
                rightItems={[
                  ['Lot No', 'KZ-2026-001'],
                  ['Fark', '+63,50 €', 'red'],
                ]}
                columns={[
                  { label: 'Ürün', width: '26%' },
                  { label: 'Lot', width: '26%' },
                  { label: 'Hesaplanan', right: true, width: '24%' },
                  { label: 'Beyan', right: true, width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'Bütün Kuzu' }, { text: 'KZ-2026-001', link: true, action: 'KZ-2026-001', actionHit: 1050 }, { text: '287,50 €', right: true }, { text: '351,00 €', right: true, tone: 'red' }], alert: true },
                ]}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={1950}
                route="→ /lotlar/KZ-2026-001"
                routeTone="red"
                rail="lots"
                eyebrow="Lotlar · Bütün Kuzu"
                title="KZ-2026-001"
                badges={[{ label: 'Tutar uyuşmazlığı', tone: 'red', filled: true }]}
                leftTitle="Lot Maliyeti"
                leftItems={[
                  ['Esas Birim Mal.', '11,50 €/kg'],
                  ['Hesaplanan', '287,50 €'],
                  ['Beyan Edilen', '351,00 €', 'red'],
                ]}
                rightTitle="Kullanım Kararı"
                rightItems={[
                  ['İlk Miktar', '25,000 kg'],
                  ['Karar Yeri', 'Parçalama emri'],
                ]}
                columns={[
                  { label: 'Alış Fişi', width: '36%' },
                  { label: 'Depo', width: '28%' },
                  { label: 'Maliyet Esası', right: true, width: '36%' },
                ]}
                rows={[
                  { cells: [{ text: 'PR-KZ-2026-001', link: true }, { text: 'WH-MAIN' }, { text: 'Hesaplanan (287,50 €)', right: true, tone: 'gold' }], isNew: true },
                ]}
                toast={{ text: 'Uyuşmazlık parçalama emrinde karara bağlanır', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Kırmızı vurgu', 'Hesaplanan ve beyan edilen tutar farklıysa satır ve rozet kırmızı görünür.'],
          ['Lota geçiş', 'KZ-2026-001 bağlantısına basınca lotun uyuşmazlık ve maliyet kartı açılır.'],
          ['Maliyet kararı', 'Hangi tutarın esas alınacağı ilgili parçalama emrinde seçilir.'],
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
      {
        title: 'Panelde hayvan alım fişi',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/hayvan-girisi"
                rail="purchases"
                eyebrow="Kesilmiş (karkas) alınan hayvanın tartı fişi"
                title="Hayvan Alımı"
                primaryBtn="+ Yeni Hayvan Alımı"
                primaryHit={680}
                columns={[
                  { label: 'Fiş No', width: '24%' },
                  { label: 'Tür', width: '16%' },
                  { label: 'Ağırlık', right: true, width: '18%' },
                  { label: 'Maliyet', right: true, width: '20%' },
                  { label: 'Durum', width: '22%' },
                ]}
                rows={[
                  { cells: [{ text: 'HG-2026-014', link: true }, { text: 'Kuzu' }, { text: '22,0 kg', right: true }, { text: '273,00 €', right: true }, { text: 'Taslak', status: 'gold' }], hot: true },
                  { cells: [{ text: 'HG-2026-013', link: true }, { text: 'Dana' }, { text: '185,0 kg', right: true }, { text: '1.850,00 €', right: true }, { text: 'Teslim alındı', status: 'green' }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Hayvan Alımı',
                  fields: [['Hayvan türü', 'Kuzu'], ['Karkas (kg)', '22,0'], ['Birim fiyat', '11,50 €/kg'], ['Nakliye', '20,00 €']],
                  submit: 'Kaydet',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelAnimalIntakeView
                embedded
                baseDelay={2750}
                intakeNo="HG-2026-015"
                route="→ /hayvan-girisi/HG-2026-015"
                toastText="Taslak fiş açıldı · Henüz stokta değil"
              />
            }
          />
        ),
        lines: [
          ['Kaydet sonrası', 'Pencere kapanır ve sistem doğrudan yeni açılan fişin detay sayfasına (HG-2026-015) gider.'],
          ['Taslak ve kâr tahmini', 'Fiş henüz stokta değildir; burada Maliyet Dökümü ve Parçalama Tahmini (+80 €) görünür.'],
          ['Stok girişi', 'Fişin sağ üstündeki Teslim al düğmesine basıldığında karkas stoğa girer.'],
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
      {
        title: 'Panelde teslim alma ve tahmin',
        art: <PanelAnimalIntake />,
        lines: [
          ['Maliyet Dökümü', 'Alış tutarı ile nakliye ve kesimhane ücretinin toplamı sol karttadır.'],
          ['Parçalama Tahmini', 'Beklenen parça kiloları ve tahmini brüt kâr sağ kartta çubuklarla gösterilir.'],
          ['Teslim al', 'Sağ üstteki düğmeye basıldığında karkas lotu stoğa girer ve alış fişi otomatik oluşur.'],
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
      {
        title: 'Panelde belge yükleme',
        art: (
          <PanelSequence
            swapMs={1850}
            act1={
              <PanelTableAction
                embedded
                route="/fatura-okuma"
                rail="purchases"
                eyebrow="Fatura ve irsaliyeden okunan öneriler"
                title="Fatura Okuma"
                primaryBtn="Fatura/İrsaliye Yükle"
                primaryHit={1050}
                columns={[
                  { label: 'Dosya Adı', width: '34%' },
                  { label: 'Güven', right: true, width: '16%' },
                  { label: 'Durum', width: '26%' },
                  { label: 'Oluşan Fiş', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'irsaliye-12.jpg', link: true }, { text: '%96', right: true, tone: 'green' }, { text: 'Onaylandı', status: 'green' }, { text: 'PR-ET-001', link: true }] },
                ]}
              />
            }
            act2={
              <PanelOcrReviewView
                embedded
                baseDelay={1950}
                route="→ /fatura-okuma/fatura-kasim.pdf"
                fileName="fatura-kasim.pdf"
              />
            }
          />
        ),
        lines: [
          ['Yükleme sonrası', 'Belge okunur ve sistem otomatik olarak iki sütunlu OCR kontrol ekranını açar.'],
          ['Öneri niteliğinde', 'Siz onaylamadan hiçbir alış fişi veya stok hareketi oluşmaz.'],
          ['Sarı kutular', 'Okuma güveni düşük alanlar sarı çerçeveyle vurgulanır; belgeye bakıp düzeltin.'],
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
      {
        title: 'Panelde OCR kontrolü ve onay',
        art: <PanelOcrReview />,
        lines: [
          ['İki sütunlu kontrol', 'Solda yüklediğiniz fatura, sağda okunan alanlar yan yana durur.'],
          ['Sarı çerçeve', 'Güven oranı düşük alan (ör. %64) sarı çerçeveyle vurgulanır; belgeye bakıp düzeltin.'],
          ['Tek adımda kayıt', 'Depo seçip sağ üstteki onay düğmesine basınca alış fişi ve lotlar oluşturulur.'],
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
      {
        title: 'Panelde sipariş açma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/dis-uretim"
                rail="production"
                eyebrow="Hammaddeyi dış üreticiye gönder, mamulü teslim al"
                title="Dış Üretim"
                primaryBtn="+ Yeni Sipariş"
                primaryHit={680}
                chips={[
                  { label: 'Tümü', count: '6', active: true },
                  { label: 'Sevk Edildi', count: '1', dot: 'gold' },
                  { label: 'Kapandı', count: '4', dot: 'green' },
                ]}
                columns={[
                  { label: 'Sipariş No', width: '26%' },
                  { label: 'Ürün', width: '30%' },
                  { label: 'Durum', width: '22%' },
                  { label: 'EKP', right: true, width: '22%' },
                ]}
                rows={[
                  { cells: [{ text: 'URT-2026-045', link: true }, { text: 'Narin Sucuk 1 kg' }, { text: 'Kapandı', status: 'green' }, { text: '18,16 €', right: true }] },
                  { cells: [{ text: 'URT-2026-046', link: true }, { text: 'Narin Sucuk 1 kg' }, { text: 'Sevk Edildi', status: 'gold' }, { text: '—', right: true }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Dış Üretim Siparişi',
                  fields: [['Mamul', 'Narin Sucuk 1 kg'], ['Dış Üretici', 'Anadolu Et A.Ş.'], ['Planlanan', '85 adet'], ['Hizmet', '5,50 €/ad']],
                  submit: 'Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="→ /dis-uretim/URT-2026-047"
                routeTone="green"
                rail="production"
                eyebrow="Dış Üretim · Narin Sucuk 1 kg"
                title="URT-2026-047"
                badges={[{ label: 'Taslak', tone: 'gold' }]}
                primaryBtn="Sevk Et"
                leftTitle="Sipariş Özeti"
                leftItems={[
                  ['Aşama', '1 / 4 · Taslak'],
                  ['Dış Üretici', 'Anadolu Et A.Ş.'],
                ]}
                rightTitle="Sıradaki Adım"
                rightItems={[
                  ['Hammadde Sevk', 'Lot ve kg seçin'],
                  ['Planlanan', '85 adet'],
                ]}
                columns={[
                  { label: 'Hammadde Lotu', width: '38%' },
                  { label: 'Kategori', width: '32%' },
                  { label: 'Miktar', right: true, width: '30%' },
                ]}
                rows={[
                  { cells: [{ text: 'ET-2026-001', link: true }, { text: 'Et' }, { text: 'Sevk bekleniyor', right: true, tone: 'gold' }], isNew: true },
                ]}
                toast={{ text: 'URT-2026-047 taslağı açıldı', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Sistem doğrudan yeni siparişin (URT-2026-047) Taslak ekranına yönlendirir.'],
          ['Sıradaki adım', 'Bu ekrandan hammadde lotlarını seçip dış üreticiye sevk edersiniz.'],
          ['EKP hesabı', 'Mamul teslim alınıp sipariş kapandığında birim maliyet kesinleşir.'],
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
      {
        title: 'Panelde aşamalar ve maliyet raporu',
        art: <PanelProductionDetail />,
        lines: [
          ['Aşama çubuğu', 'Üstteki 4 adımlı gösterge siparişin hangi aşamada olduğunu takip eder.'],
          ['Maliyet ve kâr', 'Alt kartlarda EKP (18,16 €), ML tahmini ve brüt marj (%27,07) yan yana çıkar.'],
          ['Kapatma', 'Hizmet faturası girildikten sonra Kapat’a basınca maliyet kesinleşir.'],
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
      {
        title: 'Panelde parçalama emri açma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/parcalama"
                rail="cutting"
                eyebrow="Karkası parçalara ayır, maliyeti parçalara dağıt"
                title="Parçalama"
                secondaryBtn="Reçeteler"
                primaryBtn="+ Yeni Emir"
                primaryHit={680}
                columns={[
                  { label: 'Emir No', width: '24%' },
                  { label: 'Giriş Lotu', width: '22%' },
                  { label: 'Giriş (kg)', right: true, width: '16%' },
                  { label: 'Durum', width: '20%' },
                  { label: 'Dağıtım', width: '18%' },
                ]}
                rows={[
                  { cells: [{ text: 'CUT-2026-001', link: true }, { text: 'KZ-2026-001', link: true }, { text: '25,000', right: true }, { text: 'Kapandı', status: 'green' }, { text: 'Değer' }] },
                  { cells: [{ text: 'CUT-2026-003', link: true }, { text: 'KZ-2026-003', link: true }, { text: '22,000', right: true }, { text: 'Denge yok', status: 'red' }, { text: 'Miktar' }], alert: true },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Parçalama Emri',
                  fields: [['Reçete', 'Kuzu'], ['Giriş Lotu', 'KZ-2026-014'], ['Ağırlık', '22,0 kg'], ['Dağıtım', 'Satış değeri']],
                  submit: 'Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="→ /parcalama/CUT-2026-014"
                routeTone="green"
                rail="cutting"
                eyebrow="Parçalama · Kuzu — KZ-2026-014"
                title="CUT-2026-014"
                badges={[{ label: 'Taslak', tone: 'gold' }]}
                primaryBtn="Kaydet"
                leftTitle="Giriş Karkas"
                leftItems={[
                  ['Giriş Lotu', 'KZ-2026-014'],
                  ['Toplam Ağırlık', '22,000 kg'],
                ]}
                rightTitle="Dağıtım Ayarı"
                rightItems={[
                  ['Yöntem', 'Satış değerine göre'],
                  ['Sıradaki Adım', 'Fiili tartıları girin'],
                ]}
                columns={[
                  { label: 'Parça', width: '38%' },
                  { label: 'Beklenen', right: true, width: '30%' },
                  { label: 'Fiili (kg)', right: true, width: '32%' },
                ]}
                rows={[
                  { cells: [{ text: 'Kuzu But' }, { text: '6,600 kg', right: true }, { text: 'Giriniz…', right: true, tone: 'gold' }], isNew: true },
                  { cells: [{ text: 'Kuzu Kol' }, { text: '3,960 kg', right: true }, { text: 'Giriniz…', right: true, tone: 'gold' }], isNew: true },
                ]}
                toast={{ text: 'CUT-2026-014 açıldı · Tartıları girin', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Emir ekranı (CUT-2026-014) otomatik açılır ve beklenen parça kilolarını hazırlar.'],
          ['Tartı girişi', 'Fiili ağırlıkları yazıp dengeyi sağladıktan sonra emri kapatabilirsiniz.'],
          ['Denge kontrolü', 'Giriş ile parça toplamı tutmayan emirler listede kırmızı uyarı verir.'],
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
      {
        title: 'Panelde reçete düzenleme',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/parcalama/receteler"
                rail="cutting"
                eyebrow="Parçalama · Parça oranları"
                title="Parçalama Reçeteleri"
                primaryBtn="+ Yeni Reçete"
                primaryHit={680}
                columns={[
                  { label: 'Parça', width: '32%' },
                  { label: 'Oran', right: true, width: '18%' },
                  { label: 'Ref. Fiyat', right: true, width: '28%' },
                  { label: 'Fire', width: '22%' },
                ]}
                rows={[
                  { cells: [{ text: 'Kuzu But' }, { text: '%30', right: true }, { text: '16,00 €/kg', right: true }, { text: 'Hayır' }] },
                  { cells: [{ text: 'Fire' }, { text: '%12', right: true }, { text: '0,00 €/kg', right: true }, { text: 'Evet', status: 'gray' }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Parçalama Reçetesi',
                  fields: [['Ad', 'Kuzu Standart'], ['Hayvan türü', 'Kuzu'], ['Oran toplamı', '%100'], ['Ref. fiyat', '16,00 €/kg']],
                  submit: 'Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={2750}
                route="Güncellendi"
                routeTone="green"
                rail="cutting"
                eyebrow="Parçalama · Parça oranları"
                title="Parçalama Reçeteleri"
                primaryBtn="+ Yeni Reçete"
                columns={[
                  { label: 'Kod / Ad', width: '34%' },
                  { label: 'Hayvan', width: '18%' },
                  { label: 'Parça Sayısı', right: true, width: '22%' },
                  { label: 'Durum', width: '26%' },
                ]}
                rows={[
                  { cells: [{ text: 'Kuzu Standart', link: true }, { text: 'Kuzu' }, { text: '7 parça', right: true }, { text: 'Hazır (%100)', status: 'green' }], isNew: true },
                  { cells: [{ text: 'Dana Standart', link: true }, { text: 'Dana' }, { text: '9 parça', right: true }, { text: 'Hazır (%100)', status: 'green' }] },
                ]}
                toast={{ text: 'Kuzu Standart reçetesi eklendi', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Yeni reçete listenin en üstünde yeşil vurgulu olarak eklenir.'],
          ['Oran toplamı', 'Satırlardaki beklenen oranlar toplamda %100 olacak şekilde kaydedilir.'],
          ['Emirlerde kullanım', 'Yeni açacağınız parçalama emirlerinde bu reçeteyi seçebilirsiniz.'],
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
      {
        title: 'Panelde tartı, denge ve kapatma',
        art: <PanelCuttingDetail />,
        lines: [
          ['Otomatik fire', 'Anahtarı açarsanız girişten diğer parçaları çıkarıp fireyi otomatik doldurur.'],
          ['Yeşil denge çubuğu', 'Fark tolerans içine (ör. 0,000 kg) indiğinde Kapat düğmesi açılır.'],
          ['Yöntem karşılaştırma', 'Tabloda değer ve miktar yöntemlerinin birim maliyetleri yan yana görünür.'],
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
      {
        title: 'Panelde yeniden işleme kaydı',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/yeniden-isleme"
                rail="cutting"
                eyebrow="Lotları tüketip yeni lot üret"
                title="Yeniden İşleme"
                primaryBtn="+ Yeni Kayıt"
                primaryHit={680}
                columns={[
                  { label: 'Emir', width: '20%' },
                  { label: 'Girdi lotları', width: '28%' },
                  { label: 'Çıktı lotu', width: '28%' },
                  { label: 'Birim mal.', right: true, width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'YNI-2026-004' }, { text: 'KUZ-KOL-001', link: true }, { text: 'KUZ-KIYMA-004', link: true }, { text: '13,65 €/kg', right: true }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Yeniden İşleme',
                  fields: [['Depo', 'Ana Depo'], ['Girdi', 'KUZ-KOL-001 · 4 kg'], ['Çıkan ürün', 'Kuzu Kıyma'], ['Miktar', '4 kg']],
                  submit: 'Kaydet',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={2750}
                route="Stok Güncellendi"
                routeTone="green"
                rail="cutting"
                eyebrow="Lotları tüketip yeni lot üret"
                title="Yeniden İşleme"
                primaryBtn="+ Yeni Kayıt"
                columns={[
                  { label: 'Emir', width: '20%' },
                  { label: 'Girdi lotları', width: '28%' },
                  { label: 'Çıktı lotu', width: '28%' },
                  { label: 'Birim mal.', right: true, width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'YNI-2026-005' }, { text: 'KUZ-KOL-001 (−4 kg)', link: true }, { text: 'KUZ-KIYMA-005 (+4 kg)', link: true }, { text: '13,65 €/kg', right: true, tone: 'green' }], isNew: true },
                  { cells: [{ text: 'YNI-2026-004' }, { text: 'KUZ-GRD-001', link: true }, { text: 'KUZ-KIYMA-004', link: true }, { text: '11,20 €/kg', right: true }] },
                ]}
                toast={{ text: 'KUZ-KIYMA-005 stoğa girdi', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Kaydet sonrası', 'Girdi lotu (−4 kg) stoktan düşer, yeni lot (+4 kg) listenin en üstünde belirir.'],
          ['Maliyet aktarımı', 'Kullanılan girdi lotlarının toplam maliyeti yeni üretilen lota otomatik geçer.'],
          ['İzlenebilirlik', 'Bağlantı korunduğu için yeni lotun kökeni geriye doğru izlenebilir.'],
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
      {
        title: 'Panelde satış oluşturma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/satis-sevkiyat"
                rail="sales"
                eyebrow="Kim aldı, ne satıldı, hangi lottan sevk edildi"
                title="Satış / Sevkiyat"
                primaryBtn="+ Yeni Satış"
                primaryHit={680}
                chips={[
                  { label: 'Tümü', count: '14', active: true },
                  { label: 'İhlalli', count: '1', dot: 'red' },
                ]}
                columns={[
                  { label: 'Sipariş No', width: '26%' },
                  { label: 'Müşteri', width: '28%' },
                  { label: 'Tutar', right: true, width: '22%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'SAT-2026-012', link: true }, { text: 'Market A' }, { text: '747,00 €', right: true }, { text: 'Tamam', status: 'green' }] },
                  { cells: [{ text: 'SAT-2026-011', link: true }, { text: 'Market B' }, { text: '622,50 €', right: true }, { text: 'İhlal var', status: 'red' }], alert: true },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Yeni Satış',
                  fields: [['Müşteri', 'Market A'], ['Depo', 'Ana Depo'], ['Lot', 'SUC-2026-048'], ['Miktar', '3 adet']],
                  submit: 'Satışı Oluştur',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="→ /satis-sevkiyat/SAT-2026-013"
                routeTone="green"
                rail="sales"
                eyebrow="Satış / Sevkiyat · Market A"
                title="SAT-2026-013"
                badges={[{ label: 'Sevk edildi', tone: 'green' }]}
                leftTitle="Sipariş Özeti"
                leftItems={[
                  ['Müşteri', 'Market A'],
                  ['Toplam', '74,70 €', 'green'],
                ]}
                rightTitle="Sevkiyat"
                rightItems={[
                  ['Sevkiyat No', 'SHP-2026-013'],
                  ['Depo', 'WH-MAIN (−3 adet)'],
                ]}
                columns={[
                  { label: 'Lot', width: '32%' },
                  { label: 'Ürün', width: '28%' },
                  { label: 'Miktar', right: true, width: '18%' },
                  { label: 'Tutar', right: true, width: '22%' },
                ]}
                rows={[
                  { cells: [{ text: 'SUC-2026-048', link: true }, { text: 'Narin Sucuk' }, { text: '3 adet', right: true }, { text: '74,70 €', right: true, tone: 'green' }], isNew: true },
                ]}
                toast={{ text: 'Satış ve SHP-2026-013 oluşturuldu', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Oluştur sonrası', 'Sistem doğrudan açılan satış detayına geçer ve sevkiyat numarasını (SHP-2026-013) bağlar.'],
          ['Lot güvenliği', 'Yalnızca aktif lotlar seçilebilir; stok yetersizse satış engellenir.'],
          ['İhlalli satışlar', 'Çevrimdışı uygulamadan sorunlu gelen satışlar listede kırmızı görünür.'],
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
      {
        title: 'Panelde iade alma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelDetailCards
                embedded
                route="/satis-sevkiyat/SAT-2026-012"
                rail="sales"
                eyebrow="Satış / Sevkiyat · Market A"
                title="SAT-2026-012"
                badges={[{ label: 'Sevk edildi', tone: 'green' }]}
                leftTitle="Sipariş Özeti"
                leftItems={[
                  ['Müşteri', 'Market A'],
                  ['Toplam Tutar', '747,00 €'],
                ]}
                rightTitle="İade Durumu"
                rightItems={[
                  ['Satılan', '30,000 adet'],
                  ['İade Alınan', '0,000 adet'],
                ]}
                columns={[
                  { label: 'Lot', width: '28%' },
                  { label: 'Ürün', width: '24%' },
                  { label: 'Miktar', right: true, width: '22%' },
                  { label: '', width: '26%' },
                ]}
                rows={[
                  { cells: [{ text: 'SUC-2026-045', link: true }, { text: 'Narin Sucuk' }, { text: '30 adet', right: true }, { action: 'İade Al', actionTone: 'gold', actionHit: 680 }], hot: true },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'İade Al',
                  sub: 'SUC-2026-045 · Satılan 30 adet',
                  fields: [['İade miktarı', '2'], ['Sebep', 'Ambalaj hasarı']],
                  single: true,
                  submit: 'İadeyi Kaydet',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="İade Kaydedildi"
                routeTone="green"
                rail="sales"
                eyebrow="Satış / Sevkiyat · Market A"
                title="SAT-2026-012"
                badges={[{ label: 'Kısmi iade', tone: 'gold' }]}
                leftTitle="Sipariş Özeti"
                leftItems={[
                  ['Müşteri', 'Market A'],
                  ['Toplam Tutar', '747,00 €'],
                ]}
                rightTitle="İade Durumu"
                rightItems={[
                  ['İade Alınan', '0 → 2 adet', 'green'],
                  ['Müşteride Kalan', '28,000 adet'],
                ]}
                columns={[
                  { label: 'Lot', width: '28%' },
                  { label: 'Ürün', width: '24%' },
                  { label: 'İade', right: true, width: '24%' },
                  { label: 'Stok', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'SUC-2026-045', link: true }, { text: 'Narin Sucuk' }, { prevText: '0', text: '2 ad', right: true, tone: 'green' }, { text: 'Lota döndü', status: 'green' }], isNew: true },
                ]}
                toast={{ text: '2 adet SUC-2026-045 lotuna geri eklendi', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['İadeyi Kaydet sonrası', 'Pencere kapanır, iade sayısı 0 → 2 olur ve miktar aynı lota geri girer.'],
          ['Hasarlı ürün uyarısı', 'İade alınan mal bozuksa Lotlar sayfasından Fire girmeyi unutmayın.'],
          ['İzlenebilirlik', 'Kayıt stok hareketi olarak geçmişe işlenir ve müşteride kalan miktar düşer.'],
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
      {
        title: 'Panelde soy ağacı ve izleme',
        art: <PanelTraceability />,
        lines: [
          ['Soy ağacı şeması', 'Üst kutuda kök lot ile ondan türeyen alt lotlar kademe kademe gösterilir.'],
          ['İki yönlü sekme', 'İleri İzleme müşterileri, Geri İzleme tedarikçi ve hammaddeleri listeler.'],
          ['Acil müdahale', 'Kırmızı düğme tek tıkla bu lot ve bağlı tüm lotlar için geri çağırma başlatır.'],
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
      {
        title: 'Panelde geri çağırma başlatma',
        art: (
          <PanelSequence
            swapMs={2650}
            act1={
              <PanelTableAction
                embedded
                route="/geri-cagirma"
                rail="trace"
                eyebrow="Bir lottan etkilenen tüm lotlar ve müşteriler"
                title="Geri Çağırma"
                primaryBtn="+ Yeni Geri Çağırma"
                primaryTone="red"
                primaryHit={680}
                columns={[
                  { label: 'No', width: '22%' },
                  { label: 'Kök Lot', width: '24%' },
                  { label: 'Durum', width: '18%' },
                  { label: 'Etk. Lot', right: true, width: '16%' },
                  { label: 'Bek. Müşt.', right: true, width: '20%' },
                ]}
                rows={[
                  { cells: [{ text: 'RCL-2026-001', link: true }, { text: 'KZ-2026-002', link: true }, { text: 'Kapalı', status: 'gray' }, { text: '4', right: true }, { text: '0', right: true }] },
                ]}
                modal={{
                  atMs: 1100,
                  title: 'Geri Çağırma Önizleme',
                  sub: 'ET-2026-001 · 2 lot bloke edilecek, 3 müşteri etkilenecek',
                  fields: [['Kök Lot', 'ET-2026-001'], ['Sebep', 'Soğuk zincir sapması']],
                  single: true,
                  submit: 'Onayla ve Başlat',
                  submitTone: 'red',
                  submitHit: 2150,
                }}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={2750}
                route="→ /geri-cagirma/RCL-2026-003"
                routeTone="red"
                rail="trace"
                eyebrow="Geri Çağırma · Kök lot: ET-2026-001"
                title="RCL-2026-003"
                badges={[{ label: 'Açık', tone: 'red', filled: true }]}
                secondaryBtn="CSV İndir"
                leftTitle="Bloke Lotlar (2)"
                leftItems={[
                  ['ET-2026-001', 'Bloke', 'red'],
                  ['SUC-2026-045', 'Bloke', 'red'],
                ]}
                rightTitle="Takip Özeti"
                rightItems={[
                  ['Bekleyen Müşteri', '3', 'red'],
                  ['Kalan Risk', '83,000 adet', 'red'],
                ]}
                columns={[
                  { label: 'Müşteri', width: '32%' },
                  { label: 'Lot', width: '28%' },
                  { label: 'Risk', right: true, width: '18%' },
                  { label: 'Durum', width: '22%' },
                ]}
                rows={[
                  { cells: [{ text: 'Market A' }, { text: 'SUC-2026-045', link: true }, { text: '30,0', right: true, tone: 'red' }, { text: 'Bekliyor', status: 'red' }], alert: true },
                  { cells: [{ text: 'Market B' }, { text: 'SUC-2026-045', link: true }, { text: '23,0', right: true, tone: 'red' }, { text: 'Bekliyor', status: 'red' }], alert: true },
                ]}
                toast={{ text: '2 lot bloke edildi, takip açıldı', tone: 'red', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Onayla ve Başlat sonrası', 'Sistem doğrudan takip ekranına (RCL-2026-003) geçer ve bağlı tüm lotları bloke eder.'],
          ['Müşteri listesi', 'Etkilenen tüm müşteriler ve kalan risk miktarları arama listesine eklenir.'],
          ['Etkilenmeyen lotlar', 'Bu kökten üretilmeyen diğer lotlar aktif kalmaya devam eder.'],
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
      {
        title: 'Panelde müşteri takibi ve kapatma',
        art: (
          <PanelSequence
            swapMs={1850}
            act1={
              <PanelDetailCards
                embedded
                route="/geri-cagirma/RCL-2026-002"
                routeTone="red"
                rail="trace"
                eyebrow="Geri Çağırma · Kök lot: ET-2026-001"
                title="RCL-2026-002"
                badges={[{ label: 'Açık', tone: 'red', filled: true }]}
                secondaryBtn="CSV İndir"
                primaryBtn="Kapat"
                primaryHit={1050}
                leftTitle="Etkilenen Lotlar (2)"
                leftItems={[
                  ['ET-2026-001', 'Bloke', 'red'],
                  ['SUC-2026-045', 'Bloke', 'red'],
                ]}
                rightTitle="Takip Özeti"
                rightItems={[
                  ['Onaylandı', '3 / 3', 'green'],
                  ['Kalan Risk', '0,000 adet', 'green'],
                ]}
                columns={[
                  { label: 'Müşteri', width: '30%' },
                  { label: 'Lot', width: '28%' },
                  { label: 'Risk', right: true, width: '18%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'Market A' }, { text: 'SUC-2026-045', link: true }, { text: '0,0', right: true }, { text: 'Onaylandı', status: 'green' }] },
                  { cells: [{ text: 'Market C' }, { text: 'SUC-2026-045', link: true }, { text: '0,0', right: true }, { text: 'Onaylandı', status: 'green' }] },
                ]}
              />
            }
            act2={
              <PanelDetailCards
                embedded
                baseDelay={1950}
                route="Kapalı"
                routeTone="gray"
                rail="trace"
                eyebrow="Geri Çağırma · Kök lot: ET-2026-001"
                title="RCL-2026-002"
                badges={[{ label: 'Kapalı', tone: 'gray' }]}
                secondaryBtn="CSV İndir"
                primaryBtn="Tekrar Aç"
                leftTitle="Etkilenen Lotlar (2)"
                leftItems={[
                  ['ET-2026-001', 'Bloke kalır', 'red'],
                  ['SUC-2026-045', 'Bloke kalır', 'red'],
                ]}
                rightTitle="Takip Özeti"
                rightItems={[
                  ['Durum', 'Kapalı'],
                  ['Tekrar Aç', 'Takibe geri döner'],
                ]}
                columns={[
                  { label: 'Müşteri', width: '30%' },
                  { label: 'Lot', width: '28%' },
                  { label: 'Risk', right: true, width: '18%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'Market A' }, { text: 'SUC-2026-045', link: true }, { text: '0,0', right: true }, { text: 'Onaylandı', status: 'green' }] },
                  { cells: [{ text: 'Market C' }, { text: 'SUC-2026-045', link: true }, { text: '0,0', right: true }, { text: 'Onaylandı', status: 'green' }] },
                ]}
                toast={{ text: 'Geri çağırma kapatıldı · Lotlar bloke kalır', tone: 'green', atMs: 380 }}
              />
            }
          />
        ),
        lines: [
          ['Kapat sonrası', 'Durum rozeti Kapalı olur ve üst düğme Tekrar Aç olarak değişir.'],
          ['Lot güvenliği', 'Takip kapansa bile bloke edilen lotlar satışa kapalı kalmaya devam eder.'],
          ['CSV iletişim listesi', 'Sağ üstten tüm aranacak müşterilerin telefon listesini indirebilirsiniz.'],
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
      {
        title: 'Panelde tahmin karşılaştırma',
        art: (
          <PanelSequence
            swapMs={1800}
            act1={
              <PanelTableAction
                embedded
                route="/tahminler"
                rail="home"
                eyebrow="Modeller sentetik veri ile eğitilmiştir"
                title="Tahminler"
                stats={[
                  { label: 'Gerçeği Girilmiş', value: '18' },
                  { label: 'MAE', value: '3,2 adet', tone: 'gold' },
                  { label: 'MAPE', value: '%4,1', tone: 'green' },
                ]}
                columns={[
                  { label: 'Emir No', width: '28%' },
                  { label: 'Tür', width: '20%' },
                  { label: 'Tahmin', right: true, width: '18%' },
                  { label: 'Gerçek', right: true, width: '18%' },
                  { label: 'Sapma', right: true, width: '16%' },
                ]}
                rows={[
                  { cells: [{ text: 'URT-2026-045', link: true }, { text: 'Dış üretim' }, { text: '84,49', right: true }, { text: '85,00', right: true }, { text: '+%0,6', right: true, tone: 'green' }] },
                  { cells: [{ text: '▸ CUT-2026-001', link: true }, { text: 'Parçalama' }, { text: '22,00 kg', right: true }, { text: '20,60 kg', right: true }, { text: '−%6,4', right: true, tone: 'gold' }], hot: true, hit: 980 },
                ]}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={1900}
                route="Açıldı: CUT-2026-001"
                routeTone="gold"
                rail="home"
                eyebrow="Parça bazlı tahmin vs gerçek farkları"
                title="Tahminler"
                columns={[
                  { label: 'Parça / Emir', width: '32%' },
                  { label: 'Beklenen', right: true, width: '22%' },
                  { label: 'Gerçek', right: true, width: '22%' },
                  { label: 'Fark (%)', right: true, width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: '▾ CUT-2026-001', link: true }, { text: '22,00 kg', right: true }, { text: '20,60 kg', right: true }, { text: '−%6,4', right: true, tone: 'gold' }], hot: true },
                  { cells: [{ text: 'Kuzu But' }, { text: '6,60 kg', right: true }, { text: '6,40 kg', right: true }, { text: '−%3,0', right: true, tone: 'green' }], isNew: true },
                  { cells: [{ text: 'Kuzu Kol' }, { text: '3,96 kg', right: true }, { text: '3,60 kg', right: true }, { text: '−%9,1', right: true, tone: 'gold' }], isNew: true },
                ]}
                toast={{ text: 'Parça bazında farklar açıldı', atMs: 360 }}
              />
            }
          />
        ),
        lines: [
          ['Satır genişletme', 'Parçalama satırındaki oka basınca her parçanın tahmin ve gerçek kilosu açılır.'],
          ['Özet kartları', 'Üstteki nokta-matris kartlar ortalama sapmayı (MAE ve MAPE) özetler.'],
          ['Renkli sapmalar', '%5 ve üzeri sarı, %15 ve üzeri kırmızı yazılarak dikkat çeker.'],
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
          ['Kaynak', 'Satıra basınca uyarının çıktığı kayıt açılır.'],
          ['Okundu İşaretle', 'İnceledikten sonra basın. İsterseniz not ekleyin.'],
          ['Durum', 'Sağ üstteki kutudan yalnızca açık uyarıları seçebilirsiniz.'],
        ],
      },
      {
        title: 'Panelde uyarı inceleme',
        art: (
          <PanelSequence
            swapMs={1800}
            act1={
              <PanelTableAction
                embedded
                route="/uyarilar"
                bellCount={2}
                rail="home"
                eyebrow="Sapmalar yalnızca bilgilendirir, işlemi durdurmaz"
                title="Uyarılar"
                chips={[
                  { label: 'Açık', count: '3', active: true },
                  { label: 'Kritik', count: '1', dot: 'red' },
                ]}
                columns={[
                  { label: 'Önem', width: '18%' },
                  { label: 'Kaynak', width: '24%' },
                  { label: 'Mesaj', width: '28%' },
                  { label: '', width: '30%' },
                ]}
                rows={[
                  { cells: [{ text: 'Kritik', status: 'red' }, { text: 'SAT-2026-011', link: true }, { text: 'Çevrimdışı ihlal' }, { action: 'Okundu İşaretle', actionHit: 950 }], alert: true },
                  { cells: [{ text: 'Uyarı', status: 'gold' }, { text: 'CUT-2026-014', link: true }, { text: 'Fire %18,2' }, { action: 'Okundu İşaretle' }] },
                ]}
              />
            }
            act2={
              <PanelTableAction
                embedded
                baseDelay={1900}
                route="Güncellendi"
                routeTone="green"
                bellCount={1}
                rail="home"
                eyebrow="Sapmalar yalnızca bilgilendirir, işlemi durdurmaz"
                title="Uyarılar"
                chips={[
                  { label: 'Açık', count: '2', active: true },
                  { label: 'Kritik', count: '0', dot: 'gray' },
                ]}
                columns={[
                  { label: 'Önem', width: '20%' },
                  { label: 'Kaynak', width: '28%' },
                  { label: 'Mesaj', width: '28%' },
                  { label: 'Durum', width: '24%' },
                ]}
                rows={[
                  { cells: [{ text: 'Kritik', status: 'gray' }, { text: 'SAT-2026-011', link: true }, { text: 'Çevrimdışı ihlal' }, { text: 'Okundu', status: 'green' }], isNew: true },
                  { cells: [{ text: 'Uyarı', status: 'gold' }, { text: 'CUT-2026-014', link: true }, { text: 'Fire %18,2' }, { text: 'Açık', status: 'gold' }] },
                ]}
                toast={{ text: 'Kritik uyarı kapatıldı (Açık: 3 → 2)', tone: 'green', atMs: 360 }}
              />
            }
          />
        ),
        lines: [
          ['Okundu İşaretle sonrası', 'Satır Okundu olur, üstteki zil sayısı (2 → 1) ve Açık çipi (3 → 2) düşer.'],
          ['Önem sıralaması', 'Önce kırmızı Kritik uyarıları inceleyip kaynak bağlantısından ilgili kayda gidin.'],
          ['Bilgi amaçlıdır', 'Uyarılar açıkken de üretim ve satış işlemleri durmaz.'],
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
      {
        title: 'Panelde rapor süzme ve indirme',
        art: <PanelReports />,
        lines: [
          ['Dört rapor sekmesi', 'Üst sekmelerden kârlılık, verim, dış üretim maliyeti ve stok değerlemeye geçin.'],
          ['Tarih ve tedarikçi', 'Sekmenin altındaki kutular tabloyu ve toplam kâr özetini günceller.'],
          ['Çıktı alma', 'Sağ üstteki Yazdır ve CSV indir düğmeleri açık olan raporu dışa aktarır.'],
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
      {
        title: 'Panelde ayarları kaydetme',
        art: <PanelSettings />,
        lines: [
          ['İki ayar kartı', 'Solda parçalama varsayılanları, sağda asistan ve OCR model seçimi bulunur.'],
          ['Gizli anahtar', 'OpenRouter anahtarı kaydedildikten sonra güvenlik için yeniden gösterilmez.'],
          ['Genel etki', 'Kaydet düğmesine basıldığında ayarlar tüm kullanıcılar için geçerli olur.'],
        ],
      },
    ],
  },
]
