-- Stores a copy of the user's master key encrypted with a key derived from
-- their 12-word BIP39 recovery phrase. Allows account recovery if password
-- is forgotten, without the server ever knowing the phrase or the master key.

create table if not exists recovery_phrases (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  phrase_hash    text not null,     -- SHA-256 hash of the phrase for fast verification
  salt           bytea not null,    -- random salt used to derive recovery key from phrase
  encrypted_key  bytea not null,    -- master key encrypted with phrase-derived key
  key_nonce      bytea not null,
  created_at     timestamptz default now()
);

alter table recovery_phrases enable row level security;

create policy "select own recovery phrase"
  on recovery_phrases for select
  using (auth.uid() = user_id);

create policy "insert own recovery phrase"
  on recovery_phrases for insert
  with check (auth.uid() = user_id);
