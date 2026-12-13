// Edge Function: sync-metrics
// POST com x-cron-secret (Supabase Cron, a cada 30 min) ou com o JWT de um admin (botão Atualizar).
// Deploy: supabase functions deploy sync-metrics --no-verify-jwt   (a função faz a própria autenticação)
import { connectDb, envFromDeno, verifySupabaseUser } from '../_shared/server.ts';
import { createHandler } from './handler.ts';

const allowed = (Deno.env.get('ALLOWED_ORIGINS') || 'https://twitchfalcon.github.io')
  .split(',').map((s) => s.trim()).filter(Boolean);

Deno.serve(createHandler({
  connect: () => connectDb(),
  env: envFromDeno(),
  fetch,
  verifyUser: (t) => verifySupabaseUser(t),
  allowedOrigins: allowed,
  manualCooldownS: Number(Deno.env.get('MANUAL_COOLDOWN_SECONDS') || 120),
  manualPerHour: Number(Deno.env.get('MANUAL_MAX_PER_HOUR') || 6),
}));
