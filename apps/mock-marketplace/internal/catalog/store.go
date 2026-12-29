package catalog

import (
	"fmt"
	"math"
	"math/rand/v2"
	"sort"
	"sync"
	"time"
)

type StoreProfile struct {
	Slug        string `json:"slug"`
	Name        string `json:"name"`
	Domain      string `json:"domain"`
	AdapterType string `json:"adapter_type"`
	HasEAN      bool   `json:"has_ean"`
}

type Listing struct {
	StoreSlug          string    `json:"store_slug"`
	ExternalID         string    `json:"external_id"`
	Title              string    `json:"title"`
	Brand              string    `json:"brand"`
	Category           string    `json:"category"`
	EAN                string    `json:"ean,omitempty"`
	ImagePath          string    `json:"image_path"`
	Currency           string    `json:"currency"`
	BasePriceCents     int64     `json:"base_price_cents"`
	PriceCents         int64     `json:"price_cents"`
	OriginalPriceCents int64     `json:"original_price_cents"`
	InStock            bool      `json:"in_stock"`
	PricePinned        bool      `json:"price_pinned"`
	CanonicalURL       string    `json:"canonical_url"`
	UpdatedAt          time.Time `json:"updated_at"`
}

type Store struct {
	mu       sync.RWMutex
	profiles map[string]StoreProfile
	listings map[string]*Listing // key: storeSlug + ":" + externalID
}

func keyFor(storeSlug, externalID string) string {
	return storeSlug + ":" + externalID
}

func NewSeededStore() *Store {
	now := time.Now().UTC()

	profiles := map[string]StoreProfile{
		"megastore": {
			Slug:        "megastore",
			Name:        "MegaStore Brasil",
			Domain:      "megastore.mock",
			AdapterType: "html_jsonld",
			HasEAN:      true,
		},
		"techapi": {
			Slug:        "techapi",
			Name:        "TechAPI Direct",
			Domain:      "techapi.mock",
			AdapterType: "rest_json",
			HasEAN:      true,
		},
		"bargain": {
			Slug:        "bargain",
			Name:        "BargainShop Ofertas",
			Domain:      "bargain.mock",
			AdapterType: "html_css",
			HasEAN:      false,
		},
	}

	type seedProduct struct {
		Slug          string
		Title         string
		BargainTitle  string
		Brand         string
		Category      string
		EAN           string
		MegaCents     int64
		TechCents     int64
		BargainCents  int64 // 0 means not listed on BargainShop
		OriginalCents int64
	}

	seeds := []seedProduct{
		{
			Slug:          "ps5-slim-1tb",
			Title:         "Console PlayStation 5 Slim 1TB Edição Digital",
			BargainTitle:  "PS5 Slim Digital 1TB Branco SSD Ultra-Rápido - Nacional",
			Brand:         "Sony",
			Category:      "Consoles",
			EAN:           "0711719577123",
			MegaCents:     329990,
			TechCents:     319900,
			BargainCents:  309900,
			OriginalCents: 379990,
		},
		{
			Slug:          "monitor-lg-ultragear-27",
			Title:         "Monitor Gamer LG UltraGear 27\" QHD Nano IPS 180Hz 1ms",
			BargainTitle:  "Monitor LG 27 Pol QHD 180Hz IPS Gamer UltraGear",
			Brand:         "LG",
			Category:      "Monitores",
			EAN:           "8806091970558",
			MegaCents:     164990,
			TechCents:     158900,
			BargainCents:  152900,
			OriginalCents: 199990,
		},
		{
			Slug:          "sony-wh1000xm5",
			Title:         "Headphone Bluetooth Sony WH-1000XM5 Cancelamento de Ruído",
			BargainTitle:  "Fone Sem Fio Sony WH1000XM5 ANC Preto Com Case",
			Brand:         "Sony",
			Category:      "Áudio",
			EAN:           "4548736132580",
			MegaCents:     209900,
			TechCents:     198990,
			BargainCents:  193900,
			OriginalCents: 249900,
		},
		{
			Slug:          "samsung-990-pro-2tb",
			Title:         "SSD NVMe Samsung 990 PRO 2TB M.2 PCIe 4.0 Leitura 7450MB/s",
			BargainTitle:  "SSD M.2 2TB Samsung 990 Pro Gen4 Alta Velocidade",
			Brand:         "Samsung",
			Category:      "Armazenamento",
			EAN:           "8806094207149",
			MegaCents:     119990,
			TechCents:     112900,
			BargainCents:  108990,
			OriginalCents: 139990,
		},
		{
			Slug:          "keychron-k2-pro",
			Title:         "Teclado Mecânico Sem Fio Keychron K2 Pro QMK/VIA Switch Brown",
			BargainTitle:  "Teclado Keychron K2 Pro Bluetooth Mecânico RGB Hot-Swap",
			Brand:         "Keychron",
			Category:      "Periféricos",
			EAN:           "4895248825418",
			MegaCents:     79990,
			TechCents:     75900,
			BargainCents:  71990,
			OriginalCents: 94990,
		},
		{
			Slug:          "macbook-air-m3-16gb",
			Title:         "Apple MacBook Air 13\" Chip M3 16GB RAM 512GB SSD Meia-Noite",
			BargainTitle:  "",
			Brand:         "Apple",
			Category:      "Notebooks",
			EAN:           "0195949128455",
			MegaCents:     949900,
			TechCents:     919900,
			BargainCents:  0,
			OriginalCents: 1099900,
		},
	}

	listings := make(map[string]*Listing)
	for _, item := range seeds {
		imgPath := fmt.Sprintf("/assets/%s.svg", item.Slug)

		listings[keyFor("megastore", item.Slug)] = &Listing{
			StoreSlug:          "megastore",
			ExternalID:         item.Slug,
			Title:              item.Title,
			Brand:              item.Brand,
			Category:           item.Category,
			EAN:                item.EAN,
			ImagePath:          imgPath,
			Currency:           "BRL",
			BasePriceCents:     item.MegaCents,
			PriceCents:         item.MegaCents,
			OriginalPriceCents: item.OriginalCents,
			InStock:            true,
			CanonicalURL:       fmt.Sprintf("https://megastore.mock/products/%s", item.Slug),
			UpdatedAt:          now,
		}

		listings[keyFor("techapi", item.Slug)] = &Listing{
			StoreSlug:          "techapi",
			ExternalID:         item.Slug,
			Title:              item.Title,
			Brand:              item.Brand,
			Category:           item.Category,
			EAN:                item.EAN,
			ImagePath:          imgPath,
			Currency:           "BRL",
			BasePriceCents:     item.TechCents,
			PriceCents:         item.TechCents,
			OriginalPriceCents: item.OriginalCents,
			InStock:            true,
			CanonicalURL:       fmt.Sprintf("https://techapi.mock/products/%s", item.Slug),
			UpdatedAt:          now,
		}

		if item.BargainCents > 0 {
			listings[keyFor("bargain", item.Slug)] = &Listing{
				StoreSlug:          "bargain",
				ExternalID:         item.Slug,
				Title:              item.BargainTitle,
				Brand:              item.Brand,
				Category:           item.Category,
				EAN:                "", // BargainShop não expõe EAN/GTIN (RF-08 / RF-16)
				ImagePath:          imgPath,
				Currency:           "BRL",
				BasePriceCents:     item.BargainCents,
				PriceCents:         item.BargainCents,
				OriginalPriceCents: item.OriginalCents,
				InStock:            true,
				CanonicalURL:       fmt.Sprintf("https://bargain.mock/p/%s", item.Slug),
				UpdatedAt:          now,
			}
		}
	}

	return &Store{
		profiles: profiles,
		listings: listings,
	}
}

func (s *Store) GetListing(storeSlug, externalID string) (Listing, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	item, ok := s.listings[keyFor(storeSlug, externalID)]
	if !ok {
		return Listing{}, false
	}
	return *item, true
}

func (s *Store) ListProfiles() []StoreProfile {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]StoreProfile, 0, len(s.profiles))
	for _, p := range s.profiles {
		out = append(out, p)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Slug < out[j].Slug })
	return out
}

func (s *Store) ListListings() []Listing {
	s.mu.RLock()
	defer s.mu.RUnlock()

	out := make([]Listing, 0, len(s.listings))
	for _, item := range s.listings {
		out = append(out, *item)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].ExternalID == out[j].ExternalID {
			return out[i].StoreSlug < out[j].StoreSlug
		}
		return out[i].ExternalID < out[j].ExternalID
	})
	return out
}

func (s *Store) OverrideListing(storeSlug, externalID string, priceCents *int64, inStock *bool) (Listing, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	item, ok := s.listings[keyFor(storeSlug, externalID)]
	if !ok {
		return Listing{}, false
	}
	if priceCents != nil && *priceCents > 0 {
		item.PriceCents = *priceCents
		item.PricePinned = true
	}
	if inStock != nil {
		item.InStock = *inStock
	}
	item.UpdatedAt = time.Now().UTC()
	return *item, true
}

func (s *Store) ResetListingOverrides() {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	for _, item := range s.listings {
		item.PriceCents = item.BasePriceCents
		item.InStock = true
		item.PricePinned = false
		item.UpdatedAt = now
	}
}

// OscillatePrices aplica variações suaves de mercado e promoções relâmpago ocasionais.
func (s *Store) OscillatePrices() int {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UTC()
	updated := 0

	for _, item := range s.listings {
		if item.PricePinned {
			continue
		}

		// 12% de chance de promoção relâmpago (-10% a -18% sobre o preço base)
		var factor float64
		if rand.Float64() < 0.12 {
			factor = 0.82 + rand.Float64()*0.08
		} else {
			// Oscilação normal entre -4% e +4% ao redor do preço base
			factor = 0.96 + rand.Float64()*0.08
		}

		next := int64(math.Round(float64(item.BasePriceCents)*factor/10.0)) * 10
		if next < 100 {
			next = 100
		}
		item.PriceCents = next
		item.UpdatedAt = now
		updated++
	}

	return updated
}
