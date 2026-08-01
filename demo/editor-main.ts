import { WayfinderMap } from '../src';
import { createEmptyMapDocument, WayfinderEditor } from '../src/editor';
import { sampleMap } from './data';
import '../src/style.css';
import '../src/editor/style.css';
import './editor-style.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="editor-demo">
    <header class="editor-demo__header">
      <div><a href="/" aria-label="3D SDK demosuna dön">← 3D SDK</a><p>HANBEY WAYFINDER</p><h1>Harita Editörü <em>MVP</em></h1></div>
      <p>Kat planını yükleyin, mağaza alanlarını çizin veya renklerden öneriler üretin.</p>
    </header>
    <section class="editor-demo__start"><strong>Nasıl başlamak istersiniz?</strong><button id="new-map">Yeni harita oluştur</button><button id="demo-map">Demo haritasını aç</button></section>
    <section class="editor-demo__controls" aria-label="Floor plan controls">
      <label>Kat <select id="editor-floor"></select></label>
      <label class="file-button">PNG, JPEG veya SVG plan yükle<input id="background-file" type="file" accept="image/png,image/jpeg,image/svg+xml"></label>
      <label>Algılama türü <select id="detection-mode"><option value="store">Mağaza / bağımsız bölüm</option><option value="service">Servis / teknik alan</option><option value="general">Genel renk bölgesi</option></select></label><label>Yöntem <select id="detector-preference"><option value="auto">Otomatik</option><option value="color">Renk alanları</option><option value="line">Çizgi sınırları</option></select></label><fieldset id="line-scope"><legend>Çizgi sınırı araması</legend><label><input type="radio" name="line-scope" value="seed" checked> Bir mağaza seç</label><label><input type="radio" name="line-scope" value="all"> Tüm planı tara</label></fieldset><button id="detect">Algılamayı başlat</button><label>Tolerans <input id="tolerance" type="number" value="24" min="0" max="255"></label><label><input id="automatic-tolerance" type="checkbox" checked> Otomatik tolerans</label>
      <button id="calibrate">Ölçek tanımla</button><span id="editor-status" role="status">Yeni boş harita hazır</span>
    </section>
    <section class="editor-demo__grid">
      <div id="editor"></div>
      <aside class="preview-panel"><div><p>CANLI ÇIKTI</p><h2>3D önizleme</h2></div><div id="preview" aria-label="Canlı 3D harita önizlemesi"></div><p id="preview-status">Yalnız editördeki mevcut alanlar gösterilir.</p></aside>
    </section>
  </main>`;

const editor = new WayfinderEditor(document.querySelector('#editor')!);
const floorSelect = document.querySelector<HTMLSelectElement>('#editor-floor')!;
const status = document.querySelector<HTMLElement>('#editor-status')!;
const previewStatus = document.querySelector<HTMLElement>('#preview-status')!;
let preview: WayfinderMap | null = null;

const starterBackground = { name: 'Örnek kat planı', width: 1200, height: 760, mimeType: 'image/svg+xml', url: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760"><rect width="1200" height="760" fill="#f9f7f0"/><path d="M55 55H1145V705H55zM400 55v650M780 55v650M55 380h1090" fill="none" stroke="#bac2b8" stroke-width="14"/></svg>')}` };

function loadFlow(document: typeof sampleMap): void {
  editor.load(document); floorSelect.replaceChildren(); document.floors.forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));
  preview?.load(editor.exportDocument()); status.textContent = document.spaces.length ? `${document.spaces.length} demo alanı yüklendi` : 'Yeni boş harita hazır';
}

const emptyMap = createEmptyMapDocument('new-map', 'new-venue');
editor.load(emptyMap); emptyMap.floors.forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));

try {
  preview = new WayfinderMap(document.querySelector('#preview')!);
  preview.load(editor.exportDocument());
} catch (error) {
  previewStatus.textContent = `3D preview unavailable: ${error instanceof Error ? error.message : 'WebGL error'}`;
}

floorSelect.addEventListener('change', () => {
  editor.setFloor(floorSelect.value);
  preview?.setFloor(floorSelect.value);
});

document.querySelector('#new-map')!.addEventListener('click', () => loadFlow(createEmptyMapDocument('new-map', 'new-venue') as typeof sampleMap));
document.querySelector('#demo-map')!.addEventListener('click', async () => { loadFlow(sampleMap); await editor.setBackground(starterBackground); });

document.querySelector<HTMLInputElement>('#background-file')!.addEventListener('change', async (event) => {
  const file = (event.currentTarget as HTMLInputElement).files?.[0];
  if (!file) return;
  try { const hasAreas = editor.exportDocument().spaces.some(({ floorId }) => floorId === floorSelect.value); const clear = hasAreas && window.confirm('Bu kattaki mevcut alanlar temizlensin mi?\n\nTamam: Alanları temizle ve planı değiştir\nİptal: Mevcut alanları koru'); await editor.setBackground(file, { spaces: clear ? 'clear' : 'keep' }); const analysis = editor.planAnalysis; status.textContent = analysis?.kind === 'grayscale-line' ? 'Bu plan siyah-beyaz çizim olarak algılandı. Çizgi sınırı yöntemi kullanılacak.' : `${file.name} yüklendi${clear ? ' · kattaki alanlar temizlendi' : ' · alanlar korundu'}`; }
  catch (error) { status.textContent = error instanceof Error ? error.message : 'Image could not be loaded'; }
});

document.querySelector('#detect')!.addEventListener('click', async () => { const mode = (document.querySelector('#detection-mode') as HTMLSelectElement).value as 'store' | 'service' | 'general', detectorPreference = (document.querySelector('#detector-preference') as HTMLSelectElement).value as 'auto'|'color'|'line', line = detectorPreference === 'line' || detectorPreference === 'auto' && editor.planAnalysis?.kind === 'grayscale-line', scope=document.querySelector<HTMLInputElement>('input[name="line-scope"]:checked')!.value; status.textContent = line&&scope==='seed'?'Plan üzerinde bulmak istediğiniz mağazanın içine tıklayın':line ? 'Çizgi sınırları ve kapalı alanlar analiz ediliyor…' : mode === 'general' ? 'Renk bölgeleri aranıyor…' : 'Plan üzerinde örnek mağazanın boş dolgu alanına tıklayın'; try { const request={ mode, detectorPreference, colorTolerance: Number((document.querySelector('#tolerance') as HTMLInputElement).value), automaticTolerance: (document.querySelector('#automatic-tolerance') as HTMLInputElement).checked, minimumRelativeArea: mode === 'store' ? .0006 : .00015, maximumRelativeArea: mode === 'store' ? .12 : .05, maximumAspectRatio: mode === 'store' ? 8 : 14, minimumCompactness: mode === 'store' ? .035 : .015, maximumColorVariance: mode === 'store' ? 220 : 400, ignoreWhite: true } as const; const result=line&&scope==='all'?await editor.scanEntirePlan(request):await editor.startDetection(request); if (result) status.textContent = `${result.rawComponentCount} ham bileşenden ${result.candidates.length} aday üretildi`; } catch (error) { status.textContent = error instanceof Error ? error.message : 'Algılama başarısız'; } });
document.querySelector('#calibrate')!.addEventListener('click', () => { const meters = Number(window.prompt('Seçeceğiniz iki nokta arasındaki gerçek mesafe kaç metre?', '10')); if (meters > 0) { editor.startScaleCalibration(meters); status.textContent = 'Plan üzerinde iki nokta seçin'; } });

editor.onEvent((event) => {
  if (event.type === 'document-changed') {
    preview?.load(event.document);
    if (editor.exportDocument().floors.some(({ id }) => id === floorSelect.value)) preview?.setFloor(floorSelect.value);
    status.textContent = `${event.document.spaces.length} areas · changes not saved`;
  }
  if (event.type === 'floor-changed') floorSelect.value = event.floorId;
  if (event.type === 'detection-completed') { const counts = event.result.candidates.reduce((sum, candidate) => ({ ...sum, [candidate.confidence]: sum[candidate.confidence] + 1 }), { high: 0, review: 0, low: 0 }); status.textContent = `${counts.high} doğrudan incelenecek aday · ${counts.review} ek kontrol adayı · düşük güvenliler gizli · ${event.result.selectionReason}`; }
});

window.addEventListener('beforeunload', () => { editor.destroy(); preview?.destroy(); }, { once: true });
