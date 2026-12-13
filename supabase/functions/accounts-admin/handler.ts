// Importa/atualiza tokens das contas (uso único, a partir do PC, via tools/importar_tokens.py)
// e lista o estado das credenciais sem nunca devolver tokens.
// deno-lint-ignore-file no-explicit-any
import { bearer, isAdmin, json, withTokenKey, type AuthUser } from '../_shared/server.ts';
import { saveCredential } from '../_shared/sync.ts';
import type { AuthFlow, Credential, Env } from '../_shared/types.ts';

const FLOWS: Record<string, AuthFlow[]> = {
  youtube: ['google_oauth', 'youtube_api_key'],
  instagram: ['facebook_login', 'instagram_login'],
  tiktok: ['tiktok_oauth'],
};

const isoOrNull = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : String(v));
  return isNaN(d.getTime()) ? null : d.toISOString();
};

export function createAdminHandler(o: {
  connect: () => any; env: Env; verifyUser: (t: string) => Promise<AuthUser | null>; now?: () => Date;
}) {
  return async (req: Request): Promise<Response> => {
    const sql = o.connect();
    try {
      const user = await o.verifyUser(bearer(req));
      if (!user) return json({ error: 'Login necessário.' }, 401);
      if (!(await isAdmin(sql, user.id))) return json({ error: 'Sem permissão.' }, 403);

      if (req.method === 'GET') {
        const rows = await sql`
          select a.channel_id, a.platform, a.handle, a.status, a.last_success_at, a.last_error,
                 o.auth_flow, (o.access_token_enc is not null) as has_access_token,
                 (o.refresh_token_enc is not null) as has_refresh_token, (o.client_secret_enc is not null) as has_client_secret,
                 o.client_id, o.access_expires_at, o.refresh_expires_at
            from lc_metrics.social_accounts a left join lc_metrics.oauth_credentials o on o.account_id = a.id
           order by a.channel_id, a.platform`;
        return json({ accounts: rows }, 200);
      }
      if (req.method !== 'POST') return json({ error: 'Use GET ou POST.' }, 405);

      const body = await req.json().catch(() => null);
      const list: any[] = Array.isArray(body?.accounts) ? body.accounts : [];
      if (!list.length) return json({ error: 'Envie { "accounts": [ ... ] }.' }, 400);
      const now = (o.now ?? (() => new Date()))();
      const env = await withTokenKey(sql, o.env);
      const results: any[] = [];

      for (const item of list) {
        const label = `${item.channel_id}/${item.platform}`;
        try {
          const flows = FLOWS[item.platform];
          if (!flows) throw new Error('platform inválida');
          if (!flows.includes(item.auth_flow)) throw new Error(`auth_flow deve ser ${flows.join(' ou ')}`);
          if (item.auth_flow !== 'youtube_api_key' && !item.access_token && !item.refresh_token) {
            throw new Error('informe access_token e/ou refresh_token');
          }
          const [acc] = await sql`select id from lc_metrics.social_accounts where channel_id = ${item.channel_id} and platform = ${item.platform}`;
          if (!acc) throw new Error('conta não encontrada (confira channel_id)');
          const cred: Credential = {
            authFlow: item.auth_flow,
            accessToken: item.access_token || null,
            refreshToken: item.refresh_token || null,
            accessExpiresAt: item.expires_in ? new Date(now.getTime() + Number(item.expires_in) * 1000).toISOString()
              : isoOrNull(item.access_expires_at),
            refreshExpiresAt: item.refresh_expires_in ? new Date(now.getTime() + Number(item.refresh_expires_in) * 1000).toISOString()
              : isoOrNull(item.refresh_expires_at),
            scopes: Array.isArray(item.scopes) ? item.scopes : [],
            clientId: item.client_id || null,
            clientSecret: item.client_secret || null,
            extra: typeof item.extra === 'object' && item.extra ? item.extra : {},
            lastRefreshedAt: null,
            dirty: true,
          };
          await saveCredential(sql, env, acc.id, cred);
          results.push({ account: label, ok: true });
        } catch (err) {
          results.push({ account: label, ok: false, error: String(err instanceof Error ? err.message : err) });
        }
      }
      return json({ results }, 200);
    } catch (err) {
      console.error(JSON.stringify({ event: 'accounts_admin_failed', error: String(err).slice(0, 300) }));
      return json({ error: 'Falha interna.' }, 500);
    } finally {
      await sql.end({ timeout: 5 }).catch(() => {});
    }
  };
}
