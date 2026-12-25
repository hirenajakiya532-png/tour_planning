-- TOURIFY Initial PostgreSQL Schema Migration (0001_init)
-- Compatible with PostgreSQL 15/16+ and embedded PGlite PostgreSQL.

-- 1. RBAC: roles, permissions, role_permissions
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY,
  code VARCHAR(80) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- 2. Identity & Sessions
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30),
  avatar_url TEXT,
  role_id UUID NOT NULL REFERENCES roles(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verified_at TIMESTAMPTZ,
  failed_login_attempts INT NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_users_role_id ON users(role_id);

CREATE TABLE IF NOT EXISTS user_sessions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address VARCHAR(64),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id ON user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at ON user_sessions(expires_at);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose VARCHAR(32) NOT NULL CHECK (purpose IN ('EMAIL_VERIFY', 'PASSWORD_RESET')),
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose);

-- 3. Destinations & Attractions
CREATE TABLE IF NOT EXISTS destinations (
  id UUID PRIMARY KEY,
  slug VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(140) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL,
  country VARCHAR(80) NOT NULL DEFAULT 'India',
  category VARCHAR(50) NOT NULL,
  description TEXT NOT NULL,
  best_season VARCHAR(80) NOT NULL,
  avg_budget_inr INT NOT NULL CHECK (avg_budget_inr >= 0),
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5 CHECK (rating BETWEEN 0 AND 5),
  review_count INT NOT NULL DEFAULT 0,
  latitude NUMERIC(9,6) NOT NULL,
  longitude NUMERIC(9,6) NOT NULL,
  image_url TEXT NOT NULL,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_destinations_city_country ON destinations(city, country);
CREATE INDEX IF NOT EXISTS idx_destinations_category ON destinations(category);

CREATE TABLE IF NOT EXISTS attractions (
  id UUID PRIMARY KEY,
  destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  name VARCHAR(160) NOT NULL,
  category VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  entry_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (entry_fee_paise >= 0),
  open_hours VARCHAR(100) NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 90,
  latitude NUMERIC(9,6) NOT NULL,
  longitude NUMERIC(9,6) NOT NULL,
  image_url TEXT NOT NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attractions_destination_id ON attractions(destination_id);

-- 4. Hotels, Rooms & Bookings
CREATE TABLE IF NOT EXISTS hotels (
  id UUID PRIMARY KEY,
  destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  owner_id UUID REFERENCES users(id),
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  description TEXT NOT NULL,
  star_rating INT NOT NULL DEFAULT 4 CHECK (star_rating BETWEEN 1 AND 5),
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.4,
  review_count INT NOT NULL DEFAULT 0,
  min_price_paise BIGINT NOT NULL CHECK (min_price_paise >= 0),
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  latitude NUMERIC(9,6) NOT NULL,
  longitude NUMERIC(9,6) NOT NULL,
  contact_phone VARCHAR(30),
  contact_email VARCHAR(255),
  check_in_time VARCHAR(10) NOT NULL DEFAULT '14:00',
  check_out_time VARCHAR(10) NOT NULL DEFAULT '11:00',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hotels_destination_id ON hotels(destination_id);
CREATE INDEX IF NOT EXISTS idx_hotels_city_active ON hotels(city, is_active);

CREATE TABLE IF NOT EXISTS hotel_rooms (
  id UUID PRIMARY KEY,
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  room_type VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  price_paise BIGINT NOT NULL CHECK (price_paise > 0),
  max_guests INT NOT NULL DEFAULT 2 CHECK (max_guests > 0),
  total_inventory INT NOT NULL DEFAULT 5 CHECK (total_inventory > 0),
  amenities JSONB NOT NULL DEFAULT '[]'::jsonb,
  photo_url TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_hotel_rooms_hotel_id ON hotel_rooms(hotel_id);

CREATE TABLE IF NOT EXISTS hotel_food_menu (
  id UUID PRIMARY KEY,
  hotel_id UUID NOT NULL REFERENCES hotels(id) ON DELETE CASCADE,
  item_name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL DEFAULT 'Main Course',
  price_paise BIGINT NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_hotel_food_menu_hotel_id ON hotel_food_menu(hotel_id);

CREATE TABLE IF NOT EXISTS hotel_bookings (
  id UUID PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  hotel_id UUID NOT NULL REFERENCES hotels(id),
  room_id UUID NOT NULL REFERENCES hotel_rooms(id),
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  guests INT NOT NULL CHECK (guests > 0),
  rooms_count INT NOT NULL DEFAULT 1 CHECK (rooms_count > 0),
  nights INT NOT NULL CHECK (nights > 0),
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  tax_paise BIGINT NOT NULL CHECK (tax_paise >= 0),
  total_paise BIGINT NOT NULL CHECK (total_paise >= 0),
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'COMPLETED', 'CANCELLED')),
  payment_status VARCHAR(32) NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'REFUNDED', 'FAILED')),
  payment_method VARCHAR(32) NOT NULL DEFAULT 'WALLET',
  special_requests TEXT,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (check_out_date > check_in_date)
);
CREATE INDEX IF NOT EXISTS idx_hotel_bookings_room_dates ON hotel_bookings(room_id, check_in_date, check_out_date);
CREATE INDEX IF NOT EXISTS idx_hotel_bookings_user_id ON hotel_bookings(user_id);

-- 5. Restaurants, Menus & Table Reservations
CREATE TABLE IF NOT EXISTS restaurants (
  id UUID PRIMARY KEY,
  destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  owner_id UUID REFERENCES users(id),
  slug VARCHAR(120) NOT NULL UNIQUE,
  name VARCHAR(160) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address TEXT NOT NULL,
  cuisine_type VARCHAR(80) NOT NULL,
  price_range VARCHAR(16) NOT NULL,
  avg_cost_for_two INT NOT NULL CHECK (avg_cost_for_two >= 0),
  open_hours VARCHAR(100) NOT NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.5,
  review_count INT NOT NULL DEFAULT 0,
  image_url TEXT NOT NULL,
  latitude NUMERIC(9,6) NOT NULL,
  longitude NUMERIC(9,6) NOT NULL,
  accepts_tables BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  data_source VARCHAR(40) NOT NULL DEFAULT 'SAMPLE_SEED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_restaurants_destination_id ON restaurants(destination_id);
CREATE INDEX IF NOT EXISTS idx_restaurants_city_cuisine ON restaurants(city, cuisine_type);

CREATE TABLE IF NOT EXISTS restaurant_menus (
  id UUID PRIMARY KEY,
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  item_name VARCHAR(140) NOT NULL,
  category VARCHAR(60) NOT NULL,
  description TEXT NOT NULL,
  price_paise BIGINT NOT NULL CHECK (price_paise >= 0),
  is_veg BOOLEAN NOT NULL DEFAULT TRUE,
  image_url TEXT NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_restaurant_menus_restaurant_id ON restaurant_menus(restaurant_id);

CREATE TABLE IF NOT EXISTS restaurant_reservations (
  id UUID PRIMARY KEY,
  reservation_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id),
  reservation_time TIMESTAMPTZ NOT NULL,
  party_size INT NOT NULL CHECK (party_size BETWEEN 1 AND 20),
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reservations_restaurant_time ON restaurant_reservations(restaurant_id, reservation_time);
CREATE INDEX IF NOT EXISTS idx_reservations_user_id ON restaurant_reservations(user_id);

-- 6. Tour Packages & Bookings
CREATE TABLE IF NOT EXISTS tour_packages (
  id UUID PRIMARY KEY,
  destination_id UUID NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
  operator_id UUID REFERENCES users(id),
  slug VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  duration_days INT NOT NULL CHECK (duration_days > 0),
  price_paise BIGINT NOT NULL CHECK (price_paise > 0),
  max_group_size INT NOT NULL DEFAULT 20 CHECK (max_group_size > 0),
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  inclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  transport_info VARCHAR(160) NOT NULL,
  image_url TEXT NOT NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 4.7,
  review_count INT NOT NULL DEFAULT 0,
  is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tour_packages_destination_id ON tour_packages(destination_id);

CREATE TABLE IF NOT EXISTS tour_bookings (
  id UUID PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  tour_package_id UUID NOT NULL REFERENCES tour_packages(id),
  travel_date DATE NOT NULL,
  travelers INT NOT NULL CHECK (travelers > 0),
  subtotal_paise BIGINT NOT NULL CHECK (subtotal_paise >= 0),
  tax_paise BIGINT NOT NULL CHECK (tax_paise >= 0),
  total_paise BIGINT NOT NULL CHECK (total_paise >= 0),
  status VARCHAR(32) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED')),
  payment_status VARCHAR(32) NOT NULL DEFAULT 'PAID' CHECK (payment_status IN ('PENDING', 'PAID', 'REFUNDED', 'FAILED')),
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_tour_bookings_user_id ON tour_bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_tour_bookings_pkg_date ON tour_bookings(tour_package_id, travel_date);

-- 7. Custom Itineraries
CREATE TABLE IF NOT EXISTS itineraries (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(160) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  travelers INT NOT NULL DEFAULT 2 CHECK (travelers > 0),
  estimated_cost_inr INT NOT NULL DEFAULT 0,
  share_token VARCHAR(48) NOT NULL UNIQUE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date >= start_date)
);
CREATE INDEX IF NOT EXISTS idx_itineraries_user_id ON itineraries(user_id);

CREATE TABLE IF NOT EXISTS itinerary_items (
  id UUID PRIMARY KEY,
  itinerary_id UUID NOT NULL REFERENCES itineraries(id) ON DELETE CASCADE,
  day_number INT NOT NULL CHECK (day_number > 0),
  sort_order INT NOT NULL DEFAULT 0,
  item_type VARCHAR(32) NOT NULL,
  title VARCHAR(160) NOT NULL,
  location_name VARCHAR(160) NOT NULL,
  latitude NUMERIC(9,6),
  longitude NUMERIC(9,6),
  estimated_inr INT NOT NULL DEFAULT 0 CHECK (estimated_inr >= 0),
  scheduled_time VARCHAR(16),
  notes TEXT
);
CREATE INDEX IF NOT EXISTS idx_itinerary_items_itinerary_day ON itinerary_items(itinerary_id, day_number);

-- 8. Digital Passes, QR Verification & Check-In/Out
CREATE TABLE IF NOT EXISTS entry_passes (
  id UUID PRIMARY KEY,
  pass_code VARCHAR(36) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  pass_type VARCHAR(40) NOT NULL CHECK (pass_type IN ('TOURIST_ENTRY', 'ATTRACTION_ENTRY', 'TOUR_PACKAGE', 'EVENT_ENTRY')),
  reference_type VARCHAR(40),
  reference_id UUID,
  holder_name VARCHAR(120) NOT NULL,
  title VARCHAR(180) NOT NULL,
  location_name VARCHAR(180) NOT NULL,
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  price_paise BIGINT NOT NULL DEFAULT 0 CHECK (price_paise >= 0),
  qr_nonce VARCHAR(64) NOT NULL,
  qr_payload TEXT NOT NULL UNIQUE,
  status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'USED', 'EXPIRED', 'REVOKED')),
  verification_count INT NOT NULL DEFAULT 0,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_entry_passes_user_id ON entry_passes(user_id);
CREATE INDEX IF NOT EXISTS idx_entry_passes_status ON entry_passes(status);

CREATE TABLE IF NOT EXISTS stay_passes (
  id UUID PRIMARY KEY,
  pass_code VARCHAR(36) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  hotel_booking_id UUID NOT NULL UNIQUE REFERENCES hotel_bookings(id),
  holder_name VARCHAR(120) NOT NULL,
  hotel_name VARCHAR(180) NOT NULL,
  room_type VARCHAR(100) NOT NULL,
  check_in_date DATE NOT NULL,
  check_out_date DATE NOT NULL,
  qr_nonce VARCHAR(64) NOT NULL,
  qr_payload TEXT NOT NULL UNIQUE,
  stay_status VARCHAR(24) NOT NULL DEFAULT 'RESERVED' CHECK (stay_status IN ('RESERVED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED')),
  checked_in_at TIMESTAMPTZ,
  checked_out_at TIMESTAMPTZ,
  late_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (late_fee_paise >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stay_passes_user_id ON stay_passes(user_id);

CREATE TABLE IF NOT EXISTS qr_verifications (
  id UUID PRIMARY KEY,
  pass_kind VARCHAR(20) NOT NULL CHECK (pass_kind IN ('ENTRY', 'STAY', 'UNKNOWN')),
  pass_id UUID,
  pass_code VARCHAR(64) NOT NULL,
  verified_by_id UUID NOT NULL REFERENCES users(id),
  result VARCHAR(32) NOT NULL CHECK (result IN ('VALID', 'ALREADY_USED', 'EXPIRED', 'INVALID_SIGNATURE', 'REVOKED', 'NOT_FOUND')),
  reason TEXT,
  verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_qr_verifications_pass_code ON qr_verifications(pass_code);
CREATE INDEX IF NOT EXISTS idx_qr_verifications_verified_at ON qr_verifications(verified_at);

CREATE TABLE IF NOT EXISTS checkin_checkout_logs (
  id UUID PRIMARY KEY,
  pass_kind VARCHAR(20) NOT NULL CHECK (pass_kind IN ('ENTRY', 'STAY')),
  pass_id UUID NOT NULL,
  pass_code VARCHAR(36) NOT NULL,
  action VARCHAR(20) NOT NULL CHECK (action IN ('CHECK_IN', 'CHECK_OUT')),
  staff_user_id UUID NOT NULL REFERENCES users(id),
  late_minutes INT NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  late_fee_paise BIGINT NOT NULL DEFAULT 0 CHECK (late_fee_paise >= 0),
  notes TEXT,
  event_time TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_checkin_checkout_pass_id ON checkin_checkout_logs(pass_id);

-- 9. Double-Entry Wallet Ledger, Payments & Refunds
CREATE TABLE IF NOT EXISTS wallets (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES users(id),
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  is_frozen BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id UUID PRIMARY KEY,
  wallet_id UUID REFERENCES wallets(id),
  transaction_group_id UUID NOT NULL,
  account_code VARCHAR(64) NOT NULL,
  entry_type VARCHAR(10) NOT NULL CHECK (entry_type IN ('DEBIT', 'CREDIT')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  balance_after_paise BIGINT,
  category VARCHAR(40) NOT NULL,
  reference_type VARCHAR(40),
  reference_id VARCHAR(80),
  description TEXT NOT NULL,
  idempotency_key VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_wallet_created ON wallet_transactions(wallet_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_group ON wallet_transactions(transaction_group_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_tx_idempotency_acct ON wallet_transactions(idempotency_key, account_code) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  idempotency_key VARCHAR(120) NOT NULL UNIQUE,
  provider VARCHAR(32) NOT NULL DEFAULT 'RAZORPAY',
  mode VARCHAR(16) NOT NULL DEFAULT 'sandbox' CHECK (mode IN ('sandbox', 'live')),
  purpose VARCHAR(40) NOT NULL,
  reference_id VARCHAR(80),
  provider_order_id VARCHAR(120) NOT NULL UNIQUE,
  provider_payment_id VARCHAR(120),
  provider_signature TEXT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  method VARCHAR(32),
  status VARCHAR(24) NOT NULL DEFAULT 'CREATED' CHECK (status IN ('CREATED', 'CAPTURED', 'FAILED', 'REFUNDED')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payment_tx_user_id ON payment_transactions(user_id);

CREATE TABLE IF NOT EXISTS refunds (
  id UUID PRIMARY KEY,
  refund_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  payment_transaction_id UUID REFERENCES payment_transactions(id),
  reference_type VARCHAR(40) NOT NULL,
  reference_id UUID NOT NULL,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  reason TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'PROCESSED')),
  processed_by_id UUID REFERENCES users(id),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON refunds(status);

-- 10. Reviews, Notifications, Immutable Audit Logs, Support Tickets
CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  target_type VARCHAR(32) NOT NULL CHECK (target_type IN ('DESTINATION', 'HOTEL', 'RESTAURANT', 'TOUR')),
  target_id UUID NOT NULL,
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title VARCHAR(140) NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target_type, target_id);

CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category VARCHAR(40) NOT NULL,
  title VARCHAR(140) NOT NULL,
  message TEXT NOT NULL,
  firebase_message_id VARCHAR(180),
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id, is_read);

CREATE TABLE IF NOT EXISTS firebase_fcm_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fcm_token VARCHAR(255) NOT NULL UNIQUE,
  device_label VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  action VARCHAR(80) NOT NULL,
  entity_type VARCHAR(60),
  entity_id VARCHAR(80),
  status VARCHAR(24) NOT NULL CHECK (status IN ('SUCCESS', 'FAILURE', 'BLOCKED')),
  ip_address VARCHAR(64),
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  prev_hash VARCHAR(64) NOT NULL,
  record_hash VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY,
  ticket_code VARCHAR(32) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id),
  subject VARCHAR(180) NOT NULL,
  category VARCHAR(40) NOT NULL,
  message TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  admin_reply TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user_id ON support_tickets(user_id);

-- ============================================================
-- Immutability Enforcement Triggers (PostgreSQL level)
-- ============================================================
CREATE OR REPLACE FUNCTION prevent_immutable_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only and cannot be modified or deleted', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();

DROP TRIGGER IF EXISTS trg_wallet_tx_immutable ON wallet_transactions;
CREATE TRIGGER trg_wallet_tx_immutable
  BEFORE UPDATE OR DELETE ON wallet_transactions
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_mutation();
