<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;
use Throwable;

class HealthController extends Controller
{
    public function healthz(): JsonResponse
    {
        return response()->json([
            'status' => 'ok',
            'service' => 'price-radar-api',
            'timestamp' => now()->toIso8601String(),
        ]);
    }

    public function readyz(): JsonResponse
    {
        $checks = [
            'postgres_timescaledb' => false,
            'redis' => false,
        ];

        try {
            $ext = DB::selectOne("SELECT extversion FROM pg_extension WHERE extname = 'timescaledb'");
            $checks['postgres_timescaledb'] = $ext !== null;
        } catch (Throwable) {
            $checks['postgres_timescaledb'] = false;
        }

        try {
            $pong = Redis::connection()->ping();
            $checks['redis'] = $pong === true || str_contains(strtolower((string) $pong), 'pong') || $pong === 1;
        } catch (Throwable) {
            $checks['redis'] = false;
        }

        $allHealthy = ! in_array(false, $checks, true);

        return response()->json([
            'status' => $allHealthy ? 'ready' : 'degraded',
            'checks' => $checks,
        ], $allHealthy ? 200 : 503);
    }
}
