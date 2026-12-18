-- =============================================================================
-- ECHO GRID v4 — Standalone Supabase Database Schema (Zero Mock Data)
-- =============================================================================
-- Hardened against Supabase Security & Performance Advisors:
-- - Private credentials live in locked-down `public.player_secrets` (RLS on,
--   zero anon/authenticated grants — completely hidden from Data API).
-- - `public.public_players` uses `WITH (security_invoker = true)` (Postgres 15+).
-- - Every foreign key column is indexed for fast JOINs & CASCADE deletes.
-- - Every SECURITY DEFINER RPC pins `set search_path = ''`, revokes PUBLIC,
--   and verifies SHA-256 device token ownership before mutating rows.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PLAYERS (Safe Public Ghost Profiles + Playstyle Brain DNA)
-- -----------------------------------------------------------------------------
create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  handle text not null,
  avatar_glyph text not null default 'diamond',
  avatar_hue integer not null default 184 check (avatar_hue between 0 and 360),
  bio text not null default '',
  archetype text not null default 'uncalibrated',
  ghost_level integer not null default 1 check (ghost_level between 1 and 20),
  brain_json jsonb not null default '{}'::jsonb,
  runs_count integer not null default 0 check (runs_count >= 0),
  best_adaptive_score integer not null default 0 check (best_adaptive_score >= 0),
  best_daily_score integer not null default 0 check (best_daily_score >= 0),
  ghost_wins integer not null default 0 check (ghost_wins >= 0),
  ghost_losses integer not null default 0 check (ghost_losses >= 0),
  rival_wins integer not null default 0 check (rival_wins >= 0),
  best_rules_version integer not null default 1 check (best_rules_version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.players
  add column if not exists best_rules_version integer not null default 1;

create unique index if not exists players_handle_lower_uidx
  on public.players (lower(handle));

create index if not exists players_best_adaptive_idx
  on public.players (best_adaptive_score desc, ghost_wins desc, updated_at desc);

-- Private device credentials table (NEVER exposed via Data API)
create table if not exists public.player_secrets (
  player_id uuid primary key references public.players(id) on delete cascade,
  client_id text unique not null,
  token_hash text not null,
  sync_code_hash text unique,
  updated_at timestamptz not null default now()
);

-- Rate-limiting table for cross-device sync code restorations (NEVER exposed via Data API)
create table if not exists public.sync_restore_attempts (
  bucket_key text primary key,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- Safe public view using security_invoker = true (zero Security Advisor warnings)
create or replace view public.public_players
with (security_invoker = true) as
select
  id,
  handle,
  avatar_glyph,
  avatar_hue,
  bio,
  archetype,
  ghost_level,
  brain_json,
  runs_count,
  best_adaptive_score,
  best_daily_score,
  ghost_wins,
  ghost_losses,
  rival_wins,
  created_at,
  updated_at,
  best_rules_version
from public.players;

-- -----------------------------------------------------------------------------
-- 2. DAILY RUNS (Human-Only Daily Leaderboard, Best Run Per Player Per UTC Day)
-- -----------------------------------------------------------------------------
create table if not exists public.daily_runs (
  id text primary key,
  seed text not null,
  player_id uuid not null references public.players(id) on delete cascade,
  handle text not null,
  avatar_glyph text not null default 'diamond',
  avatar_hue integer not null default 184,
  score integer not null check (score >= 0 and score <= 1000000),
  signals integer not null check (signals >= 0),
  turns integer not null check (turns > 0 and turns <= 4000),
  peak_flow integer not null check (peak_flow >= 1 and peak_flow <= 12),
  moves text not null,
  rules_version integer not null default 1 check (rules_version >= 1),
  created_at timestamptz not null default now()
);

alter table public.daily_runs
  add column if not exists rules_version integer not null default 1;

create index if not exists daily_runs_seed_score_idx
  on public.daily_runs (seed, score desc, turns asc);

create index if not exists daily_runs_seed_version_score_idx
  on public.daily_runs (seed, rules_version, score desc, turns asc);

create index if not exists daily_runs_player_id_idx
  on public.daily_runs (player_id);

-- -----------------------------------------------------------------------------
-- 3. ADAPTIVE RUNS (Global Living Hunter Leaderboard — Best Run Per Player)
-- -----------------------------------------------------------------------------
create table if not exists public.adaptive_runs (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  handle text not null,
  avatar_glyph text not null default 'diamond',
  avatar_hue integer not null default 184,
  archetype text not null default 'uncalibrated',
  seed text not null,
  score integer not null check (score >= 0 and score <= 1000000),
  signals integer not null check (signals >= 0),
  turns integer not null check (turns > 0 and turns <= 4000),
  peak_flow integer not null check (peak_flow >= 1 and peak_flow <= 12),
  adaptation_peak integer not null default 0 check (adaptation_peak between 0 and 100),
  moves text not null,
  brain_snapshot jsonb not null default '{}'::jsonb,
  rules_version integer not null default 1 check (rules_version >= 1),
  created_at timestamptz not null default now()
);

alter table public.adaptive_runs
  add column if not exists rules_version integer not null default 1;

alter table public.adaptive_runs
  drop constraint if exists adaptive_runs_player_id_key;

create unique index if not exists adaptive_runs_player_version_uidx
  on public.adaptive_runs (player_id, rules_version);

create index if not exists adaptive_runs_score_idx
  on public.adaptive_runs (score desc, turns asc);

create index if not exists adaptive_runs_version_score_idx
  on public.adaptive_runs (rules_version, score desc, turns asc);

-- -----------------------------------------------------------------------------
-- 4. RIVAL CHALLENGES (Async Player-vs-Player Ghost Duels)
-- -----------------------------------------------------------------------------
create table if not exists public.rival_challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_id uuid not null references public.players(id) on delete cascade,
  challenger_handle text not null,
  defender_id uuid not null references public.players(id) on delete cascade,
  defender_handle text not null,
  seed text not null,
  target_score integer not null check (target_score >= 0),
  challenger_score integer not null check (challenger_score >= 0),
  signals integer not null check (signals >= 0),
  turns integer not null check (turns > 0 and turns <= 4000),
  won boolean not null,
  moves text not null,
  defender_brain_snapshot jsonb not null default '{}'::jsonb,
  rules_version integer not null default 1 check (rules_version >= 1),
  challenge_mode text not null default 'rival' check (challenge_mode in ('rival', 'habit')),
  defender_habit_summary text not null default '',
  challenger_habit_summary text not null default '',
  created_at timestamptz not null default now()
);

alter table public.rival_challenges
  add column if not exists rules_version integer not null default 1;

alter table public.rival_challenges
  add column if not exists challenge_mode text not null default 'rival';

alter table public.rival_challenges
  add column if not exists defender_habit_summary text not null default '';

alter table public.rival_challenges
  add column if not exists challenger_habit_summary text not null default '';

create index if not exists rival_challenges_defender_idx
  on public.rival_challenges (defender_id, created_at desc);

create index if not exists rival_challenges_challenger_idx
  on public.rival_challenges (challenger_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY (Strict Read-Only Public Access, RPC-Only Writes)
-- -----------------------------------------------------------------------------
alter table public.players enable row level security;
alter table public.player_secrets enable row level security;
alter table public.sync_restore_attempts enable row level security;
alter table public.daily_runs enable row level security;
alter table public.adaptive_runs enable row level security;
alter table public.rival_challenges enable row level security;

-- Completely lock player_secrets and sync_restore_attempts from public Data API roles
revoke all on public.player_secrets from public, anon, authenticated;
revoke all on public.sync_restore_attempts from public, anon, authenticated;

-- Public read-only access on safe leaderboard & profile tables (zero write policies)
drop policy if exists "players_public_read" on public.players;
create policy "players_public_read"
  on public.players for select
  to anon, authenticated
  using (true);

drop policy if exists "daily_runs_public_read" on public.daily_runs;
create policy "daily_runs_public_read"
  on public.daily_runs for select
  to anon, authenticated
  using (true);

drop policy if exists "adaptive_runs_public_read" on public.adaptive_runs;
create policy "adaptive_runs_public_read"
  on public.adaptive_runs for select
  to anon, authenticated
  using (true);

drop policy if exists "rival_challenges_public_read" on public.rival_challenges;
create policy "rival_challenges_public_read"
  on public.rival_challenges for select
  to anon, authenticated
  using (true);

revoke all on public.players from anon, authenticated;
revoke all on public.daily_runs from anon, authenticated;
revoke all on public.adaptive_runs from anon, authenticated;
revoke all on public.rival_challenges from anon, authenticated;

grant select on public.players to anon, authenticated;
grant select on public.public_players to anon, authenticated;
grant select on public.daily_runs to anon, authenticated;
grant select on public.adaptive_runs to anon, authenticated;
grant select on public.rival_challenges to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. SECURITY DEFINER RPC FUNCTIONS (Pinned search_path, Token-Verified Writes)
-- -----------------------------------------------------------------------------

-- 6a. Check handle availability (case-insensitive)
create or replace function public.check_handle_available(
  p_handle text,
  p_client_id text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := regexp_replace(trim(coalesce(p_handle, '')), '[^a-zA-Z0-9_-]', '', 'g');
  v_existing_client text;
begin
  if length(v_clean) < 2 or length(v_clean) > 14 then
    return false;
  end if;

  select s.client_id into v_existing_client
  from public.players p
  join public.player_secrets s on s.player_id = p.id
  where lower(p.handle) = lower(v_clean)
  limit 1;

  if v_existing_client is null then
    return true;
  end if;

  return p_client_id is not null and v_existing_client = p_client_id;
end;
$$;

-- 6b. Register a new profile or update an existing owned profile
create or replace function public.upsert_player_profile(
  p_client_id text,
  p_token_hash text,
  p_handle text,
  p_avatar_glyph text default 'diamond',
  p_avatar_hue integer default 184,
  p_bio text default '',
  p_sync_code_hash text default null,
  p_brain_json jsonb default '{}'::jsonb,
  p_archetype text default 'uncalibrated',
  p_ghost_level integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_handle text := left(regexp_replace(trim(coalesce(p_handle, '')), '[^a-zA-Z0-9_-]', '', 'g'), 14);
  v_clean_bio text := left(trim(coalesce(p_bio, '')), 48);
  v_clean_glyph text := case
    when p_avatar_glyph in ('diamond', 'orbit', 'prism', 'wave', 'hex', 'crown') then p_avatar_glyph
    else 'diamond'
  end;
  v_clean_hue integer := greatest(0, least(360, coalesce(p_avatar_hue, 184)));
  v_sync_hash text := nullif(lower(trim(coalesce(p_sync_code_hash, ''))), '');
  v_secret public.player_secrets%rowtype;
  v_conflict_id uuid;
  v_result public.players%rowtype;
begin
  if length(coalesce(p_client_id, '')) < 6 or length(coalesce(p_token_hash, '')) < 16 then
    raise exception 'INVALID_CREDENTIALS';
  end if;

  if v_sync_hash is not null and v_sync_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_SYNC_CODE';
  end if;

  if length(v_clean_handle) < 2 then
    raise exception 'INVALID_HANDLE';
  end if;

  select * into v_secret from public.player_secrets where client_id = p_client_id limit 1;

  select id into v_conflict_id
  from public.players
  where lower(handle) = lower(v_clean_handle)
    and (v_secret.player_id is null or id <> v_secret.player_id)
  limit 1;

  if v_conflict_id is not null then
    raise exception 'HANDLE_TAKEN';
  end if;

  if v_secret.player_id is null then
    insert into public.players (
      handle, avatar_glyph, avatar_hue, bio, archetype, ghost_level, brain_json
    )
    values (
      v_clean_handle, v_clean_glyph, v_clean_hue, v_clean_bio,
      coalesce(p_archetype, 'uncalibrated'),
      greatest(1, least(20, coalesce(p_ghost_level, 1))),
      coalesce(p_brain_json, '{}'::jsonb)
    )
    returning * into v_result;

    insert into public.player_secrets (player_id, client_id, token_hash, sync_code_hash)
    values (v_result.id, p_client_id, lower(p_token_hash), v_sync_hash);
  else
    if lower(v_secret.token_hash) <> lower(p_token_hash) then
      raise exception 'UNAUTHORIZED_PROFILE';
    end if;

    update public.players
    set
      handle = v_clean_handle,
      avatar_glyph = v_clean_glyph,
      avatar_hue = v_clean_hue,
      bio = v_clean_bio,
      archetype = coalesce(nullif(p_archetype, ''), archetype),
      ghost_level = greatest(ghost_level, greatest(1, least(20, coalesce(p_ghost_level, ghost_level)))),
      brain_json = case
        when p_brain_json is not null and p_brain_json <> '{}'::jsonb then p_brain_json
        else brain_json
      end,
      updated_at = now()
    where id = v_secret.player_id
    returning * into v_result;

    if v_sync_hash is not null then
      update public.player_secrets
      set sync_code_hash = v_sync_hash, updated_at = now()
      where player_id = v_secret.player_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_result.id,
    'handle', v_result.handle,
    'avatar_glyph', v_result.avatar_glyph,
    'avatar_hue', v_result.avatar_hue,
    'bio', v_result.bio,
    'archetype', v_result.archetype,
    'ghost_level', v_result.ghost_level,
    'brain_json', v_result.brain_json,
    'runs_count', v_result.runs_count,
    'best_adaptive_score', v_result.best_adaptive_score,
    'best_daily_score', v_result.best_daily_score,
    'ghost_wins', v_result.ghost_wins,
    'ghost_losses', v_result.ghost_losses,
    'rival_wins', v_result.rival_wins,
    'best_rules_version', v_result.best_rules_version,
    'created_at', v_result.created_at,
    'updated_at', v_result.updated_at
  );
end;
$$;

-- 6c. Restore existing profile onto a new device using rate-limited Sync Code
drop function if exists public.restore_profile_by_sync_code(text, text, text);
create or replace function public.restore_profile_by_sync_code(
  p_sync_code_hash text,
  p_new_client_id text,
  p_new_token_hash text,
  p_rate_limit_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sync_hash text := lower(trim(coalesce(p_sync_code_hash, '')));
  v_client_id text := trim(coalesce(p_new_client_id, ''));
  v_token_hash text := lower(trim(coalesce(p_new_token_hash, '')));
  v_role text := coalesce(current_setting('role', true), '');
  v_headers jsonb := '{}'::jsonb;
  v_ip text;
  v_bucket text;
  v_code_bucket text;
  v_has_valid_hash boolean := false;
  v_attempt public.sync_restore_attempts%rowtype;
  v_code_attempt public.sync_restore_attempts%rowtype;
  v_next_count integer;
  v_next_code_count integer := 0;
  v_remaining integer;
  v_player_id uuid;
  v_result public.players%rowtype;
begin
  if v_role = 'service_role' and nullif(trim(coalesce(p_rate_limit_key, '')), '') is not null then
    v_bucket := left(trim(p_rate_limit_key), 128);
  else
    begin
      v_headers := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
    exception when others then
      v_headers := '{}'::jsonb;
    end;
    v_ip := coalesce(
      nullif(trim(split_part(coalesce(v_headers->>'cf-connecting-ip', ''), ',', 1)), ''),
      nullif(trim(coalesce(v_headers->>'x-real-ip', '')), '')
    );
    v_bucket := coalesce(
      'ip:' || nullif(v_ip, ''),
      'ip:unverified'
    );
  end if;

  v_has_valid_hash := v_sync_hash ~ '^[0-9a-f]{64}$';
  if v_has_valid_hash then
    v_code_bucket := 'code:' || v_sync_hash;
    insert into public.sync_restore_attempts (bucket_key, attempt_count, window_started_at, locked_until, updated_at)
    values (v_code_bucket, 0, now(), null, now())
    on conflict (bucket_key) do nothing;

    select * into v_code_attempt
    from public.sync_restore_attempts
    where bucket_key = v_code_bucket
    for update;

    if v_code_attempt.window_started_at < now() - interval '15 minutes'
       and (v_code_attempt.locked_until is null or v_code_attempt.locked_until <= now()) then
      update public.sync_restore_attempts
      set attempt_count = 0, window_started_at = now(), locked_until = null, updated_at = now()
      where bucket_key = v_code_bucket;
      v_code_attempt.attempt_count := 0;
      v_code_attempt.locked_until := null;
    end if;
  end if;

  insert into public.sync_restore_attempts (bucket_key, attempt_count, window_started_at, locked_until, updated_at)
  values (v_bucket, 0, now(), null, now())
  on conflict (bucket_key) do nothing;

  select * into v_attempt
  from public.sync_restore_attempts
  where bucket_key = v_bucket
  for update;

  if v_attempt.window_started_at < now() - interval '15 minutes'
     and (v_attempt.locked_until is null or v_attempt.locked_until <= now()) then
    update public.sync_restore_attempts
    set attempt_count = 0, window_started_at = now(), locked_until = null, updated_at = now()
    where bucket_key = v_bucket;
    v_attempt.attempt_count := 0;
    v_attempt.locked_until := null;
  end if;

  if (v_attempt.locked_until is not null and v_attempt.locked_until > now())
     or v_attempt.attempt_count >= 5
     or (v_has_valid_hash and (
       (v_code_attempt.locked_until is not null and v_code_attempt.locked_until > now())
       or v_code_attempt.attempt_count >= 10
     )) then
    raise exception 'RATE_LIMITED';
  end if;

  if not v_has_valid_hash
     or length(v_client_id) < 6
     or length(v_client_id) > 64
     or v_token_hash !~ '^[0-9a-f]{64}$' then
    v_next_count := v_attempt.attempt_count + 1;
    update public.sync_restore_attempts
    set
      attempt_count = v_next_count,
      locked_until = case when v_next_count >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where bucket_key = v_bucket;
    return jsonb_build_object(
      'ok', false,
      'error', 'INVALID_SYNC_CODE',
      'attempts_remaining', greatest(0, 5 - v_next_count)
    );
  end if;

  update public.player_secrets
  set
    client_id = v_client_id,
    token_hash = v_token_hash,
    updated_at = now()
  where lower(sync_code_hash) = v_sync_hash
  returning player_id into v_player_id;

  if v_player_id is null then
    v_next_count := v_attempt.attempt_count + 1;
    update public.sync_restore_attempts
    set
      attempt_count = v_next_count,
      locked_until = case when v_next_count >= 5 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where bucket_key = v_bucket;

    v_next_code_count := v_code_attempt.attempt_count + 1;
    update public.sync_restore_attempts
    set
      attempt_count = v_next_code_count,
      locked_until = case when v_next_code_count >= 10 then now() + interval '15 minutes' else null end,
      updated_at = now()
    where bucket_key = v_code_bucket;

    v_remaining := least(greatest(0, 5 - v_next_count), greatest(0, 10 - v_next_code_count));

    return jsonb_build_object(
      'ok', false,
      'error', 'PROFILE_NOT_FOUND',
      'attempts_remaining', v_remaining
    );
  end if;

  delete from public.sync_restore_attempts where bucket_key in (v_bucket, v_code_bucket);

  update public.players
  set updated_at = now()
  where id = v_player_id
  returning * into v_result;

  return jsonb_build_object(
    'ok', true,
    'id', v_result.id,
    'handle', v_result.handle,
    'avatar_glyph', v_result.avatar_glyph,
    'avatar_hue', v_result.avatar_hue,
    'bio', v_result.bio,
    'archetype', v_result.archetype,
    'ghost_level', v_result.ghost_level,
    'brain_json', v_result.brain_json,
    'runs_count', v_result.runs_count,
    'best_adaptive_score', v_result.best_adaptive_score,
    'best_daily_score', v_result.best_daily_score,
    'ghost_wins', v_result.ghost_wins,
    'ghost_losses', v_result.ghost_losses,
    'rival_wins', v_result.rival_wins,
    'best_rules_version', v_result.best_rules_version,
    'created_at', v_result.created_at,
    'updated_at', v_result.updated_at
  );
end;
$$;

-- 6d. Sync evolved Playstyle Brain after any run
create or replace function public.sync_player_brain(
  p_client_id text,
  p_token_hash text,
  p_brain_json jsonb,
  p_archetype text,
  p_ghost_level integer,
  p_runs_count integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player_id uuid;
begin
  select player_id into v_player_id
  from public.player_secrets
  where client_id = p_client_id and token_hash = p_token_hash
  limit 1;

  if v_player_id is null then
    return false;
  end if;

  update public.players
  set
    brain_json = p_brain_json,
    archetype = coalesce(nullif(p_archetype, ''), archetype),
    ghost_level = greatest(1, least(20, coalesce(p_ghost_level, 1))),
    runs_count = greatest(runs_count, greatest(0, coalesce(p_runs_count, 0))),
    updated_at = now()
  where id = v_player_id;

  return true;
end;
$$;

-- 6e. Submit Daily run (strict 1 counted attempt per UTC seed & rules version)
drop function if exists public.submit_daily_run_rpc(text, text, text, integer, integer, integer, integer, text);
create or replace function public.submit_daily_run_rpc(
  p_client_id text,
  p_token_hash text,
  p_seed text,
  p_score integer,
  p_signals integer,
  p_turns integer,
  p_peak_flow integer,
  p_moves text,
  p_rules_version integer default 4
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_rules_version integer := greatest(1, coalesce(p_rules_version, 4));
  v_run_id text;
begin
  select p.* into v_player
  from public.players p
  join public.player_secrets s on s.player_id = p.id
  where s.client_id = p_client_id and s.token_hash = p_token_hash
  limit 1;

  if v_player.id is null then
    raise exception 'UNAUTHORIZED_PROFILE';
  end if;

  if p_seed !~ '^\d{4}-\d{2}-\d{2}$' or length(coalesce(p_moves, '')) > 4000 then
    raise exception 'INVALID_DAILY_RUN';
  end if;

  v_run_id := 'r' || v_rules_version::text || ':' || p_seed || ':' || v_player.id::text;

  insert into public.daily_runs (
    id, seed, player_id, handle, avatar_glyph, avatar_hue,
    score, signals, turns, peak_flow, moves, rules_version
  )
  values (
    v_run_id, p_seed, v_player.id, v_player.handle, v_player.avatar_glyph, v_player.avatar_hue,
    p_score, p_signals, p_turns, p_peak_flow, p_moves, v_rules_version
  )
  on conflict (id) do nothing;

  if found then
    update public.players
    set
      best_daily_score = case
        when best_rules_version < v_rules_version then p_score
        else greatest(best_daily_score, p_score)
      end,
      best_adaptive_score = case
        when best_rules_version < v_rules_version then 0
        else best_adaptive_score
      end,
      best_rules_version = greatest(best_rules_version, v_rules_version),
      updated_at = now()
    where id = v_player.id;
  end if;

  return true;
end;
$$;

-- 6f. Submit Adaptive Flow run (upserts best score per player & rules version)
drop function if exists public.submit_adaptive_run_rpc(text, text, text, integer, integer, integer, integer, integer, text, jsonb);
create or replace function public.submit_adaptive_run_rpc(
  p_client_id text,
  p_token_hash text,
  p_seed text,
  p_score integer,
  p_signals integer,
  p_turns integer,
  p_peak_flow integer,
  p_adaptation_peak integer,
  p_moves text,
  p_brain_snapshot jsonb,
  p_rules_version integer default 4
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player public.players%rowtype;
  v_rules_version integer := greatest(1, coalesce(p_rules_version, 4));
begin
  select p.* into v_player
  from public.players p
  join public.player_secrets s on s.player_id = p.id
  where s.client_id = p_client_id and s.token_hash = p_token_hash
  limit 1;

  if v_player.id is null then
    raise exception 'UNAUTHORIZED_PROFILE';
  end if;

  if length(coalesce(p_moves, '')) > 4000 then
    raise exception 'INVALID_RUN';
  end if;

  insert into public.adaptive_runs (
    player_id, handle, avatar_glyph, avatar_hue, archetype,
    seed, score, signals, turns, peak_flow, adaptation_peak, moves, brain_snapshot, rules_version
  )
  values (
    v_player.id, v_player.handle, v_player.avatar_glyph, v_player.avatar_hue, v_player.archetype,
    left(p_seed, 64), p_score, p_signals, p_turns, p_peak_flow,
    greatest(0, least(100, coalesce(p_adaptation_peak, 0))),
    p_moves, coalesce(p_brain_snapshot, '{}'::jsonb), v_rules_version
  )
  on conflict (player_id, rules_version) do update
  set
    handle = excluded.handle,
    avatar_glyph = excluded.avatar_glyph,
    avatar_hue = excluded.avatar_hue,
    archetype = excluded.archetype,
    seed = excluded.seed,
    score = excluded.score,
    signals = excluded.signals,
    turns = excluded.turns,
    peak_flow = excluded.peak_flow,
    adaptation_peak = excluded.adaptation_peak,
    moves = excluded.moves,
    brain_snapshot = excluded.brain_snapshot,
    created_at = now()
  where excluded.score > public.adaptive_runs.score
     or (excluded.score = public.adaptive_runs.score and excluded.turns < public.adaptive_runs.turns);

  update public.players
  set
    best_adaptive_score = case
      when best_rules_version < v_rules_version then p_score
      else greatest(best_adaptive_score, p_score)
    end,
    best_daily_score = case
      when best_rules_version < v_rules_version then 0
      else best_daily_score
    end,
    best_rules_version = greatest(best_rules_version, v_rules_version),
    updated_at = now()
  where id = v_player.id;

  return true;
end;
$$;

-- 6g. Record Rival / Habit Ghost Challenge result & atomically update W/L records
drop function if exists public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb);
drop function if exists public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb, integer);
create or replace function public.submit_rival_challenge_rpc(
  p_client_id text,
  p_token_hash text,
  p_defender_id uuid,
  p_seed text,
  p_target_score integer default 120,
  p_challenger_score integer default 0,
  p_signals integer default 0,
  p_turns integer default 1,
  p_won boolean default false,
  p_moves text default '',
  p_defender_brain_snapshot jsonb default '{}'::jsonb,
  p_rules_version integer default 4,
  p_challenge_mode text default 'rival',
  p_defender_habit_summary text default '',
  p_challenger_habit_summary text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenger public.players%rowtype;
  v_defender public.players%rowtype;
  v_rules_version integer := greatest(1, coalesce(p_rules_version, 4));
  v_target_score integer;
  v_challenger_score integer := greatest(0, coalesce(p_challenger_score, 0));
  v_won boolean;
  v_challenge_mode text := case when p_challenge_mode = 'habit' then 'habit' else 'rival' end;
  v_defender_habit text := left(trim(coalesce(p_defender_habit_summary, '')), 140);
  v_challenger_habit text := left(trim(coalesce(p_challenger_habit_summary, '')), 140);
  v_challenge_id uuid;
begin
  select p.* into v_challenger
  from public.players p
  join public.player_secrets s on s.player_id = p.id
  where s.client_id = p_client_id and lower(s.token_hash) = lower(p_token_hash)
  limit 1;

  if v_challenger.id is null then
    raise exception 'UNAUTHORIZED_PROFILE';
  end if;

  select * into v_defender
  from public.players
  where id = p_defender_id
  limit 1;

  if v_defender.id is null then
    raise exception 'DEFENDER_NOT_FOUND';
  end if;

  -- Strictly derive target_score, won, defender_handle, and defender_brain_snapshot server-side
  v_target_score := greatest(
    120,
    case
      when coalesce(v_defender.best_rules_version, 1) >= v_rules_version
        then greatest(0, coalesce(v_defender.best_adaptive_score, 0))
      else 0
    end
  );
  v_won := v_challenger_score >= v_target_score;

  insert into public.rival_challenges (
    challenger_id, challenger_handle, defender_id, defender_handle,
    seed, target_score, challenger_score, signals, turns, won, moves,
    defender_brain_snapshot, rules_version, challenge_mode, defender_habit_summary, challenger_habit_summary
  )
  values (
    v_challenger.id, v_challenger.handle, v_defender.id, v_defender.handle,
    left(p_seed, 64), v_target_score, v_challenger_score,
    greatest(0, coalesce(p_signals, 0)), greatest(1, coalesce(p_turns, 1)), v_won,
    left(coalesce(p_moves, ''), 4000),
    coalesce(v_defender.brain_json, '{}'::jsonb), v_rules_version,
    v_challenge_mode, v_defender_habit, v_challenger_habit
  )
  returning id into v_challenge_id;

  -- Only update public W/L stats when challenging another player (not self-sparring)
  if v_challenger.id <> v_defender.id then
    if v_won then
      update public.players
      set ghost_losses = ghost_losses + 1, updated_at = now()
      where id = v_defender.id;

      update public.players
      set rival_wins = rival_wins + 1, updated_at = now()
      where id = v_challenger.id;
    else
      update public.players
      set ghost_wins = ghost_wins + 1, updated_at = now()
      where id = v_defender.id;
    end if;
  end if;

  return jsonb_build_object(
    'challenge_id', v_challenge_id,
    'won', v_won,
    'target_score', v_target_score,
    'defender_handle', v_defender.handle,
    'challenge_mode', v_challenge_mode
  );
end;
$$;

-- Explicitly revoke PUBLIC execute; restrict run-submission & sync-restore RPCs strictly to service_role (Edge Function)
revoke all on function public.check_handle_available(text, text) from public;
revoke all on function public.upsert_player_profile(text, text, text, text, integer, text, text, jsonb, text, integer) from public;
revoke all on function public.sync_player_brain(text, text, jsonb, text, integer, integer) from public;
revoke all on function public.restore_profile_by_sync_code(text, text, text, text) from public, anon, authenticated;
revoke all on function public.submit_daily_run_rpc(text, text, text, integer, integer, integer, integer, text, integer) from public, anon, authenticated;
revoke all on function public.submit_adaptive_run_rpc(text, text, text, integer, integer, integer, integer, integer, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb, integer, text, text, text) from public, anon, authenticated;

grant execute on function public.check_handle_available(text, text) to anon, authenticated, service_role;
grant execute on function public.upsert_player_profile(text, text, text, text, integer, text, text, jsonb, text, integer) to anon, authenticated, service_role;
grant execute on function public.sync_player_brain(text, text, jsonb, text, integer, integer) to anon, authenticated, service_role;
grant execute on function public.restore_profile_by_sync_code(text, text, text, text) to service_role;
grant execute on function public.submit_daily_run_rpc(text, text, text, integer, integer, integer, integer, text, integer) to service_role;
grant execute on function public.submit_adaptive_run_rpc(text, text, text, integer, integer, integer, integer, integer, text, jsonb, integer) to service_role;
grant execute on function public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb, integer, text, text, text) to service_role;
