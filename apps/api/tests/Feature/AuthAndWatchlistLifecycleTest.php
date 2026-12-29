<?php

namespace Tests\Feature;

use App\Models\OutboxEvent;
use App\Models\Store;
use App\Models\StoreListing;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthAndWatchlistLifecycleTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Store::query()->create([
            'slug' => 'megastore',
            'name' => 'MegaStore Brasil',
            'base_domain' => 'megastore.mock',
            'adapter_type' => 'html_jsonld',
            'rate_limit_rpm' => 60,
            'is_active' => true,
        ]);
    }

    public function test_sanctum_registration_login_me_and_logout(): void
    {
        $reg = $this->postJson('/api/v1/auth/register', [
            'name' => 'Ana Engenheira',
            'email' => 'ana@priceradar.dev',
            'password' => 'segredo123',
            'password_confirmation' => 'segredo123',
        ])->assertCreated();

        $token = (string) $reg->json('token');
        $this->assertNotEmpty($token);

        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'ana@priceradar.dev');

        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/v1/auth/logout')
            ->assertOk();

        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', "Bearer {$token}")
            ->getJson('/api/v1/auth/me')
            ->assertUnauthorized();
    }

    public function test_url_canonicalization_and_ssrf_protection(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('test')->plainTextToken;

        $wlId = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/v1/watchlists', ['name' => 'Setup'])
            ->assertCreated()
            ->json('watchlist.id');

        // Rejeita domínio externo não suportado
        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson("/api/v1/watchlists/{$wlId}/items", [
                'url' => 'https://loja-desconhecida.com.br/products/ps5',
            ])
            ->assertStatus(422);

        // Rejeita IP privado arbitrário (proteção SSRF — RNF-06)
        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson("/api/v1/watchlists/{$wlId}/items", [
                'url' => 'http://169.254.169.254/latest/meta-data/',
            ])
            ->assertStatus(422);

        // Limpa parâmetros de tracking e cria oferta pending + outbox_event
        $res = $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson("/api/v1/watchlists/{$wlId}/items", [
                'url' => 'https://www.megastore.mock/products/PS5-Slim-1TB/?utm_source=ads&fbclid=abc123#topo',
            ])
            ->assertStatus(202);

        $this->assertFalse((bool) $res->json('deduplicated'));
        $this->assertSame('https://megastore.mock/products/ps5-slim-1tb', $res->json('listing.canonical_url'));

        $this->assertDatabaseHas('outbox_events', [
            'routing_key' => 'price.check.immediate',
            'status' => 'pending',
        ]);
    }

    public function test_global_deduplication_automatic_pause_and_reactivation(): void
    {
        $userA = User::factory()->create();
        $userB = User::factory()->create();

        $wlA = $this->actingAs($userA, 'sanctum')
            ->postJson('/api/v1/watchlists', ['name' => 'Lista A'])
            ->json('watchlist.id');

        $wlB = $this->actingAs($userB, 'sanctum')
            ->postJson('/api/v1/watchlists', ['name' => 'Lista B'])
            ->json('watchlist.id');

        // User A cadastra pela 1ª vez -> 202 Accepted
        $first = $this->actingAs($userA, 'sanctum')
            ->postJson("/api/v1/watchlists/{$wlA}/items", [
                'url' => 'https://megastore.mock/products/ps5-slim-1tb',
            ])
            ->assertStatus(202);

        $listingId = (int) $first->json('listing.id');
        $itemAId = (int) $first->json('item.id');

        // Simula oferta já coletada/ativa
        StoreListing::query()->whereKey($listingId)->update([
            'status' => 'active',
            'current_price_cents' => 329990,
        ]);

        // User B cadastra o MESMO produto com query string diferente -> 200 OK deduplicado!
        $second = $this->actingAs($userB, 'sanctum')
            ->postJson("/api/v1/watchlists/{$wlB}/items", [
                'url' => 'https://megastore.mock/products/ps5-slim-1tb?utm_campaign=blackfriday',
            ])
            ->assertOk()
            ->assertJsonPath('deduplicated', true);

        $itemBId = (int) $second->json('item.id');
        $this->assertSame($listingId, (int) $second->json('listing.id'));

        // User A remove da sua lista -> ainda há User B, portanto NÃO pausa
        $this->actingAs($userA, 'sanctum')
            ->deleteJson("/api/v1/watchlists/{$wlA}/items/{$itemAId}")
            ->assertOk()
            ->assertJsonPath('listing_paused', false);

        $this->assertSame('active', StoreListing::findOrFail($listingId)->status);

        // User B (último seguidor) remove -> pausa automaticamente (RF-10)!
        $this->actingAs($userB, 'sanctum')
            ->deleteJson("/api/v1/watchlists/{$wlB}/items/{$itemBId}")
            ->assertOk()
            ->assertJsonPath('listing_paused', true);

        $this->assertSame('paused', StoreListing::findOrFail($listingId)->status);

        $outboxBefore = OutboxEvent::count();

        // User A volta a monitorar -> reativa oferta e gera novo evento Outbox!
        $this->actingAs($userA, 'sanctum')
            ->postJson("/api/v1/watchlists/{$wlA}/items", [
                'url' => 'https://megastore.mock/products/ps5-slim-1tb',
            ])
            ->assertStatus(200);

        $this->assertSame('active', StoreListing::findOrFail($listingId)->status);
        $this->assertSame($outboxBefore + 1, OutboxEvent::count());
    }
}
