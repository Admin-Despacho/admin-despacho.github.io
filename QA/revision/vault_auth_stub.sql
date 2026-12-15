-- SOLO PRUEBAS LOCALES: mismos ajustes que QA/build_base_correo_autorizaciones.mjs para instalar el correo corporativo.
alter table vault.secrets add column if not exists created_at timestamptz not null default now(), add column if not exists updated_at timestamptz not null default now();
create or replace function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null) returns void language sql as $f$
  update vault.secrets set secret = coalesce(new_secret, secret), name = coalesce(new_name, name), description = coalesce(new_description, description), updated_at = clock_timestamp() where id = secret_id $f$;
create or replace view vault.decrypted_secrets as select id, name, description, secret as decrypted_secret, created_at, updated_at from vault.secrets;
alter table auth.sessions add column if not exists not_after timestamptz;
