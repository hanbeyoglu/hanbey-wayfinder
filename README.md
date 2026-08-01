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

## Komutlar

- `npm run typecheck`: TypeScript doğrulaması
- `npm test`: birim testleri
- `npm run build`: tip bildirimleri ve production paketi
- `npm run dev`: responsive demo

## Public API

`load`, `setFloor`, `setFilter`, `clearFilter`, `showStore`, `showSpace`, `clearSelection`, `resetCamera`, `onEvent` ve idempotent `destroy`.

`onEvent` abonelikten çıkmak için bir fonksiyon döndürür. Bilinmeyen kat, alan veya mağaza kimliği ile uyumsuz belge sürümü açık bir hata üretir.
