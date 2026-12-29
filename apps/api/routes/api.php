<?php

use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\ProductController;
use App\Http\Controllers\Api\V1\PublicWatchlistController;
use App\Http\Controllers\Api\V1\StoreController;
use App\Http\Controllers\Api\V1\WatchlistController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Autenticação pública
    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/login', [AuthController::class, 'login']);

    // Listas públicas compartilhadas (cache Redis)
    Route::get('/public/lists/{shareSlug}', [PublicWatchlistController::class, 'show']);
    Route::get('/public/lists/{shareSlug}/products/{product}', [PublicWatchlistController::class, 'showProduct']);

    // Rotas autenticadas via Laravel Sanctum (Bearer Token)
    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);

        Route::get('/stores', [StoreController::class, 'index']);

        Route::get('/watchlists', [WatchlistController::class, 'index']);
        Route::post('/watchlists', [WatchlistController::class, 'store']);
        Route::get('/watchlists/{watchlist}', [WatchlistController::class, 'show']);
        Route::patch('/watchlists/{watchlist}', [WatchlistController::class, 'update']);
        Route::delete('/watchlists/{watchlist}', [WatchlistController::class, 'destroy']);

        Route::post('/watchlists/{watchlist}/items', [WatchlistController::class, 'addItem']);
        Route::delete('/watchlists/{watchlist}/items/{item}', [WatchlistController::class, 'removeItem']);

        Route::get('/products/{product}', [ProductController::class, 'show']);
        Route::post('/listings/{listing}/merge', [ProductController::class, 'mergeListing']);
    });
});
