package handlers

import (
	"encoding/json"
	"net/http"

	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/chaos"
)

func (h *Handler) GetChaosState(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"store_rules": h.Chaos.GetRules(),
	})
}

func (h *Handler) SetStoreChaos(w http.ResponseWriter, r *http.Request) {
	storeSlug := r.PathValue("storeSlug")
	switch storeSlug {
	case "megastore", "techapi", "bargain":
	default:
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unknown_store"})
		return
	}

	var req chaos.StoreRule
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_json"})
		return
	}

	applied := h.Chaos.SetStoreRule(storeSlug, req)
	h.Logger.Warn("chaos rule updated for store",
		"store_slug", storeSlug,
		"http_status", applied.HTTPStatus,
		"latency_ms", applied.LatencyMs,
		"failure_rate", applied.FailureRate,
	)

	writeJSON(w, http.StatusOK, map[string]any{
		"status": "applied",
		"rule":   applied,
	})
}

type listingChaosRequest struct {
	PriceCents *int64 `json:"price_cents"`
	InStock    *bool  `json:"in_stock"`
}

func (h *Handler) OverrideListingChaos(w http.ResponseWriter, r *http.Request) {
	storeSlug := r.PathValue("storeSlug")
	externalID := r.PathValue("externalId")

	var req listingChaosRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid_json"})
		return
	}

	updated, ok := h.Store.OverrideListing(storeSlug, externalID, req.PriceCents, req.InStock)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "listing_not_found"})
		return
	}

	h.Logger.Info("listing overridden via chaos endpoint",
		"store_slug", storeSlug,
		"external_id", externalID,
		"price_cents", updated.PriceCents,
		"in_stock", updated.InStock,
	)

	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "overridden",
		"listing": updated,
	})
}

func (h *Handler) ResetChaos(w http.ResponseWriter, _ *http.Request) {
	h.Chaos.Reset()
	h.Store.ResetListingOverrides()
	h.Logger.Info("all chaos rules and price overrides reset")

	writeJSON(w, http.StatusOK, map[string]string{
		"status": "reset",
	})
}

func (h *Handler) TriggerOscillation(w http.ResponseWriter, _ *http.Request) {
	updated := h.Store.OscillatePrices()
	writeJSON(w, http.StatusOK, map[string]any{
		"status":           "oscillated",
		"updated_listings": updated,
	})
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /healthz", h.Healthz)
	mux.HandleFunc("GET /catalog", h.GetCatalog)
	mux.HandleFunc("GET /assets/{file}", h.ServeAssetSVG)

	// 3 perfis de lojas simuladas (RF-16)
	mux.HandleFunc("GET /stores/megastore/products/{slug}", h.ServeMegaStore)
	mux.HandleFunc("GET /stores/techapi/products/{sku}", h.ServeTechAPI)
	mux.HandleFunc("GET /stores/techapi/api/v1/items/{sku}", h.ServeTechAPI)
	mux.HandleFunc("GET /stores/bargain/p/{slug}", h.ServeBargainShop)

	// Endpoints administrativos de Chaos & Simulação (RF-17)
	mux.HandleFunc("GET /admin/chaos", h.GetChaosState)
	mux.HandleFunc("POST /admin/chaos/stores/{storeSlug}", h.SetStoreChaos)
	mux.HandleFunc("POST /admin/chaos/listings/{storeSlug}/{externalId}", h.OverrideListingChaos)
	mux.HandleFunc("POST /admin/chaos/oscillate", h.TriggerOscillation)
	mux.HandleFunc("POST /admin/chaos/reset", h.ResetChaos)
}
