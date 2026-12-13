// Instagram (conta Profissional) — Facebook Login for Business (graph.facebook.com), o mesmo fluxo
// do meta_callback.html, ou Instagram Login (graph.instagram.com).
// Views por publicação vêm de insights (metric=views) pedidos em UMA chamada via field expansion,
// para economizar o limite de ~200 chamadas/hora por usuário da Meta.
import { ApiError, mapLimit, requestJson } from '../http.ts';
import type { Account, CollectResult, ContentItem, Credential, Env, FetchFn, PlatformAdapter } from '../types.ts';

const REFRESH_BEFORE_MS = 10 * 24 * 3600_000; // renova quando faltam < 10 dias
const MEDIA_LIMIT = 50;
const PER_MEDIA_FALLBACK = 25;

// Host e versão vêm do instagram_token.json do PC (graph_host / api_version), como no coletor local.
const version = (cred: Credential, env: Env) => String(cred.extra.api_version || env.GRAPH_API_VERSION || 'v22.0');
function base(cred: Credential, env: Env): string {
  const host = cred.extra.graph_host
    ? String(cred.extra.graph_host)
    : cred.authFlow === 'instagram_login' ? 'graph.instagram.com' : 'graph.facebook.com';
  return `https://${host}/${version(cred, env)}`;
}
const WEEK = 7 * 24 * 3600_000;
const tok = (cred: Credential) => `access_token=${encodeURIComponent(cred.accessToken || '')}`;
const strip = (h: string | null | undefined) => String(h || '').replace(/^@/, '').toLowerCase();

async function refreshMeta(cred: Credential, env: Env, f: FetchFn, now: Date, force: boolean): Promise<boolean> {
  if (!cred.accessToken) return false;
  const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : null;
  if (exp === null) {
    // Validade desconhecida (o arquivo do PC não guarda). Instagram Login: renova 1x/semana.
    // Facebook Login: pergunta à Meta uma vez quando o token vence (0 = não vence).
    if (cred.authFlow === 'instagram_login') {
      if (cred.lastRefreshedAt && now.getTime() - Date.parse(cred.lastRefreshedAt) < WEEK) return false;
      const tried = cred.extra.refresh_attempted_at ? Date.parse(String(cred.extra.refresh_attempted_at)) : 0;
      if (!force && now.getTime() - tried < 24 * 3600_000) return false;
      cred.extra.refresh_attempted_at = now.toISOString();
      cred.dirty = true;
    } else {
      if (cred.extra.expiry_checked_at) return false;
      const dbg = await requestJson(f, 'instagram',
        `https://graph.facebook.com/${version(cred, env)}/debug_token?input_token=${encodeURIComponent(cred.accessToken)}&${tok(cred)}`)
        .catch(() => null);
      cred.extra.expiry_checked_at = now.toISOString();
      const e = Number(dbg?.data?.expires_at || 0);
      if (e > 0) cred.accessExpiresAt = new Date(e * 1000).toISOString();
      cred.dirty = true;
      if (!cred.accessExpiresAt) return false;
      return refreshMeta(cred, env, f, now, force);
    }
  }
  if (exp !== null && !force && exp - now.getTime() > REFRESH_BEFORE_MS) return false;
  // Meta só renova uma vez por dia; evita martelar a cada 30 min.
  if (cred.lastRefreshedAt && now.getTime() - Date.parse(cred.lastRefreshedAt) < 20 * 3600_000) return false;
  if (exp !== null && exp <= now.getTime()) return false; // já expirou: não há como renovar, precisa reconectar

  let body: any;
  if (cred.authFlow === 'instagram_login') {
    body = await requestJson(f, 'instagram',
      `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&${tok(cred)}`);
  } else {
    const appId = cred.clientId || env.META_APP_ID;
    const appSecret = cred.clientSecret || env.META_APP_SECRET;
    if (!appId || !appSecret) {
      throw new ApiError('instagram', 'config', 'META_APP_ID/META_APP_SECRET não configurados nos secrets.');
    }
    body = await requestJson(f, 'instagram',
      `https://graph.facebook.com/${version(cred, env)}/oauth/access_token?grant_type=fb_exchange_token` +
      `&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}` +
      `&fb_exchange_token=${encodeURIComponent(cred.accessToken)}`);
  }
  if (!body.access_token) return false;
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 5184000) * 1000).toISOString();
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}

async function resolveIgUserId(account: Account, cred: Credential, env: Env, f: FetchFn): Promise<string> {
  if (cred.extra.ig_user_id) return String(cred.extra.ig_user_id);
  if (cred.authFlow === 'instagram_login') return 'me';
  const pages = await requestJson(f, 'instagram',
    `${base(cred, env)}/me/accounts?fields=instagram_business_account{id,username}&limit=100&${tok(cred)}`);
  const igs = (pages.data ?? []).map((p: any) => p.instagram_business_account).filter(Boolean);
  const match = igs.find((ig: any) => strip(ig.username) === strip(account.handle)) ?? (igs.length === 1 ? igs[0] : null);
  if (!match) {
    throw new ApiError('instagram', 'config',
      `Conta ${account.handle} não encontrada entre as Páginas deste token (${igs.map((i: any) => '@' + i.username).join(', ') || 'nenhuma'}).`);
  }
  cred.extra.ig_user_id = match.id;
  cred.dirty = true;
  return match.id;
}

function viewsFromInsights(ins: any): number | null {
  const metric = (ins?.data ?? []).find((m: any) => m.name === 'views');
  if (!metric) return null;
  const v = metric.values?.[0]?.value ?? metric.total_value?.value;
  return v === undefined || v === null ? null : Number(v);
}

export const instagram: PlatformAdapter = {
  ensureFresh: (cred, env, f, now) => refreshMeta(cred, env, f, now, false),
  forceRefresh: (cred, env, f, now) => refreshMeta(cred, env, f, now, true),

  async collect(account: Account, cred: Credential, env: Env, f: FetchFn): Promise<CollectResult> {
    if (!cred.accessToken) throw new ApiError('instagram', 'auth', 'Sem access token da Meta.');
    const b = base(cred, env);
    const igId = await resolveIgUserId(account, cred, env, f);
    const profileFields = igId === 'me'
      ? 'user_id,username,name,followers_count,media_count'
      : 'id,username,name,followers_count,media_count';
    const prof = await requestJson(f, 'instagram', `${b}/${igId}?fields=${profileFields}&${tok(cred)}`);

    const mediaFields = 'id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink';
    let media: any[] = [];
    let insightsOk = true;
    try {
      const r = await requestJson(f, 'instagram',
        `${b}/${igId}/media?fields=${mediaFields},insights.metric(views)&limit=${MEDIA_LIMIT}&${tok(cred)}`);
      media = r.data ?? [];
    } catch (err) {
      if (err instanceof ApiError && err.kind === 'rate_limit') throw err;
      // Alguma mídia não aceita insights (ou falta a permissão): busca sem insights e tenta por mídia.
      const r = await requestJson(f, 'instagram', `${b}/${igId}/media?fields=${mediaFields}&limit=${MEDIA_LIMIT}&${tok(cred)}`);
      media = r.data ?? [];
      const settled = await mapLimit(media.slice(0, PER_MEDIA_FALLBACK), 4, (m: any) =>
        requestJson(f, 'instagram', `${b}/${m.id}/insights?metric=views&${tok(cred)}`));
      settled.forEach((s, i) => { if (s.status === 'fulfilled') media[i].insights = s.value; });
      insightsOk = settled.some((s) => s.status === 'fulfilled');
    }

    const contents: ContentItem[] = media.map((m) => ({
      externalId: m.id,
      title: String(m.caption || 'Reel Instagram').split(/\r?\n/)[0].trim().slice(0, 90),
      url: m.permalink ?? null,
      publishedAt: m.timestamp ?? null,
      views: viewsFromInsights(m.insights),
      likes: Number(m.like_count ?? 0),
      comments: Number(m.comments_count ?? 0),
      shares: null,
    }));
    const withViews = contents.filter((c) => c.views !== null);
    const handle = prof.username ? '@' + prof.username : account.handle;
    return {
      externalId: String(prof.id ?? prof.user_id ?? igId),
      accountName: prof.name || account.accountName,
      handle,
      followers: Number(prof.followers_count ?? 0),
      views: withViews.length ? withViews.reduce((a, c) => a + (c.views ?? 0), 0) : null,
      likes: contents.reduce((a, c) => a + c.likes, 0),
      comments: contents.reduce((a, c) => a + c.comments, 0),
      shares: null,
      posts: Number(prof.media_count ?? contents.length),
      contents,
      note: insightsOk && withViews.length ? '' : 'Views indisponíveis: falta a permissão instagram_manage_insights.',
    };
  },
};
