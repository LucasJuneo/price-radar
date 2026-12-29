package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/catalog"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/chaos"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/handlers"
	"github.com/LucasJuneo/price-radar/apps/mock-marketplace/internal/oscillator"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	})).With(slog.String("service", "mock-marketplace"))

	port := getenv("PORT", "8080")
	publicBaseURL := getenv("PUBLIC_BASE_URL", "http://localhost:"+port)
	tickIntervalStr := getenv("PRICE_TICK_INTERVAL", "30s")

	tickInterval, err := time.ParseDuration(tickIntervalStr)
	if err != nil {
		logger.Warn("invalid PRICE_TICK_INTERVAL, falling back to 30s", slog.String("raw", tickIntervalStr))
		tickInterval = 30 * time.Second
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	store := catalog.NewSeededStore()
	chaosCtrl := chaos.NewController()
	oscillator.Start(ctx, store, tickInterval, logger)

	mux := http.NewServeMux()
	h := handlers.New(store, chaosCtrl, publicBaseURL, logger)
	h.RegisterRoutes(mux)

	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("starting mock-marketplace server",
			slog.String("addr", srv.Addr),
			slog.String("tick_interval", tickInterval.String()),
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("server crashed", slog.String("error", err.Error()))
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	logger.Info("shutting down mock-marketplace server")

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
}

func getenv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}
