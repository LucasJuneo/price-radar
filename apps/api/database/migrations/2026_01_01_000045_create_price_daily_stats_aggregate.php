<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * TimescaleDB exige que Continuous Aggregates sejam criadas fora de blocos BEGIN/COMMIT.
     */
    public $withinTransaction = false;

    public function up(): void
    {
        DB::statement(<<<'SQL'
            CREATE MATERIALIZED VIEW IF NOT EXISTS price_daily_stats
            WITH (timescaledb.continuous, timescaledb.materialized_only = false) AS
            SELECT
                time_bucket('1 day', collected_at) AS bucket_day,
                store_listing_id,
                MIN(price_cents) AS min_price_cents,
                MAX(price_cents) AS max_price_cents,
                ROUND(AVG(price_cents))::BIGINT AS avg_price_cents,
                LAST(price_cents, collected_at) AS close_price_cents,
                COUNT(*) AS sample_count
            FROM price_snapshots
            GROUP BY bucket_day, store_listing_id
            WITH NO DATA
        SQL);

        DB::statement(<<<'SQL'
            SELECT add_continuous_aggregate_policy(
                'price_daily_stats',
                start_offset => INTERVAL '90 days',
                end_offset => INTERVAL '1 hour',
                schedule_interval => INTERVAL '30 minutes',
                if_not_exists => TRUE
            )
        SQL);
    }

    public function down(): void
    {
        DB::statement('DROP MATERIALIZED VIEW IF EXISTS price_daily_stats CASCADE');
    }
};
