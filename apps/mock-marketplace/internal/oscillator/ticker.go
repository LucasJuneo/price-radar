package oscillator

import (
	"context"
	"log/slog"
	"time"

	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/catalog"
)

func Start(ctx context.Context, store *catalog.Store, interval time.Duration, logger *slog.Logger) {
	if interval <= 0 {
		return
	}

	ticker := time.NewTicker(interval)
	go func() {
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				count := store.OscillatePrices()
				logger.Info("oscillated mock marketplace prices",
					slog.Int("updated_listings", count),
					slog.String("interval", interval.String()),
				)
			}
		}
	}()
}
