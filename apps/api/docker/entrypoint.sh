#!/usr/bin/env bash
set -euo pipefail

cd /var/www/html

if [ "${SKIP_AUTO_BOOTSTRAP:-false}" != "true" ]; then
    if [ ! -f "vendor/autoload.php" ]; then
        echo "[api-entrypoint] Installing Composer dependencies..."
        composer install --no-interaction --prefer-dist
    fi

    if [ ! -f ".env" ] && [ -f ".env.example" ]; then
        cp .env.example .env
    fi

    if [ -f ".env" ] && ! grep -q "^APP_KEY=base64:" .env; then
        php artisan key:generate --force --ansi || true
    fi

    echo "[api-entrypoint] Running database migrations..."
    php artisan migrate --force --ansi

    STORE_COUNT=$(php artisan tinker --execute="echo \App\Models\Store::count();" 2>/dev/null | tr -dc '0-9' || echo "0")
    if [ "${STORE_COUNT:-0}" = "0" ]; then
        echo "[api-entrypoint] Empty catalog detected — running realistic 90-day DemoCatalogSeeder..."
        php artisan db:seed --force --ansi
    fi
fi

exec "$@"
