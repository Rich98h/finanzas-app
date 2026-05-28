-- Reglas de categorización propias del usuario.
-- pattern: substring (case-insensitive) a buscar en el comercio → categoria.
create table user_categorization_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  pattern text not null,
  categoria text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index uniq_user_rule_pattern
  on user_categorization_rules (user_id, lower(pattern));
create index idx_user_rules_user on user_categorization_rules(user_id);

alter table user_categorization_rules enable row level security;

create policy "select own rules" on user_categorization_rules
  for select using (auth.uid() = user_id);
create policy "insert own rules" on user_categorization_rules
  for insert with check (auth.uid() = user_id);
create policy "update own rules" on user_categorization_rules
  for update using (auth.uid() = user_id);
create policy "delete own rules" on user_categorization_rules
  for delete using (auth.uid() = user_id);
