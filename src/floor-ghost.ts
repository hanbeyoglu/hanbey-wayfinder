import {
  DoubleSide,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Side
} from 'three';

export type GhostSemanticRole =
  | 'floor-plate'
  | 'floor-perimeter'
  | 'structural-wall'
  | 'partition-wall'
  | 'void-railing'
  | 'void-backdrop'
  | 'unit-floor'
  | 'unit-wall'
  | 'unit-roof'
  | 'service-floor'
  | 'service-wall'
  | 'facility'
  | 'other';

export interface GhostAppearanceConfig {
  floorOpacity: number;
  wallOpacity: number;
  unitOpacity: number;
  roofOpacity: number;
  desaturate: number;
  depthWritePlate: boolean;
  depthWriteOthers: boolean;
}

export const DEFAULT_GHOST_APPEARANCE: GhostAppearanceConfig = {
  floorOpacity: 0.55,
  wallOpacity: 0.22,
  unitOpacity: 0.14,
  roofOpacity: 0.1,
  desaturate: 0.7,
  depthWritePlate: true,
  depthWriteOthers: false
};

/** Ghost’ta gösterilen roller — boş duvar çerçevesi bırakmamak için unit-floor dahil. */
export const GHOST_SHOW_ROLES = new Set<string>([
  'floor-plate',
  'floor-perimeter',
  'structural-wall',
  'partition-wall',
  'void-railing',
  'void-backdrop',
  'unit-floor',
  'unit-wall',
  'unit-roof',
  'service-floor',
  'service-wall'
]);

/** Ghost’ta her zaman gizlenen roller. */
export const GHOST_HIDE_ROLES = new Set<string>([
  'facility',
  'route',
  'atrium-debug'
]);

type GhostKey = string;

interface MeshMaterialBackup {
  mesh: Mesh;
  materials: Material | Material[];
  layersMask: number;
  wasVisible: boolean;
}

/**
 * Ghost kat materyal cache — orijinal materyalleri mutate etmez.
 * Anahtar: source uuid + opacity + depthWrite + desaturate band.
 */
export class GhostMaterialCache {
  private readonly cache = new Map<GhostKey, Material>();

  acquire(
    source: Material,
    opacity: number,
    options: { depthWrite: boolean; desaturate: number; role?: string }
  ): Material {
    const band = Math.round(opacity * 20) / 20;
    const key = `${source.uuid}:${band.toFixed(2)}:dw${options.depthWrite ? 1 : 0}:ds${options.desaturate.toFixed(2)}:${options.role ?? ''}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    let ghost: Material;
    if (source instanceof MeshStandardMaterial) {
      ghost = source.clone();
      const mat = ghost as MeshStandardMaterial;
      mat.transparent = opacity < 0.999;
      mat.opacity = opacity;
      mat.depthWrite = options.depthWrite;
      mat.side = DoubleSide as Side;
      mat.emissiveIntensity = Math.min(mat.emissiveIntensity, 0.02);
      if (options.desaturate > 0) {
        mat.color.offsetHSL(0, -options.desaturate, 0.06);
      }
    } else if (source instanceof MeshBasicMaterial) {
      ghost = source.clone();
      const mat = ghost as MeshBasicMaterial;
      mat.transparent = opacity < 0.999;
      mat.opacity = opacity;
      mat.depthWrite = options.depthWrite;
    } else {
      ghost = source.clone();
      const anyMat = ghost as Material & { transparent?: boolean; opacity?: number; depthWrite?: boolean };
      anyMat.transparent = opacity < 0.999;
      anyMat.opacity = opacity;
      anyMat.depthWrite = options.depthWrite;
    }
    ghost.userData.isGhostMaterial = true;
    ghost.userData.ghostSourceUuid = source.uuid;
    this.cache.set(key, ghost);
    return ghost;
  }

  dispose(): void {
    for (const material of this.cache.values()) material.dispose();
    this.cache.clear();
  }
}

export function ghostOpacityForRole(role: string | undefined, config: GhostAppearanceConfig): number {
  if (!role) return config.wallOpacity;
  if (role === 'floor-plate' || role === 'void-backdrop') return config.floorOpacity;
  if (role === 'floor-perimeter') return Math.max(config.floorOpacity, config.wallOpacity);
  if (role === 'unit-floor' || role === 'service-floor') return config.unitOpacity;
  if (role === 'unit-roof') return config.roofOpacity;
  if (
    role === 'unit-wall' ||
    role === 'service-wall' ||
    role === 'structural-wall' ||
    role === 'partition-wall' ||
    role === 'void-railing'
  ) {
    return config.wallOpacity;
  }
  return config.wallOpacity;
}

export function shouldShowInGhost(role: string | undefined): boolean {
  if (!role) return true;
  if (GHOST_HIDE_ROLES.has(role)) return false;
  return GHOST_SHOW_ROLES.has(role);
}

/**
 * Floor group üzerinde ghost görünüm uygular / geri alır.
 */
export class FloorGhostAppearance {
  private readonly backups = new Map<string, MeshMaterialBackup[]>();
  private readonly cache = new GhostMaterialCache();
  private config: GhostAppearanceConfig = { ...DEFAULT_GHOST_APPEARANCE };

  setConfig(partial: Partial<GhostAppearanceConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  getConfig(): GhostAppearanceConfig {
    return { ...this.config };
  }

  apply(floorId: string, root: Object3D, masterOpacity = 1, ghost = true): void {
    const _masterOpacity = masterOpacity;
    this.restore(floorId);
    if (!ghost) return;

    const list: MeshMaterialBackup[] = [];
    const config = this.config;
    root.traverse((obj) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      if (mesh.userData?.skipGhost) return;
      const semantic = mesh.userData?.semanticRole as string | undefined;

      list.push({
        mesh,
        materials: Array.isArray(mesh.material) ? [...(mesh.material as Material[])] : (mesh.material as Material),
        layersMask: mesh.layers.mask,
        wasVisible: mesh.visible
      });

      if (!shouldShowInGhost(semantic)) {
        mesh.visible = false;
        mesh.layers.set(1);
        return;
      }

      const roleOpacity = ghostOpacityForRole(semantic, config);
      const opacity = Math.max(0.02, Math.min(1, roleOpacity * Math.max(0.05, _masterOpacity)));
      const depthWrite =
        semantic === 'floor-plate' || semantic === 'void-backdrop'
          ? config.depthWritePlate
          : config.depthWriteOthers;
      const source = mesh.material;
      if (!source) return;
      if (Array.isArray(source)) {
        mesh.material = source.map((mat) =>
          this.cache.acquire(mat, opacity, { depthWrite, desaturate: config.desaturate, role: semantic })
        );
      } else {
        mesh.material = this.cache.acquire(source, opacity, {
          depthWrite,
          desaturate: config.desaturate,
          role: semantic
        });
      }
      mesh.visible = true;
      mesh.layers.set(1);
      // Plate biraz önde kalsın; z-fighting azalt
      if (semantic === 'floor-plate') mesh.renderOrder = 1;
      else if (semantic === 'void-backdrop') mesh.renderOrder = 0;
      else mesh.renderOrder = 2;
    });
    this.backups.set(floorId, list);
  }

  restore(floorId: string): void {
    const list = this.backups.get(floorId);
    if (!list) return;
    for (const item of list) {
      item.mesh.material = item.materials;
      item.mesh.layers.mask = item.layersMask;
      item.mesh.visible = item.wasVisible;
      item.mesh.renderOrder = 0;
    }
    this.backups.delete(floorId);
  }

  restoreAll(): void {
    for (const floorId of [...this.backups.keys()]) this.restore(floorId);
  }

  dispose(): void {
    this.restoreAll();
    this.cache.dispose();
  }
}
