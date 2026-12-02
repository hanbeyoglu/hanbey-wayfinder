import { Box3, MathUtils, PerspectiveCamera, Sphere, Vector3 } from 'three';
import type { Point2D } from './types';

const MIN_CAMERA_DISTANCE = 5;
/** Architectural reset varsayılanı — footprint viewport’un ~%80’ini kaplar. */
export const DEFAULT_ARCHITECTURAL_FIT_PADDING = 0.94;
export const DEFAULT_LEGACY_FIT_PADDING = 1.05;

/** Converts map coordinates (x, y) to Three.js ground-plane coordinates (x, z). */
export function mapPointToWorld([x, y]: Point2D, elevation = 0): Vector3 {
  return new Vector3(x, elevation, -y);
}

export interface FitPerspectiveCameraOptions {
  padding?: number;
  maxDistance?: number;
  /** CSS px — sidebar vb. için kullanılabilir aspect’i daraltır. */
  viewportPadding?: { top: number; right: number; bottom: number; left: number };
  viewportWidth?: number;
  viewportHeight?: number;
}

export function fitPerspectiveCamera(
  camera: PerspectiveCamera,
  bounds: Box3,
  direction: Vector3,
  paddingOrOptions: number | FitPerspectiveCameraOptions = 1.15
): Vector3 {
  const opts: FitPerspectiveCameraOptions =
    typeof paddingOrOptions === 'number' ? { padding: paddingOrOptions } : paddingOrOptions;
  const padding = opts.padding ?? 1.15;
  const center = bounds.getCenter(new Vector3());
  const sphere = bounds.getBoundingSphere(new Sphere());
  const verticalFov = MathUtils.degToRad(camera.fov);
  let aspect = camera.aspect;

  if (opts.viewportPadding && opts.viewportWidth && opts.viewportHeight) {
    const w = Math.max(opts.viewportWidth, 1);
    const h = Math.max(opts.viewportHeight, 1);
    const availW = Math.max(w - opts.viewportPadding.left - opts.viewportPadding.right, w * 0.35);
    const availH = Math.max(h - opts.viewportPadding.top - opts.viewportPadding.bottom, h * 0.35);
    aspect = availW / availH;
  }

  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  let distance = Math.max(
    MIN_CAMERA_DISTANCE,
    (sphere.radius * padding) / Math.sin(limitingFov / 2)
  );
  if (opts.maxDistance !== undefined && Number.isFinite(opts.maxDistance)) {
    distance = Math.min(distance, Math.max(MIN_CAMERA_DISTANCE, opts.maxDistance));
  }

  camera.position.copy(center).add(direction.clone().normalize().multiplyScalar(distance));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  return center;
}
