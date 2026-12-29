<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Collector Driver (Transição Fase 1 -> Fase 2)
    |--------------------------------------------------------------------------
    | 'local_http'      : Fase 1 — grava outbox_events e coleta via HTTP direto
    |                     no Mock Marketplace (pós-resposta + scheduler).
    | 'rabbitmq_outbox' : Fase 2 — delega 100% ao Outbox Relay + Go Collector.
    */
    'collector_driver' => env('COLLECTOR_DRIVER', 'local_http'),

    'mock_marketplace_base_url' => rtrim(
        env('MOCK_MARKETPLACE_BASE_URL', 'http://mock-marketplace:8080'),
        '/'
    ),

    'default_check_interval_minutes' => (int) env('DEFAULT_CHECK_INTERVAL_MINUTES', 2),

    'public_list_cache_ttl_seconds' => (int) env('PUBLIC_LIST_CACHE_TTL_SECONDS', 300),
];
