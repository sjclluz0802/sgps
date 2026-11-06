-- ============================================================
-- SGPS migration: account deletion (2026-10-22)
--
-- Adds the "deleted" account status. A deleted account is anonymised:
-- name becomes "Deleted user"; email, phone, block/lot, password and
-- Google link are erased; listings are removed. Past requests, star
-- ratings and messages stay linked to the anonymous account so other
-- people's records, provider ratings and analytics do not change.
--
-- Safe to run more than once. Back up first.
-- phpMyAdmin > sgps_db > SQL > paste > Go.
-- ============================================================

ALTER TABLE users
  MODIFY status ENUM('active','suspended','pending','deleted') DEFAULT 'pending';
