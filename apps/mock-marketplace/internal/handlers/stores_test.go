package handlers_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/catalog"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/chaos"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/handlers"
)

func setupTestServer() (*httptest.Server, *catalog.Store) {
	store := catalog.NewSeededStore()
	chaosCtrl := chaos.NewController()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	mux := http.NewServeMux()
	h := handlers.New(store, chaosCtrl, "http://localhost:8080", logger)
	h.RegisterRoutes(mux)

	return httptest.NewServer(mux), store
}

func TestMegaStoreExposesJSONLDWithGTIN13(t *testing.T) {
	srv, _ := setupTestServer()
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/stores/megastore/products/ps5-slim-1tb")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", resp.StatusCode)
	}

	bodyBytes, _ := io.ReadAll(resp.Body)
	body := string(bodyBytes)

	re := regexp.MustCompile(`<script type="application/ld\+json">(.*?)</script>`)
	matches := re.FindStringSubmatch(body)
	if len(matches) < 2 {
		t.Fatalf("expected application/ld+json block in MegaStore HTML")
	}

	var ld map[string]any
	if err := json.Unmarshal([]byte(matches[1]), &ld); err != nil {
		t.Fatalf("invalid json-ld: %v", err)
	}

	if ld["gtin13"] != "0711719577123" {
		t.Errorf("expected gtin13 0711719577123, got %v", ld["gtin13"])
	}
}

func TestTechAPIExposesStructuredJSONWithEAN(t *testing.T) {
	srv, _ := setupTestServer()
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/stores/techapi/products/ps5-slim-1tb")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", resp.StatusCode)
	}

	var payload struct {
		SKU        string `json:"sku"`
		EAN        string `json:"ean"`
		PriceCents int64  `json:"price_cents"`
		InStock    bool   `json:"in_stock"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		t.Fatalf("invalid json: %v", err)
	}

	if payload.EAN != "0711719577123" || payload.PriceCents <= 0 || !payload.InStock {
		t.Errorf("unexpected TechAPI payload: %+v", payload)
	}
}

func TestBargainShopHTMLHasNoEAN(t *testing.T) {
	srv, _ := setupTestServer()
	defer srv.Close()

	resp, err := http.Get(srv.URL + "/stores/bargain/p/ps5-slim-1tb")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", resp.StatusCode)
	}

	bodyBytes, _ := io.ReadAll(resp.Body)
	body := string(bodyBytes)

	if strings.Contains(strings.ToLower(body), "gtin") || strings.Contains(body, "0711719577123") {
		t.Fatalf("BargainShop must NOT include EAN/GTIN metadata")
	}
	if !strings.Contains(body, `data-price-cents="309900"`) {
		t.Errorf("expected data-price-cents attribute in BargainShop HTML")
	}
}

func TestChaosInjectionAndListingOverride(t *testing.T) {
	srv, _ := setupTestServer()
	defer srv.Close()

	// 1. Injetar HTTP 429 na TechAPI
	ruleBody := bytes.NewBufferString(`{"http_status":429,"failure_rate":1.0}`)
	res, err := http.Post(srv.URL+"/admin/chaos/stores/techapi", "application/json", ruleBody)
	if err != nil || res.StatusCode != http.StatusOK {
		t.Fatalf("failed to set chaos rule: %v", err)
	}
	_ = res.Body.Close()

	blocked, err := http.Get(srv.URL + "/stores/techapi/products/ps5-slim-1tb")
	if err != nil {
		t.Fatalf("request error: %v", err)
	}
	_ = blocked.Body.Close()
	if blocked.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("expected 429 Too Many Requests, got %d", blocked.StatusCode)
	}

	// 2. Forçar promoção relâmpago na MegaStore
	overrideBody := bytes.NewBufferString(`{"price_cents":249990,"in_stock":false}`)
	res2, err := http.Post(srv.URL+"/admin/chaos/listings/megastore/ps5-slim-1tb", "application/json", overrideBody)
	if err != nil || res2.StatusCode != http.StatusOK {
		t.Fatalf("failed to override listing: %v", err)
	}
	_ = res2.Body.Close()

	// 3. Resetar Chaos e confirmar retorno ao normal
	res3, err := http.Post(srv.URL+"/admin/chaos/reset", "application/json", nil)
	if err != nil || res3.StatusCode != http.StatusOK {
		t.Fatalf("failed to reset chaos: %v", err)
	}
	_ = res3.Body.Close()

	recovered, err := http.Get(srv.URL + "/stores/techapi/products/ps5-slim-1tb")
	if err != nil {
		t.Fatalf("request error: %v", err)
	}
	_ = recovered.Body.Close()
	if recovered.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 OK after chaos reset, got %d", recovered.StatusCode)
	}
}
