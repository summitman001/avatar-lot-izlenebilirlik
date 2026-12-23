// Package assistant: paneldeki sohbet asistani (bkz. docs/chatbot.md). Modele giden talimat iki dosyadir:
// kimlik.md (kim, nasil konusur, ne yapmaz) ve bilgi.md (panelin nasil kullanildigi). Yanit OpenRouter'dan gelir.
//
// Asistanin veritabanina erisimi YOKTUR: modele yalnizca bu iki dosya ve sohbetin kendisi gider.
package assistant

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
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

	maxMessageChars = 8000
	// maxHistory tek sayidir: kullanici/asistan sirasi bozulmadan, kullanici mesajiyla baslar.
	maxHistory = 19
	// maxReplyTokens: dusunen modeller sinirin bir kismini gorunmeyen dusunmeye harcar; kisa tutulursa yanit bos doner.
	maxReplyTokens = 4000
)

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// Request POST /chat govdesidir: sohbetin tamami, son mesaj kullanicinin.
type Request struct {
	Messages []Message `json:"messages"`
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
	return &Client{baseURL: strings.TrimRight(baseURL, "/"), http: &http.Client{Timeout: ReplyTimeout}}
}

// Models sohbette kullanilabilen modelleri ada gore sirali doner (anahtar gerekmez). Toplu islem (:batch),
// gorsel ve ses modelleri elenir.
func (c *Client) Models(ctx context.Context) ([]Model, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	var out struct {
		Data []struct {
			Model
			Endpoints    []string `json:"endpoints"`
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
		if slices.Contains(m.Endpoints, "/api/v1/chat/completions") && slices.Equal(m.Architecture.Output, []string{"text"}) {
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

// Reply sohbete talimatlari ekleyip modelin yanitini doner.
func (c *Client) Reply(ctx context.Context, apiKey, model string, history []Message) (string, error) {
	if apiKey == "" || model == "" {
		return "", domain.Conflict("Asistan için önce API anahtarı ve model seçilmeli")
	}
	if len(history) > maxHistory {
		history = history[len(history)-maxHistory:]
	}
	body, err := json.Marshal(map[string]any{
		"model":                 model,
		"messages":              append([]Message{{Role: "system", Content: identity + "\n" + knowledge}}, history...),
		"max_completion_tokens": maxReplyTokens,
	})
	if err != nil {
		return "", err
	}
	var out struct {
		Error   *upstreamError `json:"error"`
		Choices []struct {
			Error   *upstreamError `json:"error"`
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	status, err := c.do(ctx, http.MethodPost, "/chat/completions", apiKey, body, &out)
	if err != nil {
		slog.Warn("openrouter erisilemedi", "model", model, "status", status, "err", err)
		return "", domain.Unavailable("Asistana ulaşılamadı; biraz sonra tekrar deneyin")
	}
	// Uretim sirasindaki hata 200 yanitin icinde de gelebilir.
	upErr, reply := out.Error, ""
	if len(out.Choices) > 0 {
		reply = strings.TrimSpace(out.Choices[0].Message.Content)
		if upErr == nil {
			upErr = out.Choices[0].Error
		}
	}
	if status == http.StatusOK && upErr == nil && reply != "" {
		return reply, nil
	}
	if upErr != nil {
		if code, ok := upErr.Code.(float64); ok && status == http.StatusOK {
			status = int(code)
		}
		slog.Warn("openrouter hatasi", "model", model, "status", status, "message", upErr.Message)
	}
	switch status {
	case http.StatusUnauthorized:
		return "", domain.Unavailable("API anahtarı geçersiz; Ayarlar'dan yenileyin")
	case http.StatusPaymentRequired:
		return "", domain.Unavailable("OpenRouter bakiyesi yetersiz")
	case http.StatusForbidden:
		return "", domain.Unavailable("OpenRouter isteği reddetti; anahtarın harcama sınırını kontrol edin")
	case http.StatusBadRequest, http.StatusNotFound:
		return "", domain.Unavailable("Seçili model kullanılamıyor; Ayarlar'dan başka bir model seçin")
	case http.StatusTooManyRequests:
		return "", domain.Unavailable("Model şu an yoğun; biraz sonra tekrar deneyin")
	default:
		return "", domain.Unavailable("Model yanıt vermedi; tekrar deneyin veya başka bir model seçin")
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
