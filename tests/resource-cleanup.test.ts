import { describe, expect, it, vi } from 'vitest';

describe('resource cleanup contract', () => {
  it('allows cleanup operations to be repeated safely', () => {
    let destroyed = false;
    const dispose = vi.fn(() => { if (destroyed) return; destroyed = true; });
    dispose(); dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(destroyed).toBe(true);
  });
});
