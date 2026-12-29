<?php

namespace App\Services;

use App\Models\Store;
use App\Models\StoreListing;
use Illuminate\Validation\ValidationException;

class UrlCanonicalizerService
{
    /**
     * Valida domínio (proteção SSRF via allowlist), limpa tracking params e extrai external_id.
     *
     * @return array{store: Store, external_id: string, canonical_url: string, fetch_url: string}
     */
    public function canonicalize(string $rawUrl): array
    {
        $trimmed = trim($rawUrl);
        $parts = parse_url($trimmed);

        if ($parts === false || empty($parts['scheme']) || empty($parts['host'])) {
            throw ValidationException::withMessages([
                'url' => ['Informe uma URL HTTP/HTTPS válida de uma loja suportada.'],
            ]);
        }

        $scheme = strtolower($parts['scheme']);
        if (! in_array($scheme, ['http', 'https'], true)) {
            throw ValidationException::withMessages([
                'url' => ['Apenas protocolos http e https são permitidos.'],
            ]);
        }

        $host = strtolower($parts['host']);
        $host = preg_replace('/^www\./', '', $host) ?? $host;
        $path = '/' . ltrim($parts['path'] ?? '', '/');

        // Bloqueia endereços IP literais arbitrários (proteção SSRF — RNF-06)
        $isLocalMockHost = in_array($host, ['localhost', '127.0.0.1', 'mock-marketplace'], true);
        if (filter_var($host, FILTER_VALIDATE_IP) !== false && $host !== '127.0.0.1') {
            throw ValidationException::withMessages([
                'url' => ['Endereços IP diretos não são permitidos por política de segurança (SSRF).'],
            ]);
        }

        $store = null;
        $externalId = null;

        if ($isLocalMockHost) {
            if (! app()->environment(['local', 'testing'])) {
                throw ValidationException::withMessages([
                    'url' => ['Hosts locais do simulador não são permitidos neste ambiente.'],
                ]);
            }

            if (preg_match('#^/stores/([a-z0-9_-]+)/(?:products|p|api/v1/items)/([a-zA-Z0-9][a-zA-Z0-9_-]{1,120})/?$#', $path, $matches)) {
                $store = Store::query()
                    ->where('slug', strtolower($matches[1]))
                    ->where('is_active', true)
                    ->first();
                $externalId = strtolower($matches[2]);
            }
        } else {
            $store = Store::query()
                ->where('base_domain', $host)
                ->where('is_active', true)
                ->first();

            if ($store && preg_match('#^/(?:stores/' . preg_quote($store->slug, '#') . '/)?(?:products|p|api/v1/items)/([a-zA-Z0-9][a-zA-Z0-9_-]{1,120})/?$#', $path, $matches)) {
                $externalId = strtolower($matches[1]);
            }
        }

        if (! $store) {
            throw ValidationException::withMessages([
                'url' => ['Domínio de loja não suportado. Utilize uma das lojas ativas no Price Radar.'],
            ]);
        }

        if (! $externalId) {
            throw ValidationException::withMessages([
                'url' => ["Não foi possível identificar o produto na URL da loja {$store->name}."],
            ]);
        }

        $canonicalUrl = $this->buildCanonicalUrl($store, $externalId);
        $fetchUrl = $this->buildMockFetchUrl($store->slug, $externalId);

        return [
            'store' => $store,
            'external_id' => $externalId,
            'canonical_url' => $canonicalUrl,
            'fetch_url' => $fetchUrl,
        ];
    }

    public function buildCanonicalUrl(Store $store, string $externalId): string
    {
        return match ($store->slug) {
            'bargain' => "https://{$store->base_domain}/p/{$externalId}",
            default => "https://{$store->base_domain}/products/{$externalId}",
        };
    }

    public function buildMockFetchUrl(string $storeSlug, string $externalId): string
    {
        $base = (string) config('priceradar.mock_marketplace_base_url', 'http://mock-marketplace:8080');

        return match ($storeSlug) {
            'bargain' => "{$base}/stores/bargain/p/{$externalId}",
            default => "{$base}/stores/{$storeSlug}/products/{$externalId}",
        };
    }

    public function buildMockFetchUrlForListing(StoreListing $listing): string
    {
        $listing->loadMissing('store');

        return $this->buildMockFetchUrl($listing->store->slug, $listing->external_id);
    }
}
