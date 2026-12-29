<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\StoreListing;
use App\Models\User;
use App\Services\PriceAnalyticsService;
use App\Services\ProductMergeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ProductController extends Controller
{
    public function __construct(
        private readonly PriceAnalyticsService $analytics,
        private readonly ProductMergeService $mergeService,
    ) {}

    public function show(Request $request, Product $product): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        // RF-05: Usuário só visualiza produtos e ofertas presentes nas suas próprias watchlists
        $monitoredListings = StoreListing::query()
            ->with('store')
            ->where('product_id', $product->id)
            ->whereHas('watchlistItems.watchlist', fn ($q) => $q->where('user_id', $user->id))
            ->get();

        if ($monitoredListings->isEmpty()) {
            abort(404, 'Produto não encontrado nas suas watchlists.');
        }

        $range = (string) $request->query('range', '30d');

        return response()->json(
            $this->analytics->buildProductAnalytics($product, $monitoredListings, $range)
        );
    }

    public function mergeListing(Request $request, StoreListing $listing): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'target_product_id' => ['required', 'integer', 'exists:products,id'],
        ]);

        /** @var Product $targetProduct */
        $targetProduct = Product::query()->findOrFail((int) $validated['target_product_id']);

        $merged = $this->mergeService->mergeListingIntoProduct($user, $listing, $targetProduct);

        return response()->json([
            'status' => 'merged',
            'product_id' => $merged->id,
        ]);
    }
}
