import type { MapDocument, MapDocumentV2, MapSpace, Point2D } from '../src';
import { demoKiosks } from './routing-graph';
import { demoMultiFloorRoutingGraph } from './routing-graph-multifloor';
import {
  buildDemoAtriumRailings,
  demoAtriumVoids,
  demoEscalatorLayout
} from './facility-openings';

const unit = (
  id: string,
  floorId: string,
  storeId: string,
  label: string,
  categoryId: string,
  x: number,
  y: number,
  width: number,
  depth: number,
  extras: Partial<MapSpace> = {}
): MapSpace => {
  const polygon: MapSpace['polygon'] = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
  const { entrances, ...rest } = extras;
  return {
    id, floorId, storeId, label, categoryId, polygon,
    geometry: { outer: polygon, holes: [] },
    labelPoint: [x + width / 2, y + depth / 2],
    entrances: entrances ?? [{ id: `${id}-entrance`, point: [x + width / 2, y] }],
    height: 1.2,
    ...rest
  };
};

const poly = (
  id: string,
  floorId: string,
  storeId: string,
  label: string,
  categoryId: string,
  ring: Point2D[],
  extras: Partial<MapSpace> = {}
): MapSpace => {
  const { entrances, labelPoint, ...rest } = extras;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  return {
    id, floorId, storeId, label, categoryId,
    polygon: ring,
    geometry: { outer: ring, holes: [] },
    labelPoint: labelPoint ?? [cx, cy],
    entrances: entrances ?? [{ id: `${id}-entrance`, point: [cx, ring[0]![1]] }],
    height: 1.2,
    ...rest
  };
};

const rect = (id: string, floorId: string, storeId: string, label: string, categoryId: string, x: number, y: number, width = 5, depth = 4): MapSpace => ({
  id, floorId, storeId, label, categoryId,
  polygon: [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]],
  labelPoint: [x + width / 2, y + depth / 2],
  entrances: [{ id: `${id}-entrance`, point: [x + width / 2, y] }],
  height: 1.2
});

/** V1 legacy demo — legacy-blocks renderer ve mevcut testler için korunur. */
export const sampleMap: MapDocument = {
  schemaVersion: '1.0', mapId: 'hanbey-demo', venueId: 'atlas-campus',
  buildings: [
    { id: 'north', venueId: 'atlas-campus', label: 'Kuzey Binası' },
    { id: 'south', venueId: 'atlas-campus', label: 'Güney Binası' }
  ],
  floors: [
    { id: 'north-l0', buildingId: 'north', label: 'Kuzey · Zemin', level: 0 },
    { id: 'south-l1', buildingId: 'south', label: 'Güney · 1. Kat', level: 1 }
  ],
  categories: [
    { id: 'fashion', label: 'Moda', color: '#ef7e58' },
    { id: 'food', label: 'Yeme İçme', color: '#e8b84a' },
    { id: 'services', label: 'Hizmet', color: '#67a895' }
  ],
  spaces: [
    rect('n-01', 'north-l0', 'store-atelier', 'Atelier', 'fashion', 0, 0),
    rect('n-02', 'north-l0', 'store-nomad', 'Nomad', 'fashion', 5.6, 0, 4.2),
    rect('n-03', 'north-l0', 'store-ember', 'Ember', 'food', 10.4, 0, 5.5),
    rect('n-04', 'north-l0', 'store-nova', 'Nova Bank', 'services', 0, 4.7, 4),
    rect('n-05', 'north-l0', 'store-botanica', 'Botanica', 'food', 4.6, 4.7, 5.8),
    rect('n-06', 'north-l0', 'store-form', 'Form Studio', 'services', 11, 4.7, 4.9),
    rect('s-01', 'south-l1', 'store-lumen', 'Lumen', 'fashion', 0, 0, 4.5),
    rect('s-02', 'south-l1', 'store-kin', 'Kin Coffee', 'food', 5.1, 0, 5.2),
    rect('s-03', 'south-l1', 'store-mono', 'Mono', 'fashion', 10.9, 0, 5),
    rect('s-04', 'south-l1', 'store-care', 'Care Point', 'services', 0, 4.7, 5.5),
    rect('s-05', 'south-l1', 'store-pantry', 'The Pantry', 'food', 6.1, 4.7, 4.3),
    rect('s-06', 'south-l1', 'store-desk', 'Info Desk', 'services', 11, 4.7, 4.9)
  ]
};

const FOOTPRINT_OUTER: Point2D[] = [
  [-2, 4],
  [16, 0],
  [50, 0],
  [66, 2],
  [68.5, 8],
  [69, 36],
  [66.5, 44],
  [48, 46.5],
  [14, 46.5],
  [0, 43],
  [-2.5, 35],
  [-2.5, 12]
];

/**
 * Architectural V2 vitrin — Atlas Gallery dört katlı AVM (B1 otopark + Zemin + 1. + 2. kat).
 * ~2× footprint, atrium + iki köprü, food-court cebi, hizalı asansör bankası.
 * Yürüyen merdiven: L0↔L1 ve L1↔L2; asansörler B1–L2 arası tüm katlara bağlı.
 */
export const architecturalMap: MapDocumentV2 = {
  schemaVersion: '2.0',
  mapId: 'atlas-gallery-l0',
  venueId: 'atlas-campus',
  buildings: [{ id: 'gallery', venueId: 'atlas-campus', label: 'Atlas Gallery' }],
  floors: [
    { id: 'gallery-l0', buildingId: 'gallery', label: 'Zemin Kat', level: 0, elevation: 0, floorHeight: 5.5, unitsPerMeter: 1 },
    { id: 'gallery-b1', buildingId: 'gallery', label: 'B1 · Otopark', level: -1, elevation: -5.5, floorHeight: 5.5, unitsPerMeter: 1 },
    { id: 'gallery-l1', buildingId: 'gallery', label: '1. Kat', level: 1, elevation: 5.5, floorHeight: 5.5, unitsPerMeter: 1 },
    { id: 'gallery-l2', buildingId: 'gallery', label: '2. Kat', level: 2, elevation: 11, floorHeight: 5.5, unitsPerMeter: 1 }
  ],
  categories: [
    { id: 'fashion', label: 'Moda', color: '#c97b5c' },
    { id: 'food', label: 'Yeme İçme', color: '#c9a04a' },
    { id: 'services', label: 'Hizmet', color: '#5f9486' },
    { id: 'core', label: 'Servis', color: '#9aa19a' }
  ],
  spaces: [
    // —— Güney sıra ——
    unit('g-01', 'gallery-l0', 'store-atelier', 'Atelier', 'fashion', 2.5, 1.5, 5.8, 10.5, {
      type: 'retail', entrances: [{ id: 'g-01-e', point: [5.4, 12.25] }]
    }),
    unit('g-02', 'gallery-l0', 'store-nomad', 'Nomad', 'fashion', 8.5, 1.8, 4.2, 10.2, {
      type: 'retail', entrances: [{ id: 'g-02-e', point: [10.6, 12.25] }]
    }),
    unit('g-03', 'gallery-l0', 'store-ember', 'Ember', 'food', 13.0, 1.5, 7.0, 10.5, {
      type: 'restaurant', entrances: [{ id: 'g-03-e', point: [16.5, 12.25] }]
    }),
    // Anchor — kırıklı kuzey cephe (güney giriş spuru için doğuda boşluk)
    poly('g-04', 'gallery-l0', 'store-lumen', 'Lumen', 'fashion', [
      [20.5, 1.4], [31.3, 1.4], [31.3, 10.2], [30.0, 12.0], [26.8, 12.0], [25.4, 10.6], [22.0, 12.0], [20.5, 12.0]
    ], {
      type: 'retail',
      labelPoint: [25.8, 6.2],
      entrances: [{ id: 'g-04-e', point: [26.2, 12.25] }]
    }),
    unit('g-05', 'gallery-l0', 'store-mono', 'Mono', 'fashion', 33.4, 1.8, 4.8, 10.2, {
      type: 'retail', entrances: [{ id: 'g-05-e', point: [35.8, 12.25] }]
    }),
    unit('g-06', 'gallery-l0', 'store-kin', 'Kin Coffee', 'food', 38.5, 1.8, 5.0, 10.2, {
      type: 'cafe', entrances: [{ id: 'g-06-e', point: [41.0, 12.25] }]
    }),
    unit('g-07', 'gallery-l0', 'store-form', 'Form Studio', 'services', 43.8, 1.8, 4.5, 10.2, {
      type: 'retail', entrances: [{ id: 'g-07-e', point: [46.05, 12.25] }]
    }),
    unit('g-08', 'gallery-l0', 'store-nova', 'Nova Bank', 'services', 48.6, 1.8, 5.2, 10.2, {
      type: 'banking', entrances: [{ id: 'g-08-e', point: [51.2, 12.25] }]
    }),

    // —— Kuzey sıra ——
    unit('g-09', 'gallery-l0', 'store-botanica', 'Botanica', 'food', 2.5, 33.15, 6.0, 11.0, {
      type: 'cafe', entrances: [{ id: 'g-09-e', point: [5.5, 32.9] }]
    }),
    // Anchor — The Pantry (kırıklı güney cephe)
    poly('g-10', 'gallery-l0', 'store-pantry', 'The Pantry', 'food', [
      [9.0, 33.15], [11.2, 33.15], [12.4, 34.4], [18.8, 34.4], [20.2, 33.15], [24.2, 33.15],
      [24.2, 44.8], [9.0, 44.8]
    ], {
      type: 'supermarket',
      labelPoint: [16.5, 38.5],
      entrances: [{ id: 'g-10-e', point: [10.1, 32.95] }]
    }),
    unit('g-11', 'gallery-l0', 'store-apex', 'Apex', 'fashion', 25.0, 33.15, 5.0, 10.8, {
      type: 'retail', entrances: [{ id: 'g-11-e', point: [27.5, 32.9] }]
    }),
    unit('g-12', 'gallery-l0', 'store-orbit', 'Orbit', 'fashion', 30.4, 33.15, 4.7, 10.8, {
      type: 'retail', entrances: [{ id: 'g-12-e', point: [32.75, 32.9] }]
    }),
    unit('g-13', 'gallery-l0', 'store-velvet', 'Velvet', 'fashion', 35.5, 33.15, 5.5, 10.8, {
      type: 'retail', entrances: [{ id: 'g-13-e', point: [38.25, 32.9] }]
    }),
    unit('g-14', 'gallery-l0', 'store-cascade', 'Cascade', 'fashion', 41.5, 33.15, 5.0, 10.8, {
      type: 'retail', entrances: [{ id: 'g-14-e', point: [44.0, 32.9] }]
    }),
    unit('g-15', 'gallery-l0', 'store-horizon', 'Horizon', 'services', 47.0, 33.15, 6.5, 10.8, {
      type: 'retail', entrances: [{ id: 'g-15-e', point: [50.25, 32.9] }]
    }),

    // —— Batı kanat (koridor x≈5.2–6.5 doğusunda) ——
    unit('g-16', 'gallery-l0', 'store-pulse', 'Pulse', 'fashion', 0.3, 16.0, 4.7, 5.2, {
      type: 'retail', entrances: [{ id: 'g-16-e', point: [5.25, 18.75] }]
    }),
    unit('g-17', 'gallery-l0', 'store-drift', 'Drift', 'fashion', 0.3, 21.8, 4.7, 5.5, {
      type: 'retail', entrances: [{ id: 'g-17-e', point: [5.25, 24.5] }]
    }),

    // —— Doğu / food-court ——
    unit('g-18', 'gallery-l0', 'store-bistro', 'East Bistro', 'food', 61.15, 12.5, 4.8, 5.5, {
      type: 'restaurant', entrances: [{ id: 'g-18-e', point: [60.85, 15.25] }]
    }),
    unit('g-19', 'gallery-l0', 'store-sushi', 'Nord Sushi', 'food', 61.15, 18.5, 4.8, 4.8, {
      type: 'restaurant', entrances: [{ id: 'g-19-e', point: [60.85, 20.9] }]
    }),
    unit('g-20', 'gallery-l0', 'store-bowl', 'Bowl Co.', 'food', 61.15, 25.0, 3.6, 3.0, {
      type: 'cafe', entrances: [{ id: 'g-20-e', point: [60.85, 26.5] }]
    }),
    unit('g-21', 'gallery-l0', 'store-thread', 'Thread', 'fashion', 55.2, 33.15, 5.1, 10.5, {
      type: 'retail', entrances: [{ id: 'g-21-e', point: [57.75, 32.9] }]
    }),
    unit('g-22', 'gallery-l0', 'store-loom', 'Loom', 'fashion', 60.8, 33.15, 5.0, 10.5, {
      type: 'retail', entrances: [{ id: 'g-22-e', point: [63.25, 32.9] }]
    }),
    unit('g-23', 'gallery-l0', 'store-glow', 'Glow Cafe', 'food', 61.0, 24.6, 3.8, 3.9, {
      type: 'cafe', entrances: [{ id: 'g-23-e', point: [62.9, 24.35] }]
    }),
    unit('g-24', 'gallery-l0', 'store-sweet', 'Sweet Spot', 'food', 64.0, 16.0, 3.5, 7.9, {
      type: 'cafe', entrances: [{ id: 'g-24-e', point: [65.75, 24.1] }]
    }),

    // —— Servis çekirdeği (doğu koridorun doğusunda; eski merdiven alanı → teknik) ——
    unit('g-core', 'gallery-l0', 'core-service', 'Teknik Hacim', 'core', 55.55, 20.8, 3.8, 2.8, {
      type: 'technical', entrances: [{ id: 'g-core-e', point: [55.4, 22.2] }]
    }),
    unit('g-wc', 'gallery-l0', 'poi-wc', 'WC', 'core', 55.55, 13.5, 3.2, 2.8, {
      type: 'restroom', entrances: [{ id: 'g-wc-e', point: [55.4, 14.9] }]
    }),
    unit('g-awc', 'gallery-l0', 'poi-awc', 'Erişilebilir WC', 'core', 55.55, 16.5, 3.2, 1.7, {
      type: 'accessible-restroom', entrances: [{ id: 'g-awc-e', point: [55.4, 17.3] }]
    }),
    unit('g-lift', 'gallery-l0', 'poi-lift', 'Asansör', 'core', 55.55, 18.55, 1.9, 2.0, {
      type: 'elevator', entrances: [{ id: 'g-lift-e', point: [55.4, 19.55] }]
    }),
    unit('g-lift-b', 'gallery-l0', 'poi-lift-b', 'Asansör', 'core', 57.55, 18.55, 1.9, 2.0, {
      type: 'elevator', entrances: [{ id: 'g-lift-b-e', point: [58.5, 18.4] }]
    }),
    // İkinci asansör noktası — batı servis nişi
    // İkinci asansör noktası — batı servis nişi (koridorun batısında)
    unit('g-lift-w', 'gallery-l0', 'poi-lift-w', 'Asansör', 'core', 0.3, 27.6, 2.2, 2.6, {
      type: 'elevator', entrances: [{ id: 'g-lift-w-e', point: [2.55, 28.9] }]
    }),
    unit('g-lift-w2', 'gallery-l0', 'poi-lift-w2', 'Asansör', 'core', 2.6, 27.6, 2.35, 2.6, {
      type: 'elevator', entrances: [{ id: 'g-lift-w2-e', point: [5.15, 28.9] }]
    }),

    // Escalator — atrium void üzerinde
    unit('g-escalator', 'gallery-l0', 'poi-escalator', 'Yürüyen merdiven', 'core', 32.2, 15.65, 4.4, 1.55, {
      type: 'escalator',
      entrances: [{ id: 'g-esc-e', point: [34.4, 15.35] }],
      labelPoint: [34.4, 15.35]
    }),

    unit('g-info', 'gallery-l0', 'poi-info', 'Danışma', 'services', 17.8, 12.4, 2.8, 0.95, {
      type: 'information', entrances: [{ id: 'g-info-e', point: [19.2, 13.5] }]
    }),
    unit('g-entry', 'gallery-l0', 'poi-entry', 'Ana Giriş', 'core', 0.2, 12.4, 1.6, 3.0, {
      type: 'entrance', entrances: [{ id: 'g-entry-e', point: [1.85, 14.0] }]
    }),
    unit('g-entry-south', 'gallery-l0', 'poi-entry-south', 'Güney Giriş', 'core', 31.55, 0.15, 1.4, 1.15, {
      type: 'entrance', entrances: [{ id: 'g-entry-south-e', point: [32.25, 1.45] }]
    }),
    unit('g-entry-east', 'gallery-l0', 'poi-entry-east', 'Doğu Giriş', 'core', 66.3, 27.6, 1.5, 2.2, {
      type: 'entrance', entrances: [{ id: 'g-entry-east-e', point: [66.15, 28.7] }]
    }),

    // —— 1. Kat — farklı perakende düzeni, hizalı atrium + connector alanları ——
    unit('u-01', 'gallery-l1', 'store-silk', 'Silk & Co', 'fashion', 14.5, 1.6, 5.5, 9.8, {
      type: 'retail',
      entrances: [{ id: 'u-01-e', point: [17.25, 11.5], routeNodeId: 'e-u-01', role: 'main' }]
    }),
    unit('u-02', 'gallery-l1', 'store-frame', 'Frame', 'fashion', 21.0, 1.6, 4.8, 9.5, {
      type: 'retail',
      entrances: [{ id: 'u-02-e', point: [23.4, 11.2], routeNodeId: 'e-u-02', role: 'main' }]
    }),
    poly('u-03', 'gallery-l1', 'store-luna', 'Luna', 'fashion', [
      [33.8, 1.6], [40.2, 1.6], [41.0, 3.2], [40.5, 10.8], [34.2, 11.2], [33.8, 9.0]
    ], {
      type: 'retail',
      labelPoint: [37.2, 6.0],
      entrances: [{ id: 'u-03-e', point: [37.5, 11.3], routeNodeId: 'e-u-03', role: 'main' }]
    }),
    unit('u-04', 'gallery-l1', 'store-craft-bar', 'Craft Bar', 'food', 42.5, 1.8, 5.5, 9.2, {
      type: 'restaurant',
      entrances: [{ id: 'u-04-e', point: [45.25, 11.1], routeNodeId: 'e-u-04', role: 'main' }]
    }),
    unit('u-05', 'gallery-l1', 'store-studio-m', 'Studio M', 'services', 48.5, 1.8, 5.5, 9.2, {
      type: 'retail',
      entrances: [{ id: 'u-05-e', point: [51.25, 11.1], routeNodeId: 'e-u-05', role: 'main' }]
    }),
    unit('u-06', 'gallery-l1', 'store-arcade', 'Arcade', 'fashion', 3.0, 33.2, 5.2, 10.5, {
      type: 'retail',
      entrances: [{ id: 'u-06-e', point: [5.6, 32.9], routeNodeId: 'e-u-06', role: 'main' }]
    }),
    poly('u-07', 'gallery-l1', 'store-atrium-n', 'Atrium North', 'fashion', [
      [9.5, 33.2], [18.5, 33.2], [19.5, 35.0], [19.0, 44.0], [10.0, 44.5], [9.5, 42.0]
    ], {
      type: 'retail',
      labelPoint: [14.2, 38.5],
      entrances: [{ id: 'u-07-e', point: [10.5, 32.9], routeNodeId: 'e-u-07', role: 'main' }]
    }),
    unit('u-08', 'gallery-l1', 'store-prism', 'Prism', 'fashion', 26.0, 33.2, 4.5, 10.5, {
      type: 'retail',
      entrances: [{ id: 'u-08-e', point: [28.25, 32.9], routeNodeId: 'e-u-08', role: 'main' }]
    }),
    unit('u-09', 'gallery-l1', 'store-haven', 'Haven', 'fashion', 31.0, 33.2, 5.0, 10.5, {
      type: 'retail',
      entrances: [{ id: 'u-09-e', point: [33.5, 32.9], routeNodeId: 'e-u-09', role: 'main' }]
    }),
    unit('u-10', 'gallery-l1', 'store-peak', 'Peak', 'fashion', 37.0, 33.2, 5.5, 10.5, {
      type: 'retail',
      entrances: [{ id: 'u-10-e', point: [39.75, 32.9], routeNodeId: 'e-u-10', role: 'main' }]
    }),
    unit('u-11', 'gallery-l1', 'store-nexus', 'Nexus', 'services', 43.5, 33.2, 5.0, 10.5, {
      type: 'retail',
      entrances: [{ id: 'u-11-e', point: [46.0, 32.9], routeNodeId: 'e-u-11', role: 'main' }]
    }),
    unit('u-12', 'gallery-l1', 'store-zen', 'Zen Tea', 'food', 49.5, 33.2, 4.8, 10.5, {
      type: 'cafe',
      entrances: [{ id: 'u-12-e', point: [51.9, 32.9], routeNodeId: 'e-u-12', role: 'main' }]
    }),
    unit('u-13', 'gallery-l1', 'store-spark', 'Spark', 'fashion', 0.3, 16.5, 4.5, 5.0, {
      type: 'retail',
      entrances: [{ id: 'u-13-e', point: [5.15, 19.0], routeNodeId: 'e-u-13', role: 'main' }]
    }),
    unit('u-14', 'gallery-l1', 'store-flux', 'Flux', 'fashion', 0.3, 22.0, 4.5, 5.5, {
      type: 'retail',
      entrances: [{ id: 'u-14-e', point: [5.15, 24.8], routeNodeId: 'e-u-14', role: 'main' }]
    }),
    unit('u-15', 'gallery-l1', 'store-east-lounge', 'East Lounge', 'food', 58.5, 1.8, 5.5, 10.5, {
      type: 'cafe',
      entrances: [{ id: 'u-15-e', point: [58.4, 12.5], routeNodeId: 'e-u-15', role: 'main' }]
    }),
    unit('u-16', 'gallery-l1', 'store-east-view', 'Sky View', 'services', 58.5, 24.0, 5.5, 8.5, {
      type: 'retail',
      entrances: [{ id: 'u-16-e', point: [58.4, 27.5], routeNodeId: 'e-u-16', role: 'main' }]
    }),
    unit('u-core', 'gallery-l1', 'core-service-u', 'Teknik Hacim', 'core', 55.55, 20.8, 3.8, 2.8, { type: 'technical' }),
    unit('u-wc', 'gallery-l1', 'poi-wc-u', 'WC', 'core', 55.55, 13.5, 3.2, 2.8, {
      type: 'restroom',
      entrances: [{ id: 'u-wc-e', point: [54.5, 14.0], routeNodeId: 'e-u-wc', role: 'main' }]
    }),
    unit('u-awc', 'gallery-l1', 'poi-awc-u', 'Erişilebilir WC', 'core', 55.55, 16.5, 3.2, 1.7, { type: 'accessible-restroom' }),
    unit('u-lift', 'gallery-l1', 'poi-lift-u', 'Asansör', 'core', 55.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('u-lift-b', 'gallery-l1', 'poi-lift-b-u', 'Asansör', 'core', 57.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('u-lift-w', 'gallery-l1', 'poi-lift-w-u', 'Asansör', 'core', 0.3, 27.6, 2.2, 2.6, { type: 'elevator' }),
    unit('u-lift-w2', 'gallery-l1', 'poi-lift-w2-u', 'Asansör', 'core', 2.6, 27.6, 2.35, 2.6, { type: 'elevator' }),
    unit('u-escalator', 'gallery-l1', 'poi-escalator-u', 'Yürüyen merdiven', 'core', 32.2, 15.65, 4.4, 1.55, {
      type: 'escalator',
      entrances: [{ id: 'u-esc-e', point: [34.4, 15.35] }],
      labelPoint: [34.4, 15.35]
    }),

    // —— 2. Kat — kompakt perakende + hizalı connector alanları ——
    unit('v-01', 'gallery-l2', 'store-apex-upper', 'Apex Upper', 'fashion', 10.0, 1.8, 6.0, 9.5, {
      type: 'retail',
      entrances: [{ id: 'v-01-e', point: [13.0, 11.4], routeNodeId: 'e-v-01', role: 'main' }]
    }),
    unit('v-02', 'gallery-l2', 'store-pilot', 'Pilot', 'fashion', 18.5, 1.8, 5.5, 9.5, {
      type: 'retail',
      entrances: [{ id: 'v-02-e', point: [21.25, 11.4], routeNodeId: 'e-v-02', role: 'main' }]
    }),
    unit('v-03', 'gallery-l2', 'store-rooftop-cafe', 'Rooftop Cafe', 'food', 36.0, 1.8, 6.5, 9.0, {
      type: 'cafe',
      entrances: [{ id: 'v-03-e', point: [39.25, 10.9], routeNodeId: 'e-v-03', role: 'main' }]
    }),
    unit('v-04', 'gallery-l2', 'store-summit', 'Summit', 'services', 44.0, 1.8, 5.5, 9.0, {
      type: 'retail',
      entrances: [{ id: 'v-04-e', point: [46.75, 10.9], routeNodeId: 'e-v-04', role: 'main' }]
    }),
    unit('v-05', 'gallery-l2', 'store-terrace-n', 'Terrace North', 'fashion', 8.0, 33.2, 7.0, 10.5, {
      type: 'retail',
      entrances: [{ id: 'v-05-e', point: [11.5, 32.9], routeNodeId: 'e-v-05', role: 'main' }]
    }),
    unit('v-06', 'gallery-l2', 'store-terrace-e', 'Terrace East', 'fashion', 28.0, 33.2, 6.0, 10.5, {
      type: 'retail',
      entrances: [{ id: 'v-06-e', point: [31.0, 32.9], routeNodeId: 'e-v-06', role: 'main' }]
    }),
    unit('v-07', 'gallery-l2', 'store-gallery', 'Gallery Shop', 'fashion', 40.0, 33.2, 6.5, 10.5, {
      type: 'retail',
      entrances: [{ id: 'v-07-e', point: [43.25, 32.9], routeNodeId: 'e-v-07', role: 'main' }]
    }),
    unit('v-08', 'gallery-l2', 'store-sky-bar', 'Sky Bar', 'food', 50.0, 33.2, 5.5, 10.5, {
      type: 'restaurant',
      entrances: [{ id: 'v-08-e', point: [52.75, 32.9], routeNodeId: 'e-v-08', role: 'main' }]
    }),
    unit('v-core', 'gallery-l2', 'core-service-v', 'Teknik Hacim', 'core', 55.55, 20.8, 3.8, 2.8, { type: 'technical' }),
    unit('v-wc', 'gallery-l2', 'poi-wc-v', 'WC', 'core', 55.55, 13.5, 3.2, 2.8, { type: 'restroom' }),
    unit('v-lift', 'gallery-l2', 'poi-lift-v', 'Asansör', 'core', 55.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('v-lift-b', 'gallery-l2', 'poi-lift-b-v', 'Asansör', 'core', 57.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('v-lift-w', 'gallery-l2', 'poi-lift-w-v', 'Asansör', 'core', 0.3, 27.6, 2.2, 2.6, { type: 'elevator' }),
    unit('v-escalator', 'gallery-l2', 'poi-escalator-v', 'Yürüyen merdiven', 'core', 32.2, 15.65, 4.4, 1.55, {
      type: 'escalator',
      entrances: [{ id: 'v-esc-e', point: [34.4, 15.35] }],
      labelPoint: [34.4, 15.35]
    }),

    // —— B1 · Otopark / servis — basit program, hizalı asansörler ——
    unit('b-p01', 'gallery-b1', 'park-a1', 'Otopark A1', 'core', 8.0, 8.0, 12.0, 18.0, { type: 'parking' }),
    unit('b-p02', 'gallery-b1', 'park-a2', 'Otopark A2', 'core', 22.0, 8.0, 14.0, 18.0, { type: 'parking' }),
    unit('b-p03', 'gallery-b1', 'park-b1', 'Otopark B1', 'core', 38.0, 8.0, 16.0, 18.0, { type: 'parking' }),
    unit('b-p04', 'gallery-b1', 'park-b2', 'Otopark B2', 'core', 8.0, 28.0, 18.0, 14.0, { type: 'parking' }),
    unit('b-p05', 'gallery-b1', 'park-c1', 'Otopark C1', 'core', 28.0, 28.0, 20.0, 14.0, { type: 'parking' }),
    unit('b-svc', 'gallery-b1', 'core-service-b', 'Servis Merkezi', 'core', 50.0, 28.0, 10.0, 10.0, { type: 'technical' }),
    unit('b-entry', 'gallery-b1', 'poi-entry-b', 'Otopark Girişi', 'core', 0.2, 12.4, 2.0, 3.5, { type: 'entrance' }),
    unit('b-lift', 'gallery-b1', 'poi-lift-b1', 'Asansör', 'core', 55.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('b-lift-b', 'gallery-b1', 'poi-lift-b-b1', 'Asansör', 'core', 57.55, 18.55, 1.9, 2.0, { type: 'elevator' }),
    unit('b-lift-w', 'gallery-b1', 'poi-lift-w-b1', 'Asansör', 'core', 0.3, 27.6, 2.2, 2.6, { type: 'elevator' })
  ],
  floorGeometries: [{
    floorId: 'gallery-l0',
    footprint: { outer: FOOTPRINT_OUTER, holes: [] },
    voids: demoAtriumVoids
  }, {
    floorId: 'gallery-b1',
    footprint: { outer: FOOTPRINT_OUTER, holes: [] },
    voids: []
  }, {
    floorId: 'gallery-l1',
    footprint: { outer: FOOTPRINT_OUTER, holes: [] },
    voids: demoAtriumVoids
  }, {
    floorId: 'gallery-l2',
    footprint: { outer: FOOTPRINT_OUTER, holes: [] },
    voids: demoAtriumVoids
  }],
  surfaces: [
    {
      id: 'south-corridor',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[2.4, 12.25], [54.2, 12.25], [54.2, 15.6], [2.4, 15.6]], holes: [] }
    },
    {
      id: 'north-corridor',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[2.4, 29.9], [60.95, 29.9], [60.95, 33.0], [2.4, 33.0]], holes: [] }
    },
    {
      id: 'west-link',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[5.1, 15.4], [6.5, 15.4], [6.5, 30.1], [5.1, 30.1]], holes: [] }
    },
    {
      id: 'east-link',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[50.4, 15.4], [54.3, 15.4], [54.3, 30.1], [50.4, 30.1]], holes: [] }
    },
    {
      id: 'bridge-west',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[26.7, 15.4], [30.6, 15.4], [30.6, 30.1], [26.7, 30.1]], holes: [] }
    },
    {
      id: 'bridge-east',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[38.7, 15.4], [42.6, 15.4], [42.6, 30.1], [38.7, 30.1]], holes: [] }
    },
    {
      id: 'east-service',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[54.0, 12.25], [55.5, 12.25], [55.5, 29.5], [54.0, 29.5]], holes: [] }
    },
    {
      id: 'east-se-link',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[54.0, 12.25], [60.9, 12.25], [60.9, 13.35], [54.0, 13.35]], holes: [] }
    },
    {
      id: 'east-shop-aisle',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[60.2, 12.25], [61.0, 12.25], [61.0, 29.5], [60.2, 29.5]], holes: [] }
    },
    {
      id: 'east-core-gap',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[54.0, 23.7], [61.0, 23.7], [61.0, 24.5], [54.0, 24.5]], holes: [] }
    },
    {
      id: 'east-lift-apron',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[54.0, 18.3], [60.3, 18.3], [60.3, 18.55], [54.0, 18.55]], holes: [] }
    },
    {
      id: 'food-court-pocket',
      floorId: 'gallery-l0',
      type: 'common-area',
      geometry: { outer: [[55.2, 24.2], [66.8, 24.2], [66.8, 33.0], [55.2, 33.0]], holes: [] }
    },
    {
      id: 'food-court-aisle',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[54.0, 23.7], [66.5, 23.7], [66.5, 24.5], [54.0, 24.5]], holes: [] }
    },
    {
      id: 'food-court-east',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[63.5, 24.2], [66.5, 24.2], [66.5, 29.5], [63.5, 29.5]], holes: [] }
    },
    {
      id: 'entry-plaza',
      floorId: 'gallery-l0',
      type: 'common-area',
      geometry: { outer: [[0.15, 12.25], [2.5, 12.25], [2.5, 15.6], [0.15, 15.6]], holes: [] }
    },
    {
      id: 'south-entry-spur',
      floorId: 'gallery-l0',
      type: 'walkable',
      geometry: { outer: [[31.5, 0.2], [33.15, 0.2], [33.15, 12.3], [31.5, 12.3]], holes: [] }
    },
    {
      id: 'lounge-east',
      floorId: 'gallery-l0',
      type: 'common-area',
      geometry: { outer: [[55.5, 24.6], [59.2, 24.6], [59.2, 28.6], [55.5, 28.6]], holes: [] }
    },
    {
      id: 'upper-corridor',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: {
        outer: [[2.4, 10.7], [54.2, 10.7], [54.2, 15.6], [2.4, 15.6]],
        holes: []
      }
    },
    {
      id: 'upper-corridor-n',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: {
        outer: [[2.4, 29.9], [54.2, 29.9], [54.2, 33.0], [2.4, 33.0]],
        holes: []
      }
    },
    {
      id: 'upper-bridge-west',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[26.7, 15.4], [30.6, 15.4], [30.6, 30.1], [26.7, 30.1]], holes: [] }
    },
    {
      id: 'upper-bridge-east',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[38.7, 15.4], [42.6, 15.4], [42.6, 30.1], [38.7, 30.1]], holes: [] }
    },
    {
      id: 'upper-west-link',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[5.1, 15.4], [6.5, 15.4], [6.5, 30.1], [5.1, 30.1]], holes: [] }
    },
    {
      id: 'upper-east-link',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[50.4, 15.4], [54.3, 15.4], [54.3, 30.1], [50.4, 30.1]], holes: [] }
    },
    {
      id: 'upper-east-service',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[54.0, 12.25], [55.5, 12.25], [55.5, 29.5], [54.0, 29.5]], holes: [] }
    },
    {
      id: 'upper-east-aisle',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[54.0, 14.0], [58.6, 14.0], [58.6, 29.5], [54.0, 29.5]], holes: [] }
    },
    {
      id: 'upper-east-se',
      floorId: 'gallery-l1',
      type: 'walkable',
      geometry: { outer: [[52.0, 12.0], [58.6, 12.0], [58.6, 14.2], [52.0, 14.2]], holes: [] }
    },
    {
      id: 'l2-corridor',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: {
        outer: [[2.4, 10.7], [54.2, 10.7], [54.2, 15.6], [2.4, 15.6]],
        holes: []
      }
    },
    {
      id: 'l2-corridor-n',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: {
        outer: [[2.4, 29.9], [54.2, 29.9], [54.2, 33.0], [2.4, 33.0]],
        holes: []
      }
    },
    {
      id: 'l2-bridge-west',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: { outer: [[26.7, 15.4], [30.6, 15.4], [30.6, 30.1], [26.7, 30.1]], holes: [] }
    },
    {
      id: 'l2-bridge-east',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: { outer: [[38.7, 15.4], [42.6, 15.4], [42.6, 30.1], [38.7, 30.1]], holes: [] }
    },
    {
      id: 'l2-west-link',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: { outer: [[5.1, 15.4], [6.5, 15.4], [6.5, 30.1], [5.1, 30.1]], holes: [] }
    },
    {
      id: 'l2-east-link',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: { outer: [[50.4, 15.4], [54.3, 15.4], [54.3, 30.1], [50.4, 30.1]], holes: [] }
    },
    {
      id: 'l2-east-service',
      floorId: 'gallery-l2',
      type: 'walkable',
      geometry: { outer: [[54.0, 12.25], [55.5, 12.25], [55.5, 29.5], [54.0, 29.5]], holes: [] }
    },
    {
      id: 'b1-drive-aisle',
      floorId: 'gallery-b1',
      type: 'walkable',
      geometry: { outer: [[0.5, 12.5], [62.0, 12.5], [62.0, 30.5], [0.5, 30.5]], holes: [] }
    },
    {
      id: 'b1-lift-apron',
      floorId: 'gallery-b1',
      type: 'walkable',
      geometry: { outer: [[54.0, 17.5], [60.3, 17.5], [60.3, 21.0], [54.0, 21.0]], holes: [] }
    }
  ],
  walls: [
    ...buildDemoAtriumRailings('gallery-l0'),
    ...buildDemoAtriumRailings('gallery-l1'),
    ...buildDemoAtriumRailings('gallery-l2'),
    {
      id: 'core-partition',
      floorId: 'gallery-l0',
      type: 'partition',
      height: 1.0,
      thickness: 0.12,
      points: [[55.55, 20.7], [59.2, 20.7]]
    }
  ],
  pois: [
    {
      id: 'poi-esc-up',
      floorId: 'gallery-l0',
      type: 'escalator',
      label: 'Yürüyen merdiven ↑',
      point: demoEscalatorLayout.upApproach,
      spaceId: 'g-escalator',
      connectorId: 'conn-esc-up',
      accessible: false
    },
    {
      id: 'poi-esc-down',
      floorId: 'gallery-l0',
      type: 'escalator',
      label: 'Yürüyen merdiven ↓',
      point: demoEscalatorLayout.downApproach,
      spaceId: 'g-escalator',
      connectorId: 'conn-esc-down',
      accessible: false
    },
    {
      id: 'poi-esc-up-l1',
      floorId: 'gallery-l1',
      type: 'escalator',
      label: 'Yürüyen merdiven ↑',
      point: demoEscalatorLayout.upApproach,
      spaceId: 'u-escalator',
      connectorId: 'conn-esc-up-l1',
      accessible: false
    },
    {
      id: 'poi-esc-down-l1',
      floorId: 'gallery-l1',
      type: 'escalator',
      label: 'Yürüyen merdiven ↓',
      point: demoEscalatorLayout.downApproach,
      spaceId: 'u-escalator',
      connectorId: 'conn-esc-down-l1',
      accessible: false
    },
    {
      id: 'poi-esc-down-l2',
      floorId: 'gallery-l2',
      type: 'escalator',
      label: 'Yürüyen merdiven ↓',
      point: demoEscalatorLayout.downApproach,
      spaceId: 'v-escalator',
      connectorId: 'conn-esc-down-l2',
      accessible: false
    }
  ],
  routingGraph: demoMultiFloorRoutingGraph,
  kiosks: demoKiosks,
  connectors: [
    // —— L0 asansörler — tüm katlara ——
    {
      id: 'conn-lift-a',
      type: 'elevator',
      floorId: 'gallery-l0',
      point: [56.5, 19.9],
      shaftId: 'shaft-lift-a',
      linkedFloorIds: ['gallery-b1', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      routeNodeId: 'p-lift',
      poiId: 'poi-space-g-lift'
    },
    {
      id: 'conn-lift-b',
      type: 'elevator',
      floorId: 'gallery-l0',
      point: [58.6, 19.9],
      shaftId: 'shaft-lift-b',
      linkedFloorIds: ['gallery-b1', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      routeNodeId: 'e-g-lift-b',
      poiId: 'poi-space-g-lift-b'
    },
    {
      id: 'conn-lift-w',
      type: 'accessible-elevator',
      floorId: 'gallery-l0',
      point: [1.3, 28.9],
      shaftId: 'shaft-lift-w',
      linkedFloorIds: ['gallery-b1', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 20,
      routeNodeId: 'p-lift-w',
      poiId: 'poi-space-g-lift-w'
    },
    // —— L0 yürüyen merdiven L0↔L1 ——
    {
      id: 'conn-esc-up',
      type: 'escalator',
      floorId: 'gallery-l0',
      point: [33.0, 16.2],
      shaftId: 'shaft-esc-a-up',
      linkedFloorIds: ['gallery-l1'],
      direction: 'up',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'e-g-esc-up',
      poiId: 'poi-esc-up'
    },
    {
      id: 'conn-esc-down',
      type: 'escalator',
      floorId: 'gallery-l0',
      point: [35.8, 16.2],
      shaftId: 'shaft-esc-a-down',
      linkedFloorIds: ['gallery-l1'],
      direction: 'down',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'e-g-esc-down',
      poiId: 'poi-esc-down'
    },
    // —— B1 asansörler ——
    {
      id: 'conn-lift-a-b1',
      type: 'elevator',
      floorId: 'gallery-b1',
      point: [56.5, 19.9],
      shaftId: 'shaft-lift-a',
      linkedFloorIds: ['gallery-l0', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      routeNodeId: 'b1-p-lift',
      poiId: 'poi-space-b-lift'
    },
    {
      id: 'conn-lift-b-b1',
      type: 'elevator',
      floorId: 'gallery-b1',
      point: [58.6, 19.9],
      shaftId: 'shaft-lift-b',
      linkedFloorIds: ['gallery-l0', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      poiId: 'poi-space-b-lift-b'
    },
    {
      id: 'conn-lift-w-b1',
      type: 'accessible-elevator',
      floorId: 'gallery-b1',
      point: [1.3, 28.9],
      shaftId: 'shaft-lift-w',
      linkedFloorIds: ['gallery-l0', 'gallery-l1', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 20,
      routeNodeId: 'b1-p-lift-w',
      poiId: 'poi-space-b-lift-w'
    },
    // —— L1 asansörler ——
    {
      id: 'conn-lift-a-l1',
      type: 'elevator',
      floorId: 'gallery-l1',
      point: [56.5, 19.9],
      shaftId: 'shaft-lift-a',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      routeNodeId: 'l1-p-lift',
      poiId: 'poi-space-u-lift'
    },
    {
      id: 'conn-lift-b-l1',
      type: 'elevator',
      floorId: 'gallery-l1',
      point: [58.6, 19.9],
      shaftId: 'shaft-lift-b',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      poiId: 'poi-space-u-lift-b'
    },
    {
      id: 'conn-lift-w-l1',
      type: 'accessible-elevator',
      floorId: 'gallery-l1',
      point: [1.3, 28.9],
      shaftId: 'shaft-lift-w',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l2'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 20,
      routeNodeId: 'l1-p-lift-w',
      poiId: 'poi-space-u-lift-w'
    },
    // L0→L1 UP varış landing
    {
      id: 'conn-esc-up-arrive-l1',
      type: 'escalator',
      floorId: 'gallery-l1',
      point: [33.0, 16.2],
      shaftId: 'shaft-esc-a-up',
      linkedFloorIds: ['gallery-l0'],
      direction: 'up',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l1-esc-up',
      poiId: 'poi-esc-up-l1'
    },
    // —— L1 yürüyen merdiven L1↔L2 ——
    {
      id: 'conn-esc-up-l1',
      type: 'escalator',
      floorId: 'gallery-l1',
      point: [33.0, 16.2],
      shaftId: 'shaft-esc-b-up',
      linkedFloorIds: ['gallery-l2'],
      direction: 'up',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l1-esc-up-to-l2',
      poiId: 'poi-esc-up-l1'
    },
    {
      id: 'conn-esc-down-l1',
      type: 'escalator',
      floorId: 'gallery-l1',
      point: [35.8, 16.2],
      shaftId: 'shaft-esc-a-down',
      linkedFloorIds: ['gallery-l0'],
      direction: 'down',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l1-esc-down',
      poiId: 'poi-esc-down-l1'
    },
    // —— L2 asansörler ——
    {
      id: 'conn-lift-a-l2',
      type: 'elevator',
      floorId: 'gallery-l2',
      point: [56.5, 19.9],
      shaftId: 'shaft-lift-a',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      routeNodeId: 'l2-p-lift',
      poiId: 'poi-space-v-lift'
    },
    {
      id: 'conn-lift-b-l2',
      type: 'elevator',
      floorId: 'gallery-l2',
      point: [58.6, 19.9],
      shaftId: 'shaft-lift-b',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 25,
      poiId: 'poi-space-v-lift-b'
    },
    {
      id: 'conn-lift-w-l2',
      type: 'accessible-elevator',
      floorId: 'gallery-l2',
      point: [1.3, 28.9],
      shaftId: 'shaft-lift-w',
      linkedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1'],
      servedFloorIds: ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'],
      direction: 'both',
      operationalState: 'active',
      accessible: true,
      transferSeconds: 20,
      routeNodeId: 'l2-p-lift-w',
      poiId: 'poi-space-v-lift-w'
    },
    // L1→L2 UP varış
    {
      id: 'conn-esc-up-arrive-l2',
      type: 'escalator',
      floorId: 'gallery-l2',
      point: [33.0, 16.2],
      shaftId: 'shaft-esc-b-up',
      linkedFloorIds: ['gallery-l1'],
      direction: 'up',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l2-esc-up-arrive',
      poiId: 'poi-esc-down-l2'
    },
    // —— L2 yürüyen merdiven L2→L1 ——
    {
      id: 'conn-esc-down-l2',
      type: 'escalator',
      floorId: 'gallery-l2',
      point: [35.8, 16.2],
      shaftId: 'shaft-esc-b-down',
      linkedFloorIds: ['gallery-l1'],
      direction: 'down',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l2-esc-down',
      poiId: 'poi-esc-down-l2'
    },
    // L1 DOWN←L2 landing (shaft-esc-b-down)
    {
      id: 'conn-esc-down-arrive-l1',
      type: 'escalator',
      floorId: 'gallery-l1',
      point: [35.8, 16.2],
      shaftId: 'shaft-esc-b-down',
      linkedFloorIds: ['gallery-l2'],
      direction: 'down',
      operationalState: 'active',
      accessible: false,
      transferSeconds: 12,
      routeNodeId: 'l1-esc-down-from-l2',
      poiId: 'poi-esc-down-l1'
    }
  ]
};
