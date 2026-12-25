-- TOURIFY MySQL / MariaDB Schema (Database: `tour`)
-- Engine: InnoDB (ACID transactions, foreign keys, SELECT ... FOR UPDATE row locks)
-- Compatible with XAMPP MariaDB 10.4+ and MySQL 8.0+
-- You can also import this file directly into phpMyAdmin -> Database `tour` -> Import.

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS _migrations (
  name VARCHAR(160) PRIMARY KEY,
  applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 1. RBAC: roles, permissions, role_permissions
CREATE TABLE IF NOT EXISTS roles (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS permissions (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,
  description TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id CHAR(36) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_perm FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Identity & Sessions
CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30),
  avatar_url TEXT,
  role_id CHAR(36) NOT NULL,
  firebase_uid VARCHAR(128) NULL UNIQUE,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  email_verified TINYINT(1) NOT NULL DEFAULT 0,
  email_verified_at DATETIME(3) NULL,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME(3) NULL,
  last_login_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_users_role_id (role_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address VARCHAR(64),
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  purpose VARCHAR(32) NOT NULL,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at DATETIME(3) NOT NULL,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_auth_tokens_user_purpose (user_id, purpose),
  CONSTRAINT fk_auth_tokens_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Firebase Cloud Messaging Device Tokens (linked to MySQL users)
CREATE TABLE IF NOT EXISTS firebase_fcm_tokens (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  fcm_token VARCHAR(255) NOT NULL UNIQUE,
  device_label VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_fcm_user (user_id),
  CONSTRAINT fk_fcm_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Destinations & Attractions
CREATE TABLE IF NOT EXISTS destinations (
  id CHAR(36) PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(140) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  category VARCHAR(50) NOT NULL,
  description TEXT NOT NULL,
  best_season VARCHAR(80) NOT NULL,
  avg_budget_inr INT NOT NULL DEFAULT 0,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.5,
  review_count INT NOT NULL DEFAULT 0,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  image_url TEXT NOT NULL,
  is_popular TINYINT(1) NOT NULL DEFAULT 0,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_dest_city (city, country),
  KEY idx_dest_cat (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attractions (
  id CHAR(36) PRIMARY KEY,
  destination_id CHAR(36) NOT NULL,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  entry_fee_paise BIGINT NOT NULL DEFAULT 0,
  open_hours VARCHAR(100) NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 90,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  image_url TEXT NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.5,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_attr_dest (destination_id),
  CONSTRAINT fk_attr_dest FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Hotels, Rooms & Bookings (Authoritative in MySQL InnoDB)
CREATE TABLE IF NOT EXISTS hotels (
  id CHAR(36) PRIMARY KEY,
  destination_id CHAR(36) NOT NULL,
  owner_id CHAR(36) NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  description TEXT NOT NULL,
  star_rating INT NOT NULL DEFAULT 4,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.4,
  review_count INT NOT NULL DEFAULT 0,
  min_price_paise BIGINT NOT NULL DEFAULT 0,
  amenities JSON NOT NULL,
  photos JSON NOT NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  contact_phone VARCHAR(30) NULL,
  contact_email VARCHAR(255) NULL,
  check_in_time VARCHAR(10) NOT NULL DEFAULT '14:00',
  check_out_time VARCHAR(10) NOT NULL DEFAULT '11:00',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_hotels_dest (destination_id),
  KEY idx_hotels_city_active (city, is_active),
  CONSTRAINT fk_hotels_dest FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_hotels_owner FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hotel_rooms (
  id CHAR(36) PRIMARY KEY,
  hotel_id CHAR(36) NOT NULL,
  room_type VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  price_paise BIGINT NOT NULL,
  max_guests INT NOT NULL DEFAULT 2,
  total_inventory INT NOT NULL DEFAULT 5,
  amenities JSON NOT NULL,
  photo_url TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  KEY idx_rooms_hotel (hotel_id),
  CONSTRAINT fk_rooms_hotel FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hotel_food_menu (
  id CHAR(36) PRIMARY KEY,
  hotel_id CHAR(36) NOT NULL,
  item_name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'Main Course',
  price_paise BIGINT NOT NULL DEFAULT 0,
  is_veg TINYINT(1) NOT NULL DEFAULT 1,
  image_url TEXT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_hfm_hotel (hotel_id),
  CONSTRAINT fk_hfm_hotel FOREIGN KEY (hotel_id) REFERENCES hotels(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS hotel_bookings (
  id CHAR(36) PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  hotel_id CHAR(36) NOT NULL,
  room_id CHAR(36) NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  guests INT NOT NULL,
  rooms_count INT NOT NULL DEFAULT 1,
  nights INT NOT NULL,
  subtotal_paise BIGINT NOT NULL,
  tax_paise BIGINT NOT NULL,
  total_paise BIGINT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
  payment_status VARCHAR(32) NOT NULL DEFAULT 'PAID',
  payment_method VARCHAR(32) NOT NULL DEFAULT 'WALLET',
  special_requests TEXT,
  cancelled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_hb_room_dates (room_id, check_in_date, check_out_date),
  KEY idx_hb_user (user_id),
  CONSTRAINT fk_hb_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_hb_hotel FOREIGN KEY (hotel_id) REFERENCES hotels(id),
  CONSTRAINT fk_hb_room FOREIGN KEY (room_id) REFERENCES hotel_rooms(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Restaurants, Menus & Table Reservations
CREATE TABLE IF NOT EXISTS restaurants (
  id CHAR(36) PRIMARY KEY,
  destination_id CHAR(36) NOT NULL,
  owner_id CHAR(36) NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  cuisine_type VARCHAR(80) NOT NULL,
  price_range VARCHAR(16) NOT NULL,
  avg_cost_for_two INT NOT NULL DEFAULT 0,
  open_hours VARCHAR(100) NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.5,
  review_count INT NOT NULL DEFAULT 0,
  image_url TEXT NOT NULL,
  latitude DECIMAL(9,6) NOT NULL,
  longitude DECIMAL(9,6) NOT NULL,
  accepts_tables TINYINT(1) NOT NULL DEFAULT 1,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_rest_dest (destination_id),
  KEY idx_rest_city_cuisine (city, cuisine_type),
  CONSTRAINT fk_rest_dest FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_rest_owner FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS restaurant_menus (
  id CHAR(36) PRIMARY KEY,
  restaurant_id CHAR(36) NOT NULL,
  item_name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  price_paise BIGINT NOT NULL DEFAULT 0,
  is_veg TINYINT(1) NOT NULL DEFAULT 1,
  image_url TEXT NOT NULL,
  is_available TINYINT(1) NOT NULL DEFAULT 1,
  KEY idx_menu_rest (restaurant_id),
  CONSTRAINT fk_menu_rest FOREIGN KEY (restaurant_id) REFERENCES restaurants(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS restaurant_reservations (
  id CHAR(36) PRIMARY KEY,
  reservation_code VARCHAR(32) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  restaurant_id CHAR(36) NOT NULL,
  reservation_time DATETIME(3) NOT NULL,
  party_size INT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
  notes TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_res_rest_time (restaurant_id, reservation_time),
  KEY idx_res_user (user_id),
  CONSTRAINT fk_res_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_res_rest FOREIGN KEY (restaurant_id) REFERENCES restaurants(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Tour Packages & Bookings
CREATE TABLE IF NOT EXISTS tour_packages (
  id CHAR(36) PRIMARY KEY,
  destination_id CHAR(36) NOT NULL,
  operator_id CHAR(36) NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  duration_days INT NOT NULL,
  price_paise BIGINT NOT NULL,
  max_group_size INT NOT NULL DEFAULT 20,
  highlights JSON NOT NULL,
  inclusions JSON NOT NULL,
  transport_info VARCHAR(160) NOT NULL,
  image_url TEXT NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 4.7,
  review_count INT NOT NULL DEFAULT 0,
  is_trending TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_tour_dest (destination_id),
  CONSTRAINT fk_tour_dest FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE,
  CONSTRAINT fk_tour_op FOREIGN KEY (operator_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tour_bookings (
  id CHAR(36) PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  tour_package_id CHAR(36) NOT NULL,
  travel_date DATE NOT NULL,
  travelers INT NOT NULL,
  subtotal_paise BIGINT NOT NULL,
  tax_paise BIGINT NOT NULL,
  total_paise BIGINT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED',
  payment_status VARCHAR(32) NOT NULL DEFAULT 'PAID',
  cancelled_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_tb_user (user_id),
  KEY idx_tb_pkg_date (tour_package_id, travel_date),
  CONSTRAINT fk_tb_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_tb_pkg FOREIGN KEY (tour_package_id) REFERENCES tour_packages(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Itineraries
CREATE TABLE IF NOT EXISTS itineraries (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  travelers INT NOT NULL DEFAULT 2,
  estimated_cost_inr INT NOT NULL DEFAULT 0,
  share_token VARCHAR(48) NOT NULL UNIQUE,
  is_public TINYINT(1) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_itin_user (user_id),
  CONSTRAINT fk_itin_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS itinerary_items (
  id CHAR(36) PRIMARY KEY,
  itinerary_id CHAR(36) NOT NULL,
  day_number INT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  item_type VARCHAR(32) NOT NULL,
  title VARCHAR(160) NOT NULL,
  location_name VARCHAR(160) NOT NULL,
  latitude DECIMAL(9,6) NULL,
  longitude DECIMAL(9,6) NULL,
  estimated_inr INT NOT NULL DEFAULT 0,
  scheduled_time VARCHAR(16) NULL,
  notes TEXT,
  KEY idx_ititem_itin_day (itinerary_id, day_number),
  CONSTRAINT fk_ititem_itin FOREIGN KEY (itinerary_id) REFERENCES itineraries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Digital Passes, QR Verification & Check-In/Out
CREATE TABLE IF NOT EXISTS entry_passes (
  id CHAR(36) PRIMARY KEY,
  pass_code VARCHAR(36) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  pass_type VARCHAR(40) NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id CHAR(36) NULL,
  holder_name VARCHAR(120) NOT NULL,
  title VARCHAR(180) NOT NULL,
  location_name VARCHAR(180) NOT NULL,
  valid_from DATETIME(3) NOT NULL,
  valid_until DATETIME(3) NOT NULL,
  price_paise BIGINT NOT NULL DEFAULT 0,
  qr_nonce VARCHAR(64) NOT NULL,
  qr_payload VARCHAR(512) NOT NULL UNIQUE,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  verification_count INT NOT NULL DEFAULT 0,
  used_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_ep_user (user_id),
  KEY idx_ep_status (status),
  CONSTRAINT fk_ep_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS stay_passes (
  id CHAR(36) PRIMARY KEY,
  pass_code VARCHAR(36) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  hotel_booking_id CHAR(36) NOT NULL UNIQUE,
  holder_name VARCHAR(120) NOT NULL,
  hotel_name VARCHAR(180) NOT NULL,
  room_type VARCHAR(100) NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  qr_nonce VARCHAR(64) NOT NULL,
  qr_payload VARCHAR(512) NOT NULL UNIQUE,
  stay_status VARCHAR(24) NOT NULL DEFAULT 'RESERVED',
  checked_in_at DATETIME(3) NULL,
  checked_out_at DATETIME(3) NULL,
  late_fee_paise BIGINT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_sp_user (user_id),
  CONSTRAINT fk_sp_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_sp_booking FOREIGN KEY (hotel_booking_id) REFERENCES hotel_bookings(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS qr_verifications (
  id CHAR(36) PRIMARY KEY,
  pass_kind VARCHAR(20) NOT NULL,
  pass_id CHAR(36) NULL,
  pass_code VARCHAR(64) NOT NULL,
  verified_by_id CHAR(36) NOT NULL,
  result VARCHAR(32) NOT NULL,
  reason TEXT,
  verified_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_qrv_code (pass_code),
  KEY idx_qrv_time (verified_at),
  CONSTRAINT fk_qrv_staff FOREIGN KEY (verified_by_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS checkin_checkout_logs (
  id CHAR(36) PRIMARY KEY,
  pass_kind VARCHAR(20) NOT NULL,
  pass_id CHAR(36) NOT NULL,
  pass_code VARCHAR(36) NOT NULL,
  action VARCHAR(20) NOT NULL,
  staff_user_id CHAR(36) NOT NULL,
  late_minutes INT NOT NULL DEFAULT 0,
  late_fee_paise BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  event_time DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_cico_pass (pass_id),
  CONSTRAINT fk_cico_staff FOREIGN KEY (staff_user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Double-Entry Wallet Ledger, Payments & Refunds
CREATE TABLE IF NOT EXISTS wallets (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL UNIQUE,
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  balance_paise BIGINT NOT NULL DEFAULT 0,
  is_frozen TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_wallets_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id CHAR(36) PRIMARY KEY,
  wallet_id CHAR(36) NULL,
  transaction_group_id CHAR(36) NOT NULL,
  account_code VARCHAR(64) NOT NULL,
  entry_type VARCHAR(10) NOT NULL,
  amount_paise BIGINT NOT NULL,
  balance_after_paise BIGINT NULL,
  category VARCHAR(40) NOT NULL,
  reference_type VARCHAR(40) NULL,
  reference_id VARCHAR(80) NULL,
  description TEXT NOT NULL,
  idempotency_key VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_wtx_wallet_created (wallet_id, created_at),
  KEY idx_wtx_group (transaction_group_id),
  UNIQUE KEY uq_wtx_idemp_acct (idempotency_key, account_code),
  CONSTRAINT fk_wtx_wallet FOREIGN KEY (wallet_id) REFERENCES wallets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  provider VARCHAR(32) NOT NULL DEFAULT 'RAZORPAY',
  mode VARCHAR(16) NOT NULL DEFAULT 'sandbox',
  purpose VARCHAR(40) NOT NULL,
  reference_id VARCHAR(80) NULL,
  provider_order_id VARCHAR(120) NOT NULL UNIQUE,
  provider_payment_id VARCHAR(120) NULL,
  provider_signature TEXT NULL,
  amount_paise BIGINT NOT NULL,
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  method VARCHAR(32) NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'CREATED',
  metadata JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_ptx_user (user_id),
  CONSTRAINT fk_ptx_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS refunds (
  id CHAR(36) PRIMARY KEY,
  refund_code VARCHAR(32) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  payment_transaction_id CHAR(36) NULL,
  reference_type VARCHAR(40) NOT NULL,
  reference_id CHAR(36) NOT NULL,
  amount_paise BIGINT NOT NULL,
  reason TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  processed_by_id CHAR(36) NULL,
  processed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_refunds_status (status),
  CONSTRAINT fk_refunds_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_refunds_pay FOREIGN KEY (payment_transaction_id) REFERENCES payment_transactions(id),
  CONSTRAINT fk_refunds_proc FOREIGN KEY (processed_by_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Reviews, Notifications, Immutable Audit Logs & Support Tickets
CREATE TABLE IF NOT EXISTS reviews (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  target_type VARCHAR(32) NOT NULL,
  target_id CHAR(36) NOT NULL,
  rating INT NOT NULL,
  title VARCHAR(140) NOT NULL,
  comment TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_reviews_target (target_type, target_id),
  CONSTRAINT fk_reviews_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  category VARCHAR(40) NOT NULL,
  title VARCHAR(140) NOT NULL,
  message TEXT NOT NULL,
  firebase_message_id VARCHAR(180) NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  metadata JSON NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_notif_user_read (user_id, is_read),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NULL,
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60) NULL,
  entity_id VARCHAR(80) NULL,
  status VARCHAR(24) NOT NULL,
  ip_address VARCHAR(64) NULL,
  user_agent TEXT,
  metadata JSON NOT NULL,
  prev_hash VARCHAR(64) NOT NULL,
  record_hash VARCHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_audit_user (user_id),
  KEY idx_audit_action (action),
  KEY idx_audit_created (created_at),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS support_tickets (
  id CHAR(36) PRIMARY KEY,
  ticket_code VARCHAR(32) NOT NULL UNIQUE,
  user_id CHAR(36) NOT NULL,
  subject VARCHAR(180) NOT NULL,
  category VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'OPEN',
  admin_reply TEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  KEY idx_tickets_user (user_id),
  CONSTRAINT fk_tickets_user FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
