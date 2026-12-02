import type { RoutePoint } from './routing-types';
import {
  applyReducedMotionGuard,
  type RouteAnimationOptions,
  type RouteAppearanceOptions,
  type RouteFlowAnimation,
  type RouteRevealAnimation
} from './route-animation-options';
import { createRouteVisual, type RouteVisualHandle } from './route-mesh';

export type RouteAnimationPhase = 'idle' | 'reveal' | 'flow' | 'paused';

export interface RouteAnimatorEvents {
  onStarted?: (payload: { reveal: RouteRevealAnimation; flow: RouteFlowAnimation }) => void;
  onPaused?: () => void;
  onCompleted?: (payload: { phase: 'reveal' }) => void;
}

export interface RouteAnimatorTickResult {
  needsFrame: boolean;
  needsRender: boolean;
}

/**
 * Reveal + flow durum makinesi. Geometry yeniden üretmez; yalnızca uniforms/marker günceller.
 */
export class RouteAnimator {
  private visual: RouteVisualHandle | null = null;
  private options: RouteAnimationOptions;
  private appearance: RouteAppearanceOptions;
  private prefersReducedMotion: boolean;
  private phase: RouteAnimationPhase = 'idle';
  private revealProgress = 0;
  private flowPhase = 0;
  private travelerProgress = 0;
  private pulsePhase = 0;
  private playing = false;
  private revealCompleted = false;
  private revealExternallyDriven = false;
  private readonly events: RouteAnimatorEvents;
  private elevation: number;

  constructor(
    appearance: RouteAppearanceOptions,
    prefersReducedMotion: boolean,
    events: RouteAnimatorEvents = {},
    elevation = 0.1
  ) {
    this.appearance = appearance;
    this.prefersReducedMotion = prefersReducedMotion;
    this.options =
      prefersReducedMotion && appearance.animation.respectReducedMotion
        ? applyReducedMotionGuard(appearance.animation)
        : { ...appearance.animation };
    this.events = events;
    this.elevation = elevation;
  }

  get group() {
    return this.visual?.group ?? null;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  getRevealProgress(): number {
    return this.options.reveal === 'none' ? 1 : this.revealProgress;
  }

  getTravelerProgress(): number {
    return this.travelerProgress;
  }

  get isRevealComplete(): boolean {
    return this.revealCompleted || this.options.reveal === 'none';
  }

  /**
   * Kamera travel ile senkron: true iken tick reveal ilerletmez;
   * `setExternalRevealProgress` ile dışarıdan sürülür.
   */
  setRevealExternallyDriven(driven: boolean): void {
    this.revealExternallyDriven = driven;
  }

  setExternalRevealProgress(progress: number): void {
    if (!this.visual) return;
    const next = Math.min(1, Math.max(0, progress));
    this.revealProgress = next;
    if (next >= 1 && !this.revealCompleted) {
      this.revealCompleted = true;
      this.phase = this.playing ? 'flow' : this.phase;
      this.events.onCompleted?.({ phase: 'reveal' });
    } else if (next < 1) {
      this.revealCompleted = false;
      if (this.playing) this.phase = 'reveal';
    }
    this.applyRevealFrame();
    if (this.revealCompleted) this.applyFlowFrame();
  }

  get needsContinuousFrames(): boolean {
    if (!this.playing || !this.visual) return false;
    if (this.phase === 'reveal') return true;
    if (this.phase !== 'flow') return false;
    const flow = this.effectiveFlow();
    return flow === 'flow' || flow === 'pulse' || flow === 'traveler' || (flow === 'arrows' && this.options.flowSpeed > 0);
  }

  bindRoute(
    points: readonly RoutePoint[],
    options: {
      autoplay?: boolean;
      destinationMeta?: { spaceId?: string; entranceId?: string; floorId?: string };
    } = {}
  ): void {
    this.disposeVisual();
    this.visual = createRouteVisual(points, this.appearance, this.elevation, {
      destinationMeta: options.destinationMeta
    });
    this.revealProgress = 0;
    this.flowPhase = 0;
    this.travelerProgress = 0;
    this.pulsePhase = 0;
    this.revealCompleted = false;
    this.revealExternallyDriven = false;
    this.phase = 'idle';
    this.playing = false;
    this.applyRevealFrame();
    const shouldAutoplay = options.autoplay ?? this.options.autoplay;
    if (shouldAutoplay) this.play();
  }

  setOptions(animation: RouteAnimationOptions, prefersReducedMotion = this.prefersReducedMotion): void {
    this.prefersReducedMotion = prefersReducedMotion;
    this.options =
      prefersReducedMotion && animation.respectReducedMotion
        ? applyReducedMotionGuard(animation)
        : { ...animation };
    this.appearance = { ...this.appearance, animation: this.options };
    if (!this.visual) return;
    if (this.revealCompleted || this.options.reveal === 'none') {
      this.revealProgress = 1;
      this.revealCompleted = true;
      this.phase = this.playing ? 'flow' : this.phase;
    }
    this.applyRevealFrame();
    this.applyFlowFrame();
  }

  setAppearance(partial: Partial<RouteAppearanceOptions>): void {
    this.appearance = {
      ...this.appearance,
      ...partial,
      animation: partial.animation ?? this.appearance.animation,
      camera: partial.camera ?? this.appearance.camera
    };
    this.visual?.setAppearance({ color: this.appearance.color, opacity: this.appearance.opacity });
  }

  play(): void {
    if (!this.visual) return;
    const wasPaused = this.phase === 'paused';
    this.playing = true;
    if (!this.revealCompleted && this.options.reveal !== 'none') {
      this.phase = 'reveal';
    } else {
      this.revealProgress = 1;
      this.revealCompleted = true;
      this.phase = 'flow';
    }
    if (!wasPaused) {
      this.events.onStarted?.({ reveal: this.options.reveal, flow: this.effectiveFlow() });
    }
    this.applyRevealFrame();
    this.applyFlowFrame();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.phase = 'paused';
    this.events.onPaused?.();
  }

  restart(): void {
    this.revealProgress = 0;
    this.flowPhase = 0;
    this.travelerProgress = 0;
    this.pulsePhase = 0;
    this.revealCompleted = false;
    this.revealExternallyDriven = false;
    this.playing = true;
    this.phase = this.options.reveal === 'none' ? 'flow' : 'reveal';
    if (this.options.reveal === 'none') {
      this.revealProgress = 1;
      this.revealCompleted = true;
    }
    this.events.onStarted?.({ reveal: this.options.reveal, flow: this.effectiveFlow() });
    this.applyRevealFrame();
    this.applyFlowFrame();
  }

  /** @returns needs continuous frames */
  tick(deltaSeconds: number): RouteAnimatorTickResult {
    const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
    if (!this.visual || !this.playing) {
      return { needsFrame: false, needsRender: false };
    }

    let needsRender = false;
    if (this.phase === 'reveal' && !this.revealExternallyDriven) {
      const duration = Math.max(this.options.revealDurationMs, 1) / 1000;
      this.revealProgress = Math.min(1, this.revealProgress + dt / duration);
      this.applyRevealFrame();
      needsRender = true;
      if (this.revealProgress >= 1) {
        this.revealCompleted = true;
        this.phase = 'flow';
        this.events.onCompleted?.({ phase: 'reveal' });
      }
    }

    if (this.phase === 'flow') {
      const flow = this.effectiveFlow();
      const speed = this.options.flowSpeed;
      if (flow === 'flow' && speed > 0) {
        this.flowPhase = (this.flowPhase + dt * 0.35 * speed) % 1;
        needsRender = true;
      } else if (flow === 'arrows' && speed > 0) {
        this.flowPhase = (this.flowPhase + dt * 0.25 * speed) % 1;
        needsRender = true;
      } else if (flow === 'pulse') {
        this.pulsePhase = (this.pulsePhase + dt / 1.25) % 1;
        needsRender = true;
      } else if (flow === 'traveler' && speed > 0 && this.visual.totalLength > 0) {
        const worldSpeed = Math.max(0.8, 2.2 * speed);
        this.travelerProgress = (this.travelerProgress + (dt * worldSpeed) / this.visual.totalLength) % 1;
        needsRender = true;
      }
      this.applyFlowFrame();
    }

    return { needsFrame: this.needsContinuousFrames, needsRender };
  }

  clear(): void {
    this.playing = false;
    this.phase = 'idle';
    this.revealExternallyDriven = false;
    this.disposeVisual();
  }

  dispose(): void {
    this.clear();
  }

  private effectiveFlow(): RouteFlowAnimation {
    if (this.prefersReducedMotion && this.options.respectReducedMotion) {
      return this.options.flow === 'arrows' ? 'arrows' : 'none';
    }
    return this.options.flow;
  }

  private applyRevealFrame(): void {
    if (!this.visual) return;
    const reveal = this.options.reveal;
    const progress = reveal === 'none' ? 1 : this.revealProgress;
    this.visual.setRevealProgress(progress, reveal);
    this.visual.setMarkerReveal(true, progress >= 0.98 ? 1 : progress * 0.35);
    const flow = this.effectiveFlow();
    if (flow === 'arrows') {
      this.visual.updateArrows(progress, this.flowPhase, this.options.arrowSpacing, false);
    } else {
      this.visual.updateArrows(0, 0, this.options.arrowSpacing, false);
    }
  }

  private applyFlowFrame(): void {
    if (!this.visual) return;
    const flow = this.effectiveFlow();
    const progress = this.revealCompleted || this.options.reveal === 'none' ? 1 : this.revealProgress;
    this.visual.setFlowPhase(this.flowPhase, flow, this.options);
    if (flow === 'pulse') this.visual.setPulse(this.options.pulseIntensity, this.pulsePhase);
    else this.visual.setPulse(0, 0);
    if (flow === 'arrows') {
      const moving =
        this.options.flowSpeed > 0 && !(this.prefersReducedMotion && this.options.respectReducedMotion);
      this.visual.updateArrows(progress, this.flowPhase, this.options.arrowSpacing, moving);
    } else {
      this.visual.updateArrows(0, 0, this.options.arrowSpacing, false);
    }
    this.visual.updateTraveler(
      this.travelerProgress,
      this.options.travelerSize,
      flow === 'traveler' && progress > 0.02
    );
    this.visual.setMarkerReveal(true, progress >= 0.98 ? 1 : 0.2);
  }

  private disposeVisual(): void {
    if (!this.visual) return;
    this.visual.dispose();
    this.visual.group.removeFromParent();
    this.visual = null;
  }
}
