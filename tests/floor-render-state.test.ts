import { describe, expect, it } from 'vitest';
import { resolveFloorRenderState, resolveAllFloorRenderStates } from '../src/floor-render-state';
import { DEFAULT_FLOOR_OVERVIEW } from '../src/floor-overview-options';

describe('resolveFloorRenderState', () => {
  it('single mode only activates one floor', () => {
    const a = resolveFloorRenderState('a', 0, { mode: 'single', activeFloorId: 'a' });
    const b = resolveFloorRenderState('b', 5, { mode: 'single', activeFloorId: 'a' });
    expect(a.groupVisible).toBe(true);
    expect(a.interactive).toBe(true);
    expect(b.groupVisible).toBe(false);
    expect(b.labelsVisible).toBe(false);
  });

  it('building-overview highlights location and destination only', () => {
    const ys = new Map([
      ['b1', -7],
      ['l0', 0],
      ['l1', 7.5],
      ['l2', 15]
    ]);
    const states = resolveAllFloorRenderStates(
      ['b1', 'l0', 'l1', 'l2'],
      new Map([
        ['b1', -5.5],
        ['l0', 0],
        ['l1', 5.5],
        ['l2', 11]
      ]),
      {
        mode: 'building-overview',
        visibleFloorIds: ['b1', 'l0', 'l1', 'l2'],
        hoveredFloorId: 'l1',
        focusedFloorId: 'l0',
        highlight: {
          locationFloorId: 'l0',
          activeFloorId: 'l1',
          hoveredFloorId: 'l1',
          selectedFloorId: null,
          destinationFloorId: 'l2'
        },
        overviewYs: ys,
        options: DEFAULT_FLOOR_OVERVIEW
      },
      { x: 1, z: 0 },
      1
    );
    const byId = Object.fromEntries(states.map((s) => [s.floorId, s]));
    expect(byId.l0!.overviewRole).toBe('location');
    expect(byId.l0!.opacity).toBe(DEFAULT_FLOOR_OVERVIEW.selectedOpacity);
    expect(byId.l0!.applyGhostMaterial).toBe(false);
    expect(byId.l2!.overviewRole).toBe('destination');
    expect(byId.l1!.overviewRole).toBe('hovered');
    expect(byId.l1!.offsetX).toBeGreaterThan(0);
    expect(byId.b1!.overviewRole).toBe('normal');
    expect(byId.b1!.opacity).toBe(DEFAULT_FLOOR_OVERVIEW.nonHoveredOpacity);
  });

  it('active floor alone is normal in overview (no last-viewed mark)', () => {
    const state = resolveFloorRenderState(
      'l1',
      5.5,
      {
        mode: 'building-overview',
        visibleFloorIds: ['l0', 'l1'],
        hoveredFloorId: null,
        focusedFloorId: null,
        highlight: {
          locationFloorId: null,
          activeFloorId: 'l1',
          hoveredFloorId: null,
          selectedFloorId: null,
          destinationFloorId: null
        },
        overviewYs: new Map([
          ['l0', 0],
          ['l1', 7.5]
        ]),
        options: DEFAULT_FLOOR_OVERVIEW
      }
    );
    expect(state.overviewRole).toBe('normal');
    expect(state.opacity).toBe(DEFAULT_FLOOR_OVERVIEW.nonHoveredOpacity);
  });
});
