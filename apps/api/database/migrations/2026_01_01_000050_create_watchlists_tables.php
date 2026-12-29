<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('watchlists', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('description', 500)->nullable();
            $table->boolean('is_public')->default(false);
            $table->string('share_slug', 80)->nullable()->unique();
            $table->timestampsTz();

            $table->index('user_id');
        });

        Schema::create('watchlist_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('watchlist_id')->constrained('watchlists')->cascadeOnDelete();
            $table->foreignId('store_listing_id')->constrained('store_listings')->cascadeOnDelete();
            $table->string('custom_label', 120)->nullable();
            $table->timestampTz('created_at')->useCurrent();

            $table->unique(['watchlist_id', 'store_listing_id'], 'watchlist_items_list_listing_unique');
            $table->index('store_listing_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('watchlist_items');
        Schema::dropIfExists('watchlists');
    }
};
