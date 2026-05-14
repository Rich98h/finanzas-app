-- Cipher and nonce columns store base64-encoded strings, not raw binary.
-- Changing from bytea to text avoids PostgREST base64/hex encoding conflicts.
alter table transacciones
  alter column monto_cipher    type text using encode(monto_cipher, 'base64'),
  alter column monto_nonce     type text using encode(monto_nonce, 'base64'),
  alter column comercio_cipher type text using encode(comercio_cipher, 'base64'),
  alter column comercio_nonce  type text using encode(comercio_nonce, 'base64'),
  alter column tarjeta_cipher  type text using encode(tarjeta_cipher, 'base64'),
  alter column tarjeta_nonce   type text using encode(tarjeta_nonce, 'base64');
