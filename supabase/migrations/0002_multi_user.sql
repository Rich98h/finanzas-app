-- Multi-user + E2E encryption migration.
-- Adds user ownership, encrypted columns, and Row Level Security.
-- DO NOT apply until the client-side crypto layer (Phase 0.2-0.4) is complete.

-- 1. Link every transaction to a Supabase auth user
alter table transacciones
  add column user_id uuid references auth.users(id);

-- 2. Encrypted replacements for sensitive plaintext fields.
--    Each field gets a ciphertext blob and a random nonce used during encryption.
--    AES-256-GCM encryption is done entirely in the browser.
alter table transacciones
  add column monto_cipher    bytea,
  add column monto_nonce     bytea,
  add column comercio_cipher bytea,
  add column comercio_nonce  bytea,
  add column tarjeta_cipher  bytea,
  add column tarjeta_nonce   bytea;

-- 3. Hashed version of email_id (so duplicates can be detected without
--    storing the real Gmail message ID in plaintext on the server).
alter table transacciones
  add column email_id_hash text unique;

-- 4. Indexes for fast per-user queries
create index if not exists idx_transacciones_user_id
  on transacciones(user_id);

create index if not exists idx_transacciones_creado_en
  on transacciones(creado_en desc);

-- 5. Enable Row Level Security — without this, any user can read all rows
alter table transacciones enable row level security;

-- 6. RLS policies: users can only access their own rows
create policy "select own transactions"
  on transacciones for select
  using (auth.uid() = user_id);

create policy "insert own transactions"
  on transacciones for insert
  with check (auth.uid() = user_id);

create policy "update own transactions"
  on transacciones for update
  using (auth.uid() = user_id);

create policy "delete own transactions"
  on transacciones for delete
  using (auth.uid() = user_id);
