<?php

namespace App\Services;

use App\Models\OutboxEvent;
use App\Models\StoreListing;
use App\Models\Watchlist;
use App\Models\WatchlistItem;
use App\Services\Collectors\LocalHttpCollectorService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ListingRegistrationService
{
    public function __construct(
        private readonly UrlCanonicalizerService $canonicalizer,
        private readonly PublicWatchlistCacheService $publicCache,
        private readonly LocalHttpCollectorService $localCollector,
    ) {}

    /**
     * Registra URL em uma watchlist com deduplicação global e publicação Transactional Outbox (RF-06 / RNF-02).
     *
     * @return array{
     *     http_status: int,
     *     status: string,
     *     deduplicated: bool,
     *     item: WatchlistItem,
     *     listing: StoreListing
     * }
     */
    public function register(Watchlist $watchlist, string $rawUrl, ?string $customLabel = null): array
    {
        $canonical = $this->canonicalizer->canonicalize($rawUrl);
        $store = $canonical['store'];
        $externalId = $canonical['external_id'];
        $canonicalUrl = $canonical['canonical_url'];

        $deduplicated = false;
        $needsImmediateCollection = false;
        $outboxEventId = null;

        /** @var array{item: WatchlistItem, listing: StoreListing} $txResult */
        $txResult = DB::transaction(function () use (
            $watchlist,
            $store,
            $externalId,
            $canonicalUrl,
            $customLabel,
            &$deduplicated,
            &$needsImmediateCollection,
            &$outboxEventId
        ): array {
            $listing = StoreListing::query()
                ->where('store_id', $store->id)
                ->where('external_id', $externalId)
                ->lockForUpdate()
                ->first();

            if ($listing) {
                $deduplicated = true;

                // Se estava pausada ou em erro anterior, reativa e solicita nova coleta prioritária
                if (in_array($listing->status, ['paused', 'error'], true)) {
                    $listing->update([
                        'status' => $listing->current_price_cents !== null ? 'active' : 'pending',
                        'next_check_at' => CarbonImmutable::now(),
                    ]);
                    $outboxEventId = $this->recordImmediateCheckOutbox($listing, 'listing_reactivated');
                    $needsImmediateCollection = true;
                } elseif ($listing->status === 'pending') {
                    $needsImmediateCollection = true;
                }
            } else {
                $listing = StoreListing::query()->create([
                    'store_id' => $store->id,
                    'product_id' => null,
                    'external_id' => $externalId,
                    'canonical_url' => $canonicalUrl,
                    'status' => 'pending',
                    'currency' => 'BRL',
                    'in_stock' => true,
                    'check_interval_minutes' => (int) config('priceradar.default_check_interval_minutes', 2),
                    'next_check_at' => CarbonImmutable::now(),
                ]);

                $outboxEventId = $this->recordImmediateCheckOutbox($listing, 'user_registration');
                $needsImmediateCollection = true;
            }

            $item = WatchlistItem::query()->firstOrCreate(
                [
                    'watchlist_id' => $watchlist->id,
                    'store_listing_id' => $listing->id,
                ],
                [
                    'custom_label' => $customLabel,
                    'created_at' => CarbonImmutable::now(),
                ]
            );

            return [
                'item' => $item,
                'listing' => $listing->fresh(['store', 'product']),
            ];
        });

        if ($watchlist->is_public) {
            $this->publicCache->invalidateBySlug($watchlist->share_slug);
        }

        $listing = $txResult['listing'];
        $httpStatus = ($deduplicated && $listing->status === 'active') ? 200 : 202;

        if ($needsImmediateCollection && config('priceradar.collector_driver') === 'local_http') {
            $listingId = $listing->id;
            dispatch(function () use ($listingId, $outboxEventId): void {
                $target = StoreListing::query()->with('store')->find($listingId);
                if ($target) {
                    app(LocalHttpCollectorService::class)->collect($target, $outboxEventId);
                }
            })->afterResponse();
        }

        return [
            'http_status' => $httpStatus,
            'status' => $httpStatus === 202 ? 'queued' : 'linked',
            'deduplicated' => $deduplicated,
            'item' => $txResult['item'],
            'listing' => $listing,
        ];
    }

    private function recordImmediateCheckOutbox(StoreListing $listing, string $trigger): string
    {
        $listing->loadMissing('store');
        $eventId = (string) Str::uuid7();
        $occurredAt = CarbonImmutable::now()->toIso8601String();

        OutboxEvent::query()->create([
            'event_id' => $eventId,
            'routing_key' => 'price.check.immediate',
            'payload' => [
                'event_id' => $eventId,
                'schema_version' => 1,
                'occurred_at' => $occurredAt,
                'payload' => [
                    'store_listing_id' => $listing->id,
                    'store_slug' => $listing->store->slug,
                    'external_id' => $listing->external_id,
                    'canonical_url' => $listing->canonical_url,
                    'trigger' => $trigger,
                ],
            ],
            'headers' => [
                'event_id' => $eventId,
                'event_type' => 'price.check.immediate',
                'schema_version' => 1,
                'occurred_at' => $occurredAt,
            ],
            'status' => 'pending',
            'attempts' => 0,
            'created_at' => CarbonImmutable::now(),
        ]);

        return $eventId;
    }
}
