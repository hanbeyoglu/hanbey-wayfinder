/**
 * Demo void / opening poligonları — facility layout resolver ile aynı kaynak.
 * Normal merdiven (stairs) demo verisinde yok; yalnız yürüyen merdiven bankı.
 */
import { resolveEscalatorBankGeometry } from '../src/vertical-connector-geometry';
import type { Point2D, PolygonGeometry } from '../src/types';
import {
  buildVoidRailingWalls,
  diagnoseVoidRailing,
  localizedOpeningOnEdge,
  openingAlongRing,
  type BoundaryOpening,
  type VoidRailingDiagnosis
} from '../src/void-railing';

/** Escalator bank — atrium merkez lobunun güney kenarı. */
const escRing: Point2D[] = [
  [32.2, 15.65],
  [36.6, 15.65],
  [36.6, 17.2],
  [32.2, 17.2]
];

export const demoEscalatorLayout = resolveEscalatorBankGeometry({
  connector: {
    id: 'conn-esc-up',
    floorId: 'gallery-l0',
    linkedFloorIds: ['gallery-l1'],
    direction: 'up',
    point: [34.4, 15.35]
  },
  ring: escRing,
  entrances: [{ id: 'g-esc-e', point: [34.4, 15.35] }],
  unitsPerMeter: 1,
  upConnectorId: 'conn-esc-up',
  downConnectorId: 'conn-esc-down',
  displayMode: 'cutaway'
});

export const demoEscalatorOpening: PolygonGeometry = demoEscalatorLayout.opening;

/**
 * Merkez atrium lobu + escalator bay (tek void).
 * Köprüler loblar arasında bırakıldığı için doğu/batı loblar ayrı void.
 */
export function buildAtriumWithEscalatorBay(): PolygonGeometry {
  const esc = demoEscalatorOpening.outer;
  const escMinX = Math.min(...esc.map((p) => p[0]));
  const escMaxX = Math.max(...esc.map((p) => p[0]));
  const escMinY = Math.min(...esc.map((p) => p[1]));
  return {
    outer: [
      [30.4, 16.9],
      [31.6, 16.35],
      [escMinX, escMinY],
      [escMaxX, escMinY],
      [37.4, 16.35],
      [38.9, 17.1],
      // Doğu kenar X=39.1 — doğu köprü merkez hattı (40.65) için ≥0.45 clearance
      [39.1, 18.6],
      [39.1, 26.8],
      [38.9, 28.2],
      [37.2, 28.95],
      [31.2, 28.95],
      [29.6, 28.2],
      // Batı kenar X=30.2 — batı köprü merkez hattı (28.65) için ≥0.45 clearance
      [30.2, 26.8],
      [30.2, 18.6]
    ],
    holes: []
  };
}

/** Batı atrium lobu — batı köprünün batısında. */
export const atriumWestLobe: PolygonGeometry = {
  outer: [
    [21.8, 17.2],
    [26.5, 16.7],
    [26.5, 28.6],
    [21.8, 28.1],
    [20.6, 26.2],
    [20.6, 19.0]
  ],
  holes: []
};

/** Doğu atrium lobu — doğu köprünün doğusunda. */
export const atriumEastLobe: PolygonGeometry = {
  outer: [
    [42.8, 16.7],
    [47.4, 17.2],
    [48.6, 19.0],
    [48.6, 26.4],
    [47.4, 28.1],
    [42.8, 28.6]
  ],
  holes: []
};

export const demoAtriumVoids: PolygonGeometry[] = [
  atriumWestLobe,
  buildAtriumWithEscalatorBay(),
  atriumEastLobe
];

export const DEMO_ATRIUM_VOID_IDS = {
  west: 'atrium-west',
  center: 'atrium-center',
  east: 'atrium-east'
} as const;

/**
 * Köprü döşeme poligonları (demo surfaces ile aynı).
 * Açıklık = void kenarıyla birleşen lokal geçiş; tam kenar değil.
 */
export const DEMO_BRIDGE_WEST = {
  outer: [
    [26.7, 15.4],
    [30.6, 15.4],
    [30.6, 30.1],
    [26.7, 30.1]
  ] as Point2D[]
};
export const DEMO_BRIDGE_EAST = {
  outer: [
    [38.7, 15.4],
    [42.6, 15.4],
    [42.6, 30.1],
    [38.7, 30.1]
  ] as Point2D[]
};

/** Köprü net geçiş genişliği (plan birimi) — döşeme Y-boyutunun tamamı değil. */
export const DEMO_BRIDGE_ACCESS_WIDTH = 2.0;

function bridgeClearWidth(bridge: { outer: Point2D[] }): number {
  const xs = bridge.outer.map((p) => p[0]);
  return Math.abs(Math.max(...xs) - Math.min(...xs));
}

/**
 * Köprü / yürüyen merdiven açıklıkları — normalize ring üzerinde lokal arc-length.
 * Önceki hata: köprüye bakan void kenarının tamamı (~8–11 m) opening sayılıyordu.
 */
export function buildDemoAtriumOpenings(): BoundaryOpening[] {
  const west = atriumWestLobe.outer;
  const center = buildAtriumWithEscalatorBay().outer;
  const east = atriumEastLobe.outer;
  const esc = demoEscalatorOpening.outer;
  const escMinX = Math.min(...esc.map((p) => p[0]));
  const escMaxX = Math.max(...esc.map((p) => p[0]));
  const escMinY = Math.min(...esc.map((p) => p[1]));

  const westBridgeW = Math.min(DEMO_BRIDGE_ACCESS_WIDTH, bridgeClearWidth(DEMO_BRIDGE_WEST));
  const eastBridgeW = Math.min(DEMO_BRIDGE_ACCESS_WIDTH, bridgeClearWidth(DEMO_BRIDGE_EAST));

  return [
    localizedOpeningOnEdge(west, [26.5, 16.7], [26.5, 28.6], westBridgeW, {
      id: 'open-west-bridge',
      voidId: DEMO_ATRIUM_VOID_IDS.west,
      role: 'bridge'
    }),
    localizedOpeningOnEdge(center, [29.0, 18.6], [29.0, 26.8], westBridgeW, {
      id: 'open-center-bridge-west',
      voidId: DEMO_ATRIUM_VOID_IDS.center,
      role: 'bridge'
    }),
    localizedOpeningOnEdge(center, [39.6, 18.6], [39.6, 26.8], eastBridgeW, {
      id: 'open-center-bridge-east',
      voidId: DEMO_ATRIUM_VOID_IDS.center,
      role: 'bridge'
    }),
    openingAlongRing(center, [escMinX, escMinY], [escMaxX, escMinY], {
      id: 'open-center-escalator',
      voidId: DEMO_ATRIUM_VOID_IDS.center,
      role: 'escalator'
    }),
    localizedOpeningOnEdge(east, [42.8, 16.7], [42.8, 28.6], eastBridgeW, {
      id: 'open-east-bridge',
      voidId: DEMO_ATRIUM_VOID_IDS.east,
      role: 'bridge'
    })
  ];
}

export function demoAtriumVoidSpecs(floorId = 'gallery-l0') {
  return [
    { id: DEMO_ATRIUM_VOID_IDS.west, ring: atriumWestLobe.outer, floorId },
    { id: DEMO_ATRIUM_VOID_IDS.center, ring: buildAtriumWithEscalatorBay().outer, floorId },
    { id: DEMO_ATRIUM_VOID_IDS.east, ring: atriumEastLobe.outer, floorId }
  ];
}

/** Normalize edilmiş void konturlarından cam korkuluk duvarları. */
export function buildDemoAtriumRailings(floorId = 'gallery-l0') {
  const openings = buildDemoAtriumOpenings();
  return demoAtriumVoidSpecs(floorId).flatMap((spec) =>
    buildVoidRailingWalls({
      voidId: spec.id,
      floorId: spec.floorId,
      ring: spec.ring,
      openings,
      height: 0.42,
      thickness: 0.05,
      wallIdPrefix: `rail-${floorId}-${spec.id}`,
      minCoverageRatio: 0.85,
      maxSingleOpeningRatio: 0.28
    }).walls
  );
}

export function diagnoseDemoAtriumRailings(floorId = 'gallery-l0'): VoidRailingDiagnosis[] {
  const openings = buildDemoAtriumOpenings();
  return demoAtriumVoidSpecs(floorId).map((spec) =>
    diagnoseVoidRailing({
      voidId: spec.id,
      floorId: spec.floorId,
      ring: spec.ring,
      openings,
      minCoverageRatio: 0.85,
      maxSingleOpeningRatio: 0.28
    })
  );
}

/** Escalator opening genişliği (facility escRing değil, resolved bank). */
export function demoEscalatorOpeningWidth(): number {
  const xs = demoEscalatorOpening.outer.map((p) => p[0]);
  return Math.max(...xs) - Math.min(...xs);
}

export function demoEscalatorFacilityRingWidth(): number {
  return escRing[1]![0] - escRing[0]![0];
}
