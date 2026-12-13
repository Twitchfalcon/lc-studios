-- LC Studios · Módulo de métricas das redes sociais na nuvem
-- Substitui a coleta local (tarefa LCStudios_SyncMetrics_30min no PC) por:
--   Supabase Database (este arquivo) + Edge Function sync-metrics + Supabase Cron.
-- Só cobre as MÉTRICAS. Geração, edição e publicação de vídeos não são tocadas.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Schema próprio (lc_metrics): fica separado das tabelas do app LC Studios Analytics
-- que já existem neste projeto (public.social_accounts etc.). Não é exposto pela API:
-- a única porta pública é public.get_social_dashboard(), só leitura.
-- ---------------------------------------------------------------------------
create schema if not exists lc_metrics;
revoke all on schema lc_metrics from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema lc_metrics from anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Canais e contas (1 conta por canal × plataforma)
-- ---------------------------------------------------------------------------
create table if not exists lc_metrics.channels (
  id          text primary key,
  name        text not null,
  sort_order  int  not null default 0
);

create table if not exists lc_metrics.social_accounts (
  id                   uuid primary key default gen_random_uuid(),
  channel_id           text not null references lc_metrics.channels(id) on delete cascade,
  platform             text not null check (platform in ('youtube', 'instagram', 'tiktok')),
  handle               text,
  account_name         text,
  external_id          text,
  enabled              boolean not null default true,
  status               text not null default 'not_configured'
                       check (status in ('online', 'error', 'reconnect_required', 'rate_limited', 'not_configured')),
  last_attempt_at      timestamptz,
  last_success_at      timestamptz,
  last_error           text,
  last_error_at        timestamptz,
  consecutive_failures int not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (channel_id, platform)
);

-- Tokens criptografados (AES-GCM, chave TOKEN_ENCRYPTION_KEY só existe nos secrets da Edge Function).
create table if not exists lc_metrics.oauth_credentials (
  account_id         uuid primary key references lc_metrics.social_accounts(id) on delete cascade,
  auth_flow          text not null check (auth_flow in
                       ('google_oauth', 'youtube_api_key', 'facebook_login', 'instagram_login', 'tiktok_oauth')),
  access_token_enc   text,
  refresh_token_enc  text,
  access_expires_at  timestamptz,
  refresh_expires_at timestamptz,
  client_id          text,                                   -- app OAuth da conta (cada canal pode ter o seu)
  client_secret_enc  text,                                   -- segredo do app, criptografado
  scopes             text[] not null default '{}',
  extra              jsonb  not null default '{}'::jsonb,   -- ex.: ig_user_id, youtube channel_id
  last_refreshed_at  timestamptz,
  updated_at         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Execuções, histórico e erros
-- ---------------------------------------------------------------------------
create table if not exists lc_metrics.sync_runs (
  id            uuid primary key default gen_random_uuid(),
  trigger       text not null check (trigger in ('cron', 'manual')),
  requested_by  uuid,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  status        text not null default 'running' check (status in ('running', 'success', 'partial', 'error')),
  ok_count      int not null default 0,
  error_count   int not null default 0,
  skipped_count int not null default 0,
  duration_ms   int
);
create index if not exists sync_runs_started_idx on lc_metrics.sync_runs (started_at desc);
create index if not exists sync_runs_manual_idx  on lc_metrics.sync_runs (started_at desc) where trigger = 'manual';

create table if not exists lc_metrics.metric_snapshots (
  id            bigint generated always as identity primary key,
  run_id        uuid references lc_metrics.sync_runs(id) on delete set null,
  account_id    uuid not null references lc_metrics.social_accounts(id) on delete cascade,
  collected_at  timestamptz not null default now(),
  followers     bigint,
  views         bigint,
  likes         bigint,
  comments      bigint,
  shares        bigint,
  posts         int
);
create index if not exists metric_snapshots_account_idx on lc_metrics.metric_snapshots (account_id, collected_at desc);

create table if not exists lc_metrics.content_metrics (
  account_id    uuid not null references lc_metrics.social_accounts(id) on delete cascade,
  external_id   text not null,
  title         text,
  url           text,
  published_at  timestamptz,
  views         bigint,
  likes         bigint,
  comments      bigint,
  shares        bigint,
  updated_at    timestamptz not null default now(),
  primary key (account_id, external_id)
);

create table if not exists lc_metrics.sync_errors (
  id           bigint generated always as identity primary key,
  run_id       uuid references lc_metrics.sync_runs(id) on delete cascade,
  account_id   uuid references lc_metrics.social_accounts(id) on delete cascade,
  channel_id   text,
  platform     text,
  stage        text not null check (stage in ('credentials', 'token_refresh', 'fetch', 'persist')),
  kind         text,
  http_status  int,
  message      text not null,
  occurred_at  timestamptz not null default now()
);
create index if not exists sync_errors_occurred_idx on lc_metrics.sync_errors (occurred_at desc);

-- Payload pronto para o dashboard (mesmo formato de channels[].social do lc_info.json)
create table if not exists lc_metrics.dashboard_cache (
  id          smallint primary key default 1 check (id = 1),
  payload     jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Quem pode usar o botão Atualizar
create table if not exists lc_metrics.app_admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- RLS: nada é legível/gravável direto pela API pública.
-- Leitura do dashboard só via get_social_dashboard(); escrita só pela Edge Function.
-- ---------------------------------------------------------------------------
alter table lc_metrics.channels          enable row level security;
alter table lc_metrics.social_accounts   enable row level security;
alter table lc_metrics.sync_runs         enable row level security;
alter table lc_metrics.metric_snapshots  enable row level security;
alter table lc_metrics.content_metrics   enable row level security;
alter table lc_metrics.sync_errors       enable row level security;
alter table lc_metrics.dashboard_cache   enable row level security;
alter table lc_metrics.app_admins        enable row level security;
alter table lc_metrics.oauth_credentials enable row level security;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on lc_metrics.channels, lc_metrics.social_accounts, lc_metrics.sync_runs, lc_metrics.metric_snapshots,
             lc_metrics.content_metrics, lc_metrics.sync_errors, lc_metrics.dashboard_cache, lc_metrics.app_admins
             from anon, authenticated';
    execute 'revoke all on all tables in schema lc_metrics from anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Trava + limite de frequência (atômico). Chamado pela Edge Function.
-- ---------------------------------------------------------------------------
create or replace function lc_metrics.begin_sync(
  p_trigger           text,
  p_user              uuid default null,
  p_manual_cooldown_s int  default 120,
  p_manual_per_hour   int  default 10
) returns jsonb
language plpgsql
security definer
set search_path = lc_metrics, pg_temp
as $$
declare
  v_running   lc_metrics.sync_runs;
  v_last_man  timestamptz;
  v_count     int;
  v_id        uuid;
begin
  perform pg_advisory_xact_lock(hashtext('lc_sync_metrics'));

  -- Execução "presa" (função caiu no meio): libera depois de 5 min.
  update lc_metrics.sync_runs
     set status = 'error', finished_at = now()
   where status = 'running' and started_at < now() - interval '5 minutes';

  select * into v_running from lc_metrics.sync_runs where status = 'running' order by started_at desc limit 1;
  if found then
    return jsonb_build_object('ok', false, 'reason', 'busy', 'running_run_id', v_running.id,
                              'retry_after', greatest(5, 60 - extract(epoch from now() - v_running.started_at)::int));
  end if;

  if p_trigger = 'manual' then
    select max(started_at) into v_last_man from lc_metrics.sync_runs where trigger = 'manual';
    if v_last_man is not null and v_last_man > now() - make_interval(secs => p_manual_cooldown_s) then
      return jsonb_build_object('ok', false, 'reason', 'cooldown',
        'retry_after', ceil(extract(epoch from (v_last_man + make_interval(secs => p_manual_cooldown_s)) - now()))::int);
    end if;
    select count(*) into v_count from lc_metrics.sync_runs
     where trigger = 'manual' and started_at > now() - interval '1 hour';
    if v_count >= p_manual_per_hour then
      return jsonb_build_object('ok', false, 'reason', 'hourly_limit',
        'retry_after', ceil(extract(epoch from (select min(started_at) from (
            select started_at from lc_metrics.sync_runs where trigger = 'manual'
             and started_at > now() - interval '1 hour' order by started_at desc limit p_manual_per_hour) s)
          + interval '1 hour' - now()))::int);
    end if;
  end if;

  insert into lc_metrics.sync_runs (trigger, requested_by) values (p_trigger, p_user) returning id into v_id;
  return jsonb_build_object('ok', true, 'run_id', v_id);
end $$;

revoke all on function lc_metrics.begin_sync(text, uuid, int, int) from public;

-- ---------------------------------------------------------------------------
-- Leitura pública do dashboard (as métricas já eram públicas no lc_info.json).
-- Não expõe tokens, ids internos nem dados de usuário.
-- ---------------------------------------------------------------------------
create or replace function public.get_social_dashboard()
returns jsonb
language sql
stable
security definer
set search_path = lc_metrics, public, pg_temp
as $$
  with last_run as (
    select * from lc_metrics.sync_runs where status <> 'running' order by started_at desc limit 1
  ), last_ok as (
    select max(finished_at) as at from lc_metrics.sync_runs where status in ('success', 'partial')
  ), running as (
    select started_at, trigger from lc_metrics.sync_runs where status = 'running' order by started_at desc limit 1
  ), accts as (
    select jsonb_agg(jsonb_build_object(
             'channelId', a.channel_id, 'platform', a.platform, 'status', a.status,
             'lastSuccessAt', a.last_success_at, 'lastAttemptAt', a.last_attempt_at,
             'lastError', a.last_error, 'lastErrorAt', a.last_error_at,
             'consecutiveFailures', a.consecutive_failures)
             order by a.channel_id, a.platform) as list
      from lc_metrics.social_accounts a where a.enabled
  )
  select coalesce((select payload from lc_metrics.dashboard_cache where id = 1), '{}'::jsonb)
         || jsonb_build_object('sync', jsonb_build_object(
              'mode', 'supabase-cron',
              'intervalMinutes', 30,
              'serverNow', now(),
              'nextCronAt', date_trunc('hour', now())
                            + make_interval(mins => (floor(extract(minute from now()) / 30)::int + 1) * 30),
              'running', (select to_jsonb(r) from running r),
              'lastRun', (select jsonb_build_object('trigger', trigger, 'status', status, 'startedAt', started_at,
                                  'finishedAt', finished_at, 'okCount', ok_count, 'errorCount', error_count,
                                  'skippedCount', skipped_count, 'durationMs', duration_ms) from last_run),
              'lastSuccessAt', (select at from last_ok),
              'accounts', coalesce((select list from accts), '[]'::jsonb)));
$$;

revoke all on function public.get_social_dashboard() from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'grant execute on function public.get_social_dashboard() to anon, authenticated';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Retenção do histórico (plano gratuito = 500 MB; isto fica em poucos MB/ano):
-- mantém tudo dos últimos 90 dias; depois, 1 snapshot por conta por dia.
-- ---------------------------------------------------------------------------
create or replace function lc_metrics.prune_metrics_history()
returns void
language sql
security definer
set search_path = lc_metrics, public, pg_temp
as $$
  delete from lc_metrics.metric_snapshots s
   where s.collected_at < now() - interval '90 days'
     and s.id not in (
       select distinct on (account_id, (collected_at at time zone 'America/Fortaleza')::date) id
         from lc_metrics.metric_snapshots
        where collected_at < now() - interval '90 days'
        order by account_id, (collected_at at time zone 'America/Fortaleza')::date, collected_at desc);
  delete from lc_metrics.sync_errors where occurred_at < now() - interval '60 days';
  delete from lc_metrics.sync_runs   where started_at  < now() - interval '60 days'
     and id not in (select distinct run_id from lc_metrics.metric_snapshots where run_id is not null);
$$;
revoke all on function lc_metrics.prune_metrics_history() from public;

-- ---------------------------------------------------------------------------
-- Dados iniciais: os 3 canais e as 9 contas (sem tokens; importados depois).
-- ---------------------------------------------------------------------------
insert into lc_metrics.channels (id, name, sort_order) values
  ('linhas-de-fronteira', 'Linhas de Fronteira', 1),
  ('fatos-em-papel',      'Fatos em Papel',      2),
  ('fatosnalousa',        'Fatos na Lousa',      3)
on conflict (id) do update set name = excluded.name, sort_order = excluded.sort_order;

insert into lc_metrics.social_accounts (channel_id, platform, handle, account_name) values
  ('linhas-de-fronteira', 'youtube',   '@linhasdefronteira', 'Linhas de Fronteira'),
  ('linhas-de-fronteira', 'instagram', '@linhasdefronteira', 'Linhas de Fronteira'),
  ('linhas-de-fronteira', 'tiktok',    '@linhasdefronteira', 'Linhas de Fronteira'),
  ('fatos-em-papel',      'youtube',   '@fatosempapell',     'Fatos em Papel'),
  ('fatos-em-papel',      'instagram', '@fatosempapel',      'Fatos em Papel'),
  ('fatos-em-papel',      'tiktok',    '@fatosempapel',      'Fatos em Papel'),
  ('fatosnalousa',        'youtube',   '@fatosnalousa',      'Fatos na Lousa'),
  ('fatosnalousa',        'instagram', '@fatosnalousa',      'Fatos na Lousa'),
  ('fatosnalousa',        'tiktok',    '@fatosnalousa',      'Fatos na Lousa')
on conflict (channel_id, platform) do nothing;
