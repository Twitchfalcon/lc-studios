-- Supabase Cron: consulta automática a cada 30 min (:00 e :30), sem depender do PC nem do site aberto.
-- Pré-requisito (1 vez, no SQL Editor), trocando <REF> pelo ref do projeto:
--   select vault.create_secret('https://<REF>.supabase.co', 'lc_project_url');
-- O segredo do Cron (lc_cron_secret) é gerado aqui mesmo e nunca sai do banco.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'lc_cron_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'lc_cron_secret',
                                'Autentica o Supabase Cron na Edge Function sync-metrics');
  end if;
  -- Chave AES dos tokens (usada se TOKEN_ENCRYPTION_KEY não estiver nos secrets da Edge Function).
  -- Fica cifrada no Vault; ninguém precisa criar nem colar segredo à mão.
  if not exists (select 1 from vault.secrets where name = 'lc_token_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'lc_token_key',
                                'Chave de criptografia dos tokens das redes (lc_metrics)');
  end if;
end $$;

-- Dispara a Edge Function. Lê URL e segredo do Vault em tempo de execução.
create or replace function lc_metrics.trigger_metrics_sync()
returns bigint
language plpgsql
security definer
set search_path = lc_metrics, pg_temp
as $$
declare
  v_url    text := (select decrypted_secret from vault.decrypted_secrets where name = 'lc_project_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'lc_cron_secret');
begin
  if v_url is null then
    raise warning 'lc_project_url ausente no Vault: sincronização em nuvem não disparada';
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/functions/v1/sync-metrics',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := jsonb_build_object('trigger', 'cron'),
    timeout_milliseconds := 140000
  );
end $$;
revoke all on function lc_metrics.trigger_metrics_sync() from public;

do $$
begin
  perform cron.unschedule(jobid) from cron.job
   where jobname in ('lc-sync-metricas-30min', 'lc-prune-metricas-diario');
end $$;

select cron.schedule('lc-sync-metricas-30min', '*/30 * * * *', $$ select lc_metrics.trigger_metrics_sync(); $$);
select cron.schedule('lc-prune-metricas-diario', '17 6 * * *',   $$ select lc_metrics.prune_metrics_history(); $$);
