<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table): void {
            $table->id();
            $table->string('ean', 14)->nullable();
            $table->string('canonical_title', 255);
            $table->string('brand', 120)->nullable();
            $table->string('image_url', 500)->nullable();
            $table->boolean('is_provisional')->default(false);
            $table->timestampsTz();
        });

        DB::statement('CREATE UNIQUE INDEX products_ean_unique_idx ON products (ean) WHERE ean IS NOT NULL');
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
