package handlers

import (
	"fmt"
	"net/http"
	"strings"
)

func (h *Handler) ServeAssetSVG(w http.ResponseWriter, r *http.Request) {
	raw := strings.TrimSuffix(r.PathValue("file"), ".svg")

	type visual struct {
		Accent string
		BgA    string
		BgB    string
		Badge  string
		Label  string
		Icon   string
	}

	palettes := map[string]visual{
		"ps5-slim-1tb": {
			Accent: "#2563eb",
			BgA:    "#eff6ff",
			BgB:    "#dbeafe",
			Badge:  "CONSOLE • 1TB NVMe",
			Label:  "PS5 SLIM DIGITAL",
			Icon:   `<rect x="132" y="48" width="56" height="124" rx="10" fill="#ffffff" stroke="#1e3a8a" stroke-width="3"/><rect x="148" y="54" width="24" height="112" rx="4" fill="#0f172a"/><path d="M132 62 L146 50 M188 62 L174 50" stroke="#2563eb" stroke-width="3" stroke-linecap="round"/>`,
		},
		"monitor-lg-ultragear-27": {
			Accent: "#059669",
			BgA:    "#ecfdf5",
			BgB:    "#d1fae5",
			Badge:  "QHD • 180Hz IPS",
			Label:  "ULTRAGEAR 27\"",
			Icon:   `<rect x="92" y="52" width="136" height="84" rx="8" fill="#0f172a" stroke="#047857" stroke-width="3"/><rect x="100" y="60" width="120" height="68" rx="4" fill="#10b981" fill-opacity="0.22"/><path d="M146 136 L140 162 L180 162 L174 136" fill="#334155"/><path d="M126 164 L194 164" stroke="#0f172a" stroke-width="5" stroke-linecap="round"/>`,
		},
		"sony-wh1000xm5": {
			Accent: "#0f766e",
			BgA:    "#f0fdfa",
			BgB:    "#ccfbf1",
			Badge:  "WIRELESS • ANC",
			Label:  "SONY WH-1000XM5",
			Icon:   `<path d="M116 120 A44 44 0 0 1 204 120" fill="none" stroke="#0f172a" stroke-width="8" stroke-linecap="round"/><rect x="104" y="110" width="22" height="44" rx="11" fill="#0f766e"/><rect x="194" y="110" width="22" height="44" rx="11" fill="#0f766e"/>`,
		},
		"samsung-990-pro-2tb": {
			Accent: "#b45309",
			BgA:    "#fffbeb",
			BgB:    "#fef3c7",
			Badge:  "PCIe 4.0 • 7450 MB/s",
			Label:  "990 PRO 2TB NVMe",
			Icon:   `<rect x="86" y="84" width="148" height="52" rx="6" fill="#0f172a" stroke="#d97706" stroke-width="3"/><rect x="100" y="94" width="38" height="32" rx="3" fill="#1e293b"/><rect x="148" y="94" width="56" height="32" rx="3" fill="#f59e0b" fill-opacity="0.25"/><line x1="226" y1="94" x2="226" y2="126" stroke="#f59e0b" stroke-width="4"/>`,
		},
		"keychron-k2-pro": {
			Accent: "#c2410c",
			BgA:    "#fff7ed",
			BgB:    "#ffedd5",
			Badge:  "QMK/VIA • HOT-SWAP",
			Label:  "KEYCHRON K2 PRO",
			Icon:   `<rect x="84" y="76" width="152" height="68" rx="8" fill="#1e293b" stroke="#ea580c" stroke-width="3"/><rect x="96" y="88" width="18" height="14" rx="2" fill="#fb923c"/><rect x="118" y="88" width="18" height="14" rx="2" fill="#cbd5e1"/><rect x="140" y="88" width="18" height="14" rx="2" fill="#cbd5e1"/><rect x="162" y="88" width="18" height="14" rx="2" fill="#cbd5e1"/><rect x="184" y="88" width="38" height="14" rx="2" fill="#475569"/><rect x="96" y="108" width="126" height="14" rx="2" fill="#94a3b8"/>`,
		},
		"macbook-air-m3-16gb": {
			Accent: "#334155",
			BgA:    "#f8fafc",
			BgB:    "#e2e8f0",
			Badge:  "APPLE M3 • 16GB / 512GB",
			Label:  "MACBOOK AIR 13\"",
			Icon:   `<rect x="98" y="58" width="124" height="80" rx="6" fill="#0f172a" stroke="#334155" stroke-width="3"/><rect x="105" y="65" width="110" height="66" rx="3" fill="#38bdf8" fill-opacity="0.18"/><path d="M82 140 L238 140 L228 150 L92 150 Z" fill="#475569"/>`,
		},
	}

	v, ok := palettes[raw]
	if !ok {
		v = visual{
			Accent: "#0f766e",
			BgA:    "#f0fdfa",
			BgB:    "#ccfbf1",
			Badge:  "PRICE RADAR CATALOG",
			Label:  strings.ToUpper(strings.ReplaceAll(raw, "-", " ")),
			Icon:   `<rect x="110" y="66" width="100" height="80" rx="12" fill="#0f172a"/>`,
		}
	}

	w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = fmt.Fprintf(w, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 220" width="320" height="220">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%%" stop-color="%s"/>
      <stop offset="100%%" stop-color="%s"/>
    </linearGradient>
  </defs>
  <rect width="320" height="220" rx="16" fill="url(#bg)"/>
  <text x="20" y="28" font-family="system-ui, -apple-system, sans-serif" font-size="10" font-weight="700" letter-spacing="1.2" fill="%s">%s</text>
  %s
  <text x="160" y="198" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="12" font-weight="700" letter-spacing="0.8" fill="#0f172a">%s</text>
</svg>`, v.BgA, v.BgB, v.Accent, v.Badge, v.Icon, v.Label)
}
