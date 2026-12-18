-- =============================================================================
-- ECHO GRID — Phase 5 Migration: Server Replay Verification & Security Hardening
-- =============================================================================
-- Run this standalone SQL migration in your Supabase SQL Editor BEFORE deploying
-- the Phase 5 `verify-run` Edge Function and client updates.
-- (Safe & idempotent; never touches `supabase/migrations/`.)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Rate-Limiting Table for Cross-Device Sync Code Restorations
-- -----------------------------------------------------------------------------
create table if not exists public.sync_restore_attempts (
  bucket_key text primary key,
  attempt_count integer not null default 0 check (attempt_count >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.sync_restore_attempts enable row level security;
revoke all on public.sync_restore_attempts from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Friend Habit-Ghost Challenge Metadata Columns on `public.rival_challenges`
-- -----------------------------------------------------------------------------
alter table public.rival_challenges
  add column if not exists challenge_mode text not null default 'rival';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'rival_challenges_challenge_mode_check'
      and conrelid = 'public.rival_challenges'::regclass
  ) then
    alter table public.rival_challenges
      add constraint rival_challenges_challenge_mode_check
      check (challenge_mode in ('rival', 'habit'));
  end if;
end
$$;

alter table public.rival_challenges
  add column if not exists defender_habit_summary text not null default '';

alter table public.rival_challenges
  add column if not exists challenger_habit_summary text not null default '';

-- -----------------------------------------------------------------------------
-- 3. Fix `upsert_player_profile` Sync Code Rotation / Upgrade
-- -----------------------------------------------------------------------------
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

    -- Explicit rotation/upgrade: overwrite sync_code_hash when authenticated with valid token_hash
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

-- -----------------------------------------------------------------------------
-- 4. Rate-Limited Cross-Device Sync Restoration (`restore_profile_by_sync_code`)
-- -----------------------------------------------------------------------------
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

    -- Return structured miss JSONB so the failed-attempt increment commits (unlike RAISE EXCEPTION).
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

-- -----------------------------------------------------------------------------
-- 5. Server-Authoritative `submit_rival_challenge_rpc` + Habit Duel Metadata
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 6. Privilege Lockdown: Revoke Public/Anon/Authenticated Direct Run Submissions
-- -----------------------------------------------------------------------------
revoke all on function public.submit_daily_run_rpc(text, text, text, integer, integer, integer, integer, text, integer) from public, anon, authenticated;
revoke all on function public.submit_adaptive_run_rpc(text, text, text, integer, integer, integer, integer, integer, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb, integer, text, text, text) from public, anon, authenticated;
revoke all on function public.restore_profile_by_sync_code(text, text, text, text) from public, anon, authenticated;

grant execute on function public.submit_daily_run_rpc(text, text, text, integer, integer, integer, integer, text, integer) to service_role;
grant execute on function public.submit_adaptive_run_rpc(text, text, text, integer, integer, integer, integer, integer, text, jsonb, integer) to service_role;
grant execute on function public.submit_rival_challenge_rpc(text, text, uuid, text, integer, integer, integer, integer, boolean, text, jsonb, integer, text, text, text) to service_role;
grant execute on function public.restore_profile_by_sync_code(text, text, text, text) to service_role;

revoke all on function public.check_handle_available(text, text) from public;
revoke all on function public.upsert_player_profile(text, text, text, text, integer, text, text, jsonb, text, integer) from public;
revoke all on function public.sync_player_brain(text, text, jsonb, text, integer, integer) from public;

grant execute on function public.check_handle_available(text, text) to anon, authenticated, service_role;
grant execute on function public.upsert_player_profile(text, text, text, text, integer, text, text, jsonb, text, integer) to anon, authenticated, service_role;
grant execute on function public.sync_player_brain(text, text, jsonb, text, integer, integer) to anon, authenticated, service_role;
