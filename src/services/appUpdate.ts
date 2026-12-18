/**
 * One shared place for "this tab is running an older build than the server".
 *
 * A tab that stays open across a deploy keeps the old JavaScript. It then fails
 * in two ways: a screen's code file (hashed name) no longer exists, or the old
 * code calls a database function that the new release renamed. Both are fixed
 * by reloading the page, so both are recognised here and shown the same way.
 */

const STALE_BUILD_PATTERN = new RegExp(
  [
    'failed to fetch dynamically imported module',
    'error loading dynamically imported module',
    'importing a module script failed',
    'unable to preload css',
    'chunkloaderror',
    'loading (css )?chunk [\\w-]+ failed',
    "'text/html' is not a valid javascript mime type",
    'pgrst202',
    'could not find the function',
  ].join('|'),
  'i',
);

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name} ${error.message}`;
  if (typeof error === 'string') return error;
  const record = error as { message?: unknown; code?: unknown } | null | undefined;
  return [record?.code, record?.message].filter((part) => typeof part === 'string').join(' ');
}

/** True when the error means the open tab is on an older build than the server. */
export function isStaleBuildError(error: unknown): boolean {
  return STALE_BUILD_PATTERN.test(errorText(error));
}

/** Build id baked in at build time (see vite.config.ts); 'dev' outside a build. */
export const CURRENT_BUILD_ID: string =
  typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__ ? __APP_BUILD_ID__ : 'dev';

export const VERSION_FILE_PATH = '/version.json';

/** Reads the build id the server is serving now; null when it cannot be read. */
export async function fetchServerBuildId(fetcher: typeof fetch = fetch): Promise<string | null> {
  try {
    const response = await fetcher(`${VERSION_FILE_PATH}?t=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const body = (await response.json()) as { buildId?: unknown };
    return typeof body.buildId === 'string' && body.buildId ? body.buildId : null;
  } catch {
    return null;
  }
}

/** True when the server has a different build than this tab. Never true in dev. */
export async function hasNewerBuild(fetcher: typeof fetch = fetch, currentBuildId = CURRENT_BUILD_ID): Promise<boolean> {
  if (currentBuildId === 'dev') return false;
  const serverBuildId = await fetchServerBuildId(fetcher);
  return serverBuildId !== null && serverBuildId !== currentBuildId;
}
