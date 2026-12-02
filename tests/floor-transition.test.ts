import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FLOOR_HEIGHT_M,
  findGroundFloorIndex,
  floorDirection,
  floorElevationMap,
  resolveFloorElevation,
  sortFloorsByElevation
} from '../src/floor-elevation';
import {
  applyFloorTransitionEasing,
  applyFloorTransitionReducedMotion,
  DEFAULT_FLOOR_TRANSITION,
  normalizeFloorTransitionOptions
} from '../src/floor-transition-options';
import { FloorTransitionController } from '../src/floor-transition';
import { GhostMaterialCache } from '../src/floor-ghost';
import { MeshStandardMaterial } from 'three';
import type { MapFloor } from '../src/types';

const floors: MapFloor[] = [
  { id: 'l0', buildingId: 'b', label: 'Zemin', level: 0, unitsPerMeter: 1 },
  { id: 'b1', buildingId: 'b', label: 'B1', level: -1, unitsPerMeter: 1 },
  { id: 'l1', buildingId: 'b', label: '1', level: 1, elevation: 6, unitsPerMeter: 1 },
  { id: 'l2', buildingId: 'b', label: '2', level: 2, floorHeight: 5, unitsPerMeter: 1 }
];

describe('floor elevation resolver', () => {
  it('prefers explicit elevation over level', () => {
    expect(resolveFloorElevation(floors[2], { floors })).toBe(6);
  });

  it('uses level × floorHeight / default', () => {
    expect(resolveFloorElevation(floors[0], { floors })).toBe(0);
    expect(resolveFloorElevation(floors[1], { floors })).toBe(-DEFAULT_FLOOR_HEIGHT_M);
    expect(resolveFloorElevation(floors[3], { floors })).toBe(10);
  });

  it('sorts basement below ground and upper above', () => {
    const sorted = sortFloorsByElevation(floors);
    expect(sorted.map((f) => f.id)).toEqual(['b1', 'l0', 'l1', 'l2']);
    const map = floorElevationMap(floors);
    expect(map.get('l1')!).toBeGreaterThan(map.get('l0')!);
    expect(map.get('b1')!).toBeLessThan(map.get('l0')!);
  });

  it('finds ground floor index', () => {
    expect(findGroundFloorIndex(floors)).toBe(0);
  });

  it('direction is deterministic', () => {
    expect(floorDirection(0, 5.5)).toBe('up');
    expect(floorDirection(5.5, 0)).toBe('down');
    expect(floorDirection(0, 0)).toBe('same');
  });
});

describe('floor transition options', () => {
  it('normalizes defaults and clamps', () => {
    const opts = normalizeFloorTransitionOptions({ durationMs: 99999, adjacentOpacity: 2 });
    expect(opts.durationMs).toBe(8000);
    expect(opts.adjacentOpacity).toBe(1);
    expect(opts.mode).toBe('stack');
  });

  it('reduced motion shortens travel and disables camera travel', () => {
    const guarded = applyFloorTransitionReducedMotion(DEFAULT_FLOOR_TRANSITION, true);
    expect(guarded.mode).toBe('fade');
    expect(guarded.cameraTravel).toBe(false);
    expect(guarded.durationMs).toBeLessThanOrEqual(360);
  });

  it('easing is monotonic 0→1', () => {
    let prev = -1;
    for (let i = 0; i <= 10; i += 1) {
      const v = applyFloorTransitionEasing(i / 10, 'ease-in-out');
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(applyFloorTransitionEasing(0, 'ease-in-out')).toBe(0);
    expect(applyFloorTransitionEasing(1, 'ease-in-out')).toBe(1);
  });
});

describe('floor transition controller', () => {
  const elevations = new Map([
    ['l0', 0],
    ['l1', 5.5],
    ['l2', 11]
  ]);

  function start(from: string, to: string, mode: 'stack' | 'instant' | 'fade' = 'stack', reduced = false) {
    const controller = new FloorTransitionController();
    const events: string[] = [];
    const progresses: number[] = [];
    controller.setEvents({
      onStarted: () => events.push('started'),
      onProgress: (p) => progresses.push(p.progress),
      onCompleted: () => events.push('completed'),
      onInterrupted: () => events.push('interrupted')
    });
    const cameraFrom = { position: [10, 8, 12] as [number, number, number], target: [20, 0, -20] as [number, number, number] };
    const cameraTo = {
      position: [10, 8 + (elevations.get(to)! - elevations.get(from)!), 12] as [number, number, number],
      target: [20, elevations.get(to)!, -20] as [number, number, number]
    };
    const result = controller.start({
      fromFloorId: from,
      toFloorId: to,
      fromElevation: elevations.get(from)!,
      toElevation: elevations.get(to)!,
      orderedFloorIds: ['l0', 'l1', 'l2'],
      elevations,
      cameraFrom,
      cameraLift: {
        position: [10, 10, 14],
        target: [20, (elevations.get(from)! + elevations.get(to)!) / 2, -20]
      },
      cameraTo,
      separationUnits: 2.4,
      options: normalizeFloorTransitionOptions({ ...DEFAULT_FLOOR_TRANSITION, mode, durationMs: 400 }),
      prefersReducedMotion: reduced
    });
    return { controller, result, events, progresses };
  }

  it('reports up / down direction via events and settles interactive target', () => {
    const { controller, result, events } = start('l0', 'l1');
    expect(result.needsRender).toBe(true);
    expect(events).toContain('started');
    let last = result;
    for (let i = 0; i < 40; i += 1) {
      last = controller.tick(0.05);
      if (last.completed) break;
    }
    expect(last.completed).toBe(true);
    expect(events).toContain('completed');
    const target = last.floors.find((f) => f.floorId === 'l1');
    expect(target?.interactive).toBe(true);
    expect(target?.opacity).toBe(1);
  });

  it('instant mode completes immediately', () => {
    const { result, events } = start('l1', 'l0', 'instant');
    expect(result.completed).toBe(true);
    expect(result.needsFrame).toBe(false);
    expect(events).toEqual(['started', 'completed']);
  });

  it('interrupt leaves settled stack state', () => {
    const { controller, events } = start('l0', 'l2');
    controller.tick(0.05);
    const interrupted = controller.interrupt();
    expect(interrupted.interrupted).toBe(true);
    expect(events).toContain('interrupted');
    const target = interrupted.floors.find((f) => f.floorId === 'l2');
    expect(target?.interactive).toBe(true);
    expect(target?.ghost).toBe(false);
  });

  it('progress is monotonic', () => {
    const { controller, progresses } = start('l2', 'l0');
    for (let i = 0; i < 30; i += 1) {
      const tick = controller.tick(0.04);
      if (tick.completed) break;
    }
    for (let i = 1; i < progresses.length; i += 1) {
      expect(progresses[i]!).toBeGreaterThanOrEqual(progresses[i - 1]! - 1e-9);
    }
  });

  it('reduced motion disables camera travel samples', () => {
    const { controller, result } = start('l0', 'l1', 'stack', true);
    expect(result.cameraPosition?.[1]).toBe(8);
    const mid = controller.tick(0.1);
    // fade/reduced: camera stays at from
    expect(mid.cameraPosition?.[1]).toBeCloseTo(8, 5);
  });

  it('stack modes expose correct visibility', () => {
    const adjacent = FloorTransitionController.buildStackStates({
      activeFloorId: 'l1',
      orderedFloorIds: ['l0', 'l1', 'l2'],
      elevations,
      options: normalizeFloorTransitionOptions({ stackMode: 'adjacent', adjacentFloorCount: 1 })
    });
    expect(adjacent.filter((f) => f.visible).map((f) => f.floorId)).toEqual(['l0', 'l1', 'l2']);
    expect(adjacent.find((f) => f.floorId === 'l0')?.ghost).toBe(true);
    expect(adjacent.find((f) => f.floorId === 'l1')?.interactive).toBe(true);

    const single = FloorTransitionController.buildStackStates({
      activeFloorId: 'l1',
      orderedFloorIds: ['l0', 'l1', 'l2'],
      elevations,
      options: normalizeFloorTransitionOptions({ stackMode: 'single' })
    });
    expect(single.filter((f) => f.visible).map((f) => f.floorId)).toEqual(['l1']);
  });
});

describe('ghost material cache', () => {
  it('does not mutate original materials and restores visibility', () => {
    const cache = new GhostMaterialCache();
    const original = new MeshStandardMaterial({ color: 0xff0000, opacity: 1, transparent: false });
    const ghost = cache.acquire(original, 0.2, { depthWrite: false, desaturate: 0.7, role: 'unit-wall' }) as MeshStandardMaterial;
    expect(ghost).not.toBe(original);
    expect(original.opacity).toBe(1);
    expect(original.transparent).toBe(false);
    expect(ghost.opacity).toBe(0.2);
    expect(ghost.transparent).toBe(true);
    expect(ghost.depthWrite).toBe(false);
    const again = cache.acquire(original, 0.2, { depthWrite: false, desaturate: 0.7, role: 'unit-wall' });
    expect(again).toBe(ghost);
    cache.dispose();
    original.dispose();
  });
});

describe('floor transition camera bounds', () => {
  it('uses footprints only and keeps source+target in mid bounds', async () => {
    const { computeFloorTransitionBounds, footprintToBox3, fitCameraToFloorBounds } = await import(
      '../src/floor-transition-camera'
    );
    const source = {
      floorId: 'l0',
      elevation: 0,
      footprint: { outer: [[0, 0], [40, 0], [40, 30], [0, 30]] as const, holes: [] },
      voids: [{ outer: [[15, 10], [25, 10], [25, 20], [15, 20]] as const, holes: [] }]
    };
    const target = {
      floorId: 'l1',
      elevation: 5.5,
      footprint: source.footprint,
      voids: source.voids
    };
    const mid = computeFloorTransitionBounds(source, target, 0.35, 2.4);
    const sourceBox = footprintToBox3(source, 0);
    const targetBox = footprintToBox3(target, 0);
    expect(mid.min.y).toBeLessThanOrEqual(sourceBox.min.y + 0.1);
    expect(mid.max.y).toBeGreaterThanOrEqual(targetBox.min.y - 0.5);

    const pose = fitCameraToFloorBounds({
      source,
      target,
      progress: 1,
      separationOffset: 0,
      fillRatio: 0.76,
      cameraFov: 42,
      aspect: 16 / 9,
      azimuth: Math.PI / 4,
      polar: 1.05,
      maxDistance: 95
    });
    // Target roughly near footprint center
    expect(pose.target[0]).toBeGreaterThan(10);
    expect(pose.target[0]).toBeLessThan(30);
    expect(pose.position[1]).toBeGreaterThan(pose.target[1]);
  });
});
