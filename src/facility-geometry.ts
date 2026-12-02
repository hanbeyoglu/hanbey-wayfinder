import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3
} from 'three';
import type { ArchitecturalObjectKind } from './architectural-object-kind';
import type { Point2D, SpaceEntrance } from './types';
import { polygonCentroid } from './architectural-geometry';
import { mapPointToWorld } from './scene-math';
import {
  boundsOfRing,
  localToPlan,
  resolveConnectorHeading,
  resolveEscalatorBankGeometry,
  resolveEscalatorBankLayout,
  resolveStairGeometry,
  resolveStraightStairLayout,
  resolveStairGuardVisibility,
  resolveStairRailingSegments,
  resolveUShapedStairLayout,
  type EscalatorBankGeometry,
  type StairLayout,
  type VerticalConnectorDisplayMode,
  type VerticalConnectorGeometry
} from './vertical-connector-geometry';
import type { MapConnector } from './poi-types';

export type { StairLayout, VerticalConnectorGeometry, EscalatorBankGeometry, VerticalConnectorDisplayMode };
export type StairGuardStyle = 'open-railing' | 'glass-railing' | 'solid-wall' | 'none';
export {
  resolveStairGeometry,
  resolveEscalatorBankGeometry,
  resolveConnectorHeading,
  resolveUShapedStairLayout,
  resolveStraightStairLayout,
  resolveEscalatorBankLayout,
  stairStepCount,
  boundsOfRing,
  localToPlan,
  CUTAWAY_LIMITS
} from './vertical-connector-geometry';

export interface FacilityThemeColors {
  elevator?: { doorColor?: string; frameColor?: string };
  stairs?: { stepColor?: string; riserColor?: string; railingColor?: string; guardStyle?: StairGuardStyle };
  escalator?: { stepColor?: string; panelColor?: string; accentColor?: string; handrailColor?: string };
  serviceRoomColor?: string;
  informationDeskColor?: string;
}

export interface FacilityBuildOptions {
  kind: ArchitecturalObjectKind;
  spaceId: string;
  floorId: string;
  ring: readonly Point2D[];
  entrances?: readonly SpaceEntrance[];
  poiId?: string | null;
  connectorId?: string | null;
  accessible?: boolean;
  direction?: 'up' | 'down' | 'both';
  floorY: number;
  /** Kat plakası üst yüzeyi — opening pit bunun altına iner. */
  plateTopY?: number;
  castShadow: boolean;
  colors: FacilityThemeColors;
  /** 0 uzak … 1 yakın — detay görünürlüğü. */
  detailLevel: number;
  unitsPerMeter?: number;
  stairLayout?: StairLayout;
  displayMode?: VerticalConnectorDisplayMode;
  connector?: Pick<MapConnector, 'id' | 'floorId' | 'linkedFloorIds' | 'direction' | 'point'> | null;
  pairedConnectorId?: string | null;
  upConnectorId?: string | null;
  downConnectorId?: string | null;
  upPoiId?: string | null;
  downPoiId?: string | null;
}

export interface FacilityBuildResult {
  group: Group;
  selectable: Mesh[];
  disposeMaterials: MeshStandardMaterial[];
  vertical?: VerticalConnectorGeometry | EscalatorBankGeometry;
  approachPoint?: Point2D;
  warnings: string[];
  /** plateTop göreli görünür bounds (test). */
  visibleBounds?: { minY: number; maxY: number };
}

const sharedGeometries = {
  box: new BoxGeometry(1, 1, 1),
  plane: new PlaneGeometry(1, 1)
};

function mat(
  color: string,
  roughness: number,
  metalness = 0.05,
  cache: Map<string, MeshStandardMaterial>,
  extras?: Partial<MeshStandardMaterial>
): MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}|${extras?.transparent ? 1 : 0}|${extras?.opacity ?? 1}`;
  let m = cache.get(key);
  if (!m) {
    m = new MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...extras
    });
    cache.set(key, m);
  }
  return m;
}

function tagMesh(
  mesh: Mesh,
  opts: FacilityBuildOptions,
  role: string,
  lodMin = 0,
  override?: { poiId?: string | null; connectorId?: string | null }
): void {
  mesh.userData = {
    spaceId: opts.spaceId,
    poiId: override?.poiId !== undefined ? override.poiId : opts.poiId ?? null,
    connectorId: override?.connectorId !== undefined ? override.connectorId : opts.connectorId ?? null,
    floorId: opts.floorId,
    semanticRole: opts.kind === 'stairs' ? 'stairs' : 'facility',
    facilityKind: opts.kind,
    role,
    facilityPart: true,
    lodMin
  };
  mesh.castShadow = opts.castShadow;
  mesh.receiveShadow = true;
}

function addRailSegment(group:Group,selectable:Mesh[],opts:FacilityBuildOptions,material:MeshStandardMaterial,from:Vector3,to:Vector3,thickness:number,role:string,lodMin=.3):Mesh|undefined{
  const delta=to.clone().sub(from),length=delta.length();if(length<.001)return;
  const mesh=new Mesh(sharedGeometries.box,material);mesh.scale.set(length,thickness,thickness);mesh.position.copy(from).add(to).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new Vector3(1,0,0),delta.normalize());tagMesh(mesh,opts,role,lodMin);group.add(mesh);selectable.push(mesh);return mesh;
}

function addBox(
  group: Group,
  selectable: Mesh[],
  opts: FacilityBuildOptions,
  material: MeshStandardMaterial,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  role: string,
  rotY = 0,
  lodMin = 0,
  override?: { poiId?: string | null; connectorId?: string | null }
): Mesh {
  const mesh = new Mesh(sharedGeometries.box, material);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotY;
  tagMesh(mesh, opts, role, lodMin, override);
  group.add(mesh);
  selectable.push(mesh);
  return mesh;
}

export function buildFacilityModel(
  opts: FacilityBuildOptions,
  materialCache: Map<string, MeshStandardMaterial>
): FacilityBuildResult {
  const group = new Group();
  group.userData = {
    semanticRole: opts.kind,
    spaceId: opts.spaceId,
    poiId: opts.poiId ?? null,
    connectorId: opts.connectorId ?? null,
    floorId: opts.floorId,
    isFacilityGroup: true
  };
  const selectable: Mesh[] = [];
  const disposeMaterials: MeshStandardMaterial[] = [];
  let vertical: VerticalConnectorGeometry | EscalatorBankGeometry | undefined;
  let approachPoint: Point2D | undefined;
  let visibleBounds: { minY: number; maxY: number } | undefined;
  const warnings: string[] = [];

  switch (opts.kind) {
    case 'elevator':
      buildElevator(opts, group, selectable, materialCache);
      break;
    case 'stairs': {
      const built = buildArchitecturalStairs(opts, group, selectable, materialCache);
      vertical = built.geom;
      approachPoint = built.geom.approachPoint;
      warnings.push(...built.geom.warnings);
      visibleBounds = built.visibleBounds;
      break;
    }
    case 'escalator': {
      const built = buildArchitecturalEscalator(opts, group, selectable, materialCache);
      vertical = built.geom;
      approachPoint = built.geom.upApproach;
      warnings.push(...built.geom.warnings);
      visibleBounds = built.visibleBounds;
      break;
    }
    case 'information':
      buildInformationDesk(opts, group, selectable, materialCache);
      break;
    case 'entrance':
      buildEntrancePortal(opts, group, selectable, materialCache);
      break;
    case 'restroom':
    case 'service-room':
      buildServiceShell(opts, group, selectable, materialCache);
      break;
    default:
      break;
  }

  return { group, selectable, disposeMaterials, vertical, approachPoint, warnings, visibleBounds };
}

function buildElevator(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): void {
  const b = boundsOfRing(opts.ring);
  const yaw = resolveConnectorHeading(opts.ring, opts.entrances);
  const frame = mat(opts.colors.elevator?.frameColor ?? '#c8c4bc', 0.72, 0.18, cache);
  const door = mat(opts.colors.elevator?.doorColor ?? '#9aa3ad', 0.45, 0.35, cache);
  const floorMat = mat('#d8d4cc', 0.9, 0.04, cache);
  const accent = mat(opts.accessible ? '#4a7ec7' : '#b8b4ac', 0.55, 0.2, cache);

  const baseY = opts.floorY + 0.03;
  addBox(group, selectable, opts, frame, b.w * 0.92, 1.15, b.d * 0.92, b.cx, baseY + 0.58, -b.cy, 'shaft', yaw);
  addBox(group, selectable, opts, floorMat, b.w * 0.95, 0.04, b.d * 0.35, b.cx, baseY, -b.cy + Math.cos(yaw) * b.d * 0.28, 'lobby', yaw);

  const doorW = Math.min(0.55, b.w * 0.28);
  const doorH = 0.95;
  const doorZ = -b.cy + Math.cos(yaw) * (b.d * 0.42);
  const doorX = b.cx;
  const ox = Math.sin(yaw) * 0.32;
  addBox(group, selectable, opts, door, doorW, doorH, 0.04, doorX - ox, baseY + doorH / 2, doorZ, 'door', yaw, 0.35);
  addBox(group, selectable, opts, door, doorW, doorH, 0.04, doorX + ox, baseY + doorH / 2, doorZ, 'door', yaw, 0.35);
  addBox(group, selectable, opts, frame, 0.04, doorH, 0.05, doorX, baseY + doorH / 2, doorZ, 'mullion', yaw, 0.35);
  addBox(group, selectable, opts, accent, 0.35, 0.08, 0.04, doorX, baseY + 1.08, doorZ, 'indicator', yaw, 0.35);
}

function connectorStub(opts: FacilityBuildOptions): Pick<MapConnector, 'id' | 'floorId' | 'linkedFloorIds' | 'direction' | 'point'> {
  const b = boundsOfRing(opts.ring);
  return opts.connector ?? {
    id: opts.connectorId ?? `conn-${opts.spaceId}`,
    floorId: opts.floorId,
    linkedFloorIds: [],
    direction: opts.direction ?? 'both',
    point: opts.entrances?.[0]?.point ?? [b.cx, b.cy]
  };
}

function buildArchitecturalStairs(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): { geom: VerticalConnectorGeometry; visibleBounds: { minY: number; maxY: number } } {
  const mode = opts.displayMode ?? 'cutaway';
  const geom = resolveStairGeometry({
    connector: connectorStub(opts),
    ring: opts.ring,
    entrances: opts.entrances,
    unitsPerMeter: opts.unitsPerMeter,
    layout: opts.stairLayout ?? 'u-shaped',
    displayMode: mode
  });

  const stepMat = mat(opts.colors.stairs?.stepColor ?? '#c4bfb4', 0.9, 0.04, cache);
  const riserMat = mat(opts.colors.stairs?.riserColor ?? '#aaa69f', 0.92, 0.03, cache);
  const railMat = mat(opts.colors.stairs?.railingColor ?? '#8e8983', 0.45, 0.35, cache);
  const landingMat = mat('#d2cdc4', 0.88, 0.04, cache);
  const pitMat = mat('#5a5e66', 0.95, 0.02, cache, { transparent: true, opacity: 0.88 });
  const pitWallMat = mat('#6e727a', 0.9, 0.05, cache);
  const glassMat = mat('#cbd7dc', 0.28, 0.08, cache, { transparent:true, opacity:.38 });
  const guardStyle=opts.colors.stairs?.guardStyle??'open-railing';

  const plateTop = opts.plateTopY ?? opts.floorY;
  const open = boundsOfRing(geom.opening.outer);
  const layout = geom.layout === 'straight'
    ? resolveStraightStairLayout({
        width: geom.width,
        stepRise: geom.stepRise,
        stepRun: geom.stepRun,
        landingDepth: geom.landingDepth,
        openingWidth: open.w,
        openingDepth: open.d,
        railHeight: geom.railHeight,
        pitDepth: geom.pitDepth,
        displayMode: mode,
        goDown: geom.direction !== 'up'
      })
    : resolveUShapedStairLayout({
        width: geom.width,
        stepRise: geom.stepRise,
        stepRun: geom.stepRun,
        landingDepth: geom.landingDepth,
        openingWidth: open.w,
        openingDepth: open.d,
        railHeight: geom.railHeight,
        floorRise: geom.rise,
        pitDepth: geom.pitDepth,
        displayMode: mode
      });

  for (const box of layout.boxes) {
    if(!resolveStairGuardVisibility({guardStyle,displayMode:mode,semanticRole:box.role}))continue;
    const plan = localToPlan(geom.openingCenter, geom.heading, box.cx, box.cz);
    const material = box.role === 'stair-opening'
      ? pitMat
      : box.role === 'stair-pit-wall'
        ? pitWallMat
        : box.role === 'stair-railing'
          ? (guardStyle==='glass-railing'?glassMat:railMat)
          : box.role === 'stair-landing'
            ? landingMat
            : stepMat;
    const lodMin = box.role === 'stair-railing' || box.role === 'stair-pit-wall' ? 0.35 : 0;
    addBox(
      group,
      selectable,
      opts,
      material,
      box.sx,
      box.sy,
      box.sz,
      plan[0],
      plateTop + box.cy,
      -plan[1],
      box.role,
      geom.heading,
      lodMin
    );
    if(box.role==='stair-flight'&&opts.detailLevel>.25){const face=localToPlan(geom.openingCenter,geom.heading,box.cx,box.cz+box.sz/2);addBox(group,selectable,opts,riserMat,box.sx,Math.max(box.sy,geom.stepRise*.72),Math.max(.018*(opts.unitsPerMeter??1),box.sz*.08),face[0],plateTop+box.cy-geom.stepRise*.28,-face[1],'stair-riser',geom.heading,.2);}
  }

  if(guardStyle==='open-railing'){
    const upm=opts.unitsPerMeter&&opts.unitsPerMeter>0?opts.unitsPerMeter:1,postT=.045*upm,handT=.055*upm,segments=resolveStairRailingSegments({layout,connectorId:geom.connectorId,railHeight:Math.min(1.02*upm,geom.railHeight),unitsPerMeter:upm});
    group.userData.railingSegmentCount=segments.length;
    for(const segment of segments){const length=Math.hypot(segment.end[0]-segment.start[0],segment.end[2]-segment.start[2]),count=Math.max(2,Math.ceil(length/(1.0*upm))+1),tops:Vector3[]=[];for(let i=0;i<count;i++){const t=i/(count-1),x=segment.start[0]+(segment.end[0]-segment.start[0])*t,baseY=segment.start[1]+(segment.end[1]-segment.start[1])*t,z=segment.start[2]+(segment.end[2]-segment.start[2])*t,plan=localToPlan(geom.openingCenter,geom.heading,x,z),post=addBox(group,selectable,opts,railMat,postT,segment.height,postT,plan[0],plateTop+baseY+segment.height/2,-plan[1],segment.kind==='flight'?'stair-railing-post':'stair-landing-railing',geom.heading,.32);post.userData.railingSegmentId=segment.id;post.userData.railingBaseY=plateTop+baseY;post.userData.railingTopY=plateTop+baseY+segment.height;tops.push(new Vector3(plan[0],plateTop+baseY+segment.height,-plan[1]));}const handrail=addRailSegment(group,selectable,opts,railMat,tops[0]!,tops.at(-1)!,handT,'stair-handrail',.18);if(handrail)handrail.userData.railingSegmentId=segment.id;}
    const curbH=Math.min(.14*upm,.18*upm);for(const rail of layout.boxes.filter(box=>box.role==='stair-railing')){const plan=localToPlan(geom.openingCenter,geom.heading,rail.cx,rail.cz),curb=addBox(group,selectable,opts,landingMat,rail.sx,curbH,rail.sz,plan[0],plateTop+curbH/2,-plan[1],'stair-opening-curb',geom.heading,0);curb.userData.curbHeight=curbH;}
  }

  return {
    geom,
    visibleBounds: { minY: plateTop + layout.minY, maxY: plateTop + layout.maxY }
  };
}

function buildArchitecturalEscalator(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): { geom: EscalatorBankGeometry; visibleBounds: { minY: number; maxY: number } } {
  const mode = opts.displayMode ?? 'cutaway';
  const geom = resolveEscalatorBankGeometry({
    connector: connectorStub(opts),
    ring: opts.ring,
    entrances: opts.entrances,
    unitsPerMeter: opts.unitsPerMeter,
    upConnectorId: opts.upConnectorId ?? opts.connectorId,
    downConnectorId: opts.downConnectorId ?? opts.pairedConnectorId,
    displayMode: mode
  });

  // Orta gri metalik — siyah yığın görünümünü önle
  const stepMat = mat(opts.colors.escalator?.stepColor ?? '#8b939c', 0.55, 0.28, cache);
  const panelMat = mat(opts.colors.escalator?.panelColor ?? '#d0d6da', 0.4, 0.12, cache, { transparent: true, opacity: 0.62 });
  const handrail = mat(opts.colors.escalator?.handrailColor ?? '#5a6068', 0.45, 0.35, cache);
  const accent = mat(opts.colors.escalator?.accentColor ?? '#3a8fa8', 0.45, 0.2, cache);
  const pitMat = mat('#5c6168', 0.92, 0.02, cache, { transparent: true, opacity: 0.86 });
  const platformMat = mat('#a8b0b6', 0.6, 0.2, cache);

  const plateTop = opts.plateTopY ?? opts.floorY;
  const open = boundsOfRing(geom.opening.outer);
  const layout = resolveEscalatorBankLayout({
    bandWidth: geom.bandWidth,
    bankWidth: geom.bankWidth,
    rise: geom.rise,
    run: geom.run,
    platformLength: geom.platformLength,
    panelHeight: geom.panelHeight,
    openingWidth: open.w,
    openingDepth: open.d,
    pitDepth: geom.pitDepth,
    displayMode: mode
  });

  for (const box of layout.boxes) {
    const plan = localToPlan(geom.openingCenter, geom.heading, box.cx, box.cz);
    const override = box.band === 'up'
      ? { poiId: opts.upPoiId ?? opts.poiId ?? null, connectorId: geom.upConnectorId }
      : box.band === 'down'
        ? { poiId: opts.downPoiId ?? opts.poiId ?? null, connectorId: geom.downConnectorId }
        : undefined;
    const material = box.role === 'escalator-opening'
      ? pitMat
      : box.role === 'escalator-landing'
        ? (box.sy < 0.05 && box.sx < 0.3 ? accent : platformMat)
        : box.role === 'escalator-panel'
          ? (box.sy < 0.1 ? handrail : panelMat)
          : stepMat;
    const lodMin = box.role === 'escalator-panel' ? 0.3 : 0;
    addBox(
      group,
      selectable,
      opts,
      material,
      box.sx,
      box.sy,
      box.sz,
      plan[0],
      plateTop + box.cy,
      -plan[1],
      box.role,
      geom.heading,
      lodMin,
      override
    );
  }

  // Yön rozetleri — platform üstünde küçük accent
  for (const band of [
    { approach: geom.upApproach, poiId: opts.upPoiId, connectorId: geom.upConnectorId },
    { approach: geom.downApproach, poiId: opts.downPoiId, connectorId: geom.downConnectorId }
  ]) {
    addBox(
      group,
      selectable,
      opts,
      accent,
      0.18,
      0.035,
      0.22,
      band.approach[0],
      plateTop + 0.1,
      -band.approach[1],
      'escalator-landing',
      geom.heading,
      0.2,
      { poiId: band.poiId ?? opts.poiId ?? null, connectorId: band.connectorId }
    );
  }

  return {
    geom,
    visibleBounds: { minY: plateTop + layout.minY, maxY: plateTop + layout.maxY }
  };
}

function buildInformationDesk(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): void {
  const b = boundsOfRing(opts.ring);
  const desk = mat(opts.colors.informationDeskColor ?? '#d4cfc4', 0.75, 0.08, cache);
  const top = mat('#ebe6dc', 0.65, 0.05, cache);
  const baseY = opts.floorY + 0.02;
  addBox(group, selectable, opts, desk, b.w * 0.85, 0.55, b.d * 0.28, b.cx, baseY + 0.28, -b.cy + b.d * 0.22, 'desk');
  addBox(group, selectable, opts, desk, b.w * 0.28, 0.55, b.d * 0.7, b.cx - b.w * 0.28, baseY + 0.28, -b.cy, 'desk');
  addBox(group, selectable, opts, top, b.w * 0.88, 0.04, b.d * 0.32, b.cx, baseY + 0.58, -b.cy + b.d * 0.22, 'counter', 0, 0.3);
}

function buildEntrancePortal(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): void {
  const b = boundsOfRing(opts.ring);
  const frame = mat('#d9d4cb', 0.85, 0.05, cache);
  const baseY = opts.floorY + 0.02;
  addBox(group, selectable, opts, frame, 0.22, 1.2, b.d * 0.9, b.minX + 0.2, baseY + 0.6, -b.cy, 'portal');
  addBox(group, selectable, opts, frame, 0.22, 1.2, b.d * 0.9, b.maxX - 0.2, baseY + 0.6, -b.cy, 'portal');
  addBox(group, selectable, opts, frame, b.w * 0.95, 0.18, 0.22, b.cx, baseY + 1.15, -b.cy, 'lintel');
}

function buildServiceShell(
  opts: FacilityBuildOptions,
  group: Group,
  selectable: Mesh[],
  cache: Map<string, MeshStandardMaterial>
): void {
  const b = boundsOfRing(opts.ring);
  const wall = mat(opts.colors.serviceRoomColor ?? '#b8bdc4', 0.9, 0.04, cache);
  const floorMat = mat('#cdd1d6', 0.92, 0.03, cache);
  const baseY = opts.floorY + 0.02;
  addBox(group, selectable, opts, floorMat, b.w * 0.98, 0.05, b.d * 0.98, b.cx, baseY, -b.cy, 'floor');

  const yaw = resolveConnectorHeading(opts.ring, opts.entrances);
  const h = 0.95;
  addBox(group, selectable, opts, wall, b.w * 0.95, h, 0.1, b.cx, baseY + h / 2, -b.cy - Math.cos(yaw) * (b.d * 0.45), 'wall', yaw);
  addBox(group, selectable, opts, wall, 0.1, h, b.d * 0.9, b.cx - Math.cos(yaw) * (b.w * 0.45), baseY + h / 2, -b.cy, 'wall', yaw);
  addBox(group, selectable, opts, wall, 0.1, h, b.d * 0.9, b.cx + Math.cos(yaw) * (b.w * 0.45), baseY + h / 2, -b.cy, 'wall', yaw);
}

export function facilityMarkerElevation(kind: ArchitecturalObjectKind, base: number): number {
  if (kind === 'elevator') return base + 0.35;
  if (kind === 'stairs' || kind === 'escalator') return base + 0.15;
  if (kind === 'information') return base + 0.25;
  return base + 0.15;
}

export function disposeFacilitySharedGeometries(): void {
  void sharedGeometries;
}

export function facilityLabelPoint(ring: readonly Point2D[], entrances?: readonly SpaceEntrance[]): Point2D {
  if (entrances?.[0]) return entrances[0].point;
  return polygonCentroid(ring);
}

export function facilityWorldCenter(ring: readonly Point2D[], floorY: number): Vector3 {
  const c = polygonCentroid(ring);
  return mapPointToWorld(c, floorY);
}
