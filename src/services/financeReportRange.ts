export type DatePreset = 'this_month' | 'last_month' | 'quarter' | 'all';

/** The "All" report reads back to here, so nothing older is left out without notice. */
export const REPORT_HISTORY_START = '2000-01-01T00:00:00.000Z';

export function getPresetBounds(preset: DatePreset, now: Date = new Date()): { fromMs: number; toMs: number } {
  if (preset === 'all') return { fromMs: -Infinity, toMs: Infinity };
  const y = now.getFullYear();
  const m = now.getMonth();
  if (preset === 'this_month') {
    return {
      fromMs: new Date(y, m, 1, 0, 0, 0, 0).getTime(),
      toMs: new Date(y, m + 1, 0, 23, 59, 59, 999).getTime(),
    };
  }
  if (preset === 'last_month') {
    return {
      fromMs: new Date(y, m - 1, 1, 0, 0, 0, 0).getTime(),
      toMs: new Date(y, m, 0, 23, 59, 59, 999).getTime(),
    };
  }
  const quarterStartMonth = Math.floor(m / 3) * 3;
  return {
    fromMs: new Date(y, quarterStartMonth, 1, 0, 0, 0, 0).getTime(),
    toMs: new Date(y, quarterStartMonth + 3, 0, 23, 59, 59, 999).getTime(),
  };
}

/** The period a report has to load (bookings, their payments and stock movements). */
export function presetLoadRange(preset: DatePreset, now: Date = new Date()): { from: string; to: string } {
  const bounds = getPresetBounds(preset, now);
  return {
    from: Number.isFinite(bounds.fromMs) ? new Date(bounds.fromMs).toISOString() : REPORT_HISTORY_START,
    to: Number.isFinite(bounds.toMs) ? new Date(bounds.toMs).toISOString() : now.toISOString(),
  };
}
