// Edge Function: accounts-admin  (deploy com --no-verify-jwt; valida o JWT e a tabela app_admins por conta própria)
import { connectDb, envFromDeno, verifySupabaseUser } from '../_shared/server.ts';
import { createAdminHandler } from './handler.ts';

Deno.serve(createAdminHandler({ connect: () => connectDb(), env: envFromDeno(), verifyUser: (t) => verifySupabaseUser(t) }));
