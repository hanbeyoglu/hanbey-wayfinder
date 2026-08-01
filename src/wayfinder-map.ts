import {
  AmbientLight,
  Box3,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Shape,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { MapState } from './map-state';
import { fitPerspectiveCamera, mapPointToWorld } from './scene-math';
import type { MapDocument, MapFilter, MapSpace, WayfinderEvent, WayfinderEventListener, WayfinderOptions } from './types';

type SpaceMesh = Mesh<ExtrudeGeometry, MeshStandardMaterial> & { userData: { spaceId: string } };

export class WayfinderMap {
  private readonly state = new MapState();
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.1, 1000);
  private readonly renderer: WebGLRenderer;
  private readonly labelRenderer = new CSS2DRenderer();
  private readonly controls: OrbitControls;
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly root = new Group();
  private readonly listeners = new Set<WayfinderEventListener>();
  private readonly meshes = new Map<string, SpaceMesh>();
  private readonly labels = new Map<string, CSS2DObject>();
  private readonly resizeObserver: ResizeObserver;
  private readonly options: Required<WayfinderOptions>;
  private frameId = 0;
  private destroyed = false;
  private framedBounds: Box3 | null = null;
  private readonly cameraDirection = new Vector3(0.75, 1, 1);

  constructor(private readonly container: HTMLElement, options: WayfinderOptions = {}) {
    this.options = { backgroundColor: options.backgroundColor ?? '#edf0e9', selectedColor: options.selectedColor ?? '#f25f3a', floorColor: options.floorColor ?? '#d9ded5' };
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(this.options.backgroundColor);
    this.renderer.domElement.className = 'wayfinder-canvas';
    this.labelRenderer.domElement.className = 'wayfinder-label-layer';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    this.container.classList.add('wayfinder-container');
    this.container.append(this.renderer.domElement, this.labelRenderer.domElement);
    this.camera.position.set(18, 22, 24);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 100;
    this.controls.maxPolarAngle = Math.PI / 2.08;
    this.controls.addEventListener('start', this.onControlsStart);
    this.scene.add(this.root, new AmbientLight(0xffffff, 1.8));
    const light = new DirectionalLight(0xffffff, 2.2);
    light.position.set(15, 30, 20);
    this.scene.add(light);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.animate();
  }

  load(document: MapDocument): void {
    this.assertActive();
    this.state.load(document);
    this.clearMapResources();
    for (const space of document.spaces) this.createSpace(space, document);
    this.createFloorSlabs(document);
    this.updateVisibility();
    this.resetCamera();
    this.emit({ type: 'loaded', mapId: document.mapId });
  }

  setFloor(floorId: string): void {
    this.assertActive();
    this.state.setFloor(floorId);
    this.updateVisibility();
    this.emit({ type: 'floor-changed', floorId });
  }

  setFilter(filter: MapFilter): void {
    this.assertActive();
    this.state.setFilter(filter);
    this.updateMaterials();
    this.emit({ type: 'filter-changed', filter: this.state.filter });
  }

  clearFilter(): void {
    this.assertActive();
    this.state.clearFilter();
    this.updateMaterials();
    this.emit({ type: 'filter-changed', filter: null });
  }

  showStore(storeId: string): void {
    const space = this.state.findByStoreId(storeId);
    if (!space) throw new Error(`Unknown storeId "${storeId}".`);
    this.selectSpace(space);
  }

  showSpace(spaceId: string): void {
    const space = this.state.findBySpaceId(spaceId);
    if (!space) throw new Error(`Unknown spaceId "${spaceId}".`);
    this.selectSpace(space);
  }

  clearSelection(): void {
    this.assertActive();
    this.state.selectedSpaceId = null;
    this.updateMaterials();
    this.emit({ type: 'selection-changed', spaceId: null, storeId: null });
  }

  resetCamera(): void {
    this.assertActive();
    const visible = [...this.meshes.values()].filter((mesh) => mesh.visible);
    if (!visible.length) return;
    const bounds = new Box3();
    visible.forEach((mesh) => bounds.expandByObject(mesh));
    this.frameBounds(bounds, new Vector3(0.75, 1, 1));
  }

  onEvent(listener: WayfinderEventListener): () => void {
    this.assertActive();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.controls.removeEventListener('start', this.onControlsStart);
    this.controls.dispose();
    this.clearMapResources();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
    this.container.classList.remove('wayfinder-container');
    this.listeners.clear();
  }

  private createSpace(space: MapSpace, mapDocument: MapDocument): void {
    const [first, ...rest] = space.polygon;
    if (!first) return;
    const shape = new Shape();
    shape.moveTo(first[0], first[1]);
    rest.forEach(([x, y]) => shape.lineTo(x, y));
    shape.closePath();
    const geometry = new ExtrudeGeometry(shape, { depth: space.height, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 });
    geometry.rotateX(-Math.PI / 2);
    const color = mapDocument.categories.find(({ id }) => id === space.categoryId)?.color ?? '#9aa29b';
    const material = new MeshStandardMaterial({ color, roughness: 0.76, metalness: 0.02 });
    const mesh = new Mesh(geometry, material) as SpaceMesh;
    mesh.userData = { spaceId: space.id };
    this.meshes.set(space.id, mesh);
    this.root.add(mesh);
    const point = space.labelPoint ?? this.polygonCenter(space);
    const element = document.createElement('div');
    element.className = 'wayfinder-label';
    element.textContent = space.label;
    const label = new CSS2DObject(element);
    label.position.copy(mapPointToWorld(point, space.height + 0.35));
    this.labels.set(space.id, label);
    this.root.add(label);
  }

  private createFloorSlabs(document: MapDocument): void {
    for (const floor of document.floors) {
      const floorMeshes = document.spaces.filter((space) => space.floorId === floor.id).map((space) => this.meshes.get(space.id)).filter((mesh): mesh is SpaceMesh => Boolean(mesh));
      if (!floorMeshes.length) continue;
      const bounds = new Box3();
      floorMeshes.forEach((mesh) => bounds.expandByObject(mesh));
      const size = bounds.getSize(new Vector3());
      const center = bounds.getCenter(new Vector3());
      const geometry = new PlaneGeometry(size.x + 2, size.z + 2);
      geometry.rotateX(-Math.PI / 2);
      const slab = new Mesh(geometry, new MeshStandardMaterial({ color: this.options.floorColor, roughness: 1 }));
      slab.position.set(center.x, -0.12, center.z);
      slab.userData.floorId = floor.id;
      slab.userData.isFloor = true;
      this.root.add(slab);
    }
  }

  private selectSpace(space: MapSpace): void {
    this.assertActive();
    if (this.state.floorId !== space.floorId) this.setFloor(space.floorId);
    this.state.selectedSpaceId = space.id;
    this.updateMaterials();
    const mesh = this.meshes.get(space.id)!;
    const bounds = new Box3().setFromObject(mesh);
    this.frameBounds(bounds, new Vector3(0.7, 1, 1), 1.8);
    this.emit({ type: 'selection-changed', spaceId: space.id, storeId: space.externalStoreId ?? space.storeId ?? null });
  }

  private updateVisibility(): void {
    const document = this.state.document;
    if (!document) return;
    for (const space of document.spaces) {
      const visible = space.floorId === this.state.floorId;
      const mesh = this.meshes.get(space.id);
      const label = this.labels.get(space.id);
      if (mesh) mesh.visible = visible;
      if (label) label.visible = visible;
    }
    this.root.children.forEach((child) => { if (child.userData.isFloor) child.visible = child.userData.floorId === this.state.floorId; });
    this.updateMaterials();
  }

  private updateMaterials(): void {
    const document = this.state.document;
    if (!document) return;
    for (const space of document.spaces) {
      const mesh = this.meshes.get(space.id);
      if (!mesh) continue;
      const categoryColor = document.categories.find(({ id }) => id === space.categoryId)?.color ?? '#9aa29b';
      const selected = this.state.selectedSpaceId === space.id;
      const matches = this.state.matchesFilter(space);
      mesh.material.color.set(selected ? this.options.selectedColor : categoryColor);
      mesh.material.opacity = matches || selected ? 1 : 0.18;
      mesh.material.transparent = !matches && !selected;
      mesh.material.depthWrite = matches || selected;
      mesh.material.emissive.set(selected ? this.options.selectedColor : 0x000000);
      mesh.material.emissiveIntensity = selected ? 0.25 : 0;
      const label = this.labels.get(space.id);
      if (label) label.element.classList.toggle('is-muted', !matches && !selected);
      if (label) label.element.classList.toggle('is-selected', selected);
    }
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.state.document) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects([...this.meshes.values()].filter((mesh) => mesh.visible))[0];
    if (hit) this.showSpace(hit.object.userData.spaceId as string);
  };

  private readonly onControlsStart = (): void => {
    this.framedBounds = null;
  };

  private polygonCenter(space: MapSpace): readonly [number, number] {
    const total = space.polygon.reduce(([x, y], point) => [x + point[0], y + point[1]], [0, 0]);
    return [total[0] / space.polygon.length, total[1] / space.polygon.length];
  }

  private resize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.labelRenderer.setSize(width, height);
    if (this.framedBounds) this.frameBounds(this.framedBounds, this.cameraDirection);
  }

  private frameBounds(bounds: Box3, direction: Vector3, padding = 1.15): void {
    this.framedBounds = bounds.clone();
    this.cameraDirection.copy(direction).normalize();
    const center = fitPerspectiveCamera(this.camera, bounds, this.cameraDirection, padding);
    this.controls.target.copy(center);
    this.controls.update();
  }

  private animate = (): void => {
    if (this.destroyed) return;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    this.frameId = requestAnimationFrame(this.animate);
  };

  private clearMapResources(): void {
    for (const mesh of this.meshes.values()) { mesh.geometry.dispose(); mesh.material.dispose(); mesh.removeFromParent(); }
    for (const label of this.labels.values()) { label.element.remove(); label.removeFromParent(); }
    for (const child of [...this.root.children]) {
      if (child.userData.isFloor && child instanceof Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose()); else child.material.dispose();
        child.removeFromParent();
      }
    }
    this.meshes.clear();
    this.labels.clear();
  }

  private emit(event: WayfinderEvent): void { this.listeners.forEach((listener) => listener(event)); }
  private assertActive(): void { if (this.destroyed) throw new Error('This WayfinderMap has been destroyed.'); }
}
