<?php

use Illuminate\Support\Facades\Schedule;

Schedule::command('priceradar:collect-due')
    ->everyMinute()
    ->withoutOverlapping(5);
