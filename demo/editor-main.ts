import { WayfinderMap } from '../src';
import type { PartialArchitecturalViewOptions } from '../src/architectural-view-options';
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
      <aside class="preview-panel">
        <div class="preview-panel__head">
          <div>
            <p>CANLI ÇIKTI</p>
            <h2>3D önizleme</h2>
          </div>
          <div class="preview-panel__actions">
            <button type="button" id="preview-settings" class="preview-icon-btn" aria-expanded="false" aria-controls="preview-view-pop" title="Önizleme görünümü">⚙</button>
            <button type="button" id="preview-expand" class="preview-icon-btn" title="Büyüt">⛶</button>
          </div>
        </div>
        <div id="preview-view-pop" class="preview-view-pop" hidden>
          <label>Duvar görünümü
            <select id="pv-walls">
              <option value="full">Tam</option>
              <option value="low">Alçak</option>
              <option value="hidden">Gizli</option>
            </select>
          </label>
          <label title="Üst yüzey gizli — mağazanın içi görünür">Üst yüzey
            <select id="pv-roofs">
              <option value="hidden">Gizli</option>
              <option value="transparent">Yarı saydam</option>
              <option value="solid">Kapalı — mağaza renginde</option>
            </select>
          </label>
          <label>Etiketler
            <select id="pv-labels">
              <option value="adaptive">Uyarlanabilir</option>
              <option value="all">Tümü</option>
              <option value="selected-only">Seçili</option>
              <option value="hidden">Gizli</option>
            </select>
          </label>
          <label title="Katın çevresindeki yükseltilmiş sınırı gösterir.">Kat dış duvarı
            <select id="pv-border">
              <option value="on">Açık</option>
              <option value="off">Kapalı</option>
            </select>
          </label>
          <label>Gölgeler
            <select id="pv-shadows">
              <option value="on">Açık</option>
              <option value="off">Kapalı</option>
            </select>
          </label>
          <label>Rota animasyonu
            <select id="pv-route-anim">
              <option value="guided">Yönlendirmeli</option>
              <option value="calm">Sakin</option>
              <option value="dynamic">Dinamik</option>
              <option value="accessible">Erişilebilir</option>
              <option value="none">Animasyonsuz</option>
            </select>
          </label>
          <button type="button" id="pv-reset-camera" class="preview-reset-btn">Görünümü sıfırla</button>
        </div>
        <div id="preview" aria-label="Canlı 3D harita önizlemesi"></div>
        <p id="preview-status">Yalnız editördeki mevcut alanlar gösterilir.</p>
      </aside>
    </section>
    <dialog id="preview-modal" class="preview-modal">
      <div class="preview-modal__bar">
        <strong>3D önizleme</strong>
        <button type="button" id="preview-modal-close">Küçült</button>
      </div>
      <div id="preview-modal-host"></div>
    </dialog>
  </main>`;

const editor = new WayfinderEditor(document.querySelector('#editor')!, {
  previewViewOptions: {
    roofs: { mode: 'hidden' },
    units: { wallsVisible: true, wallHeight: 1, wallThickness: 0.14 },
    labels: { mode: 'adaptive', maxVisible: 10 },
    floorPlate: { borderVisible: true },
    shadows: { enabled: true }
  }
});
const floorSelect = document.querySelector<HTMLSelectElement>('#editor-floor')!;
const status = document.querySelector<HTMLElement>('#editor-status')!;
const previewStatus = document.querySelector<HTMLElement>('#preview-status')!;
const previewHost = document.querySelector<HTMLDivElement>('#preview')!;
const modal = document.querySelector<HTMLDialogElement>('#preview-modal')!;
const modalHost = document.querySelector<HTMLDivElement>('#preview-modal-host')!;
const viewPop = document.querySelector<HTMLDivElement>('#preview-view-pop')!;
const settingsBtn = document.querySelector<HTMLButtonElement>('#preview-settings')!;

let preview: WayfinderMap | null = null;
let expanded = false;

const starterBackground = { name: 'Örnek kat planı', width: 1200, height: 760, mimeType: 'image/svg+xml', url: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760"><rect width="1200" height="760" fill="#f9f7f0"/><path d="M55 55H1145V705H55zM400 55v650M780 55v650M55 380h1090" fill="none" stroke="#bac2b8" stroke-width="14"/></svg>')}` };

function syncPreviewControls(): void {
  const view = editor.getPreviewViewOptions();
  (document.querySelector('#pv-walls') as HTMLSelectElement).value = preview?.getWallMode() ?? 'full';
  (document.querySelector('#pv-roofs') as HTMLSelectElement).value = view.roofs.mode;
  (document.querySelector('#pv-labels') as HTMLSelectElement).value = view.labels.mode;
  (document.querySelector('#pv-border') as HTMLSelectElement).value = view.floorPlate.borderVisible ? 'on' : 'off';
  (document.querySelector('#pv-shadows') as HTMLSelectElement).value = view.shadows.enabled ? 'on' : 'off';
}

function applyPreviewView(partial: PartialArchitecturalViewOptions): void {
  editor.setPreviewViewOptions(partial);
}

function reloadPreview(preserveCamera: boolean): void {
  if (!preview) return;
  const mapDocument = editor.exportDocument();
  preview.load(mapDocument, { preserveCamera });
  const view = editor.getPreviewViewOptions();
  preview.setViewOptions(view);
  const wallMode = (document.querySelector('#pv-walls') as HTMLSelectElement).value as 'full' | 'low' | 'hidden';
  preview.setWallMode(wallMode);
  if (mapDocument.floors.some(({ id }) => id === floorSelect.value)) {
    preview.setFloor(floorSelect.value, { animate: false });
  }
  syncPreviewControls();
}

function loadFlow(mapDocument: typeof sampleMap): void {
  editor.load(mapDocument);
  floorSelect.replaceChildren();
  mapDocument.floors.forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));
  reloadPreview(false);
  status.textContent = mapDocument.spaces.length ? `${mapDocument.spaces.length} demo alanı yüklendi` : 'Yeni boş harita hazır';
}

const emptyMap = createEmptyMapDocument('new-map', 'new-venue');
editor.load(emptyMap);
emptyMap.floors.forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));

try {
  preview = new WayfinderMap(previewHost, {
    tenantTheme: editor.getPreviewViewOptions(),
    viewOptions: editor.getPreviewViewOptions()
  });
  reloadPreview(false);
} catch (error) {
  previewStatus.textContent = `3D preview unavailable: ${error instanceof Error ? error.message : 'WebGL error'}`;
}

floorSelect.addEventListener('change', () => {
  editor.setFloor(floorSelect.value);
  preview?.setFloor(floorSelect.value, { animate: false });
  syncPreviewControls();
});

document.querySelector('#new-map')!.addEventListener('click', () => loadFlow(createEmptyMapDocument('new-map', 'new-venue') as typeof sampleMap));
document.querySelector('#demo-map')!.addEventListener('click', async () => {
  loadFlow(sampleMap);
  await editor.setBackground(starterBackground);
});

document.querySelector<HTMLInputElement>('#background-file')!.addEventListener('change', async (event) => {
  const file = (event.currentTarget as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const hasAreas = editor.exportDocument().spaces.some(({ floorId }) => floorId === floorSelect.value);
    const clear = hasAreas && window.confirm('Bu kattaki mevcut alanlar temizlensin mi?\n\nTamam: Alanları temizle ve planı değiştir\nİptal: Mevcut alanları koru');
    await editor.setBackground(file, { spaces: clear ? 'clear' : 'keep' });
    const analysis = editor.planAnalysis;
    status.textContent = analysis?.kind === 'grayscale-line'
      ? 'Bu plan siyah-beyaz çizim olarak algılandı. Çizgi sınırı yöntemi kullanılacak.'
      : `${file.name} yüklendi${clear ? ' · kattaki alanlar temizlendi' : ' · alanlar korundu'}`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Image could not be loaded';
  }
});

document.querySelector('#detect')!.addEventListener('click', async () => {
  const mode = (document.querySelector('#detection-mode') as HTMLSelectElement).value as 'store' | 'service' | 'general';
  const detectorPreference = (document.querySelector('#detector-preference') as HTMLSelectElement).value as 'auto' | 'color' | 'line';
  const line = detectorPreference === 'line' || detectorPreference === 'auto' && editor.planAnalysis?.kind === 'grayscale-line';
  const scope = document.querySelector<HTMLInputElement>('input[name="line-scope"]:checked')!.value;
  status.textContent = line && scope === 'seed'
    ? 'Plan üzerinde bulmak istediğiniz mağazanın içine tıklayın'
    : line ? 'Çizgi sınırları ve kapalı alanlar analiz ediliyor…' : mode === 'general' ? 'Renk bölgeleri aranıyor…' : 'Plan üzerinde örnek mağazanın boş dolgu alanına tıklayın';
  try {
    const request = {
      mode,
      detectorPreference,
      colorTolerance: Number((document.querySelector('#tolerance') as HTMLInputElement).value),
      automaticTolerance: (document.querySelector('#automatic-tolerance') as HTMLInputElement).checked,
      minimumRelativeArea: mode === 'store' ? .0006 : .00015,
      maximumRelativeArea: mode === 'store' ? .12 : .05,
      maximumAspectRatio: mode === 'store' ? 8 : 14,
      minimumCompactness: mode === 'store' ? .035 : .015,
      maximumColorVariance: mode === 'store' ? 220 : 400,
      ignoreWhite: true
    } as const;
    const result = line && scope === 'all' ? await editor.scanEntirePlan(request) : await editor.startDetection(request);
    if (result) status.textContent = `${result.rawComponentCount} ham bileşenden ${result.candidates.length} aday üretildi`;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Algılama başarısız';
  }
});

document.querySelector('#calibrate')!.addEventListener('click', () => {
  const meters = Number(window.prompt('Seçeceğiniz iki nokta arasındaki gerçek mesafe kaç metre?', '10'));
  if (meters > 0) {
    editor.startScaleCalibration(meters);
    status.textContent = 'Plan üzerinde iki nokta seçin';
  }
});

settingsBtn.addEventListener('click', () => {
  const open = viewPop.hasAttribute('hidden');
  viewPop.toggleAttribute('hidden', !open);
  settingsBtn.setAttribute('aria-expanded', String(open));
});

document.querySelector('#pv-walls')!.addEventListener('change', (event) => {
  const mode = (event.target as HTMLSelectElement).value as 'full' | 'low' | 'hidden';
  preview?.setWallMode(mode);
  applyPreviewView({ units: { wallsVisible: mode !== 'hidden' } });
});
document.querySelector('#pv-roofs')!.addEventListener('change', (event) => {
  const mode = (event.target as HTMLSelectElement).value as 'hidden' | 'transparent' | 'solid';
  applyPreviewView({ roofs: { mode } });
  preview?.setRoofMode(mode);
});
document.querySelector('#pv-labels')!.addEventListener('change', (event) => {
  const mode = (event.target as HTMLSelectElement).value as 'adaptive' | 'all' | 'selected-only' | 'hidden';
  applyPreviewView({ labels: { mode } });
  preview?.setLabelMode(mode);
});
document.querySelector('#pv-border')!.addEventListener('change', (event) => {
  const on = (event.target as HTMLSelectElement).value === 'on';
  applyPreviewView({ floorPlate: { borderVisible: on } });
  preview?.setViewOptions({ floorPlate: { borderVisible: on } });
});
document.querySelector('#pv-shadows')!.addEventListener('change', (event) => {
  const on = (event.target as HTMLSelectElement).value === 'on';
  applyPreviewView({ shadows: { enabled: on } });
  preview?.setViewOptions({ shadows: { enabled: on } });
});
document.querySelector('#pv-route-anim')!.addEventListener('change', (event) => {
  const id = (event.target as HTMLSelectElement).value as 'calm' | 'guided' | 'dynamic' | 'accessible' | 'none';
  preview?.applyRouteAnimationPreset(id);
  applyPreviewView({ route: { animation: preview?.getRouteAnimation() } });
});
document.querySelector('#pv-reset-camera')!.addEventListener('click', () => preview?.resetCamera());

document.querySelector('#preview-expand')!.addEventListener('click', () => {
  if (!preview) return;
  expanded = true;
  modalHost.append(previewHost);
  modal.showModal();
  previewHost.style.minHeight = '70vh';
  window.dispatchEvent(new Event('resize'));
});
document.querySelector('#preview-modal-close')!.addEventListener('click', () => modal.close());
modal.addEventListener('close', () => {
  if (!expanded) return;
  expanded = false;
  document.querySelector('.preview-panel')!.insertBefore(previewHost, previewStatus);
  previewHost.style.minHeight = '';
  window.dispatchEvent(new Event('resize'));
});

editor.onEvent((event) => {
  if (event.type === 'document-changed') {
    reloadPreview(true);
    status.textContent = `${event.document.spaces.length} areas · changes not saved`;
  }
  if (event.type === 'floor-changed') {
    floorSelect.value = event.floorId;
    preview?.setFloor(event.floorId, { animate: false });
  }
  if (event.type === 'view-options-changed') {
    preview?.setViewOptions(event.viewOptions);
    syncPreviewControls();
  }
  if (event.type === 'detection-completed') {
    const counts = event.result.candidates.reduce((sum, candidate) => ({
      ...sum,
      [candidate.confidence]: sum[candidate.confidence] + 1
    }), { high: 0, review: 0, low: 0 });
    status.textContent = `${counts.high} doğrudan incelenecek aday · ${counts.review} ek kontrol adayı · düşük güvenliler gizli · ${event.result.selectionReason}`;
  }
});

syncPreviewControls();

window.addEventListener('beforeunload', () => {
  editor.destroy();
  preview?.destroy();
}, { once: true });
