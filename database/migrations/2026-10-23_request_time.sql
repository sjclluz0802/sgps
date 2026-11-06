-- ============================================================
-- SGPS migration: preferred time for service requests (2026-10-23)
--
-- Residents now choose a preferred TIME as well as a date when they
-- request a service. Older requests keep NULL (date only).
--
-- Safe to run more than once. Back up first.
-- phpMyAdmin > sgps_db > SQL > paste > Go.
-- ============================================================

ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS preferred_time TIME NULL DEFAULT NULL AFTER preferred_date;
