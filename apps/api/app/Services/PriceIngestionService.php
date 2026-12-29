<?php

namespace App\Services;

use App\Models\Product;
use App\Models\StoreListing;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

class PriceIngestionService
{
    public function __construct(
        private readonly PublicWatchlistCacheService $publicCache,
    ) {}

    /**
     * Persiste snapshot no TimescaleDB, resolve agrupamento EAN/GTIN -> Product e atualiza estado da oferta.
     *
     * @param  array{
     *     store_listing_id: int,
     *     collected_at?: string|\DateTimeInterface,
     *     title: string,
     *     brand?: ?string,
     *     ean?: ?string,
     *     image_url?: ?string,
     *     currency?: string,
     *     price_cents: int,
     *     original_price_cents?: ?int,
     *     in_stock?: bool,
     *     source_event_id?: ?string
     * }  $observation
     */
    public function ingest(array $observation): StoreListing
    {
        $collectedAt = isset($observation['collected_at'])
            ? CarbonImmutable::parse($observation['collected_at'])
            : CarbonImmutable::now();

        $affectedProductIds = [];

        /** @var StoreListing $updatedListing */
        $updatedListing = DB::transaction(function () use ($observation, $collectedAt, &$affectedProductIds): StoreListing {
            /** @var StoreListing $listing */
            $listing = StoreListing::query()
                ->lockForUpdate()
                ->findOrFail($observation['store_listing_id']);

            $ean = ! empty($observation['ean']) ? trim((string) $observation['ean']) : null;
            $title = trim($observation['title']);
            $brand = ! empty($observation['brand']) ? trim((string) $observation['brand']) : null;
            $imageUrl = ! empty($observation['image_url']) ? trim((string) $observation['image_url']) : null;
            $previousProductId = $listing->product_id;

            if ($ean !== null && $ean !== '') {
                // RF-07: Normalização automática por EAN/GTIN
                $product = Product::query()->where('ean', $ean)->first();

                if (! $product) {
                    $product = Product::query()->create([
                        'ean' => $ean,
                        'canonical_title' => $title,
                        'brand' => $brand,
                        'image_url' => $imageUrl,
                        'is_provisional' => false,
                    ]);
                } elseif (! $product->image_url && $imageUrl) {
                    $product->update(['image_url' => $imageUrl]);
                }

                $listing->product_id = $product->id;
            } elseif (! $listing->product_id) {
                // RF-08: Oferta sem EAN nasce vinculada a um Product provisório até eventual merge manual
                $provisional = Product::query()->create([
                    'ean' => null,
                    'canonical_title' => $title,
                    'brand' => $brand,
                    'image_url' => $imageUrl,
                    'is_provisional' => true,
                ]);
                $listing->product_id = $provisional->id;
            }

            $currency = strtoupper($observation['currency'] ?? 'BRL');
            $priceCents = (int) $observation['price_cents'];
            $originalPriceCents = isset($observation['original_price_cents'])
                ? (int) $observation['original_price_cents']
                : null;
            $inStock = (bool) ($observation['in_stock'] ?? true);

            // Grava na hypertable TimescaleDB com upsert idempotente em (store_listing_id, collected_at)
            DB::table('price_snapshots')->upsert(
                [
                    [
                        'collected_at' => $collectedAt->toIso8601String(),
                        'store_listing_id' => $listing->id,
                        'price_cents' => $priceCents,
                        'original_price_cents' => $originalPriceCents,
                        'currency' => $currency,
                        'in_stock' => $inStock,
                        'source_event_id' => $observation['source_event_id'] ?? null,
                    ],
                ],
                ['store_listing_id', 'collected_at'],
                ['price_cents', 'original_price_cents', 'in_stock', 'source_event_id']
            );

            $intervalMinutes = max(1, (int) $listing->check_interval_minutes);

            $listing->fill([
                'raw_title' => $title,
                'status' => $listing->watchlistItems()->exists() ? 'active' : 'paused',
                'current_price_cents' => $priceCents,
                'original_price_cents' => $originalPriceCents,
                'currency' => $currency,
                'in_stock' => $inStock,
                'consecutive_failures' => 0,
                'last_error' => null,
                'last_checked_at' => $collectedAt,
                'next_check_at' => $collectedAt->addMinutes($intervalMinutes),
            ]);
            $listing->save();

            if ($previousProductId && $previousProductId !== $listing->product_id) {
                $affectedProductIds[] = $previousProductId;
                Product::query()
                    ->where('id', $previousProductId)
                    ->where('is_provisional', true)
                    ->whereDoesntHave('listings')
                    ->delete();
            }

            if ($listing->product_id) {
                $affectedProductIds[] = $listing->product_id;
            }

            return $listing->fresh(['store', 'product']);
        });

        $this->publicCache->invalidateForProductIds(array_values(array_unique($affectedProductIds)));
        $this->publicCache->invalidateForListingIds([$updatedListing->id]);

        return $updatedListing;
    }
}
