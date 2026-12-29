<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class OutboxEvent extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'event_id',
        'routing_key',
        'payload',
        'headers',
        'status',
        'attempts',
        'created_at',
        'published_at',
    ];

    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'headers' => 'array',
            'attempts' => 'integer',
            'created_at' => 'datetime',
            'published_at' => 'datetime',
        ];
    }
}
