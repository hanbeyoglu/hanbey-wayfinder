import { describe, expect, it } from 'vitest';
import { buildRouteArcLengthPath } from '../src/route-arc-length';
import {
  cameraLookAzimuth,
  compassRotationDegrees,
  computeRouteHeading,
  effectiveLookAhead,
  headingToCameraDirection,
  normalizeAngle,
  northHeading,
  shortestAngleDelta,
  smoothHeading
} from '../src/route-heading';
import { mapPointToWorld } from '../src/scene-math';
import { DEFAULT_ROUTE_CAMERA, normalizeRouteCamera, applyCameraReducedMotionGuard } from '../src/route-camera-options';
import { Vector3 } from 'three';
import type { RoutePoint } from '../src/routing-types';

describe('route heading math', () => {
  it('maps map axes to world headings correctly', () => {
    // Map +X → world +X → atan2(+, 0) = π/2
    const alongX: RoutePoint[] = [
      { floorId: 'f', position: [0, 0] },
      { floorId: 'f', position: [10, 0] }
    ];
    const pathX = buildRouteArcLengthPath(alongX, 0.1);
    expect(computeRouteHeading(pathX, 0, 4)).toBeCloseTo(Math.PI / 2, 5);

    // Map +Y → world −Z → atan2(0, −) = π
    const alongY: RoutePoint[] = [
      { floorId: 'f', position: [0, 0] },
      { floorId: 'f', position: [0, 10] }
    ];
    const pathY = buildRouteArcLengthPath(alongY, 0.1);
    const w0 = mapPointToWorld([0, 0], 0.1);
    const w1 = mapPointToWorld([0, 10], 0.1);
    expect(w1.z - w0.z).toBeLessThan(0);
    expect(computeRouteHeading(pathY, 0, 4)).toBeCloseTo(Math.PI, 5);

    // Map −X → −π/2
    const alongNegX: RoutePoint[] = [
      { floorId: 'f', position: [10, 0] },
      { floorId: 'f', position: [0, 0] }
    ];
    expect(computeRouteHeading(buildRouteArcLengthPath(alongNegX, 0.1), 0, 4)).toBeCloseTo(-Math.PI / 2, 5);
  });

  it('chooses shortest angle across ±π boundary', () => {
    // 0.9π → −0.9π en kısa yol +0.2π (π sınırından geçer)
    expect(shortestAngleDelta(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(0.2 * Math.PI, 5);
    expect(shortestAngleDelta(-Math.PI * 0.9, Math.PI * 0.9)).toBeCloseTo(-0.2 * Math.PI, 5);
    const half = shortestAngleDelta(0, Math.PI);
    expect(Math.abs(Math.abs(half) - Math.PI)).toBeLessThan(1e-9);
  });

  it('smoothHeading respects dead zone and max rotation speed', () => {
    const start = 0;
    const target = Math.PI / 2;
    const stuck = smoothHeading(start, 0.01, 0.016, {
      maxRotationSpeed: 70,
      smoothing: 0.14,
      deadZoneDegrees: 2
    });
    expect(stuck).toBe(0);

    let h = start;
    for (let i = 0; i < 10; i += 1) {
      h = smoothHeading(h, target, 0.05, {
        maxRotationSpeed: 70,
        smoothing: 0.14,
        deadZoneDegrees: 2
      });
    }
    // 10 * 0.05s * 70°/s = 35° max → still below 90°
    expect(h).toBeGreaterThan(0);
    expect(h).toBeLessThan(Math.PI / 2);
    expect(h).toBeLessThanOrEqual((70 * Math.PI) / 180 * 0.5 + 1e-6);
  });

  it('handles duplicate / zero-length segments', () => {
    const pts: RoutePoint[] = [
      { floorId: 'f', position: [2, 2] },
      { floorId: 'f', position: [2, 2] },
      { floorId: 'f', position: [2, 2] }
    ];
    const path = buildRouteArcLengthPath(pts, 0.1);
    expect(Number.isFinite(computeRouteHeading(path, 0, 4, 0.3))).toBe(true);
  });

  it('headingToCameraDirection stays behind walk direction without roll', () => {
    const out = new Vector3();
    headingToCameraDirection(Math.PI / 2, 42, out); // walking +X
    expect(out.x).toBeLessThan(0); // camera behind (−X)
    expect(out.y).toBeGreaterThan(0);
    expect(out.length()).toBeCloseTo(1, 5);
  });

  it('north compass and look azimuth are consistent', () => {
    expect(northHeading()).toBeCloseTo(Math.PI, 5);
    // Looking toward −Z (north): azimuth π, needle ~0
    const az = cameraLookAzimuth(0, 5, 0, 0); // from +Z looking to origin → toward −Z
    expect(az).toBeCloseTo(Math.PI, 5);
    expect(Math.abs(compassRotationDegrees(az))).toBeLessThan(1);
  });

  it('effectiveLookAhead scales with anticipation', () => {
    expect(effectiveLookAhead(4, 0.65)).toBeGreaterThan(4 * 0.55);
    expect(effectiveLookAhead(4, 0)).toBeLessThan(effectiveLookAhead(4, 1));
  });

  it('normalizeAngle wraps into (−π, π]', () => {
    expect(normalizeAngle(Math.PI * 3)).toBeCloseTo(Math.PI, 5);
    // −3π → π (aralık (−π, π]; −π ile π özdeş)
    expect(Math.abs(normalizeAngle(-Math.PI * 3))).toBeCloseTo(Math.PI, 5);
  });
});

describe('route orientation options', () => {
  it('defaults to heading-up', () => {
    expect(DEFAULT_ROUTE_CAMERA.orientation).toBe('heading-up');
    expect(DEFAULT_ROUTE_CAMERA.maxRotationSpeed).toBe(70);
    expect(DEFAULT_ROUTE_CAMERA.deadZoneDegrees).toBe(2);
    expect(DEFAULT_ROUTE_CAMERA.lookAheadDistance).toBe(4);
  });

  it('normalizes orientation modes', () => {
    expect(normalizeRouteCamera({ orientation: 'north-up' }).orientation).toBe('north-up');
    expect(normalizeRouteCamera({ orientation: 'overview' }).orientation).toBe('overview');
    expect(normalizeRouteCamera({ maxRotationSpeed: 999 }).maxRotationSpeed).toBeLessThanOrEqual(120);
  });

  it('reduced motion forces overview orientation', () => {
    const guarded = applyCameraReducedMotionGuard(
      normalizeRouteCamera({ orientation: 'heading-up', mode: 'start-to-end' }),
      true
    );
    expect(guarded.orientation).toBe('overview');
    expect(guarded.mode).toBe('overview');
  });
});
