package chaos

import (
	"math/rand/v2"
	"net/http"
	"sync"
	"time"
)

type StoreRule struct {
	StoreSlug   string  `json:"store_slug"`
	HTTPStatus  int     `json:"http_status"`  // ex: 429, 500 (0 = desativado)
	LatencyMs   int     `json:"latency_ms"`   // atraso artificial em ms
	FailureRate float64 `json:"failure_rate"` // 0.0 a 1.0 (default 1.0 quando HTTPStatus > 0)
}

type Controller struct {
	mu    sync.RWMutex
	rules map[string]StoreRule
}

func NewController() *Controller {
	return &Controller{
		rules: make(map[string]StoreRule),
	}
}

func (c *Controller) SetStoreRule(storeSlug string, rule StoreRule) StoreRule {
	c.mu.Lock()
	defer c.mu.Unlock()

	rule.StoreSlug = storeSlug
	if rule.HTTPStatus > 0 && rule.FailureRate <= 0 {
		rule.FailureRate = 1.0
	}
	if rule.FailureRate > 1.0 {
		rule.FailureRate = 1.0
	}
	c.rules[storeSlug] = rule
	return rule
}

func (c *Controller) GetRules() map[string]StoreRule {
	c.mu.RLock()
	defer c.mu.RUnlock()

	copyMap := make(map[string]StoreRule, len(c.rules))
	for k, v := range c.rules {
		copyMap[k] = v
	}
	return copyMap
}

func (c *Controller) Reset() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.rules = make(map[string]StoreRule)
}

// Intercept aplica latência e eventual erro HTTP simulado para a loja informada.
// Retorna true caso a requisição já tenha sido encerrada com falha injetada.
func (c *Controller) Intercept(w http.ResponseWriter, r *http.Request, storeSlug string) bool {
	c.mu.RLock()
	rule, exists := c.rules[storeSlug]
	c.mu.RUnlock()

	if !exists {
		return false
	}

	if rule.LatencyMs > 0 {
		select {
		case <-time.After(time.Duration(rule.LatencyMs) * time.Millisecond):
		case <-r.Context().Done():
			return true
		}
	}

	if rule.HTTPStatus >= 400 && rand.Float64() <= rule.FailureRate {
		if rule.HTTPStatus == http.StatusTooManyRequests {
			w.Header().Set("Retry-After", "30")
		}
		w.Header().Set("X-Chaos-Injected", "true")
		http.Error(w, http.StatusText(rule.HTTPStatus), rule.HTTPStatus)
		return true
	}

	return false
}
