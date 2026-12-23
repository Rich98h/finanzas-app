-- Pone el repo al día con el esquema real de producción (consultado el 2026-12-23).
-- Estas tablas y cambios se habían hecho a mano en Supabase, sin migración.
-- Es idempotente: sobre producción no debería cambiar nada.

-- ─── transacciones ───────────────────────────────────────────────────────────
alter table transacciones
  add column if not exists excluido boolean not null default false;

alter table transacciones
  alter column monto     type numeric(12,2),
  alter column creado_en type timestamp without time zone,
  alter column moneda    set not null,
  alter column fecha     set not null,
  alter column estado    set default 'Aprobada',
  alter column categoria set default 'Sin categoría';

-- El dedup es por usuario: 0002 lo había creado global sobre email_id_hash.
-- Parcial, porque las transacciones manuales no tienen hash.
alter table transacciones drop constraint if exists transacciones_email_id_hash_key;
create unique index if not exists transacciones_user_email_hash_uniq
  on transacciones (user_id, email_id_hash)
  where email_id_hash is not null;

-- ─── user_keys y recovery_phrases ────────────────────────────────────────────
-- 0006 pasó a text las columnas cifradas de transacciones, pero no estas. La app
-- guarda base64: con bytea, la API lo devuelve en hexadecimal y el login falla.
-- Solo actúa si la columna sigue siendo bytea; en producción ya son text.
do $$
declare c record;
begin
  for c in
    select table_name, column_name from information_schema.columns
    where table_schema = 'public'
      and table_name in ('user_keys', 'recovery_phrases')
      and data_type = 'bytea'
  loop
    execute format('alter table %I alter column %I type text using convert_from(%I, ''UTF8'')',
                   c.table_name, c.column_name, c.column_name);
  end loop;
end $$;

-- ─── user_gmail_tokens ───────────────────────────────────────────────────────
-- Reemplaza a gmail_credentials (0004), que no existe en producción ni se usa.
drop table if exists gmail_credentials;

create table if not exists user_gmail_tokens (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  refresh_token_cipher text not null,
  refresh_token_nonce  text not null,
  gmail_email          text not null,
  scope                text not null,
  last_sync_at         timestamptz,
  revoked_at           timestamptz,
  created_at           timestamptz not null default now()
);

alter table user_gmail_tokens enable row level security;

-- Solo lectura para el usuario: escribe únicamente el backend (service_role).
drop policy if exists "users_can_see_own_token_row" on user_gmail_tokens;
create policy "users_can_see_own_token_row" on user_gmail_tokens
  for select using (auth.uid() = user_id);

-- ─── user_bank_senders ───────────────────────────────────────────────────────
create table if not exists user_bank_senders (
  id           bigserial primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  sender_email text not null,
  label        text not null,
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (user_id, sender_email)
);

create index if not exists user_bank_senders_user_active_idx
  on user_bank_senders (user_id) where active = true;

alter table user_bank_senders enable row level security;

drop policy if exists "users_select_own_senders" on user_bank_senders;
create policy "users_select_own_senders" on user_bank_senders
  for select using (auth.uid() = user_id);
drop policy if exists "users_insert_own_senders" on user_bank_senders;
create policy "users_insert_own_senders" on user_bank_senders
  for insert with check (auth.uid() = user_id);
drop policy if exists "users_update_own_senders" on user_bank_senders;
create policy "users_update_own_senders" on user_bank_senders
  for update using (auth.uid() = user_id);
drop policy if exists "users_delete_own_senders" on user_bank_senders;
create policy "users_delete_own_senders" on user_bank_senders
  for delete using (auth.uid() = user_id);

-- ─── sync_runs ───────────────────────────────────────────────────────────────
create table if not exists sync_runs (
  id          bigserial primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  result_json jsonb,
  error_text  text
);

create index if not exists sync_runs_user_started_idx
  on sync_runs (user_id, started_at desc);

alter table sync_runs enable row level security;

drop policy if exists "users_can_see_own_sync_runs" on sync_runs;
create policy "users_can_see_own_sync_runs" on sync_runs
  for select using (auth.uid() = user_id);

-- ─── tipos_cambio ────────────────────────────────────────────────────────────
-- Datos públicos, sin user_id: cualquier usuario con sesión puede leerlos.
create table if not exists tipos_cambio (
  fecha      date primary key,
  venta      numeric(10,4) not null,
  fetched_at timestamptz not null default now()
);

alter table tipos_cambio enable row level security;

drop policy if exists "authenticated_can_read_rates" on tipos_cambio;
create policy "authenticated_can_read_rates" on tipos_cambio
  for select using (auth.role() = 'authenticated');

-- ─── Permisos ────────────────────────────────────────────────────────────────
-- En producción los dio Supabase automáticamente. Explícitos, para no depender
-- de esa configuración en un proyecto nuevo. Qué filas ve cada uno lo decide RLS.
grant select, insert, update, delete on
  transacciones, user_keys, recovery_phrases, user_categorization_rules,
  user_bank_senders to authenticated;
grant select on user_gmail_tokens, sync_runs, tipos_cambio to authenticated;
grant all on
  transacciones, user_keys, recovery_phrases, user_categorization_rules,
  user_bank_senders, user_gmail_tokens, sync_runs, tipos_cambio to service_role;
grant usage, select on sequence
  user_bank_senders_id_seq, sync_runs_id_seq to authenticated, service_role;
