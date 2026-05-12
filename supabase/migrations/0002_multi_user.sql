-- 0002_multi_user.sql
-- Convierte el schema a multi-tenant con RLS y cifrado E2E.
--
-- IMPORTANTE: esta migración es destructiva para los datos en claro existentes.
-- Antes de correrla en producción:
--   1. Exportar transacciones existentes a CSV.
--   2. Re-importarlas después del signup del owner, pasando por el cliente
--      que las cifrará con la data_key del usuario.
-- Si solo hay un owner (tu caso), lo más práctico es vaciar la tabla
-- y dejar que el sync inicial re-popule desde Gmail con cifrado.

-- 1. Agregar user_id (obligatorio una vez backfilled).
alter table transacciones
  add column if not exists user_id uuid references auth.users (id) on delete cascade;

-- 2. Columnas cifradas (AES-256-GCM: cipher + nonce).
alter table transacciones
  add column if not exists monto_cipher    bytea,
  add column if not exists monto_nonce     bytea,
  add column if not exists comercio_cipher bytea,
  add column if not exists comercio_nonce  bytea,
  add column if not exists tarjeta_cipher  bytea,
  add column if not exists tarjeta_nonce   bytea,
  add column if not exists notas_cipher    bytea,
  add column if not exists notas_nonce     bytea;

-- 3. email_id_hash reemplaza email_id en claro.
alter table transacciones
  add column if not exists email_id_hash text;

-- 4. Borrar columnas plaintext sensibles (después de backfill manual si aplica).
alter table transacciones drop column if exists monto;
alter table transacciones drop column if exists comercio;
alter table transacciones drop column if exists tarjeta;
alter table transacciones drop column if exists email_id;

-- 5. Constraints multi-tenant.
alter table transacciones
  alter column user_id set not null;

-- Unicidad de email_id_hash por usuario (un mismo Gmail message_id solo
-- puede insertarse una vez por usuario).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'transacciones_user_email_uq'
  ) then
    alter table transacciones
      add constraint transacciones_user_email_uq
      unique (user_id, email_id_hash);
  end if;
end$$;

-- 6. Índices nuevos.
drop index if exists idx_transacciones_fecha;
drop index if exists idx_transacciones_categoria;
create index if not exists idx_tx_user_creado    on transacciones (user_id, creado_en desc);
create index if not exists idx_tx_user_categoria on transacciones (user_id, categoria);
create index if not exists idx_tx_user_banco     on transacciones (user_id, banco);

-- 7. RLS.
alter table transacciones enable row level security;

drop policy if exists "tx_select_own" on transacciones;
drop policy if exists "tx_insert_own" on transacciones;
drop policy if exists "tx_update_own" on transacciones;
drop policy if exists "tx_delete_own" on transacciones;

create policy "tx_select_own" on transacciones
  for select using (auth.uid() = user_id);

create policy "tx_insert_own" on transacciones
  for insert with check (auth.uid() = user_id);

create policy "tx_update_own" on transacciones
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "tx_delete_own" on transacciones
  for delete using (auth.uid() = user_id);
