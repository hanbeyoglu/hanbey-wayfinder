import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  RouteCameraController,
  captureCameraPose
} from '../src/route-camera-controller';
import {
  cameraSpeedFromTimeline,
  hasDuplicateDecelerationPeaks,
  measureCameraPoseDelta,
  shouldSkipBoardingSettle,
  type CameraHandoffTimelineEntry
} from '../src/route-camera-handoff';
import { DEFAULT_ROUTE_CAMERA, normalizeRouteCamera } from '../src/route-camera-options';
import { buildRouteArcLengthPath } from '../src/route-arc-length';
import type { RoutePoint } from '../src/routing-types';
import { computeEscalatorBoardingFocusPose } from '../src/vertical-transfer-controller';
import { resolveEscalatorBandByConnectorId } from '../src/escalator-band';
import { architecturalMap } from '../demo/data';
import { resolveFloorElevation } from '../src/floor-elevation';

const corridor: RoutePoint[] = [
  { floorId: 'gallery-l0', position: [20, 15] },
  { floorId: 'gallery-l0', position: [28, 15] },
  { floorId: 'gallery-l0', position: [32.4, 15.25] },
  { floorId: 'gallery-l0', position: [33.46, 15.43] }
];

function bindWithEndBehavior(endBehavior: 'arrival-focus' | 'handoff-required') {
  const controller = new RouteCameraController();
  const path = buildRouteArcLengthPath(corridor, 0.1);
  const routeBounds = new Box3();
  for (const sample of path.samples) routeBounds.expandByPoint(sample.position);
  const destBounds = new Box3().setFromCenterAndSize(
    path.samples[path.samples.length - 1]!.position.clone(),
    new Vector3(2, 1.5, 2)
  );
  controller.bind({
    points: corridor,
    elevation: 0.1,
    destination: {
      label: 'Escalator',
      nodeId: 'e-g-esc-up',
      bounds: destBounds
    },
    options: normalizeRouteCamera({
      ...DEFAULT_ROUTE_CAMERA,
      mode: 'follow',
      introDurationMs: 0,
      arrivalDurationMs: 600,
      minDurationMs: 200,
      maxDurationMs: 400
    }),
    respectReducedMotion: true,
    prefersReducedMotion: false,
    routeBounds,
    cameraDirection: new Vector3(0.7, 1, 1),
    viewportWidth: 800,
    viewportHeight: 600,
    routeDistancePlanUnits: path.totalLength,
    unitsPerMeter: 1,
    endBehavior
  });
  return controller;
}

function driveToEnd(controller: RouteCameraController) {
  const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 500);
  camera.position.set(40, 18, -20);
  const target = new Vector3(25, 0.1, -15);
  expect(controller.play(camera, target)).toBe(true);
  const phases: string[] = [];
  for (let i = 0; i < 80; i += 1) {
    const tick = controller.tick(0.05, camera, target);
    phases.push(tick.phase);
    if (tick.phase === 'idle' || tick.phase === 'handoff-required') break;
  }
  return { camera, target, phases, phase: controller.currentPhase };
}

describe('route→vertical camera handoff', () => {
  it('skips arrival-focus when endBehavior is handoff-required', () => {
    const controller = bindWithEndBehavior('handoff-required');
    let handoff = 0;
    let arrived = 0;
    controller.setEvents({
      onHandoffRequired: () => {
        handoff += 1;
      },
      onArrived: () => {
        arrived += 1;
      }
    });
    const result = driveToEnd(controller);
    expect(result.phase).toBe('handoff-required');
    expect(result.phases.includes('arrival')).toBe(false);
    expect(handoff).toBe(1);
    expect(arrived).toBe(0);
  });

  it('uses arrival-focus for normal destination walk', () => {
    const controller = bindWithEndBehavior('arrival-focus');
    let arrived = 0;
    controller.setEvents({
      onArrived: () => {
        arrived += 1;
      }
    });
    const result = driveToEnd(controller);
    expect(result.phases.includes('arrival') || result.phase === 'idle').toBe(true);
    expect(result.phase).not.toBe('handoff-required');
    expect(arrived).toBe(1);
  });

  it('start-to-end mode also handoffs without arrival', () => {
    const controller = new RouteCameraController();
    const path = buildRouteArcLengthPath(corridor, 0.1);
    const routeBounds = new Box3();
    for (const sample of path.samples) routeBounds.expandByPoint(sample.position);
    controller.bind({
      points: corridor,
      elevation: 0.1,
      destination: {
        label: 'Esc',
        nodeId: 'n',
        bounds: new Box3().setFromCenterAndSize(
          path.samples.at(-1)!.position.clone(),
          new Vector3(2, 1, 2)
        )
      },
      options: normalizeRouteCamera({
        ...DEFAULT_ROUTE_CAMERA,
        mode: 'start-to-end',
        introDurationMs: 0,
        arrivalDurationMs: 800,
        minDurationMs: 200,
        maxDurationMs: 350
      }),
      respectReducedMotion: true,
      prefersReducedMotion: false,
      routeBounds,
      cameraDirection: new Vector3(0.7, 1, 1),
      viewportWidth: 800,
      viewportHeight: 600,
      routeDistancePlanUnits: path.totalLength,
      endBehavior: 'handoff-required'
    });
    const { phase, phases } = driveToEnd(controller);
    expect(phase).toBe('handoff-required');
    expect(phases.includes('arrival')).toBe(false);
  });

  it('reduced motion still handoffs without second arrival zoom', () => {
    const controller = new RouteCameraController();
    const path = buildRouteArcLengthPath(corridor, 0.1);
    const routeBounds = new Box3();
    for (const sample of path.samples) routeBounds.expandByPoint(sample.position);
    controller.bind({
      points: corridor,
      elevation: 0.1,
      destination: {
        label: 'Esc',
        nodeId: 'n',
        bounds: new Box3().setFromCenterAndSize(
          path.samples.at(-1)!.position.clone(),
          new Vector3(2, 1, 2)
        )
      },
      options: normalizeRouteCamera({
        ...DEFAULT_ROUTE_CAMERA,
        mode: 'follow',
        introDurationMs: 0,
        arrivalDurationMs: 800,
        minDurationMs: 150,
        maxDurationMs: 300
      }),
      respectReducedMotion: true,
      prefersReducedMotion: true,
      routeBounds,
      cameraDirection: new Vector3(0.7, 1, 1),
      viewportWidth: 800,
      viewportHeight: 600,
      routeDistancePlanUnits: path.totalLength,
      endBehavior: 'handoff-required'
    });
    const { phase, phases } = driveToEnd(controller);
    expect(phase).toBe('handoff-required');
    expect(phases.includes('arrival')).toBe(false);
  });
});

describe('boarding settle skip thresholds', () => {
  it('skips when poses are within thresholds', () => {
    const pose = {
      position: [10, 8, -12] as [number, number, number],
      target: [5, 0.2, -8] as [number, number, number]
    };
    const near = {
      position: [10.1, 8.05, -12.05] as [number, number, number],
      target: [5.05, 0.22, -8.02] as [number, number, number]
    };
    expect(shouldSkipBoardingSettle(pose, near, 1)).toBe(true);
  });

  it('does not skip when boarding focus is far', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up')!;
    const fromY = resolveFloorElevation(
      architecturalMap.floors.find((f) => f.id === 'gallery-l0'),
      { floors: architecturalMap.floors }
    );
    const farSeed = {
      position: [60, 30, -40] as [number, number, number],
      target: [50, 0, -30] as [number, number, number]
    };
    const boarding = computeEscalatorBoardingFocusPose(band, fromY, farSeed);
    expect(shouldSkipBoardingSettle(farSeed, boarding, 1)).toBe(false);
    const delta = measureCameraPoseDelta(farSeed, boarding);
    expect(delta.positionDistance).toBeGreaterThan(0.35);
  });
});

describe('camera speed profile regression', () => {
  it('flags duplicate deceleration peaks near connector', () => {
    // synthetic: decelerate, idle, accelerate, decelerate again
    const speeds = [2, 1.5, 0.8, 0.05, 0.02, 0.8, 1.6, 1.2, 0.4, 0.05];
    expect(hasDuplicateDecelerationPeaks(speeds, { idleSpeed: 0.1 })).toBe(true);
  });

  it('accepts single deceleration into vertical hold', () => {
    const approachOnly = [2.2, 1.8, 1.2, 0.6, 0.25, 0.08, 0.03, 0.01, 0.005];
    expect(hasDuplicateDecelerationPeaks(approachOnly, { idleSpeed: 0.12 })).toBe(false);
  });

  it('builds speed series from timeline poses', () => {
    const entries: CameraHandoffTimelineEntry[] = [
      {
        timestamp: 0,
        journeyPhase: 'walking',
        routeCameraPhase: 'travel',
        verticalTransferPhase: null,
        cameraOwner: 'route',
        cameraPosition: [0, 10, 0],
        controlsTarget: [0, 0, 0],
        azimuth: 0,
        polar: 1,
        distance: 10,
        requestedTargetPose: null,
        poseSource: 'a',
        easingProgress: 0.9,
        cameraWriteCount: 1,
        controlsDampingDelta: 0,
        activeRafReason: 'raf'
      },
      {
        timestamp: 100,
        journeyPhase: 'walking',
        routeCameraPhase: 'travel',
        verticalTransferPhase: null,
        cameraOwner: 'route',
        cameraPosition: [0.2, 10, 0],
        controlsTarget: [0, 0, 0],
        azimuth: 0,
        polar: 1,
        distance: 10,
        requestedTargetPose: null,
        poseSource: 'b',
        easingProgress: 0.95,
        cameraWriteCount: 1,
        controlsDampingDelta: 0,
        activeRafReason: 'raf'
      },
      {
        timestamp: 200,
        journeyPhase: 'connector-arrival',
        routeCameraPhase: 'handoff-required',
        verticalTransferPhase: 'approach-settle',
        cameraOwner: 'vertical-transfer',
        cameraPosition: [0.21, 10, 0],
        controlsTarget: [0, 0, 0],
        azimuth: 0,
        polar: 1,
        distance: 10,
        requestedTargetPose: null,
        poseSource: 'c',
        easingProgress: 1,
        cameraWriteCount: 1,
        controlsDampingDelta: 0,
        activeRafReason: 'raf'
      }
    ];
    const speeds = cameraSpeedFromTimeline(entries);
    expect(speeds.length).toBe(2);
    expect(speeds[1]!).toBeLessThan(speeds[0]!);
  });
});

describe('handoff pose continuity', () => {
  it('keeps travel-end pose continuous into handoff seed', () => {
    const controller = bindWithEndBehavior('handoff-required');
    const { camera, target } = driveToEnd(controller);
    const seed = captureCameraPose(camera, target);
    expect(controller.currentPhase).toBe('handoff-required');
    // seed equals rendered pose — no arrival jump applied
    expect(seed.position[0]).toBeCloseTo(camera.position.x, 5);
    expect(seed.target[0]).toBeCloseTo(target.x, 5);
  });
});
