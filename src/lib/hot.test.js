import { afterEach, describe, expect, it, vi } from 'vitest';
import { resume, resumed, take } from './hot.js';

afterEach(() => vi.useRealTimers());

describe('resume', () => {
  it('starts at once where there is no viewer', () => {
    const start = vi.fn();
    resume(start, null);
    expect(start).toHaveBeenCalledTimes(1);
    expect(resumed()).toBe(false);
  });

  it('gives each thing the old page left once', () => {
    const start = vi.fn();
    resume(start, { ready: (go) => go({ tab: 'plan', zoneId: null }) });
    expect(start).toHaveBeenCalledTimes(1);
    expect(resumed()).toBe(true);
    expect(take('zoneId')).toBe(null);
    expect(take('tab')).toBe('plan');
    expect(take('tab')).toBe(undefined);
  });

  it('starts once, even when the viewer answers late or never', () => {
    vi.useFakeTimers();
    const start = vi.fn();
    let go;
    resume(start, { ready: (f) => { go = f; } });
    expect(start).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(start).toHaveBeenCalledTimes(1);
    go({ tab: 'costs' });
    expect(start).toHaveBeenCalledTimes(1);
    expect(take('tab')).toBe(undefined);
  });
});
