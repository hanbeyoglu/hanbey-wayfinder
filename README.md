# @hanbey/wayfinder

CMS sistemlerine gömülebilen, framework bağımsız Three.js indoor mapping çekirdeği. Bu ilk sürüm tek bir `MapDocument` yükler; kat, kategori filtresi, alan seçimi, mağaza bulma ve kamera odağı sağlar.

## Başlangıç

```bash
npm install
npm run dev
```

Paket tüketicisi `three` bağımlılığını sağlamalıdır:

```bash
npm install @hanbey/wayfinder three
```

```ts
import { WayfinderMap } from '@hanbey/wayfinder';
import '@hanbey/wayfinder/style.css';

const map = new WayfinderMap(document.querySelector('#map')!);
map.onEvent(console.log);
map.load(mapDocument);
map.setFloor('ground-floor');
map.setFilter({ categoryIds: ['fashion'] });
map.showStore('store-42');

// Uygulama ayrılırken:
map.destroy();
```

Kapsayıcıya açık bir yükseklik verilmelidir. Koordinatlar yerel metre cinsindedir; enlem/boylam değildir.

## Map Editor

Editor ayrı girişten yüklenir ve Three.js'i kendi paketine katmaz:

```ts
import { WayfinderEditor } from '@hanbey/wayfinder/editor';
import '@hanbey/wayfinder/editor/style.css';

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

## Komutlar

- `npm run typecheck`: TypeScript doğrulaması
- `npm test`: birim testleri
- `npm run build`: tip bildirimleri ve production paketi
- `npm run dev`: responsive demo

## Public API

`load`, `setFloor`, `setFilter`, `clearFilter`, `showStore`, `showSpace`, `clearSelection`, `resetCamera`, `onEvent` ve idempotent `destroy`.

`onEvent` abonelikten çıkmak için bir fonksiyon döndürür. Bilinmeyen kat, alan veya mağaza kimliği ile uyumsuz belge sürümü açık bir hata üretir.

Editor public API: `load`, `setFloor`, `setBackground`, `startPolygon`, `finishPolygon`, `cancelDrawing`, `selectSpace`, `updateSpace`, `deleteSpace`, `undo`, `redo`, `exportDocument`, `exportSessionMetadata`, `setTextRecognitionProvider`, `recognizeText`, `setDetectedTexts`, `addManualText`, `updateDetectedText`, `removeDetectedText`, `matchTexts`, `acceptSemanticSuggestion`, `rejectSemanticSuggestion`, `onEvent` ve idempotent `destroy`.
