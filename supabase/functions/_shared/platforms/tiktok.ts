// TikTok Display API v2 — mesmas rotas do lc-studios-analytics-worker (user/info + video/list),
// com paginação e renovação automática (access token dura 24 h; refresh token ~365 dias).
import { ApiError, requestJson } from '../http.ts';
import type { Account, CollectResult, ContentItem, Credential, Env, FetchFn, PlatformAdapter } from '../types.ts';

const API = 'https://open.tiktokapis.com/v2';
const MAX_PAGES = 5; // até 100 vídeos

async function refreshTikTok(cred: Credential, env: Env, f: FetchFn, now: Date): Promise<boolean> {
  if (!cred.refreshToken) return false;
  if (cred.refreshExpiresAt && Date.parse(cred.refreshExpiresAt) <= now.getTime()) return false;
  const clientKey = cred.clientId || env.TIKTOK_CLIENT_KEY;
  const clientSecret = cred.clientSecret || env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) {
    throw new ApiError('tiktok', 'config', 'Faltam client_key/client_secret do app TikTok desta conta.');
  }
  const body = await requestJson(f, 'tiktok', `${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: clientKey, client_secret: clientSecret,
      grant_type: 'refresh_token', refresh_token: cred.refreshToken,
    }),
  });
  if (!body.access_token) throw new ApiError('tiktok', 'auth', 'TikTok não devolveu um novo access token.');
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 86400) * 1000).toISOString();
  if (body.refresh_token) cred.refreshToken = body.refresh_token; // o TikTok pode rotacionar
  if (body.refresh_expires_in) {
    cred.refreshExpiresAt = new Date(now.getTime() + Number(body.refresh_expires_in) * 1000).toISOString();
  }
  if (body.scope) cred.scopes = String(body.scope).split(',');
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}

export const tiktok: PlatformAdapter = {
  async ensureFresh(cred, env, f, now) {
    const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : 0;
    if (cred.accessToken && exp - now.getTime() > 60 * 60_000) return false;
    return refreshTikTok(cred, env, f, now);
  },
  forceRefresh: refreshTikTok,

  async collect(account: Account, cred: Credential, _env: Env, f: FetchFn): Promise<CollectResult> {
    if (!cred.accessToken) throw new ApiError('tiktok', 'auth', 'Sem access token do TikTok.');
    const headers = { Authorization: `Bearer ${cred.accessToken}` };
    const info = await requestJson(f, 'tiktok',
      `${API}/user/info/?fields=open_id,display_name,avatar_url,follower_count,likes_count,video_count`, { headers });
    const user = info.data?.user;
    if (!user?.open_id) throw new ApiError('tiktok', 'api', 'Perfil do TikTok não retornado pela Display API.');

    const contents: ContentItem[] = [];
    let cursor: number | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await requestJson(f, 'tiktok',
        `${API}/video/list/?fields=id,title,video_description,create_time,view_count,like_count,comment_count,share_count,share_url`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(cursor ? { max_count: 20, cursor } : { max_count: 20 }),
        });
      for (const v of r.data?.videos ?? []) {
        contents.push({
          externalId: String(v.id),
          title: String(v.title || v.video_description || 'Vídeo TikTok').replace(/\s+/g, ' ').slice(0, 90),
          url: v.share_url ? String(v.share_url).split('?')[0] : null,
          publishedAt: v.create_time ? new Date(Number(v.create_time) * 1000).toISOString() : null,
          views: Number(v.view_count ?? 0),
          likes: Number(v.like_count ?? 0),
          comments: Number(v.comment_count ?? 0),
          shares: Number(v.share_count ?? 0),
        });
      }
      if (!r.data?.has_more || !r.data?.cursor) break;
      cursor = r.data.cursor;
    }

    const sum = (k: 'likes' | 'comments' | 'shares') => contents.reduce((a, c) => a + Number(c[k] ?? 0), 0);
    const fromUrl = contents.map((c) => c.url?.match(/\/@([^/?]+)/)?.[1]).find(Boolean);
    return {
      externalId: user.open_id,
      accountName: user.display_name || account.accountName,
      handle: fromUrl ? '@' + fromUrl : account.handle,
      followers: Number(user.follower_count ?? 0),
      views: contents.reduce((a, c) => a + (c.views ?? 0), 0),
      likes: user.likes_count !== undefined ? Number(user.likes_count) : sum('likes'),
      comments: sum('comments'),
      shares: sum('shares'),
      posts: Number(user.video_count ?? contents.length),
      contents,
    };
  },
};
