-- 0005_recovery_phrases.sql
-- Backup opcional de la data_key cifrada con una frase BIP39 de 12 palabras.
-- Permite recuperación si el usuario olvida el password.
-- El usuario decide en signup si activa este backup.

create table if not exists recovery_phrases (
  user_id                       uuid primary key references auth.users (id) on delete cascade,
  encrypted_data_key_by_phrase  bytea not null,
  phrase_nonce                  bytea not null,
  phrase_salt                   bytea not null,
  created_at                    timestamptz default now()
);

alter table recovery_phrases enable row level security;

drop policy if exists "recovery_select_own" on recovery_phrases;
drop policy if exists "recovery_insert_own" on recovery_phrases;
drop policy if exists "recovery_delete_own" on recovery_phrases;

create policy "recovery_select_own" on recovery_phrases
  for select using (auth.uid() = user_id);

create policy "recovery_insert_own" on recovery_phrases
  for insert with check (auth.uid() = user_id);

create policy "recovery_delete_own" on recovery_phrases
  for delete using (auth.uid() = user_id);
