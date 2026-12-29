<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class StoreListing extends Model
{
    protected $fillable = [
        'store_id',
        'product_id',
        'external_id',
        'canonical_url',
        'raw_title',
        'status',
        'current_price_cents',
        'original_price_cents',
        'currency',
        'in_stock',
        'check_interval_minutes',
        'last_checked_at',
        'next_check_at',
        'consecutive_failures',
        'last_error',
    ];

    protected function casts(): array
    {
        return [
            'current_price_cents' => 'integer',
            'original_price_cents' => 'integer',
            'in_stock' => 'boolean',
            'check_interval_minutes' => 'integer',
            'consecutive_failures' => 'integer',
            'last_checked_at' => 'datetime',
            'next_check_at' => 'datetime',
        ];
    }

    public function store(): BelongsTo
    {
        return $this->belongsTo(Store::class);
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function snapshots(): HasMany
    {
        return $this->hasMany(PriceSnapshot::class);
    }

    public function watchlistItems(): HasMany
    {
        return $this->hasMany(WatchlistItem::class);
    }
}
