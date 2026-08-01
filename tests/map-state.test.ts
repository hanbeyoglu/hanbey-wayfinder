import { describe, expect, it } from 'vitest';
import { MapState, MapValidationError, validateMapDocument } from '../src';
import { sampleMap } from '../demo/data';

describe('MapState', () => {
  it('matches category filters and can clear them repeatedly', () => {
    const state = new MapState(); state.load(sampleMap);
    state.setFilter({ categoryIds: ['food'] });
    expect(state.matchesFilter(sampleMap.spaces[2]!)).toBe(true);
    expect(state.matchesFilter(sampleMap.spaces[0]!)).toBe(false);
    state.clearFilter(); state.clearFilter();
    expect(state.matchesFilter(sampleMap.spaces[0]!)).toBe(true);
  });

  it('finds a space by storeId', () => {
    const state = new MapState(); state.load(sampleMap);
    expect(state.findByStoreId('store-ember')?.id).toBe('n-03');
  });

  it('finds a space by the editor external store reference', () => {
    const state = new MapState();
    const document = structuredClone(sampleMap);
    document.spaces[0]!.externalStoreId = 'cms-store-42';
    state.load(document);
    expect(state.findByStoreId('cms-store-42')?.id).toBe('n-01');
  });

  it('selects valid floors and rejects unknown floors', () => {
    const state = new MapState(); state.load(sampleMap);
    state.setFloor('south-l1');
    expect(state.floorId).toBe('south-l1');
    expect(() => state.setFloor('basement')).toThrow('Unknown floorId');
  });

  it('returns undefined for an unknown store', () => {
    const state = new MapState(); state.load(sampleMap);
    expect(state.findByStoreId('missing')).toBeUndefined();
  });

  it('supports repeated document loads', () => {
    const state = new MapState(); state.load(sampleMap); state.load(sampleMap);
    expect(state.floorId).toBe('north-l0');
    expect(state.document?.mapId).toBe('hanbey-demo');
  });
});

describe('map validation', () => {
  it('rejects invalid polygons', () => {
    const invalid = structuredClone(sampleMap);
    invalid.spaces[0]!.polygon = [[0, 0], [1, 1], [2, 2]];
    expect(() => validateMapDocument(invalid)).toThrow(MapValidationError);
  });

  it('rejects unsupported schema versions', () => {
    const invalid = { ...sampleMap, schemaVersion: '2.0' };
    expect(() => validateMapDocument(invalid as typeof sampleMap)).toThrow('Unsupported schemaVersion');
  });
});
