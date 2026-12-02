import { describe, expect, it, vi } from 'vitest';
import {
  applyReducedMotionGuard,
  DEFAULT_ROUTE_ANIMATION,
  DEFAULT_ROUTE_APPEARANCE,
  mergeRouteAppearance,
  normalizeRouteAnimation,
  resolveRouteAnimationPreset,
  ROUTE_ANIMATION_PRESETS
} from '../src/route-animation-options';
import { arrowSlots, buildRouteArcLengthPath, sampleAtDistance } from '../src/route-arc-length';
import { RouteAnimator } from '../src/route-animator';
import { createRouteVisual } from '../src/route-mesh';
import { mergeViewOptions, DEFAULT_ARCHITECTURAL_VIEW_OPTIONS } from '../src/architectural-view-options';
import { Vector3 } from 'three';

describe('route animation config', () => {
  it('provides guided defaults', () => {
    expect(DEFAULT_ROUTE_ANIMATION.reveal).toBe('draw');
    expect(DEFAULT_ROUTE_ANIMATION.flow).toBe('arrows');
    expect(DEFAULT_ROUTE_APPEARANCE.animation.reveal).toBe('draw');
  });

  it('normalizes invalid values and clamps ranges', () => {
    const normalized = normalizeRouteAnimation({
      reveal: 'draw',
      flow: 'pulse',
      revealDurationMs: -10,
      flowSpeed: 99,
      opacity: 2 as never,
      pulseIntensity: 4,
      arrowSpacing: 0.01,
      travelerSize: 10
    } as never);
    expect(normalized.revealDurationMs).toBe(0);
    expect(normalized.flowSpeed).toBe(3);
    expect(normalized.pulseIntensity).toBe(1);
    expect(normalized.arrowSpacing).toBeGreaterThanOrEqual(0.8);
    expect(normalized.travelerSize).toBeLessThanOrEqual(0.4);
  });

  it('merges tenant → instance → runtime priority via view options', () => {
    const merged = mergeViewOptions(
      DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
      { route: { animation: { reveal: 'fade', flow: 'pulse' } } },
      { route: { animation: { flow: 'traveler', flowSpeed: 1.2 } } }
    );
    expect(merged.route.animation.reveal).toBe('fade');
    expect(merged.route.animation.flow).toBe('traveler');
    expect(merged.route.animation.flowSpeed).toBe(1.2);
  });

  it('applies presets and allows override', () => {
    const guided = resolveRouteAnimationPreset('guided');
    expect(guided.reveal).toBe('draw');
    expect(guided.flow).toBe('arrows');
    const overridden = normalizeRouteAnimation({ flow: 'none' }, guided);
    expect(overridden.reveal).toBe('draw');
    expect(overridden.flow).toBe('none');
    expect(Object.keys(ROUTE_ANIMATION_PRESETS)).toEqual([
      'calm',
      'guided',
      'dynamic',
      'accessible',
      'none'
    ]);
  });

  it('returns serializable animation config', () => {
    const json = JSON.parse(JSON.stringify(mergeRouteAppearance(DEFAULT_ROUTE_APPEARANCE).animation));
    expect(json.reveal).toBe('draw');
    expect(json.respectReducedMotion).toBe(true);
  });

  it('guards reduced motion', () => {
    const guarded = applyReducedMotionGuard({
      ...DEFAULT_ROUTE_ANIMATION,
      reveal: 'draw',
      flow: 'traveler',
      respectReducedMotion: true
    });
    expect(guarded.reveal).toBe('fade');
    expect(guarded.flow).toBe('none');
    expect(guarded.flowSpeed).toBe(0);
  });
});

describe('route arc-length + animator', () => {
  const points = [
    { floorId: 'f', position: [0, 0] as const },
    { floorId: 'f', position: [10, 0] as const },
    { floorId: 'f', position: [10, 10] as const }
  ];

  it('samples by cumulative distance, not vertex index', () => {
    const path = buildRouteArcLengthPath(points, 0.1);
    expect(path.totalLength).toBeCloseTo(20);
    const pos = new Vector3();
    const tan = new Vector3();
    sampleAtDistance(path, 5, pos, tan);
    expect(pos.x).toBeCloseTo(5);
    expect(pos.z).toBeCloseTo(0);
    sampleAtDistance(path, 15, pos, tan);
    expect(pos.x).toBeCloseTo(10);
    expect(pos.z).toBeCloseTo(-5);
  });

  it('spaces arrows along arc length', () => {
    const path = buildRouteArcLengthPath(points, 0.1);
    const slots = arrowSlots(path, 4);
    expect(slots.length).toBeGreaterThan(0);
    expect(slots[0]).toBeGreaterThan(0);
    expect(slots.at(-1)!).toBeLessThan(path.totalLength);
  });

  it('runs reveal then flow without reallocating geometry each tick', () => {
    const started = vi.fn();
    const completed = vi.fn();
    const animator = new RouteAnimator(
      {
        ...DEFAULT_ROUTE_APPEARANCE,
        animation: { ...DEFAULT_ROUTE_ANIMATION, reveal: 'draw', flow: 'pulse', revealDurationMs: 200, respectReducedMotion: false }
      },
      false,
      { onStarted: started, onCompleted: completed },
      0.1
    );
    animator.bindRoute(points);
    expect(started).toHaveBeenCalled();
    expect(animator.group).toBeTruthy();
    for (let i = 0; i < 20; i += 1) animator.tick(0.05);
    expect(completed).toHaveBeenCalledWith({ phase: 'reveal' });
    expect(animator.needsContinuousFrames).toBe(true);
    animator.pause();
    expect(animator.isPlaying).toBe(false);
    animator.play();
    animator.restart();
    animator.clear();
    expect(animator.group).toBeNull();
  });

  it('keeps continuous motion off after reduced-motion reveal', () => {
    const animator = new RouteAnimator(
      {
        ...DEFAULT_ROUTE_APPEARANCE,
        animation: {
          ...DEFAULT_ROUTE_ANIMATION,
          reveal: 'draw',
          flow: 'traveler',
          respectReducedMotion: true
        }
      },
      true,
      {},
      0.1
    );
    animator.bindRoute(points);
    for (let i = 0; i < 20; i += 1) animator.tick(0.05);
    expect(animator.needsContinuousFrames).toBe(false);
    animator.clear();
  });

  it('handles zero-length and short routes', () => {
    expect(() => createRouteVisual([{ floorId: 'f', position: [1, 1] }], DEFAULT_ROUTE_APPEARANCE)).not.toThrow();
    const short = createRouteVisual(
      [
        { floorId: 'f', position: [0, 0] },
        { floorId: 'f', position: [0.2, 0] }
      ],
      DEFAULT_ROUTE_APPEARANCE
    );
    short.setRevealProgress(0, 'draw');
    short.setRevealProgress(1, 'draw');
    short.updateArrows(1, 0, 2, false);
    short.updateTraveler(0.5, 0.1, true);
    short.dispose();
  });
});
