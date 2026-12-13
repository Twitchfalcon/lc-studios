// Testes ponta a ponta: handlers reais das Edge Functions + Postgres real (migrações aplicadas),
// só as APIs das redes são simuladas. Nenhum serviço do PC é usado.
//   PGPORT=54329 deno test -A supabase/tests/sync.test.ts
// deno-lint-ignore-file no-explicit-any
import postgres from 'npm:postgres@3.4.5';
import { assert, assertEquals, assertMatch } from 'jsr:@std/assert@1';
import { createAdminHandler } from '../functions/accounts-admin/handler.ts';
import { createHandler } from '../functions/sync-metrics/handler.ts';
import { decryptSecret } from '../functions/_shared/crypto.ts';
import type { Env } from '../functions/_shared/types.ts';
import { CHANNELS, mockFetch, newState, type MockState } from './mock_apis.ts';

const DB = { host: Deno.env.get('PGHOST') || '/tmp', port: Number(Deno.env.get('PGPORT') || 54329), database: 'lc_test', username: 'postgres' };
const ADMIN = '11111111-1111-1111-1111-111111111111';
const OTHER = '22222222-2222-2222-2222-222222222222';
const ORIGIN = 'https://twitchfalcon.github.io';
const env: Env = {
  TOKEN_ENCRYPTION_KEY: 'teste-chave-de-criptografia-com-mais-de-32-chars',
  YOUTUBE_CLIENT_ID: 'yt-client', YOUTUBE_CLIENT_SECRET: 'yt-secret',
  META_APP_ID: 'meta-app', META_APP_SECRET: 'meta-secret',
  TIKTOK_CLIENT_KEY: 'tt-key', TIKTOK_CLIENT_SECRET: 'tt-secret',
};
const connect = () => postgres({ ...DB, max: 3, prepare: false, onnotice: () => {}, connection: { search_path: 'lc_metrics,public' } });
const verifyUser = async (t: string) => t === 'jwt-admin' ? { id: ADMIN } : t === 'jwt-other' ? { id: OTHER } : null;
const ALLOWED_HOSTS = ['oauth2.googleapis.com', 'www.googleapis.com', 'graph.facebook.com', 'graph.instagram.com', 'open.tiktokapis.com'];

async function resetDb() {
  const p = await new Deno.Command('bash', { args: [new URL('./reset_db.sh', import.meta.url).pathname], stdout: 'null', stderr: 'piped' }).output();
  if (!p.success) throw new Error(new TextDecoder().decode(p.stderr));
  const sql = connect();
  await sql`insert into auth.users (id, email) values (${ADMIN}, 'dono@lcstudios'), (${OTHER}, 'outro@x')`;
  await sql`insert into lc_metrics.app_admins (user_id) values (${ADMIN})`;
  await sql.end();
}

function importBody(now = Date.now()) {
  const accounts: any[] = [];
  for (const ch of CHANNELS) {
    // YouTube com access token vencido -> precisa renovar antes de coletar
    accounts.push({ channel_id: ch, platform: 'youtube', auth_flow: 'google_oauth',
      access_token: `yt-access-${ch}-v1`, refresh_token: `yt-refresh-${ch}`, access_expires_at: new Date(now - 60_000).toISOString() });
    // Instagram: só Fatos na Lousa está perto de vencer (5 dias) -> renova via fb_exchange_token
    accounts.push({ channel_id: ch, platform: 'instagram', auth_flow: 'facebook_login',
      access_token: `EAA-ig-${ch}-v1`, access_expires_at: new Date(now + (ch === 'fatosnalousa' ? 5 : 50) * 86400_000).toISOString() });
    // TikTok com access token vencido -> renova e rotaciona o refresh token
    accounts.push({ channel_id: ch, platform: 'tiktok', auth_flow: 'tiktok_oauth', client_id: `ttapp-${ch}`, client_secret: `ttsecret-${ch}`,
      access_token: `tt-access-${ch}-v1`, refresh_token: `tt-refresh-${ch}`, expires_in: -10, refresh_expires_in: 31536000 });
  }
  return { accounts };
}

const req = (body: any, headers: Record<string, string> = {}) =>
  new Request('http://edge/sync-metrics', { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

async function cronSecret() {
  const sql = connect();
  const [r] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_cron_secret'`;
  await sql.end();
  return r.decrypted_secret as string;
}

function handler(state: MockState, extra: Partial<Parameters<typeof createHandler>[0]> = {}) {
  return createHandler({ connect, env, fetch: mockFetch(state), verifyUser, allowedOrigins: [ORIGIN], retryDelayMs: 0, ...extra });
}

async function importTokens() {
  const admin = createAdminHandler({ connect, env, verifyUser });
  const res = await admin(new Request('http://edge/accounts-admin', {
    method: 'POST', headers: { Authorization: 'Bearer jwt-admin' }, body: JSON.stringify(importBody()) }));
  return { res, body: await res.json() };
}

Deno.test({ name: 'importação de tokens: só admin, tokens ficam criptografados', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  const admin = createAdminHandler({ connect, env, verifyUser });
  assertEquals((await admin(new Request('http://e', { method: 'POST', body: '{}' }))).status, 401);
  assertEquals((await admin(new Request('http://e', { method: 'POST', headers: { Authorization: 'Bearer jwt-other' }, body: '{}' }))).status, 403);
  const { res, body } = await importTokens();
  assertEquals(res.status, 200);
  assertEquals(body.results.filter((r: any) => r.ok).length, 9);

  const sql = connect();
  const rows = await sql`select access_token_enc, refresh_token_enc from lc_metrics.oauth_credentials`;
  assertEquals(rows.length, 9);
  for (const r of rows) {
    assertMatch(r.access_token_enc, /^v1:/);
    assert(!/yt-access|EAA|tt-access|ttsecret/.test(r.access_token_enc + (r.refresh_token_enc ?? '') + (r.client_secret_enc ?? '')), 'segredo em texto puro no banco');
  }
  const list = await (await admin(new Request('http://e', { headers: { Authorization: 'Bearer jwt-admin' } }))).text();
  assert(!/yt-access|EAA-ig|tt-access|tt-refresh|ttsecret/.test(list), 'GET não pode devolver tokens');
  await sql.end();
}});

Deno.test({ name: 'Cron: consulta as 9 contas, renova tokens e grava histórico', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  await importTokens();
  const state = newState();
  const h = handler(state);

  assertEquals((await h(req({ trigger: 'cron' }, { 'x-cron-secret': 'errado' }))).status, 401);

  const res = await h(req({ trigger: 'cron' }, { 'x-cron-secret': await cronSecret() }));
  const body = await res.json();
  assertEquals(res.status, 200);
  assertEquals(body.status, 'success');
  assertEquals(body.okCount, 9);
  assertEquals(body.errorCount, 0);

  // só APIs oficiais na nuvem: nada de 127.0.0.1, ntfy.sh ou PC
  for (const c of state.calls) assert(ALLOWED_HOSTS.includes(new URL(c.split(' ')[1]).host), `chamada inesperada: ${c}`);

  const d = body.dashboard;
  assertEquals(d.source, 'supabase');
  assertEquals(d.socialTotals.onlineApis, 9);
  const ldf = d.channels['linhas-de-fronteira'].social;
  assertEquals(ldf.platforms.youtube.status, 'online');
  assertEquals(ldf.platforms.youtube.followers, 19);
  assertEquals(ldf.platforms.youtube.views, 5894);          // max(canal, soma dos públicos)
  assertEquals(ldf.platforms.youtube.posts, 3);             // vídeo privado fica de fora
  assert(!ldf.platforms.youtube.topContent.some((v: any) => v.title === 'Duplicado privado'));
  assertEquals(ldf.platforms.tiktok.handle, '@ttlinhasdefronteira'); // tirado do share_url
  assert(!ldf.platforms.tiktok.topContent[0].url.includes('?'));
  assertEquals(ldf.platforms.youtube.likes, 10 + 11 + 12);
  assertEquals(ldf.platforms.youtube.topContent[0].views, 300); // ordenado por views
  assertEquals(ldf.platforms.instagram.views, 1000 + 1001);
  assertEquals(ldf.platforms.tiktok.posts, 2);
  assertEquals(ldf.platforms.tiktok.views, 300 + 301); // 2 páginas
  assertEquals(ldf.totals.onlineCount, 3);
  assertEquals(ldf.totals.followers, 19 + 50 + 15);
  assertMatch(ldf.collectedAt, /^\d\d\/\d\d\/\d{4} às \d\d:\d\d$/);
  assertEquals(d.sync.mode, 'supabase-cron');
  assertEquals(d.sync.lastRun.trigger, 'cron');

  const sql = connect();
  const creds = await sql`select a.channel_id, a.platform, o.* from lc_metrics.oauth_credentials o join social_accounts a on a.id = o.account_id`;
  // tabela homônima do app Analytics continua intacta
  const [legacy] = await sql`select handle, total_views from public.social_accounts`;
  assertEquals(legacy, { handle: '@analytics-app', total_views: '42' });
  for (const c of creds) {
    const at = await decryptSecret(c.access_token_enc, env.TOKEN_ENCRYPTION_KEY);
    const rt = await decryptSecret(c.refresh_token_enc, env.TOKEN_ENCRYPTION_KEY);
    if (c.platform === 'youtube') assertEquals(at, `yt-access-${c.channel_id}-v2`);
    if (c.platform === 'tiktok') {
      assertEquals(at, `tt-access-${c.channel_id}-v2`); assertMatch(rt!, /-rot\d+$/);
      assertEquals(c.client_id, `ttapp-${c.channel_id}`);
      assertEquals(await decryptSecret(c.client_secret_enc, env.TOKEN_ENCRYPTION_KEY), `ttsecret-${c.channel_id}`);
    }
    if (c.platform === 'instagram') {
      assertEquals(at, c.channel_id === 'fatosnalousa' ? `EAA-ig-${c.channel_id}-v2` : `EAA-ig-${c.channel_id}-v1`);
      assertEquals(c.extra.ig_user_id, `ig_${c.channel_id}`); // descoberto e guardado
    }
  }
  const [{ n }] = await sql`select count(*)::int as n from metric_snapshots`;
  assertEquals(n, 9);

  // segunda rodada: tokens já válidos -> nenhuma renovação nova, histórico acumula
  state.calls.length = 0;
  const rot = state.tiktokRotation;
  await sql`update sync_runs set started_at = started_at - interval '10 minutes'`;
  const r2 = await (await h(req({ trigger: 'cron' }, { 'x-cron-secret': await cronSecret() }))).json();
  assertEquals(r2.okCount, 9);
  assertEquals(state.tiktokRotation, rot);
  assert(!state.calls.some((c) => c.includes('oauth2.googleapis.com')), 'não devia renovar o Google de novo');
  const [{ n: n2 }] = await sql`select count(*)::int as n from metric_snapshots`;
  assertEquals(n2, 18);
  await sql.end();
}});

Deno.test({ name: 'falha de uma plataforma não interrompe as outras', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  await importTokens();
  const state = newState();
  const h = handler(state);
  const secret = await cronSecret();
  await (await h(req({}, { 'x-cron-secret': secret }))).json(); // 1ª rodada ok (gera dados anteriores)

  const sql = connect();
  await sql`update sync_runs set started_at = started_at - interval '10 minutes'`;
  state.failures['instagram:fatos-em-papel'] = { status: 500, body: { error: { message: 'An unexpected error has occurred.', code: 2 } } };
  state.failures['youtube:fatosnalousa'] = { status: 403, body: { error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } } };
  // TikTok do LDF: token revogado e refresh inválido
  await sql`update lc_metrics.oauth_credentials o set access_token_enc = null, refresh_token_enc = null, access_expires_at = now() - interval '1 day'
              from social_accounts a where a.id = o.account_id and a.channel_id = 'linhas-de-fronteira' and a.platform = 'tiktok'`;

  const body = await (await h(req({}, { 'x-cron-secret': secret }))).json();
  assertEquals(body.status, 'partial');
  assertEquals(body.okCount, 6);
  assertEquals(body.errorCount, 3);
  const d = body.dashboard;
  const ig = d.channels['fatos-em-papel'].social.platforms.instagram;
  assertEquals(ig.status, 'stale');               // mantém o último dado
  assertEquals(ig.followers, 50);
  assertMatch(ig.statusLabel, /^Falha na API · dados das \d\d:\d\d$/);
  assertMatch(d.channels['fatosnalousa'].social.platforms.youtube.statusLabel, /^Limite da API/);
  assertMatch(d.channels['linhas-de-fronteira'].social.platforms.tiktok.statusLabel, /^Reconectar/);
  assertEquals(d.channels['fatos-em-papel'].social.platforms.youtube.status, 'online');

  const errs = await sql`select platform, channel_id, stage, kind from sync_errors order by platform`;
  assertEquals(errs.map((e: any) => `${e.platform}:${e.channel_id}:${e.kind}`).sort(), [
    'instagram:fatos-em-papel:api', 'tiktok:linhas-de-fronteira:auth', 'youtube:fatosnalousa:rate_limit']);
  const [{ m }] = await sql`select string_agg(message, ' | ') as m from sync_errors`;
  assert(!/EAA-ig|yt-access|tt-access|tt-refresh|secret/.test(m), 'mensagem de erro vazou token: ' + m);
  const statuses = await sql`select channel_id, platform, status, consecutive_failures from social_accounts where status <> 'online'`;
  assertEquals(statuses.length, 3);
  const [{ s }] = await sql`select status as s from sync_runs order by started_at desc limit 1`;
  assertEquals(s, 'partial');
  await sql.end();
}});

Deno.test({ name: 'botão Atualizar: login, permissão e limite de frequência', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  await importTokens();
  const h = handler(newState());
  assertEquals((await h(req({}))).status, 401);
  assertEquals((await h(req({}, { Authorization: 'Bearer jwt-other' }))).status, 403);

  const first = await h(req({}, { Authorization: 'Bearer jwt-admin' }));
  assertEquals(first.status, 200);
  assertEquals(first.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const fb = await first.json();
  assertEquals(fb.okCount, 9);
  assertEquals(fb.dashboard.sync.lastRun.trigger, 'manual');

  const second = await h(req({}, { Authorization: 'Bearer jwt-admin' }));
  assertEquals(second.status, 429);
  const sb = await second.json();
  assertEquals(sb.code, 'cooldown');
  assert(Number(second.headers.get('Retry-After')) > 100);

  // limite por hora
  const sql = connect();
  await sql`update sync_runs set started_at = now() - interval '5 minutes'`;
  for (let i = 0; i < 5; i++) await sql`insert into sync_runs (trigger, status, started_at, finished_at) values ('manual', 'success', now() - interval '10 minutes', now())`;
  const third = await (await h(req({}, { Authorization: 'Bearer jwt-admin' }))).json();
  assertEquals(third.code, 'hourly_limit');

  // execução em andamento bloqueia Cron e botão
  await sql`delete from sync_runs`;
  await sql`insert into sync_runs (trigger, status) values ('cron', 'running')`;
  const busy = await (await h(req({}, { Authorization: 'Bearer jwt-admin' }))).json();
  assertEquals(busy.code, 'busy');
  const cronBusy = await (await h(req({}, { 'x-cron-secret': await cronSecret() }))).json();
  assertEquals(cronBusy.skipped, true);
  await sql.end();
}});

Deno.test({ name: 'Instagram: sem insights em lote, cai para insights por mídia', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  await importTokens();
  const state = newState();
  state.insightsExpansionFails = true;
  const body = await (await handler(state)(req({}, { 'x-cron-secret': await cronSecret() }))).json();
  assertEquals(body.okCount, 9);
  assertEquals(body.dashboard.channels['linhas-de-fronteira'].social.platforms.instagram.views, 777 * 2);
}});

Deno.test({ name: 'segurança: anon só lê o dashboard, nunca tabelas ou tokens', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  const sql = connect();
  const tryAs = async (q: string) => {
    try { await sql.begin(async (tx: any) => { await tx.unsafe('set local role anon'); await tx.unsafe(q); }); return 'ok'; }
    catch (e) { return String((e as Error).message); }
  };
  assertEquals(await tryAs('select public.get_social_dashboard()'), 'ok');
  for (const q of ['select * from lc_metrics.social_accounts', 'select * from lc_metrics.oauth_credentials',
                   'select * from lc_metrics.sync_errors', "select lc_metrics.begin_sync('manual')",
                   'insert into lc_metrics.metric_snapshots (account_id) values (gen_random_uuid())']) {
    assertMatch(await tryAs(q), /permission denied/, q);
  }
  await sql.end();
}});

Deno.test({ name: 'falha passageira ganha 2ª tentativa (como o _com_retry do PC)', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  await importTokens();
  const state = newState();
  let n = 0;
  const base = mockFetch(state);
  const flaky = (async (input: any, init?: any) => {
    const u = String(input);
    if (u.includes('open.tiktokapis.com/v2/user/info') && u.length && n++ === 0) {
      return new Response('{"error":{"code":"internal_error","message":"x"}}', { status: 503 });
    }
    return base(input, init);
  }) as typeof fetch;
  const h = createHandler({ connect, env, fetch: flaky, verifyUser, allowedOrigins: [ORIGIN], retryDelayMs: 0 });
  const body = await (await h(req({}, { 'x-cron-secret': await cronSecret() }))).json();
  assertEquals(body.okCount, 9);
  assertEquals(body.errorCount, 0);
}});

Deno.test({ name: 'sem TOKEN_ENCRYPTION_KEY: usa a chave gerada no Vault', sanitizeResources: false, sanitizeOps: false, async fn() {
  await resetDb();
  const env2 = { ...env, TOKEN_ENCRYPTION_KEY: '' };
  const admin = createAdminHandler({ connect, env: env2, verifyUser });
  const r = await (await admin(new Request('http://e', { method: 'POST', headers: { Authorization: 'Bearer jwt-admin' }, body: JSON.stringify(importBody()) }))).json();
  assertEquals(r.results.filter((x: any) => x.ok).length, 9);
  const h = createHandler({ connect, env: env2, fetch: mockFetch(newState()), verifyUser, allowedOrigins: [ORIGIN], retryDelayMs: 0 });
  const body = await (await h(req({}, { 'x-cron-secret': await cronSecret() }))).json();
  assertEquals(body.okCount, 9);
}});
