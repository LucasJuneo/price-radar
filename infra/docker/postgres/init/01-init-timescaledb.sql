-- Habilita extensões no banco principal
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Cria banco dedicado para a suíte de testes automatizados (PHPUnit) com TimescaleDB ativo
CREATE DATABASE priceradar_test OWNER priceradar;

\connect priceradar_test
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
