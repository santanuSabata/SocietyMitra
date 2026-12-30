# Society Mitra — Multi-Tenant SaaS Architecture

**Tagline:** *Smart Living. Simple Management.*

A full-stack, multi-tenant Housing Society, Gatekeeper, Parking, Double-Entry Accounting & SaaS Platform built with **Node.js (Express + TypeScript)**, **React.js (Vite + TypeScript + Tailwind CSS)**, and **PostgreSQL + Drizzle ORM**.

## Roles & Access Control (RBAC)
PostgreSQL `user_role` enum supports the full 8-role hierarchy:
`super_admin`, `admin`, `secretary`, `treasurer`, `gatekeeper`, `facility_manager`, `resident`, `vendor`.

- **Super Admin (`superadmin@societymitra.in` / `SuperAdmin@123`)** — `/super-admin`, `/super-admin/societies`, `/super-admin/payments`, `/super-admin/plans`, `/super-admin/payment-gateway`, `/super-admin/emails`, `/audit-logs`.
- **RWA Society Admin (`admin@societymitra.in` / `Admin@123`)** — Society ERP, 600-flat directory, Maintenance Billing, Double-Entry Accounting & Trial Balance, Razorpay Settings (`/settings/razorpay`), SaaS Subscription (`/subscription`), Documents (`/documents`), Meetings & AGM (`/meetings`), Reports & Backups (`/reports`), Audit Logs (`/audit-logs`).
- **Resident (`resident@societymitra.in` / `Resident@123`)** — My Flat & Car QR Sticker, My Bills (Pay via Razorpay), Pre-Approve Guests (6-digit OTP/QR), Helpdesk, Amenities, Documents, Meetings, Notices, Community Feed, Polls, Emergency SOS.
- **Security Gatekeeper (`guard@societymitra.in` / `Guard@123`)** — Tablet Gate Console (2-step OTP → Device Camera Photo → Validate), Car QR Boom-Barrier Scanner (`/car-gate`), Walk-in Check-in with Camera, Visitor Logs, Daily Staff Attendance, Live Parking Map, Blacklist.

## Two-Tier Razorpay Payment Gateway
1. **Super Admin Gateway (`provider = 'saas_razorpay'`)** — Collects SaaS subscription fees from RWAs via `/subscription`.
2. **Society / RWA Gateway (`provider = 'razorpay'`)** — Collects monthly maintenance bills from residents via `/my-bills`.

Both use HMAC-SHA256 signature verification and run seamlessly in built-in Sandbox Demo Mode when keys aren't set yet.

## Database Schema (36 PostgreSQL Tables)
- **Multi-Tenant SaaS**: `saas_plans`, `saas_tenants`, `saas_payments`, `payment_settings`, `email_logs`, `support_tickets`, `audit_logs`
- **Society & Directory**: `towers`, `units`, `users`, `residents`, `vehicles`, `daily_staff`, `staff_attendance`, `vendors`
- **Gate & Parking**: `visitor_invites`, `visitor_logs`, `gate_events`, `blacklisted_visitors`, `parking_slots`, `parking_sessions`
- **Billing & Double-Entry Accounting**: `maintenance_invoices`, `payments`, `society_expenses`, `chart_of_accounts`, `journal_entries`, `journal_entry_lines`
- **Operations & Community**: `helpdesk_tickets`, `ticket_comments`, `amenities`, `amenity_bookings`, `documents`, `meetings`, `notices`, `community_posts`, `polls`, `poll_votes`

## Verification & Quick Start
```bash
npm install
npm run typecheck
npm run build
npm run dev
```
- **Web App (Laptop):** `http://localhost:5173`
- **Web App (LAN Phone):** `http://192.168.1.18:5173`
- **API Base:** `http://localhost:5000/api/v1`
- **Public RWA Registration:** `http://localhost:5173/register-rwa`
