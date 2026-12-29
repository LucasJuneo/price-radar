<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\Store;
use App\Models\StoreListing;
use App\Models\User;
use App\Models\Watchlist;
use App\Models\WatchlistItem;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        // 1. Lojas suportadas (alinhadas ao Mock Marketplace)
        $megastore = Store::query()->updateOrCreate(
            ['slug' => 'megastore'],
            [
                'name' => 'MegaStore Brasil',
                'base_domain' => 'megastore.mock',
                'adapter_type' => 'html_jsonld',
                'rate_limit_rpm' => 60,
                'is_active' => true,
            ]
        );

        $techapi = Store::query()->updateOrCreate(
            ['slug' => 'techapi'],
            [
                'name' => 'TechAPI Direct',
                'base_domain' => 'techapi.mock',
                'adapter_type' => 'rest_json',
                'rate_limit_rpm' => 120,
                'is_active' => true,
            ]
        );

        $bargain = Store::query()->updateOrCreate(
            ['slug' => 'bargain'],
            [
                'name' => 'BargainShop Ofertas',
                'base_domain' => 'bargain.mock',
                'adapter_type' => 'html_css',
                'rate_limit_rpm' => 45,
                'is_active' => true,
            ]
        );

        // 2. Usuário Demo
        $demoUser = User::query()->updateOrCreate(
            ['email' => 'demo@priceradar.dev'],
            [
                'name' => 'Lucas Demo',
                'password' => 'password123',
            ]
        );

        // 3. Watchlists temáticas (1 pública com slug determinístico + 1 privada)
        $publicList = Watchlist::query()->updateOrCreate(
            ['user_id' => $demoUser->id, 'share_slug' => 'setup-gamer-dev'],
            [
                'name' => 'Setup Gamer & Dev',
                'description' => 'Console, monitor QHD 180Hz e áudio ANC comparados automaticamente entre múltiplas lojas.',
                'is_public' => true,
            ]
        );

        $privateList = Watchlist::query()->updateOrCreate(
            ['user_id' => $demoUser->id, 'name' => 'Upgrade Workstation'],
            [
                'description' => 'Lista privada de armazenamento NVMe e periféricos para home office.',
                'is_public' => false,
                'share_slug' => null,
            ]
        );

        // 4. Produtos Canônicos (EAN) + 1 Produto Provisório da BargainShop (sem EAN, pronto para testar Merge Manual!)
        $ps5 = Product::query()->updateOrCreate(
            ['ean' => '0711719577123'],
            [
                'canonical_title' => 'Console PlayStation 5 Slim 1TB Edição Digital',
                'brand' => 'Sony',
                'image_url' => '/mock/assets/ps5-slim-1tb.svg',
                'is_provisional' => false,
            ]
        );

        $monitor = Product::query()->updateOrCreate(
            ['ean' => '8806091970558'],
            [
                'canonical_title' => 'Monitor Gamer LG UltraGear 27" QHD Nano IPS 180Hz 1ms',
                'brand' => 'LG',
                'image_url' => '/mock/assets/monitor-lg-ultragear-27.svg',
                'is_provisional' => false,
            ]
        );

        $headphone = Product::query()->updateOrCreate(
            ['ean' => '4548736132580'],
            [
                'canonical_title' => 'Headphone Bluetooth Sony WH-1000XM5 Cancelamento de Ruído',
                'brand' => 'Sony',
                'image_url' => '/mock/assets/sony-wh1000xm5.svg',
                'is_provisional' => false,
            ]
        );

        $ssd = Product::query()->updateOrCreate(
            ['ean' => '8806094207149'],
            [
                'canonical_title' => 'SSD NVMe Samsung 990 PRO 2TB M.2 PCIe 4.0 Leitura 7450MB/s',
                'brand' => 'Samsung',
                'image_url' => '/mock/assets/samsung-990-pro-2tb.svg',
                'is_provisional' => false,
            ]
        );

        $provisionalBargainPs5 = Product::query()->firstOrCreate(
            [
                'canonical_title' => 'PS5 Slim Digital 1TB Branco SSD Ultra-Rápido - Nacional',
                'is_provisional' => true,
            ],
            [
                'ean' => null,
                'brand' => 'Sony',
                'image_url' => '/mock/assets/ps5-slim-1tb.svg',
            ]
        );

        $now = CarbonImmutable::now();

        $listingsSpec = [
            // PS5 (MegaStore + TechAPI agrupados por EAN; BargainShop provisório sem EAN)
            [
                'store' => $megastore,
                'product' => $ps5,
                'external_id' => 'ps5-slim-1tb',
                'url' => 'https://megastore.mock/products/ps5-slim-1tb',
                'title' => $ps5->canonical_title,
                'base_cents' => 354900,
                'current_cents' => 329990,
                'original_cents' => 379990,
                'watchlists' => [$publicList],
                'phase_shift' => 0.0,
            ],
            [
                'store' => $techapi,
                'product' => $ps5,
                'external_id' => 'ps5-slim-1tb',
                'url' => 'https://techapi.mock/products/ps5-slim-1tb',
                'title' => $ps5->canonical_title,
                'base_cents' => 342900,
                'current_cents' => 319900,
                'original_cents' => 379990,
                'watchlists' => [$publicList],
                'phase_shift' => 1.1,
            ],
            [
                'store' => $bargain,
                'product' => $provisionalBargainPs5,
                'external_id' => 'ps5-slim-1tb',
                'url' => 'https://bargain.mock/p/ps5-slim-1tb',
                'title' => $provisionalBargainPs5->canonical_title,
                'base_cents' => 334900,
                'current_cents' => 309900,
                'original_cents' => 379990,
                'watchlists' => [$publicList],
                'phase_shift' => 2.2,
            ],
            // Monitor LG UltraGear 27" (MegaStore + TechAPI)
            [
                'store' => $megastore,
                'product' => $monitor,
                'external_id' => 'monitor-lg-ultragear-27',
                'url' => 'https://megastore.mock/products/monitor-lg-ultragear-27',
                'title' => $monitor->canonical_title,
                'base_cents' => 176900,
                'current_cents' => 164990,
                'original_cents' => 199990,
                'watchlists' => [$publicList],
                'phase_shift' => 0.5,
            ],
            [
                'store' => $techapi,
                'product' => $monitor,
                'external_id' => 'monitor-lg-ultragear-27',
                'url' => 'https://techapi.mock/products/monitor-lg-ultragear-27',
                'title' => $monitor->canonical_title,
                'base_cents' => 169900,
                'current_cents' => 158900,
                'original_cents' => 199990,
                'watchlists' => [$publicList],
                'phase_shift' => 1.7,
            ],
            // Sony WH-1000XM5
            [
                'store' => $techapi,
                'product' => $headphone,
                'external_id' => 'sony-wh1000xm5',
                'url' => 'https://techapi.mock/products/sony-wh1000xm5',
                'title' => $headphone->canonical_title,
                'base_cents' => 214900,
                'current_cents' => 198990,
                'original_cents' => 249900,
                'watchlists' => [$publicList, $privateList],
                'phase_shift' => 0.9,
            ],
            // Samsung 990 PRO 2TB (lista privada)
            [
                'store' => $megastore,
                'product' => $ssd,
                'external_id' => 'samsung-990-pro-2tb',
                'url' => 'https://megastore.mock/products/samsung-990-pro-2tb',
                'title' => $ssd->canonical_title,
                'base_cents' => 125900,
                'current_cents' => 119990,
                'original_cents' => 139990,
                'watchlists' => [$privateList],
                'phase_shift' => 0.3,
            ],
            [
                'store' => $techapi,
                'product' => $ssd,
                'external_id' => 'samsung-990-pro-2tb',
                'url' => 'https://techapi.mock/products/samsung-990-pro-2tb',
                'title' => $ssd->canonical_title,
                'base_cents' => 119900,
                'current_cents' => 112900,
                'original_cents' => 139990,
                'watchlists' => [$privateList],
                'phase_shift' => 1.5,
            ],
        ];

        $snapshotBatch = [];

        foreach ($listingsSpec as $spec) {
            $listing = StoreListing::query()->updateOrCreate(
                [
                    'store_id' => $spec['store']->id,
                    'external_id' => $spec['external_id'],
                ],
                [
                    'product_id' => $spec['product']->id,
                    'canonical_url' => $spec['url'],
                    'raw_title' => $spec['title'],
                    'status' => 'active',
                    'current_price_cents' => $spec['current_cents'],
                    'original_price_cents' => $spec['original_cents'],
                    'currency' => 'BRL',
                    'in_stock' => true,
                    'check_interval_minutes' => 2,
                    'last_checked_at' => $now,
                    'next_check_at' => $now->addMinutes(2),
                ]
            );

            foreach ($spec['watchlists'] as $wl) {
                WatchlistItem::query()->firstOrCreate(
                    [
                        'watchlist_id' => $wl->id,
                        'store_listing_id' => $listing->id,
                    ],
                    ['created_at' => $now]
                );
            }

            // Gera 90 dias de snapshots diários (dias 90 até 8 atrás)
            for ($day = 90; $day >= 8; $day--) {
                $ts = $now->subDays($day)->startOfDay()->addHours(12);
                $wave = sin(($day / 7.5) + $spec['phase_shift']) * 0.055;
                $trend = ($day / 90.0) * 0.04; // leve tendência de queda ao longo dos 90 dias
                // Simula Black Friday / promoção pontual perto de 30 dias atrás
                $promoDrop = ($day >= 27 && $day <= 30) ? -0.09 : 0.0;

                $simulatedCents = (int) round(($spec['base_cents'] * (1.0 + $wave + $trend + $promoDrop)) / 10) * 10;
                $iso = $ts->toIso8601String();

                $snapshotBatch["{$listing->id}:{$iso}"] = [
                    'collected_at' => $iso,
                    'store_listing_id' => $listing->id,
                    'price_cents' => max(1000, $simulatedCents),
                    'original_price_cents' => $spec['original_cents'],
                    'currency' => 'BRL',
                    'in_stock' => true,
                    'source_event_id' => null,
                ];
            }

            // Pontos a cada 6h nos últimos 7 dias para enriquecer a janela '7d'
            for ($hoursAgo = 168; $hoursAgo >= 6; $hoursAgo -= 6) {
                $ts = $now->subHours($hoursAgo)->startOfHour();
                $wave = sin(($hoursAgo / 18.0) + $spec['phase_shift']) * 0.025;
                $simulatedCents = (int) round(($spec['current_cents'] * (1.02 + $wave)) / 10) * 10;
                $iso = $ts->toIso8601String();

                $snapshotBatch["{$listing->id}:{$iso}"] = [
                    'collected_at' => $iso,
                    'store_listing_id' => $listing->id,
                    'price_cents' => max(1000, $simulatedCents),
                    'original_price_cents' => $spec['original_cents'],
                    'currency' => 'BRL',
                    'in_stock' => true,
                    'source_event_id' => null,
                ];
            }

            // Snapshot atual exato
            $nowIso = $now->startOfMinute()->toIso8601String();
            $snapshotBatch["{$listing->id}:{$nowIso}"] = [
                'collected_at' => $nowIso,
                'store_listing_id' => $listing->id,
                'price_cents' => $spec['current_cents'],
                'original_price_cents' => $spec['original_cents'],
                'currency' => 'BRL',
                'in_stock' => true,
                'source_event_id' => null,
            ];
        }

        foreach (array_chunk(array_values($snapshotBatch), 300) as $chunk) {
            DB::table('price_snapshots')->upsert(
                $chunk,
                ['store_listing_id', 'collected_at'],
                ['price_cents', 'original_price_cents', 'in_stock']
            );
        }
    }
}
