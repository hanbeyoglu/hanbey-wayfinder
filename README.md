# @hanbeyoglu/wayfinder

CMS sistemlerine gömülebilen, framework bağımsız Three.js indoor mapping çekirdeği. Bu ilk sürüm tek bir `MapDocument` yükler; kat, kategori filtresi, alan seçimi, mağaza bulma ve kamera odağı sağlar.

## Başlangıç

```bash
npm install
npm run dev
```

Paket tüketicisi `three` bağımlılığını sağlamalıdır:

```bash
npm install @hanbeyoglu/wayfinder three
```

```ts
import { WayfinderMap } from '@hanbeyoglu/wayfinder';
import '@hanbeyoglu/wayfinder/style.css';

const map = new WayfinderMap(document.querySelector('#map')!, {
  renderStyle: 'architectural',
  architectural: { unitWallHeight: 1.05 },
  enableShadows: true
});
map.onEvent(console.log);
map.load(mapDocument);
map.setFloor('ground-floor');
map.setFilter({ categoryIds: ['fashion'] });
map.showStore('store-42');

// Uygulama ayrılırken:
map.destroy();
```

V2 belgeler varsayılan olarak architectural renderer kullanır: her mağaza dolu iç zemin + hacimli nötr duvar grubu olarak çizilir; koridor yüzeyleri, kat plakası ve `MapWall` kayıtları ayrı katmanlardır. Üst yüzey (roof) varsayılan `hidden`dır. Görünüm tercihleri `ArchitecturalViewOptions` ile tenant/runtime düzeyinde JSON olarak saklanabilir ve `setViewOptions` / `applyViewPreset` ile belgeyi yeniden yüklemeden değişir. `legacy-blocks` açıkça seçilerek V1 blok görünümü korunabilir.

```ts
map.applyViewPreset('indoor');
map.setLabelMode('adaptive');
map.setWallMode('full');
map.setRoofMode('hidden');
map.setViewOptions({ floorPlate: { borderVisible: true }, shadows: { enabled: true } });
```
## V1, V2 ve migration

`normalizeMapDocument` V1/V2 kabul eder. `migrateMapDocumentV1ToV2` eski space polygonlarını `geometry.outer` alanına taşır, elevation ve `unitsPerMeter` değerlerini korur. V1 gerçek kat sınırı taşımadığı için görünür alan bounds’u etrafında deterministik bir fallback footprint üretir ve `generated-fallback-footprint` warning’i döndürür; bu veri gerçek koridor geometrisi değildir. Yeni editor belgeleri varsayılan olarak V2 export edilir.

V2’de `FloorGeometry` footprint ve galeri boşluklarını, `FloorSurface` yürünebilir/ortak/servis yüzeylerini, `MapWall` kata bağlı duvar çizgilerini taşır. Opsiyonel `routingGraph` ve `kiosks` koridor yönlendirme modelidir; editor graph UI’si henüz yoktur ancak bu alanlar import/export’ta korunur. CMS yayınlanan V2 belgeyi saklar; ayırma çizgileri, OCR ve algılama adayları yalnız `EditorSessionMetadata` içindedir.

Kapsayıcıya açık bir yükseklik verilmelidir. Koordinatlar yerel metre cinsindedir; enlem/boylam değildir.

## Map Editor

Editor ayrı girişten yüklenir ve Three.js'i kendi paketine katmaz:

```ts
import { WayfinderEditor } from '@hanbeyoglu/wayfinder/editor';
import '@hanbeyoglu/wayfinder/editor/style.css';

const editor = new WayfinderEditor(document.querySelector('#editor')!);
editor.load(mapDocument);
await editor.setBackground(file);
editor.startPolygon();
editor.onEvent((event) => {
  if (event.type === 'document-changed') preview.load(event.document);
});
```

PNG, JPEG ve SVG arka planları desteklenir. Planın en uzun doğal kenarı varsayılan olarak `100` plan birimine normalize edilir; SVG ekran boyutu kaydedilen koordinatları değiştirmez.

PNG/JPEG planlar yüklenirken renk çeşitliliği analiz edilir. Renkli dolgulu planlarda `ColorRegionDetector`, siyah-beyaz mimari çizimlerde adaptif duvar maskesi ve kapı kapatma denemeleri kullanan `LineBoundaryDetector` seçilir; kullanıcı yöntemi elle değiştirebilir. Öneriler onaylanana kadar belgeye veya 3D önizlemeye eklenmez. SVG otomatik alan algılama bu sürümde desteklenmez; SVG içindeki temel `<text>` öğeleri vektörel metin kaynağı olarak çıkarılabilir. Kat ölçeği iki plan noktası ve gerçek metre mesafesiyle `unitsPerMeter` olarak saklanabilir; alan yoksa eski belgeler plan birimleriyle çalışmaya devam eder.

### Semantik metin katmanı

Geometri dedektörleri alan sınırını bulur; metin katmanı alanın ne olduğunu yalnızca öneri olarak sunar. Sonuçlar kullanıcı onayına kadar `MapDocument`'e yazılmaz.

Desteklenen metin kaynakları:

- dış `TextRecognitionProvider` (isteğe bağlı; raster OCR pakete gömülü değildir)
- SVG içindeki temel vektörel `<text>` öğeleri (`source: vector`)
- toolbar’daki **Metin etiketi** aracı (`source: manual`)

OCR sağlayıcısı yoksa editorün diğer işlevleri aynen çalışır. Raster OCR self-hosted veya tenant tarafında `setTextRecognitionProvider` ile bağlanır; ana editor paketi belirli bir OCR kütüphanesine bağımlı değildir.

```ts
editor.setTextRecognitionProvider({
  async recognize({ imageData, planSize, floorId }) {
    // self-hosted / tenant OCR
    return [{ text: 'CAFE', boundingBox: { x: 10, y: 12, width: 8, height: 2 }, confidence: 0.9 }];
  }
});
await editor.recognizeText();
editor.matchTexts();
editor.acceptSemanticSuggestion(suggestionId);
```

Genel sözlük etiketleri (`MAĞAZA`, `WC`, …) yalnız `type` önerir; gerçek marka/isim metinleri `label` önerir. `DEPO` / `TEKNİK` / `COMMON-AREA` ziyaretçi mağaza listesine varsayılan olarak dahil edilmez. Onaylı semantik değişiklikler undo/redo ve 3D önizlemeye yansır.

## Dikey rota politikası

Katlar arası rota seçimi MapDocument'ten ayrı, serialize edilebilir bir route ayarıdır. Öncelik SDK varsayılanı → `tenantRoutingOptions` → instance `routingOptions` → route isteği şeklindedir.

```ts
const map = new WayfinderMap(element, {
  routingOptions: {
    vertical: { mode: 'elevator-or-escalator', selectionStrategy: 'lowest-total-cost' }
  }
});

map.setVerticalRoutingPolicy({ mode: 'elevator-only' });
map.routeFromKioskToStore('store-123', {
  verticalRouting: { mode: 'escalator-only' }
});
```

`getVerticalRoutingPolicy()` aktif instance ayarını, `getRouteAlternatives()` son hesaplamanın karşılaştırılan seçeneklerini döndürür. Katı modlarda uygun connector yoksa başka connector türüne gizli fallback yapılmaz. POI görünürlüğü routing uygunluğunu değiştirmez; operational state, public/service rolü ve policy belirleyicidir.

## Komutlar

- `npm run typecheck`: TypeScript doğrulaması
- `npm test`: birim testleri
- `npm run build`: tip bildirimleri ve production paketi
- `npm run dev`: responsive demo

## GitHub Packages

Paket `@hanbeyoglu/wayfinder` adıyla `https://npm.pkg.github.com` registry’sine yayımlanır. Yerel veya CMS projesi `.npmrc` dosyasında scope eşlemesi bulunmalıdır:

```ini
@hanbeyoglu:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

`NODE_AUTH_TOKEN` değerini repoya yazmayın. Yerel kurulumda GitHub Packages erişimi olan bir classic PAT ve `read:packages` gerekir. GitHub Actions’ta `GITHUB_TOKEN` kullanılabilir; CMS reposuna paketin ayarlarından **Manage Actions access → Read** izni verilmelidir. Docker build sırasında token’ı `ARG` veya `ENV` olarak katmana yazmayın; BuildKit secret ile geçici olarak verin.

Bir sürüm yayımlamak için package.json sürümünü güncelleyin, değişikliği push edin ve eşleşen `v<version>` etiketi gönderin. Örneğin `0.1.0` için `v0.1.0`; Actions build, typecheck ve test adımlarından sonra paketi yayımlar.

## Public API

`load`, `setFloor`, `setFilter`, `clearFilter`, `showStore`, `showSpace`, `clearSelection`, `resetCamera`, `onEvent` ve idempotent `destroy`.

`onEvent` abonelikten çıkmak için bir fonksiyon döndürür. Bilinmeyen kat, alan veya mağaza kimliği ile uyumsuz belge sürümü açık bir hata üretir.

Editor public API: `load`, `setFloor`, `setBackground`, `startPolygon`, `finishPolygon`, `cancelDrawing`, `selectSpace`, `updateSpace`, `deleteSpace`, `undo`, `redo`, `exportDocument`, `exportSessionMetadata`, `setTextRecognitionProvider`, `recognizeText`, `setDetectedTexts`, `addManualText`, `updateDetectedText`, `removeDetectedText`, `matchTexts`, `acceptSemanticSuggestion`, `rejectSemanticSuggestion`, `onEvent` ve idempotent `destroy`.

Semantik kat araçları aynı modülde `setDrawingRole`, `setLayerVisibility`, `setLayerLocked`, `setFloorFootprint`, `addSurface`, `addVoid` ve `addWall` API’leriyle sunulur.
