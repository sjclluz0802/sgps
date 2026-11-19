-- ============================================================
-- SGPS migration: push notifications (2026-11-20)
--
-- One row per device (phone or computer browser) that turned on
-- push notifications. The website uses these rows to send a pop-up
-- for new requests, request updates, messages, approvals and urgent
-- notices, even when SGPS is closed. Rows for a deleted account are
-- removed automatically, and devices that stop accepting pushes
-- are removed after the first failed send.
--
-- site_settings holds the site's own push keys. The website makes
-- them by itself the first time push is used. Never share an export
-- of this table: it contains the private key.
--
-- The website also creates these tables by itself the first time it
-- is needed. Safe to run more than once. Back up first.
-- phpMyAdmin > your database > SQL > paste > Go.
-- ============================================================

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INT NOT NULL AUTO_INCREMENT,
  user_id INT NOT NULL,
  endpoint TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh VARCHAR(255) NOT NULL,
  auth VARCHAR(64) NOT NULL,
  user_agent VARCHAR(255) NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_success_at DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_endpoint (endpoint_hash),
  KEY idx_push_user (user_id),
  CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key VARCHAR(64) NOT NULL,
  setting_value TEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
