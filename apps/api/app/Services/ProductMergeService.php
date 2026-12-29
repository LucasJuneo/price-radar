<?php

namespace App\Services;

use App\Models\Product;
use App\Models\StoreListing;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ProductMergeService
{
    public function __construct(
        private readonly PublicWatchlistCacheService $publicCache,
    ) {}

    /**
     * Vincula manualmente uma oferta (ex: BargainShop sem EAN) a um produto existente da lista do usuário (RF-08).
     */
    public function mergeListingIntoProduct(User $user, StoreListing $listing, Product $targetProduct): Product
    {
        $userListingIds = $this->monitoredListingIdsForUser($user);

        if (! in_array($listing->id, $userListingIds, true)) {
            throw ValidationException::withMessages([
                'listing' => ['Você só pode vincular ofertas presentes nas suas próprias watchlists.'],
            ]);
        }

        $targetBelongsToUser = StoreListing::query()
            ->where('product_id', $targetProduct->id)
            ->whereIn('id', $userListingIds)
            ->exists();

        if (! $targetBelongsToUser) {
            throw ValidationException::withMessages([
                'target_product_id' => ['O produto de destino precisa estar presente em uma das suas watchlists.'],
            ]);
        }

        if ($listing->product_id === $targetProduct->id) {
            return $targetProduct;
        }

        $previousProductId = $listing->product_id;

        DB::transaction(function () use ($listing, $targetProduct, $previousProductId): void {
            $listing->update([
                'product_id' => $targetProduct->id,
            ]);

            if ($previousProductId) {
                Product::query()
                    ->where('id', $previousProductId)
                    ->where('is_provisional', true)
                    ->whereDoesntHave('listings')
                    ->delete();
            }
        });

        $this->publicCache->invalidateForListingIds([$listing->id]);
        $this->publicCache->invalidateForProductIds(array_values(array_filter([$previousProductId, $targetProduct->id])));

        return $targetProduct->fresh();
    }

    /**
     * @return array<int>
     */
    private function monitoredListingIdsForUser(User $user): array
    {
        return DB::table('watchlist_items')
            ->join('watchlists', 'watchlists.id', '=', 'watchlist_items.watchlist_id')
            ->where('watchlists.user_id', $user->id)
            ->pluck('watchlist_items.store_listing_id')
            ->map(fn ($id) => (int) $id)
            ->unique()
            ->values()
            ->all();
    }
}
