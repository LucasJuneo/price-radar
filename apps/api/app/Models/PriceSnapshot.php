<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PriceSnapshot extends Model
{
    public $timestamps = false;

    public $incrementing = false;

    protected $fillable = [
        'collected_at',
        'store_listing_id',
        'price_cents',
        'original_price_cents',
        'currency',
        'in_stock',
        'source_event_id',
    ];

    protected function casts(): array
    {
        return [
            'collected_at' => 'datetime',
            'store_listing_id' => 'integer',
            'price_cents' => 'integer',
            'original_price_cents' => 'integer',
            'in_stock' => 'boolean',
        ];
    }

    public function listing(): BelongsTo
    {
        return $this->belongsTo(StoreListing::class, 'store_listing_id');
    }
}
