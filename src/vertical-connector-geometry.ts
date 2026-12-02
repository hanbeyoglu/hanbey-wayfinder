import type { MapConnector } from './poi-types';
import type { Point2D, PolygonGeometry, SpaceEntrance } from './types';
import { polygonCentroid } from './architectural-geometry';

export type StairLayout = 'straight' | 'u-shaped';

/**
 * Tek kat indoor görünüm politikası — MapDocument’i değiştirmez.
 * cutaway: varsayılan; alt kata sarkan full geometry yok.
 */
export type VerticalConnectorDisplayMode = 'symbolic' | 'cutaway' | 'full-stack';

export interface VerticalConnectorGeometry {
  connectorId: string;
  floorId: string;
  linkedFloorIds: readonly string[];
  direction: 'up' | 'down' | 'both';
  /** Plan heading: 0 = +Y (world −Z), radyan. */
  heading: number;
  width: number;
  run: number;
  rise: number;
  landingDepth: number;
  opening: PolygonGeometry;
  layout: StairLayout;
  approachPoint: Point2D;
  landingPoint: Point2D;
  openingCenter: Point2D;
  stepRise: number;
  stepRun: number;
  railHeight: number;
  /** Cutaway pit derinliği (plateTop’un altı, pozitif). */
  pitDepth: number;
  warnings: string[];
}

export interface EscalatorBankGeometry {
  connectorId: string;
  floorId: string;
  linkedFloorIds: readonly string[];
  heading: number;
  bandWidth: number;
  bankWidth: number;
  run: number;
  rise: number;
  platformLength: number;
  panelHeight: number;
  inclineRad: number;
  opening: PolygonGeometry;
  openingCenter: Point2D;
  upApproach: Point2D;
  downApproach: Point2D;
  upConnectorId: string | null;
  downConnectorId: string | null;
  pitDepth: number;
  warnings: string[];
}

/** Yerel stair kutusu — Y = plateTop göreli; X=lateral, Z=along (approach = +Z). */
export interface StairLayoutBox {
  role: 'stair-opening' | 'stair-landing' | 'stair-flight' | 'stair-railing' | 'stair-well' | 'stair-pit-wall';
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
}

export type Point3=readonly [x:number,y:number,z:number];
export interface ResolvedRailingSegment { id:string;kind:'flight'|'landing'|'opening';start:Point3;end:Point3;height:number;side:'left'|'right';connectorId:string }
export function resolveStairGuardVisibility(input:{guardStyle:'open-railing'|'glass-railing'|'solid-wall'|'none';displayMode:VerticalConnectorDisplayMode;semanticRole:string}):boolean{
  const {guardStyle,semanticRole}=input;if(guardStyle==='solid-wall')return true;
  if(['stair-pit-wall','stair-side-wall','stair-cutaway-cap','stair-railing-solid','solid-panel'].includes(semanticRole))return false;
  if(guardStyle==='open-railing'&&semanticRole==='stair-railing')return false;
  if(guardStyle==='none')return !semanticRole.includes('railing')&&!semanticRole.includes('handrail')&&!semanticRole.includes('guard')&&!semanticRole.includes('curb');
  return true;
}

export function resolveStairRailingSegments(input:{layout:UShapedStairLayoutResult;connectorId:string;railHeight:number;unitsPerMeter?:number}):ResolvedRailingSegment[]{
  const upm=input.unitsPerMeter&&input.unitsPerMeter>0?input.unitsPerMeter:1,epsilon=.08*upm,segments:ResolvedRailingSegment[]=[];
  for(const [index,rail] of input.layout.boxes.filter(box=>box.role==='stair-railing').entries()){const alongZ=rail.sz>=rail.sx,start:Point3=alongZ?[rail.cx,0,rail.cz-rail.sz/2]:[rail.cx-rail.sx/2,0,rail.cz],end:Point3=alongZ?[rail.cx,0,rail.cz+rail.sz/2]:[rail.cx+rail.sx/2,0,rail.cz];segments.push({id:`opening-${index}`,kind:'opening',start,end,height:input.railHeight,side:rail.cx<0?'left':'right',connectorId:input.connectorId});}
  const lanes=new Map<string,StairLayoutBox[]>();for(const step of input.layout.boxes.filter(box=>box.role==='stair-flight')){const key=step.cx.toFixed(4),lane=lanes.get(key)??[];lane.push(step);lanes.set(key,lane);}
  for(const [laneId,lane] of lanes){lane.sort((a,b)=>b.cz-a.cz);for(const side of[-1,1]as const){const first=lane[0]!,last=lane.at(-1)!,offset=side*(first.sx/2+.045*upm);segments.push({id:`flight-${laneId}-${side}`,kind:'flight',start:[first.cx+offset,first.cy+first.sy/2,first.cz],end:[last.cx+offset,last.cy+last.sy/2,last.cz],height:input.railHeight,side:side<0?'left':'right',connectorId:input.connectorId});}}
  const canonical=(segment:ResolvedRailingSegment)=>{const points=[segment.start,segment.end].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]);return points.flatMap(point=>point.map(value=>Math.round(value/epsilon))).join(':');},seen=new Set<string>();return segments.filter(segment=>{const key=canonical(segment);if(seen.has(key))return false;seen.add(key);return true;});
}

export interface UShapedStairLayoutResult {
  boxes: StairLayoutBox[];
  openingWidth: number;
  openingDepth: number;
  /** plateTop göreli min/max Y (görünür parçalar). */
  minY: number;
  maxY: number;
  visibleStepCount: number;
  approachLocalZ: number;
}

export interface EscalatorLayoutBox {
  role: 'escalator-opening' | 'escalator-landing' | 'escalator-flight' | 'escalator-panel';
  cx: number;
  cy: number;
  cz: number;
  sx: number;
  sy: number;
  sz: number;
  band: 'up' | 'down' | 'shared';
}

export interface EscalatorBankLayoutResult {
  boxes: EscalatorLayoutBox[];
  openingWidth: number;
  openingDepth: number;
  minY: number;
  maxY: number;
}

const DEFAULT_STEP_RISE_M = 0.165;
const DEFAULT_STEP_RUN_M = 0.29;
const DEFAULT_STAIR_WIDTH_M = 1.55;
const DEFAULT_RAIL_H_M = 1.0;
const DEFAULT_LANDING_M = 1.55;
const DEFAULT_FLOOR_RISE_M = 3.4;
/** Cutaway: plate altına sarkan max pit — bina dışı görünmez. */
const CUTAWAY_PIT_DEPTH_M = 0.95;
const SYMBOLIC_PIT_DEPTH_M = 0.45;
const CUTAWAY_MAX_RISE_M = 0.85;

const DEFAULT_ESC_BAND_M = 0.95;
const DEFAULT_ESC_BANK_M = 2.8;
const DEFAULT_ESC_PANEL_M = 0.85;
const DEFAULT_ESC_PLATFORM_M = 1.0;
const DEFAULT_ESC_ANGLE_DEG = 30;

export function boundsOfRing(ring: readonly Point2D[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  cx: number;
  cy: number;
  w: number;
  d: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: Math.max(0.4, maxX - minX),
    d: Math.max(0.4, maxY - minY)
  };
}

/** Entrance / connector noktasından koridora bakan heading (plan). */
export function resolveConnectorHeading(
  ring: readonly Point2D[],
  entrances?: readonly SpaceEntrance[],
  connectorPoint?: Point2D
): number {
  const b = boundsOfRing(ring);
  const tip = entrances?.[0]?.point ?? connectorPoint;
  if (tip) {
    const dx = tip[0] - b.cx;
    const dy = tip[1] - b.cy;
    // Plan yönü: tip’e doğru. along+ = koridor/approach.
    return Math.atan2(dx, dy);
  }
  return b.w <= b.d ? Math.PI : -Math.PI / 2;
}

function rectOpening(cx: number, cy: number, w: number, d: number): PolygonGeometry {
  const hw = w / 2;
  const hd = d / 2;
  return {
    outer: [
      [cx - hw, cy - hd],
      [cx + hw, cy - hd],
      [cx + hw, cy + hd],
      [cx - hw, cy + hd]
    ],
    holes: []
  };
}

function offsetPoint(origin: Point2D, heading: number, along: number, lateral = 0): Point2D {
  const fx = Math.sin(heading);
  const fy = Math.cos(heading);
  const rx = Math.cos(heading);
  const ry = -Math.sin(heading);
  return [origin[0] + fx * along + rx * lateral, origin[1] + fy * along + ry * lateral];
}

function pitDepthForMode(mode: VerticalConnectorDisplayMode, upm: number): number {
  if (mode === 'symbolic') return SYMBOLIC_PIT_DEPTH_M * upm;
  if (mode === 'full-stack') return Math.min(DEFAULT_FLOOR_RISE_M * 0.55, 2.2) * upm;
  return CUTAWAY_PIT_DEPTH_M * upm;
}

export function resolveStairGeometry(input: {
  connector: Pick<MapConnector, 'id' | 'floorId' | 'linkedFloorIds' | 'direction' | 'point'>;
  ring: readonly Point2D[];
  entrances?: readonly SpaceEntrance[];
  unitsPerMeter?: number;
  layout?: StairLayout;
  floorRiseMeters?: number;
  displayMode?: VerticalConnectorDisplayMode;
}): VerticalConnectorGeometry {
  const upm = input.unitsPerMeter && input.unitsPerMeter > 0 ? input.unitsPerMeter : 1;
  const mode = input.displayMode ?? 'cutaway';
  const warnings: string[] = [];
  const b = boundsOfRing(input.ring);
  const heading = resolveConnectorHeading(input.ring, input.entrances, input.connector.point);
  const layout = input.layout ?? 'u-shaped';

  const width = Math.min(DEFAULT_STAIR_WIDTH_M * upm, Math.max(1.2 * upm, Math.min(b.w, b.d) * 0.72));
  const stepRise = DEFAULT_STEP_RISE_M * upm;
  const stepRun = DEFAULT_STEP_RUN_M * upm;
  const railHeight = DEFAULT_RAIL_H_M * upm;
  const landingDepth = Math.max(width * 0.95, DEFAULT_LANDING_M * 0.85 * upm);
  const floorRise = (input.floorRiseMeters ?? DEFAULT_FLOOR_RISE_M) * upm;
  const pitDepth = pitDepthForMode(mode, upm);

  const stepsPerFlight = layout === 'u-shaped'
    ? Math.max(6, Math.round(floorRise / (2 * stepRise)))
    : Math.max(8, Math.round(floorRise / stepRise));
  const flightRun = stepsPerFlight * stepRun;
  const rise = stepsPerFlight * stepRise * (layout === 'u-shaped' ? 2 : 1);
  const run = layout === 'u-shaped' ? flightRun + landingDepth * 0.35 : flightRun;

  const openW = Math.min(b.w * 0.78, Math.max(width + 0.35 * upm, width * 1.15));
  const openD = Math.min(b.d * 0.62, Math.max(flightRun * 0.55, 2.2 * upm));
  // Opening mevcut kat well’inin ortası — approach (+heading) tarafında landing için yer bırak
  const openCenter = offsetPoint([b.cx, b.cy], heading, -openD * 0.08, 0);
  const opening = rectOpening(openCenter[0], openCenter[1], openW, openD);

  const approachPoint = input.entrances?.[0]?.point
    ?? offsetPoint(openCenter, heading, openD / 2 + landingDepth * 0.55, 0);
  const landingPoint = offsetPoint(openCenter, heading, openD / 2 + landingDepth * 0.35, 0);

  if (width > b.w * 1.05 || width > b.d * 1.05) {
    warnings.push('Stair width exceeds facility polygon; geometry clamped.');
  }

  return {
    connectorId: input.connector.id,
    floorId: input.connector.floorId,
    linkedFloorIds: input.connector.linkedFloorIds ?? [],
    direction: input.connector.direction ?? 'both',
    heading,
    width,
    run,
    rise,
    landingDepth,
    opening,
    layout,
    approachPoint,
    landingPoint,
    openingCenter: openCenter,
    stepRise,
    stepRun,
    railHeight,
    pitDepth,
    warnings
  };
}

/**
 * U-shaped stairwell — tek local frame.
 * +Z = approach/koridor; −Z = opening içi; Y = plateTop göreli.
 * cutaway: yalnız üst sahanlık + opening’e inen ilk flight (pit içinde kaybolur).
 */
export function resolveUShapedStairLayout(input: {
  width: number;
  stepRise: number;
  stepRun: number;
  landingDepth: number;
  openingWidth: number;
  openingDepth: number;
  railHeight: number;
  floorRise: number;
  pitDepth: number;
  displayMode: VerticalConnectorDisplayMode;
}): UShapedStairLayoutResult {
  const mode = input.displayMode;
  const w = input.width;
  const openW = input.openingWidth;
  const openD = input.openingDepth;
  const lane = w * 0.48;
  const boxes: StairLayoutBox[] = [];

  const pitDepth = mode === 'full-stack'
    ? Math.min(input.floorRise * 0.55, input.pitDepth)
    : input.pitDepth;

  // Pit volume (opening hole görseli) — plateTop altında, dışarı sarkmaz
  boxes.push({
    role: 'stair-opening',
    cx: 0,
    cy: -pitDepth / 2,
    cz: 0,
    sx: openW * 0.98,
    sy: pitDepth,
    sz: openD * 0.98
  });

  // Pit yan duvarları (iç yüzey)
  const wallT = 0.07;
  const wallH = pitDepth;
  for (const lat of [-1, 1] as const) {
    boxes.push({
      role: 'stair-pit-wall',
      cx: lat * (openW / 2 - wallT / 2),
      cy: -pitDepth / 2,
      cz: 0,
      sx: wallT,
      sy: wallH,
      sz: openD * 0.96
    });
  }
  boxes.push({
    role: 'stair-pit-wall',
    cx: 0,
    cy: -pitDepth / 2,
    cz: -(openD / 2 - wallT / 2),
    sx: openW * 0.96,
    sy: wallH,
    sz: wallT
  });

  // Üst / mevcut kat sahanlığı — koridor tarafı (+Z)
  const landZ = openD / 2 + input.landingDepth * 0.45;
  boxes.push({
    role: 'stair-landing',
    cx: 0,
    cy: 0.03,
    cz: landZ,
    sx: w * 1.05,
    sy: 0.05,
    sz: input.landingDepth * 0.85
  });

  // Well korkuluk — opening çevresi, approach (+Z) açık
  const railH = Math.min(input.railHeight, 0.95);
  if (mode !== 'symbolic') {
    for (const lat of [-1, 1] as const) {
      boxes.push({
        role: 'stair-railing',
        cx: lat * (openW / 2 + 0.04),
        cy: railH / 2,
        cz: -openD * 0.05,
        sx: 0.04,
        sy: railH,
        sz: openD * 0.9
      });
    }
    boxes.push({
      role: 'stair-railing',
      cx: 0,
      cy: railH / 2,
      cz: -(openD / 2 + 0.04),
      sx: openW + 0.1,
      sy: railH,
      sz: 0.04
    });
  }

  const fullStepsPerFlight = Math.max(6, Math.round(input.floorRise / (2 * input.stepRise)));
  const cutawaySteps = Math.max(
    mode === 'symbolic' ? 3 : 5,
    Math.min(fullStepsPerFlight, Math.floor((pitDepth - 0.12) / input.stepRise))
  );
  const stepsFlight1 = mode === 'full-stack' ? fullStepsPerFlight : cutawaySteps;

  // Flight 1: approach’tan opening’e (−Z), sağ lane (−X), aşağı
  for (let i = 0; i < stepsFlight1; i += 1) {
    const t = (i + 0.5) / Math.max(stepsFlight1, 1);
    const z = openD / 2 - t * (openD * 0.88);
    const y = -(i + 0.5) * input.stepRise;
    if (mode !== 'full-stack' && y < -pitDepth + 0.08) break;
    boxes.push({
      role: 'stair-flight',
      cx: -lane,
      cy: y,
      cz: z,
      sx: w * 0.46,
      sy: Math.max(0.04, input.stepRise * 0.28),
      sz: input.stepRun * 0.88
    });
  }

  if (mode === 'full-stack') {
    const midY = -fullStepsPerFlight * input.stepRise;
    boxes.push({
      role: 'stair-landing',
      cx: 0,
      cy: midY,
      cz: -(openD / 2) + input.landingDepth * 0.2,
      sx: w * 1.05,
      sy: 0.05,
      sz: input.landingDepth * 0.65
    });
    for (let i = 0; i < fullStepsPerFlight; i += 1) {
      const t = (i + 0.5) / fullStepsPerFlight;
      const z = -(openD / 2) + t * (openD * 0.88);
      const y = midY - (i + 0.5) * input.stepRise;
      boxes.push({
        role: 'stair-flight',
        cx: lane,
        cy: y,
        cz: z,
        sx: w * 0.46,
        sy: Math.max(0.04, input.stepRise * 0.28),
        sz: input.stepRun * 0.88
      });
    }
  } else if(mode==='cutaway') {
    const midY=Math.max(-pitDepth+.16,-stepsFlight1*input.stepRise);
    boxes.push({role:'stair-landing',cx:0,cy:midY,cz:-(openD/2)+input.landingDepth*.2,sx:w*1.05,sy:.05,sz:input.landingDepth*.65});
    const returnSteps=Math.min(3,stepsFlight1);
    for(let i=0;i<returnSteps;i+=1){const t=(i+.5)/Math.max(returnSteps,1);boxes.push({role:'stair-flight',cx:lane,cy:midY-(i+.5)*input.stepRise*.45,cz:-(openD/2)+t*(openD*.28),sx:w*.46,sy:Math.max(.04,input.stepRise*.28),sz:input.stepRun*.88});}
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minY = Math.min(minY, box.cy - box.sy / 2);
    maxY = Math.max(maxY, box.cy + box.sy / 2);
  }

  return {
    boxes,
    openingWidth: openW,
    openingDepth: openD,
    minY,
    maxY,
    visibleStepCount: stepsFlight1+(mode==='cutaway'?Math.min(3,stepsFlight1):mode==='full-stack'?fullStepsPerFlight:0),
    approachLocalZ: landZ
  };
}

export function resolveStraightStairLayout(input: {
  width: number;
  stepRise: number;
  stepRun: number;
  landingDepth: number;
  openingWidth: number;
  openingDepth: number;
  railHeight: number;
  pitDepth: number;
  displayMode: VerticalConnectorDisplayMode;
  goDown: boolean;
}): UShapedStairLayoutResult {
  const mode = input.displayMode;
  const boxes: StairLayoutBox[] = [];
  const pitDepth = input.pitDepth;
  const openW = input.openingWidth;
  const openD = input.openingDepth;
  const w = input.width;

  boxes.push({
    role: 'stair-opening',
    cx: 0, cy: -pitDepth / 2, cz: 0,
    sx: openW * 0.98, sy: pitDepth, sz: openD * 0.98
  });

  const landZ = openD / 2 + input.landingDepth * 0.45;
  boxes.push({
    role: 'stair-landing',
    cx: 0, cy: 0.03, cz: landZ,
    sx: w * 1.05, sy: 0.05, sz: input.landingDepth * 0.85
  });

  const maxSteps = mode === 'symbolic' ? 3 : mode === 'full-stack' ? 14 : Math.min(7, Math.floor((pitDepth - 0.1) / input.stepRise));
  for (let i = 0; i < maxSteps; i += 1) {
    const t = (i + 0.5) / maxSteps;
    const z = openD / 2 - t * openD * 0.85;
    const y = input.goDown ? -(i + 0.5) * input.stepRise : (i + 0.5) * input.stepRise;
    if (input.goDown && y < -pitDepth + 0.08) break;
    if (!input.goDown && mode !== 'full-stack' && y > CUTAWAY_MAX_RISE_M) break;
    boxes.push({
      role: 'stair-flight',
      cx: 0, cy: y, cz: z,
      sx: w * 0.92,
      sy: Math.max(0.04, input.stepRise * 0.28),
      sz: input.stepRun * 0.88
    });
  }

  if (mode !== 'symbolic') {
    const railH = Math.min(input.railHeight, 0.95);
    for (const lat of [-1, 1] as const) {
      boxes.push({
        role: 'stair-railing',
        cx: lat * (w / 2 + 0.05),
        cy: railH / 2,
        cz: 0,
        sx: 0.04,
        sy: railH,
        sz: openD * 0.85
      });
    }
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minY = Math.min(minY, box.cy - box.sy / 2);
    maxY = Math.max(maxY, box.cy + box.sy / 2);
  }

  return {
    boxes,
    openingWidth: openW,
    openingDepth: openD,
    minY,
    maxY,
    visibleStepCount: maxSteps,
    approachLocalZ: landZ
  };
}

export function resolveEscalatorBankGeometry(input: {
  connector: Pick<MapConnector, 'id' | 'floorId' | 'linkedFloorIds' | 'direction' | 'point'>;
  ring: readonly Point2D[];
  entrances?: readonly SpaceEntrance[];
  unitsPerMeter?: number;
  upConnectorId?: string | null;
  downConnectorId?: string | null;
  floorRiseMeters?: number;
  displayMode?: VerticalConnectorDisplayMode;
}): EscalatorBankGeometry {
  const upm = input.unitsPerMeter && input.unitsPerMeter > 0 ? input.unitsPerMeter : 1;
  const mode = input.displayMode ?? 'cutaway';
  const warnings: string[] = [];
  const b = boundsOfRing(input.ring);
  const heading = resolveConnectorHeading(input.ring, input.entrances, input.connector.point);

  const bandWidth = Math.min(DEFAULT_ESC_BAND_M * upm, Math.max(0.75 * upm, Math.min(b.w, b.d) * 0.3));
  const bankWidth = Math.min(DEFAULT_ESC_BANK_M * upm, Math.max(bandWidth * 2.5, Math.min(b.w, b.d) * 0.92));
  const panelHeight = DEFAULT_ESC_PANEL_M * upm;
  const platformLength = DEFAULT_ESC_PLATFORM_M * upm;
  const inclineRad = (DEFAULT_ESC_ANGLE_DEG * Math.PI) / 180;
  const fullRise = (input.floorRiseMeters ?? DEFAULT_FLOOR_RISE_M * 0.55) * upm;
  const rise = mode === 'full-stack' ? fullRise : Math.min(fullRise, CUTAWAY_MAX_RISE_M * upm);
  const run = rise / Math.tan(inclineRad);
  const pitDepth = pitDepthForMode(mode, upm);

  const openW = Math.min(b.w * 0.95, bankWidth + 0.25 * upm);
  const openD = Math.min(b.d * 0.85, Math.max(run * 0.7, 1.6 * upm));
  const openCenter = offsetPoint([b.cx, b.cy], heading, -openD * 0.1, 0);
  const opening = rectOpening(openCenter[0], openCenter[1], openW, openD);

  const approachAlong = openD / 2 + platformLength * 0.4;
  const lane = bandWidth * 0.7;
  const upApproach = offsetPoint(openCenter, heading, approachAlong, -lane);
  const downApproach = offsetPoint(openCenter, heading, approachAlong, lane);

  if (bankWidth > Math.max(b.w, b.d) * 1.15) {
    warnings.push('Escalator bank wider than facility polygon; geometry clamped.');
  }

  return {
    connectorId: input.connector.id,
    floorId: input.connector.floorId,
    linkedFloorIds: input.connector.linkedFloorIds ?? [],
    heading,
    bandWidth,
    bankWidth,
    run,
    rise,
    platformLength,
    panelHeight,
    inclineRad,
    opening,
    openingCenter: openCenter,
    upApproach,
    downApproach,
    upConnectorId: input.upConnectorId ?? null,
    downConnectorId: input.downConnectorId ?? null,
    pitDepth,
    warnings
  };
}

/**
 * Escalator bank local layout — cutaway’de plate altına aşırı sarkma yok.
 * UP ve DOWN aynı slope; platformlar +Z approach’ta.
 */
export function resolveEscalatorBankLayout(input: {
  bandWidth: number;
  bankWidth: number;
  rise: number;
  run: number;
  platformLength: number;
  panelHeight: number;
  openingWidth: number;
  openingDepth: number;
  pitDepth: number;
  displayMode: VerticalConnectorDisplayMode;
}): EscalatorBankLayoutResult {
  const mode = input.displayMode;
  const boxes: EscalatorLayoutBox[] = [];
  const openW = input.openingWidth;
  const openD = input.openingDepth;
  const pitDepth = input.pitDepth;
  const lane = input.bandWidth * 0.72;
  const segCount = mode === 'symbolic' ? 4 : mode === 'full-stack' ? 12 : 8;

  boxes.push({
    role: 'escalator-opening',
    band: 'shared',
    cx: 0, cy: -pitDepth / 2, cz: 0,
    sx: openW * 0.98, sy: pitDepth, sz: openD * 0.98
  });

  // Divider
  boxes.push({
    role: 'escalator-panel',
    band: 'shared',
    cx: 0,
    cy: input.panelHeight * 0.4,
    cz: openD * 0.05,
    sx: 0.05,
    sy: input.panelHeight * 0.75,
    sz: openD * 0.7 + input.platformLength * 0.4
  });

  for (const band of ['up', 'down'] as const) {
    const lat = band === 'up' ? -lane : lane;
    const rising = band === 'up';

    // Approach platform
    boxes.push({
      role: 'escalator-landing',
      band,
      cx: lat,
      cy: 0.04,
      cz: openD / 2 + input.platformLength * 0.35,
      sx: input.bandWidth * 0.92,
      sy: 0.06,
      sz: input.platformLength * 0.8
    });

    for (let i = 0; i < segCount; i += 1) {
      const t = (i + 0.5) / segCount;
      const z = openD / 2 - t * openD * 0.9;
      let y: number;
      if (rising) {
        y = input.rise * t;
        if (mode !== 'full-stack' && y > CUTAWAY_MAX_RISE_M) continue;
      } else {
        // Down: opening’e doğru hafif alçalır, pit içinde kaybolur
        y = -Math.min(pitDepth * 0.75, input.rise * 0.45) * t;
        if (y < -pitDepth + 0.1) continue;
      }
      const segLen = (openD * 0.9) / segCount;
      boxes.push({
        role: 'escalator-flight',
        band,
        cx: lat,
        cy: y,
        cz: z,
        sx: input.bandWidth * 0.68,
        sy: 0.045,
        sz: segLen * 0.82
      });
    }

    // Side panels — yalnız görünür bant boyu
    for (const side of [-1, 1] as const) {
      boxes.push({
        role: 'escalator-panel',
        band,
        cx: lat + side * input.bandWidth * 0.4,
        cy: input.panelHeight * 0.42,
        cz: openD * 0.05,
        sx: 0.045,
        sy: input.panelHeight * 0.85,
        sz: openD * 0.75 + input.platformLength * 0.35
      });
    }

    if (mode === 'full-stack' && rising) {
      boxes.push({
        role: 'escalator-landing',
        band,
        cx: lat,
        cy: input.rise + 0.04,
        cz: -(openD / 2) - input.platformLength * 0.1,
        sx: input.bandWidth * 0.88,
        sy: 0.05,
        sz: input.platformLength * 0.5
      });
    }
  }

  let minY = Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    minY = Math.min(minY, box.cy - box.sy / 2);
    maxY = Math.max(maxY, box.cy + box.sy / 2);
  }

  return { boxes, openingWidth: openW, openingDepth: openD, minY, maxY };
}

export function stairStepCount(geom: VerticalConnectorGeometry): { perFlight: number; total: number } {
  const perFlight = Math.max(6, Math.round(geom.rise / (geom.layout === 'u-shaped' ? 2 : 1) / geom.stepRise));
  return {
    perFlight,
    total: geom.layout === 'u-shaped' ? perFlight * 2 : perFlight
  };
}

export function pointInOpening(point: Point2D, opening: PolygonGeometry): boolean {
  const ring = opening.outer;
  if (ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const xi = a[0];
    const yi = a[1];
    const xj = b[0];
    const yj = b[1];
    const intersect = yi > point[1] !== yj > point[1]
      && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function facilityApproachPoint(
  ring: readonly Point2D[],
  entrances?: readonly SpaceEntrance[]
): Point2D {
  if (entrances?.[0]) return entrances[0].point;
  return polygonCentroid(ring);
}

/** Local (x,z) → plan (mapX, mapY) with heading around opening center. */
export function localToPlan(
  openCenter: Point2D,
  heading: number,
  localX: number,
  localZ: number
): Point2D {
  return offsetPoint(openCenter, heading, localZ, localX);
}

export const CUTAWAY_LIMITS = {
  pitDepthM: CUTAWAY_PIT_DEPTH_M,
  maxRiseM: CUTAWAY_MAX_RISE_M
} as const;
