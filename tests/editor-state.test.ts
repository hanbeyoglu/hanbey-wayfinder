import { describe, expect, it } from 'vitest';
import { createEmptyMapDocument, EditorState } from '../src/editor';
import { sampleMap } from '../demo/data';

const emptyDocument = () => ({ ...structuredClone(sampleMap), spaces: [] });

function drawTriangle(state: EditorState): void {
  state.startPolygon();
  state.addPoint([10, 10]); state.addPoint([30, 10]); state.addPoint([20, 25]);
}

describe('EditorState', () => {
  it('creates an empty backwards-compatible map document', () => {
    const document = createEmptyMapDocument('empty-map', 'venue-x');
    expect(document).toMatchObject({ schemaVersion: '2.0', mapId: 'empty-map', venueId: 'venue-x', spaces: [], floorGeometries: [], surfaces: [], walls: [] });
    expect(document.floors[0]?.unitsPerMeter).toBeUndefined();
  });
  it('creates and cancels polygons without persisting screen pixels', () => {
    const state = new EditorState(); state.load(emptyDocument());
    state.startPolygon(); state.addPoint([12.5, 8]); state.addPoint([18, 8]); state.cancelDrawing();
    expect(state.drawing).toEqual([]);
    drawTriangle(state);
    const space = state.finishPolygon();
    expect(space.polygon).toEqual([[10, 10], [30, 10], [20, 25]]);
  });

  it('rejects polygons with fewer than three points', () => {
    const state = new EditorState(); state.load(emptyDocument());
    state.startPolygon(); state.addPoint([1, 1]); state.addPoint([2, 2]);
    expect(() => state.finishPolygon()).toThrow('at least 3 points');
  });

  it('rejects zero-area polygons and unknown categories', () => {
    const state = new EditorState(); state.load(emptyDocument());
    state.startPolygon(); state.addPoint([1, 1]); state.addPoint([2, 2]); state.addPoint([3, 3]);
    expect(() => state.finishPolygon()).toThrow('enclose an area');
    state.cancelDrawing(); drawTriangle(state);
    const space = state.finishPolygon();
    expect(() => state.updateSpace(space.id, { categoryId: 'missing' })).toThrow('Unknown categoryId');
  });

  it('selects, updates and deletes an area', () => {
    const state = new EditorState(); state.load(emptyDocument()); drawTriangle(state);
    const created = state.finishPolygon();
    state.selectSpace(created.id);
    const updated = state.updateSpace(created.id, { id: 'shop-a', label: 'Atelier', type: 'retail', categoryId: 'fashion', externalStoreId: 'cms-42', height: 2.4 });
    expect(updated).toMatchObject({ id: 'shop-a', label: 'Atelier', externalStoreId: 'cms-42', height: 2.4 });
    state.deleteSpace('shop-a');
    expect(state.visibleSpaces).toEqual([]);
  });

  it('undoes and redoes create, update and delete commands', () => {
    const state = new EditorState(); state.load(emptyDocument()); drawTriangle(state);
    const created = state.finishPolygon();
    state.updateSpace(created.id, { label: 'Changed' });
    state.deleteSpace(created.id);
    expect(state.visibleSpaces).toHaveLength(0);
    expect(state.undo()).toBe(true);
    expect(state.visibleSpaces[0]?.label).toBe('Changed');
    state.undo();
    expect(state.visibleSpaces[0]?.label).toBe('New area');
    state.undo();
    expect(state.visibleSpaces).toHaveLength(0);
    state.redo(); state.redo(); state.redo();
    expect(state.visibleSpaces).toHaveLength(0);
  });

  it('exports a MapDocument with external references and no copied legacy store data', () => {
    const state = new EditorState(); state.load(emptyDocument()); drawTriangle(state);
    const created = state.finishPolygon();
    state.updateSpace(created.id, { categoryId: 'food', externalStoreId: 'commerce-store-8' });
    const exported = state.exportDocument();
    expect(exported.schemaVersion).toBe('2.0');
    expect(exported.venueId).toBe(sampleMap.venueId);
    expect(exported.spaces[0]).toMatchObject({ floorId: 'north-l0', categoryId: 'food', externalStoreId: 'commerce-store-8' });
    expect(exported.spaces[0]?.storeId).toBeUndefined();
  });

  it('clears only the current floor and can undo the change', () => {
    const state = new EditorState(); state.load(sampleMap);
    const otherFloorCount = sampleMap.spaces.filter(({ floorId }) => floorId === 'south-l1').length;
    state.clearFloorSpaces();
    expect(state.visibleSpaces).toHaveLength(0);
    state.setFloor('south-l1'); expect(state.visibleSpaces).toHaveLength(otherFloorCount);
    state.undo(); expect(state.exportDocument().spaces).toHaveLength(sampleMap.spaces.length);
  });

  it('moves vertices with undo/redo and stores floor scale calibration', () => {
    const state = new EditorState(); state.load(emptyDocument()); drawTriangle(state); const space = state.finishPolygon();
    state.moveVertex(space.id, 0, [5, 6]); expect(state.visibleSpaces[0]?.polygon[0]).toEqual([5, 6]);
    state.undo(); expect(state.visibleSpaces[0]?.polygon[0]).toEqual([10, 10]); state.redo(); expect(state.visibleSpaces[0]?.polygon[0]).toEqual([5, 6]);
    expect(state.setFloorScale([0, 0], [20, 0], 10)).toBe(2);
    expect(state.exportDocument().floors[0]?.unitsPerMeter).toBe(2);
  });

  it('stores semantic footprint, void, surfaces and walls in V2 history',()=>{const state=new EditorState();state.load(createEmptyMapDocument());state.setFloorFootprint({outer:[[0,0],[20,0],[20,20],[0,20]],holes:[]});state.addVoid({outer:[[8,8],[12,8],[12,12],[8,12]],holes:[]});state.addSurface({id:'walk',floorId:'floor-1',type:'walkable',geometry:{outer:[[1,1],[19,1],[19,7],[1,7]],holes:[]}});state.addWall({id:'wall',floorId:'floor-1',points:[[0,0],[20,0]],height:1,thickness:.1,type:'structural'});expect(state.exportDocument()).toMatchObject({schemaVersion:'2.0',surfaces:[{id:'walk'}],walls:[{id:'wall'}]});expect(state.exportDocument().floorGeometries[0]?.voids).toHaveLength(1);state.undo();expect(state.exportDocument().walls).toHaveLength(0);state.redo();expect(state.exportDocument().walls).toHaveLength(1);});
});
