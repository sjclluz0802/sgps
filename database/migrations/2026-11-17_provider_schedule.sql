-- ============================================================
-- SGPS migration: provider schedule calendar (2026-11-17)
--
-- Providers set their weekly working hours and days off
-- (My Services > My Schedule). Residents see a calendar in the
-- provider details and can only request a working day and time
-- that is not already booked.
--
-- The website also creates these tables by itself the first time
-- they are needed. Safe to run more than once. Back up first.
-- phpMyAdmin > your database > SQL > paste > Go.
-- ============================================================

CREATE TABLE IF NOT EXISTS provider_schedules (
  id INT NOT NULL AUTO_INCREMENT,
  user_id INT NOT NULL,
  day_of_week TINYINT NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_day (user_id, day_of_week),
  CONSTRAINT fk_provider_schedules_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
