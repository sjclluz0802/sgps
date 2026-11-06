-- ============================================================
-- SGPS migration: admin-managed categories (2026-11-01)
--
-- Service and business categories move from fixed lists in the code to
-- a table the HOA admin manages (Admin Panel > Categories).
--   is_active = 0  "hidden": not offered for new listings, but listings
--                  that already use it keep it and stay visible.
--   A category can only be deleted when no listing uses it.
--   "Other" is permanent so there is always a fallback.
--
-- Safe to run more than once. Back up first.
-- ============================================================

CREATE TABLE IF NOT EXISTS categories (
  id INT(11) NOT NULL AUTO_INCREMENT,
  type ENUM('service','business') NOT NULL,
  name VARCHAR(40) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_type_name (type, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO categories (type, name) VALUES
  ('service','Plumbing'), ('service','Electrical'), ('service','Cleaning'),
  ('service','Carpentry'), ('service','AC Repair'), ('service','Landscaping'),
  ('service','Catering'), ('service','Tutoring'), ('service','Other'),
  ('business','Sari-Sari Store'), ('business','Food & Dining'), ('business','Groceries'),
  ('business','Laundry'), ('business','Water Refilling'), ('business','Repair'),
  ('business','Beauty / Personal Care'), ('business','Other');

-- Any category already used by an existing listing is kept, so no listing
-- ends up with a category the admin cannot see.
INSERT IGNORE INTO categories (type, name)
  SELECT DISTINCT 'service', LEFT(TRIM(category), 40) FROM service_profiles
  WHERE category IS NOT NULL AND TRIM(category) <> '';
INSERT IGNORE INTO categories (type, name)
  SELECT DISTINCT 'business', LEFT(TRIM(category), 40) FROM businesses
  WHERE category IS NOT NULL AND TRIM(category) <> '';
