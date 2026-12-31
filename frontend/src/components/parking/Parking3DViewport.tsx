import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Layers, ChevronDown, ChevronUp, RotateCcw, Compass, Eye } from 'lucide-react';
import {
  computeBayPositions,
  FLOOR_ORDER,
  getEffectiveSlotStatus,
  getFloorMeta,
  normalizeFloorCode,
  PARKING_FLOORS,
  type ParkingFloorCode,
  type ParkingSlotRecord,
} from '../../utils/parkingLayout';
import {
  buildEvChargerPedestal,
  buildGateBooth,
  buildSafetyCone,
  buildStylizedTree,
  buildVehicleGroup,
  createAisleArrowTexture,
  createBayDecalTexture,
  createFloorSignTexture,
  createParkingTextures,
  type ParkingTextureSet,
} from './parkingModels';

export type CameraPreset = 'iso' | 'top' | 'gate';

interface Parking3DViewportProps {
  slots: ParkingSlotRecord[];
  activeFloor: ParkingFloorCode | 'ALL';
  onFloorChange: (floor: ParkingFloorCode | 'ALL') => void;
  selectedSlotId: number | null;
  onSelectSlot: (slot: ParkingSlotRecord) => void;
  darkMode: boolean;
}

const STATUS_COLORS: Record<string, string> = {
  available: '#10b981',
  occupied: '#ef4444',
  reserved: '#0ea5e9',
  maintenance: '#8b5cf6',
  overstay: '#f59e0b',
};

const _camTargetVec = new THREE.Vector3();
const _camPosVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && std.map.userData?.ownedByBay) {
          std.map.dispose();
        }
        m.dispose();
      });
    }
  });
}

function getCameraGoal(
  preset: CameraPreset,
  floor: ParkingFloorCode | 'ALL',
  floorSpacing: number
): { pos: [number, number, number]; target: [number, number, number] } {
  const isAll = floor === 'ALL';
  const centerY = isAll ? floorSpacing * 1.5 : 0.6;
  if (preset === 'top') {
    return {
      pos: [0, isAll ? floorSpacing * 3 + 30 : 28, isAll ? 14 : 6],
      target: [0, centerY, 0],
    };
  }
  if (preset === 'gate') {
    return {
      pos: [24, isAll ? centerY + 7 : 6.5, 22],
      target: [-2, centerY, 0],
    };
  }
  return {
    pos: isAll ? [32, floorSpacing * 1.5 + 21, 34] : [20, 15, 22],
    target: [0, centerY, 0],
  };
}

export function Parking3DViewport({
  slots,
  activeFloor,
  onFloorChange,
  selectedSlotId,
  onSelectSlot,
  darkMode,
}: Parking3DViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [hoveredSlot, setHoveredSlot] = useState<ParkingSlotRecord | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [floorSpacing, setFloorSpacing] = useState(6.4);
  const [dockOpen, setDockOpen] = useState(true);

  const onSelectSlotRef = useRef(onSelectSlot);
  onSelectSlotRef.current = onSelectSlot;

  const sceneRefs = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    garageRoot: THREE.Group;
    textures: ParkingTextureSet;
    floorGroups: Map<ParkingFloorCode, THREE.Group>;
    floorTargetY: Map<ParkingFloorCode, number>;
    interactables: THREE.Object3D[];
    bayMetaMap: Map<number, ParkingSlotRecord>;
    bayFrameMap: Map<number, THREE.Group>;
    keyLight: THREE.DirectionalLight;
    hemiLight: THREE.HemisphereLight;
    rimLight: THREE.DirectionalLight;
    isSoftwareGl: boolean;
    maxAnisotropy: number;
    requestRender: () => void;
    transitionRef: {
      active: boolean;
      posGoal: THREE.Vector3;
      targetGoal: THREE.Vector3;
    };
    animFloorActive: boolean;
  } | null>(null);

  // Initialize WebGL renderer, Studio RoomEnvironment & scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 900, container.clientHeight || 540);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.setAttribute('data-testid', 'parking-3d-canvas');
    container.appendChild(renderer.domElement);

    const maxAnisotropy = isSoftwareGl ? 1 : Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    const scene = new THREE.Scene();
    const bgColor = darkMode ? 0x0d1522 : 0xe6edf5;
    scene.background = new THREE.Color(bgColor);
    scene.fog = new THREE.Fog(bgColor, 55, 130);

    // Mandatory procedural studio environment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 900) / Math.max(container.clientHeight || 540, 1),
      0.5,
      200
    );
    const initGoal = getCameraGoal('iso', 'ALL', 6.4);
    camera.position.set(...initGoal.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initGoal.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.minDistance = 9;
    controls.maxDistance = 88;
    controls.update();

    // 3-point warm/cool studio architectural rig
    const hemiLight = new THREE.HemisphereLight(
      darkMode ? 0x93c5fd : 0xf0f9ff,
      darkMode ? 0x1e293b : 0xcbd5e1,
      darkMode ? 0.95 : 1.05
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e4, darkMode ? 1.55 : 1.75);
    keyLight.position.set(28, 42, 26);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, darkMode ? 0.8 : 0.45);
    rimLight.position.set(-28, 18, -24);
    scene.add(rimLight);

    const garageRoot = new THREE.Group();
    scene.add(garageRoot);

    const textures = createParkingTextures(maxAnisotropy);
    const transitionRef = {
      active: false,
      posGoal: new THREE.Vector3(...initGoal.pos),
      targetGoal: new THREE.Vector3(...initGoal.target),
    };

    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointer = new THREE.Vector2();

    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;

        let needsMore = false;
        const ref = sceneRefs.current;
        if (ref) {
          if (ref.transitionRef.active) {
            if (isSoftwareGl) {
              camera.position.copy(ref.transitionRef.posGoal);
              controls.target.copy(ref.transitionRef.targetGoal);
              ref.transitionRef.active = false;
            } else {
              camera.position.x = THREE.MathUtils.damp(camera.position.x, ref.transitionRef.posGoal.x, 7, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, ref.transitionRef.posGoal.y, 7, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, ref.transitionRef.posGoal.z, 7, dt);
              controls.target.x = THREE.MathUtils.damp(controls.target.x, ref.transitionRef.targetGoal.x, 7, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, ref.transitionRef.targetGoal.y, 7, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, ref.transitionRef.targetGoal.z, 7, dt);
              if (
                camera.position.distanceTo(ref.transitionRef.posGoal) < 0.08 &&
                controls.target.distanceTo(ref.transitionRef.targetGoal) < 0.08
              ) {
                camera.position.copy(ref.transitionRef.posGoal);
                controls.target.copy(ref.transitionRef.targetGoal);
                ref.transitionRef.active = false;
              } else {
                needsMore = true;
              }
            }
          }

          if (ref.animFloorActive) {
            let anyMoving = false;
            ref.floorGroups.forEach((grp, fCode) => {
              const goalY = ref.floorTargetY.get(fCode) ?? 0;
              if (isSoftwareGl) {
                grp.position.y = goalY;
              } else {
                grp.position.y = THREE.MathUtils.damp(grp.position.y, goalY, 8, dt);
                if (Math.abs(grp.position.y - goalY) > 0.02) {
                  anyMoving = true;
                } else {
                  grp.position.y = goalY;
                }
              }
            });
            ref.animFloorActive = anyMoving;
            if (anyMoving) needsMore = true;
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMore) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const onControlStart = () => {
      if (sceneRefs.current) {
        sceneRefs.current.transitionRef.active = false;
      }
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onControlEnd = () => {
      renderer.domElement.style.cursor = 'grab';
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);
    controls.addEventListener('change', onControlChange);

    // Pointer hover / click raycasting against lightweight bay proxy boxes on layer 1
    let downPos = { x: 0, y: 0 };
    let lastHoverCheck = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      downPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 65) return;
      lastHoverCheck = now;
      const ref = sceneRefs.current;
      if (!ref || ref.interactables.length === 0) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(ref.interactables, false);
      if (hits.length > 0) {
        const slotId = Number(hits[0].object.userData.slotId);
        const slot = ref.bayMetaMap.get(slotId) || null;
        renderer.domElement.style.cursor = slot ? 'pointer' : 'grab';
        setHoveredSlot((prev) => (prev?.id === slot?.id ? prev : slot));
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredSlot((prev) => (prev === null ? prev : null));
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y);
      if (dist > 6) return; // drag/orbit, not click
      const ref = sceneRefs.current;
      if (!ref || ref.interactables.length === 0) return;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(ref.interactables, false);
      if (hits.length > 0) {
        const slotId = Number(hits[0].object.userData.slotId);
        const slot = ref.bayMetaMap.get(slotId);
        if (slot) {
          onSelectSlotRef.current(slot);
        }
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    sceneRefs.current = {
      scene,
      camera,
      renderer,
      controls,
      garageRoot,
      textures,
      floorGroups: new Map(),
      floorTargetY: new Map(),
      interactables: [],
      bayMetaMap: new Map(),
      bayFrameMap: new Map(),
      keyLight,
      hemiLight,
      rimLight,
      isSoftwareGl,
      maxAnisotropy,
      requestRender,
      transitionRef,
      animFloorActive: false,
    };

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      disposeGroup(garageRoot);
      textures.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, []);

  // Keyboard shortcut H to toggle bottom control dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Rebuild 3D floor decks, bays, vehicles, chargers, signage when slots / theme / floor selection change
  useEffect(() => {
    const ref = sceneRefs.current;
    if (!ref) return;

    const bgColor = darkMode ? 0x0d1522 : 0xe6edf5;
    ref.scene.background = new THREE.Color(bgColor);
    ref.scene.fog = new THREE.Fog(bgColor, 55, 130);
    ref.hemiLight.color.setHex(darkMode ? 0x93c5fd : 0xf0f9ff);
    ref.hemiLight.groundColor.setHex(darkMode ? 0x1e293b : 0xcbd5e1);
    ref.hemiLight.intensity = darkMode ? 0.95 : 1.05;
    ref.keyLight.intensity = darkMode ? 1.55 : 1.75;
    ref.rimLight.intensity = darkMode ? 0.8 : 0.45;

    // Clear previous garage geometry cleanly
    while (ref.garageRoot.children.length > 0) {
      const child = ref.garageRoot.children[0];
      disposeGroup(child);
      ref.garageRoot.remove(child);
    }
    ref.floorGroups.clear();
    ref.floorTargetY.clear();
    ref.interactables = [];
    ref.bayMetaMap.clear();
    ref.bayFrameMap.clear();

    // Group slots by floor
    const byFloor = new Map<ParkingFloorCode, ParkingSlotRecord[]>();
    for (const f of FLOOR_ORDER) byFloor.set(f, []);
    for (const s of slots) {
      const fCode = normalizeFloorCode(s);
      byFloor.get(fCode)?.push(s);
    }

    const slabSideMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x334155 : 0x94a3b8,
      roughness: 0.85,
    });
    const parapetMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x1e293b : 0xcbd5e1,
      roughness: 0.72,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x475569 : 0xe2e8f0,
      roughness: 0.82,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      map: ref.textures.hazardStripe,
      roughness: 0.65,
    });
    const aisleMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x17202e : 0x4b5563,
      bumpMap: ref.textures.asphaltBump,
      bumpScale: 0.04,
      roughness: 0.92,
    });
    const arrowTex = createAisleArrowTexture(darkMode, ref.maxAnisotropy);
    arrowTex.userData = { ownedByBay: true };
    const arrowMat = new THREE.MeshBasicMaterial({
      map: arrowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    const visibleFloors: ParkingFloorCode[] =
      activeFloor === 'ALL' ? FLOOR_ORDER : [activeFloor];

    visibleFloors.forEach((floorCode) => {
      const fMeta = getFloorMeta(floorCode);
      const floorSlots = byFloor.get(floorCode) || [];
      const { placements, dimensions } = computeBayPositions(floorSlots, floorCode);

      const fGroup = new THREE.Group();
      const targetY = activeFloor === 'ALL' ? fMeta.levelIndex * floorSpacing : 0;
      fGroup.position.y = targetY;
      ref.floorGroups.set(floorCode, fGroup);
      ref.floorTargetY.set(floorCode, targetY);

      // Main concrete deck slab (bottom at -0.55, top flush at y = 0)
      const deckGeo = new THREE.BoxGeometry(dimensions.width, 0.55, dimensions.depth);
      const deckTopMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: darkMode ? ref.textures.concreteDark : ref.textures.concreteLight,
        bumpMap: ref.textures.asphaltBump,
        bumpScale: 0.03,
        roughness: 0.88,
        metalness: 0.05,
      });
      const deckMesh = new THREE.Mesh(deckGeo, [
        slabSideMat,
        slabSideMat,
        deckTopMat,
        slabSideMat,
        slabSideMat,
        slabSideMat,
      ]);
      deckMesh.position.y = -0.275;
      deckMesh.receiveShadow = true;
      fGroup.add(deckMesh);

      // Central asphalt driving aisle (raised +0.02 to prevent Z-fighting)
      const aisleMesh = new THREE.Mesh(
        new THREE.BoxGeometry(dimensions.width - 1.2, 0.04, dimensions.aisleWidth - 0.5),
        aisleMat
      );
      aisleMesh.position.y = 0.015;
      aisleMesh.receiveShadow = true;
      fGroup.add(aisleMesh);

      // Dashed yellow centerline along the driving aisle
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const dashCount = Math.floor((dimensions.width - 4) / 2.6);
      const startDashX = -((dashCount - 1) * 2.6) / 2;
      for (let d = 0; d < dashCount; d += 1) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.02, 0.14), dashMat);
        dash.position.set(startDashX + d * 2.6, 0.04, 0);
        fGroup.add(dash);
      }

      // Directional arrows along aisle
      [-dimensions.width * 0.25, 0, dimensions.width * 0.25].forEach((ax, idx) => {
        const arrow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.1), arrowMat);
        arrow.rotation.x = -Math.PI / 2;
        arrow.rotation.z = idx % 2 === 0 ? 0 : Math.PI;
        arrow.position.set(ax, 0.045, idx % 2 === 0 ? 1.5 : -1.5);
        fGroup.add(arrow);
      });

      // Low perimeter curbs with accent floor trim rail
      const curbH = 0.42;
      const curbBack = new THREE.Mesh(new THREE.BoxGeometry(dimensions.width, curbH, 0.35), parapetMat);
      curbBack.position.set(0, curbH / 2, -dimensions.depth / 2 + 0.175);
      fGroup.add(curbBack);

      const curbFront = new THREE.Mesh(new THREE.BoxGeometry(dimensions.width, curbH, 0.35), parapetMat);
      curbFront.position.set(0, curbH / 2, dimensions.depth / 2 - 0.175);
      fGroup.add(curbFront);

      const accentMat = new THREE.MeshStandardMaterial({
        color: fMeta.accentHex,
        roughness: 0.4,
        metalness: 0.25,
      });
      const railGeo = new THREE.BoxGeometry(dimensions.width - 0.4, 0.12, 0.12);
      const backRail = new THREE.Mesh(railGeo, accentMat);
      backRail.position.set(0, curbH + 0.35, -dimensions.depth / 2 + 0.18);
      fGroup.add(backRail);

      // Structural columns at slab corners + midpoints with hazard base wraps
      const colH = activeFloor === 'ALL' ? Math.min(floorSpacing - 0.55, 3.6) : 3.2;
      const colPositions = [
        [-dimensions.width / 2 + 1.2, -dimensions.depth / 2 + 1.1],
        [0, -dimensions.depth / 2 + 1.1],
        [dimensions.width / 2 - 1.2, -dimensions.depth / 2 + 1.1],
        [-dimensions.width / 2 + 1.2, dimensions.depth / 2 - 1.1],
        [0, dimensions.depth / 2 - 1.1],
        [dimensions.width / 2 - 1.2, dimensions.depth / 2 - 1.1],
      ];
      colPositions.forEach(([cx, cz]) => {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.55, colH, 0.55), pillarMat);
        col.position.set(cx, colH / 2, cz);
        col.castShadow = true;
        fGroup.add(col);

        const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.72, 0.6), hazardMat);
        wrap.position.set(cx, 0.36, cz);
        fGroup.add(wrap);
      });

      // Floor monument sign totem on the front-left corner
      const occCount = floorSlots.filter((s) => {
        const st = getEffectiveSlotStatus(s);
        return st === 'occupied' || st === 'overstay';
      }).length;
      const signTex = createFloorSignTexture(
        fMeta.shortLabel,
        fMeta.name,
        fMeta.accentHex,
        `${occCount}/${floorSlots.length} OCCUPIED`,
        ref.maxAnisotropy
      );
      signTex.userData = { ownedByBay: true };
      const signBoard = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 1.6, 0.2),
        [
          pillarMat,
          pillarMat,
          pillarMat,
          pillarMat,
          new THREE.MeshBasicMaterial({ map: signTex }),
          new THREE.MeshBasicMaterial({ map: signTex }),
        ]
      );
      signBoard.position.set(-dimensions.width / 2 + 2.7, 1.8, dimensions.depth / 2 - 0.12);
      fGroup.add(signBoard);

      // Inter-floor ramp visual connector on stacked All-Levels view
      if (activeFloor === 'ALL' && fMeta.levelIndex < 3) {
        const rampLen = Math.hypot(6.8, floorSpacing);
        const rampAngle = Math.atan2(floorSpacing, 6.8);
        const rampMesh = new THREE.Mesh(
          new THREE.BoxGeometry(rampLen, 0.32, 3.3),
          aisleMat
        );
        rampMesh.position.set(dimensions.width / 2 + 2.8, floorSpacing / 2 - 0.18, 0);
        rampMesh.rotation.z = rampAngle;
        fGroup.add(rampMesh);
      }

      // Ground Floor (G) main gate security booth & landscaping perimeter apron
      if (floorCode === 'G') {
        const booth = buildGateBooth();
        booth.position.set(dimensions.width / 2 - 2.2, 0, dimensions.aisleWidth / 2 - 0.2);
        booth.rotation.y = Math.PI;
        fGroup.add(booth);

        if (activeFloor === 'G') {
          const apron = new THREE.Mesh(
            new THREE.PlaneGeometry(dimensions.width + 26, dimensions.depth + 22),
            new THREE.MeshStandardMaterial({
              color: darkMode ? 0x111827 : 0xcbd5e1,
              roughness: 0.96,
            })
          );
          apron.rotation.x = -Math.PI / 2;
          apron.position.y = -0.58;
          apron.receiveShadow = true;
          fGroup.add(apron);

          const treeCoords = [
            [-dimensions.width / 2 - 4, -dimensions.depth / 2 - 3],
            [-dimensions.width / 2 - 4, dimensions.depth / 2 + 3],
            [dimensions.width / 2 + 4, -dimensions.depth / 2 - 3],
            [dimensions.width / 2 + 4, dimensions.depth / 2 + 3],
          ];
          treeCoords.forEach(([tx, tz], i) => {
            const tree = buildStylizedTree();
            const scale = 0.88 + (i % 3) * 0.14;
            tree.scale.setScalar(scale);
            tree.position.set(tx, -0.58, tz);
            fGroup.add(tree);
          });
        }
      }

      // Place every parking bay + decal + vehicle / charger / safety cones + beacon + hit proxy
      placements.forEach((bay) => {
        const { slot } = bay;
        const effStatus = getEffectiveSlotStatus(slot);
        const statusColor = STATUS_COLORS[effStatus] || '#10b981';

        const bayGroup = new THREE.Group();
        bayGroup.position.set(bay.x, 0.02, bay.z);
        bayGroup.rotation.y = bay.rotY;

        // Crisp bay marking decal on slab
        const subText = slot.activeSession?.vehiclePlate || slot.flatNumber || slot.zone;
        const decalTex = createBayDecalTexture(
          slot.slotCode,
          subText,
          statusColor,
          slot.slotType,
          darkMode,
          ref.maxAnisotropy
        );
        decalTex.userData = { ownedByBay: true };
        const decal = new THREE.Mesh(
          new THREE.PlaneGeometry(bay.width, bay.depth),
          new THREE.MeshBasicMaterial({
            map: decalTex,
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
          })
        );
        decal.rotation.x = -Math.PI / 2;
        decal.position.y = 0.015;
        bayGroup.add(decal);

        // Exact rectangular selection highlight perimeter frame
        const isSelected = selectedSlotId === slot.id;
        const frameGroup = new THREE.Group();
        const frameMat = new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: isSelected ? 0.95 : 0,
          depthWrite: false,
        });
        const fw = bay.width + 0.24;
        const fd = bay.depth + 0.24;
        const ft = 0.12;
        const topEdge = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.05, ft), frameMat);
        topEdge.position.set(0, 0.04, -fd / 2);
        const botEdge = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.05, ft), frameMat);
        botEdge.position.set(0, 0.04, fd / 2);
        const leftEdge = new THREE.Mesh(new THREE.BoxGeometry(ft, 0.05, fd), frameMat);
        leftEdge.position.set(-fw / 2, 0.04, 0);
        const rightEdge = new THREE.Mesh(new THREE.BoxGeometry(ft, 0.05, fd), frameMat);
        rightEdge.position.set(fw / 2, 0.04, 0);
        frameGroup.add(topEdge, botEdge, leftEdge, rightEdge);
        bayGroup.add(frameGroup);
        ref.bayFrameMap.set(slot.id, frameGroup);

        // Wheel stopper curb at rear of bay
        const stopMat = new THREE.MeshStandardMaterial({
          color: statusColor,
          roughness: 0.55,
        });
        const stopper = new THREE.Mesh(
          new THREE.BoxGeometry(bay.width * 0.68, 0.14, 0.18),
          stopMat
        );
        stopper.position.set(0, 0.07, -bay.depth / 2 + 0.42);
        bayGroup.add(stopper);

        // Subtle standing status indicator bollard at back-corner (static, non-pulsating)
        const bollardH = effStatus === 'overstay' ? 1.55 : 0.72;
        const bollard = new THREE.Mesh(
          new THREE.CylinderGeometry(0.055, 0.07, bollardH, 8),
          new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.5 })
        );
        bollard.position.set(-bay.width / 2 + 0.25, bollardH / 2, -bay.depth / 2 + 0.25);
        bayGroup.add(bollard);

        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(effStatus === 'overstay' ? 0.16 : 0.1, 10, 10),
          new THREE.MeshStandardMaterial({
            color: statusColor,
            emissive: statusColor,
            emissiveIntensity: effStatus === 'overstay' ? 1.2 : 0.75,
            roughness: 0.2,
          })
        );
        beacon.position.set(-bay.width / 2 + 0.25, bollardH + 0.08, -bay.depth / 2 + 0.25);
        bayGroup.add(beacon);

        // EV Charging pedestal
        if (slot.slotType === 'ev_bay') {
          const charger = buildEvChargerPedestal(effStatus === 'occupied' || effStatus === 'overstay');
          charger.position.set(0, 0, -bay.depth / 2 + 0.12);
          bayGroup.add(charger);
        }

        // Parked 3D Vehicle for occupied / overstay slots
        if (effStatus === 'occupied' || effStatus === 'overstay') {
          const vType =
            slot.activeSession?.vehicleType ||
            (slot.slotType === 'ev_bay'
              ? 'ev'
              : slot.slotType === 'two_wheeler'
              ? 'two_wheeler'
              : 'car');
          const vehicle = buildVehicleGroup(
            vType,
            slot.activeSession?.vehiclePlate || slot.slotCode,
            ref.textures.contactShadow,
            effStatus === 'overstay'
          );
          vehicle.position.set(0, 0, 0.15);
          bayGroup.add(vehicle);
        }

        // Safety cones for maintenance bays
        if (effStatus === 'maintenance') {
          const coneA = buildSafetyCone();
          coneA.position.set(-0.55, 0, 0.6);
          bayGroup.add(coneA);
          const coneB = buildSafetyCone();
          coneB.position.set(0.55, 0, 0.6);
          bayGroup.add(coneB);
        }

        // Invisible simplified raycast hit-box on layer 1
        const hitBox = new THREE.Mesh(
          new THREE.BoxGeometry(bay.width + 0.1, 2.2, bay.depth + 0.1),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hitBox.position.set(0, 1.0, 0);
        hitBox.layers.set(1);
        hitBox.userData = { slotId: slot.id };
        bayGroup.add(hitBox);
        ref.interactables.push(hitBox);
        ref.bayMetaMap.set(slot.id, slot);

        fGroup.add(bayGroup);
      });

      ref.garageRoot.add(fGroup);
    });

    if (!ref.isSoftwareGl) {
      ref.renderer.compile(ref.scene, ref.camera);
    }
    ref.requestRender();
  }, [slots, activeFloor, darkMode, floorSpacing]);

  // Update selection frame highlight without rebuilding entire scene
  useEffect(() => {
    const ref = sceneRefs.current;
    if (!ref) return;
    ref.bayFrameMap.forEach((group, id) => {
      const targetOpacity = selectedSlotId === id ? 0.95 : 0;
      group.children.forEach((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.material) {
          (mesh.material as THREE.MeshBasicMaterial).opacity = targetOpacity;
        }
      });
    });
    ref.requestRender();
  }, [selectedSlotId]);

  // Animate camera smoothly when floor or camera preset changes (never fight manual orbit when adjusting stack slider)
  const floorSpacingRef = useRef(floorSpacing);
  floorSpacingRef.current = floorSpacing;

  useEffect(() => {
    const ref = sceneRefs.current;
    if (!ref) return;
    const goal = getCameraGoal(cameraPreset, activeFloor, floorSpacingRef.current);
    _camPosVec.set(...goal.pos);
    _camTargetVec.set(...goal.target);
    ref.transitionRef.posGoal.copy(_camPosVec);
    ref.transitionRef.targetGoal.copy(_camTargetVec);
    ref.transitionRef.active = true;
    ref.requestRender();
  }, [activeFloor, cameraPreset]);

  const floorMetaLabel =
    activeFloor === 'ALL' ? 'All 4 Levels (Stacked View)' : `${getFloorMeta(activeFloor).shortLabel} · ${getFloorMeta(activeFloor).name}`;

  if (webglError) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-8 text-center">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          3D view is unavailable in this browser session.
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Switch to the 2D Floor Grid above to manage all parking bays and floors.
        </p>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-[540px] sm:h-[600px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-950 select-none"
      data-testid="parking-3d-viewport"
      data-active-floor={activeFloor}
    >
      {/* Isolated WebGL canvas container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Minimal top-left orientation label (solid surface, zero backdrop-blur over WebGL) */}
      <div
        className="absolute top-3.5 left-3.5 px-3 py-1.5 rounded-lg text-xs font-medium pointer-events-none border"
        style={{
          backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.9)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: darkMode ? 'rgba(51, 65, 85, 0.9)' : 'rgba(203, 213, 225, 0.9)',
          color: darkMode ? '#f1f5f9' : '#0f172a',
        }}
      >
        <span className="font-semibold">{floorMetaLabel}</span>
        <span className="mx-1.5 opacity-40">·</span>
        <span className="opacity-75">Drag to orbit · Scroll to zoom · Click bay</span>
      </div>

      {/* Hover inspection readout (bottom-left above dock when hovering a 3D bay) */}
      {hoveredSlot && (
        <div
          className="absolute top-3.5 right-3.5 px-3.5 py-2 rounded-lg text-xs border pointer-events-none max-w-[230px]"
          style={{
            backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.96)',
            borderColor: STATUS_COLORS[getEffectiveSlotStatus(hoveredSlot)] || '#10b981',
            color: darkMode ? '#f8fafc' : '#0f172a',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono font-bold text-sm">{hoveredSlot.slotCode}</span>
            <span className="capitalize font-medium opacity-80">
              {getEffectiveSlotStatus(hoveredSlot)}
            </span>
          </div>
          <p className="text-[11px] opacity-75 mt-0.5 truncate">
            {normalizeFloorCode(hoveredSlot)} · {hoveredSlot.flatNumber ? `Flat ${hoveredSlot.flatNumber}` : hoveredSlot.label}
          </p>
          {hoveredSlot.activeSession && (
            <p className="font-mono text-[11px] font-semibold mt-1">
              {hoveredSlot.activeSession.vehiclePlate}
            </p>
          )}
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[min(920px,96%)] w-max flex flex-col items-center z-10">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          aria-expanded={dockOpen}
          aria-label={dockOpen ? 'Hide 3D controls' : 'Show 3D controls'}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg text-[11px] font-medium border border-b-0 transition-colors whitespace-nowrap"
          style={{
            backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)',
            borderColor: darkMode ? 'rgba(51, 65, 85, 0.9)' : 'rgba(203, 213, 225, 0.9)',
            color: darkMode ? '#e2e8f0' : '#334155',
          }}
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          {dockOpen ? 'Hide Controls' : 'Show Controls'}
        </button>

        {dockOpen && (
          <div
            className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3.5 px-3.5 py-2.5 rounded-xl border shadow-lg"
            style={{
              backgroundColor: darkMode ? 'rgba(15, 23, 42, 0.94)' : 'rgba(255, 255, 255, 0.95)',
              borderColor: darkMode ? 'rgba(51, 65, 85, 0.9)' : 'rgba(203, 213, 225, 0.9)',
              color: darkMode ? '#f1f5f9' : '#0f172a',
            }}
          >
            {/* Floor Switcher */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => onFloorChange('ALL')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  activeFloor === 'ALL'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                All
              </button>
              {PARKING_FLOORS.map((f) => (
                <button
                  key={f.code}
                  type="button"
                  onClick={() => onFloorChange(f.code)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    activeFloor === f.code
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {f.shortLabel}
                </button>
              ))}
            </div>

            {/* Camera Presets */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                type="button"
                onClick={() => setCameraPreset('iso')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  cameraPreset === 'iso'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Iso
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('top')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  cameraPreset === 'top'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Top
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('gate')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  cameraPreset === 'gate'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                Gate
              </button>
              <button
                type="button"
                aria-label="Reset camera view"
                onClick={() => {
                  const ref = sceneRefs.current;
                  if (!ref) return;
                  const goal = getCameraGoal('iso', activeFloor, floorSpacing);
                  setCameraPreset('iso');
                  ref.transitionRef.posGoal.set(...goal.pos);
                  ref.transitionRef.targetGoal.set(...goal.target);
                  ref.transitionRef.active = true;
                  ref.requestRender();
                }}
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Exploded Stack Gap slider (only relevant in stacked All-Levels mode) */}
            {activeFloor === 'ALL' && (
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                <span>Stack</span>
                <input
                  type="range"
                  min={4.6}
                  max={10.5}
                  step={0.2}
                  value={floorSpacing}
                  onChange={(e) => setFloorSpacing(Number(e.target.value))}
                  className="w-20 accent-emerald-600 cursor-pointer"
                  aria-label="Floor stack spacing"
                />
              </label>
            )}

            {/* Static Color Legend */}
            <div className="hidden md:flex items-center gap-2.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 pl-2 border-l border-slate-200 dark:border-slate-700">
              {[
                { label: 'Free', color: STATUS_COLORS.available },
                { label: 'Occupied', color: STATUS_COLORS.occupied },
                { label: 'Overstay', color: STATUS_COLORS.overstay },
                { label: 'Reserved', color: STATUS_COLORS.reserved },
                { label: 'Maint.', color: STATUS_COLORS.maintenance },
              ].map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    className="w-2.5 h-2.5 rounded-sm inline-block"
                    style={{ backgroundColor: l.color }}
                  />
                  {l.label}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
