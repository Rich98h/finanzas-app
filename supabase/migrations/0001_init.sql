-- 0001_init.sql
-- Snapshot del schema actual (single-user, sin RLS).
-- Esta migración existe como punto de partida para repos fresh.
-- En instalaciones existentes ya está aplicada.

create table if not exists transacciones (
  id            bigserial primary key,
  banco         text not null,
  comercio      text,
  monto         numeric,
  moneda        text,
  fecha         text,
  tipo          text,
  tarjeta       text,
  estado        text,
  email_id      text unique,
  categoria     text default 'Sin categoría',
  creado_en     timestamptz default now()
);

create index if not exists idx_transacciones_fecha     on transacciones (creado_en desc);
create index if not exists idx_transacciones_categoria on transacciones (categoria);
