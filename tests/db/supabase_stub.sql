-- Test-only stand-in for Supabase: roles, auth schema, default grants, cron stub.
-- Lets tests/db run on plain Postgres 15+. Never apply this to a real Supabase project.
-- Minimal Supabase stand-in: roles, auth schema, default grants, cron stub.
do $$ begin create role anon nologin;               exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin;      exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
create schema auth;
create table auth.users (id uuid primary key, is_anonymous boolean default false,
  raw_user_meta_data jsonb not null default '{}'::jsonb, encrypted_password text);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Realtime: messages table + topic() as in Supabase (RLS on, clients granted select/insert)
create schema realtime;
create table realtime.messages (id bigserial primary key, topic text not null, extension text not null,
  payload jsonb, inserted_at timestamptz not null default now());
alter table realtime.messages enable row level security;
create function realtime.topic() returns text language sql stable as
  $$ select nullif(current_setting('realtime.topic', true), '') $$;
grant usage on schema realtime to anon, authenticated, service_role;
grant select, insert on realtime.messages to anon, authenticated;
grant usage on sequence realtime.messages_id_seq to anon, authenticated;
grant execute on function realtime.topic() to anon, authenticated;
create publication supabase_realtime;
create schema cron; create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
grant usage on schema public to anon, authenticated, service_role;
-- Supabase's default privileges: every new table/function is fully granted to these roles
alter default privileges in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
