// _shared/server.ts
import postgres from "npm:postgres@3.4.5";
function envFromDeno() {
  const g = (k) => Deno.env.get(k) || void 0;
  return {
    TOKEN_ENCRYPTION_KEY: g("TOKEN_ENCRYPTION_KEY") || "",
    YOUTUBE_CLIENT_ID: g("YOUTUBE_CLIENT_ID"),
    YOUTUBE_CLIENT_SECRET: g("YOUTUBE_CLIENT_SECRET"),
    YOUTUBE_API_KEY: g("YOUTUBE_API_KEY"),
    META_APP_ID: g("META_APP_ID"),
    META_APP_SECRET: g("META_APP_SECRET"),
    TIKTOK_CLIENT_KEY: g("TIKTOK_CLIENT_KEY"),
    TIKTOK_CLIENT_SECRET: g("TIKTOK_CLIENT_SECRET"),
    GRAPH_API_VERSION: g("GRAPH_API_VERSION")
  };
}
function connectDb(url = Deno.env.get("SUPABASE_DB_URL") || "") {
  if (!url) throw new Error("SUPABASE_DB_URL indispon\xEDvel.");
  return postgres(url, {
    max: 3,
    prepare: false,
    idle_timeout: 5,
    connect_timeout: 10,
    onnotice: () => {
    }
  });
}
async function withTokenKey(sql, env) {
  if (env.TOKEN_ENCRYPTION_KEY) return env;
  const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_token_key'`;
  if (!row?.decrypted_secret) throw new Error("Chave de criptografia ausente (TOKEN_ENCRYPTION_KEY ou Vault lc_token_key).");
  return {
    ...env,
    TOKEN_ENCRYPTION_KEY: row.decrypted_secret
  };
}
async function verifySupabaseUser(token, f = fetch) {
  const url = Deno.env.get("SUPABASE_URL");
  const apikey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !apikey || !token) return null;
  const res = await f(`${url}/auth/v1/user`, {
    headers: {
      apikey,
      Authorization: `Bearer ${token}`
    },
    signal: AbortSignal.timeout(8e3)
  });
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id ? {
    id: u.id,
    email: u.email
  } : null;
}
async function isAdmin(sql, userId) {
  const r = await sql`select 1 from lc_metrics.app_admins where user_id = ${userId}`;
  return r.length > 0;
}
function bearer(req) {
  const h = req.headers.get("Authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

// _shared/crypto.ts
var enc = new TextEncoder();
var dec = new TextDecoder();
function toB64(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
var keyCache = /* @__PURE__ */ new Map();
function deriveKey(secret) {
  if (!secret || secret.length < 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY ausente ou curta (m\xEDnimo 32 caracteres).");
  }
  let k = keyCache.get(secret);
  if (!k) {
    k = crypto.subtle.digest("SHA-256", enc.encode("lc-studios-tokens-v1:" + secret)).then((raw) => crypto.subtle.importKey("raw", raw, {
      name: "AES-GCM"
    }, false, [
      "encrypt",
      "decrypt"
    ]));
    keyCache.set(secret, k);
  }
  return k;
}
async function encryptSecret(plain, secret) {
  if (plain === null || plain === void 0 || plain === "") return null;
  const key = await deriveKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({
    name: "AES-GCM",
    iv
  }, key, enc.encode(plain));
  return `v1:${toB64(iv)}:${toB64(new Uint8Array(cipher))}`;
}

// _shared/platforms/instagram.ts
var REFRESH_BEFORE_MS = 10 * 24 * 36e5;
var WEEK = 7 * 24 * 36e5;

// _shared/sync.ts
async function saveCredential(sql, env, accountId, cred) {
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

// accounts-admin/handler.ts
var FLOWS = {
  youtube: [
    "google_oauth",
    "youtube_api_key"
  ],
  instagram: [
    "facebook_login",
    "instagram_login"
  ],
  tiktok: [
    "tiktok_oauth"
  ]
};
var isoOrNull = (v) => {
  if (v === null || v === void 0 || v === "") return null;
  const d = new Date(typeof v === "number" ? v < 1e12 ? v * 1e3 : v : String(v));
  return isNaN(d.getTime()) ? null : d.toISOString();
};
function createAdminHandler(o) {
  return async (req) => {
    const sql = o.connect();
    try {
      const user = await o.verifyUser(bearer(req));
      if (!user) return json({
        error: "Login necess\xE1rio."
      }, 401);
      if (!await isAdmin(sql, user.id)) return json({
        error: "Sem permiss\xE3o."
      }, 403);
      if (req.method === "GET") {
        const rows = await sql`
          select a.channel_id, a.platform, a.handle, a.status, a.last_success_at, a.last_error,
                 o.auth_flow, (o.access_token_enc is not null) as has_access_token,
                 (o.refresh_token_enc is not null) as has_refresh_token, (o.client_secret_enc is not null) as has_client_secret,
                 o.client_id, o.access_expires_at, o.refresh_expires_at
            from lc_metrics.social_accounts a left join lc_metrics.oauth_credentials o on o.account_id = a.id
           order by a.channel_id, a.platform`;
        return json({
          accounts: rows
        }, 200);
      }
      if (req.method !== "POST") return json({
        error: "Use GET ou POST."
      }, 405);
      const body = await req.json().catch(() => null);
      const list = Array.isArray(body?.accounts) ? body.accounts : [];
      if (!list.length) return json({
        error: 'Envie { "accounts": [ ... ] }.'
      }, 400);
      const now = (o.now ?? (() => /* @__PURE__ */ new Date()))();
      const env = await withTokenKey(sql, o.env);
      const results = [];
      for (const item of list) {
        const label = `${item.channel_id}/${item.platform}`;
        try {
          const flows = FLOWS[item.platform];
          if (!flows) throw new Error("platform inv\xE1lida");
          if (!flows.includes(item.auth_flow)) throw new Error(`auth_flow deve ser ${flows.join(" ou ")}`);
          if (item.auth_flow !== "youtube_api_key" && !item.access_token && !item.refresh_token) {
            throw new Error("informe access_token e/ou refresh_token");
          }
          const [acc] = await sql`select id from lc_metrics.social_accounts where channel_id = ${item.channel_id} and platform = ${item.platform}`;
          if (!acc) throw new Error("conta n\xE3o encontrada (confira channel_id)");
          const cred = {
            authFlow: item.auth_flow,
            accessToken: item.access_token || null,
            refreshToken: item.refresh_token || null,
            accessExpiresAt: item.expires_in ? new Date(now.getTime() + Number(item.expires_in) * 1e3).toISOString() : isoOrNull(item.access_expires_at),
            refreshExpiresAt: item.refresh_expires_in ? new Date(now.getTime() + Number(item.refresh_expires_in) * 1e3).toISOString() : isoOrNull(item.refresh_expires_at),
            scopes: Array.isArray(item.scopes) ? item.scopes : [],
            clientId: item.client_id || null,
            clientSecret: item.client_secret || null,
            extra: typeof item.extra === "object" && item.extra ? item.extra : {},
            lastRefreshedAt: null,
            dirty: true
          };
          await saveCredential(sql, env, acc.id, cred);
          results.push({
            account: label,
            ok: true
          });
        } catch (err) {
          results.push({
            account: label,
            ok: false,
            error: String(err instanceof Error ? err.message : err)
          });
        }
      }
      return json({
        results
      }, 200);
    } catch (err) {
      console.error(JSON.stringify({
        event: "accounts_admin_failed",
        error: String(err).slice(0, 300)
      }));
      return json({
        error: "Falha interna."
      }, 500);
    } finally {
      await sql.end({
        timeout: 5
      }).catch(() => {
      });
    }
  };
}

// accounts-admin/index.ts
Deno.serve(createAdminHandler({
  connect: () => connectDb(),
  env: envFromDeno(),
  verifyUser: (t) => verifySupabaseUser(t)
}));
