-- ============================================================
-- SGPS migration: supporting documents for listings (2026-11-18)
--
-- Service providers and business owners attach licenses,
-- certificates, proof of work or permits (JPG, PNG, WebP or PDF,
-- up to 2 MB each, 3 per listing). Files are stored in this table,
-- not in a folder, and only the owner and the HOA admin can open
-- them. A business listing needs at least one (its permit).
--
-- The website also creates this table by itself the first time it
-- is needed. Safe to run more than once. Back up first.
-- phpMyAdmin > your database > SQL > paste > Go.
-- ============================================================

CREATE TABLE IF NOT EXISTS listing_documents (
  id INT NOT NULL AUTO_INCREMENT,
  listing_type ENUM('service','business') NOT NULL,
  listing_id INT NOT NULL,
  owner_id INT NOT NULL,
  file_name VARCHAR(150) NOT NULL,
  mime_type VARCHAR(50) NOT NULL,
  file_size INT NOT NULL,
  file_data MEDIUMBLOB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_listing_documents_listing (listing_type, listing_id),
  KEY idx_listing_documents_owner (owner_id),
  CONSTRAINT fk_listing_documents_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
