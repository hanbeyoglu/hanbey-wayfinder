import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  Vector3
} from 'three';
import {
  arrowSlots,
  buildRouteArcLengthPath,
  sampleAtDistance,
  type RouteArcLengthPath
} from './route-arc-length';
import type { RouteAnimationOptions, RouteAppearanceOptions, RouteFlowAnimation, RouteRevealAnimation } from './route-animation-options';
import { DEFAULT_ROUTE_CAMERA } from './route-camera-options';
import { mapPointToWorld } from './scene-math';
import type { RoutePoint } from './routing-types';
import type { SemanticRenderRole } from './unit-color';

export interface RouteMeshOptions {
  color?: string | number;
  width?: number;
  thickness?: number;
  elevation?: number;
  opacity?: number;
  /** @deprecated appearance.animation tercih edin */
  animate?: boolean;
  showCenterline?: boolean;
}

interface PolyPoint {
  x: number;
  z: number;
  floorId: string;
  distance: number;
}

interface RibbonUniforms {
  uRevealProgress: { value: number };
  uGrow: { value: number };
  uOpacityMul: { value: number };
  uFlowPhase: { value: number };
  uFlowStrength: { value: number };
}

export interface RouteVisualHandle {
  group: Group;
  path: RouteArcLengthPath;
  totalLength: number;
  setRevealProgress(progress: number, reveal: RouteRevealAnimation): void;
  setFlowPhase(phase: number, flow: RouteFlowAnimation, options: RouteAnimationOptions): void;
  setPulse(intensity: number, phase: number): void;
  setOpacity(opacity: number): void;
  setMarkerReveal(startVisible: boolean, endEmphasis: number): void;
  updateArrows(progress: number, phase: number, spacing: number, moving: boolean): void;
  updateTraveler(progress: number, size: number, visible: boolean): void;
  setAppearance(appearance: Pick<RouteAppearanceOptions, 'color' | 'opacity'>): void;
  dispose(): void;
}

function toPolyPoints(points: readonly RoutePoint[], elevation: number): PolyPoint[] {
  const out: PolyPoint[] = [];
  let distance = 0;
  for (const point of points) {
    const world = mapPointToWorld(point.position, elevation);
    const prev = out[out.length - 1];
    if (prev) {
      const step = Math.hypot(world.x - prev.x, world.z - prev.z);
      if (step < 1e-4) continue;
      distance += step;
    }
    out.push({ x: world.x, z: world.z, floorId: point.floorId, distance });
  }
  return out;
}

function buildRibbonGeometry(points: readonly PolyPoint[], halfWidth: number, y: number): BufferGeometry {
  const geometry = new BufferGeometry();
  if (points.length < 2) return geometry;

  type Pair = { lx: number; lz: number; rx: number; rz: number; cx: number; cz: number; dist: number };
  const pairs: Pair[] = [];
  const up = new Vector3(0, 1, 0);
  const total = points[points.length - 1]!.distance || 1;

  const pushPair = (lx: number, lz: number, rx: number, rz: number, cx: number, cz: number, dist: number): void => {
    pairs.push({ lx, lz, rx, rz, cx, cz, dist });
  };

  for (let i = 0; i < points.length; i += 1) {
    const curr = points[i]!;
    const prev = points[i - 1] ?? curr;
    const next = points[i + 1] ?? curr;
    const dirIn = new Vector3(curr.x - prev.x, 0, curr.z - prev.z);
    const dirOut = new Vector3(next.x - curr.x, 0, next.z - curr.z);
    if (dirIn.lengthSq() < 1e-10) dirIn.copy(dirOut);
    if (dirOut.lengthSq() < 1e-10) dirOut.copy(dirIn);
    dirIn.normalize();
    dirOut.normalize();

    let tangent: Vector3;
    if (i === 0) tangent = dirOut.clone();
    else if (i === points.length - 1) tangent = dirIn.clone();
    else tangent = dirIn.clone().add(dirOut).normalize();

    let side = new Vector3().crossVectors(up, tangent);
    if (side.lengthSq() < 1e-10) side = new Vector3(1, 0, 0);
    side.normalize();

    let miterScale = 1;
    if (i > 0 && i < points.length - 1) {
      const join = dirIn.clone().add(dirOut).normalize();
      const joinSide = new Vector3().crossVectors(up, join).normalize();
      const turn = dirIn.dot(dirOut);
      if (turn < 0.25) {
        const sideIn = new Vector3().crossVectors(up, dirIn).normalize();
        const sideOut = new Vector3().crossVectors(up, dirOut).normalize();
        pushPair(
          curr.x + sideIn.x * halfWidth, curr.z + sideIn.z * halfWidth,
          curr.x - sideIn.x * halfWidth, curr.z - sideIn.z * halfWidth,
          curr.x, curr.z, curr.distance
        );
        pushPair(
          curr.x + sideOut.x * halfWidth, curr.z + sideOut.z * halfWidth,
          curr.x - sideOut.x * halfWidth, curr.z - sideOut.z * halfWidth,
          curr.x, curr.z, curr.distance
        );
        continue;
      }
      const miter =
        halfWidth / Math.max(0.35, Math.abs(side.dot(new Vector3().crossVectors(up, dirOut).normalize())));
      miterScale = Math.min(1.6, miter / halfWidth);
      side = joinSide;
    }

    pushPair(
      curr.x + side.x * halfWidth * miterScale, curr.z + side.z * halfWidth * miterScale,
      curr.x - side.x * halfWidth * miterScale, curr.z - side.z * halfWidth * miterScale,
      curr.x, curr.z, curr.distance
    );
  }

  const start = points[0]!;
  const end = points[points.length - 1]!;
  const startDir = new Vector3(points[1]!.x - start.x, 0, points[1]!.z - start.z).normalize();
  const endDir = new Vector3(end.x - points[points.length - 2]!.x, 0, end.z - points[points.length - 2]!.z).normalize();
  const startSide = new Vector3().crossVectors(up, startDir).normalize();
  const endSide = new Vector3().crossVectors(up, endDir).normalize();
  const capSegments = 6;
  const startPairs: Pair[] = [];
  const endPairs: Pair[] = [];
  for (let i = 1; i <= capSegments; i += 1) {
    const t = (i / capSegments) * Math.PI;
    const s = Math.sin(t);
    const c = Math.cos(t);
    startPairs.push({
      lx: start.x - startDir.x * halfWidth * s + startSide.x * halfWidth * c,
      lz: start.z - startDir.z * halfWidth * s + startSide.z * halfWidth * c,
      rx: start.x - startDir.x * halfWidth * s - startSide.x * halfWidth * c,
      rz: start.z - startDir.z * halfWidth * s - startSide.z * halfWidth * c,
      cx: start.x, cz: start.z, dist: 0
    });
    endPairs.push({
      lx: end.x + endDir.x * halfWidth * s + endSide.x * halfWidth * c,
      lz: end.z + endDir.z * halfWidth * s + endSide.z * halfWidth * c,
      rx: end.x + endDir.x * halfWidth * s - endSide.x * halfWidth * c,
      rz: end.z + endDir.z * halfWidth * s - endSide.z * halfWidth * c,
      cx: end.x, cz: end.z, dist: total
    });
  }

  const all = [...startPairs.reverse(), ...pairs, ...endPairs];
  const count = all.length;
  const positions = new Float32Array(count * 2 * 3);
  const normals = new Float32Array(count * 2 * 3);
  const arcLength = new Float32Array(count * 2);
  const centerXZ = new Float32Array(count * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i < count; i += 1) {
    const p = all[i]!;
    const a = p.dist / total;
    positions[i * 6] = p.lx;
    positions[i * 6 + 1] = y;
    positions[i * 6 + 2] = p.lz;
    positions[i * 6 + 3] = p.rx;
    positions[i * 6 + 4] = y;
    positions[i * 6 + 5] = p.rz;
    normals[i * 6 + 1] = 1;
    normals[i * 6 + 4] = 1;
    arcLength[i * 2] = a;
    arcLength[i * 2 + 1] = a;
    centerXZ[i * 4] = p.cx;
    centerXZ[i * 4 + 1] = p.cz;
    centerXZ[i * 4 + 2] = p.cx;
    centerXZ[i * 4 + 3] = p.cz;
    if (i < count - 1) {
      const ia = i * 2;
      indices.push(ia, ia + 1, ia + 2, ia + 1, ia + 3, ia + 2);
    }
  }

  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('arcLength', new BufferAttribute(arcLength, 1));
  geometry.setAttribute('centerXZ', new BufferAttribute(centerXZ, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function createFlowTexture(): CanvasTexture {
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 8;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, 64, 0);
  gradient.addColorStop(0, 'rgba(255,255,255,0)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 8);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createRouteMaterial(color: string | number, opacity: number, uniforms: RibbonUniforms): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    color,
    roughness: 0.42,
    metalness: 0.04,
    emissive: color,
    emissiveIntensity: 0.24,
    depthWrite: opacity >= 0.99,
    transparent: opacity < 0.99,
    opacity,
    side: DoubleSide
  });
  material.polygonOffset = true;
  material.polygonOffsetFactor = -2;
  material.polygonOffsetUnits = -2;
  material.userData.routeUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uRevealProgress: uniforms.uRevealProgress,
      uGrow: uniforms.uGrow,
      uOpacityMul: uniforms.uOpacityMul,
      uFlowPhase: uniforms.uFlowPhase,
      uFlowStrength: uniforms.uFlowStrength
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float arcLength;
attribute vec2 centerXZ;
varying float vArcLength;
uniform float uGrow;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vArcLength = arcLength;
transformed.x = mix(centerXZ.x, transformed.x, clamp(uGrow, 0.05, 1.0));
transformed.z = mix(centerXZ.y, transformed.z, clamp(uGrow, 0.05, 1.0));`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vArcLength;
uniform float uRevealProgress;
uniform float uOpacityMul;
uniform float uFlowPhase;
uniform float uFlowStrength;`
      )
      .replace(
        '#include <dithering_fragment>',
        `if (vArcLength > uRevealProgress + 0.001) discard;
float flowBand = 1.0 - smoothstep(0.0, 0.14, abs(fract(vArcLength * 2.2 - uFlowPhase) - 0.5));
gl_FragColor.rgb += vec3(0.32, 0.52, 1.0) * flowBand * uFlowStrength;
gl_FragColor.a *= uOpacityMul;
#include <dithering_fragment>`
      );
  };
  material.customProgramCacheKey = () => 'wayfinder-route-ribbon-v2';
  return material;
}

export type RouteDestinationMarkerMeta = {
  spaceId?: string;
  entranceId?: string;
  floorId?: string;
};

export function createRouteVisual(
  points: readonly RoutePoint[],
  appearance: RouteAppearanceOptions,
  elevation = 0.08,
  options?: { destinationMeta?: RouteDestinationMarkerMeta }
): RouteVisualHandle {
  const group = new Group();
  group.userData = { semanticGroup: 'routeGroup', semanticRole: 'route' as SemanticRenderRole };
  const path = buildRouteArcLengthPath(points, elevation);
  const uniforms: RibbonUniforms = {
    uRevealProgress: { value: 1 },
    uGrow: { value: 1 },
    uOpacityMul: { value: appearance.opacity },
    uFlowPhase: { value: 0 },
    uFlowStrength: { value: 0 }
  };
  const material = createRouteMaterial(appearance.color, appearance.opacity, uniforms);
  group.userData.routeMaterial = material;
  group.userData.routeUniforms = uniforms;

  const poly = toPolyPoints(points, elevation);
  if (poly.length >= 2) {
    const ribbon = new Mesh(buildRibbonGeometry(poly, appearance.width / 2, elevation), material);
    ribbon.renderOrder = 3;
    ribbon.userData = { semanticRole: 'route' as SemanticRenderRole, floorId: points[0]!.floorId, routeRibbon: true };
    group.add(ribbon);
    group.userData.ribbonMesh = ribbon;
  }

  for (const point of points) {
    const anchor = new Mesh(new CylinderGeometry(0.001, 0.001, 0.001, 3), material);
    anchor.position.copy(mapPointToWorld(point.position, elevation));
    anchor.visible = false;
    anchor.userData = { semanticRole: 'route' as SemanticRenderRole, floorId: point.floorId };
    group.add(anchor);
  }

  const start = points[0]!;
  const end = points[points.length - 1]!;
  const startMarker = new Mesh(
    new CylinderGeometry(appearance.width * 0.55, appearance.width * 0.55, 0.045, 24),
    new MeshStandardMaterial({ color: '#1d4ed8', emissive: '#1d4ed8', emissiveIntensity: 0.3, roughness: 0.45 })
  );
  startMarker.position.copy(mapPointToWorld(start.position, elevation + 0.03));
  startMarker.renderOrder = 4;
  startMarker.userData = { semanticRole: 'route-marker' as SemanticRenderRole, floorId: start.floorId, marker: 'origin' };
  startMarker.raycast = () => {};
  group.add(startMarker);

  const endRing = new Mesh(
    new CylinderGeometry(appearance.width * 0.75, appearance.width * 0.75, 0.04, 28),
    new MeshStandardMaterial({ color: '#e35a38', emissive: '#e35a38', emissiveIntensity: 0.22, roughness: 0.5 })
  );
  endRing.position.copy(mapPointToWorld(end.position, elevation + 0.03));
  endRing.renderOrder = 4;
  endRing.userData = {
    semanticRole: 'route-marker' as SemanticRenderRole,
    floorId: end.floorId,
    marker: 'destination',
    spaceId: options?.destinationMeta?.spaceId,
    entranceId: options?.destinationMeta?.entranceId
  };
  endRing.raycast = () => {};
  group.add(endRing);

  const endPin = new Mesh(
    new CylinderGeometry(0.05, 0.05, 0.42, 12),
    new MeshStandardMaterial({ color: '#e35a38', roughness: 0.45 })
  );
  endPin.position.copy(mapPointToWorld(end.position, elevation + 0.24));
  endPin.renderOrder = 4;
  endPin.userData = {
    semanticRole: 'route-marker' as SemanticRenderRole,
    floorId: end.floorId,
    marker: 'destination',
    spaceId: options?.destinationMeta?.spaceId,
    entranceId: options?.destinationMeta?.entranceId
  };
  endPin.raycast = () => {};
  group.add(endPin);

  const arrowMat = new MeshBasicMaterial({ color: '#dbeafe', transparent: true, opacity: 0.92, depthWrite: false });
  const arrowGeo = new ConeGeometry(appearance.width * 0.22, appearance.width * 0.55, 3);
  arrowGeo.rotateX(Math.PI / 2);
  const arrowMeshes: Mesh[] = [];
  for (let i = 0; i < 24; i += 1) {
    const mesh = new Mesh(arrowGeo, arrowMat);
    mesh.visible = false;
    mesh.renderOrder = 5;
    mesh.userData = { semanticRole: 'route' as SemanticRenderRole, floorId: points[0]?.floorId };
    group.add(mesh);
    arrowMeshes.push(mesh);
  }

  const traveler = new Mesh(
    new CylinderGeometry(1, 1, 0.04, 16),
    new MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.95, depthWrite: false })
  );
  traveler.visible = false;
  traveler.renderOrder = 6;
  traveler.userData = { semanticRole: 'route' as SemanticRenderRole, floorId: points[0]?.floorId, routeTraveler: true };
  group.add(traveler);

  const tmpPos = new Vector3();
  const tmpTan = new Vector3();
  let flowTexture: CanvasTexture | null = null;
  let baseEmissive = 0.24;
  let baseOpacity = appearance.opacity;

  const dispose = (): void => {
    const seen = new Set<object>();
    group.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      if (!seen.has(object.geometry)) {
        seen.add(object.geometry);
        object.geometry.dispose();
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const item of materials) {
        if (item && !seen.has(item)) {
          seen.add(item);
          item.dispose();
        }
      }
    });
    flowTexture?.dispose();
    flowTexture = null;
    group.clear();
  };
  group.userData.dispose = dispose;

  const handle: RouteVisualHandle = {
    group,
    path,
    totalLength: path.totalLength,
    setRevealProgress(progress: number, reveal: RouteRevealAnimation): void {
      const p = Math.min(1, Math.max(0, progress));
      if (reveal === 'none') {
        uniforms.uRevealProgress.value = 1;
        uniforms.uGrow.value = 1;
        uniforms.uOpacityMul.value = baseOpacity;
      } else if (reveal === 'draw') {
        uniforms.uRevealProgress.value = p;
        uniforms.uGrow.value = 1;
        uniforms.uOpacityMul.value = baseOpacity;
      } else if (reveal === 'fade') {
        uniforms.uRevealProgress.value = 1;
        uniforms.uGrow.value = 1;
        uniforms.uOpacityMul.value = baseOpacity * p;
      } else {
        uniforms.uRevealProgress.value = 1;
        uniforms.uGrow.value = 0.12 + 0.88 * p;
        uniforms.uOpacityMul.value = baseOpacity;
      }
      material.opacity = Math.min(1, uniforms.uOpacityMul.value);
      material.transparent = material.opacity < 0.99;
      material.depthWrite = material.opacity >= 0.99;
    },
    setFlowPhase(phase: number, flow: RouteFlowAnimation, options: RouteAnimationOptions): void {
      if (flow === 'flow') {
        if (!flowTexture) flowTexture = createFlowTexture();
        void flowTexture;
        uniforms.uFlowPhase.value = phase;
        uniforms.uFlowStrength.value = 0.22 * Math.min(1, options.flowSpeed || 1);
      } else {
        uniforms.uFlowStrength.value = 0;
      }
    },
    setPulse(intensity: number, phase: number): void {
      const wave = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
      const mul = 1 - intensity * 0.32 + intensity * 0.32 * wave;
      uniforms.uOpacityMul.value = baseOpacity * Math.max(0.55, mul);
      material.emissiveIntensity = baseEmissive * (0.85 + intensity * 0.3 * wave);
      material.opacity = Math.min(1, uniforms.uOpacityMul.value);
      material.transparent = material.opacity < 0.99;
    },
    setOpacity(opacity: number): void {
      baseOpacity = opacity;
      uniforms.uOpacityMul.value = opacity;
      material.opacity = opacity;
      material.transparent = opacity < 0.99;
      material.depthWrite = opacity >= 0.99;
    },
    setMarkerReveal(startVisible: boolean, endEmphasis: number): void {
      startMarker.visible = startVisible;
      endRing.visible = endEmphasis > 0.02;
      endPin.visible = endEmphasis > 0.02;
      (endRing.material as MeshStandardMaterial).emissiveIntensity = 0.15 + endEmphasis * 0.35;
    },
    updateArrows(progress: number, phase: number, spacing: number, moving: boolean): void {
      const slots = arrowSlots(path, spacing);
      const revealDist = progress * path.totalLength;
      const shift = moving ? (phase % 1) * spacing : 0;
      for (let i = 0; i < arrowMeshes.length; i += 1) {
        const mesh = arrowMeshes[i]!;
        if (i >= slots.length || path.totalLength < 1e-6) {
          mesh.visible = false;
          continue;
        }
        let dist = slots[i]! + shift;
        while (dist > path.totalLength) dist -= spacing;
        while (dist < 0) dist += spacing;
        if (dist > revealDist + 0.05) {
          mesh.visible = false;
          continue;
        }
        sampleAtDistance(path, dist, tmpPos, tmpTan);
        mesh.visible = true;
        mesh.position.copy(tmpPos);
        mesh.position.y = elevation + 0.05;
        mesh.rotation.set(0, Math.atan2(tmpTan.x, tmpTan.z), 0);
      }
    },
    updateTraveler(progress: number, size: number, visible: boolean): void {
      if (!visible || path.totalLength < 1e-6) {
        traveler.visible = false;
        return;
      }
      sampleAtDistance(path, progress * path.totalLength, tmpPos, tmpTan);
      traveler.visible = true;
      traveler.position.copy(tmpPos);
      traveler.position.y = elevation + 0.06;
      traveler.scale.set(size, 1, size);
    },
    setAppearance(next: Pick<RouteAppearanceOptions, 'color' | 'opacity'>): void {
      material.color.set(next.color);
      material.emissive.set(next.color);
      handle.setOpacity(next.opacity);
    },
    dispose
  };
  return handle;
}

/** Geriye uyumlu ince sarmalayıcı. */
export function buildRouteMesh(points: readonly RoutePoint[], options: RouteMeshOptions = {}): Group {
  const color =
    typeof options.color === 'number' ? `#${new Color(options.color).getHexString()}` : String(options.color ?? '#2f6fed');
  const handle = createRouteVisual(
    points,
    {
      color,
      width: options.width ?? 0.3,
      opacity: options.opacity ?? 1,
      animation: {
        reveal: 'none',
        flow: 'none',
        revealDurationMs: 0,
        flowSpeed: 0,
        pulseIntensity: 0,
        arrowSpacing: 2.4,
        travelerSize: 0.16,
        autoplay: false,
        respectReducedMotion: true
      },
      camera: { ...DEFAULT_ROUTE_CAMERA, cameraPadding: { ...DEFAULT_ROUTE_CAMERA.cameraPadding } }
    },
    options.elevation ?? 0.08
  );
  handle.group.userData.animate = options.animate ?? false;
  return handle.group;
}

export function buildRoutingDebugGroup(
  nodes: readonly { id: string; floorId: string; position: readonly [number, number]; kind: string }[],
  edges: readonly { id?: string; from: string; to: string; status?: string }[],
  options: {
    elevation?: number;
    invalidEdgeIds?: ReadonlySet<string>;
    portals?: readonly {
      floorId: string;
      from: readonly [number, number];
      to: readonly [number, number];
    }[];
  } = {}
): Group {
  const elevation = options.elevation ?? 0.12;
  const invalidEdgeIds = options.invalidEdgeIds ?? new Set<string>();
  const group = new Group();
  group.userData = { semanticGroup: 'routingDebugGroup', semanticRole: 'routing-debug' as SemanticRenderRole };
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const nodeMat = new MeshStandardMaterial({ color: '#22c55e', emissive: '#166534', emissiveIntensity: 0.2 });
  const corridorMat = new MeshStandardMaterial({ color: '#3b82f6', emissive: '#1d4ed8', emissiveIntensity: 0.18 });
  const validEdgeMat = new MeshStandardMaterial({ color: '#38bdf8', roughness: 0.7 });
  const invalidEdgeMat = new MeshStandardMaterial({ color: '#ef4444', emissive: '#991b1b', emissiveIntensity: 0.25 });
  const entranceMat = new MeshStandardMaterial({ color: '#f97316', emissive: '#c2410c', emissiveIntensity: 0.2 });
  const kioskMat = new MeshStandardMaterial({ color: '#3b82f6', emissive: '#1d4ed8', emissiveIntensity: 0.2 });
  const portalMat = new MeshStandardMaterial({ color: '#a855f7', emissive: '#6b21a8', emissiveIntensity: 0.2 });

  for (const node of nodes) {
    const mat =
      node.kind === 'entrance'
        ? entranceMat
        : node.kind === 'kiosk'
          ? kioskMat
          : node.kind === 'path' || node.kind === 'junction'
            ? corridorMat
            : nodeMat;
    const mesh = new Mesh(new CylinderGeometry(0.12, 0.12, 0.1, 10), mat);
    mesh.position.copy(mapPointToWorld(node.position, elevation));
    mesh.userData = { semanticRole: 'routing-debug' as SemanticRenderRole, floorId: node.floorId, nodeId: node.id, kind: node.kind };
    mesh.raycast = () => {};
    group.add(mesh);
  }
  for (const edge of edges) {
    if (edge.status === 'inactive') continue;
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const from = mapPointToWorld(a.position, elevation);
    const to = mapPointToWorld(b.position, elevation);
    if (from.distanceTo(to) < 0.02) continue;
    const poly = [
      { x: from.x, z: from.z, floorId: a.floorId, distance: 0 },
      { x: to.x, z: to.z, floorId: b.floorId, distance: from.distanceTo(to) }
    ];
    const invalid = edge.id ? invalidEdgeIds.has(edge.id) : false;
    const mesh = new Mesh(buildRibbonGeometry(poly, invalid ? 0.05 : 0.035, elevation), invalid ? invalidEdgeMat : validEdgeMat);
    mesh.userData = {
      semanticRole: 'routing-debug' as SemanticRenderRole,
      floorId: a.floorId,
      edgeId: edge.id,
      edgeValid: !invalid
    };
    group.add(mesh);
  }
  for (const portal of options.portals ?? []) {
    const from = mapPointToWorld(portal.from, elevation + 0.02);
    const to = mapPointToWorld(portal.to, elevation + 0.02);
    if (from.distanceTo(to) < 0.02) continue;
    const poly = [
      { x: from.x, z: from.z, floorId: portal.floorId, distance: 0 },
      { x: to.x, z: to.z, floorId: portal.floorId, distance: from.distanceTo(to) }
    ];
    const mesh = new Mesh(buildRibbonGeometry(poly, 0.04, elevation + 0.02), portalMat);
    mesh.userData = {
      semanticRole: 'routing-debug' as SemanticRenderRole,
      floorId: portal.floorId,
      portal: true
    };
    mesh.raycast = () => {};
    group.add(mesh);
  }
  group.userData.disposeMaterials = [
    nodeMat,
    corridorMat,
    validEdgeMat,
    invalidEdgeMat,
    entranceMat,
    kioskMat,
    portalMat
  ];
  return group;
}
