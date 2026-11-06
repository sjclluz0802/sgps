-- ============================================================
-- SGPS migration: provider role only after HOA approval (2026-10-22)
--
-- Before this update, submitting a service listing made the account a
-- "provider" straight away. Now the account becomes a provider only when
-- the HOA approves the listing.
--
-- This turns accounts that are "provider" without an approved listing
-- back into residents, unless they still have open (pending or
-- confirmed) requests as a provider, so they can finish those jobs.
--
-- Safe to run more than once. Back up first.
-- phpMyAdmin > sgps_db > SQL > paste > Go.
-- ============================================================

UPDATE users u
SET u.role = 'resident'
WHERE u.role = 'provider'
  AND NOT EXISTS (
    SELECT 1 FROM service_profiles sp
    WHERE sp.user_id = u.id AND sp.verification_status = 'approved'
  )
  AND NOT EXISTS (
    SELECT 1 FROM service_requests rq
    WHERE rq.provider_id = u.id AND rq.status IN ('pending', 'confirmed')
  );
