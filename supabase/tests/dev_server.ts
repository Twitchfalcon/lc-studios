// Prévia local do dashboard contra um "Supabase" de teste: o RPC e a Edge Function sync-metrics
// rodam o código real contra o Postgres local; só as APIs das redes são simuladas.
//   deno run -A supabase/tests/dev_server.ts   →  http://localhost:8787
// deno-lint-ignore-file no-explicit-any
import postgres from 'npm:postgres@3.4.5';
import { createAdminHandler } from '../functions/accounts-admin/handler.ts';
import { createHandler } from '../functions/sync-metrics/handler.ts';
import { mockFetch, newState } from './mock_apis.ts';

const ROOT = new URL('../../', import.meta.url).pathname;
const PORT = Number(Deno.env.get('PORT') || 8787);
const DB = { host: '/tmp', port: Number(Deno.env.get('PGPORT') || 54329), database: 'lc_test', username: 'postgres' };
const connect = () => postgres({ ...DB, max: 3, prepare: false, onnotice: () => {}, connection: { search_path: 'lc_metrics,public' } });
const ADMIN = '11111111-1111-1111-1111-111111111111';
const env = {
  TOKEN_ENCRYPTION_KEY: 'teste-chave-de-criptografia-com-mais-de-32-chars',
  YOUTUBE_CLIENT_ID: 'a', YOUTUBE_CLIENT_SECRET: 'b', META_APP_ID: 'c', META_APP_SECRET: 'd', TIKTOK_CLIENT_KEY: 'e', TIKTOK_CLIENT_SECRET: 'f',
};
const state = newState();
const verifyUser = async (t: string) => (t === 'jwt-admin' ? { id: ADMIN } : null);
const origin = `http://localhost:${PORT}`;
const sync = createHandler({ connect, env, fetch: mockFetch(state), verifyUser, allowedOrigins: [origin] });

// Estado inicial: tokens importados + 1 rodada do Cron ok + 1 rodada com falha no Instagram do Fatos em Papel
{
  const p = await new Deno.Command('bash', { args: [ROOT + 'supabase/tests/reset_db.sh'], stdout: 'null' }).output();
  if (!p.success) throw new Error('reset_db falhou');
  const sql = connect();
  await sql`insert into auth.users (id, email) values (${ADMIN}, 'dono@lcstudios')`;
  await sql`insert into lc_metrics.app_admins (user_id) values (${ADMIN})`;
  const now = Date.now();
  const accounts: any[] = [];
  for (const ch of ['linhas-de-fronteira', 'fatos-em-papel', 'fatosnalousa']) {
    accounts.push({ channel_id: ch, platform: 'youtube', auth_flow: 'google_oauth', access_token: `yt-access-${ch}-v1`, refresh_token: `yt-refresh-${ch}`, access_expires_at: new Date(now - 1000).toISOString() });
    accounts.push({ channel_id: ch, platform: 'instagram', auth_flow: 'facebook_login', access_token: `EAA-ig-${ch}-v1`, access_expires_at: new Date(now + 50 * 86400_000).toISOString() });
    accounts.push({ channel_id: ch, platform: 'tiktok', auth_flow: 'tiktok_oauth', client_id: `ttapp-${ch}`, client_secret: 's', access_token: `tt-access-${ch}-v1`, refresh_token: `tt-refresh-${ch}`, expires_in: -1 });
  }
  await createAdminHandler({ connect, env, verifyUser })(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer jwt-admin' }, body: JSON.stringify({ accounts }) }));
  const [{ decrypted_secret: secret }] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_cron_secret'`;
  const cron = () => sync(new Request('http://x', { method: 'POST', headers: { 'x-cron-secret': secret }, body: '{}' }));
  await cron();
  await sql`update sync_runs set started_at = started_at - interval '30 minutes', finished_at = finished_at - interval '30 minutes'`;
  await sql`update metric_snapshots set collected_at = collected_at - interval '30 minutes'`;
  state.failures['instagram:fatos-em-papel'] = { status: 500, body: { error: { message: 'An unexpected error has occurred. Please retry your request later.', code: 2 } } };
  await cron();
  delete state.failures['instagram:fatos-em-papel'];
  await sql.end();
  console.log('estado inicial pronto');
}

const MIME: Record<string, string> = { html: 'text/html; charset=utf-8', json: 'application/json', png: 'image/png', js: 'text/javascript', css: 'text/css' };

Deno.serve({ port: PORT }, async (req) => {
  const url = new URL(req.url);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
  if (url.pathname === '/rest/v1/rpc/get_social_dashboard') {
    if (!req.headers.get('apikey')) return new Response('{"message":"No API key"}', { status: 401 });
    const sql = connect();
    try { const [{ d }] = await sql`select public.get_social_dashboard() as d`; return Response.json(d); } finally { await sql.end(); }
  }
  if (url.pathname === '/functions/v1/sync-metrics') return sync(req);
  if (url.pathname === '/functions/v1/accounts-admin') return createAdminHandler({ connect, env, verifyUser })(req);
  if (url.pathname === '/auth/v1/token') {
    const b = await req.json().catch(() => ({}));
    if (b.password !== 'senha-certa') return Response.json({ error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' }, { status: 400 });
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return Response.json({ access_token: 'jwt-admin', token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'rt',
      user: { id: ADMIN, aud: 'authenticated', role: 'authenticated', email: b.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
  }
  if (url.pathname === '/__supabase.js') {
    return new Response(await Deno.readFile('/tmp/denoinst/node_modules/@supabase/supabase-js/dist/umd/supabase.js'), { headers: { 'Content-Type': MIME.js } });
  }
  const path = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  try {
    let data: Uint8Array | string = await Deno.readFile(ROOT + path.slice(1));
    if (path === '/index.html') {
      data = new TextDecoder().decode(data)
        .replace("url: '',            //", `url: '${origin}', //`)
        .replace("publishableKey: '', //", "publishableKey: 'sb_publishable_teste', //");
    }
    return new Response(data as BodyInit, { headers: { 'Content-Type': MIME[path.split('.').pop() || ''] || 'application/octet-stream' } });
  } catch {
    return new Response('not found', { status: 404 });
  }
});
