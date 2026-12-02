import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry
} from 'three';
import { mapPointToWorld } from './scene-math';
import type { MapKiosk } from './routing-types';
import type { SemanticRenderRole } from './unit-color';

export interface KioskMeshOptions {
  accentColor?: string | number;
  bodyColor?: string | number;
  elevation?: number;
  castShadow?: boolean;
}

/** Düşük poligonlu ayakta kiosk cihazı (GLTF yok). */
export function createKioskMesh(kiosk: MapKiosk, options: KioskMeshOptions = {}): Group {
  const accent = options.accentColor ?? '#2f6fed';
  const body = options.bodyColor ?? '#2a2f36';
  const elevation = options.elevation ?? 0.02;
  const castShadow = options.castShadow ?? true;

  const group = new Group();
  group.userData = {
    semanticRole: 'kiosk' as SemanticRenderRole,
    kioskId: kiosk.id,
    floorId: kiosk.floorId,
    selectable: true
  };
  group.position.copy(mapPointToWorld(kiosk.position, elevation));
  if (kiosk.heading !== undefined) group.rotation.y = -kiosk.heading;

  const bodyMat = new MeshStandardMaterial({ color: body, roughness: 0.55, metalness: 0.12 });
  const accentMat = new MeshStandardMaterial({ color: accent, roughness: 0.4, metalness: 0.08, emissive: accent, emissiveIntensity: 0.18 });
  const screenMat = new MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.2, emissive: '#1e293b', emissiveIntensity: 0.35 });

  const base = new Mesh(new BoxGeometry(0.55, 0.06, 0.42), bodyMat);
  base.position.y = 0.03;
  base.castShadow = castShadow;
  base.receiveShadow = true;
  base.userData = { ...group.userData };

  const pedestal = new Mesh(new BoxGeometry(0.22, 0.55, 0.18), bodyMat);
  pedestal.position.y = 0.06 + 0.275;
  pedestal.castShadow = castShadow;
  pedestal.userData = { ...group.userData };

  const head = new Mesh(new BoxGeometry(0.48, 0.72, 0.12), bodyMat);
  head.position.set(0, 0.06 + 0.55 + 0.36, -0.02);
  head.rotation.x = -0.12;
  head.castShadow = castShadow;
  head.userData = { ...group.userData };

  const screen = new Mesh(new PlaneGeometry(0.36, 0.52), screenMat);
  screen.position.set(0, head.position.y, 0.045);
  screen.rotation.x = -0.12;
  screen.userData = { ...group.userData };

  const glyph = new Mesh(new PlaneGeometry(0.12, 0.18), accentMat);
  glyph.position.set(0, head.position.y + 0.04, 0.05);
  glyph.rotation.x = -0.12;
  glyph.userData = { ...group.userData };

  const accentStripe = new Mesh(new BoxGeometry(0.48, 0.03, 0.13), accentMat);
  accentStripe.position.set(0, head.position.y - 0.34, -0.02);
  accentStripe.rotation.x = -0.12;
  accentStripe.userData = { ...group.userData };

  group.add(base, pedestal, head, screen, glyph, accentStripe);
  group.userData.disposeMaterials = [bodyMat, accentMat, screenMat];
  return group;
}
