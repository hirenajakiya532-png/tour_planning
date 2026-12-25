-- TOURIFY Least-Privilege Database Initialization
-- Executed once when the PostgreSQL container initializes.
-- The application connects as `tourify_app` (never superuser).

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'tourify_app') THEN
    CREATE ROLE tourify_app WITH LOGIN PASSWORD 'CHANGE_ME_VIA_ENV';
  END IF;
END
$$;

GRANT CONNECT ON DATABASE tourify TO tourify_app;
GRANT USAGE ON SCHEMA public TO tourify_app;

-- Default privileges for tables created by migrations
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO tourify_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO tourify_app;

-- Note: After running migrations, revoke UPDATE/DELETE on immutable tables:
--   REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM tourify_app;
--   REVOKE UPDATE, DELETE, TRUNCATE ON wallet_transactions FROM tourify_app;
