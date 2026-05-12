-- 0004_gmail_credentials.sql
-- Tokens OAuth de Gmail cifrados con la data_key del usuario.
-- El servidor nunca puede usar estos tokens (no tiene la key para descifrarlos).

create table if not exists gmail_credentials (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  access_token_cipher     bytea,
  access_token_nonce      bytea,
  refresh_token_cipher    bytea,
  refresh_token_nonce     bytea,
  access_token_expires_at timestamptz,
  scope                   text,
  last_sync_at            timestamptz,
  last_history_id         text,
  created_at              timestamptz default now(),
  updated_at              timestamptz default now()
);

alter table gmail_credentials enable row level security;

drop policy if exists "gmail_creds_select_own" on gmail_credentials;
drop policy if exists "gmail_creds_insert_own" on gmail_credentials;
drop policy if exists "gmail_creds_update_own" on gmail_credentials;
drop policy if exists "gmail_creds_delete_own" on gmail_credentials;

create policy "gmail_creds_select_own" on gmail_credentials
  for select using (auth.uid() = user_id);

create policy "gmail_creds_insert_own" on gmail_credentials
  for insert with check (auth.uid() = user_id);

create policy "gmail_creds_update_own" on gmail_credentials
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "gmail_creds_delete_own" on gmail_credentials
  for delete using (auth.uid() = user_id);
