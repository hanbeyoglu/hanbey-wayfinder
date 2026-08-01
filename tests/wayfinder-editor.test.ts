import { afterEach, describe, expect, it, vi } from 'vitest';
import { WayfinderEditor } from '../src/editor';
import { sampleMap } from '../demo/data';

const emptyDocument = () => ({ ...structuredClone(sampleMap), spaces: [] });
const editors: WayfinderEditor[] = [];

afterEach(() => { editors.splice(0).forEach((editor) => editor.destroy()); document.body.replaceChildren(); vi.restoreAllMocks(); });

function createEditor(): { editor: WayfinderEditor; container: HTMLDivElement; svg: SVGSVGElement } {
  const container = document.createElement('div'); document.body.append(container);
  const editor = new WayfinderEditor(container); editors.push(editor); editor.load(emptyDocument());
  const svg = container.querySelector('svg')!;
  vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, width: 500, height: 500, right: 510, bottom: 520, x: 10, y: 20, toJSON: () => ({}) });
  return { editor, container, svg };
}

function clickPlan(svg: SVGSVGElement, x: number, y: number): void {
  svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10 + x * 5, clientY: 20 + y * 5 }));
}

describe('WayfinderEditor public API', () => {
  it('loads, changes floor and applies a normalized background', async () => {
    const { editor, svg } = createEditor();
    await editor.setBackground({ url: 'floor.svg', name: 'Floor plan', width: 1200, height: 600 });
    expect(svg.getAttribute('viewBox')).toBe('0 0 100 50');
    expect(svg.querySelector('image')?.getAttribute('href')).toBe('floor.svg');
    editor.setFloor('south-l1');
    expect(editor.exportDocument().mapId).toBe(sampleMap.mapId);
  });

  it('draws, finishes, selects, updates and deletes through the DOM-backed module', () => {
    const { editor, container, svg } = createEditor();
    const events = vi.fn(); editor.onEvent(events);
    editor.startPolygon(); clickPlan(svg, 10, 10); clickPlan(svg, 30, 10); clickPlan(svg, 20, 30);
    expect(svg.querySelectorAll('.wayfinder-editor__point')).toHaveLength(3);
    editor.finishPolygon();
    const id = editor.exportDocument().spaces[0]!.id;
    editor.selectSpace(id);
    editor.updateSpace(id, { id: 'unit-101', label: 'Unit 101', categoryId: 'fashion', externalStoreId: 'store-ref', height: 2 });
    expect(container.querySelector<HTMLInputElement>('[data-field="label"]')?.value).toBe('Unit 101');
    editor.deleteSpace('unit-101');
    expect(editor.exportDocument().spaces).toHaveLength(0);
    expect(events).toHaveBeenCalledWith(expect.objectContaining({ type: 'space-created' }));
  });

  it('supports keyboard cancel, finish, delete, undo and redo', () => {
    const { editor, container, svg } = createEditor();
    editor.startPolygon(); clickPlan(svg, 1, 1);
    container.querySelector('.wayfinder-editor')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
    expect(svg.querySelectorAll('.wayfinder-editor__point')).toHaveLength(0);
    editor.startPolygon(); clickPlan(svg, 10, 10); clickPlan(svg, 30, 10); clickPlan(svg, 20, 30);
    container.querySelector('.wayfinder-editor')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    expect(editor.exportDocument().spaces).toHaveLength(1);
    container.querySelector('.wayfinder-editor')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Delete' }));
    expect(editor.exportDocument().spaces).toHaveLength(0);
    container.querySelector('.wayfinder-editor')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true }));
    expect(editor.exportDocument().spaces).toHaveLength(1);
    container.querySelector('.wayfinder-editor')!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true, shiftKey: true }));
    expect(editor.exportDocument().spaces).toHaveLength(0);
  });

  it('rejects premature finish and cancel leaves no command history', () => {
    const { editor, svg } = createEditor(); editor.startPolygon(); clickPlan(svg, 4, 4); clickPlan(svg, 8, 8);
    expect(() => editor.finishPolygon()).toThrow('at least 3 points');
    editor.cancelDrawing(); editor.undo();
    expect(editor.exportDocument().spaces).toHaveLength(0);
  });

  it('can close a polygon by clicking its first point', () => {
    const { editor, svg } = createEditor(); editor.startPolygon(); clickPlan(svg, 10, 10); clickPlan(svg, 30, 10); clickPlan(svg, 20, 30);
    svg.querySelector<SVGCircleElement>('[data-drawing-index="0"]')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(editor.exportDocument().spaces).toHaveLength(1);
  });

  it('keeps drawing coordinates correct after zoom and pan', () => {
    const { editor, svg } = createEditor();
    svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -100, clientX: 260, clientY: 270 }));
    svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, altKey: true, clientX: 260, clientY: 270 }));
    svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 310, clientY: 270 }));
    svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 310, clientY: 270 }));
    editor.startPolygon(); clickPlan(svg, 50, 50); clickPlan(svg, 70, 50); clickPlan(svg, 60, 70); editor.finishPolygon();
    expect(editor.exportDocument().spaces[0]!.polygon[0]![0]).not.toBe(50);
  });

  it('moves a selected vertex and includes it in undo/redo', () => {
    const { editor, svg } = createEditor(); editor.startPolygon(); clickPlan(svg, 10, 10); clickPlan(svg, 30, 10); clickPlan(svg, 20, 30); editor.finishPolygon();
    const handle = svg.querySelector<SVGCircleElement>('[data-vertex-index="0"]')!;
    handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 70 }));
    svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 110, clientY: 120 }));
    svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 110, clientY: 120 }));
    expect(editor.exportDocument().spaces[0]?.polygon[0]).toEqual([20, 20]); editor.undo();
    expect(editor.exportDocument().spaces[0]?.polygon[0]).toEqual([10, 10]); editor.redo(); expect(editor.exportDocument().spaces[0]?.polygon[0]).toEqual([20, 20]);
  });

  it('clears or preserves floor spaces when replacing a plan', async () => {
    const container = document.createElement('div'); document.body.append(container); const editor = new WayfinderEditor(container); editors.push(editor); editor.load(sampleMap);
    await editor.setBackground({ url: 'keep.png', width: 100, height: 100 }, { spaces: 'keep' }); expect(editor.exportDocument().spaces).toHaveLength(sampleMap.spaces.length);
    await editor.setBackground({ url: 'clear.png', width: 100, height: 100 }, { spaces: 'clear' }); expect(editor.exportDocument().spaces.filter(({ floorId }) => floorId === 'north-l0')).toHaveLength(0);
  });

  it('accepts, rejects and bulk-accepts detected candidates', async () => {
    const { editor } = createEditor();
    const data = new Uint8ClampedArray(10 * 5 * 4); for (let i = 0; i < 50; i += 1) data.set(i % 10 < 4 || i % 10 > 5 ? [90, 150, 100, 255] : [255, 255, 255, 255], i * 4);
    const found = await editor.detectRegionsFromImageData({ width: 10, height: 5, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 3, minimumArea: 5, ignoreWhite: true });
    expect(found).toHaveLength(2); editor.rejectCandidate(found[0]!.id); editor.acceptCandidate(found[1]!.id);
    expect(editor.exportDocument().spaces).toHaveLength(1); editor.undo(); expect(editor.exportDocument().spaces).toHaveLength(0);
    const again = await editor.detectRegionsFromImageData({ width: 10, height: 5, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 3, minimumArea: 5, ignoreWhite: true });
    expect(again).toHaveLength(2); editor.setCandidateConfidenceFilter(['high', 'review', 'low']); editor.acceptAllCandidates(); expect(editor.exportDocument().spaces).toHaveLength(2);
  });

  it('keeps candidates out of MapDocument until approval and clears only detection state', async () => {
    const { editor } = createEditor(); const data = new Uint8ClampedArray(6 * 6 * 4); for (let i = 0; i < 36; i += 1) data.set([90, 140, 100, 255], i * 4);
    await editor.detectRegionsFromImageData({ width: 6, height: 6, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 2, minimumArea: 4, ignoreWhite: true });
    expect(editor.detectionCandidates).toHaveLength(1); expect(editor.exportDocument().spaces).toHaveLength(0); editor.rejectCandidate('candidate-1'); expect(editor.detectionCandidates).toHaveLength(0);
    await editor.detectRegionsFromImageData({ width: 6, height: 6, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 2, minimumArea: 4, ignoreWhite: true }); editor.clearDetection(); expect(editor.exportDocument().spaces).toHaveLength(0);
  });

  it('edits a candidate boundary without changing the document or undo history', async () => {
    const { editor, svg } = createEditor(); const data = new Uint8ClampedArray(8 * 8 * 4); for (let i = 0; i < 64; i += 1) data.set([90, 140, 100, 255], i * 4);
    await editor.detectRegionsFromImageData({ width: 8, height: 8, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 2, minimumArea: 4, ignoreWhite: true });
    editor.setCandidateConfidenceFilter(['high', 'review', 'low']);
    svg.querySelector<SVGPolygonElement>('[data-candidate-id]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const handle = svg.querySelector<SVGCircleElement>('[data-candidate-vertex="0"]')!;
    handle.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 10, clientY: 20 }));
    svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 60, clientY: 70 }));
    svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 60, clientY: 70 }));
    expect(editor.detectionCandidates[0]?.polygon[0]).toEqual([10, 10]); expect(editor.exportDocument().spaces).toHaveLength(0); editor.undo(); expect(editor.exportDocument().spaces).toHaveLength(0);
  });

  it('bulk-accepts only candidates allowed by the active confidence filter', async () => {
    const { editor } = createEditor(); const data = new Uint8ClampedArray(20 * 10 * 4); data.fill(255);
    for (let y = 2; y < 8; y += 1) for (let x = 2; x < 8; x += 1) data.set([90, 140, 100, 255], (y * 20 + x) * 4);
    for (let x = 11; x < 19; x += 1) data.set([90, 140, 100, 255], (5 * 20 + x) * 4);
    await editor.detectRegionsFromImageData({ width: 20, height: 10, data, colorSpace: 'srgb' } as ImageData, { colorTolerance: 2, minimumArea: 1, ignoreWhite: true });
    const total = editor.detectionCandidates.length; editor.setCandidateConfidenceFilter([]); editor.acceptAllCandidates(); expect(editor.exportDocument().spaces).toHaveLength(0); expect(editor.detectionCandidates).toHaveLength(total);
    const confidence = editor.detectionCandidates[0]!.confidence; const allowed = editor.detectionCandidates.filter((candidate) => candidate.confidence === confidence).length; editor.setCandidateConfidenceFilter([confidence]); editor.acceptAllCandidates();
    expect(editor.exportDocument().spaces).toHaveLength(allowed); expect(editor.detectionCandidates).toHaveLength(total - allowed);
  });

  it('maps a zoomed and panned sample click to the expected image pixel', async () => {
    const { editor, svg } = createEditor(); await editor.setBackground({ url: 'plan.jpg', width: 1000, height: 500 });
    const data = new Uint8ClampedArray(1000 * 500 * 4); for(let i=0;i<500000;i+=1)data.set([100,140,100,255],i*4); (editor as unknown as { backgrounds: Map<string, { imageData: ImageData }> }).backgrounds.get('north-l0')!.imageData = { width: 1000, height: 500, data, colorSpace: 'srgb' } as ImageData;
    svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -100, clientX: 260, clientY: 270 })); svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, altKey: true, clientX: 260, clientY: 270 })); svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 310, clientY: 270 })); svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 310, clientY: 270 }));
    const view = (editor as unknown as { view: { x: number; y: number; width: number; height: number } }).view, expected = [(view.x + .4 * view.width) * 10, (view.y + .4 * view.height) * 10];
    const completed = new Promise<Extract<Parameters<Parameters<typeof editor.onEvent>[0]>[0], { type: 'detection-completed' }>>((resolve) => editor.onEvent((event) => { if (event.type === 'detection-completed') resolve(event); }));
    await editor.startDetection({ mode: 'store', colorTolerance: 10, minimumRelativeArea: .001, maximumRelativeArea: .2, maximumAspectRatio: 8, minimumCompactness: .02, maximumColorVariance: 200, ignoreWhite: true }); svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 210, clientY: 220 }));
    expect((await completed).result.sample?.point).toEqual(expected);
  });

  it('keeps the sample marker and swatch, explains empty reliable results and supports resampling', async () => {
    const { editor, container, svg } = createEditor(); await editor.setBackground({ url: 'plan.jpg', width: 20, height: 20 }); const data = new Uint8ClampedArray(20 * 20 * 4); for (let i = 0; i < 400; i += 1) data.set([180, 160, 120, 255], i * 4); (editor as unknown as { backgrounds: Map<string, { imageData: ImageData }> }).backgrounds.get('north-l0')!.imageData = { width: 20, height: 20, data, colorSpace: 'srgb' } as ImageData;
    const completed = new Promise<void>((resolve) => editor.onEvent((event) => { if (event.type === 'detection-completed') resolve(); })); await editor.startDetection({ mode: 'store', colorTolerance: 10, automaticTolerance: false, minimumRelativeArea: .001, maximumRelativeArea: .2, maximumAspectRatio: 8, minimumCompactness: .02, maximumColorVariance: 200, ignoreWhite: true }); expect(svg.classList.contains('is-sampling')).toBe(true); expect(svg.textContent).toContain('Örnek mağazanın boş dolgu alanına tıklayın'); clickPlan(svg, 50, 50); await completed;
    expect(svg.querySelector('.wayfinder-editor__sample-marker')).not.toBeNull(); expect(container.querySelector('.wayfinder-editor__swatch')).not.toBeNull(); expect(container.textContent).toContain('Güvenilir mağaza alanı bulunamadı'); expect(svg.querySelectorAll('.wayfinder-editor__candidate')).toHaveLength(0);
    expect(container.querySelector<HTMLInputElement>('[data-confidence-filter="high"]')?.checked).toBe(true); expect(container.querySelector<HTMLInputElement>('[data-confidence-filter="review"]')?.checked).toBe(false); expect(container.querySelector<HTMLInputElement>('[data-confidence-filter="low"]')?.checked).toBe(false);
    container.querySelector<HTMLButtonElement>('[data-action="repeat-sample"]')!.click(); expect(svg.classList.contains('is-sampling')).toBe(true); expect(svg.querySelector('.wayfinder-editor__sample-marker')).toBeNull();
  });

  it('routes grayscale plans to line detection without requesting a color sample', async () => {
    const {editor,svg}=createEditor(); await editor.setBackground({url:'gray.png',width:80,height:60}); const data=new Uint8ClampedArray(80*60*4); for(let y=0;y<60;y+=1)for(let x=0;x<80;x+=1){const dark=x===10||x===70||y===10||y===50,i=(y*80+x)*4;data.set(dark?[10,10,10,255]:[250,250,250,255],i);} const record=(editor as unknown as {backgrounds:Map<string,{imageData:ImageData;analysis:{kind:'grayscale-line';colorDiversity:number;averageChroma:number;grayscaleRatio:number}}>}).backgrounds.get('north-l0')!; record.imageData={width:80,height:60,data,colorSpace:'srgb'} as ImageData; record.analysis={kind:'grayscale-line',colorDiversity:.01,averageChroma:0,grayscaleRatio:1};
    const result=await editor.startDetection({mode:'store',detectorPreference:'auto',colorTolerance:10,minimumRelativeArea:.01,maximumRelativeArea:.5,maximumAspectRatio:8,minimumCompactness:.02,maximumColorVariance:200,ignoreWhite:true}); expect(result).toBeNull(); expect(svg.classList.contains('is-sampling')).toBe(true); expect(svg.textContent).toContain('Bulmak istediğiniz mağazanın boş iç kısmına tıklayın'); expect(editor.exportDocument().spaces).toHaveLength(0);
  });

  it('maps a zoomed seed to image pixels, renders marker and candidate, and supports reselection',async()=>{const {editor,container,svg}=createEditor();await editor.setBackground({url:'gray.png',width:1000,height:500});const data=new Uint8ClampedArray(1000*500*4);for(let y=0;y<500;y+=1)for(let x=0;x<1000;x+=1){const wall=x===100||x===900||y===50||y===450,i=(y*1000+x)*4;data.set(wall?[10,10,10,255]:[250,250,250,255],i);}const record=(editor as unknown as {backgrounds:Map<string,{imageData:ImageData;analysis:{kind:'grayscale-line';colorDiversity:number;averageChroma:number;grayscaleRatio:number}}>}).backgrounds.get('north-l0')!;record.imageData={width:1000,height:500,data,colorSpace:'srgb'} as ImageData;record.analysis={kind:'grayscale-line',colorDiversity:.01,averageChroma:0,grayscaleRatio:1};svg.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:-100,clientX:260,clientY:270}));const completed=new Promise<void>((resolve)=>editor.onEvent((event)=>{if(event.type==='detection-completed')resolve();}));await editor.startDetection({mode:'store',detectorPreference:'auto',colorTolerance:10,minimumRelativeArea:.01,maximumRelativeArea:.9,maximumAspectRatio:8,minimumCompactness:.02,maximumColorVariance:200,ignoreWhite:true});svg.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0,clientX:260,clientY:270}));await completed;expect(svg.querySelector('.wayfinder-editor__sample-marker')).not.toBeNull();expect(svg.querySelector('.wayfinder-editor__candidate')).not.toBeNull();expect(container.textContent).toContain('Piksel: 500.0, 250.0');expect(editor.exportDocument().spaces).toHaveLength(0);container.querySelector<HTMLButtonElement>('[data-action="repeat-line-seed"]')!.click();expect(svg.classList.contains('is-sampling')).toBe(true);expect(svg.querySelector('.wayfinder-editor__sample-marker')).toBeNull();});

  it('downgrades colliding seeds and keeps separation-line history outside MapDocument',async()=>{const {editor,container,svg}=createEditor();await editor.setBackground({url:'gray.png',width:100,height:100});const data=new Uint8ClampedArray(100*100*4);for(let y=0;y<100;y++)for(let x=0;x<100;x++){const wall=x===10||x===90||y===10||y===90,i=(y*100+x)*4;data.set(wall?[10,10,10,255]:[250,250,250,255],i);}const record=(editor as unknown as {backgrounds:Map<string,{imageData:ImageData;analysis:{kind:'grayscale-line';colorDiversity:number;averageChroma:number;grayscaleRatio:number}}>}).backgrounds.get('north-l0')!;record.imageData={width:100,height:100,data,colorSpace:'srgb'} as ImageData;record.analysis={kind:'grayscale-line',colorDiversity:.01,averageChroma:0,grayscaleRatio:1};const request={mode:'store',detectorPreference:'auto',colorTolerance:10,minimumRelativeArea:.01,maximumRelativeArea:.9,maximumAspectRatio:8,minimumCompactness:.02,maximumColorVariance:200,ignoreWhite:true}as const;let completed=new Promise<void>(resolve=>editor.onEvent(event=>{if(event.type==='detection-completed')resolve();}));await editor.startDetection(request);clickPlan(svg,30,50);await completed;editor.startLineSeedSelection(request);completed=new Promise<void>(resolve=>editor.onEvent(event=>{if(event.type==='detection-completed')resolve();}));clickPlan(svg,70,50);await completed;expect(editor.detectionCandidates[0]?.confidence).toBe('review');expect(editor.detectionCandidates[0]?.rejectionReasons).toContain('Bu alan başka bir seçimle birleşiyor; açık cephe veya eksik sınır olabilir.');expect(container.querySelector('[data-action="accept-separation-suggestion"]')).not.toBeNull();editor.setTool('separation-line');svg.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true,button:0,clientX:260,clientY:70}));svg.dispatchEvent(new MouseEvent('pointermove',{bubbles:true,clientX:260,clientY:470,shiftKey:true}));svg.dispatchEvent(new MouseEvent('pointerup',{bubbles:true,clientX:260,clientY:470,shiftKey:true}));expect(editor.exportSessionMetadata().separationLines).toHaveLength(1);expect(editor.exportSessionMetadata().separationLines[0]?.start[0]).toBe(editor.exportSessionMetadata().separationLines[0]?.end[0]);expect(editor.exportDocument().spaces).toHaveLength(0);editor.undo();expect(editor.exportSessionMetadata().separationLines).toHaveLength(0);editor.redo();expect(editor.exportSessionMetadata().separationLines).toHaveLength(1);});

  it('draws rectangles, Shift-squares and polygonal ellipses with pointer capture', () => {
    const { editor, svg } = createEditor(); const capture = vi.fn(), release = vi.fn(); Object.assign(svg, { setPointerCapture: capture, releasePointerCapture: release });
    editor.setTool('rectangle'); svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 60, clientY: 70 })); svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 160, clientY: 120, shiftKey: true })); svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 160, clientY: 120, shiftKey: true }));
    const square = editor.exportDocument().spaces[0]!.polygon; expect(Math.abs(square[1]![0] - square[0]![0])).toBe(Math.abs(square[2]![1] - square[1]![1])); expect(capture).toHaveBeenCalled(); expect(release).toHaveBeenCalled();
    editor.setTool('ellipse'); svg.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 200, clientY: 200 })); svg.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, button: 0, clientX: 300, clientY: 260 })); svg.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 300, clientY: 260 })); expect(editor.exportDocument().spaces[1]!.polygon).toHaveLength(16); editor.undo(); expect(editor.exportDocument().spaces).toHaveLength(1);
  });

  it('revokes owned object URLs and destroy is idempotent', async () => {
    const createObjectURL = vi.fn(() => 'blob:floor-plan');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectURL });
    const OriginalImage = globalThis.Image;
    class FakeImage {
      naturalWidth = 800; naturalHeight = 400; onload: (() => void) | null = null; onerror: (() => void) | null = null;
      set src(_value: string) { queueMicrotask(() => this.onload?.()); }
    }
    Object.defineProperty(globalThis, 'Image', { configurable: true, value: FakeImage });
    const { editor, container } = createEditor();
    await editor.setBackground(new File(['svg'], 'floor.svg', { type: 'image/svg+xml' }));
    editor.destroy(); editor.destroy();
    Object.defineProperty(globalThis, 'Image', { configurable: true, value: OriginalImage });
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledOnce();
    expect(container.children).toHaveLength(0);
    expect(() => editor.exportDocument()).toThrow('destroyed');
  });
});
