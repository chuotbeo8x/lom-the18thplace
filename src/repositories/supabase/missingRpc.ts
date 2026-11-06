// A newer RPC may not be deployed yet when the frontend ships first (e.g. the
// frontend auto-deploys on merge while migrations are applied separately).
// PostgREST reports an unknown function as PGRST202; Postgres as 42883.
export function isMissingRpc(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code === 'PGRST202' || code === '42883';
}
