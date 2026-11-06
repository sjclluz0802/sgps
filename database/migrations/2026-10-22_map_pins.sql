-- ============================================================
-- SGPS migration: location pins for Directions (2026-10-22)
--
-- Providers and business owners can pin their street so residents get
-- a "Directions" button. The pin is snapped to the nearest road, so it
-- marks the street, not the house. Only listings that are already
-- public (approved) are used for Directions.
--
-- Safe to run more than once. Back up first.
-- phpMyAdmin > sgps_db > SQL > paste > Go.
-- ============================================================

ALTER TABLE service_profiles
  ADD COLUMN IF NOT EXISTS map_lat DECIMAL(10,7) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS map_lng DECIMAL(10,7) NULL DEFAULT NULL;

ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS map_lat DECIMAL(10,7) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS map_lng DECIMAL(10,7) NULL DEFAULT NULL;
