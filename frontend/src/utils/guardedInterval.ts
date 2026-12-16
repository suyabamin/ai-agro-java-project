/** Runs asynchronous work on a single interval without overlapping requests. */
export function startGuardedInterval(task: () => Promise<unknown>, intervalMs: number): () => void {
  let active = true;
  let inFlight = false;
  const run = () => {
    if (!active || inFlight) return;
    inFlight = true;
    void Promise.resolve()
      .then(task)
      .catch(() => undefined)
      .finally(() => { inFlight = false; });
  };
  run();
  const timer = globalThis.setInterval(run, intervalMs);
  return () => {
    active = false;
    globalThis.clearInterval(timer);
  };
}
