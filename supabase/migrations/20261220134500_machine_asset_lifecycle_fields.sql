alter table public.machines
 add column if not exists description text,
 add column if not exists purchase_date date,
 add column if not exists installation_date date,
 add column if not exists warranty_expiry date,
 add column if not exists rated_capacity text,
 add column if not exists technical_specs jsonb not null default '{}'::jsonb;
