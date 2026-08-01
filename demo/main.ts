import { WayfinderMap } from '../src';
import { sampleMap } from './data';
import './style.css';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="shell">
    <header class="topbar">
      <a class="brand" href="#" aria-label="Hanbey Wayfinder ana sayfa"><span class="brand-mark">H</span><span>hanbey<br><b>wayfinder</b></span></a>
      <div class="topbar-actions"><a class="editor-link" href="/editor.html">Map Editor</a><div class="status"><span></span> SDK prototype · v0.1</div></div>
    </header>
    <section class="intro">
      <div><p class="eyebrow">ATLAS CAMPUS · INDOOR MAP</p><h1>Find your way,<br><em>beautifully.</em></h1></div>
      <p class="lede">Framework bağımsız, gerçek zamanlı 3D iç mekân deneyimi. Haritayı sürükleyin, katları ve kategorileri keşfedin.</p>
    </section>
    <section class="workspace">
      <aside class="controls-panel">
        <div class="control-group"><label for="floor">Kat</label><select id="floor"></select></div>
        <div class="control-group"><span class="label">Kategoriler</span><div id="categories" class="chips"></div></div>
        <div class="actions"><button id="show-store" class="primary">Ember'a odaklan <span>→</span></button><button id="reset" class="secondary">Görünümü sıfırla</button></div>
        <div class="selection"><span>Seçili mağaza</span><strong id="selected">Henüz seçim yok</strong><small>Haritadaki bir alana dokunun</small></div>
      </aside>
      <div class="map-wrap"><div id="map" aria-label="Etkileşimli 3D AVM haritası"></div><div class="map-hint"><span>↔</span> Döndür · taşı · yakınlaştır</div></div>
    </section>
  </main>`;

const map = new WayfinderMap(document.querySelector('#map')!);
const floorSelect = document.querySelector<HTMLSelectElement>('#floor')!;
const categories = document.querySelector<HTMLDivElement>('#categories')!;
const selected = document.querySelector<HTMLElement>('#selected')!;

sampleMap.floors.forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));
sampleMap.categories.forEach((category) => {
  const button = document.createElement('button');
  button.className = 'chip is-active';
  button.dataset.categoryId = category.id;
  button.innerHTML = `<i style="--color:${category.color}"></i>${category.label}`;
  button.addEventListener('click', () => {
    button.classList.toggle('is-active');
    const active = [...categories.querySelectorAll<HTMLButtonElement>('.chip.is-active')].map((item) => item.dataset.categoryId!);
    active.length === sampleMap.categories.length ? map.clearFilter() : map.setFilter({ categoryIds: active });
  });
  categories.append(button);
});
floorSelect.addEventListener('change', () => map.setFloor(floorSelect.value));
document.querySelector('#show-store')!.addEventListener('click', () => map.showStore('store-ember'));
document.querySelector('#reset')!.addEventListener('click', () => { map.clearSelection(); map.clearFilter(); document.querySelectorAll('.chip').forEach((chip) => chip.classList.add('is-active')); map.resetCamera(); });
map.onEvent((event) => {
  if (event.type === 'selection-changed') selected.textContent = event.storeId ?? 'Henüz seçim yok';
  if (event.type === 'floor-changed') floorSelect.value = event.floorId;
});
map.load(sampleMap);

window.addEventListener('beforeunload', () => map.destroy(), { once: true });
