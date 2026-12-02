import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import { demoRoutingGraph } from '../demo/routing-graph';
import { polygonArea } from '../src/architectural-geometry';
import { resolveDocumentConnectors, resolveDocumentPois } from '../src/poi-resolve';
import { findRoute } from '../src/routing';
import { activeWalkableGraph, auditRoutingGraph } from '../src/routing-audit';

/** Önceki demo footprint alanı (yeniden tasarım öncesi referans). */
const PREVIOUS_FOOTPRINT_AREA = 1146.5;

const RETAIL_TYPES = new Set(['retail', 'restaurant', 'cafe', 'supermarket', 'banking']);

describe('demo mall redesign', () => {
  const l0 = architecturalMap.spaces.filter((space) => space.floorId === 'gallery-l0');
  const footprint = architecturalMap.floorGeometries.find((item) => item.floorId === 'gallery-l0')!;
  const area = Math.abs(polygonArea(footprint.footprint.outer));

  it('removes normal stairs from demo spaces, pois and connectors', () => {
    expect(l0.some((space) => space.type === 'stairs')).toBe(false);
    expect(architecturalMap.spaces.some((space) => space.type === 'stairs')).toBe(false);
    expect(architecturalMap.connectors?.some((connector) => connector.type === 'stairs')).toBe(false);
    expect(architecturalMap.pois?.some((poi) => poi.type === 'stairs')).toBe(false);

    const pois = resolveDocumentPois(architecturalMap);
    expect(pois.some((poi) => poi.type === 'stairs')).toBe(false);

    const graph = architecturalMap.routingGraph!;
    expect(graph.nodes.some((node) => node.connectorId === 'conn-stairs' || node.spaceId === 'g-stairs')).toBe(false);
    expect(graph.edges.some((edge) => edge.id.includes('stairs') || edge.from === 'p-stairs' || edge.to === 'e-g-stairs')).toBe(false);
  });

  it('keeps the UP/DOWN escalator pair integrated with atrium', () => {
    expect(l0.some((space) => space.id === 'g-escalator' && space.type === 'escalator')).toBe(true);
    const connectors = architecturalMap.connectors?.filter((connector) => connector.type === 'escalator') ?? [];
    expect(connectors.map((connector) => connector.id).sort()).toEqual([
      'conn-esc-down',
      'conn-esc-down-arrive-l1',
      'conn-esc-down-l1',
      'conn-esc-down-l2',
      'conn-esc-up',
      'conn-esc-up-arrive-l1',
      'conn-esc-up-arrive-l2',
      'conn-esc-up-l1'
    ]);
    expect(architecturalMap.pois?.filter((poi) => poi.type === 'escalator')).toHaveLength(5);
    expect(footprint.voids.length).toBeGreaterThanOrEqual(2);
    expect(demoRoutingGraph.nodes.some((node) => node.id === 'e-g-esc-up')).toBe(true);
    expect(demoRoutingGraph.nodes.some((node) => node.id === 'e-g-esc-down')).toBe(true);
  });

  it('has a meaningfully larger irregular footprint and dense program', () => {
    expect(area / PREVIOUS_FOOTPRINT_AREA).toBeGreaterThanOrEqual(1.8);
    expect(area / PREVIOUS_FOOTPRINT_AREA).toBeLessThanOrEqual(3.2);
    expect(footprint.footprint.outer.length).toBeGreaterThan(6);

    const stores = l0.filter((space) => RETAIL_TYPES.has(space.type ?? ''));
    expect(stores.length).toBeGreaterThanOrEqual(20);
    expect(stores.length).toBeLessThanOrEqual(28);
    expect(stores.filter((space) => space.id === 'g-04' || space.id === 'g-10')).toHaveLength(2);

    expect(l0.some((space) => space.type === 'restroom')).toBe(true);
    expect(l0.some((space) => space.type === 'accessible-restroom')).toBe(true);
    expect(l0.some((space) => space.type === 'information')).toBe(true);
    expect(l0.filter((space) => space.type === 'entrance').length).toBeGreaterThanOrEqual(2);
    expect(l0.filter((space) => space.type === 'elevator').length).toBeGreaterThanOrEqual(3);

    expect(architecturalMap.surfaces.some((surface) => surface.id.includes('bridge'))).toBe(true);
    expect(architecturalMap.surfaces.some((surface) => surface.id.includes('food'))).toBe(true);
    expect(architecturalMap.kiosks?.some((kiosk) => kiosk.id === 'kiosk-main')).toBe(true);
  });

  it('keeps routing audit clean and kiosk reachability for key targets', () => {
    const audit = auditRoutingGraph(architecturalMap, 'gallery-l0');
    expect(audit.invalidEdges).toEqual([]);
    expect(audit.edgesCrossingVoids).toEqual([]);
    expect(audit.edgesCrossingRailings).toEqual([]);
    expect(audit.edgesCrossingSpaces).toEqual([]);
    expect(audit.insufficientClearanceEdges).toEqual([]);
    expect(audit.duplicateEdges).toEqual([]);
    expect(audit.valid).toBe(true);

    const graph = activeWalkableGraph(architecturalMap)!;
    const samples = [
      'e-g-01', // yakın küçük
      'e-g-10', // uzak anchor
      'e-g-wc',
      'e-g-lift',
      'e-g-lift-w',
      'e-g-info',
      'e-g-17', // karşı koridor kolu
      'e-g-13' // atrium karşı taraf
    ];
    for (const target of samples) {
      expect(findRoute(graph, { fromNodeId: 'n-kiosk', toNodeId: target }).status, target).toBe('success');
    }

    const pois = resolveDocumentPois(architecturalMap);
    const connectors = resolveDocumentConnectors(architecturalMap, pois);
    expect(connectors.some((connector) => connector.type === 'stairs')).toBe(false);
  });
});
