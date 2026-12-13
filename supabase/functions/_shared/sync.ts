// Orquestra a coleta: cada conta (canal × plataforma) roda isolada — uma falha vira registro
// em sync_errors e não interrompe as demais. Tokens renovados são salvos mesmo se a coleta falhar.
// deno-lint-ignore-file no-explicit-any
import { decryptSecret, encryptSecret } from './crypto.ts';
import { ApiError, redact } from './http.ts';
import { storeDashboardPayload } from './payload.ts';
import { instagram } from './platforms/instagram.ts';
import { tiktok } from './platforms/tiktok.ts';
import { youtube } from './platforms/youtube.ts';
import type { Account, CollectResult, Credential, Env, FetchFn, Platform, PlatformAdapter } from './types.ts';

type Sql = any;

export const ADAPTERS: Record<Platform, PlatformAdapter> = { youtube, instagram, tiktok };

export interface SyncDeps {
  sql: Sql;
  env: Env;
  fetch: FetchFn;
  now?: () => Date;
  adapters?: Record<Platform, PlatformAdapter>;
  /** Espera antes da 2ª tentativa numa falha passageira (igual ao _com_retry do PC). */
  retryDelayMs?: number;
}

const isTransient = (e: unknown) =>
  e instanceof ApiError && (e.kind === 'network' || (e.kind === 'api' && (e.httpStatus === null || e.httpStatus >= 500)));

export interface AccountOutcome {
  channelId: string;
  channelName: string;
  platform: Platform;
  status: 'ok' | 'error' | 'skipped';
  stage?: string;
  kind?: string;
  message?: string;
  refreshed?: boolean;
}

export async function loadAccounts(sql: Sql, env: Env): Promise<Account[]> {
  const rows = await sql`
    select a.id, a.channel_id, c.name as channel_name, a.platform, a.handle, a.account_name,
           o.account_id as has_cred, o.auth_flow, o.access_token_enc, o.refresh_token_enc,
           o.access_expires_at, o.refresh_expires_at, o.scopes, o.extra, o.last_refreshed_at,
           o.client_id, o.client_secret_enc
      from lc_metrics.social_accounts a
      join lc_metrics.channels c on c.id = a.channel_id
      left join lc_metrics.oauth_credentials o on o.account_id = a.id
     where a.enabled
     order by c.sort_order, a.platform`;
  const out: Account[] = [];
  for (const r of rows) {
    let credential: Credential | null = null;
    if (r.has_cred) {
      credential = {
        authFlow: r.auth_flow,
        accessToken: await decryptSecret(r.access_token_enc, env.TOKEN_ENCRYPTION_KEY),
        refreshToken: await decryptSecret(r.refresh_token_enc, env.TOKEN_ENCRYPTION_KEY),
        accessExpiresAt: r.access_expires_at ? new Date(r.access_expires_at).toISOString() : null,
        refreshExpiresAt: r.refresh_expires_at ? new Date(r.refresh_expires_at).toISOString() : null,
        scopes: r.scopes ?? [],
        clientId: r.client_id ?? null,
        clientSecret: await decryptSecret(r.client_secret_enc, env.TOKEN_ENCRYPTION_KEY),
        extra: r.extra ?? {},
        lastRefreshedAt: r.last_refreshed_at ? new Date(r.last_refreshed_at).toISOString() : null,
        dirty: false,
      };
    }
    out.push({
      id: r.id, channelId: r.channel_id, channelName: r.channel_name, platform: r.platform,
      handle: r.handle, accountName: r.account_name, credential,
    });
  }
  return out;
}

export async function saveCredential(sql: Sql, env: Env, accountId: string, cred: Credential) {
  const k = env.TOKEN_ENCRYPTION_KEY;
  await sql`
    insert into lc_metrics.oauth_credentials
      (account_id, auth_flow, access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at,
       client_id, client_secret_enc, scopes, extra, last_refreshed_at, updated_at)
    values (${accountId}, ${cred.authFlow}, ${await encryptSecret(cred.accessToken, k)},
            ${await encryptSecret(cred.refreshToken, k)}, ${cred.accessExpiresAt}, ${cred.refreshExpiresAt},
            ${cred.clientId}, ${await encryptSecret(cred.clientSecret, k)},
            ${cred.scopes}, ${sql.json(cred.extra ?? {})}, ${cred.lastRefreshedAt}, now())
    on conflict (account_id) do update set
      auth_flow = excluded.auth_flow, access_token_enc = excluded.access_token_enc,
      refresh_token_enc = excluded.refresh_token_enc, access_expires_at = excluded.access_expires_at,
      refresh_expires_at = excluded.refresh_expires_at, client_id = excluded.client_id,
      client_secret_enc = excluded.client_secret_enc, scopes = excluded.scopes, extra = excluded.extra,
      last_refreshed_at = excluded.last_refreshed_at, updated_at = now()`;
}

async function persistSuccess(sql: Sql, runId: string, account: Account, r: CollectResult, at: Date) {
  await sql.begin(async (tx: Sql) => {
    await tx`
      insert into lc_metrics.metric_snapshots (run_id, account_id, collected_at, followers, views, likes, comments, shares, posts)
      values (${runId}, ${account.id}, ${at}, ${r.followers}, ${r.views}, ${r.likes}, ${r.comments}, ${r.shares}, ${r.posts})`;
    if (r.contents.length) {
      const rows = r.contents.map((c) => ({
        account_id: account.id, external_id: c.externalId, title: c.title, url: c.url,
        published_at: c.publishedAt, views: c.views, likes: c.likes, comments: c.comments, shares: c.shares,
        updated_at: at,
      }));
      await tx`
        insert into lc_metrics.content_metrics ${tx(rows, 'account_id', 'external_id', 'title', 'url', 'published_at',
          'views', 'likes', 'comments', 'shares', 'updated_at')}
        on conflict (account_id, external_id) do update set
          title = excluded.title, url = excluded.url, published_at = excluded.published_at, views = excluded.views,
          likes = excluded.likes, comments = excluded.comments, shares = excluded.shares, updated_at = excluded.updated_at`;
    }
    // Remove o que sumiu da conta (vídeo apagado/privado)
    await tx`delete from lc_metrics.content_metrics where account_id = ${account.id} and updated_at < ${at}`;
    await tx`
      update lc_metrics.social_accounts set
        status = 'online', handle = coalesce(${r.handle}, handle), account_name = coalesce(${r.accountName}, account_name),
        external_id = ${r.externalId}, last_attempt_at = ${at}, last_success_at = ${at},
        last_error = ${r.note ? r.note : null}, last_error_at = null, consecutive_failures = 0, updated_at = now()
      where id = ${account.id}`;
  });
}

async function persistFailure(sql: Sql, runId: string, account: Account, stage: string, err: unknown, at: Date) {
  const e = err instanceof ApiError ? err : null;
  const kind = e?.kind ?? 'api';
  const message = redact(err instanceof Error ? err.message : String(err));
  const status = kind === 'auth' ? 'reconnect_required' : kind === 'rate_limit' ? 'rate_limited' : 'error';
  await sql`
    insert into lc_metrics.sync_errors (run_id, account_id, channel_id, platform, stage, kind, http_status, message, occurred_at)
    values (${runId}, ${account.id}, ${account.channelId}, ${account.platform}, ${stage}, ${kind}, ${e?.httpStatus ?? null}, ${message}, ${at})`;
  await sql`
    update lc_metrics.social_accounts set status = ${status}, last_attempt_at = ${at}, last_error = ${message},
      last_error_at = ${at}, consecutive_failures = consecutive_failures + 1, updated_at = now()
    where id = ${account.id}`;
  return { kind, message };
}

export async function syncAccount(deps: SyncDeps, runId: string, account: Account): Promise<AccountOutcome> {
  const now = deps.now ?? (() => new Date());
  const adapter = (deps.adapters ?? ADAPTERS)[account.platform];
  const base = { channelId: account.channelId, channelName: account.channelName, platform: account.platform };
  const cred = account.credential;

  if (!cred) {
    await deps.sql`update lc_metrics.social_accounts set status = 'not_configured', last_attempt_at = ${now()} where id = ${account.id}`;
    return { ...base, status: 'skipped', message: 'Sem token importado.' };
  }

  let stage = 'token_refresh';
  let refreshed = false;
  try {
    try {
      refreshed = await adapter.ensureFresh(cred, deps.env, deps.fetch, now());
    } catch (err) {
      // Renovação falhou: se o token atual ainda vale, registra o aviso e segue com ele; senão, propaga.
      const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : null;
      const stillValid = !!cred.accessToken && (exp === null || exp > now().getTime());
      if (!stillValid) throw err;
      const e = err instanceof ApiError ? err : null;
      await deps.sql`
        insert into lc_metrics.sync_errors (run_id, account_id, channel_id, platform, stage, kind, http_status, message)
        values (${runId}, ${account.id}, ${account.channelId}, ${account.platform}, 'token_refresh',
                ${e?.kind ?? 'api'}, ${e?.httpStatus ?? null},
                ${'Aviso (coleta seguiu com o token atual): ' + redact(err instanceof Error ? err.message : String(err))})`;
    }
    stage = 'fetch';
    let result: CollectResult;
    const collectOnce = async () => {
      try {
        return await adapter.collect(account, cred, deps.env, deps.fetch);
      } catch (err) {
        if (!isTransient(err)) throw err;
        await new Promise((r) => setTimeout(r, deps.retryDelayMs ?? 5000));
        return await adapter.collect(account, cred, deps.env, deps.fetch);
      }
    };
    try {
      result = await collectOnce();
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'auth' && !refreshed) {
        stage = 'token_refresh';
        if (!(await adapter.forceRefresh(cred, deps.env, deps.fetch, now()))) throw err;
        refreshed = true;
        stage = 'fetch';
        result = await adapter.collect(account, cred, deps.env, deps.fetch);
      } else {
        throw err;
      }
    }
    stage = 'persist';
    await persistSuccess(deps.sql, runId, account, result, now());
    return { ...base, status: 'ok', refreshed };
  } catch (err) {
    const { kind, message } = await persistFailure(deps.sql, runId, account, stage, err, now());
    return { ...base, status: 'error', stage, kind, message, refreshed };
  } finally {
    if (cred.dirty) {
      try { await saveCredential(deps.sql, deps.env, account.id, cred); cred.dirty = false; }
      catch (err) { console.error(JSON.stringify({ event: 'credential_save_failed', account: account.id, error: redact(String(err)) })); }
    }
  }
}

export async function runSync(deps: SyncDeps, runId: string) {
  const now = deps.now ?? (() => new Date());
  const t0 = Date.now();
  let accounts: Account[] = [];
  let outcomes: AccountOutcome[] = [];
  try {
    accounts = await loadAccounts(deps.sql, deps.env);
    const settled = await Promise.allSettled(accounts.map((a) => syncAccount(deps, runId, a)));
    outcomes = settled.map((s, i) => s.status === 'fulfilled' ? s.value : {
      channelId: accounts[i].channelId, channelName: accounts[i].channelName, platform: accounts[i].platform,
      status: 'error' as const, stage: 'persist', message: redact(String((s as PromiseRejectedResult).reason)),
    });
  } finally {
    const ok = outcomes.filter((o) => o.status === 'ok').length;
    const errors = outcomes.filter((o) => o.status === 'error').length;
    const skipped = outcomes.filter((o) => o.status === 'skipped').length;
    const status = outcomes.length === 0 ? 'error' : errors === 0 && ok > 0 ? 'success' : ok > 0 ? 'partial' : 'error';
    await deps.sql`
      update lc_metrics.sync_runs set status = ${status}, finished_at = ${now()}, ok_count = ${ok},
        error_count = ${errors}, skipped_count = ${skipped}, duration_ms = ${Date.now() - t0}
      where id = ${runId}`;
  }
  const payload = await storeDashboardPayload(deps.sql, now());
  return { outcomes, payload };
}
