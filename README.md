# Factory Maintenance Management System (FMMS)

React 19 + Vite application with Supabase Auth, PostgreSQL, Row Level Security and Cloudflare static hosting support.

## Local development

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
```

A GitHub Actions workflow runs the production build on pushes to `main`.

## Supabase configuration

Set these browser-safe variables in the deployment environment:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

The frontend must use only the Supabase publishable key. Never place a Supabase secret or service-role key in Vite variables or browser code. Database authorization is enforced by RLS and permission-checked RPC functions.

## Connected application modules

The following screens are connected to Supabase:

- Dashboard: live work-order, PM, machine, stock, safety and purchasing indicators.
- Factories and departments: factory and department master records.
- Machines and equipment: live machine register, active/inactive records and QR token data.
- Engineers and teams: active factory/department user assignments.
- Complaints and work orders: creation, approval, assignment, engineer progress, photos, safety gate, material issue/return, downtime recording and Factory Manager completion verification.
- Preventive maintenance: recurring schedules, engineer assignment, completion readings, permanent history and next-due calculation.
- Maintenance store: stock catalogue, opening balance, ledger transactions and work-order material movements.
- Material requirements, purchase orders, vendors and goods receipts.
- Safety permits: permit register, issuance and clearance.
- Engineer attendance: separate shift check-in/check-out records.
- Reports: factory, status and date filters; CSV export for Excel and print-to-PDF.
- Notifications: user-specific records and read status.
- User management, role permissions, module activation and live audit logs.

## First-time setup

The database currently contains the application schema and Super Admin account, but operational master data must be entered by the authorized administrator. No factories, departments, machines, stock items, work orders or PM schedules are preloaded.

1. Sign in with the Super Admin account.
2. Open **Factories & Departments** and create each factory and its departments. Enable complaint raising only for departments permitted to submit maintenance requests.
3. Open **User Management** and invite users. Assign each user the correct role, factory and (where applicable) department.
4. Review **Role Permissions** and enable only the actions each role requires.
5. In **Super Admin Settings**, enable the application modules that should be available. Only Super Admin can change module activation.
6. Add machines, maintenance master options, stock items, vendors and PM schedules.
7. Start operational use with a test user for each role and factory before entering production transactions.

Historical records are retained when modules, factories, departments, users or machines are deactivated; deactivation is not a data-deletion operation.

## Security and operational notes

- Factory and department visibility is enforced in the database, not just by hiding navigation.
- Work-order approvals, emergency post-approval, safety clearance, stock issues/returns, PM completion and machine downtime are recorded through validated database functions.
- Work-order labour hours and engineer attendance hours are separate.
- Stock ledger entries are the audit trail for stock movements; do not manually edit stock balances in SQL.
- Estimated work-order cost is not the same as posted actual expenditure.
- Supabase currently reports two security-advisor warning categories: leaked-password protection is disabled, and authenticated users can execute some SECURITY DEFINER functions. Those functions have internal authorization checks, but the warnings still require an additional security review and the leaked-password setting should be enabled in Supabase Auth.

## Android

Capacitor is configured in the repository. The Android native project, signed APK and store-ready release have not yet been built. After web workflows are verified, generate/sync the Android project and build/sign it with Android Studio or the Android Gradle toolchain.
