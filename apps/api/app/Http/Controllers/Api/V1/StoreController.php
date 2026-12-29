<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Store;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Http;
use Throwable;

class StoreController extends Controller
{
    public function index(): JsonResponse
    {
        $stores = Store::query()
            ->where('is_active', true)
            ->orderBy('name')
            ->get(['id', 'slug', 'name', 'base_domain', 'adapter_type', 'rate_limit_rpm']);

        $mockCatalog = [];
        if (app()->environment(['local', 'testing'])) {
            $mockBase = (string) config('priceradar.mock_marketplace_base_url');
            try {
                $res = Http::timeout(2)->acceptJson()->get("{$mockBase}/catalog");
                if ($res->successful()) {
                    $mockCatalog = $res->json('listings') ?? [];
                }
            } catch (Throwable) {
                $mockCatalog = [];
            }
        }

        return response()->json([
            'stores' => $stores,
            'mock_catalog' => $mockCatalog,
        ]);
    }
}
