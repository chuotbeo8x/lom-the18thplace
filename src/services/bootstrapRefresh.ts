// Discard stale snapshots after a newer refresh, auth change, or unmount.
export function createBootstrapRefresh<T>(load: () => Promise<T>, commit: (value: T) => void, fail: (error: unknown) => void) {
  let generation = 0;
  let active = true;
  return {
    invalidate() { generation++; },
    stop() { active = false; generation++; },
    async refresh() {
      const request = ++generation;
      try {
        const result = await load();
        if (active && generation === request) commit(result);
      } catch (error) {
        if (active && generation === request) fail(error);
      }
    },
  };
}
