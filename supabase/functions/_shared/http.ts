import type { FetchFn, Platform } from './types.ts';

export type ErrorKind = 'auth' | 'rate_limit' | 'config' | 'network' | 'api';

export class ApiError extends Error {
  constructor(
    public platform: Platform | 'system',
    public kind: ErrorKind,
    message: string,
    public httpStatus: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Remove qualquer coisa parecida com token antes de gravar mensagens de erro. */
export function redact(text: string): string {
  return String(text ?? '')
    .replace(/(access_token|refresh_token|client_secret|fb_exchange_token|key)=[^&\s"']+/gi, '$1=***')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/g, 'Bearer ***')
    .replace(/\b(EAA|IGAA|IGQ|ya29\.|act\.|rft\.)[A-Za-z0-9._-]{10,}/g, '***')
    .slice(0, 400);
}

function classify(platform: Platform, status: number, body: any): { kind: ErrorKind; msg: string } {
  // Meta Graph
  const metaErr = platform === 'instagram' && body?.error && typeof body.error === 'object' && 'code' in body.error ? body.error : null;
  if (metaErr) {
    const code = Number(metaErr.code);
    if (code === 190 || code === 102 || code === 10 || code === 200) {
      return { kind: 'auth', msg: `Token/permissão recusado pela Meta (código ${code}): ${metaErr.message}` };
    }
    if ([4, 17, 32, 613, 80001, 80002].includes(code)) {
      return { kind: 'rate_limit', msg: `Limite de uso da API Meta (código ${code}).` };
    }
    return { kind: 'api', msg: `Meta (código ${code}): ${metaErr.message}` };
  }
  // Google / YouTube
  const gErr = platform === 'youtube' && body?.error && typeof body.error === 'object' ? body.error : null;
  if (gErr) {
    const reason = gErr.errors?.[0]?.reason || gErr.status || '';
    if (!reason && !gErr.message) return { kind: status === 401 ? 'auth' : 'api', msg: `YouTube HTTP ${status}` };
    if (/quota|rateLimit|userRateLimit/i.test(reason)) return { kind: 'rate_limit', msg: `Cota da API do YouTube atingida (${reason}).` };
    if (status === 401 || /authError|invalidCredentials/i.test(reason)) return { kind: 'auth', msg: 'Token do Google expirado ou revogado.' };
    return { kind: 'api', msg: `YouTube ${status}: ${gErr.message || reason}` };
  }
  // TikTok v2 ({ error: { code, message } }) ou OAuth ({ error, error_description })
  const tCode = body?.error?.code ?? (typeof body?.error === 'string' ? body.error : null);
  if (platform === 'tiktok' && tCode && tCode !== 'ok') {
    if (/access_token|invalid_grant|invalid_token|scope_not_authorized|unauthorized/i.test(tCode)) {
      return { kind: 'auth', msg: `TikTok recusou o token (${tCode}).` };
    }
    if (/rate_limit/i.test(tCode)) return { kind: 'rate_limit', msg: 'Limite de requisições da API do TikTok.' };
    return { kind: 'api', msg: `TikTok: ${tCode} ${body?.error?.message || body?.error_description || ''}`.trim() };
  }
  // Erros OAuth genéricos ({ error: "invalid_grant", error_description })
  if (typeof body?.error === 'string') {
    if (/invalid_grant|invalid_token|unauthorized_client|invalid_client/i.test(body.error)) {
      return { kind: 'auth', msg: `Renovação do token recusada (${body.error}). Reconecte a conta.` };
    }
    return { kind: 'api', msg: `${body.error} ${body.error_description || ''}`.trim() };
  }
  if (status === 401) return { kind: 'auth', msg: 'Token expirado ou revogado (401).' };
  if (status === 429) return { kind: 'rate_limit', msg: 'Limite de requisições da API (429).' };
  return { kind: 'api', msg: `HTTP ${status}` };
}

export async function requestJson(
  f: FetchFn,
  platform: Platform,
  url: string,
  init: RequestInit = {},
  timeoutMs = 15000,
): Promise<any> {
  let res: Response;
  try {
    res = await f(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    const timeout = err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new ApiError(platform, 'network', timeout ? `Sem resposta da API em ${timeoutMs / 1000}s.` : `Falha de rede: ${redact(String(err))}`);
  }
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }

  const tiktokNotOk = platform === 'tiktok' && body?.error?.code && body.error.code !== 'ok';
  if (!res.ok || tiktokNotOk || (body && typeof body.error === 'string')) {
    const { kind, msg } = classify(platform, res.status, body);
    throw new ApiError(platform, kind, redact(msg), res.status);
  }
  if (body === null) throw new ApiError(platform, 'api', `Resposta vazia ou inválida (HTTP ${res.status}).`, res.status);
  return body;
}

/** Executa tarefas com no máximo `limit` em paralelo. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      try { out[idx] = { status: 'fulfilled', value: await fn(items[idx]) }; }
      catch (reason) { out[idx] = { status: 'rejected', reason }; }
    }
  });
  await Promise.all(workers);
  return out;
}
