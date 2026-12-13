// deno-lint-ignore-file no-explicit-any
import { safeEqual } from '../_shared/crypto.ts';
import { bearer, cors, isAdmin, json, withTokenKey, type AuthUser } from '../_shared/server.ts';
import { runSync } from '../_shared/sync.ts';
import type { Env, FetchFn } from '../_shared/types.ts';

export interface HandlerOptions {
  connect: () => any;
  env: Env;
  fetch: FetchFn;
  verifyUser: (token: string) => Promise<AuthUser | null>;
  allowedOrigins: string[];
  manualCooldownS?: number;
  manualPerHour?: number;
  now?: () => Date;
  retryDelayMs?: number;
}

const REASONS: Record<string, string> = {
  busy: 'Já existe uma consulta em andamento.',
  cooldown: 'Atualização manual feita há pouco.',
  hourly_limit: 'Limite de atualizações manuais por hora atingido.',
};

export function createHandler(o: HandlerOptions) {
  return async (req: Request): Promise<Response> => {
    const ch = cors(req, o.allowedOrigins);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: ch });
    if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405, ch);

    const sql = o.connect();
    try {
      const cronHeader = req.headers.get('x-cron-secret');
      let trigger: 'cron' | 'manual';
      let user: AuthUser | null = null;

      if (cronHeader) {
        const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'lc_cron_secret'`;
        if (!(await safeEqual(cronHeader, row?.decrypted_secret))) return json({ error: 'Não autorizado.' }, 401, ch);
        trigger = 'cron';
      } else {
        const token = bearer(req);
        user = token ? await o.verifyUser(token) : null;
        if (!user) return json({ error: 'Faça login para atualizar.', code: 'login_required' }, 401, ch);
        if (!(await isAdmin(sql, user.id))) return json({ error: 'Conta sem permissão para atualizar.', code: 'forbidden' }, 403, ch);
        trigger = 'manual';
      }

      const [{ r: begin }] = await sql`
        select lc_metrics.begin_sync(${trigger}, ${user?.id ?? null}::uuid, ${o.manualCooldownS ?? 120}, ${o.manualPerHour ?? 6}) as r`;
      if (!begin.ok) {
        const body = { ok: false, code: begin.reason, error: REASONS[begin.reason] || begin.reason, retryAfter: begin.retry_after };
        if (trigger === 'cron') return json({ ...body, skipped: true }, 200, ch);
        return json(body, 429, { ...ch, 'Retry-After': String(begin.retry_after ?? 60) });
      }

      const { outcomes } = await runSync({ sql, env: await withTokenKey(sql, o.env), fetch: o.fetch, now: o.now, retryDelayMs: o.retryDelayMs }, begin.run_id);
      const [{ d: dashboard }] = await sql`select public.get_social_dashboard() as d`;
      const errors = outcomes.filter((x) => x.status === 'error')
        .map((x) => ({ channel: x.channelName, channelId: x.channelId, platform: x.platform, stage: x.stage, kind: x.kind, message: x.message }));
      const okCount = outcomes.filter((x) => x.status === 'ok').length;
      console.log(JSON.stringify({ event: 'sync_done', trigger, run: begin.run_id, ok: okCount, errors: errors.length,
        skipped: outcomes.filter((x) => x.status === 'skipped').length }));
      return json({
        ok: true, runId: begin.run_id, trigger,
        status: errors.length === 0 && okCount > 0 ? 'success' : okCount > 0 ? 'partial' : 'error',
        okCount, errorCount: errors.length, skippedCount: outcomes.filter((x) => x.status === 'skipped').length,
        errors, dashboard,
      }, 200, ch);
    } catch (err) {
      console.error(JSON.stringify({ event: 'sync_failed', error: String(err).slice(0, 300) }));
      return json({ ok: false, error: 'Falha interna na sincronização.' }, 500, ch);
    } finally {
      await sql.end({ timeout: 5 }).catch(() => {});
    }
  };
}
