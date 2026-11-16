-- ============================================================
-- SGPS migration: several services per account (2026-11-17)
--
-- A provider can now list more than one service (up to 5) under one
-- account. Each service request records which service the resident
-- picked, so each service has its own rating and jobs-done count.
-- Older requests are given the provider's first service.
--
-- Run ONCE. (The website also adds this column by itself the first
-- time it is needed, so if you get "Duplicate column name
-- 'service_id'", it is already done and you can skip this file.)
-- Back up first. phpMyAdmin > your database > SQL > paste > Go.
-- ============================================================

ALTER TABLE service_requests
  ADD COLUMN service_id INT NULL DEFAULT NULL AFTER provider_id,
  ADD KEY idx_service_requests_service (service_id);

UPDATE service_requests rq
JOIN (SELECT user_id, MIN(id) AS first_id FROM service_profiles GROUP BY user_id) f
  ON f.user_id = rq.provider_id
SET rq.service_id = f.first_id
WHERE rq.service_id IS NULL;
