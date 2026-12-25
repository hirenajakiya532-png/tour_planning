# TOURIFY — System Architecture & Database Design

## 1. High-Level Architecture

```
                     ┌──────────────────────────────────────┐
                     │          Nginx (TLS 1.3)             │
                     │  Security Headers · Rate Limiting    │
                     └───────────────┬──────────────────────┘
                                     │
                 ┌───────────────────┴───────────────────┐
                 ▼                                       ▼
┌────────────────────────────────┐     ┌───────────────────────────────────┐
│   React 18 + TypeScript SPA    │     │   Node.js + Express + TypeScript  │
│  Tailwind CSS · TanStack Query │◄────┤  REST API + SSE Real-Time Stream  │
│  React Router · Leaflet Maps   │ API │  Helmet · CSP · CSRF · Zod · RBAC │
└────────────────────────────────┘     └──────────┬──────────────┬─────────┘
                                                  │              │
                        ┌─────────────────────────┤              ├──────────────────────┐
                        ▼                         ▼              ▼                      ▼
            ┌──────────────────────┐   ┌──────────────────┐  ┌──────────┐   ┌──────────────────┐
            │    PostgreSQL 16+    │   │     Redis 7      │  │ Razorpay │   │   SMTP / Email   │
            │  (PGlite embedded in │   │ (Optional cache  │  │ (Live or │   │  (Nodemailer or  │
            │   local dev mode)    │   │  & SSE pub/sub)  │  │ Sandbox) │   │   dev outbox)    │
            └──────────────────────┘   └──────────────────┘  └──────────┘   └──────────────────┘
```

### Honest Runtime Modes
| Subsystem | Production Configuration | Local Dev Fallback (Clearly Marked) |
|---|---|---|
| **Database** | External PostgreSQL 16+ via `DATABASE_URL` | Embedded persistent PostgreSQL (`@electric-sql/pglite` at `server/data/pgdata`) using the exact same SQL schema, triggers, constraints, and transactions |
| **Payments** | Razorpay Live/Test API via `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` | HMAC-SHA256 verified **Sandbox Mode** (`mode: "sandbox"`) — UI displays a sandbox badge and never pretends live money moved |
| **Email** | SMTP via `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Local inspectable Dev Outbox (`GET /api/auth/dev-outbox` disabled when `NODE_ENV=production`) |
| **Maps** | Optional Google Maps / Mapbox keys | Free interactive **Leaflet + OpenStreetMap** with route polylines and markers |
| **Inventory Data** | Real hotel/restaurant provider adapters (future API keys) | Clearly labeled **Seeded Sample Data** persisted in PostgreSQL |

## 2. Database Entity Groups (28 Normalized Tables)

1. **Identity & RBAC**: `roles`, `permissions`, `role_permissions`, `users`, `user_sessions`, `auth_tokens`
2. **Discovery & Planning**: `destinations`, `attractions`, `itineraries`, `itinerary_items`
3. **Hotels & Stays**: `hotels`, `hotel_rooms`, `hotel_bookings` (transactional overlap/capacity check with row locks)
4. **Food & Restaurants**: `restaurants`, `restaurant_menus`, `restaurant_reservations`
5. **Tours**: `tour_packages`, `tour_bookings`
6. **Digital Passes & Check-In/Out**: `entry_passes`, `stay_passes`, `qr_verifications`, `checkin_checkout_logs`
7. **Financial Double-Entry Ledger**: `wallets`, `wallet_transactions` (immutable trigger), `payment_transactions` (unique `idempotency_key`), `refunds`
8. **Platform Operations**: `reviews`, `notifications`, `audit_logs` (immutable trigger + SHA-256 hash chain), `support_tickets`

## 3. Double-Entry Wallet Ledger Design

- Monetary values are stored as **integer minor units (paise, `BIGINT`)** to prevent floating-point rounding bugs.
- Every wallet movement writes balanced debit/credit entries inside a single PostgreSQL transaction using `SELECT ... FOR UPDATE` on the wallet row:
  - **Top-up (Add Money)**: `DEBIT` system clearing account (`SYSTEM_RAZORPAY_CLEARING`) / `CREDIT` user wallet.
  - **Booking Payment**: `DEBIT` user wallet / `CREDIT` platform revenue account (`SYSTEM_PLATFORM_REVENUE`).
  - **Refund**: `DEBIT` platform revenue account / `CREDIT` user wallet.
- Every `wallet_transactions` row records `transaction_group_id`, `account_code`, `entry_type` (`DEBIT`/`CREDIT`), `amount_paise`, `balance_after_paise`, `idempotency_key`, and a PostgreSQL trigger prevents `UPDATE` or `DELETE`.
- Clients **never** send wallet balances or authoritative prices. All totals are recomputed server-side from database records inside the transaction.

## 4. Digital Pass & QR Security

- Pass QR codes encode a compact signed token: `TFY1.<passCode>.<nonce>.<hmacSha256>`
- HMAC signature is computed with `QR_SIGNING_SECRET` on the server using `crypto.timingSafeEqual` during verification.
- Single-use entry passes atomically transition from `ACTIVE` → `USED` inside a transaction with row locking (`SELECT ... FOR UPDATE`), preventing duplicate/replay QR scans.
- Stay passes track `CHECKED_IN` → `CHECKED_OUT` with server timestamps, staff user ID, and automatic late-checkout fee calculation (after 11:00 AM hotel checkout policy).

## 5. Tamper-Evident Audit Logging

- Every sensitive action writes to `audit_logs` with `prev_hash` and `record_hash = SHA256(prev_hash | timestamp | user_id | action | status | metadata)`.
- A PostgreSQL trigger `trg_audit_logs_immutable` rejects any `UPDATE` or `DELETE` at the database level.
- Super Admins can verify chain integrity via `GET /api/admin/audit-logs/verify`.

## 6. Security Controls (OWASP Top 10)

- **A01 Broken Access Control**: Server-side RBAC (`requireRole`, `requirePermission`), ownership checks on all bookings/itineraries/passes/tickets.
- **A02 Cryptographic Failures**: Passwords hashed with salted `scrypt` (memory-hard, constant-time compare, peppered); random CSPRNG session tokens stored as SHA-256 hashes; HMAC-SHA256 for QR & payments.
- **A03 Injection**: 100% parameterized SQL queries (`$1, $2, ...`); zero string interpolation; Zod validation on every body/query/param.
- **A04 Insecure Design**: Double-entry ledger, idempotency keys, atomic booking capacity checks, account lockout after 5 failed logins (15 min).
- **A05 Security Misconfiguration**: Helmet security headers, strict CSP, disabled `X-Powered-By`, CORS allowlist, env validation via Zod, least-privilege DB user script.
- **A07 Auth Failures**: `httpOnly`, `SameSite=Lax`, `Secure` (prod) session cookies, session expiry/revocation, logout everywhere, password reset invalidates all active sessions.
- **A08 Integrity Failures**: Double-submit CSRF token (`X-CSRF-Token`), Razorpay webhook/payment HMAC verification, audit hash chain.
- **A09 Logging & Monitoring**: Structured request logs (sensitive fields redacted), immutable audit trail, real-time admin alerts via SSE.

### Residual Risks & Production Checklist
No system is "100% hacker-proof". Before going live in production, operators must:
1. Replace all dev secrets in `.env` with 48-byte CSPRNG values stored in a secrets manager (AWS Secrets Manager / Vault).
2. Provision TLS 1.3 certificates and enable `NODE_ENV=production` + `TRUST_PROXY=true`.
3. Connect managed PostgreSQL with automated encrypted backups and PITR, and revoke `UPDATE`/`DELETE` on `audit_logs` and `wallet_transactions` for `tourify_app`.
4. Enable live Razorpay keys, configure webhook URL and verify live signatures, and conduct third-party penetration testing + `npm audit` in CI.
5. Configure SMTP with SPF/DKIM/DMARC for email verification and password reset delivery.
