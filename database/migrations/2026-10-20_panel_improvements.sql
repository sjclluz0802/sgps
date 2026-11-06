-- ============================================================
-- SGPS migration: panel improvements (2026-10-20)
--
-- Adds:
--   1. Map places (named destinations: gates, facilities, blocks, landmarks)
--   2. Privacy consent records (RA 10173 / Data Privacy Act of 2012):
--      account consent, provider listing consent, business listing consent
--   3. Response and completion timestamps for service requests (analytics)
--   4. Searches with no results (unmet-demand analytics, no user IDs stored)
--   5. Review moderation (hide written review text; stars still count)
--   6. Business permit details (number, expiry, photo) and public-listing consent
--   7. Notice event / schedule date
-- Removes:
--   8. Unused map_nodes and map_edges tables (road graph comes from map.osm)
--
-- Back up the database before running this migration.
-- phpMyAdmin > sgps_db > SQL > paste > Go.
-- Safe to run more than once: anything that already exists is skipped.
-- Written for MariaDB (XAMPP), which supports "IF NOT EXISTS" on columns.
-- ============================================================


-- 1. MAP PLACES --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS map_places (
  id INT(11) NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  category ENUM('gate','facility','block','landmark') NOT NULL DEFAULT 'landmark',
  latitude DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by INT(11) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_map_places_active (is_active, category),
  CONSTRAINT map_places_created_by_fk
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- 2. PRIVACY CONSENT ---------------------------------------------------------
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS privacy_consent_at DATETIME NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS privacy_notice_version VARCHAR(20) NULL DEFAULT NULL;


-- 3. REQUEST RESPONSE / COMPLETION TIMES ------------------------------------
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS responded_at DATETIME NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS completed_at DATETIME NULL DEFAULT NULL;

-- Best available values for existing rows. Older "done" rows have no
-- reliable confirmation time, so responded_at stays NULL for them.
-- "updated_at = updated_at" keeps the original value; without it MySQL's
-- ON UPDATE CURRENT_TIMESTAMP would overwrite updated_at with today's date.
UPDATE service_requests
SET responded_at = updated_at,
    updated_at = updated_at
WHERE status = 'confirmed' AND responded_at IS NULL;

UPDATE service_requests
SET completed_at = updated_at,
    updated_at = updated_at
WHERE status = 'done' AND completed_at IS NULL;


-- 4. SEARCHES WITH NO RESULTS ------------------------------------------------
-- Only the search words and time are stored, never who searched.
CREATE TABLE IF NOT EXISTS search_logs (
  id INT(11) NOT NULL AUTO_INCREMENT,
  term VARCHAR(100) NOT NULL,
  category VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_search_logs_created (created_at),
  KEY idx_search_logs_term (term)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- 5. REVIEW MODERATION -------------------------------------------------------
ALTER TABLE ratings
  ADD COLUMN IF NOT EXISTS review_hidden TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS review_hidden_reason VARCHAR(255) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS review_hidden_by INT(11) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS review_hidden_at DATETIME NULL DEFAULT NULL,
  ADD CONSTRAINT ratings_hidden_by_fk
    FOREIGN KEY IF NOT EXISTS (review_hidden_by) REFERENCES users(id) ON DELETE SET NULL;


-- Providers agree to show their name, service, block/lot and contact number.
ALTER TABLE service_profiles
  ADD COLUMN IF NOT EXISTS display_consent_at DATETIME NULL DEFAULT NULL;


-- 6. BUSINESS PERMIT + PUBLIC LISTING CONSENT --------------------------------
ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS permit_number VARCHAR(60) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS permit_expiry DATE NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS disclosure_consent_at DATETIME NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS permit_image VARCHAR(255) NULL DEFAULT NULL;


-- 7. NOTICE EVENT DATE -------------------------------------------------------
ALTER TABLE notices
  ADD COLUMN IF NOT EXISTS event_date DATE NULL DEFAULT NULL;


-- 7b. LOT AREA (used by Admin > Lot Records > Import CSV) ---------------------
-- Some older databases were created without this column.
ALTER TABLE lots
  ADD COLUMN IF NOT EXISTS area_sqm VARCHAR(20) NULL DEFAULT NULL AFTER type;


-- 8. REMOVE UNUSED MAP TABLES ------------------------------------------------
DROP TABLE IF EXISTS map_edges;
DROP TABLE IF EXISTS map_nodes;
