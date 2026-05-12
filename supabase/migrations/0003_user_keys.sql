-- 0003_user_keys.sql
-- Guarda los parámetros KDF y la data_key cifrada con master_key del usuario.
-- El servidor nunca ve la data_key ni el password en claro.

create table if not exists user_keys (
  user_id              uuid primary key references auth.users (id) on delete cascade,
  salt                 bytea not null,
  encrypted_data_key   bytea not null,    -- data_key cifrada con master_key = Argon2id(password, salt)
  data_key_nonce       bytea not null,
  kdf_algo             text not null default 'argon2id',
  kdf_params           jsonb not null default '{"m": 65536, "t": 3, "p": 1}'::jsonb,
  created_at           timestamptz default now(),
  updated_at           timestamptz default now()
);

alter table user_keys enable row level security;

drop policy if exists "user_keys_select_own" on user_keys;
drop policy if exists "user_keys_insert_own" on user_keys;
drop policy if exists "user_keys_update_own" on user_keys;

create policy "user_keys_select_own" on user_keys
  for select using (auth.uid() = user_id);

create policy "user_keys_insert_own" on user_keys
  for insert with check (auth.uid() = user_id);

create policy "user_keys_update_own" on user_keys
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
