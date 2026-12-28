# Sohbet asistanı

Panelin sağ altındaki yuvarlak düğme. Panelin nasıl kullanıldığını anlatır, kayıtlara bakıp yanıt verir, bazı işlemleri
onaya hazırlar. Yanıtlar OpenRouter üzerinden seçilen modelden gelir.

## Kimlik nerede?

Modelin hafızası yoktur: her soruda sunucu önce talimatı, sonra sohbeti gönderir. Talimat iki dosyadır
(`backend/internal/assistant/`):

| Dosya | İçeriği | Ne zaman değişir |
|---|---|---|
| `kimlik.md` | Kim olduğu, işi, konuşma biçimi, yapmayacakları | Davranışı beğenilmeyince |
| `bilgi.md` | Sayfalar, işlerin adımları, sık durumlar, panelde olmayanlar | Panelde bir ekran veya kural değişince |

Dosyalar programın içine gömülüdür (`go:embed`): değişiklikten sonra API yeniden derlenip başlatılır.

**Talimat bir ricadır, kilit değildir.** Model bir kuralı bazen atlayabilir. Kesin olması gereken sınır kodda durur:

- Asistan kayıtları yalnızca aşağıdaki araçlarla okur. Sunucuda ona açık bir yazma yolu yoktur (`tools.go`, `Records`).
- Fatura Okuma'ya yüklenen belge, okunması için aynı modele olduğu gibi gider ([invoice-ocr.md](invoice-ocr.md)). Sohbet
  bu belgeleri göremez; aşağıdaki sınır sohbet içindir.
- Müşteri ve tedarikçi adı, telefon, e-posta, fatura numarası, notlar ve bloke sebebi modele gönderilmez. Araçlar gidecek
  alanları tek tek seçer; yeni alan eklenirken `TestChatToolsReadRecordsWithoutPersonalData` bunu denetler.
- İstemci `system` rolüyle mesaj gönderemez, yani talimat tarayıcıdan değiştirilemez.
- API anahtarı hiçbir yanıtta geri dönmez.
- Modele son 19 mesaj gider; mesaj en fazla 20000 karakter, yanıt en fazla 4000 token'dır.

## Araçlar

Model bir kayda ihtiyaç duyunca araç çağırır, sunucu sonucu modele verir, model yanıtı yazar. Bir soruda en fazla 6 tur
ve toplam 90 saniye vardır. Her istekte bugünün tarihi ve açık sayfanın adresi de gider ("bu emir neden kapanmıyor?").

| Araç | Ne yapar |
|---|---|
| `stok_bul` | Ürün, kod veya lot numarasıyla eldeki stok ve toplamı |
| `lot_bilgi` | Lotun miktarı, maliyeti, kaynağı, dönüştüğü lotlar, satılan ve fire |
| `gun_ozeti` | Uyarılar, açık emirler, bloke, eksi stoklu ve tarihi yaklaşan lotlar |
| `emir_durumu` | Parçalama, dış üretim ve hayvan alımının durumu, kapanmasına engel olanlar |
| `kar_maliyet` | Parti kârlılığı, stok değeri, alım tahmini, üretim maliyeti |
| `sayfa_ac` | Yanıtın altına sayfa düğmesi koyar |
| `islem_hazirla` | Fire, bloklama, karantina ve uyarıyı okundu yapma için onay kartı hazırlar |

**İşlem kartı kayıt değildir.** Kullanıcı Onayla'ya basınca kaydı tarayıcı, panelin kendi uçlarıyla yapar; kurallar orada
yeniden denetlenir. Kartın kimliği kayıt kimliği olarak kullanıldığı için iki kez basılsa da tek kayıt oluşur. Silme, emir
kapatma, satış, geri çağırma, blokeyi açma ve ayar değiştirme bilerek verilmedi.

## Ayarlar

Ayarlar > Asistan: OpenRouter API anahtarı ve model. `app_setting` tablosunda `chatbot_api_key` ve `chatbot_model`
olarak durur. Anahtar düz metindir; veritabanı yedeği paylaşılırken dikkat edilmeli. Panelde kullanıcı girişi
olmadığı için paneli açabilen herkes asistanı kullanabilir: OpenRouter'da anahtara harcama sınırı koyun.

`OPENROUTER_URL` ortam değişkeni model servisinin adresidir (varsayılan `https://openrouter.ai/api/v1`).

## API

| İstek | Açıklama |
|---|---|
| `GET /settings` | `chatbot_model`, `chatbot_api_key_set` |
| `PUT /settings` | `chatbot_model`, `chatbot_api_key` (boş metin anahtarı siler) |
| `GET /chat/models` | `{"items":[{"id","name"}]}`; yalnızca metin sohbeti yapan ve araç kullanabilen modeller |
| `POST /chat` | `{"messages":[{"role":"user"\|"assistant","content"}],"page"}` → `{"reply","links":[{"label","path"}],"action"}`. Ayar eksikse 409, model hatasında 503 |

Yazılan mesajlar ve araçların okuduğu kayıtlar (stok, lot, maliyet, kâr) OpenRouter'a ve seçilen modelin sağlayıcısına
gider. Ücretsiz modellerde sağlayıcı bu verileri saklayabilir; sürekli kullanımda ücretli bir model seçin.

## Geçmiş ve karşılama

Konuşmalar sunucuya kaydedilmez; tarayıcının deposunda durur (`lot-chats`, son 30 konuşma). Kullanıcı girişi olmadığı
için böyle: sunucuda dursaydı herkes herkesin konuşmasını görürdü. Aynı tarayıcıyı kullananlar ortak geçmişi görür.

İlk açılışta iki ekranlık bilgilendirme gelir (`ChatIntro.tsx`); "Anladım" denince `lot-chat-intro-3` yazılır ve o
tarayıcıda bir daha çıkmaz. Metnin anlamı değişirse anahtarın sonundaki sayı artırılır, herkes yeniden görür.
