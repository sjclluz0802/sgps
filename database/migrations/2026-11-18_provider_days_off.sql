-- ============================================================
-- SGPS migration: provider days off (2026-11-18)
--
-- Providers mark days they are not available (My Services >
-- My Schedule). Residents can't pick those days when they request
-- a service. The reason is shown only to the provider.
--
-- The website also creates this table by itself the first time it
-- is needed. Safe to run more than once. Back up first.
-- phpMyAdmin > your database > SQL > paste > Go.
-- ============================================================

CREATE TABLE IF NOT EXISTS provider_days_off (
  id INT NOT NULL AUTO_INCREMENT,
  user_id INT NOT NULL,
  off_date DATE NOT NULL,
  reason VARCHAR(100) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_off (user_id, off_date),
  CONSTRAINT fk_provider_days_off_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
