# Cloudflare Workers deployment

This repository is a Vite React single-page application. The production build command is `npm run build`, and its output is `dist`.

## Existing production Worker

The deployment target is the existing Worker:

- Worker name: `factory-maintenance-management-system`
- Production URL: https://factory-maintenance-management-system.backuporacle697.workers.dev
- Production branch: `main`

The root `wrangler.jsonc` configures Workers Static Assets to publish `./dist` and enables SPA fallback for client-side routes. Do not create a separate Pages project for this deployment.

## One-time GitHub setup

In GitHub, open:

**Repository → Settings → Secrets and variables → Actions → New repository secret**

Add these two repository secrets:

1. `CLOUDFLARE_API_TOKEN` — a Cloudflare API token with permission to edit/deploy Workers for the correct account.
2. `CLOUDFLARE_ACCOUNT_ID` — the Cloudflare account ID that owns the existing Worker.

Do not paste either value into source files or chat. The workflow uses the browser-safe Supabase URL and publishable key as Vite build variables. The publishable key is intended for browser use; database access remains protected by Supabase RLS and permission-checked RPC functions.

## Automatic deployment

The workflow `.github/workflows/fmms-build.yml` runs on pushes to `main` and on manual dispatch. It installs dependencies, builds the Vite app, then runs `wrangler deploy` against the Worker name in `wrangler.jsonc`.

If the two Cloudflare secrets are missing, the build still runs but the deployment step is skipped with a warning. After adding the secrets, open **Actions → FMMS build and Cloudflare Worker deployment → Run workflow** to deploy immediately, or push a new commit to `main`.

## Verify after deployment

Open the production URL and hard-refresh it. Confirm that the current FMMS login screen loads and that the dashboard retrieves live data from Supabase after sign-in. A successful build alone is not proof of a successful Worker deployment; check that the workflow's **Deploy existing Cloudflare Worker** step completed successfully.

## Security and operational data

Never put a Supabase secret/service-role key in browser build variables. Only the publishable key belongs in the frontend; authorization is enforced by database RLS and permission-checked RPC functions.

The database is not seeded with sample factories, departments, machines, stock or work orders. Sign in as Super Admin and create the real factory and department structure, then invite and assign users, review role permissions, enable required modules and enter the real master data. No sample operational data is being invented or seeded.

The Android native project and signed APK are separate release tasks and are not part of this Cloudflare web deployment.
