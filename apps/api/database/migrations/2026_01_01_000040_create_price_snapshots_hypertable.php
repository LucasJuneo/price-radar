<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement(<<<'SQL'
            CREATE TABLE price_snapshots (
                collected_at TIMESTAMPTZ NOT NULL,
                store_listing_id BIGINT NOT NULL REFERENCES store_listings(id) ON DELETE CASCADE,
                price_cents BIGINT NOT NULL,
                original_price_cents BIGINT NULL,
                currency CHAR(3) NOT NULL DEFAULT 'BRL',
                in_stock BOOLEAN NOT NULL DEFAULT TRUE,
                source_event_id UUID NULL,
                PRIMARY KEY (store_listing_id, collected_at)
            )
        SQL);

        DB::statement(<<<'SQL'
            SELECT create_hypertable(
                'price_snapshots',
                by_range('collected_at', INTERVAL '7 days'),
                if_not_exists => TRUE
            )
        SQL);

        DB::statement(<<<'SQL'
            CREATE INDEX price_snapshots_source_event_idx
            ON price_snapshots (source_event_id)
            WHERE source_event_id IS NOT NULL
        SQL);
    }

    public function down(): void
    {
        Schema::dropIfExists('price_snapshots');
    }
};
