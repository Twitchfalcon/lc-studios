# Métricas das redes na nuvem (Supabase)

Substitui **só** a coleta de métricas que rodava no PC (tarefa `LCStudios_SyncMetrics_30min` + aviso por ntfy).
Geração, edição e publicação de vídeos não foram tocadas.

## O que roda onde

| Peça | O que faz |
|---|---|
| **Supabase Cron** (`lc-sync-metricas-30min`) | Às :00 e :30 chama a Edge Function, com PC desligado e site fechado. |
| **Edge Function `sync-metrics`** | Consulta YouTube, Instagram e TikTok. Cada conta roda isolada: se uma falhar, as outras seguem. Renova tokens OAuth sozinha. Também atende o botão **Atualizar** (login + limite de frequência). |
| **Edge Function `accounts-admin`** | Recebe os tokens uma vez (script `tools/importar_tokens.py`) e lista o estado das contas, sem nunca devolver tokens. |
| **Database** | `metric_snapshots` (histórico a cada 30 min), `content_metrics` (top conteúdos), `sync_runs` e `sync_errors` (erros por plataforma), `lc_metrics.oauth_credentials` (tokens criptografados com AES-GCM). |
| **Dashboard** (`index.html`) | Lê `get_social_dashboard()` (só leitura, sem tokens). O catálogo dos estúdios continua vindo do `lc_info.json`. |

## Limites respeitados

- **YouTube**: ~3 unidades por canal a cada execução. No pior caso (Cron + 6 manuais/hora o dia todo), fica bem abaixo de 10.000/dia.
- **Instagram**: as views de todos os posts vêm em **1 chamada** (field expansion de insights), para economizar o limite por hora da Meta. A renovação do token é tentada no máximo 1x por dia.
- **TikTok**: até 5 páginas de vídeos; o token (24 h) é renovado só quando falta menos de 1 h.
- **Botão Atualizar**: precisa de login de admin. Intervalo mínimo de 2 min, até 6 por hora, e não roda se já houver consulta em andamento. Ajuste com `MANUAL_COOLDOWN_SECONDS` / `MANUAL_MAX_PER_HOUR`.
- **Plano gratuito**: ~1.500 invocações/mês (limite: 500 mil). O histórico ocupa poucos MB por ano; depois de 90 dias fica 1 registro por dia. Nenhuma API de IA é usada.

## Implantação (uma vez)

Vai no projeto que já existe (`ufcarqmpnxdugpmmyoiy`). Tudo fica no schema próprio `lc_metrics`,
separado das tabelas do app LC Studios Analytics (`public.social_accounts` etc.), que não são tocadas.

1. **Banco**: rode as duas migrações de `supabase/migrations/` (SQL Editor ou `supabase db push`). Depois:
   `select vault.create_secret('https://ufcarqmpnxdugpmmyoiy.supabase.co', 'lc_project_url');`
   O segredo do Cron e a chave de criptografia dos tokens são gerados pela própria migração, no Vault.
2. **Funções**: `supabase functions deploy sync-metrics --no-verify-jwt` e `supabase functions deploy accounts-admin --no-verify-jwt`.
   Secrets opcionais: `ALLOWED_ORIGINS` (padrão `https://twitchfalcon.github.io`), `TOKEN_ENCRYPTION_KEY` (substitui a chave do Vault).
   Client ID/secret de cada app (Google, TikTok) vêm dos arquivos do PC no passo 4, um por canal.
3. **Admin do botão**: use o seu usuário do Supabase Auth (cadastros públicos desligados) e rode
   `insert into lc_metrics.app_admins (user_id) select id from auth.users where email = 'SEU_EMAIL';`
4. **Tokens** (no PC): `python tools/importar_tokens.py --conferir` mostra o que foi achado em `~/.gemini/config/<canal>/`, sem segredos.
   Depois: `python tools/importar_tokens.py --url https://ufcarqmpnxdugpmmyoiy.supabase.co --key <chave publicável> --email SEU_EMAIL`.
   Os arquivos do PC não são alterados. Pode rodar de novo sempre que reconectar uma conta no PC.
5. **Site**: em `index.html`, preencha `CLOUD.url` e `CLOUD.publishableKey` (a chave publicável pode ficar no site).
6. **Keep-alive** (opcional): variáveis `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` no GitHub Actions.
7. **PC**: desative a tarefa `LCStudios_SyncMetrics_30min` e a escuta do ntfy (`sync_on_demand.py`).
   O `publish_lc_studios.py` continua igual: ele ainda monta o catálogo (vídeos, filas) no `lc_info.json` ao publicar.

> **Tokens compartilhados com a publicação**: YouTube e Instagram podem ser usados pela nuvem e pelo PC ao mesmo tempo.
> No TikTok, a renovação pode trocar o refresh token. Se o PC publicar e renovar depois da nuvem (ou o contrário),
> uma das cópias pode ficar inválida. A nuvem marca a conta como "Reconectar" e basta rodar o passo 4 de novo.
> Diferença em relação ao PC: a conferência pelas páginas públicas (Playwright) não roda na nuvem.

## Testes locais (sem nenhum serviço do PC)

```bash
supabase/tests/reset_db.sh                      # Postgres local + migrações reais
deno test -A supabase/tests/sync.test.ts        # 6 cenários ponta a ponta
deno run -A supabase/tests/dev_server.ts        # prévia do dashboard em http://localhost:8787
```

As APIs das redes são simuladas em `tests/mock_apis.ts`. O resto (handlers, SQL, criptografia, limites) é o código real.
