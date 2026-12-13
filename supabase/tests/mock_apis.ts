// Simula YouTube Data API, Meta Graph e TikTok Display API para os testes.
// deno-lint-ignore-file no-explicit-any
export const CHANNELS = ['linhas-de-fronteira', 'fatos-em-papel', 'fatosnalousa'] as const;
type Ch = typeof CHANNELS[number];

export interface MockState {
  calls: string[];
  failures: Partial<Record<string, { status: number; body: any }>>; // chave: `${plataforma}:${canal}`
  insightsExpansionFails: boolean;
  tiktokRotation: number;
}

export function newState(): MockState {
  return { calls: [], failures: {}, insightsExpansionFails: false, tiktokRotation: 0 };
}

const ok = (body: any) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const err = (status: number, body: any) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const chFromToken = (t: string) => CHANNELS.find((c) => t.includes(c)) as Ch | undefined;

const YT = {
  'linhas-de-fronteira': { id: 'UC_ldf', title: 'Linhas de Fronteira', url: '@linhasdefronteira', subs: 19, views: 5894, videos: 3 },
  'fatos-em-papel': { id: 'UC_fep', title: 'Fatos em Papel', url: '@fatosempapell', subs: 13, views: 6503, videos: 2 },
  'fatosnalousa': { id: 'UC_fnl', title: 'Fatos na Lousa', url: '@fatosnalousa', subs: 1, views: 4, videos: 1 },
};

export function mockFetch(state: MockState): typeof fetch {
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    state.calls.push(`${init.method || 'GET'} ${url.origin}${url.pathname}`);
    const auth = new Headers(init.headers).get('Authorization')?.replace('Bearer ', '') || '';
    const form = init.body instanceof URLSearchParams ? init.body : null;

    // ---------- Google OAuth ----------
    if (url.host === 'oauth2.googleapis.com') {
      const rt = form?.get('refresh_token') || '';
      const ch = chFromToken(rt);
      if (!ch || rt.includes('revoked')) return err(400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' });
      return ok({ access_token: `yt-access-${ch}-v2`, expires_in: 3599, token_type: 'Bearer' });
    }
    // ---------- YouTube ----------
    if (url.host === 'www.googleapis.com') {
      const ch = chFromToken(auth);
      const f = ch && state.failures[`youtube:${ch}`];
      if (f) return err(f.status, f.body);
      if (!ch || !auth.endsWith('-v2')) return err(401, { error: { code: 401, message: 'Invalid Credentials', errors: [{ reason: 'authError' }] } });
      const y = YT[ch];
      if (url.pathname.endsWith('/channels')) {
        return ok({ items: [{ id: y.id, snippet: { title: y.title, customUrl: y.url },
          statistics: { subscriberCount: String(y.subs), viewCount: String(y.views), videoCount: String(y.videos) },
          contentDetails: { relatedPlaylists: { uploads: 'UU' + y.id } } }] });
      }
      if (url.pathname.endsWith('/playlistItems')) {
        return ok({ items: Array.from({ length: y.videos }, (_, i) => ({ contentDetails: { videoId: `${y.id}_v${i}` } })) });
      }
      if (url.pathname.endsWith('/videos')) {
        const ids = (url.searchParams.get('id') || '').split(',');
        const priv = { id: y.id + '_privado', snippet: { title: 'Duplicado privado' }, status: { privacyStatus: 'private' },
          statistics: { viewCount: '99999', likeCount: '999', commentCount: '9' } };
        return ok({ items: [priv, ...ids.map((id, i) => ({ id, status: { privacyStatus: 'public' }, snippet: { title: `Vídeo ${i} ${y.title}`, publishedAt: '2026-12-1' + i + 'T12:00:00Z' },
          statistics: { viewCount: String(100 * (i + 1)), likeCount: String(10 + i), commentCount: String(i) } }))] });
      }
    }
    // ---------- Meta Graph ----------
    if (url.host === 'graph.facebook.com') {
      const token = url.searchParams.get('access_token') || url.searchParams.get('fb_exchange_token') || '';
      if (url.pathname.endsWith('/debug_token')) {
        return ok({ data: { is_valid: true, expires_at: 0, data_access_expires_at: 1790000000 } });
      }
      if (url.pathname.endsWith('/oauth/access_token')) {
        return ok({ access_token: token.replace('-v1', '-v2'), token_type: 'bearer', expires_in: 5183944 });
      }
      const ch = chFromToken(token);
      const f = ch && state.failures[`instagram:${ch}`];
      if (f) return err(f.status, f.body);
      if (!ch) return err(400, { error: { message: 'Invalid OAuth access token.', type: 'OAuthException', code: 190 } });
      const igId = `ig_${ch}`;
      const handle = ch === 'fatos-em-papel' ? 'fatosempapel' : ch.replace(/-/g, '');
      if (url.pathname.endsWith('/me/accounts')) {
        return ok({ data: [{ id: 'page1', instagram_business_account: { id: igId, username: handle } }] });
      }
      if (url.pathname.endsWith(`/${igId}`)) {
        return ok({ id: igId, username: handle, name: handle, followers_count: 50, media_count: 2 });
      }
      if (url.pathname.endsWith(`/${igId}/media`)) {
        const fields = url.searchParams.get('fields') || '';
        if (fields.includes('insights') && state.insightsExpansionFails) {
          return err(400, { error: { message: '(#100) Media posted before business account conversion', code: 100 } });
        }
        const media = [0, 1].map((i) => ({
          id: `${igId}_m${i}`, caption: `Reel ${i} 📍`, media_type: 'VIDEO', media_product_type: 'REELS',
          timestamp: '2026-12-0' + (5 + i) + 'T10:00:00+0000', like_count: 40 + i, comments_count: i,
          permalink: `https://www.instagram.com/reel/${igId}_${i}/`,
          ...(fields.includes('insights') ? { insights: { data: [{ name: 'views', values: [{ value: 1000 + i }] }] } } : {}),
        }));
        return ok({ data: media });
      }
      if (url.pathname.endsWith('/insights')) {
        return ok({ data: [{ name: 'views', period: 'lifetime', values: [{ value: 777 }] }] });
      }
    }
    // ---------- TikTok ----------
    if (url.host === 'open.tiktokapis.com') {
      if (url.pathname === '/v2/oauth/token/') {
        const rt = form?.get('refresh_token') || '';
        const ch = chFromToken(rt);
        if (!ch) return err(400, { error: 'invalid_grant', error_description: 'Refresh token is invalid or expired.' });
        if (form?.get('client_key') !== `ttapp-${ch}`) return err(400, { error: 'invalid_client', error_description: 'Client key does not match.' });
        state.tiktokRotation += 1;
        return ok({ access_token: `tt-access-${ch}-v2`, expires_in: 86400, refresh_token: `tt-refresh-${ch}-rot${state.tiktokRotation}`,
          refresh_expires_in: 31536000, open_id: 'oid', scope: 'user.info.basic,user.info.stats,video.list', token_type: 'Bearer' });
      }
      const ch = chFromToken(auth);
      const f = ch && state.failures[`tiktok:${ch}`];
      if (f) return err(f.status, f.body);
      if (!ch || !auth.endsWith('-v2')) {
        return err(401, { error: { code: 'access_token_invalid', message: 'The access token is invalid or not found in the request.' } });
      }
      if (url.pathname === '/v2/user/info/') {
        return ok({ data: { user: { open_id: `oid_${ch}`, display_name: ch, follower_count: 15, likes_count: 142, video_count: 2 } },
          error: { code: 'ok', message: '' } });
      }
      if (url.pathname === '/v2/video/list/') {
        const body = JSON.parse(String(init.body || '{}'));
        const page = body.cursor ? 1 : 0;
        return ok({ data: { videos: [{ id: `${ch}_t${page}`, title: `TikTok ${page}`, create_time: 1765000000 + page,
          view_count: 300 + page, like_count: 15, comment_count: 1, share_count: page, share_url: `https://www.tiktok.com/@tt${ch.replace(/-/g, '')}/video/${page}?is_from_webapp=1` }],
          cursor: page === 0 ? 1765000000 : 0, has_more: page === 0 }, error: { code: 'ok', message: '' } });
      }
    }
    return err(404, { error: { message: `mock: rota não simulada ${url.href}` } });
  }) as typeof fetch;
}
