# Factory Maintenance Management System

React + Vite web application scaffold based on the supplied FMMS prototype.

## Run locally

```bash
bun install
bun run dev
```

## Build

```bash
bun run build
```

## Backend

A dedicated Supabase project is provisioned. The initial database schema includes factories, departments, profiles, factory roles, module switches and audit, machines, work orders, engineer logs, attachments, permits, stock and ledger, preventive maintenance, attendance, vendors, material requests, purchase orders, notifications and audit logs.

Row-level security is enabled on all 19 core tables. Helper functions and RPCs enforce factory membership, module activation, per-factory complaint numbering, and stock transactions. The security advisor has been run; remaining warnings relate to authenticated-only security-definer RPCs with in-function authorization checks.

## Authentication status

The web entry point includes Supabase email/password sign-in. User creation and role assignment are administrative tasks; the first Super Admin account has not yet been provisioned.

## Important implementation status

The current screens are still the supplied prototype and most modules continue to use browser demo state. They are not yet wired to live Supabase CRUD. Do not use this prototype for real maintenance, purchasing, stock, or safety records until those screens and workflow transitions are connected and tested against the database.

## Cloudflare

See [Cloudflare deployment instructions](CLOUDFLARE_DEPLOYMENT.md). Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Cloudflare's environment variables. Never put a Supabase secret/service-role key in browser code.

## Android

Capacitor configuration is included. Android native project generation and signed APK build remain pending.
