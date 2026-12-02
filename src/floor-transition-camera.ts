import { Box3, MathUtils, PerspectiveCamera, Sphere, Spherical, Vector3 } from 'three';
import type { CameraPose } from './route-animation-options';
import type { Point2D, PolygonGeometry } from './types';
import { mapPointToWorld } from './scene-math';

export interface FloorFootprintBoundsInput {
  floorId: string;
  elevation: number;
  footprint: PolygonGeometry;
  voids?: readonly PolygonGeometry[];
}

export interface FloorTransitionBoundsOptions {
  source: FloorFootprintBoundsInput;
  target: FloorFootprintBoundsInput;
  /** 0–1 transition progress. */
  progress: number;
  /** Geçici dikey ayrışma (plan birimi). */
  separationOffset: number;
  fillRatio?: number;
  cameraFov: number;
  aspect: number;
  /** Mevcut bakış azimutu (radyan, XZ). */
  azimuth: number;
  /** Polar açı (radyan); yoksa tema varsayılanı. */
  polar?: number;
  maxDistance?: number;
  minDistance?: number;
  viewportPadding?: { top: number; right: number; bottom: number; left: number };
  viewportWidth?: number;
  viewportHeight?: number;
}

/**
 * Yalnız footprint / void dış sınırlarından bounds — label/POI/CSS2D yok.
 */
export function footprintToBox3(input: FloorFootprintBoundsInput, yOffset = 0): Box3 {
  const box = new Box3();
  const y = input.elevation + yOffset;
  const addRing = (ring: readonly Point2D[]): void => {
    for (const point of ring) {
      const world = mapPointToWorld(point, y);
      box.expandByPoint(world);
      box.expandByPoint(new Vector3(world.x, y + 1.2, world.z));
    }
  };
  addRing(input.footprint.outer);
  for (const hole of input.footprint.holes ?? []) addRing(hole);
  for (const voidGeom of input.voids ?? []) addRing(voidGeom.outer);
  return box;
}

/**
 * Kaynak + hedef footprint’lerini progress’e göre birleştirir.
 * Label/POI bounds kullanılmaz.
 */
export function computeFloorTransitionBounds(
  source: FloorFootprintBoundsInput,
  target: FloorFootprintBoundsInput,
  progress: number,
  separationOffset = 0
): Box3 {
  const t = Math.max(0, Math.min(1, progress));
  const sourceWeight = t < 0.55 ? 1 : Math.max(0, 1 - (t - 0.55) / 0.45);
  const targetWeight = t < 0.2 ? Math.max(0.35, t / 0.2) : 1;

  const up = target.elevation >= source.elevation ? 1 : -1;
  const sourceSep = -up * separationOffset * sourceWeight * 0.5;
  const targetSep = up * separationOffset * targetWeight * 0.5;

  const box = new Box3();
  if (sourceWeight > 0.05) box.union(footprintToBox3(source, sourceSep));
  if (targetWeight > 0.05) box.union(footprintToBox3(target, targetSep));
  if (box.isEmpty()) box.union(footprintToBox3(target, 0));
  return box;
}

export function cameraAzimuthFromPose(pose: CameraPose): number {
  const dx = pose.position[0] - pose.target[0];
  const dz = pose.position[2] - pose.target[2];
  return Math.atan2(dx, dz);
}

export function cameraPolarFromPose(pose: CameraPose): number {
  const dx = pose.position[0] - pose.target[0];
  const dy = pose.position[1] - pose.target[1];
  const dz = pose.position[2] - pose.target[2];
  const horiz = Math.hypot(dx, dz);
  return Math.atan2(horiz, Math.max(dy, 0.01));
}

/**
 * Footprint bounds + azimut koruyan fit — doluluk fillRatio (~0.6–0.82).
 */
export function fitCameraToFloorBounds(options: FloorTransitionBoundsOptions): CameraPose {
  const fill = Math.max(0.45, Math.min(0.92, options.fillRatio ?? 0.76));
  const padding = 1 / fill;
  const bounds = computeFloorTransitionBounds(
    options.source,
    options.target,
    options.progress,
    options.separationOffset
  );
  const center = bounds.getCenter(new Vector3());
  const size = bounds.getSize(new Vector3());
  const radius = Math.max(size.length() * 0.5, 4);

  let aspect = options.aspect;
  if (options.viewportPadding && options.viewportWidth && options.viewportHeight) {
    const w = Math.max(options.viewportWidth, 1);
    const h = Math.max(options.viewportHeight, 1);
    const availW = Math.max(w - options.viewportPadding.left - options.viewportPadding.right, w * 0.35);
    const availH = Math.max(h - options.viewportPadding.top - options.viewportPadding.bottom, h * 0.35);
    aspect = availW / availH;
  }

  const verticalFov = MathUtils.degToRad(options.cameraFov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  let distance = Math.max(
    options.minDistance ?? 6,
    (radius * padding) / Math.sin(limitingFov / 2)
  );
  if (options.maxDistance !== undefined) {
    distance = Math.min(distance, Math.max(options.minDistance ?? 6, options.maxDistance));
  }

  const polar = MathUtils.clamp(options.polar ?? 1.05, 0.55, 1.25);
  const spherical = new Spherical(distance, polar, options.azimuth);
  const offset = new Vector3().setFromSpherical(spherical);
  const position = center.clone().add(offset);
  const targetY = center.y + size.y * 0.08;

  return {
    position: [position.x, position.y, position.z],
    target: [center.x, targetY, center.z]
  };
}

/** Test yardımcısı: yaklaşık viewport doluluk. */
export function estimateViewportFillRatio(camera: PerspectiveCamera, bounds: Box3): number {
  const sphere = bounds.getBoundingSphere(new Sphere());
  const dist = camera.position.distanceTo(sphere.center);
  const half = Math.tan(MathUtils.degToRad(camera.fov) * 0.5) * dist;
  if (half <= 0) return 0;
  return Math.min(1, sphere.radius / half);
}
