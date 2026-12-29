<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExampleTest extends TestCase
{
    use RefreshDatabase;

    public function test_health_and_readiness_and_openapi_endpoints(): void
    {
        $this->getJson('/healthz')
            ->assertOk()
            ->assertJsonPath('status', 'ok');

        $this->getJson('/readyz')
            ->assertOk()
            ->assertJsonPath('status', 'ready')
            ->assertJsonPath('checks.postgres_timescaledb', true)
            ->assertJsonPath('checks.redis', true);

        $openApi = $this->getJson('/docs/api.json')->assertOk();
        $this->assertStringStartsWith('3.1', (string) $openApi->json('openapi'));
    }
}
