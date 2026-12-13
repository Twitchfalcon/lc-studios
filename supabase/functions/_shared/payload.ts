// Monta o JSON lido pelo dashboard no MESMO formato de channels[].social do lc_info.json,
// para que filtros "Geral" e por canal e o layout continuem iguais.
// deno-lint-ignore-file no-explicit-any
type Sql = any;

const TZ = 'America/Fortaleza';
const pad = (n: number) => String(n).padStart(2, '0');
function parts(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('pt-BR', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return p as Record<string, string>;
}
export function labelDateTime(d: Date | string | null, sep = ' às '): string {
  if (!d) return '';
  const p = parts(new Date(d));
  return `${p.day}/${p.month}/${p.year}${sep}${p.hour}:${p.minute}`;
}
export function labelTime(d: Date | string | null): string {
  if (!d) return '';
  const p = parts(new Date(d));
  return `${p.hour}:${p.minute}`;
}
function isoDate(d: Date | string | null): string | null {
  if (!d) return null;
  const p = parts(new Date(d));
  return `${p.year}-${p.month}-${p.day}`;
}
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export async function buildDashboardPayload(sql: Sql, now = new Date()) {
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

  const snapBy = new Map<string, any>(snaps.map((s: any) => [s.account_id, s]));
  const topBy = new Map<string, any[]>();
  for (const t of tops) {
    if (!topBy.has(t.account_id)) topBy.set(t.account_id, []);
    topBy.get(t.account_id)!.push(t);
  }

  const channels: Record<string, any> = {};
  const global = { views: 0, followers: 0, likes: 0, comments: 0, onlineApis: 0, staleApis: 0, totalApis: 0 };
  let latest: Date | null = null;

  for (const a of accounts) {
    const ch = channels[a.channel_id] ??= {
      id: a.channel_id, name: a.channel_name,
      social: { collectedAt: '', collectedAtIso: null as string | null,
        totals: { followers: 0, views: 0, likes: 0, comments: 0, posts: 0, onlineCount: 0, publicCount: 0, staleCount: 0 },
        platforms: {} as Record<string, any> },
    };
    const s = snapBy.get(a.id);
    const top = (topBy.get(a.id) ?? []).map((c: any) => ({
      id: c.external_id, title: c.title, publishedAt: isoDate(c.published_at),
      views: num(c.views), likes: Number(c.likes ?? 0), comments: Number(c.comments ?? 0),
      ...(c.shares !== null && c.shares !== undefined ? { shares: Number(c.shares) } : {}),
      url: c.url,
    }));
    const dataAt = s ? labelTime(s.collected_at) : '';
    let status: string, statusLabel: string, note = '';
    if (a.status === 'online' && s) {
      status = 'online'; statusLabel = 'API Online';
    } else if (a.status === 'not_configured') {
      status = 'not_configured'; statusLabel = 'Aguardando token';
      note = 'Token desta conta ainda não foi importado para a nuvem.';
    } else if (s) {
      status = 'stale';
      statusLabel = a.status === 'reconnect_required' ? `Reconectar · dados das ${dataAt}`
        : a.status === 'rate_limited' ? `Limite da API · dados das ${dataAt}`
        : `Falha na API · dados das ${dataAt}`;
      note = a.last_error || '';
    } else {
      status = a.status === 'reconnect_required' ? 'blocked' : 'error';
      statusLabel = a.status === 'reconnect_required' ? 'Reconectar conta'
        : a.status === 'rate_limited' ? 'Limite da API' : 'Erro na API';
      note = a.last_error || 'Ainda sem dados desta conta.';
    }

    const p: any = {
      platform: a.platform, status, statusLabel,
      accountName: a.account_name || a.channel_name, handle: a.handle,
      followers: s ? Number(s.followers ?? 0) : 0,
      views: s ? num(s.views) : null,
      likes: s ? num(s.likes) : null,
      comments: s ? num(s.comments) : null,
      posts: s ? Number(s.posts ?? 0) : 0,
      topContent: top, note,
      syncedAt: s ? labelDateTime(s.collected_at, ' ') : '',
      apiOkAt: a.last_success_at ? new Date(a.last_success_at).toISOString() : null,
      lastAttemptAt: a.last_attempt_at ? new Date(a.last_attempt_at).toISOString() : null,
      lastErrorAt: a.last_error_at ? new Date(a.last_error_at).toISOString() : null,
    };
    if (s && s.shares !== null && s.shares !== undefined) p.shares = Number(s.shares);
    ch.social.platforms[a.platform] = p;
    global.totalApis += 1;

    if (s && (status === 'online' || status === 'stale')) {
      const t = ch.social.totals;
      t.followers += p.followers; t.views += p.views ?? 0; t.likes += p.likes ?? 0;
      t.comments += p.comments ?? 0; t.posts += p.posts;
      if (status === 'online') { t.onlineCount += 1; global.onlineApis += 1; } else { t.staleCount += 1; global.staleApis += 1; }
      global.followers += p.followers; global.views += p.views ?? 0; global.likes += p.likes ?? 0; global.comments += p.comments ?? 0;
      const at = new Date(s.collected_at);
      if (!ch.social.collectedAtIso || at > new Date(ch.social.collectedAtIso)) {
        ch.social.collectedAtIso = at.toISOString();
        ch.social.collectedAt = labelDateTime(at);
      }
      if (!latest || at > latest) latest = at;
    }
  }

  return {
    source: 'supabase',
    generatedAt: now.toISOString(),
    updatedAt: latest ? latest.toISOString() : null,
    updatedAtLabel: latest ? labelDateTime(latest) : '',
    socialTotals: global,
    channels,
  };
}

export async function storeDashboardPayload(sql: Sql, now = new Date()) {
  const payload = await buildDashboardPayload(sql, now);
  await sql`
    insert into lc_metrics.dashboard_cache (id, payload, updated_at) values (1, ${sql.json(payload)}, now())
    on conflict (id) do update set payload = excluded.payload, updated_at = excluded.updated_at`;
  return payload;
}
