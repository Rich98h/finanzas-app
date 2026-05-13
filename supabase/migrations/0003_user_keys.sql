-- Stores each user's encryption key, itself encrypted with a key derived
-- from their password (via Argon2id in the browser). The server never sees
-- the raw encryption key or the password.

create table if not exists user_keys (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  salt           bytea not null,
  encrypted_key  bytea not null,
  key_nonce      bytea not null,
  created_at     timestamptz default now()
);

alter table user_keys enable row level security;

create policy "select own key"
  on user_keys for select
  using (auth.uid() = user_id);

create policy "insert own key"
  on user_keys for insert
  with check (auth.uid() = user_id);
