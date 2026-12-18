#!/usr/bin/env bash
set -euo pipefail

echo "=========================================="
echo " Price Radar — DevContainer Health Check"
echo "=========================================="
echo "PHP:      $(php -v | head -n 1)"
echo "Composer: $(composer --version)"
echo "Go:       $(go version)"
echo "Node:     $(node -v) (npm $(npm -v))"
echo "Docker:   $(docker --version)"
echo "Compose:  $(docker compose version)"
echo "GitHub:   $(gh --version | head -n 1)"
echo "------------------------------------------"
echo "PHP extensions check:"
for ext in bcmath gd intl pcntl pdo_pgsql pgsql redis sockets zip; do
  if php -m | grep -qi "^${ext}$"; then
    echo "  [OK] ${ext}"
  else
    echo "  [MISSING] ${ext}"
  fi
done
echo "=========================================="
echo "Environment ready!"
