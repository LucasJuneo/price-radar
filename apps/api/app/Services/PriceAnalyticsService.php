<?php

namespace App\Services;

use App\Models\Product;
use App\Models\StoreListing;
use App\Models\Watchlist;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class PriceAnalyticsService
{
    /**
     * Monta os cards agrupados por Produto Canônico + itens pendentes de uma Watchlist.
     *
     * @return array{products: array<int, array<string, mixed>>, pending_items: array<int, array<string, mixed>>}
     */
    public function buildWatchlistView(Watchlist $watchlist, bool $includeWatchlistItemIds = true): array
    {
        $items = $watchlist->items()
            ->with(['listing.store', 'listing.product'])
            ->orderByDesc('created_at')
            ->get();

        $pendingItems = [];
        $groupedByProduct = [];

        foreach ($items as $item) {
            $listing = $item->listing;
            if (! $listing) {
                continue;
            }

            if (! $listing->product || ($listing->current_price_cents === null && in_array($listing->status, ['pending', 'error'], true))) {
                $pendingItems[] = [
                    'watchlist_item_id' => $item->id,
                    'listing_id' => $listing->id,
                    'store_slug' => $listing->store->slug,
                    'store_name' => $listing->store->name,
                    'canonical_url' => $listing->canonical_url,
                    'status' => $listing->status,
                    'last_error' => $listing->last_error,
                    'created_at' => $item->created_at?->toIso8601String(),
                ];

                continue;
            }

            $productId = $listing->product->id;
            if (! isset($groupedByProduct[$productId])) {
                $groupedByProduct[$productId] = [
                    'product' => $listing->product,
                    'entries' => [],
                ];
            }
            $groupedByProduct[$productId]['entries'][] = [
                'item' => $item,
                'listing' => $listing,
            ];
        }

        $allListingIds = collect($groupedByProduct)
            ->flatMap(fn ($g) => collect($g['entries'])->pluck('listing.id'))
            ->unique()
            ->values()
            ->all();

        $avg30dByListing = $this->fetchAvg30dPerListing($allListingIds);

        $productsPayload = [];
        foreach ($groupedByProduct as $group) {
            /** @var Product $product */
            $product = $group['product'];
            $entries = collect($group['entries']);

            $listingsPayload = $entries
                ->map(function (array $entry) use ($includeWatchlistItemIds): array {
                    /** @var StoreListing $l */
                    $l = $entry['listing'];
                    $payload = $this->serializeListing($l);
                    if ($includeWatchlistItemIds) {
                        $payload['watchlist_item_id'] = $entry['item']->id;
                    }

                    return $payload;
                })
                ->sortBy(fn (array $l) => $l['current_price_cents'] ?? PHP_INT_MAX)
                ->values()
                ->all();

            $inStockPrices = collect($listingsPayload)
                ->filter(fn (array $l) => $l['in_stock'] && $l['current_price_cents'] !== null)
                ->pluck('current_price_cents');

            $bestPriceCents = $inStockPrices->isNotEmpty()
                ? (int) $inStockPrices->min()
                : (collect($listingsPayload)->pluck('current_price_cents')->filter()->min() ?: null);

            $listingAvgValues = $entries
                ->map(fn (array $e) => $avg30dByListing[$e['listing']->id] ?? null)
                ->filter();

            $avg30dCents = $listingAvgValues->isNotEmpty()
                ? (int) round($listingAvgValues->avg())
                : null;

            $variationPct = ($bestPriceCents !== null && $avg30dCents && $avg30dCents > 0)
                ? round((($bestPriceCents - $avg30dCents) / $avg30dCents) * 100, 2)
                : null;

            $productsPayload[] = [
                'id' => $product->id,
                'ean' => $product->ean,
                'canonical_title' => $product->canonical_title,
                'brand' => $product->brand,
                'image_url' => $product->image_url,
                'is_provisional' => $product->is_provisional,
                'best_price_cents' => $bestPriceCents,
                'avg_30d_cents' => $avg30dCents,
                'variation_vs_avg_pct' => $variationPct,
                'stores_count' => count($listingsPayload),
                'listings' => $listingsPayload,
            ];
        }

        return [
            'products' => $productsPayload,
            'pending_items' => $pendingItems,
        ];
    }

    /**
     * Consulta TimescaleDB (hypertable + continuous aggregate price_daily_stats) para análise histórica de um Produto.
     *
     * @param  Collection<int, StoreListing>  $listings
     * @return array<string, mixed>
     */
    public function buildProductAnalytics(Product $product, Collection $listings, string $range = '30d'): array
    {
        $normalizedRange = in_array($range, ['7d', '30d', '90d', 'all'], true) ? $range : '30d';
        $listings = $listings->loadMissing('store')->sortBy(fn (StoreListing $l) => $l->current_price_cents ?? PHP_INT_MAX)->values();
        $listingIds = $listings->pluck('id')->all();

        $inStockListings = $listings->filter(fn (StoreListing $l) => $l->in_stock && $l->current_price_cents !== null);
        /** @var ?StoreListing $bestListing */
        $bestListing = $inStockListings->sortBy('current_price_cents')->first()
            ?? $listings->filter(fn (StoreListing $l) => $l->current_price_cents !== null)->sortBy('current_price_cents')->first();

        $bestCurrentCents = $bestListing?->current_price_cents;
        $aggStats = $this->fetchGlobalStatsFromContinuousAggregate($listingIds);

        $lowestHistorical = $aggStats['lowest_cents'] ?? $bestCurrentCents;
        if ($bestCurrentCents !== null && $lowestHistorical !== null) {
            $lowestHistorical = min($lowestHistorical, $bestCurrentCents);
        }

        $highestHistorical = $aggStats['highest_cents'] ?? $bestCurrentCents;
        if ($bestCurrentCents !== null && $highestHistorical !== null) {
            $highestHistorical = max($highestHistorical, $bestCurrentCents);
        }

        $avg30dCents = $aggStats['avg_30d_cents'];
        $variationPct = ($bestCurrentCents !== null && $avg30dCents && $avg30dCents > 0)
            ? round((($bestCurrentCents - $avg30dCents) / $avg30dCents) * 100, 2)
            : null;

        $series = $this->fetchTimeSeries($listings, $normalizedRange);

        return [
            'product' => [
                'id' => $product->id,
                'ean' => $product->ean,
                'canonical_title' => $product->canonical_title,
                'brand' => $product->brand,
                'image_url' => $product->image_url,
                'is_provisional' => $product->is_provisional,
            ],
            'stats' => [
                'best_current_price_cents' => $bestCurrentCents,
                'best_store_name' => $bestListing?->store?->name,
                'lowest_historical_cents' => $lowestHistorical,
                'highest_historical_cents' => $highestHistorical,
                'avg_30d_cents' => $avg30dCents,
                'variation_vs_avg_30d_pct' => $variationPct,
            ],
            'listings' => $listings->map(fn (StoreListing $l) => $this->serializeListing($l))->all(),
            'history' => [
                'range' => $normalizedRange,
                'granularity' => $normalizedRange === '7d' ? '1 hour' : '1 day',
                'series' => $series,
            ],
        ];
    }

    /**
     * @param  array<int>  $listingIds
     * @return array<int, int>
     */
    private function fetchAvg30dPerListing(array $listingIds): array
    {
        if ($listingIds === []) {
            return [];
        }

        $placeholders = implode(',', array_fill(0, count($listingIds), '?'));
        $cutoff = CarbonImmutable::now()->subDays(30)->toIso8601String();

        $rows = DB::select(
            "SELECT
                store_listing_id,
                ROUND(SUM(avg_price_cents * sample_count)::numeric / NULLIF(SUM(sample_count), 0))::bigint AS weighted_avg
             FROM price_daily_stats
             WHERE store_listing_id IN ({$placeholders})
               AND bucket_day >= ?
             GROUP BY store_listing_id",
            [...$listingIds, $cutoff]
        );

        $map = [];
        foreach ($rows as $row) {
            if ($row->weighted_avg !== null) {
                $map[(int) $row->store_listing_id] = (int) $row->weighted_avg;
            }
        }

        return $map;
    }

    /**
     * @param  array<int>  $listingIds
     * @return array{lowest_cents: ?int, highest_cents: ?int, avg_30d_cents: ?int}
     */
    private function fetchGlobalStatsFromContinuousAggregate(array $listingIds): array
    {
        if ($listingIds === []) {
            return [
                'lowest_cents' => null,
                'highest_cents' => null,
                'avg_30d_cents' => null,
            ];
        }

        $placeholders = implode(',', array_fill(0, count($listingIds), '?'));
        $cutoff30d = CarbonImmutable::now()->subDays(30)->toIso8601String();

        $row = DB::selectOne(
            "SELECT
                MIN(min_price_cents)::bigint AS lowest_cents,
                MAX(max_price_cents)::bigint AS highest_cents,
                ROUND(
                    SUM(CASE WHEN bucket_day >= ? THEN avg_price_cents * sample_count ELSE 0 END)::numeric
                    / NULLIF(SUM(CASE WHEN bucket_day >= ? THEN sample_count ELSE 0 END), 0)
                )::bigint AS avg_30d_cents
             FROM price_daily_stats
             WHERE store_listing_id IN ({$placeholders})",
            [$cutoff30d, $cutoff30d, ...$listingIds]
        );

        return [
            'lowest_cents' => $row?->lowest_cents !== null ? (int) $row->lowest_cents : null,
            'highest_cents' => $row?->highest_cents !== null ? (int) $row->highest_cents : null,
            'avg_30d_cents' => $row?->avg_30d_cents !== null ? (int) $row->avg_30d_cents : null,
        ];
    }

    /**
     * @param  Collection<int, StoreListing>  $listings
     * @return array<int, array<string, mixed>>
     */
    private function fetchTimeSeries(Collection $listings, string $range): array
    {
        if ($listings->isEmpty()) {
            return [];
        }

        $listingIds = $listings->pluck('id')->all();
        $placeholders = implode(',', array_fill(0, count($listingIds), '?'));

        if ($range === '7d') {
            $since = CarbonImmutable::now()->subDays(7)->toIso8601String();
            $rows = DB::select(
                "SELECT
                    store_listing_id,
                    time_bucket('1 hour', collected_at) AS bucket_ts,
                    LAST(price_cents, collected_at)::bigint AS price_cents,
                    MIN(price_cents)::bigint AS min_price_cents,
                    MAX(price_cents)::bigint AS max_price_cents
                 FROM price_snapshots
                 WHERE store_listing_id IN ({$placeholders})
                   AND collected_at >= ?
                 GROUP BY store_listing_id, bucket_ts
                 ORDER BY bucket_ts ASC",
                [...$listingIds, $since]
            );
        } else {
            $params = $listingIds;
            $dateClause = '';

            if ($range === '30d') {
                $dateClause = 'AND bucket_day >= ?';
                $params[] = CarbonImmutable::now()->subDays(30)->toIso8601String();
            } elseif ($range === '90d') {
                $dateClause = 'AND bucket_day >= ?';
                $params[] = CarbonImmutable::now()->subDays(90)->toIso8601String();
            }

            $rows = DB::select(
                "SELECT
                    store_listing_id,
                    bucket_day AS bucket_ts,
                    close_price_cents::bigint AS price_cents,
                    min_price_cents::bigint AS min_price_cents,
                    max_price_cents::bigint AS max_price_cents
                 FROM price_daily_stats
                 WHERE store_listing_id IN ({$placeholders})
                 {$dateClause}
                 ORDER BY bucket_ts ASC",
                $params
            );
        }

        $pointsByListing = [];
        foreach ($rows as $row) {
            $lid = (int) $row->store_listing_id;
            $pointsByListing[$lid][] = [
                'timestamp' => CarbonImmutable::parse($row->bucket_ts)->toIso8601String(),
                'price_cents' => (int) $row->price_cents,
                'min_price_cents' => (int) $row->min_price_cents,
                'max_price_cents' => (int) $row->max_price_cents,
            ];
        }

        return $listings->map(fn (StoreListing $listing): array => [
            'store_listing_id' => $listing->id,
            'store_slug' => $listing->store->slug,
            'store_name' => $listing->store->name,
            'points' => $pointsByListing[$listing->id] ?? [],
        ])->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function serializeListing(StoreListing $listing): array
    {
        $listing->loadMissing('store');

        return [
            'id' => $listing->id,
            'store_slug' => $listing->store->slug,
            'store_name' => $listing->store->name,
            'external_id' => $listing->external_id,
            'canonical_url' => $listing->canonical_url,
            'raw_title' => $listing->raw_title,
            'status' => $listing->status,
            'current_price_cents' => $listing->current_price_cents,
            'original_price_cents' => $listing->original_price_cents,
            'currency' => $listing->currency,
            'in_stock' => $listing->in_stock,
            'last_checked_at' => $listing->last_checked_at?->toIso8601String(),
            'last_error' => $listing->last_error,
        ];
    }
}
