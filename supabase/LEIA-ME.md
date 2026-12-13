# Métricas das redes na nuvem (Supabase)

Substitui **só** a coleta de métricas que rodava no PC (tarefa `LCStudios_SyncMetrics_30min` + aviso por ntfy).
Geração, edição e publicação de vídeos não foram tocadas.

## O que roda onde

| Peça | O que faz |
|---|---|
| **Supabase Cron** (`lc-sync-metricas-30min`) | Às :00 e :30 chama a Edge Function, com PC desligado e site fechado. |
| **Edge Function `sync-metrics`** | Consulta YouTube, Instagram e TikTok. Cada conta roda isolada: se uma falhar, as outras seguem. Renova tokens OAuth sozinha. Também atende o botão **Atualizar** (login + limite de frequência). |
| **Edge Function `accounts-admin`** | Recebe os tokens uma vez (script `tools/importar_tokens.py`) e lista o estado das contas, sem nunca devolver tokens. |
| **Database** | `metric_snapshots` (histórico a cada 30 min), `content_metrics` (top conteúdos), `sync_runs` e `sync_errors` (erros por plataforma), `private.oauth_credentials` (tokens criptografados com AES-GCM). |
| **Dashboard** (`index.html`) | Lê `get_social_dashboard()` (só leitura, sem tokens). O catálogo dos estúdios continua vindo do `lc_info.json`. |

## Limites respeitados

- **YouTube**: ~3 unidades por canal a cada execução. No pior caso (Cron + 6 manuais/hora o dia todo), fica bem abaixo de 10.000/dia.
- **Instagram**: as views de todos os posts vêm em **1 chamada** (field expansion de insights), para economizar o limite por hora da Meta. A renovação do token é tentada no máximo 1x por dia.
- **TikTok**: até 5 páginas de vídeos; o token (24 h) é renovado só quando falta menos de 1 h.
- **Botão Atualizar**: precisa de login de admin. Intervalo mínimo de 2 min, até 6 por hora, e não roda se já houver consulta em andamento. Ajuste com `MANUAL_COOLDOWN_SECONDS` / `MANUAL_MAX_PER_HOUR`.
- **Plano gratuito**: ~1.500 invocações/mês (limite: 500 mil). O histórico ocupa poucos MB por ano; depois de 90 dias fica 1 registro por dia. Nenhuma API de IA é usada.

## Implantação (uma vez)

```bash
# 1. Projeto (plano Free) e migrações
supabase link --project-ref <REF>
supabase db push

# 2. URL do projeto no Vault (o segredo do Cron já é gerado pela migração)
#    no SQL Editor:  select vault.create_secret('https://<REF>.supabase.co', 'lc_project_url');

# 3. Secrets das Edge Functions (ficam só no backend)
supabase secrets set TOKEN_ENCRYPTION_KEY=$(openssl rand -hex 32) \
  YOUTUBE_CLIENT_ID=... YOUTUBE_CLIENT_SECRET=... \
  META_APP_ID=... META_APP_SECRET=... \
  TIKTOK_CLIENT_KEY=... TIKTOK_CLIENT_SECRET=... \
  ALLOWED_ORIGINS=https://twitchfalcon.github.io
#    opcionais: YOUTUBE_API_KEY, GRAPH_API_VERSION (padrão v24.0)

# 4. Funções (fazem a própria autenticação)
supabase functions deploy sync-metrics --no-verify-jwt
supabase functions deploy accounts-admin --no-verify-jwt
```

5. **Login do botão**: em *Authentication → Users*, crie o seu usuário e desligue cadastros públicos. Depois, no SQL Editor:
   `insert into public.app_admins (user_id) select id from auth.users where email = 'SEU_EMAIL';`
6. **Tokens**: copie `tools/tokens.exemplo.json` para `tools/tokens.json`, cole os tokens que o sistema do PC já usa e rode
   `python tools/importar_tokens.py tools/tokens.json --url https://<REF>.supabase.co --key <chave publicável> --email SEU_EMAIL`.
   Depois apague o `tokens.json`.
7. **Site**: em `index.html`, preencha `CLOUD.url` e `CLOUD.publishableKey`. A chave publicável pode ficar no site.
8. **Keep-alive** (opcional): em *GitHub → Settings → Variables*, crie `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`.
9. **PC**: desligue só a parte de métricas da tarefa local. O resto do `lc_info.json` (vídeos, filas) continua igual.

> **TikTok**: ao renovar, o TikTok pode trocar o refresh token. Se o módulo de publicação do PC usa o **mesmo** token, ele pode deixar de funcionar.
> O mais seguro é autorizar o app de novo só para a nuvem e importar esse token separado.

## Testes locais (sem nenhum serviço do PC)

```bash
supabase/tests/reset_db.sh                      # Postgres local + migrações reais
deno test -A supabase/tests/sync.test.ts        # 6 cenários ponta a ponta
deno run -A supabase/tests/dev_server.ts        # prévia do dashboard em http://localhost:8787
```

As APIs das redes são simuladas em `tests/mock_apis.ts`. O resto (handlers, SQL, criptografia, limites) é o código real.
