<?php

namespace App\Services;

use App\Models\StoreListing;
use App\Models\User;
use App\Models\Watchlist;
use App\Models\WatchlistItem;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class WatchlistLifecycleService
{
    public function __construct(
        private readonly PublicWatchlistCacheService $publicCache,
    ) {}

    /**
     * @param  array{name: string, description?: ?string, is_public?: bool}  $data
     */
    public function create(User $user, array $data): Watchlist
    {
        $isPublic = (bool) ($data['is_public'] ?? false);

        return Watchlist::query()->create([
            'user_id' => $user->id,
            'name' => trim($data['name']),
            'description' => isset($data['description']) ? trim((string) $data['description']) : null,
            'is_public' => $isPublic,
            'share_slug' => $isPublic ? $this->generateUniqueSlug($data['name']) : null,
        ]);
    }

    /**
     * @param  array{name?: string, description?: ?string, is_public?: bool}  $data
     */
    public function update(Watchlist $watchlist, array $data): Watchlist
    {
        $previousSlug = $watchlist->share_slug;

        if (array_key_exists('name', $data)) {
            $watchlist->name = trim((string) $data['name']);
        }
        if (array_key_exists('description', $data)) {
            $watchlist->description = $data['description'] !== null ? trim((string) $data['description']) : null;
        }
        if (array_key_exists('is_public', $data)) {
            $makePublic = (bool) $data['is_public'];
            $watchlist->is_public = $makePublic;

            if ($makePublic && ! $watchlist->share_slug) {
                $watchlist->share_slug = $this->generateUniqueSlug($watchlist->name);
            } elseif (! $makePublic) {
                $watchlist->share_slug = null;
            }
        }

        $watchlist->save();

        $this->publicCache->invalidateBySlug($previousSlug);
        $this->publicCache->invalidateBySlug($watchlist->share_slug);

        return $watchlist;
    }

    /**
     * Remove um item da lista e pausa automaticamente a oferta caso não restem seguidores (RF-10).
     */
    public function removeItem(Watchlist $watchlist, WatchlistItem $item): bool
    {
        $listingId = $item->store_listing_id;

        $paused = DB::transaction(function () use ($item, $listingId): bool {
            $item->delete();

            return $this->pauseListingIfOrphaned($listingId);
        });

        if ($watchlist->is_public) {
            $this->publicCache->invalidateBySlug($watchlist->share_slug);
        }

        return $paused;
    }

    public function deleteWatchlist(Watchlist $watchlist): void
    {
        $previousSlug = $watchlist->share_slug;
        $listingIds = $watchlist->items()->pluck('store_listing_id')->all();

        DB::transaction(function () use ($watchlist, $listingIds): void {
            $watchlist->delete();

            foreach ($listingIds as $listingId) {
                $this->pauseListingIfOrphaned((int) $listingId);
            }
        });

        $this->publicCache->invalidateBySlug($previousSlug);
    }

    private function pauseListingIfOrphaned(int $listingId): bool
    {
        /** @var ?StoreListing $listing */
        $listing = StoreListing::query()->lockForUpdate()->find($listingId);
        if (! $listing) {
            return false;
        }

        $hasFollowers = WatchlistItem::query()
            ->where('store_listing_id', $listing->id)
            ->exists();

        if (! $hasFollowers && $listing->status !== 'paused') {
            $listing->update(['status' => 'paused']);

            return true;
        }

        return false;
    }

    private function generateUniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'watchlist';

        do {
            $candidate = Str::limit($base, 56, '') . '-' . Str::lower(Str::random(6));
        } while (Watchlist::query()->where('share_slug', $candidate)->exists());

        return $candidate;
    }
}
