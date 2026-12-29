<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('outbox_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_id')->unique();
            $table->string('routing_key', 120);
            $table->jsonb('payload');
            $table->jsonb('headers');
            $table->string('status', 20)->default('pending'); // pending|published|failed
            $table->unsignedInteger('attempts')->default(0);
            $table->timestampTz('created_at')->useCurrent();
            $table->timestampTz('published_at')->nullable();
        });

        DB::statement("CREATE INDEX outbox_events_pending_idx ON outbox_events (created_at) WHERE status = 'pending'");
    }

    public function down(): void
    {
        Schema::dropIfExists('outbox_events');
    }
};
