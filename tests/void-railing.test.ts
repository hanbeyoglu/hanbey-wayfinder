import { describe, expect, it } from 'vitest';
import {
  buildClosedBoundarySegments,
  ensurePolygonWinding,
  getPolygonWinding,
  normalizeClosedPolygon,
  perimeterLength,
  polygonHasSelfIntersection,
  validateBoundaryContinuity
} from '../src/polygon-normalize';
import {
  buildVoidRailingWalls,
  diagnoseVoidRailing,
  localizedOpeningOnEdge,
  mergeBoundaryIntervals,
  openingAlongRing,
  projectPointOntoBoundary,
  reprojectOpeningOnNormalizedRing,
  splitBoundaryInterval,
  subtractBoundaryIntervals
} from '../src/void-railing';
import {
  atriumEastLobe,
  atriumWestLobe,
  buildDemoAtriumOpenings,
  buildDemoAtriumRailings,
  demoAtriumVoids,
  demoEscalatorFacilityRingWidth,
  demoEscalatorOpeningWidth,
  diagnoseDemoAtriumRailings,
  DEMO_ATRIUM_VOID_IDS,
  DEMO_BRIDGE_ACCESS_WIDTH
} from '../demo/facility-openings';
import { validateRing } from '../src/validation';

describe('polygon normalize', () => {
  it('removes duplicate closing point', () => {
    const ring = normalizeClosedPolygon([
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
      [0, 0]
    ]);
    expect(ring).toEqual([
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3]
    ]);
  });

  it('normalizes void winding deterministically to ccw', () => {
    const cw = [
      [0, 0],
      [0, 2],
      [3, 2],
      [3, 0]
    ] as const;
    expect(getPolygonWinding(cw)).toBe('cw');
    const normalized = ensurePolygonWinding(cw, 'ccw');
    expect(getPolygonWinding(normalized)).toBe('ccw');
  });

  it('detects self-intersecting rings', () => {
    expect(
      polygonHasSelfIntersection([
        [0, 0],
        [4, 0],
        [0, 4],
        [4, 4]
      ])
    ).toBe(true);
  });

  it('builds continuous closed boundary segments', () => {
    const segments = buildClosedBoundarySegments([
      [0, 0],
      [10, 0],
      [10, 5],
      [0, 5]
    ]);
    expect(segments.length).toBe(4);
    expect(validateBoundaryContinuity(segments)).toEqual([]);
    expect(perimeterLength(segments)).toBeCloseTo(30, 5);
  });
});

describe('subtractBoundaryIntervals', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10]
  ] as const;

  it('removes only the overlapping middle of a segment and keeps both sides', () => {
    const segments = buildClosedBoundarySegments(square);
    const south = segments.find((s) => Math.abs(s.start[1]) < 1e-6 && Math.abs(s.end[1]) < 1e-6)!;
    expect(south.length).toBeCloseTo(10, 5);
    const kept = subtractBoundaryIntervals(segments, [
      { start: south.fromDistance + 3, end: south.fromDistance + 7, perimeter: 40 }
    ]);
    const southKept = kept.filter((k) => k.sourceSegmentIndex === south.index);
    expect(southKept).toHaveLength(2);
    expect(southKept[0]!.length).toBeCloseTo(3, 5);
    expect(southKept[1]!.length).toBeCloseTo(3, 5);
    expect(kept.reduce((s, k) => s + k.length, 0)).toBeCloseTo(36, 5);
  });

  it('resolves wrap-around openings', () => {
    const segments = buildClosedBoundarySegments(square);
    const perimeter = perimeterLength(segments);
    const kept = subtractBoundaryIntervals(segments, [
      { start: perimeter - 2, end: 2, perimeter }
    ]);
    const open = perimeter - kept.reduce((s, k) => s + k.length, 0);
    expect(open).toBeCloseTo(4, 5);
    expect(kept.every((k) => k.length > 0)).toBe(true);
  });

  it('merges overlapping openings deterministically', () => {
    const merged = mergeBoundaryIntervals(
      [
        { start: 1, end: 4, perimeter: 40 },
        { start: 3, end: 6, perimeter: 40 },
        { start: 10, end: 12, perimeter: 40 }
      ],
      40
    );
    expect(merged).toEqual([
      { start: 1, end: 6 },
      { start: 10, end: 12 }
    ]);
  });

  it('splitBoundaryInterval handles wrap', () => {
    expect(splitBoundaryInterval({ start: 35, end: 2, perimeter: 40 })).toEqual([
      { start: 35, end: 40 },
      { start: 0, end: 2 }
    ]);
  });

  it('does not produce zero-length railing segments', () => {
    const segments = buildClosedBoundarySegments(square);
    const kept = subtractBoundaryIntervals(segments, [
      { start: 0, end: 0.00001, perimeter: 40 }
    ], 1e-3);
    expect(kept.every((k) => k.length > 1e-3)).toBe(true);
  });
});

describe('void railing openings', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10]
  ] as const;

  it('ignores openings belonging to another voidId', () => {
    const result = buildVoidRailingWalls({
      voidId: 'sq',
      floorId: 'f0',
      ring: square,
      openings: [
        openingAlongRing(square, [3, 0], [7, 0], {
          id: 'other',
          voidId: 'other-void',
          role: 'access'
        })
      ]
    });
    expect(result.coverageRatio).toBeCloseTo(1, 5);
    expect(result.openLength).toBe(0);
  });

  it('reprojects openings after normalize / winding flip', () => {
    const cw = [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0]
    ] as const;
    const opening = openingAlongRing(cw, [3, 0], [7, 0], {
      id: 'south',
      voidId: 'sq',
      role: 'access'
    });
    const normalized = ensurePolygonWinding(cw, 'ccw');
    const reproj = reprojectOpeningOnNormalizedRing(opening, normalized, [3, 0], [7, 0]);
    const result = buildVoidRailingWalls({
      voidId: 'sq',
      floorId: 'f0',
      ring: cw,
      openings: [reproj]
    });
    expect(result.openLength).toBeCloseTo(4, 1);
    expect(result.coverageRatio).toBeGreaterThan(0.85);
  });

  it('rejects unreliable oversized openings and keeps full railing', () => {
    const result = buildVoidRailingWalls({
      voidId: 'sq',
      floorId: 'f0',
      ring: square,
      openings: [
        openingAlongRing(square, [0, 0], [10, 0], {
          id: 'huge',
          voidId: 'sq',
          role: 'bridge'
        })
      ],
      // force: south edge alone is 25% — raise threshold sensitivity
      maxSingleOpeningRatio: 0.2
    });
    expect(result.warnings.some((w) => w.includes('unreliable'))).toBe(true);
    expect(result.coverageRatio).toBeCloseTo(1, 5);
    expect(result.openLength).toBe(0);
  });

  it('warns when coverage falls below minimum', () => {
    const result = buildVoidRailingWalls({
      voidId: 'sq',
      floorId: 'f0',
      ring: square,
      openings: [
        localizedOpeningOnEdge(square, [0, 0], [10, 0], 8, {
          id: 'wide',
          voidId: 'sq',
          role: 'access'
        })
      ],
      minCoverageRatio: 0.9,
      maxSingleOpeningRatio: 0.5
    });
    expect(result.coverageRatio).toBeLessThan(0.9);
    expect(result.warnings.some((w) => w.includes('below minimum'))).toBe(true);
  });

  it('omits railing only inside localized opening interval', () => {
    const opening = localizedOpeningOnEdge(square, [0, 0], [10, 0], 4, {
      id: 'door',
      voidId: 'sq',
      role: 'access'
    });
    const result = buildVoidRailingWalls({
      voidId: 'sq',
      floorId: 'f0',
      ring: square,
      openings: [opening]
    });
    expect(result.openLength).toBeCloseTo(4, 1);
    expect(result.keptSegments.length).toBeGreaterThan(1);
  });
});

describe('demo atrium railing coverage', () => {
  it('keeps coverage in the accepted band and openings local', () => {
    const diagnoses = diagnoseDemoAtriumRailings();
    for (const d of diagnoses) {
      expect(d.coverageRatio).toBeGreaterThanOrEqual(0.85);
      expect(d.coverageRatio).toBeLessThanOrEqual(0.98);
      for (const removed of d.removed) {
        expect(removed.length).toBeLessThanOrEqual(DEMO_BRIDGE_ACCESS_WIDTH + 0.15);
        if (removed.role === 'escalator') {
          expect(removed.length).toBeLessThanOrEqual(demoEscalatorOpeningWidth() + 0.05);
        }
      }
    }
    const center = diagnoses.find((d) => d.voidId === DEMO_ATRIUM_VOID_IDS.center)!;
    expect(center.removed.some((r) => r.role === 'escalator')).toBe(true);
    expect(center.removed.some((r) => r.role === 'bridge')).toBe(true);
  });

  it('escalator opening width is bank opening, not facility ring bounds', () => {
    const bank = demoEscalatorOpeningWidth();
    const facility = demoEscalatorFacilityRingWidth();
    expect(bank).toBeLessThan(facility);
    expect(bank).toBeGreaterThan(1.5);
    expect(bank).toBeLessThan(3.5);
  });

  it('demo voids validate and have no triangulation-breaking self-intersections', () => {
    for (const voidGeom of demoAtriumVoids) {
      expect(() => validateRing(voidGeom.outer, 'demo-void')).not.toThrow();
      expect(polygonHasSelfIntersection(voidGeom.outer)).toBe(false);
    }
    expect(buildDemoAtriumRailings().length).toBeGreaterThanOrEqual(3);
  });

  it('diagnose table exposes removed opening attribution', () => {
    const openings = buildDemoAtriumOpenings();
    const d = diagnoseVoidRailing({
      voidId: DEMO_ATRIUM_VOID_IDS.west,
      floorId: 'gallery-l0',
      ring: atriumWestLobe.outer,
      openings
    });
    expect(d.boundarySegmentCount).toBeGreaterThan(0);
    expect(d.railingSegmentCount).toBeGreaterThan(0);
    expect(d.removed.length).toBeGreaterThan(0);
    expect(d.removed[0]!.openingId).toBe('open-west-bridge');
    expect(d.removed[0]!.role).toBe('bridge');
  });

  it('projectPointOntoBoundary stays stable after normalize', () => {
    const ring = ensurePolygonWinding(normalizeClosedPolygon(atriumEastLobe.outer), 'ccw');
    const segments = buildClosedBoundarySegments(ring);
    const hit = projectPointOntoBoundary(segments, [42.8, 22.6]);
    expect(hit.planarDistance).toBeLessThan(0.05);
  });

  it('center / west / east openings do not cross-contaminate', () => {
    const openings = buildDemoAtriumOpenings();
    const west = buildVoidRailingWalls({
      voidId: DEMO_ATRIUM_VOID_IDS.west,
      floorId: 'gallery-l0',
      ring: atriumWestLobe.outer,
      openings
    });
    const east = buildVoidRailingWalls({
      voidId: DEMO_ATRIUM_VOID_IDS.east,
      floorId: 'gallery-l0',
      ring: atriumEastLobe.outer,
      openings
    });
    expect(west.removedSpans.every((s) => s.openingId.includes('west'))).toBe(true);
    expect(east.removedSpans.every((s) => s.openingId.includes('east'))).toBe(true);
    expect(west.openLength).toBeLessThan(west.perimeter * 0.15);
    expect(east.openLength).toBeLessThan(east.perimeter * 0.15);
  });
});
