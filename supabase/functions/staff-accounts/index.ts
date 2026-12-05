import { changeOwnPassword, consumeStaffRateLimit, executeStaff } from './execute.ts';
// Deno resolves these pinned npm imports; this file is not in the Vite graph.
// @ts-ignore Deno npm specifier
import { createClient } from 'npm:@supabase/supabase-js@2.115.0';
// @ts-ignore Deno npm specifier
import postgres from 'npm:postgres@3.4.7';
// @ts-ignore Deno npm specifier
import bcrypt from 'npm:bcryptjs@2.4.3';
import { handler } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(fn: (req: Request) => Promise<Response>): void;
};

const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error('Missing server configuration');
  return v;
};

const auth = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch: (url: RequestInfo | URL, init?: RequestInit) =>
      fetch(url, { ...init, signal: AbortSignal.timeout(10000) }),
  },
});

const sql = postgres(env('SUPABASE_DB_URL'), {
  prepare: false,
  max: 5,
  connect_timeout: 10,
  idle_timeout: 20,
  ssl: 'require',
});

const JWT_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

Deno.serve(
  handler(
    {
      async authenticate(token) {
        if (!JWT_PATTERN.test(token)) return null;
        const { data, error } = await auth.auth.getUser(token);
        if (error || !data.user?.id) return null;
        return {
          userId: data.user.id,
          mustChangePassword: data.user.app_metadata?.must_change_password === true,
        };
      },
      execute: (actor, input) => executeStaff(sql, auth, actor, input),
      changeOwnPassword: (actor, password, options) =>
        changeOwnPassword(
          auth,
          actor,
          password,
          async (id, candidate) => {
            // Only the stored hash is read; the password itself is never sent to SQL.
            const [row] = await sql`select encrypted_password from auth.users where id=${id}::uuid`;
            const hash = row?.encrypted_password;
            if (typeof hash !== 'string' || !hash.startsWith('$2')) throw new Error('Unsupported password hash');
            return bcrypt.compare(candidate, hash);
          },
          {
            currentPassword: options?.currentPassword,
            revokeSessions: async (id) => {
              await sql`delete from auth.sessions where user_id = ${id}::uuid`;
            },
          }
        ),
      consumeRateLimit: (actor) => consumeStaffRateLimit(sql, actor),
    },
    {
      // Comma-separated, e.g. "https://lom.example.com,https://lom-preview.example.com".
      // In hosted Deno Deployments, fail closed if STAFF_ACCOUNTS_ALLOWED_ORIGINS is omitted.
      allowedOrigins: (Deno.env.get('STAFF_ACCOUNTS_ALLOWED_ORIGINS') ?? '').split(','),
      requireAllowedOrigins: Boolean(Deno.env.get('DENO_DEPLOYMENT_ID')),
    }
  )
);
