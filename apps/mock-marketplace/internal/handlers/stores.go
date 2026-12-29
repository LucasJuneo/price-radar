package handlers

import (
	"encoding/json"
	"fmt"
	"html/template"
	"log/slog"
	"net/http"
	"time"

	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/catalog"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/chaos"
)

type Handler struct {
	Store         *catalog.Store
	Chaos         *chaos.Controller
	PublicBaseURL string
	Logger        *slog.Logger
}

func New(store *catalog.Store, chaosCtrl *chaos.Controller, publicBaseURL string, logger *slog.Logger) *Handler {
	return &Handler{
		Store:         store,
		Chaos:         chaosCtrl,
		PublicBaseURL: publicBaseURL,
		Logger:        logger,
	}
}

func (h *Handler) Healthz(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"service": "mock-marketplace",
		"time":    time.Now().UTC().Format(time.RFC3339),
	})
}

type catalogListingDTO struct {
	catalog.Listing
	ImageURL string `json:"image_url"`
	LocalURL string `json:"local_url"`
	HasEAN   bool   `json:"has_ean"`
}

func (h *Handler) GetCatalog(w http.ResponseWriter, _ *http.Request) {
	items := h.Store.ListListings()
	dtos := make([]catalogListingDTO, 0, len(items))

	for _, item := range items {
		var localPath string
		switch item.StoreSlug {
		case "megastore":
			localPath = fmt.Sprintf("/stores/megastore/products/%s", item.ExternalID)
		case "techapi":
			localPath = fmt.Sprintf("/stores/techapi/products/%s", item.ExternalID)
		case "bargain":
			localPath = fmt.Sprintf("/stores/bargain/p/%s", item.ExternalID)
		}

		dtos = append(dtos, catalogListingDTO{
			Listing:  item,
			ImageURL: "/mock" + item.ImagePath,
			LocalURL: h.PublicBaseURL + localPath,
			HasEAN:   item.EAN != "",
		})
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"stores":   h.Store.ListProfiles(),
		"listings": dtos,
	})
}

var megastoreTpl = template.Must(template.New("megastore").Parse(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>{{.Title}} | MegaStore Brasil</title>
  <script type="application/ld+json">{{.JSONLD}}</script>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 2rem auto; padding: 0 1rem; color: #0f172a; }
    .card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.5rem; }
    .price { font-size: 1.75rem; font-weight: 700; color: #047857; }
    .meta { color: #64748b; font-size: 0.875rem; }
  </style>
</head>
<body>
  <div class="card">
    <p class="meta">MegaStore Brasil • EAN/GTIN-13: {{.EAN}}</p>
    <h1>{{.Title}}</h1>
    <p class="meta">Marca: {{.Brand}}</p>
    <p class="price">R$ {{.PriceFormatted}}</p>
    <p class="meta">Disponibilidade: {{if .InStock}}Em estoque{{else}}Esgotado{{end}}</p>
  </div>
</body>
</html>`))

// ServeMegaStore simula loja SSR completa com bloco JSON-LD schema.org/Product contendo gtin13.
func (h *Handler) ServeMegaStore(w http.ResponseWriter, r *http.Request) {
	if h.Chaos.Intercept(w, r, "megastore") {
		return
	}

	slug := r.PathValue("slug")
	item, ok := h.Store.GetListing("megastore", slug)
	if !ok {
		http.NotFound(w, r)
		return
	}

	availability := "https://schema.org/OutOfStock"
	if item.InStock {
		availability = "https://schema.org/InStock"
	}

	ldPayload := map[string]any{
		"@context": "https://schema.org",
		"@type":    "Product",
		"name":     item.Title,
		"sku":      item.ExternalID,
		"gtin13":   item.EAN,
		"image":    "/mock" + item.ImagePath,
		"brand": map[string]any{
			"@type": "Brand",
			"name":  item.Brand,
		},
		"offers": map[string]any{
			"@type":         "Offer",
			"url":           item.CanonicalURL,
			"priceCurrency": item.Currency,
			"price":         fmt.Sprintf("%.2f", float64(item.PriceCents)/100.0),
			"highPrice":     fmt.Sprintf("%.2f", float64(item.OriginalPriceCents)/100.0),
			"availability":  availability,
		},
	}

	ldBytes, err := json.Marshal(ldPayload)
	if err != nil {
		http.Error(w, "failed to encode json-ld", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = megastoreTpl.Execute(w, map[string]any{
		"Title":          item.Title,
		"Brand":          item.Brand,
		"EAN":            item.EAN,
		"PriceFormatted": fmt.Sprintf("%.2f", float64(item.PriceCents)/100.0),
		"InStock":        item.InStock,
		"JSONLD":         template.JS(ldBytes),
	})
}

// ServeTechAPI simula loja com API REST JSON estruturada e campo ean.
func (h *Handler) ServeTechAPI(w http.ResponseWriter, r *http.Request) {
	if h.Chaos.Intercept(w, r, "techapi") {
		return
	}

	sku := r.PathValue("sku")
	item, ok := h.Store.GetListing("techapi", sku)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "item_not_found"})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"store":                "techapi",
		"sku":                  item.ExternalID,
		"title":                item.Title,
		"brand":                item.Brand,
		"ean":                  item.EAN,
		"image_url":            "/mock" + item.ImagePath,
		"currency":             item.Currency,
		"price_cents":          item.PriceCents,
		"original_price_cents": item.OriginalPriceCents,
		"in_stock":             item.InStock,
		"canonical_url":        item.CanonicalURL,
		"updated_at":           item.UpdatedAt.Format(time.RFC3339),
	})
}

var bargainTpl = template.Must(template.New("bargain").Parse(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>{{.Title}} - BargainShop</title>
</head>
<body>
  <main class="bargain-product" data-sku="{{.ExternalID}}">
    <span class="product-brand" data-brand="{{.Brand}}">{{.Brand}}</span>
    <h1 class="product-title">{{.Title}}</h1>
    <img class="product-image" src="{{.ImageURL}}" alt="{{.Title}}" />
    <div class="price-box"
         data-currency="{{.Currency}}"
         data-price-cents="{{.PriceCents}}"
         data-original-price-cents="{{.OriginalPriceCents}}">
      <span class="original-price">De R$ {{.OriginalFormatted}}</span>
      <strong class="sale-price">Por R$ {{.PriceFormatted}}</strong>
    </div>
    <span class="stock-badge" data-in-stock="{{if .InStock}}true{{else}}false{{end}}">
      {{if .InStock}}Disponível para envio imediato{{else}}Produto indisponível{{end}}
    </span>
  </main>
</body>
</html>`))

// ServeBargainShop simula HTML simples SEM metadados EAN/GTIN para exercitar fallback manual (RF-08).
func (h *Handler) ServeBargainShop(w http.ResponseWriter, r *http.Request) {
	if h.Chaos.Intercept(w, r, "bargain") {
		return
	}

	slug := r.PathValue("slug")
	item, ok := h.Store.GetListing("bargain", slug)
	if !ok {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = bargainTpl.Execute(w, map[string]any{
		"ExternalID":         item.ExternalID,
		"Title":              item.Title,
		"Brand":              item.Brand,
		"ImageURL":           "/mock" + item.ImagePath,
		"Currency":           item.Currency,
		"PriceCents":         item.PriceCents,
		"OriginalPriceCents": item.OriginalPriceCents,
		"PriceFormatted":     fmt.Sprintf("%.2f", float64(item.PriceCents)/100.0),
		"OriginalFormatted":  fmt.Sprintf("%.2f", float64(item.OriginalPriceCents)/100.0),
		"InStock":            item.InStock,
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
