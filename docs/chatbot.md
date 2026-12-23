# Sohbet asistanı

Panelin sağ altındaki yuvarlak düğme. Panelin nasıl kullanıldığını anlatır; yanıtlar OpenRouter üzerinden seçilen modelden gelir.

## Kimlik nerede?

Modelin hafızası yoktur: her soruda sunucu önce talimatı, sonra sohbeti gönderir. Talimat iki dosyadır
(`backend/internal/assistant/`):

| Dosya | İçeriği | Ne zaman değişir |
|---|---|---|
| `kimlik.md` | Kim olduğu, işi, konuşma biçimi, yapmayacakları | Davranışı beğenilmeyince |
| `bilgi.md` | Sayfalar, işlerin adımları, sık durumlar, panelde olmayanlar | Panelde bir ekran veya kural değişince |

Dosyalar programın içine gömülüdür (`go:embed`): değişiklikten sonra API yeniden derlenip başlatılır.

**Talimat bir ricadır, kilit değildir.** Model bir kuralı bazen atlayabilir. Kesin olması gereken sınır kodda durur:

- Asistanın veritabanına erişimi yoktur; kayıt okuyamaz, değiştiremez.
- İstemci `system` rolüyle mesaj gönderemez, yani talimat tarayıcıdan değiştirilemez.
- API anahtarı hiçbir yanıtta geri dönmez.
- Modele son 19 mesaj gider; mesaj en fazla 8000 karakter, yanıt en fazla 4000 token'dır.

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
| `GET /chat/models` | `{"items":[{"id","name"}]}`; yalnızca metin sohbeti yapan modeller |
| `POST /chat` | `{"messages":[{"role":"user"\|"assistant","content"}]}` → `{"reply"}`. Ayar eksikse 409, model hatasında 503 |

Sohbetler kaydedilmez. Yazılan mesajlar OpenRouter'a ve seçilen modelin sağlayıcısına gider.
