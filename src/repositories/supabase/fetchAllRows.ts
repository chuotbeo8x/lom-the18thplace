// PostgREST caps every response at the project's `max_rows` (Supabase default: 1000)
// and truncates silently. List reads that feed the whole app must page until the
// server-reported total is reached, otherwise rows at the end of the sort order
// (for tasks: the latest due dates, i.e. upcoming work) disappear from the UI.

export const PAGE_SIZE = 1000;
// Safety stop for a misbehaving server; 200 pages = 200k rows per list.
const MAX_PAGES = 200;

export interface PageResult {
  data: Record<string, any>[] | null;
  error: unknown;
  count?: number | null;
}

/**
 * Fetch every row of a list query.
 *
 * `page(from, to, withCount)` must build a fresh query with a deterministic order
 * (end the order with a unique key) and apply `.range(from, to)`. Request the exact
 * count only when `withCount` is true, so it is computed once per read.
 *
 * Pages advance by the number of rows actually returned, so a server `max_rows`
 * lower than PAGE_SIZE is still read completely. `maxRows` stops early for
 * "newest N" reads. Rows that shift across a page
 * boundary because of a concurrent insert are de-duplicated by `keyOf`; Realtime
 * triggers a fresh read afterwards, so a concurrently deleted row converges too.
 */
export async function fetchAllRows(
  page: (from: number, to: number, withCount: boolean) => PromiseLike<PageResult>,
  keyOf: (row: Record<string, any>) => string,
  maxRows = Number.POSITIVE_INFINITY,
): Promise<Record<string, any>[]> {
  const rows: Record<string, any>[] = [];
  const seen = new Set<string>();
  let offset = 0;
  let total: number | null = null;

  for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex++) {
    const to = Math.min(offset + PAGE_SIZE, maxRows) - 1;
    const { data, error, count } = await page(offset, to, pageIndex === 0);
    if (error) throw error;
    const batch = data ?? [];
    if (pageIndex === 0) total = typeof count === 'number' ? count : null;

    for (const row of batch) {
      if (rows.length >= maxRows) break;
      const key = keyOf(row);
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push(row);
    }
    offset += batch.length;

    if (batch.length === 0 || rows.length >= maxRows) break;
    if (total !== null ? offset >= total : batch.length < PAGE_SIZE) break;
  }

  return rows;
}
