import { Box3, MathUtils, PerspectiveCamera, Sphere, Vector3 } from 'three';
import type { Point2D } from './types';

const MIN_CAMERA_DISTANCE = 5;

/** Converts map coordinates (x, y) to Three.js ground-plane coordinates (x, z). */
export function mapPointToWorld([x, y]: Point2D, elevation = 0): Vector3 {
  return new Vector3(x, elevation, -y);
}

export function fitPerspectiveCamera(
  camera: PerspectiveCamera,
  bounds: Box3,
  direction: Vector3,
  padding = 1.15
): Vector3 {
  const center = bounds.getCenter(new Vector3());
  const sphere = bounds.getBoundingSphere(new Sphere());
  const verticalFov = MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * camera.aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  const distance = Math.max(
    MIN_CAMERA_DISTANCE,
    (sphere.radius * padding) / Math.sin(limitingFov / 2)
  );

  camera.position.copy(center).add(direction.clone().normalize().multiplyScalar(distance));
  camera.lookAt(center);
  camera.updateMatrixWorld();
  return center;
}
