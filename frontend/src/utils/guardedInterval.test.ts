import { afterEach, describe, expect, it, vi } from 'vitest';
import { startGuardedInterval } from './guardedInterval';

describe('startGuardedInterval', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps one interval, skips overlapping requests, and stops after cleanup', async () => {
    vi.useFakeTimers();
    let finishFirst!: () => void;
    const task = vi.fn()
      .mockImplementationOnce(() => new Promise<void>((resolve) => { finishFirst = resolve; }))
      .mockResolvedValue(undefined);
    const stop = startGuardedInterval(task, 20_000);

    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(task).toHaveBeenCalledTimes(1);

    finishFirst();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(task).toHaveBeenCalledTimes(2);

    stop();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(task).toHaveBeenCalledTimes(2);
  });
});
