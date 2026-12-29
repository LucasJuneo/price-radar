<?php

use App\Http\Controllers\HealthController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => response()->json([
    'service' => 'Price Radar Core API',
    'version' => 'v1',
    'openapi_ui' => url('/docs/api'),
    'openapi_json' => url('/docs/api.json'),
]));

Route::get('/healthz', [HealthController::class, 'healthz']);
Route::get('/readyz', [HealthController::class, 'readyz']);
