import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { fitPerspectiveCamera, mapPointToWorld } from '../src/scene-math';

describe('scene coordinate conversion', () => {
  it('keeps labels on the same ground-plane coordinates as rotated extrusions', () => {
    const point = mapPointToWorld([7, 11], 1.55);
    expect(point.toArray()).toEqual([7, 1.55, -11]);
  });
});

describe('perspective camera fitting', () => {
  const bounds = new Box3(new Vector3(0, 0, -10), new Vector3(16, 1.2, 0));

  it('moves farther away when the viewport becomes narrow', () => {
    const wide = new PerspectiveCamera(45, 2, 0.1, 1000);
    const narrow = new PerspectiveCamera(45, 0.5, 0.1, 1000);
    const direction = new Vector3(0.75, 1, 1);
    const center = bounds.getCenter(new Vector3());

    fitPerspectiveCamera(wide, bounds, direction);
    fitPerspectiveCamera(narrow, bounds, direction);

    expect(narrow.position.distanceTo(center)).toBeGreaterThan(wide.position.distanceTo(center));
  });

  it('aims both camera and controls at the bounds center', () => {
    const camera = new PerspectiveCamera(45, 1, 0.1, 1000);
    const center = fitPerspectiveCamera(camera, bounds, new Vector3(0.75, 1, 1));
    expect(center.toArray()).toEqual([8, 0.6, -5]);
    expect(camera.getWorldDirection(new Vector3()).dot(center.clone().sub(camera.position).normalize())).toBeCloseTo(1);
  });
});
