<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreListing;
use App\Models\User;
use App\Models\Watchlist;
use App\Models\WatchlistItem;
use App\Services\Collectors\LocalHttpCollectorService;
use App\Services\PriceIngestionService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class NormalizationTimescaleAndCacheTest extends TestCase
{
    use RefreshDatabase;

    private Store $megastore;

    private Store $techapi;

    private Store $bargain;

    protected function setUp(): void
    {
        parent::setUp();

        $this->megastore = Store::query()->create([
            'slug' => 'megastore',
            'name' => 'MegaStore Brasil',
            'base_domain' => 'megastore.mock',
            'adapter_type' => 'html_jsonld',
            'rate_limit_rpm' => 60,
            'is_active' => true,
        ]);

        $this->techapi = Store::query()->create([
            'slug' => 'techapi',
            'name' => 'TechAPI Direct',
            'base_domain' => 'techapi.mock',
            'adapter_type' => 'rest_json',
            'rate_limit_rpm' => 120,
            'is_active' => true,
        ]);

        $this->bargain = Store::query()->create([
            'slug' => 'bargain',
            'name' => 'BargainShop Ofertas',
            'base_domain' => 'bargain.mock',
            'adapter_type' => 'html_css',
            'rate_limit_rpm' => 45,
            'is_active' => true,
        ]);
    }

    public function test_automatic_ean_grouping_manual_merge_and_timescaledb_analytics(): void
    {
        $user = User::factory()->create();
        $watchlist = Watchlist::query()->create([
            'user_id' => $user->id,
            'name' => 'Setup Gamer',
            'is_public' => true,
            'share_slug' => 'setup-gamer-test',
        ]);

        $listingMega = StoreListing::query()->create([
            'store_id' => $this->megastore->id,
            'external_id' => 'ps5-slim-1tb',
            'canonical_url' => 'https://megastore.mock/products/ps5-slim-1tb',
            'status' => 'pending',
        ]);

        $listingTech = StoreListing::query()->create([
            'store_id' => $this->techapi->id,
            'external_id' => 'ps5-slim-1tb',
            'canonical_url' => 'https://techapi.mock/products/ps5-slim-1tb',
            'status' => 'pending',
        ]);

        $listingBargain = StoreListing::query()->create([
            'store_id' => $this->bargain->id,
            'external_id' => 'ps5-slim-1tb',
            'canonical_url' => 'https://bargain.mock/p/ps5-slim-1tb',
            'status' => 'pending',
        ]);

        foreach ([$listingMega, $listingTech, $listingBargain] as $l) {
            WatchlistItem::query()->create([
                'watchlist_id' => $watchlist->id,
                'store_listing_id' => $l->id,
                'created_at' => CarbonImmutable::now(),
            ]);
        }

        /** @var PriceIngestionService $ingestion */
        $ingestion = app(PriceIngestionService::class);
        $now = CarbonImmutable::now();

        // Ingere histórico de 15 dias atrás e de hoje para MegaStore e TechAPI com o MESMO EAN
        $ingestion->ingest([
            'store_listing_id' => $listingMega->id,
            'collected_at' => $now->subDays(15),
            'title' => 'Console PlayStation 5 Slim 1TB',
            'brand' => 'Sony',
            'ean' => '0711719577123',
            'price_cents' => 360000,
            'in_stock' => true,
        ]);

        $updatedMega = $ingestion->ingest([
            'store_listing_id' => $listingMega->id,
            'collected_at' => $now,
            'title' => 'Console PlayStation 5 Slim 1TB',
            'brand' => 'Sony',
            'ean' => '0711719577123',
            'price_cents' => 330000,
            'in_stock' => true,
        ]);

        $updatedTech = $ingestion->ingest([
            'store_listing_id' => $listingTech->id,
            'collected_at' => $now,
            'title' => 'PlayStation 5 Slim Digital 1TB',
            'brand' => 'Sony',
            'ean' => '0711719577123',
            'price_cents' => 320000,
            'in_stock' => true,
        ]);

        // RF-07: MegaStore e TechAPI agrupadas automaticamente no MESMO Product canônico!
        $this->assertNotNull($updatedMega->product_id);
        $this->assertSame($updatedMega->product_id, $updatedTech->product_id);
        $canonicalProductId = (int) $updatedMega->product_id;

        // RF-08: BargainShop sem EAN cria Product provisório separado
        $updatedBargain = $ingestion->ingest([
            'store_listing_id' => $listingBargain->id,
            'collected_at' => $now,
            'title' => 'PS5 Slim Bargain Promo',
            'brand' => 'Sony',
            'ean' => null,
            'price_cents' => 305000,
            'in_stock' => true,
        ]);

        $provisionalProductId = (int) $updatedBargain->product_id;
        $this->assertNotSame($canonicalProductId, $provisionalProductId);
        $this->assertTrue(Product::findOrFail($provisionalProductId)->is_provisional);

        // Valida lista pública + Cache Hit no Redis (RNF-05)
        $cacheKey = 'cache:public_list:setup-gamer-test';
        Cache::forget($cacheKey);

        $this->getJson('/api/v1/public/lists/setup-gamer-test')
            ->assertOk()
            ->assertJsonCount(2, 'products');

        $this->assertTrue(Cache::has($cacheKey));

        // Merge manual da BargainShop no produto canônico invalida o cache e remove produto provisório órfão!
        $this->actingAs($user, 'sanctum')
            ->postJson("/api/v1/listings/{$listingBargain->id}/merge", [
                'target_product_id' => $canonicalProductId,
            ])
            ->assertOk()
            ->assertJsonPath('product_id', $canonicalProductId);

        $this->assertFalse(Cache::has($cacheKey));
        $this->assertDatabaseMissing('products', ['id' => $provisionalProductId]);

        // Agora todas as 3 lojas estão comparadas no mesmo produto e o menor preço passa a ser 305000 (BargainShop)!
        $analytics = $this->actingAs($user, 'sanctum')
            ->getJson("/api/v1/products/{$canonicalProductId}?range=30d")
            ->assertOk();

        $this->assertSame(305000, $analytics->json('stats.best_current_price_cents'));
        $this->assertSame(305000, $analytics->json('stats.lowest_historical_cents'));
        $this->assertSame(360000, $analytics->json('stats.highest_historical_cents'));
        $this->assertCount(3, $analytics->json('listings'));
        $this->assertCount(3, $analytics->json('history.series'));
    }

    public function test_local_http_collector_parses_all_three_mock_store_formats(): void
    {
        Http::fake([
            '*/stores/megastore/products/item-1' => Http::response(
                '<html><head><script type="application/ld+json">{"@type":"Product","name":"Item Mega","gtin13":"7891234567890","brand":{"name":"Sony"},"offers":{"price":"1999.90","highPrice":"2299.90","priceCurrency":"BRL","availability":"https://schema.org/InStock"}}</script></head></html>',
                200
            ),
            '*/stores/techapi/products/item-1' => Http::response([
                'sku' => 'item-1',
                'title' => 'Item Tech',
                'brand' => 'Sony',
                'ean' => '7891234567890',
                'currency' => 'BRL',
                'price_cents' => 189900,
                'original_price_cents' => 229990,
                'in_stock' => true,
            ], 200),
            '*/stores/bargain/p/item-1' => Http::response(
                '<html><body><span data-brand="Sony">Sony</span><h1 class="product-title">Item Bargain</h1><div class="price-box" data-currency="BRL" data-price-cents="179900" data-original-price-cents="219900"></div><span class="stock-badge" data-in-stock="true"></span></body></html>',
                200
            ),
        ]);

        $user = User::factory()->create();
        $wl = Watchlist::query()->create(['user_id' => $user->id, 'name' => 'Teste Coletor']);

        $l1 = StoreListing::query()->create(['store_id' => $this->megastore->id, 'external_id' => 'item-1', 'canonical_url' => 'https://megastore.mock/products/item-1', 'status' => 'pending']);
        $l2 = StoreListing::query()->create(['store_id' => $this->techapi->id, 'external_id' => 'item-1', 'canonical_url' => 'https://techapi.mock/products/item-1', 'status' => 'pending']);
        $l3 = StoreListing::query()->create(['store_id' => $this->bargain->id, 'external_id' => 'item-1', 'canonical_url' => 'https://bargain.mock/p/item-1', 'status' => 'pending']);

        foreach ([$l1, $l2, $l3] as $l) {
            WatchlistItem::query()->create(['watchlist_id' => $wl->id, 'store_listing_id' => $l->id]);
        }

        /** @var LocalHttpCollectorService $collector */
        $collector = app(LocalHttpCollectorService::class);

        $r1 = $collector->collect($l1);
        $r2 = $collector->collect($l2);
        $r3 = $collector->collect($l3);

        $this->assertSame(199990, $r1->current_price_cents);
        $this->assertSame(189900, $r2->current_price_cents);
        $this->assertSame($r1->product_id, $r2->product_id);

        $this->assertSame(179900, $r3->current_price_cents);
        $this->assertTrue($r3->product->is_provisional);
    }
}
