-- ============================================================
-- SGPS demo data (2026-10-22)
--
-- Replaces the test data with realistic sample records for the
-- defense and for the IT expert's evaluation.
--
-- KEEPS:   admin accounts, map places
-- REMOVES: every other account and all requests, ratings, messages,
--          notifications, notices, businesses, service listings,
--          lot records and search logs.
--
-- BACK UP FIRST: phpMyAdmin > sgps_db > Export > Go.
-- Run the migrations in database/migrations/ before this file
-- (2026-10-20_panel_improvements, 2026-10-22_provider_on_approval,
--  2026-10-22_map_pins).
-- Then: phpMyAdmin > sgps_db > SQL > paste this file > Go.
--
-- Every sample account uses the password:  Savannah2026!
-- Emails end in @example.com and phone numbers are placeholders
-- (0917000xxxx); none of them belong to real people.
-- ============================================================

SET NAMES utf8mb4;
SET time_zone = '+08:00';

-- 0. Columns this file needs (skipped if they already exist), so it
--    works even if a migration was not run first.
ALTER TABLE service_profiles
  ADD COLUMN IF NOT EXISTS display_consent_at DATETIME NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS map_lat DECIMAL(10,7) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS map_lng DECIMAL(10,7) NULL DEFAULT NULL;
ALTER TABLE businesses
  ADD COLUMN IF NOT EXISTS map_lat DECIMAL(10,7) NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS map_lng DECIMAL(10,7) NULL DEFAULT NULL;
ALTER TABLE lots
  ADD COLUMN IF NOT EXISTS area_sqm VARCHAR(20) NULL DEFAULT NULL AFTER type;
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS preferred_time TIME NULL DEFAULT NULL AFTER preferred_date;
ALTER TABLE users
  MODIFY status ENUM('active','suspended','pending','deleted') DEFAULT 'pending';

-- 0. Bring older databases up to date ------------------------
-- Adds any column this file needs that your database does not have yet.
-- Columns that already exist are skipped.

ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `full_name` varchar(100) NOT NULL,
  ADD COLUMN IF NOT EXISTS `email` varchar(100) NOT NULL,
  ADD COLUMN IF NOT EXISTS `google_id` varchar(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `auth_provider` varchar(20) NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS `password_hash` varchar(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `role` enum('resident','provider','admin') DEFAULT 'resident',
  ADD COLUMN IF NOT EXISTS `block` varchar(20) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `lot` varchar(20) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `contact_number` varchar(20) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `status` enum('active','suspended','pending') DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `privacy_consent_at` datetime DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `privacy_notice_version` varchar(20) DEFAULT NULL;

ALTER TABLE `service_profiles`
  ADD COLUMN IF NOT EXISTS `user_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `title` varchar(100) NOT NULL,
  ADD COLUMN IF NOT EXISTS `category` varchar(50) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `description` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `availability` enum('available','busy','offline') DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS `rating` decimal(3,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS `verification_status` enum('pending','approved','rejected') DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `display_consent_at` datetime DEFAULT NULL;

ALTER TABLE `service_requests`
  ADD COLUMN IF NOT EXISTS `requester_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `provider_id` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `service_type` varchar(100) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `preferred_date` date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `notes` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `status` enum('pending','confirmed','done','cancelled') DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS `requested_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  ADD COLUMN IF NOT EXISTS `responded_at` datetime DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `completed_at` datetime DEFAULT NULL;

ALTER TABLE `ratings`
  ADD COLUMN IF NOT EXISTS `request_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `rater_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `provider_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `stars` int(11) NOT NULL CHECK (`stars` between 1 and 5),
  ADD COLUMN IF NOT EXISTS `review` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `review_hidden` tinyint(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `review_hidden_reason` varchar(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `review_hidden_by` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `review_hidden_at` datetime DEFAULT NULL;

ALTER TABLE `businesses`
  ADD COLUMN IF NOT EXISTS `owner_user_id` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `business_name` varchar(150) NOT NULL,
  ADD COLUMN IF NOT EXISTS `category` varchar(100) NOT NULL,
  ADD COLUMN IF NOT EXISTS `description` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `block` varchar(50) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `lot` varchar(50) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `contact_number` varchar(30) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `operating_hours` varchar(150) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `status` enum('pending','approved','rejected') DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `approved_at` timestamp NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `permit_number` varchar(60) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `permit_expiry` date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `disclosure_consent_at` datetime DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `permit_image` varchar(255) DEFAULT NULL;

ALTER TABLE `notices`
  ADD COLUMN IF NOT EXISTS `posted_by` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `title` varchar(150) NOT NULL,
  ADD COLUMN IF NOT EXISTS `body` text NOT NULL,
  ADD COLUMN IF NOT EXISTS `type` enum('normal','urgent','info') DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS `likes` int(11) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `posted_at` timestamp NOT NULL DEFAULT current_timestamp(),
  ADD COLUMN IF NOT EXISTS `event_date` date DEFAULT NULL;

ALTER TABLE `notice_likes`
  ADD COLUMN IF NOT EXISTS `notice_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `user_id` int(11) NOT NULL;

ALTER TABLE `messages`
  ADD COLUMN IF NOT EXISTS `sender_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `receiver_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `body` text NOT NULL,
  ADD COLUMN IF NOT EXISTS `is_read` tinyint(1) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `sent_at` timestamp NOT NULL DEFAULT current_timestamp();

ALTER TABLE `lots`
  ADD COLUMN IF NOT EXISTS `block` varchar(20) NOT NULL,
  ADD COLUMN IF NOT EXISTS `lot_number` varchar(20) NOT NULL,
  ADD COLUMN IF NOT EXISTS `owner_name` varchar(150) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `type` enum('residential','lot_only','commercial') DEFAULT 'residential',
  ADD COLUMN IF NOT EXISTS `area_sqm` varchar(20) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `status` enum('occupied','vacant') DEFAULT 'vacant',
  ADD COLUMN IF NOT EXISTS `record_origin` enum('current','historical') NOT NULL DEFAULT 'current',
  ADD COLUMN IF NOT EXISTS `historical_since` date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `historical_note` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp();

ALTER TABLE `lot_history`
  ADD COLUMN IF NOT EXISTS `lot_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `changed_by` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `change_type` varchar(50) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `notes` text DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `effective_date` date DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `changed_at` timestamp NOT NULL DEFAULT current_timestamp();

ALTER TABLE `search_logs`
  ADD COLUMN IF NOT EXISTS `term` varchar(100) NOT NULL,
  ADD COLUMN IF NOT EXISTS `category` varchar(100) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp();

ALTER TABLE `notifications`
  ADD COLUMN IF NOT EXISTS `user_id` int(11) NOT NULL,
  ADD COLUMN IF NOT EXISTS `title` varchar(120) NOT NULL,
  ADD COLUMN IF NOT EXISTS `message` varchar(500) NOT NULL,
  ADD COLUMN IF NOT EXISTS `type` varchar(30) NOT NULL DEFAULT 'info',
  ADD COLUMN IF NOT EXISTS `target_page` varchar(40) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `related_id` int(11) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `is_read` tinyint(1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS `created_at` timestamp NOT NULL DEFAULT current_timestamp();

START TRANSACTION;

SET @admin_id := (SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1);

-- 1. Remove test data ------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;
DELETE FROM notice_likes;
DELETE FROM notifications;
DELETE FROM messages;
DELETE FROM ratings;
DELETE FROM service_requests;
DELETE FROM service_profiles;
DELETE FROM businesses;
DELETE FROM notices;
DELETE FROM lot_history;
DELETE FROM lots;
DELETE FROM search_logs;
DELETE FROM users WHERE role <> 'admin';
SET FOREIGN_KEY_CHECKS = 1;

-- 2. Sample accounts (password: Savannah2026!) --------------------

INSERT INTO `users` (`id`, `full_name`, `email`, `google_id`, `auth_provider`, `password_hash`, `role`, `block`, `lot`, `contact_number`, `status`, `created_at`, `privacy_consent_at`, `privacy_notice_version`) VALUES
(101, 'Rogelio Manalang', 'rogelio.manalang@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 7', 'Lot 14', '09170000101', 'active', '2026-03-02 09:00:00', '2026-03-02 09:00:00', '2026-10-22'),
(102, 'Edwin Pangilinan', 'edwin.pangilinan@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 12', 'Lot 3', '09170000102', 'active', '2026-03-05 10:00:00', '2026-03-05 10:00:00', '2026-10-22'),
(103, 'Marites Dizon', 'marites.dizon@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 5', 'Lot 21', '09170000103', 'active', '2026-03-08 11:00:00', '2026-03-08 11:00:00', '2026-10-22'),
(104, 'Bernardo Lacson', 'bernardo.lacson@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 18', 'Lot 9', '09170000104', 'active', '2026-03-11 12:00:00', '2026-03-11 12:00:00', '2026-10-22'),
(105, 'Arnel Guevarra', 'arnel.guevarra@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 22', 'Lot 6', '09170000105', 'active', '2026-03-14 13:00:00', '2026-03-14 13:00:00', '2026-10-22'),
(106, 'Lorna Sison', 'lorna.sison@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 9', 'Lot 17', '09170000106', 'active', '2026-03-17 14:00:00', '2026-03-17 14:00:00', '2026-10-22'),
(107, 'Kristine Yabut', 'kristine.yabut@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'provider', 'Block 27', 'Lot 11', '09170000107', 'active', '2026-03-20 15:00:00', '2026-03-20 15:00:00', '2026-10-22'),
(111, 'Maria Teresa Bautista', 'mariateresa.bautista@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 3', 'Lot 8', '09170000111', 'active', '2026-03-12 09:00:00', '2026-03-12 09:00:00', '2026-10-22'),
(112, 'Jose Miguel Santos', 'josemiguel.santos@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 4', 'Lot 15', '09170000112', 'active', '2026-03-16 11:00:00', '2026-03-16 11:00:00', '2026-10-22'),
(113, 'Ana Liza Reyes', 'analiza.reyes@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 6', 'Lot 2', '09170000113', 'active', '2026-03-20 13:00:00', '2026-03-20 13:00:00', '2026-10-22'),
(114, 'Ramon David', 'ramon.david@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 8', 'Lot 19', '09170000114', 'active', '2026-03-24 15:00:00', '2026-03-24 15:00:00', '2026-10-22'),
(115, 'Carmela Tolentino', 'carmela.tolentino@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 10', 'Lot 5', '09170000115', 'active', '2026-03-28 17:00:00', '2026-03-28 17:00:00', '2026-10-22'),
(116, 'Paolo Garcia', 'paolo.garcia@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 14', 'Lot 22', '09170000116', 'active', '2026-04-01 19:00:00', '2026-04-01 19:00:00', '2026-10-22'),
(117, 'Rosalinda Cruz', 'rosalinda.cruz@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 16', 'Lot 7', '09170000117', 'active', '2026-04-05 21:00:00', '2026-04-05 21:00:00', '2026-10-22'),
(118, 'Mark Anthony Ocampo', 'markanthony.ocampo@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 20', 'Lot 13', '09170000118', 'active', '2026-04-09 23:00:00', '2026-04-09 23:00:00', '2026-10-22'),
(119, 'Jennifer Navarro', 'jennifer.navarro@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 24', 'Lot 4', '09170000119', 'active', '2026-04-14 01:00:00', '2026-04-14 01:00:00', '2026-10-22'),
(120, 'Victor Castro', 'victor.castro@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 31', 'Lot 10', '09170000120', 'active', '2026-04-18 03:00:00', '2026-04-18 03:00:00', '2026-10-22'),
(108, 'Dennis Mercado', 'dennis.mercado@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 29', 'Lot 2', '09170000108', 'active', '2026-10-18 14:20:00', '2026-10-18 14:20:00', '2026-10-22'),
(121, 'Patricia Quiambao', 'patricia.quiambao@example.com', NULL, 'local', '$2y$10$4v8seZ2eQqUAFfAO7UbKz.lP79f5HtuV4AsGuwhV41m/D9w0AjpO.', 'resident', 'Block 25', 'Lot 16', '09170000121', 'pending', '2026-10-21 19:05:00', '2026-10-21 19:05:00', '2026-10-22');

-- 3. Service listings (Dennis Mercado is waiting for approval) ---

INSERT INTO `service_profiles` (`id`, `user_id`, `title`, `category`, `description`, `availability`, `rating`, `verification_status`, `created_at`, `display_consent_at`, `map_lat`, `map_lng`) VALUES
(200, 101, 'Plumbing Repairs & Installation', 'Plumbing', 'Leak repairs, clogged drains, faucet and toilet installation, water tank cleaning. 15 years experience.', 'available', 0, 'approved', '2026-03-02 12:00:00', '2026-03-02 12:00:00', 15.1499453, 120.554775),
(201, 102, 'Licensed Electrician', 'Electrical', 'House wiring, outlet and breaker repair, lighting installation. Registered Master Electrician.', 'available', 0, 'approved', '2026-03-05 13:00:00', '2026-03-05 13:00:00', 15.1516135, 120.5509406),
(202, 103, 'Home Cleaning Services', 'Cleaning', 'General and deep cleaning, move-in/move-out cleaning, sofa and mattress cleaning. Own supplies.', 'busy', 0, 'approved', '2026-03-08 14:00:00', '2026-03-08 14:00:00', 15.1493738, 120.5544755),
(203, 104, 'Carpentry & Furniture Repair', 'Carpentry', 'Door and cabinet repair, custom shelves, ceiling and roof repair, furniture refinishing.', 'available', 0, 'approved', '2026-03-11 15:00:00', '2026-03-11 15:00:00', 15.1481279, 120.5501567),
(204, 105, 'Aircon Cleaning & Repair', 'AC Repair', 'Window and split-type aircon cleaning, freon recharge, troubleshooting and installation.', 'available', 0, 'approved', '2026-03-14 16:00:00', '2026-03-14 16:00:00', 15.15078, 120.5515408),
(205, 106, 'Lorna\'s Home Catering', 'Catering', 'Party trays and packed meals for birthdays, meetings and fiestas. Kapampangan dishes a specialty.', 'available', 0, 'approved', '2026-03-17 17:00:00', '2026-03-17 17:00:00', 15.150247, 120.5510016),
(206, 107, 'Elementary & High School Tutor', 'Tutoring', 'Math, Science and English tutoring for Grades 1–10. Homework help and exam review, in-home or online.', 'offline', 0, 'approved', '2026-03-20 18:00:00', '2026-03-20 18:00:00', NULL, NULL),
(207, 108, 'Garden & Lawn Care', 'Landscaping', 'Grass cutting, hedge trimming, garden clean-up and plant care.', 'available', 0, 'pending', '2026-10-18 17:20:00', '2026-10-18 17:20:00', 15.1461917, 120.5523449);

-- 4. Service requests, May to October 2026 ----------------------

INSERT INTO `service_requests` (`id`, `requester_id`, `provider_id`, `service_type`, `preferred_date`, `notes`, `status`, `requested_at`, `updated_at`, `responded_at`, `completed_at`, `preferred_time`) VALUES
(1001, 119, 101, 'Plumbing Repairs & Installation', '2026-05-10', 'Toilet keeps running, please check the flush valve.', 'cancelled', '2026-05-05 04:13:38', '2026-05-05 06:13:38', NULL, NULL, '10:30:00'),
(1002, 116, 102, 'Licensed Electrician', '2026-05-10', 'Add an outlet in the bedroom.', 'done', '2026-05-05 05:59:39', '2026-05-10 17:18:00', '2026-05-05 09:27:09', '2026-05-10 17:18:00', '13:30:00'),
(1003, 118, 106, 'Lorna\'s Home Catering', '2026-05-09', 'Pancit and lumpia for a family gathering.', 'done', '2026-05-06 22:17:59', '2026-05-09 17:48:00', '2026-05-07 11:55:39', '2026-05-09 17:48:00', '08:30:00'),
(1004, 119, 105, 'Aircon Cleaning & Repair', '2026-05-13', 'Yearly cleaning for 3 units.', 'done', '2026-05-09 11:45:45', '2026-05-13 09:38:00', '2026-05-09 17:03:14', '2026-05-13 09:38:00', '14:30:00'),
(1005, 116, 105, 'Aircon Cleaning & Repair', '2026-05-13', 'Aircon is leaking water inside.', 'done', '2026-05-12 04:33:00', '2026-05-13 12:00:00', '2026-05-12 16:53:34', '2026-05-13 12:00:00', '16:00:00'),
(1006, 113, 102, 'Licensed Electrician', '2026-05-16', 'Breaker trips when the aircon is on.', 'done', '2026-05-14 09:47:24', '2026-05-16 10:06:00', '2026-05-15 04:14:30', '2026-05-16 10:06:00', '12:30:00'),
(1007, 113, 103, 'Home Cleaning Services', '2026-05-20', 'General cleaning for a 2-storey house.', 'done', '2026-05-16 16:24:08', '2026-05-20 13:51:00', '2026-05-16 23:22:48', '2026-05-20 13:51:00', '14:30:00'),
(1008, 111, 103, 'Home Cleaning Services', '2026-05-19', 'Sofa and mattress cleaning.', 'done', '2026-05-17 05:41:43', '2026-05-19 16:27:00', '2026-05-17 20:40:44', '2026-05-19 16:27:00', '08:00:00'),
(1009, 114, 104, 'Carpentry & Furniture Repair', '2026-05-22', 'Bedroom door does not close properly.', 'done', '2026-05-17 05:52:29', '2026-05-22 10:25:00', '2026-05-17 15:20:28', '2026-05-22 10:25:00', '13:00:00'),
(1010, 112, 103, 'Home Cleaning Services', '2026-05-24', 'Deep cleaning before a family party.', 'done', '2026-05-19 16:21:41', '2026-05-24 09:46:00', '2026-05-20 10:45:21', '2026-05-24 09:46:00', '12:00:00'),
(1011, 113, 102, 'Licensed Electrician', '2026-05-25', 'Flickering lights in the kitchen.', 'done', '2026-05-20 14:21:09', '2026-05-25 09:03:00', '2026-05-21 09:30:46', '2026-05-25 09:03:00', '08:00:00'),
(1012, 112, 101, 'Plumbing Repairs & Installation', '2026-05-29', 'Low water pressure in the shower.', 'cancelled', '2026-05-24 07:50:12', '2026-05-24 21:06:55', '2026-05-24 19:06:55', NULL, '09:30:00'),
(1013, 113, 105, 'Aircon Cleaning & Repair', '2026-05-28', 'Split-type aircon not cooling.', 'done', '2026-05-25 04:11:31', '2026-05-28 17:55:00', '2026-05-25 12:15:34', '2026-05-28 17:55:00', '08:30:00'),
(1014, 118, 101, 'Plumbing Repairs & Installation', '2026-05-28', 'Install a new faucet in the laundry area.', 'done', '2026-05-26 20:46:56', '2026-05-28 12:16:00', '2026-05-27 03:52:38', '2026-05-28 12:16:00', '10:00:00'),
(1015, 118, 102, 'Licensed Electrician', '2026-05-29', 'Install 3 LED ceiling lights.', 'done', '2026-05-28 12:10:11', '2026-05-29 13:07:00', '2026-05-28 18:21:14', '2026-05-29 13:07:00', '16:00:00'),
(1016, 113, 102, 'Licensed Electrician', '2026-06-03', 'Outlet in the living room is not working.', 'done', '2026-05-29 19:34:00', '2026-06-03 10:48:00', '2026-05-29 22:40:16', '2026-06-03 10:48:00', '11:30:00'),
(1017, 119, 101, 'Plumbing Repairs & Installation', '2026-06-11', 'Leaking pipe under the kitchen sink.', 'done', '2026-06-06 09:02:20', '2026-06-11 15:50:00', '2026-06-06 13:34:50', '2026-06-11 15:50:00', '10:00:00'),
(1018, 115, 103, 'Home Cleaning Services', '2026-06-11', 'Sofa and mattress cleaning.', 'done', '2026-06-08 19:40:46', '2026-06-11 09:21:00', '2026-06-09 03:28:55', '2026-06-11 09:21:00', '10:30:00'),
(1019, 111, 105, 'Aircon Cleaning & Repair', '2026-06-27', 'Split-type aircon not cooling.', 'done', '2026-06-25 11:17:58', '2026-06-27 14:23:00', '2026-06-26 01:21:08', '2026-06-27 14:23:00', '11:30:00'),
(1020, 114, 101, 'Plumbing Repairs & Installation', '2026-06-29', 'Leaking pipe under the kitchen sink.', 'done', '2026-06-26 05:32:33', '2026-06-29 12:25:00', '2026-06-26 16:04:04', '2026-06-29 12:25:00', '11:30:00'),
(1021, 112, 106, 'Lorna\'s Home Catering', '2026-07-03', 'Pancit and lumpia for a family gathering.', 'done', '2026-07-01 06:42:15', '2026-07-03 15:56:00', '2026-07-01 16:13:45', '2026-07-03 15:56:00', '13:00:00'),
(1022, 116, 106, 'Lorna\'s Home Catering', '2026-07-20', 'Packed lunch for 20 people, HOA meeting.', 'done', '2026-07-17 03:11:14', '2026-07-20 12:18:00', '2026-07-17 21:32:18', '2026-07-20 12:18:00', '10:00:00'),
(1023, 115, 105, 'Aircon Cleaning & Repair', '2026-07-24', 'Aircon is leaking water inside.', 'done', '2026-07-23 12:14:02', '2026-07-24 11:04:00', '2026-07-23 12:44:11', '2026-07-24 11:04:00', '16:30:00'),
(1024, 114, 105, 'Aircon Cleaning & Repair', '2026-07-26', 'Aircon is leaking water inside.', 'done', '2026-07-25 07:38:15', '2026-07-26 13:46:00', '2026-07-25 17:19:24', '2026-07-26 13:46:00', '11:30:00'),
(1025, 113, 103, 'Home Cleaning Services', '2026-08-02', 'Move-out cleaning, unit is empty.', 'done', '2026-07-29 09:14:14', '2026-08-02 16:11:00', '2026-07-29 12:31:33', '2026-08-02 16:11:00', '16:30:00'),
(1026, 112, 102, 'Licensed Electrician', '2026-08-02', 'Install 3 LED ceiling lights.', 'done', '2026-07-31 00:28:49', '2026-08-02 15:02:00', '2026-07-31 16:18:24', '2026-08-02 15:02:00', '14:30:00'),
(1027, 113, 105, 'Aircon Cleaning & Repair', '2026-08-12', 'Split-type aircon not cooling.', 'cancelled', '2026-08-11 12:23:39', '2026-08-11 14:23:39', NULL, NULL, '12:00:00'),
(1028, 116, 107, 'Elementary & High School Tutor', '2026-08-16', 'Review for Grade 8 Science exam.', 'done', '2026-08-15 10:29:05', '2026-08-16 12:25:00', '2026-08-15 11:37:31', '2026-08-16 12:25:00', '08:30:00'),
(1029, 120, 102, 'Licensed Electrician', '2026-08-19', 'Add an outlet in the bedroom.', 'done', '2026-08-17 09:53:19', '2026-08-19 09:03:00', '2026-08-17 15:59:59', '2026-08-19 09:03:00', '11:00:00'),
(1030, 116, 101, 'Plumbing Repairs & Installation', '2026-08-27', 'Leaking pipe under the kitchen sink.', 'done', '2026-08-24 12:13:10', '2026-08-27 09:34:00', '2026-08-24 15:46:10', '2026-08-27 09:34:00', '14:00:00'),
(1031, 118, 107, 'Elementary & High School Tutor', '2026-08-27', 'English reading practice for Grade 2.', 'done', '2026-08-25 15:48:00', '2026-08-27 16:05:00', '2026-08-26 09:47:23', '2026-08-27 16:05:00', '14:00:00'),
(1032, 114, 107, 'Elementary & High School Tutor', '2026-08-27', 'English reading practice for Grade 2.', 'done', '2026-08-26 23:06:11', '2026-08-27 17:14:00', '2026-08-27 03:54:42', '2026-08-27 17:14:00', '11:30:00'),
(1033, 116, 101, 'Plumbing Repairs & Installation', '2026-09-02', 'Low water pressure in the shower.', 'done', '2026-08-28 11:19:36', '2026-09-02 10:37:00', '2026-08-28 16:31:27', '2026-09-02 10:37:00', '12:00:00'),
(1034, 114, 105, 'Aircon Cleaning & Repair', '2026-09-08', 'Aircon is leaking water inside.', 'done', '2026-09-06 07:58:52', '2026-09-08 09:36:00', '2026-09-06 14:28:26', '2026-09-08 09:36:00', '16:00:00'),
(1035, 119, 105, 'Aircon Cleaning & Repair', '2026-09-09', 'Split-type aircon not cooling.', 'cancelled', '2026-09-07 11:34:51', '2026-09-07 13:34:51', NULL, NULL, '13:30:00'),
(1036, 113, 104, 'Carpentry & Furniture Repair', '2026-09-13', 'Kitchen cabinet hinges are broken.', 'done', '2026-09-10 21:16:39', '2026-09-13 17:44:00', '2026-09-11 15:22:30', '2026-09-13 17:44:00', '09:30:00'),
(1037, 117, 103, 'Home Cleaning Services', '2026-09-13', 'Sofa and mattress cleaning.', 'cancelled', '2026-09-11 20:04:18', '2026-09-12 09:31:41', '2026-09-12 07:31:41', NULL, '14:30:00'),
(1038, 117, 104, 'Carpentry & Furniture Repair', '2026-09-14', 'Ceiling board has water damage, needs replacing.', 'done', '2026-09-13 01:56:46', '2026-09-14 12:32:00', '2026-09-13 17:22:06', '2026-09-14 12:32:00', '10:00:00'),
(1039, 111, 101, 'Plumbing Repairs & Installation', '2026-09-22', 'Low water pressure in the shower.', 'done', '2026-09-21 20:30:59', '2026-09-22 16:12:00', '2026-09-22 04:19:06', '2026-09-22 16:12:00', '13:00:00'),
(1040, 118, 101, 'Plumbing Repairs & Installation', '2026-10-01', 'Toilet keeps running, please check the flush valve.', 'done', '2026-09-26 22:34:27', '2026-10-01 13:38:00', '2026-09-27 04:17:39', '2026-10-01 13:38:00', '11:30:00'),
(1041, 120, 103, 'Home Cleaning Services', '2026-10-01', 'Deep cleaning before a family party.', 'done', '2026-09-27 06:20:10', '2026-10-01 11:26:00', '2026-09-27 09:28:15', '2026-10-01 11:26:00', '09:00:00'),
(1042, 120, 102, 'Licensed Electrician', '2026-10-09', 'Add an outlet in the bedroom.', 'done', '2026-10-07 15:44:32', '2026-10-09 13:36:00', '2026-10-07 18:04:51', '2026-10-09 13:36:00', '13:30:00'),
(1043, 116, 107, 'Elementary & High School Tutor', '2026-10-10', 'English reading practice for Grade 2.', 'confirmed', '2026-10-09 06:32:38', '2026-10-09 19:01:58', '2026-10-09 19:01:58', NULL, '12:00:00'),
(1044, 114, 105, 'Aircon Cleaning & Repair', '2026-10-18', 'Yearly cleaning for 3 units.', 'confirmed', '2026-10-14 09:00:00', '2026-10-14 11:33:49', '2026-10-14 11:33:49', NULL, '14:30:00'),
(1045, 120, 106, 'Lorna\'s Home Catering', '2026-10-21', 'Pancit and lumpia for a family gathering.', 'confirmed', '2026-10-16 04:12:00', '2026-10-16 10:34:11', '2026-10-16 10:34:11', NULL, '13:30:00'),
(1046, 119, 104, 'Carpentry & Furniture Repair', '2026-10-17', 'Bedroom door does not close properly.', 'confirmed', '2026-10-16 21:00:00', '2026-10-17 10:02:59', '2026-10-17 10:02:59', NULL, '12:00:00'),
(1047, 116, 103, 'Home Cleaning Services', '2026-10-24', 'Sofa and mattress cleaning.', 'pending', '2026-10-19 06:36:00', '2026-10-19 06:36:00', NULL, NULL, '13:00:00'),
(1048, 114, 106, 'Lorna\'s Home Catering', '2026-10-20', 'Party trays for a birthday, around 30 guests.', 'pending', '2026-10-19 16:52:57', '2026-10-19 16:52:57', NULL, NULL, '11:00:00'),
(1049, 113, 101, 'Plumbing Repairs & Installation', '2026-10-21', 'Leaking pipe under the kitchen sink.', 'pending', '2026-10-19 21:00:00', '2026-10-19 21:00:00', NULL, NULL, '14:00:00'),
(1050, 120, 104, 'Carpentry & Furniture Repair', '2026-10-21', 'Build a small shelf for the garage.', 'confirmed', '2026-10-20 07:21:04', '2026-10-20 22:16:03', '2026-10-20 22:16:03', NULL, '12:00:00'),
(1051, 115, 104, 'Carpentry & Furniture Repair', '2026-10-25', 'Kitchen cabinet hinges are broken.', 'pending', '2026-10-20 23:47:51', '2026-10-20 23:47:51', NULL, NULL, '11:00:00'),
(1052, 112, 102, 'Licensed Electrician', '2026-10-22', 'Outlet in the living room is not working.', 'confirmed', '2026-10-21 04:12:00', '2026-10-21 22:20:49', '2026-10-21 22:20:49', NULL, '09:30:00'),
(1053, 115, 105, 'Aircon Cleaning & Repair', '2026-10-24', 'Window-type aircon cleaning, 2 units.', 'pending', '2026-10-21 23:24:00', '2026-10-21 23:24:00', NULL, NULL, '08:30:00'),
(1054, 111, 105, 'Aircon Cleaning & Repair', '2026-10-24', 'Window-type aircon cleaning, 2 units. Saturday 9 AM.', 'confirmed', '2026-10-19 10:40:00', '2026-10-19 11:05:00', '2026-10-19 11:05:00', NULL, '09:00:00'),
(1055, 115, 106, 'Lorna\'s Home Catering', '2026-11-02', 'Party trays for a birthday, around 30 guests.', 'pending', '2026-10-17 16:05:00', '2026-10-17 16:05:00', NULL, NULL, '13:30:00'),
(1056, 116, 102, 'Licensed Electrician', '2026-10-22', 'Breaker trips when the aircon and the ref are on together.', 'confirmed', '2026-10-21 20:30:00', '2026-10-21 20:41:00', '2026-10-21 20:41:00', NULL, '12:00:00');

-- 5. Ratings and reviews (one review is hidden, to show moderation) --

INSERT INTO `ratings` (`id`, `request_id`, `rater_id`, `provider_id`, `stars`, `review`, `created_at`, `review_hidden`, `review_hidden_reason`, `review_hidden_by`, `review_hidden_at`) VALUES
(3001, 1002, 116, 102, 2, 'Had to call twice before they came. Fixed in the end.', '2026-05-12 09:22:00', 0, NULL, NULL, NULL),
(3002, 1003, 118, 106, 4, 'Friendly and trustworthy.', '2026-05-11 14:25:51', 0, NULL, NULL, NULL),
(3003, 1004, 119, 105, 5, 'Fair price and clean work.', '2026-05-15 00:43:55', 0, NULL, NULL, NULL),
(3004, 1005, 116, 105, 5, NULL, '2026-05-14 17:56:25', 0, NULL, NULL, NULL),
(3005, 1006, 113, 102, 3, 'Okay naman, medyo late lang dumating.', '2026-05-17 07:36:20', 0, NULL, NULL, NULL),
(3006, 1007, 113, 103, 5, 'Friendly and trustworthy.', '2026-05-21 13:40:32', 0, NULL, NULL, NULL),
(3007, 1008, 111, 103, 5, 'Arrived early and explained everything clearly.', '2026-05-20 19:39:13', 0, NULL, NULL, NULL),
(3008, 1010, 112, 103, 5, 'Will book again. Very polite.', '2026-05-25 03:17:53', 0, NULL, NULL, NULL),
(3009, 1011, 113, 102, 5, 'Fair price and clean work.', '2026-05-26 03:23:28', 0, NULL, NULL, NULL),
(3010, 1013, 113, 105, 5, 'Mabilis at maayos ang trabaho. Salamat po!', '2026-05-29 13:17:59', 0, NULL, NULL, NULL),
(3011, 1014, 118, 101, 2, NULL, '2026-05-29 18:49:06', 0, NULL, NULL, NULL),
(3012, 1015, 118, 102, 5, 'Sulit! Ang galing.', '2026-05-30 04:50:41', 0, NULL, NULL, NULL),
(3013, 1016, 113, 102, 5, 'Will book again. Very polite.', '2026-06-05 06:23:32', 0, NULL, NULL, NULL),
(3014, 1017, 119, 101, 4, NULL, '2026-06-13 02:33:36', 0, NULL, NULL, NULL),
(3015, 1019, 111, 105, 4, 'Very professional and on time. Highly recommended!', '2026-06-29 04:47:53', 0, NULL, NULL, NULL),
(3016, 1020, 114, 101, 3, 'Ang tagal dumating!!! Sayang oras ko, never again sa taong ito.', '2026-07-01 10:36:19', 1, 'Disrespectful or abusive language', @admin_id, '2026-07-01 16:36:19'),
(3017, 1021, 112, 106, 5, 'Very professional and on time. Highly recommended!', '2026-07-04 09:16:01', 0, NULL, NULL, NULL),
(3018, 1022, 116, 106, 5, 'Sulit! Ang galing.', '2026-07-20 22:03:58', 0, NULL, NULL, NULL),
(3019, 1024, 114, 105, 4, 'Good job, problem fixed on the first visit.', '2026-07-28 06:54:21', 0, NULL, NULL, NULL),
(3020, 1025, 113, 103, 3, NULL, '2026-08-04 12:11:26', 0, NULL, NULL, NULL),
(3021, 1028, 116, 107, 5, 'Arrived early and explained everything clearly.', '2026-08-18 08:34:31', 0, NULL, NULL, NULL),
(3022, 1029, 120, 102, 5, 'Fair price and clean work.', '2026-08-21 07:33:42', 0, NULL, NULL, NULL),
(3023, 1030, 116, 101, 5, 'Friendly and trustworthy.', '2026-08-27 17:21:48', 0, NULL, NULL, NULL),
(3024, 1031, 118, 107, 5, 'Good job, problem fixed on the first visit.', '2026-08-28 08:41:04', 0, NULL, NULL, NULL),
(3025, 1032, 114, 107, 5, NULL, '2026-08-29 03:18:12', 0, NULL, NULL, NULL),
(3026, 1034, 114, 105, 4, 'Arrived early and explained everything clearly.', '2026-09-09 05:32:00', 0, NULL, NULL, NULL),
(3027, 1036, 113, 104, 5, 'Sulit! Ang galing.', '2026-09-14 06:51:11', 0, NULL, NULL, NULL),
(3028, 1038, 117, 104, 5, 'Arrived early and explained everything clearly.', '2026-09-16 06:06:18', 0, NULL, NULL, NULL),
(3029, 1040, 118, 101, 5, 'Arrived early and explained everything clearly.', '2026-10-02 03:25:16', 0, NULL, NULL, NULL),
(3030, 1041, 120, 103, 5, 'Fair price and clean work.', '2026-10-02 19:20:32', 0, NULL, NULL, NULL);

-- Stored average rating, so every screen shows the same number
UPDATE service_profiles sp SET
  rating = COALESCE((SELECT ROUND(AVG(r.stars), 2) FROM ratings r WHERE r.provider_id = sp.user_id), 0);


-- 6. Local businesses (Mark's Gadget Repair is pending, permit expired) --

INSERT INTO `businesses` (`id`, `owner_user_id`, `business_name`, `category`, `description`, `block`, `lot`, `contact_number`, `operating_hours`, `status`, `created_at`, `approved_at`, `permit_number`, `permit_expiry`, `disclosure_consent_at`, `permit_image`, `map_lat`, `map_lng`) VALUES
(401, 117, 'Aling Rosa\'s Sari-Sari Store', 'Sari-Sari Store', 'Everyday essentials, snacks, load and ice. Open early for pandesal.', 'Block 16', 'Lot 7', '09170000117', '5:30 AM – 10:00 PM', 'approved', '2026-06-03 10:00:00', '2026-06-04 13:00:00', 'BP-2026-01182', '2026-12-31', '2026-06-03 10:00:00', NULL, 15.1473732, 120.5530805),
(402, 115, 'Kusina ni Carmela', 'Food & Dining', 'Home-cooked Kapampangan ulam, merienda and silog meals. Pick-up or delivery inside the subdivision.', 'Block 10', 'Lot 5', '09170000115', '7:00 AM – 8:00 PM', 'approved', '2026-06-12 11:00:00', '2026-06-13 14:00:00', 'BP-2026-01207', '2026-12-31', '2026-06-12 11:00:00', NULL, 15.1501686, 120.5559183),
(403, 120, 'Savannah Fresh Mart', 'Groceries', 'Fresh vegetables, eggs, frozen goods and rice. Free delivery for orders above ₱500.', 'Block 31', 'Lot 10', '09170000120', '6:00 AM – 9:00 PM', 'approved', '2026-06-21 12:00:00', '2026-06-22 15:00:00', 'BP-2026-00954', '2026-12-31', '2026-06-21 12:00:00', NULL, 15.1481552, 120.552674),
(404, 113, 'Bubbles Laundry Hub', 'Laundry', 'Wash, dry and fold by the kilo. Same-day service for drop-offs before 10 AM.', 'Block 6', 'Lot 2', '09170000113', '8:00 AM – 7:00 PM', 'approved', '2026-06-30 13:00:00', '2026-07-01 16:00:00', 'BP-2026-01310', '2026-12-31', '2026-06-30 13:00:00', NULL, 15.1455828, 120.5532237),
(405, 114, 'AquaPure Water Refilling', 'Water Refilling', 'Purified and alkaline water. Free delivery within Savannah Green Plains.', 'Block 8', 'Lot 19', '09170000114', '7:00 AM – 7:00 PM', 'approved', '2026-07-09 14:00:00', '2026-07-10 17:00:00', 'BP-2026-00877', '2026-12-31', '2026-07-09 14:00:00', NULL, 15.1465913, 120.5512697),
(406, 119, 'Glam Corner by Jen', 'Beauty / Personal Care', 'Haircut, hair color, manicure and pedicure. Home service available.', 'Block 24', 'Lot 4', '09170000119', '9:00 AM – 6:00 PM', 'approved', '2026-07-18 15:00:00', '2026-07-19 18:00:00', NULL, NULL, '2026-07-18 15:00:00', NULL, NULL, NULL),
(407, 118, 'Mark\'s Gadget Repair', 'Repair', 'Cellphone and laptop repair, screen replacement, battery replacement.', 'Block 20', 'Lot 13', '09170000118', '10:00 AM – 7:00 PM', 'pending', '2026-10-20 16:40:00', NULL, 'BP-2025-02241', '2026-09-30', '2026-10-20 16:40:00', NULL, 15.1502718, 120.5546496);

-- 7. Notices and likes ---------------------------------------

INSERT INTO `notices` (`id`, `posted_by`, `title`, `body`, `type`, `likes`, `posted_at`, `event_date`) VALUES
(501, @admin_id, 'Scheduled Water Interruption', 'Angeles City Water District will repair the main line along the subdivision entrance. Water will be off from 9:00 AM to 5:00 PM. Please store enough water the night before.', 'urgent', 9, '2026-10-21 08:15:00', '2026-10-28'),
(502, @admin_id, 'Garbage Collection Schedule', 'Biodegradable waste is collected every Monday and Thursday; non-biodegradable every Saturday. Please put bags out by 6:00 AM and segregate properly.', 'normal', 12, '2026-10-15 07:30:00', '2026-10-24'),
(503, @admin_id, 'HOA General Assembly', 'All homeowners are invited to the General Assembly at the Clubhouse. Agenda: 2027 budget, election of officers, and security updates. One representative per household.', 'info', 7, '2026-10-12 18:00:00', '2026-11-08'),
(504, @admin_id, 'Trick-or-Treat for Kids', 'Children 12 and below may join the Halloween trick-or-treat around Blocks 1–15 from 4:00 PM to 6:00 PM. Households joining, please hang a small orange ribbon on your gate.', 'info', 11, '2026-10-09 13:00:00', '2026-10-31'),
(505, @admin_id, 'Monthly Association Dues Reminder', 'Association dues for October are due on the 30th. Payments are accepted at the HOA Office, Monday to Saturday, 8:00 AM to 5:00 PM. Thank you for keeping our subdivision safe and clean.', 'normal', 4, '2026-10-03 09:00:00', NULL),
(506, @admin_id, 'Road Repair Completed', 'Repair works along the main road near Block 12 have been completed. Thank you for your patience.', 'info', 8, '2026-09-28 16:00:00', '2026-10-10');

INSERT INTO `notice_likes` (`id`, `notice_id`, `user_id`) VALUES
(601, 501, 117),
(602, 501, 112),
(603, 501, 105),
(604, 501, 102),
(605, 501, 115),
(606, 501, 104),
(607, 501, 118),
(608, 501, 111),
(609, 501, 120),
(610, 502, 106),
(611, 502, 115),
(612, 502, 103),
(613, 502, 105),
(614, 502, 107),
(615, 502, 102),
(616, 502, 104),
(617, 502, 120),
(618, 502, 118),
(619, 502, 112),
(620, 502, 119),
(621, 502, 116),
(622, 503, 111),
(623, 503, 105),
(624, 503, 118),
(625, 503, 102),
(626, 503, 106),
(627, 503, 117),
(628, 503, 112),
(629, 504, 119),
(630, 504, 107),
(631, 504, 117),
(632, 504, 111),
(633, 504, 113),
(634, 504, 114),
(635, 504, 115),
(636, 504, 118),
(637, 504, 101),
(638, 504, 112),
(639, 504, 120),
(640, 505, 117),
(641, 505, 102),
(642, 505, 114),
(643, 505, 113),
(644, 506, 113),
(645, 506, 112),
(646, 506, 116),
(647, 506, 115),
(648, 506, 117),
(649, 506, 103),
(650, 506, 114),
(651, 506, 101);

-- 8. Messages ------------------------------------------------

INSERT INTO `messages` (`id`, `sender_id`, `receiver_id`, `body`, `is_read`, `sent_at`) VALUES
(701, 111, 105, 'Good morning po! Available po ba kayo this Saturday for aircon cleaning? 2 units po.', 1, '2026-10-19 10:07:00'),
(702, 105, 111, 'Good morning! Yes po, available ako Saturday morning. 9 AM okay po ba?', 1, '2026-10-19 10:10:00'),
(703, 111, 105, '9 AM works. Block 3 Lot 8 po kami. Thank you!', 1, '2026-10-19 10:17:00'),
(704, 105, 111, 'Noted po. See you on Saturday.', 1, '2026-10-19 10:27:00'),
(705, 115, 106, 'Hi Lorna, can you do party trays for 30 people on Nov 2?', 1, '2026-10-17 15:44:00'),
(706, 106, 115, 'Hello! Yes, kaya po. Pancit, lumpia, menudo and pichi-pichi po ba?', 1, '2026-10-17 15:49:00'),
(707, 115, 106, 'Perfect. I will send the request now.', 1, '2026-10-17 15:56:00'),
(708, 116, 102, 'Sir, nagtitrip po yung breaker pag sabay ang aircon at ref. Can you check tomorrow?', 1, '2026-10-21 20:17:00'),
(709, 102, 116, 'Sige po, punta ako bukas ng hapon mga 2 PM.', 0, '2026-10-21 20:22:00'),
(710, 119, 107, 'Hi Teacher Kristine, are you accepting new students for Grade 5 Math?', 1, '2026-10-14 17:30:00'),
(711, 107, 119, 'Hello po! I have one slot left on Tuesdays and Thursdays, 4 to 5 PM.', 1, '2026-10-14 17:34:00');

-- 9. Lot records and history ---------------------------------

INSERT INTO `lots` (`id`, `block`, `lot_number`, `owner_name`, `type`, `area_sqm`, `status`, `record_origin`, `historical_since`, `historical_note`, `updated_at`) VALUES
(801, 'Block 3', 'Lot 8', 'Maria Teresa Bautista', 'residential', '120', 'occupied', 'current', NULL, NULL, '2026-09-05 10:01:00'),
(802, 'Block 3', 'Lot 9', NULL, 'lot_only', '120', 'vacant', 'current', NULL, NULL, '2026-09-05 10:02:00'),
(803, 'Block 4', 'Lot 15', 'Jose Miguel Santos', 'residential', '120', 'occupied', 'historical', '2008-04-12', 'Original owner since turnover; transferred from the HOA paper records.', '2026-09-05 10:03:00'),
(804, 'Block 5', 'Lot 21', 'Marites Dizon', 'residential', '120', 'occupied', 'current', NULL, NULL, '2026-09-05 10:04:00'),
(805, 'Block 5', 'Lot 22', NULL, 'lot_only', '120', 'vacant', 'current', NULL, NULL, '2026-09-05 10:05:00'),
(806, 'Block 6', 'Lot 2', 'Ana Liza Reyes', 'residential', '180', 'occupied', 'current', NULL, NULL, '2026-09-05 10:06:00'),
(807, 'Block 7', 'Lot 14', 'Rogelio Manalang', 'residential', '180', 'occupied', 'historical', '2010-01-20', 'Original owner since turnover; transferred from the HOA paper records.', '2026-09-05 10:07:00'),
(808, 'Block 8', 'Lot 19', 'Ramon David', 'residential', '120', 'occupied', 'current', NULL, NULL, '2026-09-05 10:08:00'),
(809, 'Block 9', 'Lot 17', 'Lorna Sison', 'residential', '100', 'occupied', 'current', NULL, NULL, '2026-09-05 10:09:00'),
(810, 'Block 10', 'Lot 5', 'Carmela Tolentino', 'residential', '180', 'occupied', 'current', NULL, NULL, '2026-09-05 10:10:00'),
(811, 'Block 11', 'Lot 1', NULL, 'lot_only', '100', 'vacant', 'current', NULL, NULL, '2026-09-05 10:11:00'),
(812, 'Block 12', 'Lot 3', 'Edwin Pangilinan', 'residential', '180', 'occupied', 'current', NULL, NULL, '2026-09-05 10:12:00'),
(813, 'Block 13', 'Lot 6', NULL, 'lot_only', '150', 'vacant', 'current', NULL, NULL, '2026-09-05 10:13:00'),
(814, 'Block 14', 'Lot 22', 'Paolo Garcia', 'residential', '120', 'occupied', 'current', NULL, NULL, '2026-09-05 10:14:00'),
(815, 'Block 16', 'Lot 7', 'Rosalinda Cruz', 'residential', '120', 'occupied', 'historical', '2007-11-03', 'Original owner since turnover; transferred from the HOA paper records.', '2026-09-05 10:15:00'),
(816, 'Block 17', 'Lot 12', NULL, 'lot_only', '150', 'vacant', 'current', NULL, NULL, '2026-09-05 10:16:00'),
(817, 'Block 18', 'Lot 9', 'Bernardo Lacson', 'residential', '100', 'occupied', 'current', NULL, NULL, '2026-09-05 10:17:00'),
(818, 'Block 19', 'Lot 3', NULL, 'residential', '180', 'vacant', 'current', NULL, NULL, '2026-09-05 10:18:00'),
(819, 'Block 20', 'Lot 13', 'Mark Anthony Ocampo', 'residential', '120', 'occupied', 'current', NULL, NULL, '2026-09-05 10:19:00'),
(820, 'Block 22', 'Lot 6', 'Arnel Guevarra', 'residential', '100', 'occupied', 'current', NULL, NULL, '2026-09-05 10:20:00'),
(821, 'Block 23', 'Lot 18', NULL, 'lot_only', '180', 'vacant', 'current', NULL, NULL, '2026-09-05 10:21:00'),
(822, 'Block 24', 'Lot 4', 'Jennifer Navarro', 'residential', '100', 'occupied', 'current', NULL, NULL, '2026-09-05 10:22:00'),
(823, 'Block 25', 'Lot 16', 'Patricia Quiambao', 'residential', '150', 'occupied', 'current', NULL, NULL, '2026-09-05 10:23:00'),
(824, 'Block 26', 'Lot 9', NULL, 'residential', '100', 'vacant', 'current', NULL, NULL, '2026-09-05 10:24:00'),
(825, 'Block 27', 'Lot 11', 'Kristine Yabut', 'residential', '100', 'occupied', 'current', NULL, NULL, '2026-09-05 10:25:00'),
(826, 'Block 28', 'Lot 14', NULL, 'lot_only', '100', 'vacant', 'current', NULL, NULL, '2026-09-05 10:26:00'),
(827, 'Block 29', 'Lot 2', 'Dennis Mercado', 'residential', '150', 'occupied', 'current', NULL, NULL, '2026-09-05 10:27:00'),
(828, 'Block 30', 'Lot 5', NULL, 'lot_only', '180', 'vacant', 'current', NULL, NULL, '2026-09-05 10:28:00'),
(829, 'Block 31', 'Lot 10', 'Victor Castro', 'residential', '100', 'occupied', 'historical', '2012-06-01', 'Original owner since turnover; transferred from the HOA paper records.', '2026-09-05 10:29:00');

INSERT INTO `lot_history` (`id`, `lot_id`, `changed_by`, `change_type`, `notes`, `effective_date`, `changed_at`) VALUES
(901, 801, @admin_id, 'created', 'Created Block 3 Lot 8', NULL, '2026-09-05 10:01:00'),
(902, 801, @admin_id, 'owner_assigned', 'Owner assigned: Maria Teresa Bautista', NULL, '2026-09-06 10:01:00'),
(903, 802, @admin_id, 'created', 'Created Block 3 Lot 9', NULL, '2026-09-05 10:02:00'),
(904, 803, @admin_id, 'historical_record', 'Existing/historical property record for Block 4 Lot 15; Current owner: Jose Miguel Santos; Existing since: 2008-04-12.', '2008-04-12', '2026-09-05 10:03:00'),
(905, 804, @admin_id, 'created', 'Created Block 5 Lot 21', NULL, '2026-09-05 10:04:00'),
(906, 804, @admin_id, 'owner_assigned', 'Owner assigned: Marites Dizon', NULL, '2026-09-06 10:04:00'),
(907, 805, @admin_id, 'created', 'Created Block 5 Lot 22', NULL, '2026-09-05 10:05:00'),
(908, 806, @admin_id, 'created', 'Created Block 6 Lot 2', NULL, '2026-09-05 10:06:00'),
(909, 806, @admin_id, 'owner_assigned', 'Owner assigned: Ana Liza Reyes', NULL, '2026-09-06 10:06:00'),
(910, 807, @admin_id, 'historical_record', 'Existing/historical property record for Block 7 Lot 14; Current owner: Rogelio Manalang; Existing since: 2010-01-20.', '2010-01-20', '2026-09-05 10:07:00'),
(911, 808, @admin_id, 'created', 'Created Block 8 Lot 19', NULL, '2026-09-05 10:08:00'),
(912, 808, @admin_id, 'owner_assigned', 'Owner assigned: Ramon David', NULL, '2026-09-06 10:08:00'),
(913, 809, @admin_id, 'created', 'Created Block 9 Lot 17', NULL, '2026-09-05 10:09:00'),
(914, 809, @admin_id, 'owner_assigned', 'Owner assigned: Lorna Sison', NULL, '2026-09-06 10:09:00'),
(915, 810, @admin_id, 'created', 'Created Block 10 Lot 5', NULL, '2026-09-05 10:10:00'),
(916, 810, @admin_id, 'owner_assigned', 'Owner assigned: Carmela Tolentino', NULL, '2026-09-06 10:10:00'),
(917, 811, @admin_id, 'created', 'Created Block 11 Lot 1', NULL, '2026-09-05 10:11:00'),
(918, 812, @admin_id, 'created', 'Created Block 12 Lot 3', NULL, '2026-09-05 10:12:00'),
(919, 812, @admin_id, 'owner_assigned', 'Owner assigned: Edwin Pangilinan', NULL, '2026-09-06 10:12:00'),
(920, 813, @admin_id, 'created', 'Created Block 13 Lot 6', NULL, '2026-09-05 10:13:00'),
(921, 814, @admin_id, 'created', 'Created Block 14 Lot 22', NULL, '2026-09-05 10:14:00'),
(922, 814, @admin_id, 'owner_assigned', 'Owner assigned: Paolo Garcia', NULL, '2026-09-06 10:14:00'),
(923, 815, @admin_id, 'historical_record', 'Existing/historical property record for Block 16 Lot 7; Current owner: Rosalinda Cruz; Existing since: 2007-11-03.', '2007-11-03', '2026-09-05 10:15:00'),
(924, 816, @admin_id, 'created', 'Created Block 17 Lot 12', NULL, '2026-09-05 10:16:00'),
(925, 817, @admin_id, 'created', 'Created Block 18 Lot 9', NULL, '2026-09-05 10:17:00'),
(926, 817, @admin_id, 'owner_assigned', 'Owner assigned: Bernardo Lacson', NULL, '2026-09-06 10:17:00'),
(927, 818, @admin_id, 'created', 'Created Block 19 Lot 3', NULL, '2026-09-05 10:18:00'),
(928, 819, @admin_id, 'created', 'Created Block 20 Lot 13', NULL, '2026-09-05 10:19:00'),
(929, 819, @admin_id, 'owner_assigned', 'Owner assigned: Mark Anthony Ocampo', NULL, '2026-09-06 10:19:00'),
(930, 820, @admin_id, 'created', 'Created Block 22 Lot 6', NULL, '2026-09-05 10:20:00'),
(931, 820, @admin_id, 'owner_assigned', 'Owner assigned: Arnel Guevarra', NULL, '2026-09-06 10:20:00'),
(932, 821, @admin_id, 'created', 'Created Block 23 Lot 18', NULL, '2026-09-05 10:21:00'),
(933, 822, @admin_id, 'created', 'Created Block 24 Lot 4', NULL, '2026-09-05 10:22:00'),
(934, 822, @admin_id, 'owner_assigned', 'Owner assigned: Jennifer Navarro', NULL, '2026-09-06 10:22:00'),
(935, 823, @admin_id, 'created', 'Created Block 25 Lot 16', NULL, '2026-09-05 10:23:00'),
(936, 823, @admin_id, 'owner_assigned', 'Owner assigned: Patricia Quiambao', NULL, '2026-09-06 10:23:00'),
(937, 824, @admin_id, 'created', 'Created Block 26 Lot 9', NULL, '2026-09-05 10:24:00'),
(938, 825, @admin_id, 'created', 'Created Block 27 Lot 11', NULL, '2026-09-05 10:25:00'),
(939, 825, @admin_id, 'owner_assigned', 'Owner assigned: Kristine Yabut', NULL, '2026-09-06 10:25:00'),
(940, 826, @admin_id, 'created', 'Created Block 28 Lot 14', NULL, '2026-09-05 10:26:00'),
(941, 827, @admin_id, 'created', 'Created Block 29 Lot 2', NULL, '2026-09-05 10:27:00'),
(942, 827, @admin_id, 'owner_assigned', 'Owner assigned: Dennis Mercado', NULL, '2026-09-06 10:27:00'),
(943, 828, @admin_id, 'created', 'Created Block 30 Lot 5', NULL, '2026-09-05 10:28:00'),
(944, 829, @admin_id, 'historical_record', 'Existing/historical property record for Block 31 Lot 10; Current owner: Victor Castro; Existing since: 2012-06-01.', '2012-06-01', '2026-09-05 10:29:00');

-- 10. Searches with no results (no user is stored) -----------

INSERT INTO `search_logs` (`id`, `term`, `category`, `created_at`) VALUES
(1, 'pest control', NULL, '2026-08-14 13:31:49'),
(2, 'pest control', NULL, '2026-08-12 13:09:56'),
(3, 'pest control', NULL, '2026-10-15 05:43:13'),
(4, 'pest control', NULL, '2026-08-16 23:22:09'),
(5, 'pest control', NULL, '2026-08-13 18:03:16'),
(6, 'roof repair', NULL, '2026-09-14 14:21:53'),
(7, 'roof repair', NULL, '2026-09-18 16:52:19'),
(8, 'roof repair', NULL, '2026-10-18 13:09:04'),
(9, 'pet grooming', NULL, '2026-10-09 09:37:08'),
(10, 'pet grooming', NULL, '2026-08-26 02:52:52'),
(11, 'pet grooming', NULL, '2026-10-07 21:14:46'),
(12, 'pet grooming', NULL, '2026-10-09 15:48:34'),
(13, 'welding', NULL, '2026-10-07 15:52:48'),
(14, 'welding', NULL, '2026-08-13 18:20:07'),
(15, 'computer repair', NULL, '2026-08-03 07:54:20'),
(16, 'computer repair', NULL, '2026-10-16 06:06:48'),
(17, 'computer repair', NULL, '2026-10-01 12:50:08'),
(18, 'massage', NULL, '2026-08-29 15:20:42'),
(19, 'massage', NULL, '2026-10-05 03:53:51'),
(20, 'car wash', NULL, '2026-08-16 03:27:18'),
(21, 'car wash', NULL, '2026-08-03 03:12:37'),
(22, 'car wash', NULL, '2026-08-16 23:50:31');

-- 11. Recent notifications -----------------------------------

INSERT INTO `notifications` (`id`, `user_id`, `title`, `message`, `type`, `target_page`, `related_id`, `is_read`, `created_at`) VALUES
(1101, 120, 'Request Confirmed', 'Your request for "Lorna\'s Home Catering" was confirmed by the provider.', 'request', 'myservices', 1045, 0, '2026-10-16 10:34:11'),
(1102, 119, 'Request Confirmed', 'Your request for "Carpentry & Furniture Repair" was confirmed by the provider.', 'request', 'myservices', 1046, 0, '2026-10-17 10:02:59'),
(1103, 103, 'New Service Request', 'You received a new request for "Home Cleaning Services" scheduled for 2026-10-24.', 'request', 'myservices', 1047, 0, '2026-10-19 06:36:00'),
(1104, 106, 'New Service Request', 'You received a new request for "Lorna\'s Home Catering" scheduled for 2026-10-20.', 'request', 'myservices', 1048, 0, '2026-10-19 16:52:57'),
(1105, 101, 'New Service Request', 'You received a new request for "Plumbing Repairs & Installation" scheduled for 2026-10-21.', 'request', 'myservices', 1049, 0, '2026-10-19 21:00:00'),
(1106, 120, 'Request Confirmed', 'Your request for "Carpentry & Furniture Repair" was confirmed by the provider.', 'request', 'myservices', 1050, 0, '2026-10-20 22:16:03'),
(1107, 104, 'New Service Request', 'You received a new request for "Carpentry & Furniture Repair" scheduled for 2026-10-25.', 'request', 'myservices', 1051, 0, '2026-10-20 23:47:51'),
(1108, 112, 'Request Confirmed', 'Your request for "Licensed Electrician" was confirmed by the provider.', 'request', 'myservices', 1052, 0, '2026-10-21 22:20:49'),
(1109, 105, 'New Service Request', 'You received a new request for "Aircon Cleaning & Repair" scheduled for 2026-10-24.', 'request', 'myservices', 1053, 0, '2026-10-21 23:24:00'),
(1110, 106, 'New Service Request', 'You received a new request for "Lorna\'s Home Catering" scheduled for 2026-11-02.', 'request', 'myservices', 1055, 0, '2026-10-17 16:05:00'),
(1111, 116, 'Request Confirmed', 'Your request for "Licensed Electrician" was confirmed by the provider.', 'request', 'myservices', 1056, 0, '2026-10-21 20:41:00'),
(1113, 111, 'Request Confirmed', 'Your request for "Aircon Cleaning & Repair" on 2026-10-24 was confirmed by Arnel Guevarra.', 'request', 'myservices', 1054, 0, '2026-10-19 11:05:00'),
(1114, 111, 'New Message', 'Arnel Guevarra sent you a message.', 'message', 'messages', NULL, 1, '2026-10-19 10:25:00'),
(1115, 111, 'Service Completed', '"Plumbing Repairs & Installation" was marked as done. You can now rate the provider.', 'request', 'dashboard', 1039, 0, '2026-09-22 16:12:00'),
(1116, 111, 'New Notice', 'Scheduled Water Interruption on October 28. Please store enough water the night before.', 'notice', 'notices', 501, 0, '2026-10-21 08:15:00'),
(1117, 108, 'Service Submitted', 'Your service listing "Garden & Lawn Care" was submitted and is waiting for HOA approval.', 'service', 'myservices', 207, 0, '2026-10-18 17:25:00');

COMMIT;
