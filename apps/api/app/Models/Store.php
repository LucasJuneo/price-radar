<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Store extends Model
{
    protected $fillable = [
        'slug',
        'name',
        'base_domain',
        'adapter_type',
        'rate_limit_rpm',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'rate_limit_rpm' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function listings(): HasMany
    {
        return $this->hasMany(StoreListing::class);
    }
}
