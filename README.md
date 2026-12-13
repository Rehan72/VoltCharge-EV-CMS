# VoltCharge — Enterprise EV Charging Management System (EV CMS)

VoltCharge is a multi-tenant, enterprise-grade EV Charging Network Management Platform built for Charge Point Operators (CPOs), fleet operators, site managers, support teams, and EV drivers.

## Architecture Hierarchy

```
Organization (Tenant) -> Location / Site -> Charger -> EVSE -> Connector / Port
                                                             └─> ChargingSession (Tariff Snapshot) -> Payment -> Transaction -> Invoice
```

- **Strict Hardware Separation**: `Charger`, `EVSE`, and `Connector` are modeled as separate Mongoose collections for OCPP 1.6J / 2.0.1 compatibility.
- **Immutable Tariff Snapshots**: Starting a session resolves the highest-priority active `Tariff` (`Connector` → `Charger` → `Location` → `Organization`) and stores a frozen `tariffSnapshot` inside `ChargingSession` so future tariff updates never alter historical bills.
- **Conflicting Session Guard**: Database partial unique index + service-level validation ensures a connector cannot have overlapping active/preparing/suspended sessions.
- **Multi-Tenant & RBAC Isolation**: Supports 7 roles (`Super Admin`, `Admin`, `CPO`, `Fleet Manager`, `Site Manager`, `Support Agent`, `Driver`) with strict `organizationId` tenant isolation.
- **Real-Time Socket.IO**: Live updates for charger heartbeats, connector status, charging telemetry, notifications, and transactions.
- **OCPP Boundary**: `backend/src/services/ocppAdapter.js` explicitly separates the OCPP 1.6J/2.0.1 command interface and marks sandbox simulations as `sandbox_simulation` rather than claiming live physical hardware connectivity.

## Phase 4 — Finance & Energy

The authenticated Finance & Energy area provides tenant-scoped tariff plans, time-of-use rules, tariff assignments and previews, promotions, tax configurations, pricing simulation, and immutable tariff history. Tariff changes are versioned; charging sessions store the resolved tariff, rule, promotion, and tax snapshot so later edits do not rewrite historical bills. Pricing is calculated by the API using scaled integer arithmetic and currency minor-unit rounding; client-submitted prices are not used.

The pricing API includes:

- `GET|POST /api/v1/tariffs`, `GET|PATCH|DELETE /api/v1/tariffs/:id`, plus activation, duplication, history, and overview routes.
- `POST /api/v1/tariffs/rules` and `PATCH|DELETE /api/v1/tariffs/rules/:ruleId` for time-of-use pricing.
- `POST /api/v1/tariffs/:id/assignments`, `GET /api/v1/tariffs/:id/assignments`, `GET /api/v1/tariff-assignments`, and assignment preview.
- Promotion and tax-configuration CRUD under `/api/v1/promotions` and `/api/v1/tax-configurations`.
- `POST /api/v1/pricing/calculate` for a server-calculated cost breakdown. Supply an active `tariffId` or a `connectorId`, plus any energy, duration, idle, date/time, and promotion-code inputs.

Assignments resolve from the most specific infrastructure scope through organization scope; conflicting assignments and same-priority overlapping time rules are rejected. Different rule priorities explicitly define precedence. Tax rates are organization-configured rather than globally assumed. The demo seed includes an India GST configuration and sample fleet promotion that can be changed or removed in the Finance & Energy pages.

## Razorpay Sandbox Wallet Top-Ups

Wallet top-ups use Razorpay Orders and Standard Checkout. UPI apps (including Paytm and PhonePe), UPI QR, cards, net banking, and gateway-supported wallets are displayed according to the payment methods enabled in the Razorpay account. Funds are credited only after a captured payment is verified by the server or a signed webhook; the legacy direct-credit endpoint is disabled.

Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env` (or the Docker Compose environment). Keep secrets on the server and use Razorpay Test Mode keys first. Configure the Razorpay webhook to call `/api/v1/webhooks/razorpay` and subscribe to `payment.captured`, `payment.authorized`, and `payment.failed`. A public HTTPS callback URL is required for local webhook testing.

Wallet balance updates use MongoDB transactions. The included Docker Compose MongoDB is configured as a single-node replica set; external MongoDB deployments must also support transactions. The Expo driver app uses Razorpay's native SDK and requires `npx expo prebuild` plus an Android/iOS development build; it cannot run payments in Expo Go. The optional `EXPO_PUBLIC_API_URL` must include `/api/v1`; see `apps/driver-mobile/.env.example` for emulator, simulator, and physical-device examples.

## Quick Start

### 1. Install Dependencies
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

### 2. Environment Variables
Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`.

### 3. Run in Instant Zero-Config Dev Mode (In-Memory MongoDB + Auto-Seeded Demo Data)
```bash
npm run dev:memory
```
- This mode is temporary: database contents, including changes made in the app, are lost when the process stops.
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:5513/api/v1`

To run only the temporary API from `backend/`, use `npm run dev:memory`.

### 4. Run with Persistent MongoDB
Start a local MongoDB service (for example, from the repository root with `docker compose up -d mongo`) or configure an Atlas connection in `backend/.env`. For Atlas, use the connection string from Compass's **Connect → Drivers**, set the database name to `voltcharge`, allow the API host in Atlas Network Access, and ensure the database user has read/write access. Then run:
```bash
npm run dev
```
In development, the API seeds the multi-tenant demo data into an empty database on first startup and preserves existing data on later starts. Atlas supports the transactions used by wallet top-ups. Keep credentials in the ignored `backend/.env` file; never commit them. To run only the API from `backend/`, use `npm run dev` (or `npm run dev:mongodb`).

To manually reset and reseed the database, run `npm run seed`. **This command deletes existing collections before inserting demo data.**

### 5. Run Automated Backend Integration Tests
```bash
npm test
```

### 6. Build Frontend for Production
```bash
npm run build
```

## Demo RBAC Accounts (Password: `Password@123`)
- `superadmin@voltcharge.io` (Super Admin — cross-tenant switcher enabled)
- `admin@voltcharge.io` (Admin)
- `cpo@voltcharge.io` (CPO)
- `fleet@voltcharge.io` (Fleet Manager)
- `site@voltcharge.io` (Site Manager)
- `support@voltcharge.io` (Support Agent)
- `driver@voltcharge.io` (Driver)
