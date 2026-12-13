// YouTube Data API v3 — mesmas chamadas do lc-studios-analytics-worker (channels → uploads → videos),
// agora paginando todos os uploads para que curtidas/comentários somem o canal inteiro.
// Custo de cota por canal: ~3 unidades/execução (limite diário padrão: 10.000).
import { ApiError, requestJson } from '../http.ts';
import type { Account, CollectResult, ContentItem, Credential, Env, FetchFn, PlatformAdapter } from '../types.ts';

const API = 'https://www.googleapis.com/youtube/v3';
const MAX_UPLOAD_PAGES = 20; // até 1.000 vídeos (igual ao coletor do PC)

function authParts(cred: Credential, env: Env): { qs: string; headers: HeadersInit } {
  if (cred.authFlow === 'youtube_api_key') {
    const key = (cred.extra.api_key as string) || env.YOUTUBE_API_KEY;
    if (!key) throw new ApiError('youtube', 'config', 'YOUTUBE_API_KEY não configurada nos secrets.');
    return { qs: `key=${encodeURIComponent(key)}`, headers: {} };
  }
  if (!cred.accessToken) throw new ApiError('youtube', 'auth', 'Sem access token do Google.');
  return { qs: '', headers: { Authorization: `Bearer ${cred.accessToken}` } };
}

async function refreshGoogle(cred: Credential, env: Env, f: FetchFn, now: Date): Promise<boolean> {
  if (cred.authFlow !== 'google_oauth' || !cred.refreshToken) return false;
  const clientId = cred.clientId || env.YOUTUBE_CLIENT_ID;
  const clientSecret = cred.clientSecret || env.YOUTUBE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ApiError('youtube', 'config', 'YOUTUBE_CLIENT_ID/YOUTUBE_CLIENT_SECRET não configurados nos secrets.');
  }
  const body = await requestJson(f, 'youtube', 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret,
      refresh_token: cred.refreshToken, grant_type: 'refresh_token',
    }),
  });
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 3600) * 1000).toISOString();
  if (body.refresh_token) cred.refreshToken = body.refresh_token; // Google normalmente não rotaciona
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}

export const youtube: PlatformAdapter = {
  async ensureFresh(cred, env, f, now) {
    if (cred.authFlow !== 'google_oauth') return false;
    const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : 0;
    if (cred.accessToken && exp - now.getTime() > 5 * 60_000) return false;
    return refreshGoogle(cred, env, f, now);
  },
  forceRefresh: refreshGoogle,

  async collect(account: Account, cred: Credential, env: Env, f: FetchFn): Promise<CollectResult> {
    const { qs, headers } = authParts(cred, env);
    const sel = cred.authFlow === 'youtube_api_key'
      ? `id=${encodeURIComponent(String(cred.extra.channel_id || ''))}`
      : 'mine=true';
    if (cred.authFlow === 'youtube_api_key' && !cred.extra.channel_id) {
      throw new ApiError('youtube', 'config', 'channel_id ausente para o modo chave de API.');
    }
    const ch = await requestJson(f, 'youtube', `${API}/channels?part=snippet,statistics,contentDetails&${sel}${qs ? '&' + qs : ''}`, { headers });
    const item = ch.items?.[0];
    if (!item) throw new ApiError('youtube', 'api', 'Nenhum canal do YouTube retornado para esta credencial.');

    const ids: string[] = [];
    const uploads = item.contentDetails?.relatedPlaylists?.uploads;
    if (uploads) {
      let pageToken = '';
      for (let page = 0; page < MAX_UPLOAD_PAGES; page++) {
        const pl = await requestJson(f, 'youtube',
          `${API}/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(uploads)}` +
          (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '') + (qs ? '&' + qs : ''), { headers });
        for (const it of pl.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
        pageToken = pl.nextPageToken || '';
        if (!pageToken) break;
      }
    }

    const contents: ContentItem[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const vids = await requestJson(f, 'youtube',
        `${API}/videos?part=snippet,statistics,status&id=${encodeURIComponent(chunk.join(','))}${qs ? '&' + qs : ''}`, { headers });
      for (const v of vids.items ?? []) {
        // Igual ao PC: privados/não listados (ex.: uploads duplicados) não entram no painel
        if (v.status?.privacyStatus && v.status.privacyStatus !== 'public') continue;
        contents.push({
          externalId: v.id,
          title: v.snippet?.title || 'Sem título',
          url: `https://www.youtube.com/watch?v=${v.id}`,
          publishedAt: v.snippet?.publishedAt || null,
          views: Number(v.statistics?.viewCount ?? 0),
          likes: Number(v.statistics?.likeCount ?? 0),
          comments: Number(v.statistics?.commentCount ?? 0),
          shares: null,
        });
      }
    }

    if (!cred.extra.channel_id && item.id) { cred.extra.channel_id = item.id; cred.dirty = true; }
    const sum = (k: 'likes' | 'comments') => contents.reduce((a, c) => a + c[k], 0);
    return {
      externalId: item.id,
      accountName: item.snippet?.title ?? account.accountName,
      handle: item.snippet?.customUrl ?? account.handle,
      followers: Number(item.statistics?.subscriberCount ?? 0),
      // O viewCount do canal só atualiza ~1x/dia; a soma dos vídeos é mais recente (mesma regra do PC).
      views: Math.max(Number(item.statistics?.viewCount ?? 0), contents.reduce((a, c) => a + (c.views ?? 0), 0)),
      likes: sum('likes'),
      comments: sum('comments'),
      shares: null,
      posts: uploads ? contents.length : Number(item.statistics?.videoCount ?? 0),
      contents,
    };
  },
};
