import type { FloorGeometry, MapDocument, MapDocumentV1, MapDocumentV2, MapMigrationWarning, NormalizedMapDocument, Point2D, PolygonGeometry } from './types';
import { normalizeDocumentSpaceEntrances } from './space-entrance';

function fallback(points: readonly Point2D[]): PolygonGeometry {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  if (!points.length) return { outer: [[0, 0], [100, 0], [100, 100], [0, 100]], holes: [] };
  const padding = Math.max(1, Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.04);
  return {
    outer: [
      [Math.min(...xs) - padding, Math.min(...ys) - padding],
      [Math.max(...xs) + padding, Math.min(...ys) - padding],
      [Math.max(...xs) + padding, Math.max(...ys) + padding],
      [Math.min(...xs) - padding, Math.max(...ys) + padding]
    ],
    holes: []
  };
}

function withPoiDefaults(document: MapDocumentV2): MapDocumentV2 {
  const base: MapDocumentV2 = {
    ...document,
    surfaces: document.surfaces ?? [],
    walls: document.walls ?? [],
    pois: document.pois ?? [],
    connectors: document.connectors ?? [],
    routingGraph: document.routingGraph ?? { nodes: [], edges: [] },
    kiosks: document.kiosks ?? []
  };
  return normalizeDocumentSpaceEntrances(base);
}

export function migrateMapDocumentV1ToV2(input: MapDocumentV1): NormalizedMapDocument {
  const source = structuredClone(input);
  const warnings: MapMigrationWarning[] = [];
  const floorGeometries: FloorGeometry[] = source.floors.map((floor) => {
    warnings.push({
      code: 'generated-fallback-footprint',
      floorId: floor.id,
      message: `Kat "${floor.id}" için gerçek footprint bulunmadı; alan sınırlarından geçici ve koridorları temsil etmeyen bir footprint üretildi.`
    });
    return {
      floorId: floor.id,
      footprint: fallback(source.spaces.filter((s) => s.floorId === floor.id).flatMap((s) => s.polygon)),
      voids: [],
      generatedFallback: true
    };
  });
  return {
    document: withPoiDefaults({
      ...source,
      schemaVersion: '2.0',
      spaces: source.spaces.map((s) => ({ ...s, geometry: { outer: structuredClone(s.polygon), holes: [] } })),
      floorGeometries,
      surfaces: [],
      walls: [],
      pois: [],
      connectors: [],
      routingGraph: { nodes: [], edges: [] },
      kiosks: []
    }),
    warnings
  };
}

export function normalizeMapDocument(input: MapDocument): NormalizedMapDocument {
  if (input.schemaVersion === '1.0') return migrateMapDocumentV1ToV2(input);
  return { document: withPoiDefaults(structuredClone(input)), warnings: [] };
}
