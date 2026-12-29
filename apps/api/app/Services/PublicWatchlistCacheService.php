<?php

namespace App\Services;

use App\Models\StoreListing;
use App\Models\Watchlist;
use Closure;
use Illuminate\Support\Facades\Cache;

class PublicWatchlistCacheService
{
    public function cacheKey(string $shareSlug): string
    {
        return "cache:public_list:{$shareSlug}";
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $resolver
     * @return T
     */
    public function remember(string $shareSlug, Closure $resolver): mixed
    {
        $ttl = (int) config('priceradar.public_list_cache_ttl_seconds', 300);

        return Cache::remember($this->cacheKey($shareSlug), $ttl, $resolver);
    }

    public function invalidateBySlug(?string $shareSlug): void
    {
        if ($shareSlug) {
            Cache::forget($this->cacheKey($shareSlug));
        }
    }

    /**
     * @param  array<int>  $listingIds
     */
    public function invalidateForListingIds(array $listingIds): void
    {
        if ($listingIds === []) {
            return;
        }

        $slugs = Watchlist::query()
            ->where('is_public', true)
            ->whereNotNull('share_slug')
            ->whereHas('items', fn ($q) => $q->whereIn('store_listing_id', $listingIds))
            ->pluck('share_slug');

        foreach ($slugs as $slug) {
            $this->invalidateBySlug($slug);
        }
    }

    /**
     * @param  array<int>  $productIds
     */
    public function invalidateForProductIds(array $productIds): void
    {
        if ($productIds === []) {
            return;
        }

        $listingIds = StoreListing::query()
            ->whereIn('product_id', $productIds)
            ->pluck('id')
            ->all();

        $this->invalidateForListingIds($listingIds);
    }
}
