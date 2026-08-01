import type { MapDocument, MapSpace } from '../src';

const rect = (id: string, floorId: string, storeId: string, label: string, categoryId: string, x: number, y: number, width = 5, depth = 4): MapSpace => ({
  id, floorId, storeId, label, categoryId,
  polygon: [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]],
  labelPoint: [x + width / 2, y + depth / 2],
  entrances: [{ id: `${id}-entrance`, point: [x + width / 2, y] }],
  height: 1.2
});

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
