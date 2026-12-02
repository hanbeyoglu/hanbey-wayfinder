import {
  WayfinderMap,
  auditVerticalRoutingPolicies,
  formatRouteDistance,
  summarizeRouteInstructions,
} from '../src';
import { architecturalMap as sampleMap } from './data';
import { buildDemoAtriumOpenings, demoAtriumVoidSpecs } from './facility-openings';
import {
  buildJourneyStepCards,
  floorLabelTr,
  localizeVerticalTransferCue,
} from './route-journey-i18n';
import { bindViewPanelBehavior } from './view-panel-behavior';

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
        <div class="control-group"><label for="store-search">Hedef ara</label><input id="store-search" type="search" placeholder="Mağaza veya tesis…" list="store-options"><datalist id="store-options"></datalist></div>
        <div class="control-group vertical-route-control">
          <label for="vertical-routing-mode">Katlar arası ulaşım</label>
          <select id="vertical-routing-mode">
            <option value="automatic">Otomatik · En uygun</option>
            <option value="elevator-only">Yalnız asansör</option>
            <option value="escalator-only">Yalnız yürüyen merdiven</option>
            <option value="accessible">Erişilebilir rota</option>
          </select>
          <small id="vertical-routing-status" aria-live="polite"></small>
          <button type="button" id="recalculate-route" class="secondary" hidden>Rotayı yeniden hesapla</button>
        </div>
        <div class="selection"><span>Seçim</span><strong id="selected">Henüz seçim yok</strong><small id="selection-hint">Bir mağaza veya tesis seçerek kiosktan yol tarifi alın.</small><div id="selection-actions" class="selection-actions" hidden></div></div>
        <div id="route-card" class="route-card" hidden>
          <strong id="route-title">Rota</strong>
          <span id="route-distance"></span>
          <div id="route-floor-progress" class="route-floor-progress" hidden></div>
          <ol id="route-steps" class="route-steps"></ol>
          <div class="route-actions route-journey-actions" id="route-journey-actions" hidden>
            <button type="button" id="journey-pause" class="secondary">Duraklat</button>
            <button type="button" id="journey-resume" class="secondary">Devam et</button>
            <button type="button" id="journey-replay-leg" class="secondary">Adımı yeniden oynat</button>
            <button type="button" id="journey-prev" class="secondary">Önceki adım</button>
            <button type="button" id="journey-next" class="secondary">Sonraki adım</button>
            <button type="button" id="journey-restart" class="secondary">Tüm rotayı yeniden başlat</button>
          </div>
          <div class="route-actions">
            <button type="button" id="focus-route" class="secondary">Kamerayı rotaya odakla</button>
            <button type="button" id="clear-route" class="secondary">Rotayı temizle</button>
          </div>
        </div>
      </aside>
      <div class="map-wrap">
        <div id="map" aria-label="Etkileşimli 3D AVM haritası"></div>
        <div id="floor-transition-toast" class="floor-transition-toast" hidden aria-live="polite">
          <span class="floor-transition-toast__arrow" id="floor-toast-arrow"></span>
          <span class="floor-transition-toast__copy">
            <strong id="floor-toast-title"></strong>
            <small id="floor-toast-sub"></small>
          </span>
        </div>
        <details class="journey-debug" id="journey-debug">
          <summary>Journey debug</summary>
          <pre id="journey-debug-body" class="journey-debug__body">idle</pre>
        </details>
        <details class="view-panel">
          <summary>Görünüm</summary>
          <div class="view-panel__body">
            <div class="view-panel__section">
              <span class="view-panel__section-title">Kat geçişi</span>
              <label>Preset
                <select id="floor-transition-preset">
                  <option value="architectural" selected>Architectural</option>
                  <option value="cinematic">Cinematic</option>
                  <option value="compact">Compact</option>
                  <option value="accessible">Accessible</option>
                  <option value="none">None (instant)</option>
                </select>
              </label>
              <label>Kat yığını
                <select id="floor-stack-mode">
                  <option value="single" selected>Tek kat</option>
                  <option value="adjacent">Komşular</option>
                  <option value="all">Tümü</option>
                </select>
              </label>
              <label>Ghost opacity
                <select id="floor-ghost-opacity">
                  <option value="0.10">Düşük</option>
                  <option value="0.14" selected>Normal</option>
                  <option value="0.22">Yüksek</option>
                </select>
              </label>
              <label>Kamera hareketi
                <select id="floor-camera-travel">
                  <option value="on" selected>Açık</option>
                  <option value="off">Kapalı</option>
                </select>
              </label>
              <button type="button" id="floor-replay-transition" class="view-panel__btn">Animasyonu yeniden oynat</button>
            </div>
            <label>Mağaza etiketleri
              <select id="view-labels">
                <option value="adaptive">Adaptive</option>
                <option value="all">Tümü</option>
                <option value="selected-only">Seçili</option>
                <option value="hidden">Kapalı</option>
              </select>
            </label>
            <label>Mağaza duvarları
              <select id="view-walls">
                <option value="full">Tam</option>
                <option value="low">Alçak</option>
                <option value="hidden">Kapalı</option>
              </select>
            </label>
            <label>Üst yüzey
              <select id="view-roofs">
                <option value="hidden">Gizli</option>
                <option value="transparent">Yarı saydam</option>
                <option value="solid">Kapalı — mağaza renginde</option>
              </select>
            </label>
            <label title="Katın çevresindeki yükseltilmiş sınırı gösterir.">Kat dış duvarı
              <select id="view-border">
                <option value="on">Açık</option>
                <option value="off">Kapalı</option>
              </select>
            </label>
            <label>Gölgeler
              <select id="view-shadows">
                <option value="on">Açık</option>
                <option value="off">Kapalı</option>
              </select>
            </label>
            <label>POI ikonları
              <select id="view-pois">
                <option value="on">Açık</option>
                <option value="off">Kapalı</option>
              </select>
            </label>
            <label>POI yazıları
              <select id="view-poi-labels">
                <option value="adaptive">Adaptive</option>
                <option value="always">Her zaman</option>
                <option value="selected-only">Seçili</option>
                <option value="hidden">Kapalı</option>
              </select>
            </label>
            <label>Connector’lar
              <select id="view-connectors">
                <option value="on">Açık</option>
                <option value="off">Kapalı</option>
              </select>
            </label>
            <label>Tesisler
              <select id="view-facilities">
                <option value="on">Açık</option>
                <option value="off">Kapalı</option>
              </select>
            </label>
            <label>Profil
              <select id="view-preset">
                <option value="">—</option>
                <option value="indoor">Indoor</option>
                <option value="architectural">Architectural</option>
                <option value="mass-model">Mass model</option>
                <option value="performance">Performance</option>
              </select>
            </label>
            <div class="view-panel__section">
              <span class="view-panel__section-title">Rota animasyonu</span>
              <label>Hazır stil
                <select id="route-anim-preset">
                  <option value="guided" selected>Yönlendirmeli</option>
                  <option value="calm">Sakin</option>
                  <option value="dynamic">Dinamik</option>
                  <option value="accessible">Erişilebilir</option>
                  <option value="none">Animasyonsuz</option>
                </select>
              </label>
              <label>Harita yönü
                <select id="route-orientation">
                  <option value="heading-up" selected>Yürüyüş yönüne dön</option>
                  <option value="north-up">Kuzey yukarıda</option>
                  <option value="overview">Sabit genel görünüm</option>
                </select>
              </label>
              <label>Yönlendirme hızı
                <select id="route-guidance-speed">
                  <option value="slow">Yavaş</option>
                  <option value="normal" selected>Normal</option>
                  <option value="fast">Hızlı</option>
                </select>
              </label>
              <label>Kamera hareketi
                <select id="route-camera-mode">
                  <option value="start-to-end" selected>Başlangıçtan hedefe</option>
                  <option value="follow">Rotayı takip et</option>
                  <option value="overview">Tüm rotayı göster</option>
                  <option value="none">Sabit</option>
                </select>
              </label>
              <label>Kamera yakınlığı
                <select id="route-camera-proximity">
                  <option value="wide">Geniş</option>
                  <option value="balanced" selected>Dengeli</option>
                  <option value="close">Yakın</option>
                </select>
              </label>
              <div class="view-panel__row">
                <button type="button" id="route-camera-replay" class="secondary">Yönlendirmeyi yeniden oynat</button>
                <button type="button" id="route-camera-stop" class="secondary">Duraklat</button>
              </div>
              <div class="view-panel__row">
                <button type="button" id="route-camera-overview" class="secondary">Kamerayı tüm rotaya odakla</button>
              </div>
              <details class="view-panel__advanced">
                <summary>Gelişmiş</summary>
                <label>Çizilme
                  <select id="route-reveal">
                    <option value="none">Yok</option>
                    <option value="draw">Çiz</option>
                    <option value="fade">Belirme</option>
                    <option value="grow">Genişleme</option>
                  </select>
                </label>
                <label>Sürekli
                  <select id="route-flow">
                    <option value="none">Yok</option>
                    <option value="flow">Akış</option>
                    <option value="arrows">Oklar</option>
                    <option value="pulse">Pulse</option>
                    <option value="traveler">Hareketli nokta</option>
                  </select>
                </label>
                <label>Hız
                  <select id="route-speed">
                    <option value="0.55">Yavaş</option>
                    <option value="1" selected>Normal</option>
                    <option value="1.6">Hızlı</option>
                  </select>
                </label>
                <div class="view-panel__row">
                  <button type="button" id="route-anim-restart" class="secondary">Yeniden oynat</button>
                  <button type="button" id="route-anim-pause" class="secondary">Duraklat</button>
                </div>
              </details>
            </div>
          </div>
        </details>
        <div class="map-hint"><span>↔</span> Döndür · taşı · yakınlaştır</div>
      </div>
    </section>
  </main>`;

const map = new WayfinderMap(document.querySelector('#map')!, {
  camera: {
    maxInitialDistance: 170,
    initialFitPadding: 0.9,
  },
});
const floorSelect = document.querySelector<HTMLSelectElement>('#floor')!;
const categories = document.querySelector<HTMLDivElement>('#categories')!;
const selected = document.querySelector<HTMLElement>('#selected')!;
const selectionHint = document.querySelector<HTMLElement>('#selection-hint')!;
const selectionActions = document.querySelector<HTMLDivElement>('#selection-actions')!;
const routeCard = document.querySelector<HTMLDivElement>('#route-card')!;
const routeTitle = document.querySelector<HTMLElement>('#route-title')!;
const routeDistance = document.querySelector<HTMLElement>('#route-distance')!;
const routeSteps = document.querySelector<HTMLOListElement>('#route-steps')!;
const routeFloorProgress = document.querySelector<HTMLDivElement>('#route-floor-progress')!;
const journeyActions = document.querySelector<HTMLDivElement>('#route-journey-actions')!;
const storeSearch = document.querySelector<HTMLInputElement>('#store-search')!;
const storeOptions = document.querySelector<HTMLDataListElement>('#store-options')!;
const verticalRoutingMode = document.querySelector<HTMLSelectElement>('#vertical-routing-mode')!;
const verticalRoutingStatus = document.querySelector<HTMLElement>('#vertical-routing-status')!;
const recalculateRoute = document.querySelector<HTMLButtonElement>('#recalculate-route')!;
const focusRouteBtn = document.querySelector<HTMLButtonElement>('#focus-route')!;
const controlsPanel = document.querySelector<HTMLElement>('.controls-panel');

type PendingTarget =
  | { kind: 'store'; storeId: string; label: string; category?: string }
  | { kind: 'poi'; poiId: string; label: string; poiType: string }
  | null;

let pendingTarget: PendingTarget = null;
let routeCameraArrived = false;

const routePendingTarget = (): void => {
  if (!pendingTarget) return;
  if (pendingTarget.kind === 'store') map.routeFromKioskToStore(pendingTarget.storeId);
  else map.routeFromKioskToPoi(pendingTarget.poiId);
};

verticalRoutingMode.addEventListener('change', () => {
  map.setVerticalRoutingPolicy({
    mode: verticalRoutingMode.value as import('../src').VerticalRoutingMode,
  });
  if (map.getActiveRouteJourney()) {
    verticalRoutingStatus.textContent = 'Rota tercihi değişti; mevcut yolculuk değiştirilmedi.';
    recalculateRoute.hidden = false;
  } else if (pendingTarget) {
    verticalRoutingStatus.textContent = 'Yeni tercihle rota hesaplanıyor…';
    routePendingTarget();
  }
});
recalculateRoute.addEventListener('click', () => {
  routePendingTarget();
  recalculateRoute.hidden = true;
  verticalRoutingStatus.textContent = '';
});

const syncCameraPadding = (): void => {
  const left = controlsPanel?.getBoundingClientRect().width ?? 0;
  const isNarrow = window.matchMedia('(max-width: 820px)').matches;
  map.setCameraPadding({
    left: isNarrow ? 16 : Math.round(left + 12),
    right: 28,
    top: 28,
    bottom: isNarrow && !routeCard.hidden ? 160 : 28,
  });
};

const updateFocusRouteButton = (): void => {
  if (routeCard.hidden) return;
  if (map.isRouteCameraAnimating()) {
    focusRouteBtn.textContent = 'Animasyonu durdur';
  } else if (map.wasRouteCameraInterrupted()) {
    focusRouteBtn.textContent = 'Yön görünümünü yeniden başlat';
  } else if (routeCameraArrived) {
    focusRouteBtn.textContent = 'Kamerayı rotaya odakla';
  } else {
    focusRouteBtn.textContent = 'Kamerayı rotaya odakla';
  }
};

const highlightActiveInstruction = (): void => {
  const index = map.getActiveRouteInstructionIndex();
  const items = [...routeSteps.querySelectorAll('li')];
  items.forEach((item, i) => {
    item.classList.toggle('is-active', i === index);
    item.classList.toggle('is-next', i === index + 1);
  });
};

for (const space of sampleMap.spaces) {
  const option = document.createElement('option');
  option.value = space.label;
  option.label = `${space.label} (${space.externalStoreId ?? space.storeId ?? space.id})`;
  storeOptions.append(option);
}

const renderSelectionActions = (): void => {
  selectionActions.innerHTML = '';
  if (!pendingTarget) {
    selectionActions.hidden = true;
    return;
  }
  selectionActions.hidden = false;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Yol tarifi al';
  button.addEventListener('click', () => {
    if (!pendingTarget) return;
    routePendingTarget();
  });
  selectionActions.append(button);
};

const showRouteCard = (
  label: string,
  distance: number,
  instructions: readonly { type: string; label?: string }[] = []
): void => {
  routeCard.hidden = false;
  routeTitle.textContent = `Buradasınız → ${label}`;
  const floor = sampleMap.floors.find((item) => item.id === 'gallery-l0');
  const journey = map.getActiveRouteJourney();
  const minutes = journey?.estimatedDurationSeconds
    ? Math.max(1, Math.round(journey.estimatedDurationSeconds / 60))
    : null;
  const destFloor = journey?.destination.floorId ? floorLabelTr(journey.destination.floorId) : null;
  routeDistance.textContent = [
    destFloor,
    minutes ? `yaklaşık ${minutes} dk` : formatRouteDistance(distance, floor?.unitsPerMeter),
  ]
    .filter(Boolean)
    .join(' · ');

  routeSteps.replaceChildren();
  if (journey && journey.legs.some((leg) => leg.kind === 'vertical-transfer')) {
    journeyActions.hidden = false;
    routeFloorProgress.hidden = false;
    renderFloorProgress(journey.destination.floorId);
    const cards = buildJourneyStepCards(journey, 0);
    for (const card of cards) {
      const item = document.createElement('li');
      item.dataset.legId = card.id;
      item.classList.toggle('is-active', card.state === 'current');
      item.classList.toggle('is-passed', card.state === 'passed');
      item.innerHTML = `<strong>${card.title}</strong><span>${card.detail}</span>`;
      routeSteps.append(item);
    }
  } else {
    journeyActions.hidden = true;
    routeFloorProgress.hidden = true;
    for (const line of summarizeRouteInstructions(instructions as never)) {
      const item = document.createElement('li');
      item.textContent = line;
      routeSteps.append(item);
    }
  }
};

const renderFloorProgress = (destinationFloorId: string): void => {
  const order = ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'];
  routeFloorProgress.replaceChildren();
  for (const id of order) {
    const span = document.createElement('span');
    span.textContent = floorLabelTr(id);
    span.dataset.floorId = id;
    span.className = 'route-floor-chip';
    if (id === destinationFloorId) span.dataset.state = 'destination';
    else if (id === 'gallery-l0') span.dataset.state = 'current';
    else span.dataset.state = 'upcoming';
    routeFloorProgress.append(span);
    if (id !== order[order.length - 1]) {
      const sep = document.createElement('span');
      sep.className = 'route-floor-sep';
      sep.textContent = '—';
      routeFloorProgress.append(sep);
    }
  }
};

const refreshJourneySteps = (legIndex: number): void => {
  const journey = map.getActiveRouteJourney();
  if (!journey) return;
  const cards = buildJourneyStepCards(journey, legIndex);
  const items = [...routeSteps.querySelectorAll('li')];
  cards.forEach((card, i) => {
    const item = items[i];
    if (!item) return;
    item.classList.toggle('is-active', card.state === 'current');
    item.classList.toggle('is-passed', card.state === 'passed');
    item.innerHTML = `<strong>${card.title}</strong><span>${card.detail}</span>`;
  });
};

const ALL_FLOORS_VALUE = '__all_floors__';

floorSelect.add(new Option('Tüm Katlar', ALL_FLOORS_VALUE));
sampleMap.floors
  .slice()
  .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
  .forEach((floor) => floorSelect.add(new Option(floor.label, floor.id)));
floorSelect.value = 'gallery-l0';
let syncingFloorSelect = false;
const syncFloorSelectFromMap = (floorId: string): void => {
  syncingFloorSelect = true;
  floorSelect.value = floorId;
  syncingFloorSelect = false;
};
sampleMap.categories.forEach((category) => {
  const button = document.createElement('button');
  button.className = 'chip is-active';
  button.dataset.categoryId = category.id;
  button.innerHTML = `<i style="--color:${category.color}"></i>${category.label}`;
  button.addEventListener('click', () => {
    button.classList.toggle('is-active');
    const active = [...categories.querySelectorAll<HTMLButtonElement>('.chip.is-active')].map(
      (item) => item.dataset.categoryId!
    );
    active.length === sampleMap.categories.length
      ? map.clearFilter()
      : map.setFilter({ categoryIds: active });
  });
  categories.append(button);
});
floorSelect.addEventListener('change', () => {
  if (syncingFloorSelect) return;
  if (map.getActiveRouteJourney()) map.pauseRouteJourney();
  if (floorSelect.value === ALL_FLOORS_VALUE) map.showAllFloors();
  else map.setFloor(floorSelect.value, { source: 'user' });
});
document
  .querySelector('#show-store')!
  .addEventListener('click', () => map.showStore('store-ember'));
document.querySelector('#reset')!.addEventListener('click', () => {
  map.clearRoute();
  map.clearSelection();
  map.clearFilter();
  document.querySelectorAll('.chip').forEach((chip) => chip.classList.add('is-active'));
  map.resetCamera();
  pendingTarget = null;
  renderSelectionActions();
  selected.textContent = 'Henüz seçim yok';
  selectionHint.textContent = 'Bir mağaza veya tesis seçerek kiosktan yol tarifi alın.';
  routeCard.hidden = true;
});
document.querySelector('#clear-route')!.addEventListener('click', () => map.clearRoute());
document.querySelector('#journey-pause')!.addEventListener('click', () => map.pauseRouteJourney());
document
  .querySelector('#journey-resume')!
  .addEventListener('click', () => map.resumeRouteJourney());
document
  .querySelector('#journey-replay-leg')!
  .addEventListener('click', () => map.restartRouteJourneyLeg());
document
  .querySelector('#journey-prev')!
  .addEventListener('click', () => map.previousRouteJourneyLeg());
document.querySelector('#journey-next')!.addEventListener('click', () => map.nextRouteJourneyLeg());
document
  .querySelector('#journey-restart')!
  .addEventListener('click', () => map.restartJourneyFromOrigin());

const journeyDebugBody = document.querySelector<HTMLPreElement>('#journey-debug-body');
const refreshJourneyDebug = (): void => {
  if (!journeyDebugBody) return;
  const snap = map.getJourneyOrchestratorSnapshot();
  const runtime = snap.runtime;
  const journey = map.getActiveRouteJourney();
  const route = map.getActiveRoute();
  const dest = journey?.destination.type === 'store' ? journey.destination : null;
  const space = dest?.spaceId
    ? sampleMap.spaces.find((item) => item.id === dest.spaceId)
    : undefined;
  const finalWalk = journey
    ? [...journey.legs].reverse().find((leg) => leg.kind === 'walk')
    : undefined;
  const lastPoint =
    finalWalk && finalWalk.kind === 'walk'
      ? finalWalk.points[finalWalk.points.length - 1]
      : route?.result.points[route.result.points.length - 1];
  const entrancePt = dest && 'entrancePoint' in dest ? dest.entrancePoint : undefined;
  const vertical = journey?.verticalRouting;
  const alternatives = map.getRouteAlternatives();
  const phaseTimeline = map.getJourneyPhaseTimeline().slice(-8);
  const distToEntrance =
    lastPoint && entrancePt
      ? Math.hypot(lastPoint.position[0] - entrancePt[0], lastPoint.position[1] - entrancePt[1])
      : null;
  journeyDebugBody.textContent = [
    `Journey: ${snap.journeyId ?? '—'}`,
    `Vertical policy: ${vertical?.policyMode ?? map.getVerticalRoutingPolicy().mode}`,
    `Strategy: ${vertical?.strategy ?? map.getVerticalRoutingPolicy().selectionStrategy}`,
    `Selected: ${vertical?.connectorIds.join(', ') || '—'}`,
    `Cost: ${vertical ? `${vertical.cost.total.toFixed(1)}s` : '—'}`,
    ...alternatives.map(
      (item, index) =>
        `Candidate ${index + 1}: ${item.connectorIds.join(', ')} · ${item.totalDistanceMeters.toFixed(1)}m · ${item.estimatedSeconds}s`
    ),
    ...phaseTimeline.map(
      (phase) =>
        `Phase ${phase.legIndex}:${phase.phase} · ${phase.durationMs == null ? 'active' : `${phase.durationMs.toFixed(0)}ms`} · camera ${phase.cameraOwner ?? '—'}`
    ),
    `Generation: ${snap.generation}`,
    `Phase: ${snap.preflightPhase}`,
    `Playback: ${snap.playbackPhase}`,
    `Camera owner: ${snap.cameraOwner ?? '—'}`,
    `Origin: ${runtime?.originFloorId ?? '—'}`,
    `Physical: ${runtime?.currentPhysicalFloorId ?? '—'}`,
    `Visible: ${runtime?.visibleFloorId ?? '—'}`,
    `Leg: ${snap.currentLegIndex} / ${snap.currentLegKind ?? '—'} / ${snap.currentLegFloorId ?? '—'}`,
    `Target: ${snap.destinationFloorId ?? '—'}`,
    `Destination space: ${space?.label ?? dest?.spaceId ?? '—'}`,
    `Destination floor: ${dest ? floorLabelTr(dest.floorId) : '—'}`,
    `Entrance: ${dest && 'entranceId' in dest ? (dest.entranceId ?? '—') : '—'}`,
    `Route node: ${dest?.nodeId ?? route?.destination.nodeId ?? '—'}`,
    `Final leg: ${
      finalWalk && finalWalk.kind === 'walk'
        ? `${finalWalk.fromNodeId} → ${finalWalk.toNodeId}`
        : '—'
    }`,
    `Last point: ${
      lastPoint ? `${lastPoint.position[0].toFixed(2)}, ${lastPoint.position[1].toFixed(2)}` : '—'
    }`,
    `Distance to entrance: ${distToEntrance != null ? `${distToEntrance.toFixed(1)}m` : '—'}`,
  ].join('\n');
};
window.setInterval(refreshJourneyDebug, 250);
focusRouteBtn.addEventListener('click', () => {
  if (map.isRouteCameraAnimating()) map.cancelRouteCameraAnimation();
  else {
    map.resumeRouteOrientation();
    map.playRouteCameraAnimation();
  }
  updateFocusRouteButton();
});
storeSearch.addEventListener('change', () => {
  const match = sampleMap.spaces.find(
    (space) => space.label.toLowerCase() === storeSearch.value.trim().toLowerCase()
  );
  if (!match) return;
  map.showSpace(match.id);
});

map.onEvent((event) => {
  if (event.type === 'route-journey-failed') {
    const messages: Partial<Record<typeof event.reason, string>> = {
      'no-elevator-route': 'Bu hedefe çalışan bir asansör rotası bulunamadı.',
      'no-escalator-route': 'Bu hedefe yürüyen merdivenle ulaşım bulunamadı.',
      'no-accessible-route': 'Erişilebilir bir kat geçişi bulunamadı.',
      'vertical-route-unreachable': 'Otomatik rota için uygun kat bağlantısı bulunamadı.',
    };
    verticalRoutingStatus.textContent = messages[event.reason] ?? event.message;
  }
  if (event.type === 'selection-changed') {
    if (!event.spaceId) {
      if (pendingTarget?.kind === 'store') {
        pendingTarget = null;
        renderSelectionActions();
      }
      if (!pendingTarget) selected.textContent = 'Henüz seçim yok';
      return;
    }
    const space = sampleMap.spaces.find((item) => item.id === event.spaceId);
    const category = sampleMap.categories.find((item) => item.id === space?.categoryId)?.label;
    selected.textContent = space
      ? `${space.label}${category ? ` · ${category}` : ''}`
      : (event.storeId ?? 'Seçildi');
    selectionHint.textContent = category
      ? `Kategori · ${category}`
      : 'Haritadaki bir alana dokunun';
    pendingTarget = event.storeId
      ? { kind: 'store', storeId: event.storeId, label: space?.label ?? event.storeId, category }
      : null;
    renderSelectionActions();
  }
  if (event.type === 'poi-selected') {
    const poi = map.getResolvedPois().find((item) => item.id === event.poiId);
    selected.textContent = poi ? `${poi.label} · ${event.poiType}` : `POI · ${event.poiType}`;
    selectionHint.textContent = 'Tesis / connector';
    pendingTarget = {
      kind: 'poi',
      poiId: event.poiId,
      label: poi?.label ?? event.poiType,
      poiType: event.poiType,
    };
    renderSelectionActions();
  }
  if (event.type === 'kiosk-selected') {
    selected.textContent = 'Başlangıç noktası';
    selectionHint.textContent = 'Buradasınız';
    pendingTarget = null;
    renderSelectionActions();
  }
  if (event.type === 'route-started') {
    routeCameraArrived = false;
    showRouteCard(event.destination.label, event.route.distance, event.route.instructions ?? []);
    syncCameraPadding();
    updateFocusRouteButton();
  }
  if (event.type === 'route-leg-started') {
    refreshJourneySteps(event.legIndex);
  }
  if (event.type === 'vertical-transfer-floor-passed') {
    const chips = [...routeFloorProgress.querySelectorAll<HTMLElement>('.route-floor-chip')];
    for (const chip of chips) {
      if (chip.dataset.floorId === event.floorId) {
        chip.dataset.state = event.isStop ? 'current' : 'passed';
        chip.title = event.isStop ? 'Durak' : 'Geçiliyor';
      }
    }
    const cue = localizeVerticalTransferCue({
      kind: 'passed-floor',
      passedFloorId: event.floorId,
      direction: event.direction,
    });
    selectionHint.textContent = cue.title;
  }
  if (event.type === 'vertical-transfer-direction-cue') {
    const cue = localizeVerticalTransferCue({
      kind: 'direction',
      direction: event.direction,
      connectorType: event.connectorType,
      targetFloorId: event.toFloorId,
      targetFloorLabel: event.targetFloorLabel ?? floorLabelTr(event.toFloorId),
    });
    selectionHint.textContent = `${cue.title} — ${cue.detail}`;
  }
  if (event.type === 'connector-boarding-ready') {
    const cue = localizeVerticalTransferCue({
      kind: 'boarding',
      connectorType: event.connectorType,
    });
    selectionHint.textContent = cue.detail || cue.title;
  }
  if (event.type === 'vertical-transfer-arrived') {
    const cue = localizeVerticalTransferCue({
      kind: 'arrived',
      targetFloorId: event.floorId,
      targetFloorLabel: floorLabelTr(event.floorId),
    });
    selectionHint.textContent = cue.title;
  }
  if (event.type === 'route-journey-completed') {
    const journey = map.getActiveRouteJourney();
    if (journey) refreshJourneySteps(journey.legs.length - 1);
  }
  if (event.type === 'route-cleared') {
    routeCard.hidden = true;
    routeCameraArrived = false;
    syncCameraPadding();
  }
  if (event.type === 'route-failed') {
    selectionHint.textContent = event.reason || 'Bu hedef için geçerli rota bulunamadı';
    routeCard.hidden = true;
  }
  if (event.type === 'route-camera-started') {
    routeCameraArrived = false;
    updateFocusRouteButton();
  }
  if (event.type === 'route-camera-arrived') {
    routeCameraArrived = true;
    const items = [...routeSteps.querySelectorAll('li')];
    items.forEach((item) => item.classList.remove('is-active'));
    const last = items[items.length - 1];
    if (last) {
      last.classList.add('is-active');
      last.textContent = `Varış · ${event.destination.label}`;
    }
    updateFocusRouteButton();
  }
  if (event.type === 'route-camera-interrupted') {
    updateFocusRouteButton();
  }
  if (event.type === 'floor-changed') syncFloorSelectFromMap(event.floorId);
  if (event.type === 'floor-overview-opened') syncFloorSelectFromMap(ALL_FLOORS_VALUE);
  if (event.type === 'floor-overview-closed') syncFloorSelectFromMap(event.floorId);
  if (event.type === 'floor-overview-floor-selected') syncFloorSelectFromMap(event.floorId);
  if (
    event.type === 'floor-transition-started' ||
    event.type === 'floor-transition-progress' ||
    event.type === 'floor-transition-completed' ||
    event.type === 'floor-transition-interrupted'
  ) {
    const toast = document.querySelector<HTMLDivElement>('#floor-transition-toast')!;
    const titleEl = document.querySelector<HTMLElement>('#floor-toast-title')!;
    const subEl = document.querySelector<HTMLElement>('#floor-toast-sub')!;
    const arrowEl = document.querySelector<HTMLElement>('#floor-toast-arrow')!;
    const target = sampleMap.floors.find((floor) => floor.id === event.toFloorId);
    const label = target?.label ?? event.toFloorId;
    const subtitle =
      event.toFloorId === 'gallery-l0'
        ? 'Ana giriş ve danışma'
        : event.toFloorId === 'gallery-l1'
          ? 'Mağazalar ve yeme–içme'
          : event.toFloorId === 'gallery-l2'
            ? 'Üst galeri ve teras'
            : event.toFloorId === 'gallery-b1'
              ? 'Otopark ve servis'
              : '';
    if (
      event.type === 'floor-transition-completed' ||
      event.type === 'floor-transition-interrupted'
    ) {
      toast.classList.add('is-leaving');
      window.setTimeout(() => {
        toast.hidden = true;
        toast.classList.remove('is-leaving');
        titleEl.textContent = '';
        subEl.textContent = '';
      }, 220);
      return;
    }
    arrowEl.textContent = event.direction === 'up' ? '↑' : event.direction === 'down' ? '↓' : '·';
    titleEl.textContent = label;
    subEl.textContent = subtitle;
    toast.hidden = false;
    toast.classList.toggle('is-up', event.direction === 'up');
    toast.classList.toggle('is-down', event.direction === 'down');
  }
});

document.querySelector('#floor-transition-preset')!.addEventListener('change', (event) => {
  const preset = (event.target as HTMLSelectElement).value as
    | 'architectural'
    | 'cinematic'
    | 'compact'
    | 'accessible'
    | 'none';
  map.applyFloorTransitionPreset(preset);
});
document.querySelector('#floor-stack-mode')!.addEventListener('change', (event) => {
  map.setFloorStackMode((event.target as HTMLSelectElement).value as 'single' | 'adjacent' | 'all');
});
document.querySelector('#floor-ghost-opacity')!.addEventListener('change', (event) => {
  const value = Number((event.target as HTMLSelectElement).value);
  map.setFloorTransitionOptions({
    adjacentOpacity: value,
    ghostUnitOpacity: value,
    ghostWallOpacity: Math.min(0.35, value + 0.06),
    ghostFloorOpacity: Math.min(0.7, value + 0.35),
  });
});
document.querySelector('#floor-camera-travel')!.addEventListener('change', (event) => {
  map.setFloorTransitionOptions({
    cameraTravel: (event.target as HTMLSelectElement).value === 'on',
  });
});
document.querySelector('#floor-replay-transition')!.addEventListener('click', () => {
  const current = floorSelect.value;
  const other =
    current === 'gallery-l0'
      ? 'gallery-l1'
      : current === 'gallery-l1'
        ? 'gallery-l0'
        : 'gallery-l0';
  map.setFloor(other, { animate: false });
  window.setTimeout(() => map.playFloorTransition(other, current), 40);
});
map.load(sampleMap);
const routingPolicyAudit = auditVerticalRoutingPolicies(sampleMap);
console.info('[wayfinder] vertical routing policy audit', routingPolicyAudit);
{
  const openings = buildDemoAtriumOpenings();
  map.setAtriumDebugSource(
    demoAtriumVoidSpecs().map((spec) => ({
      voidId: spec.id,
      floorId: spec.floorId,
      ring: spec.ring,
      openings,
    }))
  );
}
syncCameraPadding();
window.addEventListener('resize', syncCameraPadding);

const syncViewControls = (): void => {
  const view = map.getViewOptions();
  (document.querySelector('#view-labels') as HTMLSelectElement).value = view.labels.mode;
  (document.querySelector('#view-roofs') as HTMLSelectElement).value = view.roofs.mode;
  (document.querySelector('#view-border') as HTMLSelectElement).value = view.floorPlate
    .borderVisible
    ? 'on'
    : 'off';
  (document.querySelector('#view-shadows') as HTMLSelectElement).value = view.shadows.enabled
    ? 'on'
    : 'off';
  (document.querySelector('#view-pois') as HTMLSelectElement).value = view.pois.visible
    ? 'on'
    : 'off';
  (document.querySelector('#view-poi-labels') as HTMLSelectElement).value = view.pois.labelMode;
  (document.querySelector('#view-connectors') as HTMLSelectElement).value = view.pois.showConnectors
    ? 'on'
    : 'off';
  (document.querySelector('#view-facilities') as HTMLSelectElement).value = view.pois.showFacilities
    ? 'on'
    : 'off';
  const wallMode = !view.units.wallsVisible
    ? 'hidden'
    : view.units.wallHeight <= 0.55
      ? 'low'
      : 'full';
  (document.querySelector('#view-walls') as HTMLSelectElement).value = wallMode;
  const anim = map.getRouteAnimation();
  (document.querySelector('#route-reveal') as HTMLSelectElement).value = anim.reveal;
  (document.querySelector('#route-flow') as HTMLSelectElement).value = anim.flow;
  const speed = anim.flowSpeed;
  (document.querySelector('#route-speed') as HTMLSelectElement).value =
    speed <= 0.7 ? '0.55' : speed >= 1.4 ? '1.6' : '1';
  const camera = map.getRouteCameraOptions();
  (document.querySelector('#route-camera-mode') as HTMLSelectElement).value = camera.mode;
  (document.querySelector('#route-camera-proximity') as HTMLSelectElement).value = camera.proximity;
  (document.querySelector('#route-guidance-speed') as HTMLSelectElement).value =
    camera.guidanceSpeed;
  (document.querySelector('#route-orientation') as HTMLSelectElement).value = camera.orientation;
};
syncViewControls();

document.querySelector('#route-anim-preset')!.addEventListener('change', (event) => {
  const value = (event.target as HTMLSelectElement).value as
    | 'calm'
    | 'guided'
    | 'dynamic'
    | 'accessible'
    | 'none';
  map.applyRouteAnimationPreset(value);
  syncViewControls();
  if (map.getActiveRoute()) {
    map.restartRouteAnimation();
    map.playRouteCameraAnimation();
  }
});
document.querySelector('#route-guidance-speed')!.addEventListener('change', (event) => {
  const speed = (event.target as HTMLSelectElement).value as 'slow' | 'normal' | 'fast';
  map.setRouteGuidanceSpeed(speed);
});
document.querySelector('#route-orientation')!.addEventListener('change', (event) => {
  const orientation = (event.target as HTMLSelectElement).value as
    | 'heading-up'
    | 'north-up'
    | 'overview';
  map.setRouteOrientation(orientation);
  if (orientation === 'heading-up' && map.getActiveRoute()) {
    map.resumeRouteOrientation();
  }
  updateFocusRouteButton();
});
document.querySelector('#route-camera-mode')!.addEventListener('change', (event) => {
  const mode = (event.target as HTMLSelectElement).value as
    | 'overview'
    | 'start-to-end'
    | 'follow'
    | 'none';
  map.setRouteCameraOptions({ mode, enabled: mode !== 'none' });
  if (map.getActiveRoute() && mode !== 'none') map.playRouteCameraAnimation();
});
document.querySelector('#route-camera-proximity')!.addEventListener('change', (event) => {
  const proximity = (event.target as HTMLSelectElement).value as 'wide' | 'balanced' | 'close';
  map.setRouteCameraProximity(proximity);
});
let cameraPaused = false;
document.querySelector('#route-camera-replay')!.addEventListener('click', () => {
  cameraPaused = false;
  (document.querySelector('#route-camera-stop') as HTMLButtonElement).textContent = 'Duraklat';
  map.cancelRouteCameraAnimation();
  map.playRouteCameraAnimation();
  updateFocusRouteButton();
});
document.querySelector('#route-camera-stop')!.addEventListener('click', (event) => {
  if (map.isRouteCameraAnimating()) {
    map.pauseRouteCameraAnimation();
    map.pauseRouteAnimation();
    cameraPaused = true;
    (event.target as HTMLButtonElement).textContent = 'Devam et';
  } else if (cameraPaused) {
    map.playRouteCameraAnimation();
    map.playRouteAnimation();
    cameraPaused = false;
    (event.target as HTMLButtonElement).textContent = 'Duraklat';
  } else {
    map.cancelRouteCameraAnimation();
  }
  updateFocusRouteButton();
});
document.querySelector('#route-camera-overview')!.addEventListener('click', () => {
  map.focusRouteOverview();
  updateFocusRouteButton();
});
document.querySelector('#route-reveal')!.addEventListener('change', (event) => {
  map.setRouteAnimation({
    reveal: (event.target as HTMLSelectElement).value as 'none' | 'draw' | 'fade' | 'grow',
  });
  if (map.getActiveRoute()) map.restartRouteAnimation();
});
document.querySelector('#route-flow')!.addEventListener('change', (event) => {
  map.setRouteAnimation({
    flow: (event.target as HTMLSelectElement).value as
      | 'none'
      | 'flow'
      | 'arrows'
      | 'pulse'
      | 'traveler',
  });
});
document.querySelector('#route-speed')!.addEventListener('change', (event) => {
  map.setRouteAnimation({ flowSpeed: Number((event.target as HTMLSelectElement).value) });
});
document
  .querySelector('#route-anim-restart')!
  .addEventListener('click', () => map.restartRouteAnimation());
let routePaused = false;
document.querySelector('#route-anim-pause')!.addEventListener('click', (event) => {
  routePaused = !routePaused;
  if (routePaused) map.pauseRouteAnimation();
  else map.playRouteAnimation();
  (event.target as HTMLButtonElement).textContent = routePaused ? 'Devam et' : 'Duraklat';
});

// Aktif adım vurgusu — kamera progress’ine bağlı
setInterval(() => {
  if (!routeCard.hidden && map.getActiveRoute()) {
    highlightActiveInstruction();
    updateFocusRouteButton();
  }
}, 200);

document.querySelector('#view-labels')!.addEventListener('change', (event) => {
  map.setLabelMode(
    (event.target as HTMLSelectElement).value as 'all' | 'adaptive' | 'selected-only' | 'hidden'
  );
});
document.querySelector('#view-walls')!.addEventListener('change', (event) => {
  map.setWallMode((event.target as HTMLSelectElement).value as 'full' | 'low' | 'hidden');
});
document.querySelector('#view-roofs')!.addEventListener('change', (event) => {
  map.setRoofMode((event.target as HTMLSelectElement).value as 'hidden' | 'transparent' | 'solid');
});
document.querySelector('#view-border')!.addEventListener('change', (event) => {
  map.setViewOptions({
    floorPlate: { borderVisible: (event.target as HTMLSelectElement).value === 'on' },
  });
});
document.querySelector('#view-shadows')!.addEventListener('change', (event) => {
  map.setViewOptions({ shadows: { enabled: (event.target as HTMLSelectElement).value === 'on' } });
});
document.querySelector('#view-pois')!.addEventListener('change', (event) => {
  map.setPoiVisibility((event.target as HTMLSelectElement).value === 'on');
});
document.querySelector('#view-poi-labels')!.addEventListener('change', (event) => {
  map.setPoiLabelMode(
    (event.target as HTMLSelectElement).value as 'adaptive' | 'always' | 'selected-only' | 'hidden'
  );
});
document.querySelector('#view-connectors')!.addEventListener('change', (event) => {
  map.setViewOptions({
    pois: { showConnectors: (event.target as HTMLSelectElement).value === 'on' },
  });
});
document.querySelector('#view-facilities')!.addEventListener('change', (event) => {
  map.setViewOptions({
    pois: { showFacilities: (event.target as HTMLSelectElement).value === 'on' },
  });
});
document.querySelector('#view-preset')!.addEventListener('change', (event) => {
  const value = (event.target as HTMLSelectElement).value;
  if (!value) return;
  map.applyViewPreset(value as 'indoor' | 'architectural' | 'mass-model' | 'performance');
  syncViewControls();
});

bindViewPanelBehavior(document.querySelector<HTMLDetailsElement>('.view-panel')!);

window.addEventListener('beforeunload', () => map.destroy(), { once: true });
