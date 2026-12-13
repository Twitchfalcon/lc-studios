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
function cors(req, allowed2) {
  const origin = req.headers.get("Origin") || "";
  const ok = allowed2.includes("*") || allowed2.includes(origin);
  return {
    "Access-Control-Allow-Origin": ok ? origin || allowed2[0] : allowed2[0] || "null",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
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
function fromB64(b64) {
  const s = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(s.length));
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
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
async function decryptSecret(value, secret) {
  if (!value) return null;
  const parts2 = value.split(":");
  if (parts2.length !== 3 || parts2[0] !== "v1") throw new Error("Token criptografado em formato desconhecido.");
  const key = await deriveKey(secret);
  const plain = await crypto.subtle.decrypt({
    name: "AES-GCM",
    iv: fromB64(parts2[1])
  }, key, fromB64(parts2[2]));
  return dec.decode(plain);
}
async function safeEqual(a, b) {
  if (!a || !b) return false;
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b))
  ]);
  const x = new Uint8Array(ha);
  const y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// _shared/http.ts
var ApiError = class extends Error {
  platform;
  kind;
  httpStatus;
  constructor(platform, kind, message, httpStatus = null) {
    super(message), this.platform = platform, this.kind = kind, this.httpStatus = httpStatus;
    this.name = "ApiError";
  }
};
function redact(text) {
  return String(text ?? "").replace(/(access_token|refresh_token|client_secret|fb_exchange_token|key)=[^&\s"']+/gi, "$1=***").replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/g, "Bearer ***").replace(/\b(EAA|IGAA|IGQ|ya29\.|act\.|rft\.)[A-Za-z0-9._-]{10,}/g, "***").slice(0, 400);
}
function classify(platform, status, body) {
  const metaErr = platform === "instagram" && body?.error && typeof body.error === "object" && "code" in body.error ? body.error : null;
  if (metaErr) {
    const code = Number(metaErr.code);
    if (code === 190 || code === 102 || code === 10 || code === 200) {
      return {
        kind: "auth",
        msg: `Token/permiss\xE3o recusado pela Meta (c\xF3digo ${code}): ${metaErr.message}`
      };
    }
    if ([
      4,
      17,
      32,
      613,
      80001,
      80002
    ].includes(code)) {
      return {
        kind: "rate_limit",
        msg: `Limite de uso da API Meta (c\xF3digo ${code}).`
      };
    }
    return {
      kind: "api",
      msg: `Meta (c\xF3digo ${code}): ${metaErr.message}`
    };
  }
  const gErr = platform === "youtube" && body?.error && typeof body.error === "object" ? body.error : null;
  if (gErr) {
    const reason = gErr.errors?.[0]?.reason || gErr.status || "";
    if (!reason && !gErr.message) return {
      kind: status === 401 ? "auth" : "api",
      msg: `YouTube HTTP ${status}`
    };
    if (/quota|rateLimit|userRateLimit/i.test(reason)) return {
      kind: "rate_limit",
      msg: `Cota da API do YouTube atingida (${reason}).`
    };
    if (status === 401 || /authError|invalidCredentials/i.test(reason)) return {
      kind: "auth",
      msg: "Token do Google expirado ou revogado."
    };
    return {
      kind: "api",
      msg: `YouTube ${status}: ${gErr.message || reason}`
    };
  }
  const tCode = body?.error?.code ?? (typeof body?.error === "string" ? body.error : null);
  if (platform === "tiktok" && tCode && tCode !== "ok") {
    if (/access_token|invalid_grant|invalid_token|scope_not_authorized|unauthorized/i.test(tCode)) {
      return {
        kind: "auth",
        msg: `TikTok recusou o token (${tCode}).`
      };
    }
    if (/rate_limit/i.test(tCode)) return {
      kind: "rate_limit",
      msg: "Limite de requisi\xE7\xF5es da API do TikTok."
    };
    return {
      kind: "api",
      msg: `TikTok: ${tCode} ${body?.error?.message || body?.error_description || ""}`.trim()
    };
  }
  if (typeof body?.error === "string") {
    if (/invalid_grant|invalid_token|unauthorized_client|invalid_client/i.test(body.error)) {
      return {
        kind: "auth",
        msg: `Renova\xE7\xE3o do token recusada (${body.error}). Reconecte a conta.`
      };
    }
    return {
      kind: "api",
      msg: `${body.error} ${body.error_description || ""}`.trim()
    };
  }
  if (status === 401) return {
    kind: "auth",
    msg: "Token expirado ou revogado (401)."
  };
  if (status === 429) return {
    kind: "rate_limit",
    msg: "Limite de requisi\xE7\xF5es da API (429)."
  };
  return {
    kind: "api",
    msg: `HTTP ${status}`
  };
}
async function requestJson(f, platform, url, init = {}, timeoutMs = 15e3) {
  let res;
  try {
    res = await f(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    const timeout = err instanceof DOMException && (err.name === "TimeoutError" || err.name === "AbortError");
    throw new ApiError(platform, "network", timeout ? `Sem resposta da API em ${timeoutMs / 1e3}s.` : `Falha de rede: ${redact(String(err))}`);
  }
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  const tiktokNotOk = platform === "tiktok" && body?.error?.code && body.error.code !== "ok";
  if (!res.ok || tiktokNotOk || body && typeof body.error === "string") {
    const { kind, msg } = classify(platform, res.status, body);
    throw new ApiError(platform, kind, redact(msg), res.status);
  }
  if (body === null) throw new ApiError(platform, "api", `Resposta vazia ou inv\xE1lida (HTTP ${res.status}).`, res.status);
  return body;
}
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({
    length: Math.min(limit, items.length)
  }, async () => {
    while (i < items.length) {
      const idx = i++;
      try {
        out[idx] = {
          status: "fulfilled",
          value: await fn(items[idx])
        };
      } catch (reason) {
        out[idx] = {
          status: "rejected",
          reason
        };
      }
    }
  });
  await Promise.all(workers);
  return out;
}

// _shared/payload.ts
var TZ = "America/Fortaleza";
function parts(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(d).map((x) => [
    x.type,
    x.value
  ]));
  return p;
}
function labelDateTime(d, sep = " \xE0s ") {
  if (!d) return "";
  const p = parts(new Date(d));
  return `${p.day}/${p.month}/${p.year}${sep}${p.hour}:${p.minute}`;
}
function labelTime(d) {
  if (!d) return "";
  const p = parts(new Date(d));
  return `${p.hour}:${p.minute}`;
}
function isoDate(d) {
  if (!d) return null;
  const p = parts(new Date(d));
  return `${p.year}-${p.month}-${p.day}`;
}
var num = (v) => v === null || v === void 0 ? null : Number(v);
async function buildDashboardPayload(sql, now = /* @__PURE__ */ new Date()) {
  const accounts = await sql`
    select a.id, a.channel_id, c.name as channel_name, c.sort_order, a.platform, a.handle, a.account_name,
           a.status, a.last_success_at, a.last_attempt_at, a.last_error, a.last_error_at
      from lc_metrics.social_accounts a
      join lc_metrics.channels c on c.id = a.channel_id
     where a.enabled
     order by c.sort_order, a.platform`;
  const snaps = await sql`
    select distinct on (account_id) account_id, collected_at, followers, views, likes, comments, shares, posts
      from lc_metrics.metric_snapshots
     order by account_id, collected_at desc`;
  const tops = await sql`
    select * from (
      select cm.*, row_number() over (partition by account_id
               order by cm.views desc nulls last, cm.likes desc nulls last, cm.published_at desc nulls last) as rn
        from lc_metrics.content_metrics cm) t
     where rn <= 6
     order by account_id, rn`;
  const snapBy = new Map(snaps.map((s) => [
    s.account_id,
    s
  ]));
  const topBy = /* @__PURE__ */ new Map();
  for (const t of tops) {
    if (!topBy.has(t.account_id)) topBy.set(t.account_id, []);
    topBy.get(t.account_id).push(t);
  }
  const channels = {};
  const global = {
    views: 0,
    followers: 0,
    likes: 0,
    comments: 0,
    onlineApis: 0,
    staleApis: 0,
    totalApis: 0
  };
  let latest = null;
  for (const a of accounts) {
    const ch = channels[a.channel_id] ??= {
      id: a.channel_id,
      name: a.channel_name,
      social: {
        collectedAt: "",
        collectedAtIso: null,
        totals: {
          followers: 0,
          views: 0,
          likes: 0,
          comments: 0,
          posts: 0,
          onlineCount: 0,
          publicCount: 0,
          staleCount: 0
        },
        platforms: {}
      }
    };
    const s = snapBy.get(a.id);
    const top = (topBy.get(a.id) ?? []).map((c) => ({
      id: c.external_id,
      title: c.title,
      publishedAt: isoDate(c.published_at),
      views: num(c.views),
      likes: Number(c.likes ?? 0),
      comments: Number(c.comments ?? 0),
      ...c.shares !== null && c.shares !== void 0 ? {
        shares: Number(c.shares)
      } : {},
      url: c.url
    }));
    const dataAt = s ? labelTime(s.collected_at) : "";
    let status, statusLabel, note = "";
    if (a.status === "online" && s) {
      status = "online";
      statusLabel = "API Online";
    } else if (a.status === "not_configured") {
      status = "not_configured";
      statusLabel = "Aguardando token";
      note = "Token desta conta ainda n\xE3o foi importado para a nuvem.";
    } else if (s) {
      status = "stale";
      statusLabel = a.status === "reconnect_required" ? `Reconectar \xB7 dados das ${dataAt}` : a.status === "rate_limited" ? `Limite da API \xB7 dados das ${dataAt}` : `Falha na API \xB7 dados das ${dataAt}`;
      note = a.last_error || "";
    } else {
      status = a.status === "reconnect_required" ? "blocked" : "error";
      statusLabel = a.status === "reconnect_required" ? "Reconectar conta" : a.status === "rate_limited" ? "Limite da API" : "Erro na API";
      note = a.last_error || "Ainda sem dados desta conta.";
    }
    const p = {
      platform: a.platform,
      status,
      statusLabel,
      accountName: a.account_name || a.channel_name,
      handle: a.handle,
      followers: s ? Number(s.followers ?? 0) : 0,
      views: s ? num(s.views) : null,
      likes: s ? num(s.likes) : null,
      comments: s ? num(s.comments) : null,
      posts: s ? Number(s.posts ?? 0) : 0,
      topContent: top,
      note,
      syncedAt: s ? labelDateTime(s.collected_at, " ") : "",
      apiOkAt: a.last_success_at ? new Date(a.last_success_at).toISOString() : null,
      lastAttemptAt: a.last_attempt_at ? new Date(a.last_attempt_at).toISOString() : null,
      lastErrorAt: a.last_error_at ? new Date(a.last_error_at).toISOString() : null
    };
    if (s && s.shares !== null && s.shares !== void 0) p.shares = Number(s.shares);
    ch.social.platforms[a.platform] = p;
    global.totalApis += 1;
    if (s && (status === "online" || status === "stale")) {
      const t = ch.social.totals;
      t.followers += p.followers;
      t.views += p.views ?? 0;
      t.likes += p.likes ?? 0;
      t.comments += p.comments ?? 0;
      t.posts += p.posts;
      if (status === "online") {
        t.onlineCount += 1;
        global.onlineApis += 1;
      } else {
        t.staleCount += 1;
        global.staleApis += 1;
      }
      global.followers += p.followers;
      global.views += p.views ?? 0;
      global.likes += p.likes ?? 0;
      global.comments += p.comments ?? 0;
      const at = new Date(s.collected_at);
      if (!ch.social.collectedAtIso || at > new Date(ch.social.collectedAtIso)) {
        ch.social.collectedAtIso = at.toISOString();
        ch.social.collectedAt = labelDateTime(at);
      }
      if (!latest || at > latest) latest = at;
    }
  }
  return {
    source: "supabase",
    generatedAt: now.toISOString(),
    updatedAt: latest ? latest.toISOString() : null,
    updatedAtLabel: latest ? labelDateTime(latest) : "",
    socialTotals: global,
    channels
  };
}
async function storeDashboardPayload(sql, now = /* @__PURE__ */ new Date()) {
  const payload = await buildDashboardPayload(sql, now);
  await sql`
    insert into lc_metrics.dashboard_cache (id, payload, updated_at) values (1, ${sql.json(payload)}, now())
    on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at`;
  return payload;
}

// _shared/platforms/instagram.ts
var REFRESH_BEFORE_MS = 10 * 24 * 36e5;
var MEDIA_LIMIT = 50;
var PER_MEDIA_FALLBACK = 25;
var version = (cred, env) => String(cred.extra.api_version || env.GRAPH_API_VERSION || "v22.0");
function base(cred, env) {
  const host = cred.extra.graph_host ? String(cred.extra.graph_host) : cred.authFlow === "instagram_login" ? "graph.instagram.com" : "graph.facebook.com";
  return `https://${host}/${version(cred, env)}`;
}
var WEEK = 7 * 24 * 36e5;
var tok = (cred) => `access_token=${encodeURIComponent(cred.accessToken || "")}`;
var strip = (h) => String(h || "").replace(/^@/, "").toLowerCase();
async function refreshMeta(cred, env, f, now, force) {
  if (!cred.accessToken) return false;
  const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : null;
  if (exp === null) {
    if (cred.authFlow === "instagram_login") {
      if (cred.lastRefreshedAt && now.getTime() - Date.parse(cred.lastRefreshedAt) < WEEK) return false;
      const tried = cred.extra.refresh_attempted_at ? Date.parse(String(cred.extra.refresh_attempted_at)) : 0;
      if (!force && now.getTime() - tried < 24 * 36e5) return false;
      cred.extra.refresh_attempted_at = now.toISOString();
      cred.dirty = true;
    } else {
      if (cred.extra.expiry_checked_at) return false;
      const dbg = await requestJson(f, "instagram", `https://graph.facebook.com/${version(cred, env)}/debug_token?input_token=${encodeURIComponent(cred.accessToken)}&${tok(cred)}`).catch(() => null);
      cred.extra.expiry_checked_at = now.toISOString();
      const e = Number(dbg?.data?.expires_at || 0);
      if (e > 0) cred.accessExpiresAt = new Date(e * 1e3).toISOString();
      cred.dirty = true;
      if (!cred.accessExpiresAt) return false;
      return refreshMeta(cred, env, f, now, force);
    }
  }
  if (exp !== null && !force && exp - now.getTime() > REFRESH_BEFORE_MS) return false;
  if (cred.lastRefreshedAt && now.getTime() - Date.parse(cred.lastRefreshedAt) < 20 * 36e5) return false;
  if (exp !== null && exp <= now.getTime()) return false;
  let body;
  if (cred.authFlow === "instagram_login") {
    body = await requestJson(f, "instagram", `https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&${tok(cred)}`);
  } else {
    const appId = cred.clientId || env.META_APP_ID;
    const appSecret = cred.clientSecret || env.META_APP_SECRET;
    if (!appId || !appSecret) {
      throw new ApiError("instagram", "config", "META_APP_ID/META_APP_SECRET n\xE3o configurados nos secrets.");
    }
    body = await requestJson(f, "instagram", `https://graph.facebook.com/${version(cred, env)}/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(cred.accessToken)}`);
  }
  if (!body.access_token) return false;
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 5184e3) * 1e3).toISOString();
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}
async function resolveIgUserId(account, cred, env, f) {
  if (cred.extra.ig_user_id) return String(cred.extra.ig_user_id);
  if (cred.authFlow === "instagram_login") return "me";
  const pages = await requestJson(f, "instagram", `${base(cred, env)}/me/accounts?fields=instagram_business_account{id,username}&limit=100&${tok(cred)}`);
  const igs = (pages.data ?? []).map((p) => p.instagram_business_account).filter(Boolean);
  const match = igs.find((ig) => strip(ig.username) === strip(account.handle)) ?? (igs.length === 1 ? igs[0] : null);
  if (!match) {
    throw new ApiError("instagram", "config", `Conta ${account.handle} n\xE3o encontrada entre as P\xE1ginas deste token (${igs.map((i) => "@" + i.username).join(", ") || "nenhuma"}).`);
  }
  cred.extra.ig_user_id = match.id;
  cred.dirty = true;
  return match.id;
}
function viewsFromInsights(ins) {
  const metric = (ins?.data ?? []).find((m) => m.name === "views");
  if (!metric) return null;
  const v = metric.values?.[0]?.value ?? metric.total_value?.value;
  return v === void 0 || v === null ? null : Number(v);
}
var instagram = {
  ensureFresh: (cred, env, f, now) => refreshMeta(cred, env, f, now, false),
  forceRefresh: (cred, env, f, now) => refreshMeta(cred, env, f, now, true),
  async collect(account, cred, env, f) {
    if (!cred.accessToken) throw new ApiError("instagram", "auth", "Sem access token da Meta.");
    const b = base(cred, env);
    const igId = await resolveIgUserId(account, cred, env, f);
    const profileFields = igId === "me" ? "user_id,username,name,followers_count,media_count" : "id,username,name,followers_count,media_count";
    const prof = await requestJson(f, "instagram", `${b}/${igId}?fields=${profileFields}&${tok(cred)}`);
    const mediaFields = "id,caption,media_type,media_product_type,timestamp,like_count,comments_count,permalink";
    let media = [];
    let insightsOk = true;
    try {
      const r = await requestJson(f, "instagram", `${b}/${igId}/media?fields=${mediaFields},insights.metric(views)&limit=${MEDIA_LIMIT}&${tok(cred)}`);
      media = r.data ?? [];
    } catch (err) {
      if (err instanceof ApiError && err.kind === "rate_limit") throw err;
      const r = await requestJson(f, "instagram", `${b}/${igId}/media?fields=${mediaFields}&limit=${MEDIA_LIMIT}&${tok(cred)}`);
      media = r.data ?? [];
      const settled = await mapLimit(media.slice(0, PER_MEDIA_FALLBACK), 4, (m) => requestJson(f, "instagram", `${b}/${m.id}/insights?metric=views&${tok(cred)}`));
      settled.forEach((s, i) => {
        if (s.status === "fulfilled") media[i].insights = s.value;
      });
      insightsOk = settled.some((s) => s.status === "fulfilled");
    }
    const contents = media.map((m) => ({
      externalId: m.id,
      title: String(m.caption || "Reel Instagram").split(/\r?\n/)[0].trim().slice(0, 90),
      url: m.permalink ?? null,
      publishedAt: m.timestamp ?? null,
      views: viewsFromInsights(m.insights),
      likes: Number(m.like_count ?? 0),
      comments: Number(m.comments_count ?? 0),
      shares: null
    }));
    const withViews = contents.filter((c) => c.views !== null);
    const handle = prof.username ? "@" + prof.username : account.handle;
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
      note: insightsOk && withViews.length ? "" : "Views indispon\xEDveis: falta a permiss\xE3o instagram_manage_insights."
    };
  }
};

// _shared/platforms/tiktok.ts
var API = "https://open.tiktokapis.com/v2";
var MAX_PAGES = 5;
async function refreshTikTok(cred, env, f, now) {
  if (!cred.refreshToken) return false;
  if (cred.refreshExpiresAt && Date.parse(cred.refreshExpiresAt) <= now.getTime()) return false;
  const clientKey = cred.clientId || env.TIKTOK_CLIENT_KEY;
  const clientSecret = cred.clientSecret || env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) {
    throw new ApiError("tiktok", "config", "Faltam client_key/client_secret do app TikTok desta conta.");
  }
  const body = await requestJson(f, "tiktok", `${API}/oauth/token/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: cred.refreshToken
    })
  });
  if (!body.access_token) throw new ApiError("tiktok", "auth", "TikTok n\xE3o devolveu um novo access token.");
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 86400) * 1e3).toISOString();
  if (body.refresh_token) cred.refreshToken = body.refresh_token;
  if (body.refresh_expires_in) {
    cred.refreshExpiresAt = new Date(now.getTime() + Number(body.refresh_expires_in) * 1e3).toISOString();
  }
  if (body.scope) cred.scopes = String(body.scope).split(",");
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}
var tiktok = {
  async ensureFresh(cred, env, f, now) {
    const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : 0;
    if (cred.accessToken && exp - now.getTime() > 60 * 6e4) return false;
    return refreshTikTok(cred, env, f, now);
  },
  forceRefresh: refreshTikTok,
  async collect(account, cred, _env, f) {
    if (!cred.accessToken) throw new ApiError("tiktok", "auth", "Sem access token do TikTok.");
    const headers = {
      Authorization: `Bearer ${cred.accessToken}`
    };
    const info = await requestJson(f, "tiktok", `${API}/user/info/?fields=open_id,display_name,avatar_url,follower_count,likes_count,video_count`, {
      headers
    });
    const user = info.data?.user;
    if (!user?.open_id) throw new ApiError("tiktok", "api", "Perfil do TikTok n\xE3o retornado pela Display API.");
    const contents = [];
    let cursor;
    for (let page = 0; page < MAX_PAGES; page++) {
      const r = await requestJson(f, "tiktok", `${API}/video/list/?fields=id,title,video_description,create_time,view_count,like_count,comment_count,share_count,share_url`, {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(cursor ? {
          max_count: 20,
          cursor
        } : {
          max_count: 20
        })
      });
      for (const v of r.data?.videos ?? []) {
        contents.push({
          externalId: String(v.id),
          title: String(v.title || v.video_description || "V\xEDdeo TikTok").replace(/\s+/g, " ").slice(0, 90),
          url: v.share_url ? String(v.share_url).split("?")[0] : null,
          publishedAt: v.create_time ? new Date(Number(v.create_time) * 1e3).toISOString() : null,
          views: Number(v.view_count ?? 0),
          likes: Number(v.like_count ?? 0),
          comments: Number(v.comment_count ?? 0),
          shares: Number(v.share_count ?? 0)
        });
      }
      if (!r.data?.has_more || !r.data?.cursor) break;
      cursor = r.data.cursor;
    }
    const sum = (k) => contents.reduce((a, c) => a + Number(c[k] ?? 0), 0);
    const fromUrl = contents.map((c) => c.url?.match(/\/@([^/?]+)/)?.[1]).find(Boolean);
    return {
      externalId: user.open_id,
      accountName: user.display_name || account.accountName,
      handle: fromUrl ? "@" + fromUrl : account.handle,
      followers: Number(user.follower_count ?? 0),
      views: contents.reduce((a, c) => a + (c.views ?? 0), 0),
      likes: user.likes_count !== void 0 ? Number(user.likes_count) : sum("likes"),
      comments: sum("comments"),
      shares: sum("shares"),
      posts: Number(user.video_count ?? contents.length),
      contents
    };
  }
};

// _shared/platforms/youtube.ts
var API2 = "https://www.googleapis.com/youtube/v3";
var MAX_UPLOAD_PAGES = 20;
function authParts(cred, env) {
  if (cred.authFlow === "youtube_api_key") {
    const key = cred.extra.api_key || env.YOUTUBE_API_KEY;
    if (!key) throw new ApiError("youtube", "config", "YOUTUBE_API_KEY n\xE3o configurada nos secrets.");
    return {
      qs: `key=${encodeURIComponent(key)}`,
      headers: {}
    };
  }
  if (!cred.accessToken) throw new ApiError("youtube", "auth", "Sem access token do Google.");
  return {
    qs: "",
    headers: {
      Authorization: `Bearer ${cred.accessToken}`
    }
  };
}
async function refreshGoogle(cred, env, f, now) {
  if (cred.authFlow !== "google_oauth" || !cred.refreshToken) return false;
  const clientId = cred.clientId || env.YOUTUBE_CLIENT_ID;
  const clientSecret = cred.clientSecret || env.YOUTUBE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ApiError("youtube", "config", "YOUTUBE_CLIENT_ID/YOUTUBE_CLIENT_SECRET n\xE3o configurados nos secrets.");
  }
  const body = await requestJson(f, "youtube", "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: cred.refreshToken,
      grant_type: "refresh_token"
    })
  });
  cred.accessToken = body.access_token;
  cred.accessExpiresAt = new Date(now.getTime() + Number(body.expires_in || 3600) * 1e3).toISOString();
  if (body.refresh_token) cred.refreshToken = body.refresh_token;
  cred.lastRefreshedAt = now.toISOString();
  cred.dirty = true;
  return true;
}
var youtube = {
  async ensureFresh(cred, env, f, now) {
    if (cred.authFlow !== "google_oauth") return false;
    const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : 0;
    if (cred.accessToken && exp - now.getTime() > 5 * 6e4) return false;
    return refreshGoogle(cred, env, f, now);
  },
  forceRefresh: refreshGoogle,
  async collect(account, cred, env, f) {
    const { qs, headers } = authParts(cred, env);
    const sel = cred.authFlow === "youtube_api_key" ? `id=${encodeURIComponent(String(cred.extra.channel_id || ""))}` : "mine=true";
    if (cred.authFlow === "youtube_api_key" && !cred.extra.channel_id) {
      throw new ApiError("youtube", "config", "channel_id ausente para o modo chave de API.");
    }
    const ch = await requestJson(f, "youtube", `${API2}/channels?part=snippet,statistics,contentDetails&${sel}${qs ? "&" + qs : ""}`, {
      headers
    });
    const item = ch.items?.[0];
    if (!item) throw new ApiError("youtube", "api", "Nenhum canal do YouTube retornado para esta credencial.");
    const ids = [];
    const uploads = item.contentDetails?.relatedPlaylists?.uploads;
    if (uploads) {
      let pageToken = "";
      for (let page = 0; page < MAX_UPLOAD_PAGES; page++) {
        const pl = await requestJson(f, "youtube", `${API2}/playlistItems?part=contentDetails&maxResults=50&playlistId=${encodeURIComponent(uploads)}` + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "") + (qs ? "&" + qs : ""), {
          headers
        });
        for (const it of pl.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
        pageToken = pl.nextPageToken || "";
        if (!pageToken) break;
      }
    }
    const contents = [];
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const vids = await requestJson(f, "youtube", `${API2}/videos?part=snippet,statistics,status&id=${encodeURIComponent(chunk.join(","))}${qs ? "&" + qs : ""}`, {
        headers
      });
      for (const v of vids.items ?? []) {
        if (v.status?.privacyStatus && v.status.privacyStatus !== "public") continue;
        contents.push({
          externalId: v.id,
          title: v.snippet?.title || "Sem t\xEDtulo",
          url: `https://www.youtube.com/watch?v=${v.id}`,
          publishedAt: v.snippet?.publishedAt || null,
          views: Number(v.statistics?.viewCount ?? 0),
          likes: Number(v.statistics?.likeCount ?? 0),
          comments: Number(v.statistics?.commentCount ?? 0),
          shares: null
        });
      }
    }
    if (!cred.extra.channel_id && item.id) {
      cred.extra.channel_id = item.id;
      cred.dirty = true;
    }
    const sum = (k) => contents.reduce((a, c) => a + c[k], 0);
    return {
      externalId: item.id,
      accountName: item.snippet?.title ?? account.accountName,
      handle: item.snippet?.customUrl ?? account.handle,
      followers: Number(item.statistics?.subscriberCount ?? 0),
      // O viewCount do canal só atualiza ~1x/dia; a soma dos vídeos é mais recente (mesma regra do PC).
      views: Math.max(Number(item.statistics?.viewCount ?? 0), contents.reduce((a, c) => a + (c.views ?? 0), 0)),
      likes: sum("likes"),
      comments: sum("comments"),
      shares: null,
      posts: uploads ? contents.length : Number(item.statistics?.videoCount ?? 0),
      contents
    };
  }
};

// _shared/sync.ts
var ADAPTERS = {
  youtube,
  instagram,
  tiktok
};
var isTransient = (e) => e instanceof ApiError && (e.kind === "network" || e.kind === "api" && (e.httpStatus === null || e.httpStatus >= 500));
async function loadAccounts(sql, env) {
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
  const out = [];
  for (const r of rows) {
    let credential = null;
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
        dirty: false
      };
    }
    out.push({
      id: r.id,
      channelId: r.channel_id,
      channelName: r.channel_name,
      platform: r.platform,
      handle: r.handle,
      accountName: r.account_name,
      credential
    });
  }
  return out;
}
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
async function persistSuccess(sql, runId, account, r, at) {
  await sql.begin(async (tx) => {
    await tx`
      insert into lc_metrics.metric_snapshots (run_id, account_id, collected_at, followers, views, likes, comments, shares, posts)
      values (${runId}, ${account.id}, ${at}, ${r.followers}, ${r.views}, ${r.likes}, ${r.comments}, ${r.shares}, ${r.posts})`;
    if (r.contents.length) {
      const rows = r.contents.map((c) => ({
        account_id: account.id,
        external_id: c.externalId,
        title: c.title,
        url: c.url,
        published_at: c.publishedAt,
        views: c.views,
        likes: c.likes,
        comments: c.comments,
        shares: c.shares,
        updated_at: at
      }));
      await tx`
        insert into lc_metrics.content_metrics ${tx(rows, "account_id", "external_id", "title", "url", "published_at", "views", "likes", "comments", "shares", "updated_at")}
        on conflict (account_id, external_id) do update set
          title = excluded.title, url = excluded.url, published_at = excluded.published_at, views = excluded.views,
          likes = excluded.likes, comments = excluded.comments, shares = excluded.shares, updated_at = excluded.updated_at`;
    }
    await tx`delete from lc_metrics.content_metrics where account_id = ${account.id} and updated_at < ${at}`;
    await tx`
      update lc_metrics.social_accounts set
        status = 'online', handle = coalesce(${r.handle}, handle), account_name = coalesce(${r.accountName}, account_name),
        external_id = ${r.externalId}, last_attempt_at = ${at}, last_success_at = ${at},
        last_error = ${r.note ? r.note : null}, last_error_at = null, consecutive_failures = 0, updated_at = now()
      where id = ${account.id}`;
  });
}
async function persistFailure(sql, runId, account, stage, err, at) {
  const e = err instanceof ApiError ? err : null;
  const kind = e?.kind ?? "api";
  const message = redact(err instanceof Error ? err.message : String(err));
  const status = kind === "auth" ? "reconnect_required" : kind === "rate_limit" ? "rate_limited" : "error";
  await sql`
    insert into lc_metrics.sync_errors (run_id, account_id, channel_id, platform, stage, kind, http_status, message, occurred_at)
    values (${runId}, ${account.id}, ${account.channelId}, ${account.platform}, ${stage}, ${kind}, ${e?.httpStatus ?? null}, ${message}, ${at})`;
  await sql`
    update lc_metrics.social_accounts set status = ${status}, last_attempt_at = ${at}, last_error = ${message},
      last_error_at = ${at}, consecutive_failures = consecutive_failures + 1, updated_at = now()
    where id = ${account.id}`;
  return {
    kind,
    message
  };
}
async function syncAccount(deps, runId, account) {
  const now = deps.now ?? (() => /* @__PURE__ */ new Date());
  const adapter = (deps.adapters ?? ADAPTERS)[account.platform];
  const base2 = {
    channelId: account.channelId,
    channelName: account.channelName,
    platform: account.platform
  };
  const cred = account.credential;
  if (!cred) {
    await deps.sql`update lc_metrics.social_accounts set status = 'not_configured', last_attempt_at = ${now()} where id = ${account.id}`;
    return {
      ...base2,
      status: "skipped",
      message: "Sem token importado."
    };
  }
  let stage = "token_refresh";
  let refreshed = false;
  try {
    try {
      refreshed = await adapter.ensureFresh(cred, deps.env, deps.fetch, now());
    } catch (err) {
      const exp = cred.accessExpiresAt ? Date.parse(cred.accessExpiresAt) : null;
      const stillValid = !!cred.accessToken && (exp === null || exp > now().getTime());
      if (!stillValid) throw err;
      const e = err instanceof ApiError ? err : null;
      await deps.sql`
        insert into lc_metrics.sync_errors (run_id, account_id, channel_id, platform, stage, kind, http_status, message)
        values (${runId}, ${account.id}, ${account.channelId}, ${account.platform}, 'token_refresh',
                ${e?.kind ?? "api"}, ${e?.httpStatus ?? null},
                ${"Aviso (coleta seguiu com o token atual): " + redact(err instanceof Error ? err.message : String(err))})`;
    }
    stage = "fetch";
    let result;
    const collectOnce = async () => {
      try {
        return await adapter.collect(account, cred, deps.env, deps.fetch);
      } catch (err) {
        if (!isTransient(err)) throw err;
        await new Promise((r) => setTimeout(r, deps.retryDelayMs ?? 5e3));
        return await adapter.collect(account, cred, deps.env, deps.fetch);
      }
    };
    try {
      result = await collectOnce();
    } catch (err) {
      if (err instanceof ApiError && err.kind === "auth" && !refreshed) {
        stage = "token_refresh";
        if (!await adapter.forceRefresh(cred, deps.env, deps.fetch, now())) throw err;
        refreshed = true;
        stage = "fetch";
        result = await adapter.collect(account, cred, deps.env, deps.fetch);
      } else {
        throw err;
      }
    }
    stage = "persist";
    await persistSuccess(deps.sql, runId, account, result, now());
    return {
      ...base2,
      status: "ok",
      refreshed
    };
  } catch (err) {
    const { kind, message } = await persistFailure(deps.sql, runId, account, stage, err, now());
    return {
      ...base2,
      status: "error",
      stage,
      kind,
      message,
      refreshed
    };
  } finally {
    if (cred.dirty) {
      try {
        await saveCredential(deps.sql, deps.env, account.id, cred);
        cred.dirty = false;
      } catch (err) {
        console.error(JSON.stringify({
          event: "credential_save_failed",
          account: account.id,
          error: redact(String(err))
        }));
      }
    }
  }
}
async function runSync(deps, runId) {
  const now = deps.now ?? (() => /* @__PURE__ */ new Date());
  const t0 = Date.now();
  let accounts = [];
  let outcomes = [];
  try {
    accounts = await loadAccounts(deps.sql, deps.env);
    const settled = await Promise.allSettled(accounts.map((a) => syncAccount(deps, runId, a)));
    outcomes = settled.map((s, i) => s.status === "fulfilled" ? s.value : {
      channelId: accounts[i].channelId,
      channelName: accounts[i].channelName,
      platform: accounts[i].platform,
      status: "error",
      stage: "persist",
      message: redact(String(s.reason))
    });
  } finally {
    const ok = outcomes.filter((o) => o.status === "ok").length;
    const errors = outcomes.filter((o) => o.status === "error").length;
    const skipped = outcomes.filter((o) => o.status === "skipped").length;
    const status = outcomes.length === 0 ? "error" : errors === 0 && ok > 0 ? "success" : ok > 0 ? "partial" : "error";
    await deps.sql`
      update lc_metrics.sync_runs set status = ${status}, finished_at = ${now()}, ok_count = ${ok},
        error_count = ${errors}, skipped_count = ${skipped}, duration_ms = ${Date.now() - t0}
      where id = ${runId}`;
  }
  const payload = await storeDashboardPayload(deps.sql, now());
  return {
    outcomes,
    payload
  };
}

// sync-metrics/handler.ts
var REASONS = {
  busy: "J\xE1 existe uma consulta em andamento.",
  cooldown: "Atualiza\xE7\xE3o manual feita h\xE1 pouco.",
  hourly_limit: "Limite de atualiza\xE7\xF5es manuais por hora atingido."
};
function createHandler(o) {
  return async (req) => {
    const ch = cors(req, o.allowedOrigins);
    if (req.method === "OPTIONS") return new Response(null, {
      status: 204,
      headers: ch
    });
    if (req.method !== "POST") return json({
      error: "Use POST."
    }, 405, ch);
    const sql = o.connect();
    try {
      const cronHeader = req.headers.get("x-cron-secret");
      let trigger;
      let user = null;
      if (cronHeader) {
        const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_cron_secret'`;
        if (!await safeEqual(cronHeader, row?.decrypted_secret)) return json({
          error: "N\xE3o autorizado."
        }, 401, ch);
        trigger = "cron";
      } else {
        const token = bearer(req);
        user = token ? await o.verifyUser(token) : null;
        if (!user) return json({
          error: "Fa\xE7a login para atualizar.",
          code: "login_required"
        }, 401, ch);
        if (!await isAdmin(sql, user.id)) return json({
          error: "Conta sem permiss\xE3o para atualizar.",
          code: "forbidden"
        }, 403, ch);
        trigger = "manual";
      }
      const [{ r: begin }] = await sql`
        select lc_metrics.begin_sync(${trigger}, ${user?.id ?? null}::uuid, ${o.manualCooldownS ?? 120}, ${o.manualPerHour ?? 6}) as r`;
      if (!begin.ok) {
        const body = {
          ok: false,
          code: begin.reason,
          error: REASONS[begin.reason] || begin.reason,
          retryAfter: begin.retry_after
        };
        if (trigger === "cron") return json({
          ...body,
          skipped: true
        }, 200, ch);
        return json(body, 429, {
          ...ch,
          "Retry-After": String(begin.retry_after ?? 60)
        });
      }
      const { outcomes } = await runSync({
        sql,
        env: await withTokenKey(sql, o.env),
        fetch: o.fetch,
        now: o.now,
        retryDelayMs: o.retryDelayMs
      }, begin.run_id);
      const [{ d: dashboard }] = await sql`select public.get_social_dashboard() as d`;
      const errors = outcomes.filter((x) => x.status === "error").map((x) => ({
        channel: x.channelName,
        channelId: x.channelId,
        platform: x.platform,
        stage: x.stage,
        kind: x.kind,
        message: x.message
      }));
      const okCount = outcomes.filter((x) => x.status === "ok").length;
      console.log(JSON.stringify({
        event: "sync_done",
        trigger,
        run: begin.run_id,
        ok: okCount,
        errors: errors.length,
        skipped: outcomes.filter((x) => x.status === "skipped").length
      }));
      return json({
        ok: true,
        runId: begin.run_id,
        trigger,
        status: errors.length === 0 && okCount > 0 ? "success" : okCount > 0 ? "partial" : "error",
        okCount,
        errorCount: errors.length,
        skippedCount: outcomes.filter((x) => x.status === "skipped").length,
        errors,
        dashboard
      }, 200, ch);
    } catch (err) {
      console.error(JSON.stringify({
        event: "sync_failed",
        error: String(err).slice(0, 300)
      }));
      return json({
        ok: false,
        error: "Falha interna na sincroniza\xE7\xE3o."
      }, 500, ch);
    } finally {
      await sql.end({
        timeout: 5
      }).catch(() => {
      });
    }
  };
}

// sync-metrics/index.ts
var allowed = (Deno.env.get("ALLOWED_ORIGINS") || "https://twitchfalcon.github.io").split(",").map((s) => s.trim()).filter(Boolean);
Deno.serve(createHandler({
  connect: () => connectDb(),
  env: envFromDeno(),
  fetch,
  verifyUser: (t) => verifySupabaseUser(t),
  allowedOrigins: allowed,
  manualCooldownS: Number(Deno.env.get("MANUAL_COOLDOWN_SECONDS") || 120),
  manualPerHour: Number(Deno.env.get("MANUAL_MAX_PER_HOUR") || 6)
}));
