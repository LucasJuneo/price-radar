<?php

namespace App\Services\Collectors;

use App\Models\OutboxEvent;
use App\Models\StoreListing;
use App\Services\PriceIngestionService;
use App\Services\UrlCanonicalizerService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

class LocalHttpCollectorService
{
    public function __construct(
        private readonly UrlCanonicalizerService $canonicalizer,
        private readonly PriceIngestionService $ingestion,
    ) {}

    public function collect(StoreListing $listing, ?string $outboxEventId = null): StoreListing
    {
        $listing->loadMissing('store');
        $fetchUrl = $this->canonicalizer->buildMockFetchUrlForListing($listing);

        try {
            $response = Http::timeout(5)
                ->accept('*/*')
                ->get($fetchUrl);

            if (! $response->successful()) {
                throw new RuntimeException("HTTP {$response->status()} ao consultar {$listing->store->name}");
            }

            $parsed = match ($listing->store->adapter_type) {
                'html_jsonld' => $this->parseJsonLdHtml($response->body()),
                'rest_json' => $this->parseRestJson($response->json()),
                'html_css' => $this->parseSimpleHtml($response->body()),
                default => throw new RuntimeException("Adapter desconhecido: {$listing->store->adapter_type}"),
            };

            $sourceEventId = $outboxEventId ?? (string) Str::uuid7();

            $updated = $this->ingestion->ingest([
                'store_listing_id' => $listing->id,
                'collected_at' => CarbonImmutable::now(),
                'title' => $parsed['title'],
                'brand' => $parsed['brand'],
                'ean' => $parsed['ean'],
                'image_url' => $parsed['image_url'],
                'currency' => $parsed['currency'],
                'price_cents' => $parsed['price_cents'],
                'original_price_cents' => $parsed['original_price_cents'],
                'in_stock' => $parsed['in_stock'],
                'source_event_id' => $sourceEventId,
            ]);

            $this->markOutboxPublished($listing->id, $outboxEventId);

            return $updated;
        } catch (Throwable $e) {
            $failures = $listing->consecutive_failures + 1;
            $nextStatus = ($listing->status === 'pending' || $failures >= 3) ? 'error' : $listing->status;

            $listing->update([
                'consecutive_failures' => $failures,
                'last_error' => Str::limit($e->getMessage(), 480),
                'status' => $nextStatus,
                'last_checked_at' => CarbonImmutable::now(),
                'next_check_at' => CarbonImmutable::now()->addMinutes(2),
            ]);

            return $listing->fresh(['store', 'product']);
        }
    }

    /**
     * @return array{title: string, brand: ?string, ean: ?string, image_url: ?string, currency: string, price_cents: int, original_price_cents: ?int, in_stock: bool}
     */
    private function parseJsonLdHtml(string $html): array
    {
        if (! preg_match('#<script[^>]*type=["\']application/ld\+json["\'][^>]*>(.*?)</script>#is', $html, $matches)) {
            throw new RuntimeException('Bloco JSON-LD não encontrado na resposta da loja.');
        }

        $data = json_decode(trim($matches[1]), true);
        if (! is_array($data)) {
            throw new RuntimeException('JSON-LD inválido na página da loja.');
        }

        $offers = is_array($data['offers'] ?? null) ? $data['offers'] : [];
        $priceFloat = (float) ($offers['price'] ?? 0);
        if ($priceFloat <= 0) {
            throw new RuntimeException('Preço ausente no bloco JSON-LD.');
        }

        $highFloat = isset($offers['highPrice']) ? (float) $offers['highPrice'] : null;
        $availability = (string) ($offers['availability'] ?? 'InStock');

        $brand = is_array($data['brand'] ?? null)
            ? ($data['brand']['name'] ?? null)
            : ($data['brand'] ?? null);

        return [
            'title' => (string) ($data['name'] ?? 'Produto sem título'),
            'brand' => is_string($brand) ? $brand : null,
            'ean' => ! empty($data['gtin13']) ? (string) $data['gtin13'] : (! empty($data['ean']) ? (string) $data['ean'] : null),
            'image_url' => ! empty($data['image']) ? (string) $data['image'] : null,
            'currency' => (string) ($offers['priceCurrency'] ?? 'BRL'),
            'price_cents' => (int) round($priceFloat * 100),
            'original_price_cents' => $highFloat && $highFloat > 0 ? (int) round($highFloat * 100) : null,
            'in_stock' => str_contains($availability, 'InStock'),
        ];
    }

    /**
     * @param  mixed  $json
     * @return array{title: string, brand: ?string, ean: ?string, image_url: ?string, currency: string, price_cents: int, original_price_cents: ?int, in_stock: bool}
     */
    private function parseRestJson(mixed $json): array
    {
        if (! is_array($json) || empty($json['price_cents'])) {
            throw new RuntimeException('Payload JSON inválido retornado pela API da loja.');
        }

        return [
            'title' => (string) ($json['title'] ?? 'Produto TechAPI'),
            'brand' => ! empty($json['brand']) ? (string) $json['brand'] : null,
            'ean' => ! empty($json['ean']) ? (string) $json['ean'] : null,
            'image_url' => ! empty($json['image_url']) ? (string) $json['image_url'] : null,
            'currency' => (string) ($json['currency'] ?? 'BRL'),
            'price_cents' => (int) $json['price_cents'],
            'original_price_cents' => isset($json['original_price_cents']) ? (int) $json['original_price_cents'] : null,
            'in_stock' => (bool) ($json['in_stock'] ?? true),
        ];
    }

    /**
     * @return array{title: string, brand: ?string, ean: ?string, image_url: ?string, currency: string, price_cents: int, original_price_cents: ?int, in_stock: bool}
     */
    private function parseSimpleHtml(string $html): array
    {
        if (! preg_match('#data-price-cents=["\'](\d+)["\']#i', $html, $priceMatch)) {
            throw new RuntimeException('Atributo data-price-cents não encontrado no HTML da loja.');
        }

        $title = 'Oferta BargainShop';
        if (preg_match('#<h1[^>]*class=["\'][^"\']*product-title[^"\']*["\'][^>]*>(.*?)</h1>#is', $html, $titleMatch)) {
            $title = trim(html_entity_decode(strip_tags($titleMatch[1])));
        }

        $brand = null;
        if (preg_match('#data-brand=["\']([^"\']+)["\']#i', $html, $brandMatch)) {
            $brand = html_entity_decode($brandMatch[1]);
        }

        $imageUrl = null;
        if (preg_match('#<img[^>]*class=["\'][^"\']*product-image[^"\']*["\'][^>]*src=["\']([^"\']+)["\']#i', $html, $imgMatch)) {
            $imageUrl = $imgMatch[1];
        }

        $originalCents = null;
        if (preg_match('#data-original-price-cents=["\'](\d+)["\']#i', $html, $origMatch)) {
            $originalCents = (int) $origMatch[1];
        }

        $currency = 'BRL';
        if (preg_match('#data-currency=["\']([A-Z]{3})["\']#i', $html, $currMatch)) {
            $currency = $currMatch[1];
        }

        $inStock = true;
        if (preg_match('#data-in-stock=["\'](true|false)["\']#i', $html, $stockMatch)) {
            $inStock = strtolower($stockMatch[1]) === 'true';
        }

        return [
            'title' => $title,
            'brand' => $brand,
            'ean' => null,
            'image_url' => $imageUrl,
            'currency' => $currency,
            'price_cents' => (int) $priceMatch[1],
            'original_price_cents' => $originalCents,
            'in_stock' => $inStock,
        ];
    }

    private function markOutboxPublished(int $listingId, ?string $eventId): void
    {
        $query = OutboxEvent::query()->where('status', 'pending');

        if ($eventId) {
            $query->where('event_id', $eventId);
        } else {
            $query->where('payload->store_listing_id', $listingId);
        }

        $query->update([
            'status' => 'published',
            'attempts' => 1,
            'published_at' => CarbonImmutable::now(),
        ]);
    }
}
