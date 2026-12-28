// Package assistant: paneldeki sohbet asistani (bkz. docs/chatbot.md). Modele giden talimat iki dosyadir:
// kimlik.md (kim, nasil konusur, ne yapmaz) ve bilgi.md (panelin nasil kullanildigi). Yanit OpenRouter'dan gelir.
//
// Model kayitlari yalnizca tools.go'daki okuma araclariyla gorur; kayit degistiremez.
package assistant

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
)

//go:embed kimlik.md
var identity string

//go:embed bilgi.md
var knowledge string

const (
	// ReplyTimeout: modelin yanit suresi ust siniri; HTTP handler baglanti surelerini buna gore uzatir.
	ReplyTimeout = 90 * time.Second

	// maxMessageChars en uzun yaniti (maxReplyTokens) da kapsar; yoksa o sohbete bir daha devam edilemez.
	maxMessageChars = 20000
	// maxHistory tek sayidir: kullanici/asistan sirasi bozulmadan, kullanici mesajiyla baslar.
	maxHistory = 19
	// maxReplyTokens: dusunen modeller sinirin bir kismini gorunmeyen dusunmeye harcar; kisa tutulursa yanit bos doner.
	maxReplyTokens = 4000
	// maxRounds: bir soruda modele en fazla kac kez gidilir (arac cagrilari dahil).
	maxRounds = 6
)

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// Request POST /chat govdesidir: sohbetin tamami, son mesaj kullanicinin.
type Request struct {
	Messages []Message `json:"messages"`
	Page     string    `json:"page"` // panelde acik olan adres; "bu emir" gibi sorular icin
}

func (r *Request) Validate() error {
	if len(r.Messages) == 0 || r.Messages[len(r.Messages)-1].Role != "user" {
		return domain.Invalid("son mesaj kullanıcıdan gelmeli")
	}
	for _, m := range r.Messages {
		if m.Role != "user" && m.Role != "assistant" {
			return domain.Invalid("mesaj rolü geçersiz: %q", m.Role)
		}
		if n := utf8.RuneCountInString(m.Content); strings.TrimSpace(m.Content) == "" || n > maxMessageChars {
			return domain.Invalid("mesaj boş olamaz ve en fazla %d karakter olabilir", maxMessageChars)
		}
	}
	return nil
}

type Model struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Client struct {
	baseURL string
	http    *http.Client
}

func New(baseURL string) *Client {
	return &Client{baseURL: strings.TrimRight(baseURL, "/"), http: &http.Client{Timeout: InvoiceTimeout}} // istek basina sinir ctx ile verilir
}

// Models sohbette kullanilabilen modelleri ada gore sirali doner (anahtar gerekmez). Toplu islem (:batch),
// gorsel ve ses modelleri ile
// arac cagiramayan (kayitlara bakamayan) modeller elenir.
func (c *Client) Models(ctx context.Context) ([]Model, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	var out struct {
		Data []struct {
			Model
			Endpoints    []string `json:"endpoints"`
			Parameters   []string `json:"supported_parameters"`
			Architecture struct {
				Output []string `json:"output_modalities"`
			} `json:"architecture"`
		} `json:"data"`
	}
	if status, err := c.do(ctx, http.MethodGet, "/models", "", nil, &out); err != nil || status != http.StatusOK {
		slog.Warn("openrouter model listesi alinamadi", "status", status, "err", err)
		return nil, domain.Unavailable("Model listesi alınamadı; sunucunun internet bağlantısını kontrol edin")
	}
	models := []Model{}
	for _, m := range out.Data {
		if slices.Contains(m.Endpoints, "/api/v1/chat/completions") && slices.Contains(m.Parameters, "tools") && slices.Equal(m.Architecture.Output, []string{"text"}) {
			models = append(models, m.Model)
		}
	}
	slices.SortFunc(models, func(a, b Model) int { return strings.Compare(a.Name, b.Name) })
	return models, nil
}

type upstreamError struct {
	Code    any    `json:"code"` // sayi; bazi saglayicilar metin doner
	Message string `json:"message"`
}

// Answer asistanin yaniti: metin, sayfa dugmeleri ve varsa onay bekleyen islem karti.
type Answer struct {
	Reply  string  `json:"reply"`
	Links  []Link  `json:"links,omitempty"`
	Action *Action `json:"action,omitempty"`
}

// Reply soruyu modele gonderir. Model kayda ihtiyac duyarsa arac cagirir; araclar burada calisir, sonucu modele
// geri gider ve bu, model metin yazana kadar (en fazla maxRounds) surer.
func (c *Client) Reply(ctx context.Context, rec Records, apiKey, model string, req Request) (*Answer, error) {
	if apiKey == "" || model == "" {
		return nil, domain.Conflict("Asistan için önce API anahtarı ve model seçilmeli")
	}
	ctx, cancel := context.WithTimeout(ctx, ReplyTimeout) // sure turlarin TOPLAMI icindir
	defer cancel()
	history := req.Messages
	if len(history) > maxHistory {
		history = history[len(history)-maxHistory:]
	}
	messages := []any{Message{Role: "system", Content: identity + "\n" + knowledge + "\n" + now(req.Page)}}
	for _, m := range history {
		messages = append(messages, m)
	}
	s := &session{rec: rec}
	for round := 1; ; round++ {
		choice := "auto"
		if round == maxRounds {
			choice = "none" // artik elindekiyle yanit versin
		}
		raw, msg, err := c.complete(ctx, apiKey, data{
			"model": model, "messages": messages, "tools": toolDefs, "tool_choice": choice, "max_completion_tokens": maxReplyTokens,
		})
		if err != nil {
			return nil, err
		}
		if len(msg.ToolCalls) > 0 && round < maxRounds {
			// Mesaj oldugu gibi geri gider: dusunen modeller reasoning_details alanini da geri bekler.
			messages = append(messages, raw)
			for _, t := range msg.ToolCalls {
				messages = append(messages, data{"role": "tool", "tool_call_id": t.ID, "content": s.call(ctx, t.Function.Name, t.Function.Arguments)})
			}
			continue
		}
		reply := strings.TrimSpace(msg.Content)
		if reply == "" && s.action != nil {
			reply = "Kartı hazırladım. Onaylarsanız kaydedilir."
		}
		if reply == "" {
			return nil, domain.Unavailable("Model yanıt vermedi; tekrar deneyin veya başka bir model seçin")
		}
		return &Answer{Reply: reply, Links: s.links, Action: s.action}, nil
	}
}

var (
	weekdays = [...]string{"Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"}
	// pagePattern: sayfa adresi talimata yazildigi icin duz metin tasiyamaz; uymayan adres yok sayilir.
	pagePattern = regexp.MustCompile(`^/[A-Za-z0-9/_?=&%.+-]{0,200}$`)
)

func now(page string) string {
	t := time.Now()
	out := "# Şu an\n\n- Bugün: " + day(t) + " " + weekdays[t.Weekday()] + "\n"
	if pagePattern.MatchString(page) {
		out += "- Kullanıcının açık sayfası: " + page + "\n"
	}
	return out
}

type completion struct {
	Content   string `json:"content"`
	ToolCalls []struct {
		ID       string `json:"id"`
		Function struct {
			Name      string `json:"name"`
			Arguments string `json:"arguments"`
		} `json:"function"`
	} `json:"tool_calls"`
}

// complete tek bir model istegidir; mesaji hem ham (geri gondermek icin) hem cozulmus doner.
func (c *Client) complete(ctx context.Context, apiKey string, req data) (json.RawMessage, completion, error) {
	var msg completion
	body, err := json.Marshal(req)
	if err != nil {
		return nil, msg, err
	}
	var out struct {
		Error   *upstreamError `json:"error"`
		Choices []struct {
			Error   *upstreamError  `json:"error"`
			Message json.RawMessage `json:"message"`
		} `json:"choices"`
	}
	status, err := c.do(ctx, http.MethodPost, "/chat/completions", apiKey, body, &out)
	if err != nil {
		slog.Warn("openrouter erisilemedi", "model", req["model"], "status", status, "err", err)
		return nil, msg, domain.Unavailable("Asistana ulaşılamadı; biraz sonra tekrar deneyin")
	}
	// Uretim sirasindaki hata 200 yanitin icinde de gelebilir.
	upErr := out.Error
	if upErr == nil && len(out.Choices) > 0 {
		upErr = out.Choices[0].Error
	}
	if status == http.StatusOK && upErr == nil && len(out.Choices) > 0 && json.Unmarshal(out.Choices[0].Message, &msg) == nil {
		return out.Choices[0].Message, msg, nil
	}
	if upErr != nil {
		if code, ok := upErr.Code.(float64); ok && status == http.StatusOK {
			status = int(code)
		}
		slog.Warn("openrouter hatasi", "model", req["model"], "status", status, "message", upErr.Message)
		if strings.Contains(upErr.Message, "image input") {
			return nil, msg, domain.Unavailable("Seçili model görsel okuyamıyor; Ayarlar'dan görsel okuyabilen bir model seçin")
		}
	}
	return nil, msg, upstreamProblem(status)
}

func upstreamProblem(status int) error {
	switch status {
	case http.StatusUnauthorized:
		return domain.Unavailable("API anahtarı geçersiz; Ayarlar'dan yenileyin")
	case http.StatusPaymentRequired:
		return domain.Unavailable("OpenRouter bakiyesi yetersiz")
	case http.StatusForbidden:
		return domain.Unavailable("OpenRouter isteği reddetti; anahtarın harcama sınırını kontrol edin")
	case http.StatusBadRequest, http.StatusNotFound:
		return domain.Unavailable("Seçili model kullanılamıyor; Ayarlar'dan başka bir model seçin")
	case http.StatusTooManyRequests:
		return domain.Unavailable("Model şu an yoğun; biraz sonra tekrar deneyin")
	default:
		return domain.Unavailable("Model yanıt vermedi; tekrar deneyin veya başka bir model seçin")
	}
}

func (c *Client) do(ctx context.Context, method, path, apiKey string, body []byte, out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, bytes.NewReader(body))
	if err != nil {
		return 0, err
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	return res.StatusCode, json.NewDecoder(io.LimitReader(res.Body, 16<<20)).Decode(out)
}
