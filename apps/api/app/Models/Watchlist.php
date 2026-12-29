<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Watchlist extends Model
{
    protected $fillable = [
        'user_id',
        'name',
        'description',
        'is_public',
        'share_slug',
    ];

    protected function casts(): array
    {
        return [
            'is_public' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(WatchlistItem::class);
    }

    public function listings(): BelongsToMany
    {
        return $this->belongsToMany(StoreListing::class, 'watchlist_items')
            ->withPivot(['id', 'custom_label', 'created_at']);
    }
}
