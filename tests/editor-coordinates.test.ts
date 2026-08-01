import { describe, expect, it } from 'vitest';
import { naturalSizeToPlanSize, planPointToScreen, screenPointToPlan } from '../src/editor';

describe('editor coordinate conversion', () => {
  it('normalizes natural image dimensions without changing aspect ratio', () => {
    expect(naturalSizeToPlanSize(1200, 600)).toEqual({ width: 100, height: 50 });
    expect(naturalSizeToPlanSize(400, 800)).toEqual({ width: 50, height: 100 });
  });

  it('converts between SVG screen and plan coordinates', () => {
    const rect = { left: 20, top: 40, width: 500, height: 250 };
    const plan = { width: 100, height: 50 };
    const point = screenPointToPlan(270, 165, rect, plan);
    expect(point).toEqual([50, 25]);
    expect(planPointToScreen(point, rect, plan)).toEqual([270, 165]);
  });
});
