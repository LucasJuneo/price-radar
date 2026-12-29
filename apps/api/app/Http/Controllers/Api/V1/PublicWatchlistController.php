<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\StoreListing;
use App\Models\Watchlist;
use App\Services\PriceAnalyticsService;
use App\Services\PublicWatchlistCacheService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicWatchlistController extends Controller
{
    public function __construct(
        private readonly PublicWatchlistCacheService $publicCache,
        private readonly PriceAnalyticsService $analytics,
    ) {}

    public function show(string $shareSlug): JsonResponse
    {
        $exists = Watchlist::query()
            ->where('is_public', true)
            ->where('share_slug', $shareSlug)
            ->exists();

        if (! $exists) {
            abort(404, 'Lista pública não encontrada.');
        }

        $payload = $this->publicCache->remember($shareSlug, function () use ($shareSlug): array {
            /** @var Watchlist $watchlist */
            $watchlist = Watchlist::query()
                ->with('user:id,name')
                ->where('is_public', true)
                ->where('share_slug', $shareSlug)
                ->firstOrFail();

            $view = $this->analytics->buildWatchlistView($watchlist, false);

            return [
                'watchlist' => [
                    'name' => $watchlist->name,
                    'description' => $watchlist->description,
                    'share_slug' => $watchlist->share_slug,
                    'owner_name' => $watchlist->user->name,
                    'updated_at' => $watchlist->updated_at?->toIso8601String(),
                ],
                'products' => $view['products'],
            ];
        });

        return response()->json($payload);
    }

    public function showProduct(Request $request, string $shareSlug, Product $product): JsonResponse
    {
        /** @var ?Watchlist $watchlist */
        $watchlist = Watchlist::query()
            ->where('is_public', true)
            ->where('share_slug', $shareSlug)
            ->first();

        if (! $watchlist) {
            abort(404, 'Lista pública não encontrada.');
        }

        $listings = StoreListing::query()
            ->with('store')
            ->where('product_id', $product->id)
            ->whereHas('watchlistItems', fn ($q) => $q->where('watchlist_id', $watchlist->id))
            ->get();

        if ($listings->isEmpty()) {
            abort(404, 'Produto não pertence a esta lista pública.');
        }

        $range = (string) $request->query('range', '30d');

        return response()->json(
            $this->analytics->buildProductAnalytics($product, $listings, $range)
        );
    }
}
