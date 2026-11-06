-- ============================================================
-- SGPS migration: faster messaging (2026-11-01)
--
-- Indexes let MySQL jump straight to the right messages instead of
-- reading the whole table:
--   idx_msg_from_to  messages one person sent to another, in order
--   idx_msg_to_from  the same, seen from the receiver's side
--   idx_msg_unread   unread messages per receiver (the unread badge)
-- No data changes. Safe to run more than once. Back up first.
-- ============================================================

ALTER TABLE messages
  ADD INDEX IF NOT EXISTS idx_msg_from_to (sender_id, receiver_id, id),
  ADD INDEX IF NOT EXISTS idx_msg_to_from (receiver_id, sender_id, id),
  ADD INDEX IF NOT EXISTS idx_msg_unread  (receiver_id, is_read, sender_id);
