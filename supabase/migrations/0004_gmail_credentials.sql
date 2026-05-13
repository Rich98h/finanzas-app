-- Stores each user's Gmail OAuth tokens encrypted with their master key.
-- The server stores only ciphertext — it cannot read Gmail on the user's behalf.

create table if not exists gmail_credentials (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  token_cipher bytea not null,
  token_nonce  bytea not null,
  updated_at   timestamptz default now()
);

alter table gmail_credentials enable row level security;

create policy "select own gmail credentials"
  on gmail_credentials for select
  using (auth.uid() = user_id);

create policy "insert own gmail credentials"
  on gmail_credentials for insert
  with check (auth.uid() = user_id);

create policy "update own gmail credentials"
  on gmail_credentials for update
  using (auth.uid() = user_id);
