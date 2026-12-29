<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\Watchlist;
use App\Models\WatchlistItem;
use App\Services\ListingRegistrationService;
use App\Services\PriceAnalyticsService;
use App\Services\WatchlistLifecycleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WatchlistController extends Controller
{
    public function __construct(
        private readonly WatchlistLifecycleService $lifecycle,
        private readonly ListingRegistrationService $registration,
        private readonly PriceAnalyticsService $analytics,
    ) {}

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $watchlists = Watchlist::query()
            ->where('user_id', $user->id)
            ->with(['listings:id,product_id'])
            ->withCount('items')
            ->orderBy('id')
            ->get()
            ->map(fn (Watchlist $wl): array => $this->serializeSummary($wl));

        return response()->json([
            'watchlists' => $watchlists,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'is_public' => ['sometimes', 'boolean'],
        ]);

        $watchlist = $this->lifecycle->create($user, $validated);
        $watchlist->loadCount('items');
        $watchlist->load('listings:id,product_id');

        return response()->json([
            'watchlist' => $this->serializeSummary($watchlist),
        ], 201);
    }

    public function show(Request $request, Watchlist $watchlist): JsonResponse
    {
        $this->authorizeOwner($request, $watchlist);

        $view = $this->analytics->buildWatchlistView($watchlist, true);

        return response()->json([
            'watchlist' => [
                'id' => $watchlist->id,
                'name' => $watchlist->name,
                'description' => $watchlist->description,
                'is_public' => $watchlist->is_public,
                'share_slug' => $watchlist->share_slug,
                'created_at' => $watchlist->created_at?->toIso8601String(),
            ],
            'products' => $view['products'],
            'pending_items' => $view['pending_items'],
        ]);
    }

    public function update(Request $request, Watchlist $watchlist): JsonResponse
    {
        $this->authorizeOwner($request, $watchlist);

        $validated = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'min:2', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'is_public' => ['sometimes', 'boolean'],
        ]);

        $updated = $this->lifecycle->update($watchlist, $validated);
        $updated->loadCount('items');
        $updated->load('listings:id,product_id');

        return response()->json([
            'watchlist' => $this->serializeSummary($updated),
        ]);
    }

    public function destroy(Request $request, Watchlist $watchlist): JsonResponse
    {
        $this->authorizeOwner($request, $watchlist);

        $this->lifecycle->deleteWatchlist($watchlist);

        return response()->json([
            'status' => 'deleted',
        ]);
    }

    public function addItem(Request $request, Watchlist $watchlist): JsonResponse
    {
        $this->authorizeOwner($request, $watchlist);

        $validated = $request->validate([
            'url' => ['required', 'string', 'max:500'],
            'custom_label' => ['nullable', 'string', 'max:120'],
        ]);

        $result = $this->registration->register(
            $watchlist,
            $validated['url'],
            $validated['custom_label'] ?? null
        );

        return response()->json([
            'status' => $result['status'],
            'deduplicated' => $result['deduplicated'],
            'item' => [
                'id' => $result['item']->id,
                'watchlist_id' => $result['item']->watchlist_id,
                'store_listing_id' => $result['item']->store_listing_id,
            ],
            'listing' => [
                'id' => $result['listing']->id,
                'status' => $result['listing']->status,
                'canonical_url' => $result['listing']->canonical_url,
                'product_id' => $result['listing']->product_id,
            ],
        ], $result['http_status']);
    }

    public function removeItem(Request $request, Watchlist $watchlist, WatchlistItem $item): JsonResponse
    {
        $this->authorizeOwner($request, $watchlist);

        if ($item->watchlist_id !== $watchlist->id) {
            abort(404);
        }

        $paused = $this->lifecycle->removeItem($watchlist, $item);

        return response()->json([
            'status' => 'removed',
            'listing_paused' => $paused,
        ]);
    }

    private function authorizeOwner(Request $request, Watchlist $watchlist): void
    {
        if ($watchlist->user_id !== $request->user()?->id) {
            abort(403, 'Acesso negado a esta watchlist.');
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeSummary(Watchlist $wl): array
    {
        $productsCount = $wl->listings
            ->pluck('product_id')
            ->filter()
            ->unique()
            ->count();

        return [
            'id' => $wl->id,
            'name' => $wl->name,
            'description' => $wl->description,
            'is_public' => $wl->is_public,
            'share_slug' => $wl->share_slug,
            'items_count' => (int) ($wl->items_count ?? 0),
            'products_count' => $productsCount,
            'created_at' => $wl->created_at?->toIso8601String(),
        ];
    }
}
