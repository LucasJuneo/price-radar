<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('store_listings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('store_id')->constrained('stores')->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->string('external_id', 160);
            $table->string('canonical_url', 500);
            $table->string('raw_title', 255)->nullable();
            $table->string('status', 20)->default('pending'); // pending|active|paused|error
            $table->bigInteger('current_price_cents')->nullable();
            $table->bigInteger('original_price_cents')->nullable();
            $table->char('currency', 3)->default('BRL');
            $table->boolean('in_stock')->default(true);
            $table->unsignedInteger('check_interval_minutes')->default(360);
            $table->timestampTz('last_checked_at')->nullable();
            $table->timestampTz('next_check_at')->nullable();
            $table->unsignedInteger('consecutive_failures')->default(0);
            $table->string('last_error', 500)->nullable();
            $table->timestampsTz();

            $table->unique(['store_id', 'external_id'], 'store_listings_store_external_unique');
            $table->index('product_id');
        });

        DB::statement("CREATE INDEX store_listings_due_idx ON store_listings (next_check_at) WHERE status = 'active'");
    }

    public function down(): void
    {
        Schema::dropIfExists('store_listings');
    }
};
