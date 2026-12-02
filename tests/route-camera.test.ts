import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  applyCameraReducedMotionGuard,
  cameraOptionsForAnimationPreset,
  computeTravelDurationMs,
  DEFAULT_ROUTE_APPEARANCE,
  DEFAULT_ROUTE_CAMERA,
  GUIDANCE_SPEED_PRESETS,
  mergeRouteAppearance,
  normalizeRouteCamera,
  PROXIMITY_FOLLOW_HEIGHT,
  PROXIMITY_ZOOM,
  proximityToZoom,
  resolveRouteAppearancePreset,
  zoomToProximity
} from '../src/route-animation-options';
import {
  RouteCameraController,
  activeInstructionIndex,
  captureCameraPose,
  computeRouteCameraWindow
} from '../src/route-camera-controller';
import { buildRouteArcLengthPath, sampleAtProgress } from '../src/route-arc-length';
import type { RoutePoint } from '../src/routing-types';
import { normalizeRouteCamera as normalizeCam } from '../src/route-camera-options';

const straight: RoutePoint[] = [
  { floorId: 'f', position: [0, 0] },
  { floorId: 'f', position: [20, 0] }
];

const winding: RoutePoint[] = [
  { floorId: 'f', position: [0, 0] },
  { floorId: 'f', position: [8, 0] },
  { floorId: 'f', position: [8, 6] },
  { floorId: 'f', position: [14, 6] },
  { floorId: 'f', position: [14, 12] }
];

function bindController(
  points: RoutePoint[],
  mode: 'overview' | 'start-to-end' | 'follow' | 'none' = 'start-to-end',
  extras: Partial<typeof DEFAULT_ROUTE_CAMERA> = {},
  unitsPerMeter?: number
) {
  const controller = new RouteCameraController();
  const path = buildRouteArcLengthPath(points, 0.1);
  const routeBounds = new Box3();
  for (const sample of path.samples) routeBounds.expandByPoint(sample.position);
  const destBounds = new Box3().setFromCenterAndSize(
    path.samples[path.samples.length - 1]?.position.clone() ?? new Vector3(),
    new Vector3(3, 1.5, 3)
  );
  const options = normalizeCam({
    ...DEFAULT_ROUTE_CAMERA,
    mode,
    introDurationMs: 80,
    arrivalDurationMs: 80,
    ...extras
  });
  controller.bind({
    points,
    elevation: 0.1,
    destination: {
      label: 'Target',
      nodeId: 'n-end',
      spaceId: 'space-1',
      bounds: destBounds
    },
    options,
    respectReducedMotion: true,
    prefersReducedMotion: false,
    routeBounds,
    cameraDirection: new Vector3(0.7, 1, 1),
    viewportWidth: 800,
    viewportHeight: 600,
    routeDistancePlanUnits: path.totalLength,
    unitsPerMeter
  });
  return { controller, path, options };
}

describe('route camera options', () => {
  it('defaults to distance-based normal + balanced', () => {
    expect(DEFAULT_ROUTE_CAMERA.mode).toBe('start-to-end');
    expect(DEFAULT_ROUTE_CAMERA.guidanceSpeed).toBe('normal');
    expect(DEFAULT_ROUTE_CAMERA.proximity).toBe('balanced');
    expect(DEFAULT_ROUTE_CAMERA.orientation).toBe('heading-up');
    expect(DEFAULT_ROUTE_CAMERA.speed).toBe(4);
    expect(DEFAULT_ROUTE_CAMERA.minDurationMs).toBe(3500);
    expect(DEFAULT_ROUTE_CAMERA.maxDurationMs).toBe(9000);
    expect(DEFAULT_ROUTE_CAMERA.zoom).toBeCloseTo(1.08, 2);
    expect(DEFAULT_ROUTE_CAMERA.explicitTravelDuration).toBe(false);
    expect(DEFAULT_ROUTE_APPEARANCE.camera.proximity).toBe('balanced');
  });

  it('clamps invalid camera values', () => {
    const normalized = normalizeRouteCamera({
      introDurationMs: -50,
      speed: 99,
      zoom: 10,
      followHeight: 0.1,
      lookAheadDistance: 100,
      cameraPadding: { left: -5, top: 999 }
    });
    expect(normalized.introDurationMs).toBe(0);
    expect(normalized.speed).toBeLessThanOrEqual(12);
    expect(normalized.zoom).toBeLessThanOrEqual(1.35);
    expect(normalized.followHeight).toBeGreaterThanOrEqual(5);
    expect(normalized.lookAheadDistance).toBeLessThanOrEqual(18);
    expect(normalized.cameraPadding.left).toBe(0);
  });

  it('maps animation presets to speed/proximity', () => {
    expect(cameraOptionsForAnimationPreset('guided').guidanceSpeed).toBe('normal');
    expect(cameraOptionsForAnimationPreset('calm').guidanceSpeed).toBe('slow');
    expect(cameraOptionsForAnimationPreset('dynamic').mode).toBe('follow');
    expect(cameraOptionsForAnimationPreset('accessible').proximity).toBe('wide');
    const calm = resolveRouteAppearancePreset('calm');
    expect(calm.camera.guidanceSpeed).toBe('slow');
  });

  it('forces overview under reduced motion without aggressive zoom', () => {
    const guarded = applyCameraReducedMotionGuard(
      normalizeRouteCamera({ mode: 'follow', proximity: 'close' }),
      true
    );
    expect(guarded.mode).toBe('overview');
    expect(guarded.proximity).toBe('wide');
    expect(guarded.zoom).toBeLessThanOrEqual(PROXIMITY_ZOOM.wide + 0.01);
  });

  it('accepts far/near aliases as wide/close', () => {
    expect(normalizeRouteCamera({ proximity: 'far' as never }).proximity).toBe('wide');
    expect(normalizeRouteCamera({ proximity: 'near' as never }).proximity).toBe('close');
    expect(proximityToZoom('wide')).toBeLessThan(proximityToZoom('balanced'));
    expect(proximityToZoom('close')).toBeGreaterThan(proximityToZoom('balanced'));
    expect(zoomToProximity(1.08)).toBe('balanced');
  });

  it('merges camera into route appearance', () => {
    const merged = mergeRouteAppearance(DEFAULT_ROUTE_APPEARANCE, {
      camera: { mode: 'follow', proximity: 'close' }
    });
    expect(merged.camera.mode).toBe('follow');
    expect(merged.camera.proximity).toBe('close');
  });
});

describe('distance-based travel duration', () => {
  const base = normalizeRouteCamera({
    guidanceSpeed: 'normal',
    explicitTravelDuration: false
  });

  it('clamps short routes to min duration', () => {
    const ms = computeTravelDurationMs(base, 5, 1);
    expect(ms).toBe(base.minDurationMs);
    expect(ms).toBe(GUIDANCE_SPEED_PRESETS.normal.minDurationMs);
  });

  it('computes mid-length routes from speed', () => {
    const ms = computeTravelDurationMs(base, 20, 1);
    expect(ms).toBe(Math.round((20 / 4) * 1000));
    expect(ms).toBeGreaterThan(base.minDurationMs);
    expect(ms).toBeLessThan(base.maxDurationMs);
  });

  it('clamps long routes to max duration', () => {
    const ms = computeTravelDurationMs(base, 100, 1);
    expect(ms).toBe(base.maxDurationMs);
  });

  it('uses unitsPerMeter calibration', () => {
    // 40 plan units / 2 upm = 20 m → 5000 ms at 4 m/s
    const ms = computeTravelDurationMs(base, 40, 2);
    expect(ms).toBe(5000);
  });

  it('falls back when unitsPerMeter missing', () => {
    const ms = computeTravelDurationMs(base, 20, undefined);
    expect(ms).toBe(5000);
  });

  it('applies slow/normal/fast presets', () => {
    const slow = computeTravelDurationMs(
      normalizeRouteCamera({ guidanceSpeed: 'slow', explicitTravelDuration: false }),
      20,
      1
    );
    const normal = computeTravelDurationMs(
      normalizeRouteCamera({ guidanceSpeed: 'normal', explicitTravelDuration: false }),
      20,
      1
    );
    const fast = computeTravelDurationMs(
      normalizeRouteCamera({ guidanceSpeed: 'fast', explicitTravelDuration: false }),
      20,
      1
    );
    expect(slow).toBeGreaterThan(normal);
    expect(normal).toBeGreaterThan(fast);
    expect(slow).toBeCloseTo(20 / 2.5 * 1000);
    expect(fast).toBeCloseTo(20 / 6 * 1000);
  });

  it('honors explicit legacy travelDurationMs', () => {
    const ms = computeTravelDurationMs(
      normalizeRouteCamera({
        travelDurationMs: 2200,
        explicitTravelDuration: true,
        minDurationMs: 1000,
        maxDurationMs: 9000
      }),
      100,
      1
    );
    expect(ms).toBe(2200);
  });
});

describe('route camera path + framing', () => {
  it('starts at route start and ends at destination', () => {
    const { path } = bindController(straight);
    const start = new Vector3();
    const end = new Vector3();
    const tan = new Vector3();
    sampleAtProgress(path, 0, start, tan);
    sampleAtProgress(path, 1, end, tan);
    expect(start.x).toBeCloseTo(0, 1);
    expect(end.x).toBeCloseTo(20, 1);
  });

  it('uses resolved distance-based duration (not 1800ms default)', () => {
    const { controller } = bindController(straight, 'start-to-end', {
      explicitTravelDuration: false,
      guidanceSpeed: 'normal'
    }, 1);
    expect(controller.getResolvedTravelDurationMs()).toBeGreaterThanOrEqual(3500);
  });

  it('wide > balanced > close follow heights', () => {
    expect(PROXIMITY_FOLLOW_HEIGHT.wide).toBeGreaterThan(PROXIMITY_FOLLOW_HEIGHT.balanced);
    expect(PROXIMITY_FOLLOW_HEIGHT.balanced).toBeGreaterThan(PROXIMITY_FOLLOW_HEIGHT.close);
  });

  it('dynamic window includes look-ahead past next turn', () => {
    const path = buildRouteArcLengthPath(winding, 0.1);
    const opts = normalizeRouteCamera({ proximity: 'balanced' });
    const window = { fromDistance: 0, toDistance: 0, bounds: new Box3() };
    computeRouteCameraWindow(path, 0.15, opts, window);
    expect(window.toDistance).toBeGreaterThan(window.fromDistance);
    expect(window.bounds.isEmpty()).toBe(false);
  });

  it('follows arc-length without leapfrogging reveal', () => {
    const camera = new PerspectiveCamera(45, 800 / 600, 0.1, 200);
    const target = new Vector3();
    const { controller } = bindController(winding, 'start-to-end', {
      introDurationMs: 0,
      explicitTravelDuration: true,
      travelDurationMs: 500,
      arrivalDurationMs: 50,
      minDurationMs: 100,
      maxDurationMs: 2000
    });
    controller.play(camera, target);
    let lastProgress = -1;
    let lastReveal = -1;
    for (let i = 0; i < 40; i += 1) {
      const tick = controller.tick(0.05, camera, target);
      expect(tick.routeProgress).toBeGreaterThanOrEqual(lastProgress - 1e-6);
      lastProgress = tick.routeProgress;
      if (tick.revealProgress !== null) {
        expect(tick.revealProgress).toBeGreaterThanOrEqual(tick.routeProgress - 1e-3);
        expect(tick.revealProgress).toBeGreaterThanOrEqual(lastReveal - 1e-6);
        lastReveal = tick.revealProgress;
      }
      expect(camera.position.y).toBeGreaterThanOrEqual(3.4);
    }
  });

  it('retargets speed without regressing progress', () => {
    const camera = new PerspectiveCamera(45, 1.3, 0.1, 200);
    const target = new Vector3();
    const { controller } = bindController(straight, 'start-to-end', {
      introDurationMs: 0,
      explicitTravelDuration: true,
      travelDurationMs: 2000,
      minDurationMs: 500,
      maxDurationMs: 9000,
      arrivalDurationMs: 50
    }, 1);
    controller.play(camera, target);
    for (let i = 0; i < 10; i += 1) controller.tick(0.05, camera, target);
    const before = controller.getCurrentRouteProgress();
    expect(before).toBeGreaterThan(0);
    controller.setOptions(
      normalizeRouteCamera({
        guidanceSpeed: 'slow',
        explicitTravelDuration: false,
        introDurationMs: 0,
        arrivalDurationMs: 50
      }),
      false,
      true
    );
    const after = controller.getCurrentRouteProgress();
    expect(after).toBeGreaterThanOrEqual(before - 1e-4);
    expect(controller.getResolvedTravelDurationMs()).toBeGreaterThanOrEqual(3500);
  });

  it('handles zero-length routes safely', () => {
    const camera = new PerspectiveCamera(45, 1, 0.1, 200);
    const target = new Vector3();
    const zero: RoutePoint[] = [{ floorId: 'f', position: [3, 3] }];
    const { controller } = bindController(zero, 'start-to-end', {
      introDurationMs: 0,
      explicitTravelDuration: true,
      travelDurationMs: 200,
      minDurationMs: 100,
      maxDurationMs: 1000,
      arrivalDurationMs: 50
    });
    expect(controller.play(camera, target)).toBe(true);
    for (let i = 0; i < 10; i += 1) controller.tick(0.05, camera, target);
    expect(camera.position.y).toBeGreaterThanOrEqual(3.4);
  });

  it('runs intro → travel → arrival → idle', () => {
    const camera = new PerspectiveCamera(45, 1.3, 0.1, 200);
    camera.position.set(30, 20, 30);
    const target = new Vector3(0, 0, 0);
    const events: string[] = [];
    const { controller } = bindController(straight, 'start-to-end', {
      introDurationMs: 80,
      explicitTravelDuration: true,
      travelDurationMs: 200,
      minDurationMs: 100,
      maxDurationMs: 2000,
      arrivalDurationMs: 80
    });
    controller.setEvents({
      onStarted: () => events.push('started'),
      onArrived: () => events.push('arrived')
    });
    controller.play(camera, target);
    expect(controller.currentPhase).toBe('intro');
    for (let i = 0; i < 80; i += 1) controller.tick(0.05, camera, target);
    expect(events).toContain('started');
    expect(events).toContain('arrived');
    expect(controller.currentPhase).toBe('idle');
  });

  it('keeps pre-route pose at intro progress 0 on first tick', () => {
    const camera = new PerspectiveCamera(45, 1.3, 0.1, 200);
    camera.position.set(40, 25, 35);
    const target = new Vector3(5, 0, -2);
    camera.lookAt(target);
    const before = captureCameraPose(camera, target);
    const { controller } = bindController(straight, 'start-to-end', {
      introDurationMs: 400,
      explicitTravelDuration: true,
      travelDurationMs: 500,
      minDurationMs: 100,
      maxDurationMs: 2000,
      arrivalDurationMs: 50,
      orientation: 'heading-up'
    });
    controller.play(camera, target);
    expect(camera.position.x).toBeCloseTo(before.position[0], 5);
    expect(camera.position.y).toBeCloseTo(before.position[1], 5);
    expect(camera.position.z).toBeCloseTo(before.position[2], 5);
    expect(target.x).toBeCloseTo(before.target[0], 5);
    const tick = controller.tick(0.016, camera, target);
    expect(tick.phase).toBe('intro');
    expect(tick.routeProgress).toBe(0);
    expect(camera.position.distanceTo(new Vector3(...before.position))).toBeLessThan(0.05);
  });

  it('interpolates azimuth along shortest path', () => {
    const camera = new PerspectiveCamera(45, 1, 0.1, 200);
    // Nearly opposite azimuth from typical route start
    camera.position.set(-20, 12, -20);
    const target = new Vector3(0, 0, 0);
    camera.lookAt(target);
    const { controller } = bindController(straight, 'start-to-end', {
      introDurationMs: 200,
      explicitTravelDuration: true,
      travelDurationMs: 400,
      minDurationMs: 100,
      maxDurationMs: 2000,
      arrivalDurationMs: 40,
      orientation: 'heading-up'
    });
    controller.play(camera, target);
    let lastPos = camera.position.clone();
    let maxStep = 0;
    for (let i = 0; i < 20; i += 1) {
      controller.tick(0.02, camera, target);
      const step = camera.position.distanceTo(lastPos);
      maxStep = Math.max(maxStep, step);
      lastPos.copy(camera.position);
    }
    // Tek frame’de sıçrama olmamalı
    expect(maxStep).toBeLessThan(8);
  });

  it('defaults introDurationMs to 850', () => {
    expect(DEFAULT_ROUTE_CAMERA.introDurationMs).toBe(850);
  });

  it('interrupts on user input and keeps last pose', () => {
    const camera = new PerspectiveCamera(45, 1.3, 0.1, 200);
    const target = new Vector3();
    const { controller } = bindController(straight, 'start-to-end', {
      introDurationMs: 0,
      explicitTravelDuration: true,
      travelDurationMs: 2000,
      minDurationMs: 500,
      maxDurationMs: 9000
    });
    controller.play(camera, target);
    controller.tick(0.1, camera, target);
    const pose = captureCameraPose(camera, target);
    controller.interrupt('user-input');
    expect(controller.wasInterrupted).toBe(true);
    expect(controller.isPlaying).toBe(false);
    expect(camera.position.x).toBeCloseTo(pose.position[0], 4);
  });

  it('none mode does not move the camera', () => {
    const camera = new PerspectiveCamera(45, 1, 0.1, 200);
    camera.position.set(12, 9, 14);
    const target = new Vector3(1, 0, 1);
    const { controller } = bindController(straight, 'none');
    expect(controller.play(camera, target)).toBe(false);
    expect(camera.position.x).toBe(12);
  });

  it('selects active instruction from arc-length progress', () => {
    const instructions = [
      { type: 'start', distance: 0 },
      { type: 'continue', distance: 10 },
      { type: 'turn-left', distance: 5 },
      { type: 'arrive', distance: 0 }
    ];
    expect(activeInstructionIndex(instructions, 0, 15)).toBe(0);
    expect(activeInstructionIndex(instructions, 0.5, 15)).toBeGreaterThan(0);
    expect(activeInstructionIndex(instructions, 1, 15)).toBe(3);
  });
});
