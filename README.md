# Factory Maintenance Management System

React + Vite scaffold based on the supplied FMMS prototype.

## Run locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Current status

This repository is the initial web/Android scaffold. The prototype UI is not yet connected to live Supabase data. Authentication, factory-scoped RLS, module permissions, transactional stock/work-order logic, PDF/XLSX reports, real QR scanning, and production Android packaging remain implementation tasks.

The dedicated Supabase project has been provisioned separately. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as deployment environment variables. Never commit `.env.local`, database passwords, or Supabase service-role keys.

## Android preparation

```bash
npm run android:add
npm run android:sync
npm run android:open
```

A signed APK must be built in an Android SDK environment.
