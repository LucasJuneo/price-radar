FROM mcr.microsoft.com/devcontainers/php:8.4-bookworm

# Install PHP extensions required by Laravel, PostgreSQL/TimescaleDB, Redis, and RabbitMQ (AMQP/sockets)
COPY --from=mlocati/php-extension-installer:2 /usr/bin/install-php-extensions /usr/local/bin/

RUN install-php-extensions \
    bcmath \
    gd \
    intl \
    pcntl \
    pdo_pgsql \
    pgsql \
    redis \
    sockets \
    zip \
    && apt-get update \
    && apt-get install -y --no-install-recommends \
        jq \
        make \
        postgresql-client \
    && rm -rf /var/lib/apt/lists/* \
    && printf "xdebug.mode=off\nxdebug.start_with_request=trigger\n" > /usr/local/etc/php/conf.d/99-xdebug-override.ini
