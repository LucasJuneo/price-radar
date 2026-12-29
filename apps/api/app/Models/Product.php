<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Product extends Model
{
    protected $fillable = [
        'ean',
        'canonical_title',
        'brand',
        'image_url',
        'is_provisional',
    ];

    protected function casts(): array
    {
        return [
            'is_provisional' => 'boolean',
        ];
    }

    public function listings(): HasMany
    {
        return $this->hasMany(StoreListing::class);
    }
}
