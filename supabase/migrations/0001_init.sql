-- Snapshot of the original single-user schema.
-- This table stores bank transactions parsed from Gmail emails.
-- Applied to production on launch; kept here for version history.

create table if not exists transacciones (
  id         bigint primary key generated always as identity,
  banco      text not null,
  comercio   text,
  monto      numeric,
  moneda     text,
  fecha      text,
  tipo       text,
  tarjeta    text,
  estado     text,
  email_id   text unique,
  categoria  text,
  creado_en  timestamptz default now()
);
