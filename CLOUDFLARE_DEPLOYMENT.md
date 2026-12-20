# Cloudflare Pages deployment

1. In Cloudflare, open **Workers & Pages → Create application → Pages → Connect to Git**.
2. Authorize GitHub and select `backuporacle697-lab/factory-maintenance-management-system`.
3. Use these build settings:
   - Production branch: `main`
   - Build command: `bun run build` (or `npm run build`)
   - Build output directory: `dist`
   - Root directory: `/`
4. Add these production environment variables:
   - `VITE_SUPABASE_URL` = `https://qeuuipzqbkeqwjtuuakn.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = the project's publishable key from Supabase → Connect / API Keys
5. Save and deploy. Cloudflare will redeploy on future pushes to `main`.

Do not add a Supabase secret/service-role key to Cloudflare's browser build variables. Only the publishable key belongs in the browser; database access must be enforced by RLS.

## Important current limitations

The Supabase schema and login gate are in place, but most prototype screens still read/write demo state in browser storage. They must be migrated module-by-module to Supabase tables and RPCs before production operational use. The first Super Admin user also needs to be provisioned and assigned a role.
