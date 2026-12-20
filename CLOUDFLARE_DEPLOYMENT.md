# Cloudflare deployment

This repository is a Vite static frontend. The production build command is `npm run build` and the output directory is `dist`.

## Cloudflare Pages

1. Open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Connect GitHub and select `backuporacle697-lab/factory-maintenance-management-system`.
3. Set:
   - Production branch: `main`
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/`
4. Configure:
   - `VITE_SUPABASE_URL` = `https://qeuuipzqbkeqwjtuuakn.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the project's publishable key from Supabase → Connect / API Keys
5. Save and deploy. Future pushes to `main` should trigger a new deployment when Git integration is enabled.

If this project is deployed as a Cloudflare Worker rather than Pages, configure the Worker to serve the Vite `dist` output as static assets and use the same environment variables. The existing live deployment was not independently verified in this development session.

## Security

Do not add a Supabase secret/service-role key to Cloudflare browser build variables. Only the publishable key belongs in the browser; database access is enforced by RLS and permission-checked RPC functions.

## Operational setup after deployment

The database is not seeded with sample factories, departments, machines, stock or work orders. Sign in as Super Admin and create the real factory and department structure first, then invite and assign users, review role permissions, enable required modules and enter master data.

The Android native project and signed APK are separate release tasks; they are not produced by the Cloudflare web build.
