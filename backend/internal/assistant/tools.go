package assistant

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/domain"
	"github.com/summitman001/avatar-lot-izlenebilirlik/backend/internal/repo"
)

// Records asistanin kullanabildigi sorgulardir (repo.Store). YALNIZCA okuma metotlari bulunur: asistan kayit
// degistiremez. Islemler (fire, bloke...) kart olarak hazirlanir, kaydi kullanici onaylayinca tarayici yapar.
type Records interface {
	ListLots(context.Context, repo.LotFilter) ([]domain.Lot, error)
	LotByNo(context.Context, string) (*domain.Lot, error)
	GetLot(context.Context, string) (*domain.Lot, error)
	GetLotDetail(context.Context, string) (*domain.LotDetail, error)
	ListWarehouses(context.Context, repo.WarehouseFilter) ([]domain.Warehouse, error)
	FindOrder(context.Context, string) (kind, id string, err error)
	ListCuttingOrders(context.Context, repo.CuttingOrderFilter) ([]domain.CuttingOrder, error)
	GetCuttingOrder(context.Context, string) (*domain.CuttingOrder, error)
	ListProductionOrders(context.Context, repo.ProductionOrderFilter) ([]domain.ProductionOrder, error)
	GetProductionOrder(context.Context, string) (*domain.ProductionOrder, error)
	GetProductionCostReport(context.Context, string) (*domain.ProductionCostReport, error)
	ListAnimalIntakes(context.Context, repo.AnimalIntakeFilter) ([]domain.AnimalIntake, error)
	GetAnimalIntake(context.Context, string) (*domain.AnimalIntake, error)
	ForecastAnimalIntake(context.Context, string) (*domain.AnimalIntakeForecast, error)
	ListAnomalyAlerts(context.Context, repo.AnomalyAlertFilter) ([]domain.AnomalyAlert, error)
	GetAnomalyAlert(context.Context, string) (*domain.AnomalyAlert, error)
	ListRecalls(context.Context, repo.Page) ([]domain.Recall, error)
	ReportLotProfitability(context.Context, domain.ReportFilter) (*domain.LotProfitabilityReport, error)
	ReportInventoryValuation(ctx context.Context, asOf, warehouseID, itemType string) (*domain.InventoryValuationReport, error)
}

// Link yanitin altindaki "sayfayi ac" dugmesidir. Adresi model degil sunucu yazar.
type Link struct {
	Label string `json:"label"`
	Path  string `json:"path"`
}

// Action kullanicinin onayini bekleyen islem kartidir. ID, onaya iki kez basilsa da kaydin tek olmasini saglar.
type Action struct {
	ID            string `json:"id"`
	Type          string `json:"type"` // waste | block | quarantine | ack_alert
	LotID         string `json:"lot_id,omitempty"`
	LotNo         string `json:"lot_no,omitempty"`
	ItemName      string `json:"item_name,omitempty"`
	Qty           string `json:"qty,omitempty"`
	UOM           string `json:"uom,omitempty"`
	WarehouseID   string `json:"warehouse_id,omitempty"`
	WarehouseName string `json:"warehouse_name,omitempty"`
	ToWarehouseID string `json:"to_warehouse_id,omitempty"`
	Reason        string `json:"reason,omitempty"`
	AlertID       string `json:"alert_id,omitempty"`
	AlertType     string `json:"alert_type,omitempty"`
	AlertRef      string `json:"alert_ref,omitempty"`
}

// session tek bir soru boyunca biriken sonuclardir.
type session struct {
	rec    Records
	links  []Link
	action *Action
}

const maxLinks = 3

func (s *session) link(label, path string) {
	l := Link{Label: label, Path: path}
	if len(s.links) < maxLinks && !slices.Contains(s.links, l) {
		s.links = append(s.links, l)
	}
}

type args map[string]any

func (a args) str(key string) string {
	if a[key] == nil {
		return ""
	}
	return strings.TrimSpace(fmt.Sprint(a[key]))
}

type data map[string]any

// problem modele donen, kullaniciya anlatabilecegi sorundur; istek hatasi degildir.
func problem(format string, a ...any) data { return data{"hata": fmt.Sprintf(format, a...)} }

type tool struct {
	name, description, params string
	run                       func(*session, context.Context, args) (any, error)
}

// Modele giden HER alan asagidaki fonksiyonlarda tek tek secilir; domain yapilari oldugu gibi verilmez.
// Musteri/tedarikci adi, telefon, e-posta, fatura no ve serbest metinler (not, bloke sebebi) secilmez.
// Dis uretici deposunun adinda tedarikci adi gectigi icin depolar koduyla gider.
var tools = []tool{
	{"stok_bul", "Eldeki stoğu ürün adı, ürün kodu veya lot numarasıyla arar. 'Elimde ne kadar X var' sorularında kullan. Toplamlar hazır gelir, kendin toplama.",
		`{"type":"object","properties":{"arama":{"type":"string","description":"Ürün adı, kodu veya lot no; boşsa bütün stok"},"durum":{"type":"string","enum":["aktif","bloke","geri_cagrildi"]}}}`, (*session).findStock},
	{"lot_bilgi", "Bir lotun miktarını, maliyetini, hangi lotlardan geldiğini, nelere dönüştüğünü, ne kadarının satıldığını ve fire verildiğini döner.",
		`{"type":"object","properties":{"lot_no":{"type":"string","description":"Lot no veya açık sayfanın adresindeki kimlik"}},"required":["lot_no"]}`, (*session).lotInfo},
	{"gun_ozeti", "Bugün ilgilenilmesi gerekenler: okunmamış uyarılar, açık emirler, bekleyen hayvan alımları, bloke ve eksi stoklu lotlar, son kullanma tarihi yaklaşanlar.",
		`{"type":"object","properties":{}}`, (*session).today},
	{"emir_durumu", "Parçalama (CUT-), dış üretim (URT-) emrinin veya hayvan alımının (HG-) durumunu ve neden ilerlemediğini döner.",
		`{"type":"object","properties":{"no":{"type":"string","description":"Emir numarası veya açık sayfanın adresindeki kimlik"}},"required":["no"]}`, (*session).orderStatus},
	{"kar_maliyet", "Kâr ve maliyet: parti_karliligi (partilerin kârı), stok_degeri (eldeki malın değeri), alim_tahmini (HG- numaralı alımın beklenen kârı), uretim_maliyeti (URT- numaralı emrin maliyeti).",
		`{"type":"object","properties":{"tur":{"type":"string","enum":["parti_karliligi","stok_degeri","alim_tahmini","uretim_maliyeti"]},"no":{"type":"string","description":"alim_tahmini ve uretim_maliyeti için numara"},"baslangic":{"type":"string","description":"YYYY-AA-GG, parti_karliligi için"},"bitis":{"type":"string","description":"YYYY-AA-GG, parti_karliligi için"}},"required":["tur"]}`, (*session).money},
	{"sayfa_ac", "Yanıtın altına, basınca sayfayı açan bir düğme koyar. Kullanıcı bir sayfaya gitmek istediğinde veya müşteri/tedarikçi bilgisi sorduğunda kullan.",
		`{"type":"object","properties":{"sayfa":{"type":"string","enum":[` + pageEnum() + `]},"lot_durumu":{"type":"string","enum":["aktif","bloke","geri_cagrildi"],"description":"Yalnız Lotlar için süzgeç"}},"required":["sayfa"]}`, (*session).openPage},
	{"islem_hazirla", "Kullanıcı açıkça isteyince bir işlemi onay kartı olarak hazırlar. Kaydetmez; kullanıcı karttaki Onayla düğmesine basınca kaydedilir. Eksik bilgi varsa uydurma, sor.",
		`{"type":"object","properties":{"islem":{"type":"string","enum":["fire","blokla","karantinaya_al","uyari_okundu"]},"lot_no":{"type":"string"},"miktar":{"type":"string","description":"fire ve karantinaya_al için sayı; tamamı için 'hepsi'"},"depo":{"type":"string","description":"Depo kodu; lot tek depodaysa gerekmez"},"sebep":{"type":"string","description":"fire ve blokla için kullanıcının söylediği sebep"},"uyari_kimligi":{"type":"string","description":"uyari_okundu için gun_ozeti'nden gelen kimlik"}},"required":["islem"]}`, (*session).prepare},
}

// toolDefs OpenRouter'in bekledigi arac tanimlari.
var toolDefs = func() []data {
	out := make([]data, len(tools))
	for i, t := range tools {
		out[i] = data{"type": "function", "function": data{"name": t.name, "description": t.description, "parameters": json.RawMessage(t.params)}}
	}
	return out
}()

// call araci calistirir ve sonucu modele gidecek JSON olarak doner; hata da modele metin olarak gider.
func (s *session) call(ctx context.Context, name, rawArgs string) string {
	var out any = problem("%s adlı araç yok", name)
	if i := slices.IndexFunc(tools, func(t tool) bool { return t.name == name }); i >= 0 {
		a := args{}
		dec := json.NewDecoder(strings.NewReader(rawArgs))
		dec.UseNumber() // 2.10 gibi miktarlar oldugu gibi kalsin
		_ = dec.Decode(&a)
		var err error
		if out, err = tools[i].run(s, ctx, a); err != nil {
			out = toolError(name, err)
		}
	}
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(out); err != nil {
		slog.Error("asistan araci yaniti yazilamadi", "arac", name, "err", err)
		return `{"hata":"Kayıtlar okunamadı"}`
	}
	return b.String()
}

func toolError(name string, err error) data {
	var invalid *domain.ValidationError
	var unavailable *domain.UnavailableError
	switch {
	case errors.Is(err, domain.ErrNotFound):
		return problem("Kayıt bulunamadı")
	case errors.Is(err, domain.ErrConflict), errors.As(err, &invalid), errors.As(err, &unavailable):
		return problem("%s", err)
	}
	slog.Error("asistan araci hata verdi", "arac", name, "err", err)
	return problem("Kayıtlar şu an okunamadı")
}

// --- bicim: sayilar modele Turkce yazilmis gider; "2.500" kg'nin iki bin bes yuz sanilmasini onler ---

func tr(d decimal.Decimal) string { return strings.Replace(d.String(), ".", ",", 1) }

func qty(q domain.Qty, uom string) string { return tr(q.Decimal) + " " + uom }

func euro(d decimal.Decimal) string { return strings.Replace(d.StringFixed(2), ".", ",", 1) + " €" }

// text raporlarin metin olarak dondugu sayilari bicimler; bos deger nil kalir.
func text(s *string, unit string) any {
	if s == nil || *s == "" {
		return nil
	}
	d, err := decimal.NewFromString(*s)
	if err != nil {
		return *s
	}
	if unit == "€" {
		return euro(d)
	}
	return strings.TrimSpace(tr(d) + " " + unit)
}

func day(t time.Time) string { return t.Format("02.01.2006") }

func label(m map[string]string, code string) string {
	if v, ok := m[code]; ok {
		return v
	}
	return code
}

var (
	lotStatus      = map[string]string{"active": "aktif", "blocked": "bloke", "recalled": "geri çağrıldı", "consumed": "tükendi"}
	lotStatusCode  = map[string]string{"aktif": "active", "bloke": "blocked", "geri_cagrildi": "recalled"}
	lotFilterLabel = map[string]string{"active": "Aktif lotları göster", "blocked": "Bloke lotları göster", "recalled": "Geri çağrılan lotları göster"}
	processLabel   = map[string]string{"production": "dış üretim", "cutting": "parçalama", "reprocess": "yeniden işleme", "repack": "yeniden paketleme"}
	alertLabel     = map[string]string{"VERIM_DUSUK": "Düşük verim", "EKP_SAPMA": "EKP sapması", "FIRE_YUKSEK": "Yüksek fire", "MALIYET_ARTISI": "Maliyet artışı",
		"KUTLE_DENGESI": "Kütle dengesi", "NEGATIVE_STOCK_OFFLINE": "Çevrimdışı eksi stok", "LOT_BLOCKED_AT_SALE": "Bloke lot satışı"}
	warnLabel = map[string]string{
		domain.WarnWeightImbalance:           "Parçaların toplam ağırlığı giriş ağırlığını tutmuyor",
		domain.WarnPurchaseTotalMismatch:     "Alış belgesindeki tutar hesaplanandan farklı",
		domain.WarnMismatchResolutionMissing: "Tutar uyuşmazlığı için maliyet esası ve açıklama girilmemiş",
		domain.WarnAllocationTotalMismatch:   "Elle girilen maliyetlerin toplamı alış maliyetini tutmuyor",
		domain.WarnQtyVariance:               "Gelen miktar planlanandan farklı",
		domain.WarnInvoicedQtyMismatch:       "Faturadaki miktar gelen miktardan farklı",
	}
)

func warnings(codes []string) []string {
	out := []string{}
	for _, c := range codes {
		out = append(out, label(warnLabel, c))
	}
	return out
}

var (
	decimalDot  = regexp.MustCompile(`(\d)\.(\d)`)
	warehouseID = regexp.MustCompile(` depo [0-9a-f-]{36},`)
)

// alertText kayitli uyari metnindeki ondalik noktayi virgul yapar, okunamayan depo kimligini atar.
func alertText(m string) string {
	return decimalDot.ReplaceAllString(warehouseID.ReplaceAllString(m, ""), "$1,$2")
}

func alertRow(a domain.AnomalyAlert) data {
	return data{"kimlik": a.ID, "tur": label(alertLabel, a.AlertType), "onem": label(map[string]string{"critical": "kritik", "warning": "uyarı", "info": "bilgi"}, a.Severity),
		"ilgili_no": a.RefNo, "aciklama": alertText(a.Message), "tarih": day(a.CreatedAt)}
}

func onHand(l domain.Lot) domain.Qty {
	if l.QtyOnHand == nil {
		return domain.Qty{}
	}
	return *l.QtyOnHand
}

func lotRow(l domain.Lot) data {
	row := data{"lot_no": l.LotNo, "urun": l.ItemName, "eldeki": qty(onHand(l), l.UOM), "durum": label(lotStatus, l.Status), "giris": day(l.ReceivedOrProducedAt.Time)}
	if l.ExpiryDate != nil {
		row["son_kullanma"] = day(l.ExpiryDate.Time)
	}
	return row
}

// --- araclar ---

const maxRows = 30

// lots butun sayfalari okur: toplamlar ve sayilar eksik kalmasin.
func (s *session) lots(ctx context.Context, f repo.LotFilter) ([]domain.Lot, error) {
	var all []domain.Lot
	for {
		f.Page = repo.Page{Limit: repo.MaxLimit, Offset: len(all)}
		page, err := s.rec.ListLots(ctx, f)
		if all = append(all, page...); err != nil || len(page) < repo.MaxLimit {
			return all, err
		}
	}
}

func (s *session) findStock(ctx context.Context, a args) (any, error) {
	q, status := a.str("arama"), lotStatusCode[a.str("durum")]
	lots, err := s.lots(ctx, repo.LotFilter{Q: q, Status: status})
	if err != nil {
		return nil, err
	}
	type total struct{ all, sellable decimal.Decimal }
	totals, order, rows := map[string]*total{}, []string{}, []data{}
	uom, hidden := map[string]string{}, 0
	for _, l := range lots {
		have := onHand(l)
		if have.IsZero() {
			continue
		}
		key := l.ItemName + "\x00" + l.UOM
		if totals[key] == nil {
			totals[key], uom[key], order = &total{}, l.UOM, append(order, key)
		}
		totals[key].all = totals[key].all.Add(have.Decimal)
		if l.Status == "active" {
			totals[key].sellable = totals[key].sellable.Add(have.Decimal)
		}
		if len(rows) < maxRows {
			rows = append(rows, lotRow(l))
		} else {
			hidden++
		}
	}
	if len(rows) == 0 && q != "" {
		all, err := s.lots(ctx, repo.LotFilter{})
		if err != nil {
			return nil, err
		}
		names := []string{}
		for _, l := range all {
			if !onHand(l).IsZero() && !slices.Contains(names, l.ItemName) {
				names = append(names, l.ItemName)
			}
		}
		return data{"hata": "Bu aramayla eldeki stokta lot yok", "stokta_olan_urunler": names}, nil
	}
	sums := []data{}
	for _, key := range order {
		name, _, _ := strings.Cut(key, "\x00")
		sums = append(sums, data{"urun": name, "toplam": tr(totals[key].all) + " " + uom[key], "aktif_lotlarda": tr(totals[key].sellable) + " " + uom[key]})
	}
	v := url.Values{}
	if q != "" {
		v.Set("q", q)
	}
	if status != "" {
		v.Set("status", status)
	}
	s.link("Lotlarda göster", strings.TrimSuffix("/lotlar?"+v.Encode(), "?"))
	return data{"toplamlar": sums, "lotlar": rows, "gosterilmeyen_lot_sayisi": hidden, "not": "Toplama dış üreticideki mal da dahildir."}, nil
}

// lot kaydi numarasindan ya da acik sayfanin adresindeki kimlikten bulur; bulunamazsa benzerlerini doner.
func (s *session) lot(ctx context.Context, no string) (*domain.Lot, data, error) {
	if no == "" {
		return nil, problem("Lot numarası gerekli"), nil
	}
	l, err := s.rec.LotByNo(ctx, no)
	if err == nil {
		no = l.ID
	} else if !errors.Is(err, domain.ErrNotFound) {
		return nil, nil, err
	}
	if l, err = s.rec.GetLot(ctx, no); !errors.Is(err, domain.ErrNotFound) {
		return l, nil, err // depo kirilimi yalniz GetLot'ta var
	}
	similar, err := s.rec.ListLots(ctx, repo.LotFilter{Q: no, Page: repo.Page{Limit: 8}})
	if err != nil {
		return nil, nil, err
	}
	nos := []string{}
	for _, l := range similar {
		nos = append(nos, l.LotNo)
	}
	return nil, data{"hata": no + " numaralı lot yok", "benzer_lotlar": nos}, nil
}

func (s *session) lotInfo(ctx context.Context, a args) (any, error) {
	l, bad, err := s.lot(ctx, a.str("lot_no"))
	if l == nil || err != nil {
		return bad, err
	}
	d, err := s.rec.GetLotDetail(ctx, l.ID)
	if err != nil {
		return nil, err
	}
	out := lotRow(*l)
	out["ilk_miktar"] = qty(l.InitialQty, l.UOM)
	out["birim_maliyet"] = euro(l.UnitCost.Decimal) + "/" + l.UOM
	stores := []data{}
	for _, b := range l.Balances {
		if !b.QtyOnHand.IsZero() {
			stores = append(stores, data{"depo": b.WarehouseCode, "miktar": qty(b.QtyOnHand, l.UOM)})
		}
	}
	out["depolar"] = stores

	wasted := decimal.Zero
	for _, m := range d.Movements {
		if m.LotID == l.ID && m.MovementType == "waste_out" {
			wasted = wasted.Sub(m.Qty.Decimal)
		}
	}
	out["fire_verilen"] = tr(wasted) + " " + l.UOM

	from, into := []data{}, []data{}
	if d.TraceBackward != nil {
		for _, n := range d.TraceBackward.Nodes {
			if n.Depth > 0 && len(from) < maxRows {
				row := data{"lot_no": n.LotNo, "urun": n.ItemName, "emir_no": n.OrderNo}
				if n.QtyUsed != nil {
					row["kullanilan"] = qty(*n.QtyUsed, n.UOM)
				}
				if n.ProcessType != nil {
					row["islem"] = label(processLabel, *n.ProcessType)
				}
				from = append(from, row)
			}
		}
	}
	if d.TraceForward != nil {
		seen := map[string]bool{} // ayni lota birden fazla yoldan ulasilabilir
		for _, n := range d.TraceForward.Nodes {
			if seen[n.LotID] {
				continue
			}
			seen[n.LotID] = true
			sold, buyers := decimal.Zero, map[string]bool{}
			for _, sale := range n.Sales {
				sold, buyers[sale.CustomerID] = sold.Add(sale.Qty.Decimal), true
			}
			if n.LotID == l.ID {
				out["satilan"], out["iade_gelen"], out["satilan_musteri_sayisi"] = tr(sold)+" "+n.UOM, qty(n.ReturnedQty, n.UOM), len(buyers)
			} else if len(into) < maxRows {
				into = append(into, data{"lot_no": n.LotNo, "urun": n.ItemName, "eldeki": qty(n.QtyOnHandTotal, n.UOM), "satilan": tr(sold) + " " + n.UOM, "durum": label(lotStatus, n.Status)})
			}
		}
	}
	out["geldigi_lotlar"], out["donustugu_lotlar"] = from, into
	if len(d.AnimalOrigins) > 0 {
		out["hayvan_alim_no"] = d.AnimalOrigins[0].IntakeNo
	}
	s.link(l.LotNo+" lotunu aç", "/lotlar/"+l.ID)
	s.link("İzlenebilirlikte göster", "/izlenebilirlik?lot_id="+l.ID)
	return out, nil
}

func (s *session) today(ctx context.Context, _ args) (any, error) {
	open := false
	alerts, err := s.rec.ListAnomalyAlerts(ctx, repo.AnomalyAlertFilter{Acknowledged: &open, Page: repo.Page{Limit: repo.MaxLimit}})
	if err != nil {
		return nil, err
	}
	cutting, err := s.rec.ListCuttingOrders(ctx, repo.CuttingOrderFilter{Status: domain.CuttingDraft})
	if err != nil {
		return nil, err
	}
	var production []domain.ProductionOrder
	for _, status := range []string{domain.ProductionDraft, domain.ProductionMaterialsSent, domain.ProductionReceived} {
		orders, err := s.rec.ListProductionOrders(ctx, repo.ProductionOrderFilter{Status: status})
		if err != nil {
			return nil, err
		}
		production = append(production, orders...)
	}
	intakes, err := s.rec.ListAnimalIntakes(ctx, repo.AnimalIntakeFilter{Status: "draft"})
	if err != nil {
		return nil, err
	}
	recalls, err := s.rec.ListRecalls(ctx, repo.Page{})
	if err != nil {
		return nil, err
	}
	lots, err := s.lots(ctx, repo.LotFilter{})
	if err != nil {
		return nil, err
	}

	// Listeler kisa tutulur, sayilar tamdir.
	groups := map[string][]any{}
	add := func(group string, v any) { groups[group] = append(groups[group], v) }
	for _, a := range alerts {
		add("okunmamis_uyarilar", alertRow(a))
	}
	for _, o := range cutting {
		add("acik_parcalama_emirleri", data{"no": o.OrderNo, "giris_lotu": o.InputLotNo, "kapanabilir": o.Closable})
	}
	for _, o := range production {
		add("acik_dis_uretim_emirleri", data{"no": o.OrderNo, "urun": o.ProductItemName, "durum": productionStep(o)})
	}
	for _, i := range intakes {
		add("teslim_alinmamis_hayvan_alimlari", i.IntakeNo)
	}
	for _, r := range recalls {
		if r.Status == "open" {
			add("acik_geri_cagirmalar", data{"no": r.RecallNo, "lot_no": r.RootLotNo, "onaylamayan_musteri_sayisi": r.PendingCustomerCount})
		}
	}
	soon := time.Now().AddDate(0, 0, 7)
	for _, l := range lots {
		have := onHand(l)
		if have.IsNegative() {
			add("eksi_stoklu_lotlar", lotRow(l))
		}
		if l.Status == "blocked" && !have.IsZero() {
			add("bloke_lotlar", lotRow(l))
		}
		if l.ExpiryDate != nil && have.IsPositive() && l.ExpiryDate.Before(soon) {
			add("son_kullanmasi_gecen_veya_7_gunde_dolan_lotlar", lotRow(l))
		}
	}
	out := data{}
	for name, items := range groups {
		out[name] = data{"sayi": len(items), "ilk_kayitlar": items[:min(len(items), 10)]}
	}
	if len(alerts) > 0 {
		s.link("Uyarıları aç", "/uyarilar")
	}
	if len(out) == 0 {
		out["sonuc"] = "İlgilenilmesi gereken bir şey yok"
	}
	return out, nil
}

func productionStep(o domain.ProductionOrder) string {
	switch o.Status {
	case domain.ProductionDraft:
		return "taslak, sıradaki adım: hammaddeyi Sevk Et"
	case domain.ProductionMaterialsSent:
		return "hammadde üreticide, sıradaki adım: Teslim Al"
	case domain.ProductionReceived:
		if o.ServiceInvoiceNo == nil || *o.ServiceInvoiceNo == "" {
			return "teslim alındı, kapatmak için hizmet faturası numarası gerekli"
		}
		return "teslim alındı, sıradaki adım: Kapat"
	}
	return "kapalı"
}

func (s *session) orderStatus(ctx context.Context, a args) (any, error) {
	kind, id, err := s.rec.FindOrder(ctx, a.str("no"))
	if err != nil {
		return nil, err
	}
	switch kind {
	case "cutting":
		o, err := s.rec.GetCuttingOrder(ctx, id)
		if err != nil {
			return nil, err
		}
		s.link(o.OrderNo+" emrini aç", "/parcalama/"+id)
		out := data{"no": o.OrderNo, "tur": "parçalama emri", "giris_urunu": o.InputItemName, "giris_lotu": o.InputLotNo, "giris_agirligi": qty(o.InputWeightKg, "kg"), "durum": "açık"}
		if o.Status == domain.CuttingClosed {
			out["durum"] = "kapalı"
			return out, nil
		}
		parts, missing := []data{}, []string{}
		for _, p := range o.Outputs {
			row := data{"parca": p.PartItemName, "beklenen": qty(p.ExpectedWeightKg, "kg")}
			if p.ActualWeightKg != nil {
				row["tartilan"] = qty(*p.ActualWeightKg, "kg")
			} else {
				missing = append(missing, p.PartItemName)
			}
			parts = append(parts, row)
		}
		out["kapanabilir"], out["engeller"], out["agirligi_girilmemis_parcalar"], out["parcalar"] = o.Closable, warnings(o.Warnings), missing, parts
		if o.BalanceDiffKg != nil {
			out["agirlik_farki"] = qty(*o.BalanceDiffKg, "kg")
		}
		return out, nil
	case "production":
		o, err := s.rec.GetProductionOrder(ctx, id)
		if err != nil {
			return nil, err
		}
		s.link(o.OrderNo+" emrini aç", "/dis-uretim/"+id)
		out := data{"no": o.OrderNo, "tur": "dış üretim emri", "urun": o.ProductItemName, "planlanan": tr(o.PlannedQty.Decimal), "durum": productionStep(*o), "uyarilar": warnings(o.Warnings)}
		if o.ReceivedQty != nil {
			out["gelen"] = tr(o.ReceivedQty.Decimal)
		}
		return out, nil
	}
	i, err := s.rec.GetAnimalIntake(ctx, id)
	if err != nil {
		return nil, err
	}
	s.link(i.IntakeNo+" fişini aç", "/hayvan-girisi/"+id)
	step := map[string]string{"draft": "taslak, sıradaki adım: Teslim al", "slaughtered": "kesildi", "cancelled": "iptal edildi",
		"received": "teslim alındı, sıradaki adım: Parçalama emri oluştur"}
	if i.CuttingOrderNo != nil {
		step["received"] = "teslim alındı, parçalama emri: " + *i.CuttingOrderNo
	}
	return data{"no": i.IntakeNo, "tur": "hayvan alımı", "durum": label(step, i.Status), "lot_no": i.LotNo, "toplam_maliyet": euro(i.TotalCost.Decimal)}, nil
}

func (s *session) money(ctx context.Context, a args) (any, error) {
	switch a.str("tur") {
	case "parti_karliligi":
		f := domain.ReportFilter{From: a.str("baslangic"), To: a.str("bitis")}
		for _, d := range []string{f.From, f.To} {
			if _, err := time.Parse(time.DateOnly, d); d != "" && err != nil {
				return problem("Tarih YYYY-AA-GG biçiminde olmalı"), nil
			}
		}
		r, err := s.rec.ReportLotProfitability(ctx, f)
		if err != nil {
			return nil, err
		}
		s.link("Raporları aç", "/raporlar")
		profit := func(i domain.LotProfitabilityItem) decimal.Decimal {
			d, _ := decimal.NewFromString(i.GrossProfit)
			return d
		}
		slices.SortStableFunc(r.Items, func(x, y domain.LotProfitabilityItem) int { return profit(y).Cmp(profit(x)) })
		rows := []data{}
		for _, i := range r.Items[:min(len(r.Items), maxRows)] {
			rows = append(rows, data{"emir_no": i.OrderNo, "giris_lotlari": i.InputLotNos, "tarih": day(i.CutAt), "alis_maliyeti": text(&i.PurchaseCost, "€"),
				"satis_degeri": text(&i.TotalSaleValue, "€"), "brut_kar": text(&i.GrossProfit, "€"), "marj_yuzde": text(i.MarginPct, ""), "verim_yuzde": text(&i.YieldPct, "")})
		}
		return data{"siralama": "en kârlıdan en az kârlıya", "partiler": rows, "parti_sayisi": r.Summary.OrderCount, "toplam_brut_kar": text(&r.Summary.TotalGrossProfit, "€"),
			"not": "Satış değeri reçetedeki fiyatlarla hesaplanır, gerçekleşen satış değildir."}, nil
	case "stok_degeri":
		r, err := s.rec.ReportInventoryValuation(ctx, "", "", "")
		if err != nil {
			return nil, err
		}
		s.link("Raporları aç", "/raporlar")
		types := []data{}
		for _, t := range r.Summary.ByItemType {
			types = append(types, data{"tur": label(map[string]string{"raw": "hammadde", "cut_part": "parça et", "finished": "mamul", "waste": "fire"}, t.ItemType), "lot_sayisi": t.LotCount, "deger": euro(t.TotalValue.Decimal)})
		}
		return data{"toplam_deger": euro(r.Summary.TotalValue.Decimal), "turler": types}, nil
	}

	want, prefix := "animal_intake", "HG-"
	if a.str("tur") == "uretim_maliyeti" {
		want, prefix = "production", "URT-"
	}
	kind, id, err := s.rec.FindOrder(ctx, a.str("no"))
	if err != nil {
		return nil, err
	}
	if kind != want {
		return problem("%s ile başlayan bir numara gerekli", prefix), nil
	}
	if want == "production" {
		r, err := s.rec.GetProductionCostReport(ctx, id)
		if err != nil {
			return nil, err
		}
		s.link(r.OrderNo+" emrini aç", "/dis-uretim/"+id)
		return data{"no": r.OrderNo, "gelen_adet": text(&r.ReceivedQty, ""), "ekp_birim": text(&r.EkpUnit, "€"), "uretim_maliyeti_birim": text(&r.HerstellkostenUnit, "€"),
			"tam_maliyet_birim": text(&r.SelbstkostenUnit, "€"), "tam_maliyet_toplam": text(&r.SelbstkostenTotal, "€"), "satis_fiyati": text(r.SalePrice, "€"),
			"net_kar_toplam": text(r.NetProfitTotal, "€"), "net_marj_yuzde": text(r.NetMarginPct, ""), "uyarilar": warnings(r.Warnings)}, nil
	}
	f, err := s.rec.ForecastAnimalIntake(ctx, id)
	if err != nil {
		return nil, err
	}
	s.link("Alımı aç", "/hayvan-girisi/"+id)
	span := func(m domain.MoneyRange) data {
		return data{"en_dusuk": euro(m.Low.Decimal), "beklenen": euro(m.Mid.Decimal), "en_yuksek": euro(m.High.Decimal)}
	}
	return data{"toplam_maliyet": euro(f.Totals.TotalCost.Decimal), "ciro": span(f.Totals.Revenue), "kar": span(f.Totals.Profit), "marj_yuzde": tr(f.Totals.MarginPctMid.Decimal), "not": "Tahmindir, kesin değildir."}, nil
}

// pages: panelin sol menusu (web/src/App.tsx PAGES).
var pages = [][2]string{
	{"Genel Bakış", "/"}, {"Ürünler", "/urunler"}, {"Lotlar", "/lotlar"}, {"Stok Hareketleri", "/stok-hareketleri"}, {"Alışlar", "/alislar"},
	{"Hayvan Alımı", "/hayvan-girisi"}, {"Fatura Okuma", "/fatura-okuma"}, {"Dış Üretim", "/dis-uretim"}, {"Parçalama", "/parcalama"}, {"Reçeteler", "/parcalama/receteler"},
	{"Yeniden İşleme", "/yeniden-isleme"}, {"Satış/Sevkiyat", "/satis-sevkiyat"}, {"İzlenebilirlik", "/izlenebilirlik"}, {"Geri Çağırma", "/geri-cagirma"},
	{"Tahminler", "/tahminler"}, {"Uyarılar", "/uyarilar"}, {"Raporlar", "/raporlar"}, {"Ayarlar", "/ayarlar"},
}

func pageEnum() string {
	names := make([]string, len(pages))
	for i, p := range pages {
		names[i] = `"` + p[0] + `"`
	}
	return strings.Join(names, ",")
}

func (s *session) openPage(_ context.Context, a args) (any, error) {
	name, status := a.str("sayfa"), lotStatusCode[a.str("lot_durumu")]
	i := slices.IndexFunc(pages, func(p [2]string) bool { return p[0] == name })
	switch {
	case i < 0:
		return problem("Böyle bir sayfa yok"), nil
	case name == "Lotlar" && status != "":
		s.link(lotFilterLabel[status], "/lotlar?status="+status)
	default:
		s.link(name+" sayfasını aç", pages[i][1])
	}
	return data{"sonuc": "Düğme yanıtın altında görünecek"}, nil
}

func (s *session) prepare(ctx context.Context, a args) (any, error) {
	if s.action != nil {
		return problem("Bu yanıtta zaten bir kart var. Diğer işlemi bu kart onaylandıktan sonra hazırla"), nil
	}
	kind, reason := a.str("islem"), a.str("sebep")
	if len([]rune(reason)) > 400 {
		return problem("Sebep en fazla 400 karakter olabilir"), nil
	}
	ready := func(act Action) (any, error) {
		act.ID = domain.NewID()
		s.action = &act
		return data{"sonuc": "Kart hazır, HENÜZ KAYDEDİLMEDİ. Kullanıcı karttaki Onayla düğmesine basınca kaydedilir."}, nil
	}
	if kind == "uyari_okundu" {
		al, err := s.rec.GetAnomalyAlert(ctx, a.str("uyari_kimligi"))
		if errors.Is(err, domain.ErrNotFound) {
			return problem("Uyarı bulunamadı; kimliği gun_ozeti ile al"), nil
		} else if err != nil {
			return nil, err
		}
		if al.Acknowledged {
			return problem("Bu uyarı zaten okundu"), nil
		}
		act := Action{Type: "ack_alert", AlertID: al.ID, AlertType: label(alertLabel, al.AlertType)}
		if al.RefNo != nil {
			act.AlertRef = *al.RefNo
		}
		return ready(act)
	}

	l, bad, err := s.lot(ctx, a.str("lot_no"))
	if l == nil || err != nil {
		return bad, err
	}
	act := Action{LotID: l.ID, LotNo: l.LotNo, ItemName: l.ItemName, UOM: l.UOM, Reason: reason}
	if kind == "blokla" {
		if l.Status != "active" {
			return problem("Lot aktif değil, durumu: %s", label(lotStatus, l.Status)), nil
		}
		if reason == "" {
			return problem("Sebep gerekli, kullanıcıya sor"), nil
		}
		act.Type, act.Qty = "block", onHand(*l).String()
		return ready(act)
	}
	if kind != "fire" && kind != "karantinaya_al" {
		return problem("Bu işlem asistandan yapılamaz"), nil
	}
	if kind == "fire" && reason == "" {
		return problem("Sebep gerekli, kullanıcıya sor"), nil
	}

	// Dis uretici deposundaki mal uretim emrine aittir; fire ve transfer kaynagi olamaz (sunucu da reddeder).
	warehouses, err := s.rec.ListWarehouses(ctx, repo.WarehouseFilter{})
	if err != nil {
		return nil, err
	}
	byID := map[string]domain.Warehouse{}
	for _, w := range warehouses {
		byID[w.ID] = w
		if kind == "karantinaya_al" && w.WarehouseType == "quarantine" && act.ToWarehouseID == "" {
			act.ToWarehouseID = w.ID
		}
	}
	if kind == "karantinaya_al" && act.ToWarehouseID == "" {
		return problem("Karantina deposu tanımlı değil"), nil
	}
	sources, choices := []domain.LotBalance{}, []string{}
	for _, b := range l.Balances {
		if w := byID[b.WarehouseID]; b.QtyOnHand.IsPositive() && w.WarehouseType != "external_producer" && w.ID != act.ToWarehouseID {
			choices = append(choices, b.WarehouseCode+": "+qty(b.QtyOnHand, l.UOM))
			if d := a.str("depo"); d == "" || strings.EqualFold(d, b.WarehouseCode) {
				sources = append(sources, b)
			}
		}
	}
	if len(sources) != 1 {
		if len(choices) == 0 {
			return problem("Bu lottan uygun depoda mal yok"), nil
		}
		return data{"hata": "Hangi depodan olduğunu kullanıcıya sor", "depolar": choices}, nil
	}
	from := sources[0]
	amount := from.QtyOnHand.Decimal
	if m := a.str("miktar"); !strings.EqualFold(m, "hepsi") {
		if amount, err = decimal.NewFromString(strings.Replace(m, ",", ".", 1)); err != nil || !amount.IsPositive() || !amount.Equal(amount.Round(domain.QtyScale)) {
			return problem("Miktar gerekli: sıfırdan büyük, en fazla 3 ondalıklı bir sayı. Kullanıcıya sor"), nil
		}
	}
	if amount.GreaterThan(from.QtyOnHand.Decimal) {
		return problem("Depoda yeterli mal yok, eldeki: %s", qty(from.QtyOnHand, l.UOM)), nil
	}
	act.Type = map[string]string{"fire": "waste", "karantinaya_al": "quarantine"}[kind]
	act.Qty, act.WarehouseID, act.WarehouseName = amount.String(), from.WarehouseID, byID[from.WarehouseID].Name
	return ready(act)
}
