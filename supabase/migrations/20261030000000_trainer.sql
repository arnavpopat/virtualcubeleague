-- Phase 12: trainer (new_docs/SPEC_2.md § 3). supabase/schema.sql is the source of truth.
-- Non-competitive: players write their own attempts and learning status directly (RLS: own
-- rows); a custom algorithm is written only by the server after it checks that it solves the
-- case. Both tables cascade with the profile, so delete_account() removes them.

-- Trainer (new_docs/SPEC_2.md § 3): non-competitive, so players write their own rows directly.
create table trainer_attempts (
  id         bigserial primary key,
  user_id    uuid not null references profiles(id) on delete cascade,
  case_set   text not null check (case_set in ('cross', 'f2l', 'oll', 'pll')),
  case_id    text not null check (char_length(case_id) <= 40),
  time_ms    int  not null check (time_ms between 0 and 600000),
  moves      int  not null check (moves between 0 and 1000),
  optimal    int,                                   -- cross trainer: optimal length
  success    boolean not null default true,
  created_at timestamptz not null default now()
);
create index trainer_attempts_case on trainer_attempts (user_id, case_set, case_id, created_at desc);

-- Learning status per case (client-written) and a custom algorithm (server-written, after
-- POST /api/trainer/alg checks that it solves the case).
create table trainer_case_prefs (
  user_id    uuid not null references profiles(id) on delete cascade,
  case_set   text not null check (case_set in ('f2l', 'oll', 'pll')),
  case_id    text not null check (char_length(case_id) <= 40),
  alg        text check (char_length(alg) <= 200),
  status     text not null default 'learning' check (status in ('not_started', 'learning', 'learned')),
  updated_at timestamptz not null default now(),
  primary key (user_id, case_set, case_id)
);

alter table trainer_attempts   enable row level security;
alter table trainer_case_prefs enable row level security;
revoke all on trainer_attempts, trainer_case_prefs from anon, authenticated;
revoke all on sequence trainer_attempts_id_seq from anon, authenticated;
-- trainer: own rows only; the custom alg is server-written, so clients get status-only writes
grant select, insert, delete on trainer_attempts to authenticated;
grant usage on sequence trainer_attempts_id_seq to authenticated;
create policy trainer_attempts_own_read   on trainer_attempts for select using (user_id = auth.uid());
create policy trainer_attempts_own_insert on trainer_attempts for insert with check (user_id = auth.uid());
create policy trainer_attempts_own_delete on trainer_attempts for delete using (user_id = auth.uid());
grant select, delete on trainer_case_prefs to authenticated;
grant insert (case_set, case_id, status, user_id), update (status, updated_at) on trainer_case_prefs to authenticated;
create policy trainer_prefs_own_read   on trainer_case_prefs for select using (user_id = auth.uid());
create policy trainer_prefs_own_insert on trainer_case_prefs for insert with check (user_id = auth.uid());
create policy trainer_prefs_own_update on trainer_case_prefs for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy trainer_prefs_own_delete on trainer_case_prefs for delete using (user_id = auth.uid());

-- Trainer: per-case aggregates of the caller's own attempts (RLS on trainer_attempts).
create view trainer_case_stats with (security_invoker = true) as
  select user_id, case_set, case_id,
         count(*)                                   as attempts,
         min(time_ms) filter (where success)        as best_ms,
         avg(time_ms) filter (where success)        as mean_ms,
         avg(case when success then 0 else 1 end)   as fail_rate,
         max(created_at)                            as last_at
  from trainer_attempts
  group by user_id, case_set, case_id;
revoke all on trainer_case_stats from anon, authenticated;
grant select on trainer_case_stats to authenticated;
