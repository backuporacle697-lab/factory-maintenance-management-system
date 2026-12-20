# Factory Maintenance Management System

React + Vite web application scaffold based on the supplied FMMS prototype.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Supabase connection

The application uses Supabase Auth email/password sign-in. On successful sign-in, the entry gate loads the user's active profile, active role assignment(s), and module enablement from Supabase under the user's authenticated RLS context. The first Super Admin account has been provisioned.

The Super Admin module switch writes to `public.modules`; the database's module audit trigger records changes. The browser uses only the project's public publishable key. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the deployment environment.

## Current implementation boundary

Authentication, active role lookup, module-state loading and Super Admin module toggle are connected to Supabase. The remaining operational screens (factories, departments, work orders, machines, store, purchasing, permits, attendance, and reports) still use prototype/demo state in the browser. Do not use those screens as production operational records until their CRUD and workflows are connected to the database and tested with factory/department RLS.

The prototype's role-based navigation is a UI convenience only; backend RLS remains the security boundary. The full factory/department scoping and live module permission refresh still require completion.

## Cloudflare

Deploy as a Vite static site with build command `npm run build` and output directory `dist`. Add the two VITE_ variables above to the Cloudflare Pages project before deploying. Never add a Supabase secret/service-role key to browser code.

## Android

Capacitor configuration is included. Android native project generation and signed APK build remain pending.
