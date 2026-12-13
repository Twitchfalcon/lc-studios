// deno-lint-ignore-file no-explicit-any
import postgres from 'npm:postgres@3.4.5';
import type { Env } from './types.ts';

export function envFromDeno(): Env {
  const g = (k: string) => Deno.env.get(k) || undefined;
  return {
    TOKEN_ENCRYPTION_KEY: g('TOKEN_ENCRYPTION_KEY') || '',
    YOUTUBE_CLIENT_ID: g('YOUTUBE_CLIENT_ID'),
    YOUTUBE_CLIENT_SECRET: g('YOUTUBE_CLIENT_SECRET'),
    YOUTUBE_API_KEY: g('YOUTUBE_API_KEY'),
    META_APP_ID: g('META_APP_ID'),
    META_APP_SECRET: g('META_APP_SECRET'),
    TIKTOK_CLIENT_KEY: g('TIKTOK_CLIENT_KEY'),
    TIKTOK_CLIENT_SECRET: g('TIKTOK_CLIENT_SECRET'),
    GRAPH_API_VERSION: g('GRAPH_API_VERSION'),
  };
}

export function connectDb(url = Deno.env.get('SUPABASE_DB_URL') || '') {
  if (!url) throw new Error('SUPABASE_DB_URL indisponível.');
  return postgres(url, { max: 3, prepare: false, idle_timeout: 5, connect_timeout: 10, onnotice: () => {} });
}

/** Usa TOKEN_ENCRYPTION_KEY do ambiente; se não houver, lê a chave gerada no Vault pela migração. */
export async function withTokenKey(sql: any, env: Env): Promise<Env> {
  if (env.TOKEN_ENCRYPTION_KEY) return env;
  const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_token_key'`;
  if (!row?.decrypted_secret) throw new Error('Chave de criptografia ausente (TOKEN_ENCRYPTION_KEY ou Vault lc_token_key).');
  return { ...env, TOKEN_ENCRYPTION_KEY: row.decrypted_secret };
}

export interface AuthUser { id: string; email?: string }

/** Valida o JWT da sessão do Supabase Auth chamando o próprio Auth do projeto. */
export async function verifySupabaseUser(token: string, f: typeof fetch = fetch): Promise<AuthUser | null> {
  const url = Deno.env.get('SUPABASE_URL');
  const apikey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !apikey || !token) return null;
  const res = await f(`${url}/auth/v1/user`, {
    headers: { apikey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const u = await res.json();
  return u?.id ? { id: u.id, email: u.email } : null;
}

export async function isAdmin(sql: any, userId: string): Promise<boolean> {
  const r = await sql`select 1 from lc_metrics.app_admins where user_id = ${userId}`;
  return r.length > 0;
}

export function bearer(req: Request): string {
  const h = req.headers.get('Authorization') || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

export function cors(req: Request, allowed: string[]): HeadersInit {
  const origin = req.headers.get('Origin') || '';
  const ok = allowed.includes('*') || allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin || allowed[0] : allowed[0] || 'null',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(body: unknown, status: number, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
  });
}
