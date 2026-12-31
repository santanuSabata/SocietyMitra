import * as THREE from 'three';

export interface ParkingTextureSet {
  concreteDark: THREE.CanvasTexture;
  concreteLight: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  dispose: () => void;
}

export function createParkingTextures(maxAnisotropy: number): ParkingTextureSet {
  const mkNoiseFloor = (bg: string, speckLight: string, speckDark: string, laneColor: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    // Deterministic aggregate grain
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i += 1) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 0.8 + rand() * 1.9;
      ctx.fillStyle = rand() > 0.5 ? speckLight : speckDark;
      ctx.fillRect(x, y, r, r);
    }

    // Subtle expansion joint grid
    ctx.strokeStyle = laneColor;
    ctx.lineWidth = 1.5;
    for (let p = 0; p < 512; p += 128) {
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(512, p);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 3);
    tex.anisotropy = maxAnisotropy;
    return tex;
  };

  const concreteLight = mkNoiseFloor('#cfd6df', 'rgba(255,255,255,0.22)', 'rgba(71,85,105,0.14)', 'rgba(100,116,139,0.22)');
  const concreteDark = mkNoiseFloor('#242d3b', 'rgba(148,163,184,0.12)', 'rgba(2,6,23,0.32)', 'rgba(71,85,105,0.25)');

  // Linear bump texture for concrete roughness feel
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  let bSeed = 1337;
  const bRand = () => {
    bSeed = (bSeed * 16807) % 2147483647;
    return (bSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 3600; i += 1) {
    const v = Math.floor(96 + bRand() * 64);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(bRand() * 256, bRand() * 256, 2, 2);
  }
  const asphaltBump = new THREE.CanvasTexture(bumpCanvas);
  asphaltBump.wrapS = THREE.RepeatWrapping;
  asphaltBump.wrapT = THREE.RepeatWrapping;
  asphaltBump.repeat.set(6, 4);

  // Soft radial contact shadow under vehicles
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 128;
  shCanvas.height = 128;
  const sCtx = shCanvas.getContext('2d')!;
  const grad = sCtx.createRadialGradient(64, 64, 14, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(shCanvas);

  // Yellow/black safety pillar stripe
  const hzCanvas = document.createElement('canvas');
  hzCanvas.width = 128;
  hzCanvas.height = 128;
  const hCtx = hzCanvas.getContext('2d')!;
  hCtx.fillStyle = '#eab308';
  hCtx.fillRect(0, 0, 128, 128);
  hCtx.fillStyle = '#1e293b';
  for (let i = -128; i < 256; i += 32) {
    hCtx.beginPath();
    hCtx.moveTo(i, 0);
    hCtx.lineTo(i + 16, 0);
    hCtx.lineTo(i - 112, 128);
    hCtx.lineTo(i - 128, 128);
    hCtx.closePath();
    hCtx.fill();
  }
  const hazardStripe = new THREE.CanvasTexture(hzCanvas);
  hazardStripe.colorSpace = THREE.SRGBColorSpace;
  hazardStripe.anisotropy = maxAnisotropy;

  return {
    concreteDark,
    concreteLight,
    asphaltBump,
    contactShadow,
    hazardStripe,
    dispose: () => {
      concreteDark.dispose();
      concreteLight.dispose();
      asphaltBump.dispose();
      contactShadow.dispose();
      hazardStripe.dispose();
    },
  };
}

export function createBayDecalTexture(
  slotCode: string,
  subLabel: string,
  statusColor: string,
  slotType: string,
  darkMode: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 448;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 256, 448);

  // Subtle bay floor wash
  ctx.fillStyle = darkMode ? 'rgba(15, 23, 42, 0.42)' : 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(10, 10, 236, 428);

  // Status tinted stripe inside stall front edge
  ctx.fillStyle = statusColor;
  ctx.fillRect(14, 14, 228, 22);

  // Crisp perimeter lines
  ctx.strokeStyle = statusColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 232, 424);

  // Slot code near aisle edge
  ctx.fillStyle = darkMode ? '#f8fafc' : '#0f172a';
  ctx.font = 'bold 46px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(slotCode, 128, 378);

  if (subLabel) {
    ctx.fillStyle = darkMode ? '#cbd5e1' : '#334155';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(subLabel.slice(0, 14), 128, 414);
  }

  // Subtle bay emblem in middle
  ctx.strokeStyle = statusColor;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 6;
  if (slotType === 'ev_bay') {
    ctx.beginPath();
    ctx.moveTo(142, 150);
    ctx.lineTo(106, 214);
    ctx.lineTo(132, 214);
    ctx.lineTo(116, 274);
    ctx.lineTo(156, 204);
    ctx.lineTo(128, 204);
    ctx.closePath();
    ctx.fillStyle = statusColor;
    ctx.fill();
  } else if (slotType === 'two_wheeler') {
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillStyle = statusColor;
    ctx.fillText('2W', 128, 210);
  } else if (slotType === 'visitor') {
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillStyle = statusColor;
    ctx.fillText('V', 128, 210);
  } else {
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.fillStyle = statusColor;
    ctx.fillText('P', 128, 210);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createFloorSignTexture(
  code: string,
  name: string,
  accentHex: string,
  occupancyText: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 156, 192);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 82px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 78, 98);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
  ctx.fillText(name, 182, 72);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 28px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(occupancyText, 182, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createAisleArrowTexture(darkMode: boolean, maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  ctx.fillStyle = darkMode ? 'rgba(226, 232, 240, 0.55)' : 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.moveTo(28, 48);
  ctx.lineTo(176, 48);
  ctx.lineTo(176, 22);
  ctx.lineTo(238, 64);
  ctx.lineTo(176, 106);
  ctx.lineTo(176, 80);
  ctx.lineTo(28, 80);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

const VEHICLE_PAINTS = [
  0x2563eb, // cobalt
  0xe2e8f0, // pearl white
  0x0d9488, // teal EV
  0x475569, // graphite
  0xbe123c, // crimson
  0xd97706, // amber copper
  0x059669, // emerald
  0x334155, // slate metallic
];

function pickPaintColor(seedText: string, vehicleType: string): number {
  if (vehicleType === 'ev') return 0x0ea5e9;
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return VEHICLE_PAINTS[hash % VEHICLE_PAINTS.length];
}

function addWheelPair(
  group: THREE.Group,
  xOffset: number,
  yRadius: number,
  zPos: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  width = 0.24
) {
  const tireGeo = new THREE.CylinderGeometry(yRadius, yRadius, width, 16);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(yRadius * 0.58, yRadius * 0.58, width + 0.02, 10);
  rimGeo.rotateZ(Math.PI / 2);

  [-xOffset, xOffset].forEach((side) => {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(side, yRadius, zPos);
    tire.castShadow = true;
    group.add(tire);

    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(side, yRadius, zPos);
    group.add(rim);
  });
}

/**
 * Composite 8–10 part procedural vehicle anchored at bottom-center (y = 0)
 * facing +Z so rotating by bay.rotY points the front toward the driving aisle.
 */
export function buildVehicleGroup(
  vehicleType: string,
  plate: string,
  contactShadowTex: THREE.Texture,
  isOverstay = false
): THREE.Group {
  const group = new THREE.Group();
  const isTwoWheeler = vehicleType === 'two_wheeler';
  const isEv = vehicleType === 'ev';
  const paintHex = isOverstay ? 0xd97706 : pickPaintColor(plate || 'SM', vehicleType);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.45,
    roughness: 0.28,
    clearcoat: 0.75,
    clearcoatRoughness: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.15,
    roughness: 0.78,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    metalness: 0.65,
    roughness: 0.12,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.05,
    roughness: 0.92,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.85,
    roughness: 0.22,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: isEv ? 0x38bdf8 : 0xfde68a,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.8,
    roughness: 0.25,
  });

  // Ground contact shadow disc
  const shadowGeo = new THREE.PlaneGeometry(isTwoWheeler ? 1.25 : 2.35, isTwoWheeler ? 2.5 : 4.45);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.025;
  group.add(shadowPlane);

  if (isTwoWheeler) {
    // 2 wheels
    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.14, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const fWheel = new THREE.Mesh(wheelGeo, tireMat);
    fWheel.position.set(0, 0.28, 0.62);
    fWheel.castShadow = true;
    group.add(fWheel);

    const rWheel = new THREE.Mesh(wheelGeo, tireMat);
    rWheel.position.set(0, 0.28, -0.58);
    rWheel.castShadow = true;
    group.add(rWheel);

    // Lower deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.05), trimMat);
    deck.position.set(0, 0.24, 0.02);
    deck.castShadow = true;
    group.add(deck);

    // Body rear cowling
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.44, 0.78), bodyMat);
    body.position.set(0, 0.56, -0.34);
    body.castShadow = true;
    group.add(body);

    // Seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.72), trimMat);
    seat.position.set(0, 0.82, -0.22);
    group.add(seat);

    // Front fairing / apron
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.3), bodyMat);
    front.position.set(0, 0.62, 0.46);
    front.rotation.x = -0.18;
    front.castShadow = true;
    group.add(front);

    // Handlebar
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.68, 8), rimMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.98, 0.38);
    group.add(bar);

    // Headlamp
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.06), headMat);
    lamp.position.set(0, 0.9, 0.58);
    group.add(lamp);

    // Tail lamp
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.06), tailMat);
    tail.position.set(0, 0.66, -0.74);
    group.add(tail);

    return group;
  }

  // Car / EV SUV composite model
  const bodyW = isEv ? 1.82 : 1.76;
  const bodyL = isEv ? 3.85 : 3.92;
  const bodyH = isEv ? 0.64 : 0.56;
  const baseBottomY = 0.28;

  // Lower rocker/skid chassis
  const rocker = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.04, 0.18, bodyL - 0.1), trimMat);
  rocker.position.set(0, baseBottomY + 0.06, 0);
  rocker.castShadow = true;
  group.add(rocker);

  // Main painted hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyL), bodyMat);
  hull.position.set(0, baseBottomY + bodyH / 2 + 0.08, 0);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Cabin greenhouse
  const cabinL = isEv ? 2.25 : 1.98;
  const cabinH = isEv ? 0.58 : 0.5;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.24, cabinH, cabinL), glassMat);
  cabin.position.set(0, baseBottomY + bodyH + cabinH / 2 + 0.04, -0.18);
  cabin.castShadow = true;
  group.add(cabin);

  // Roof cap
  const roof = new THREE.Mesh(new THREE.BoxGeometry(bodyW - 0.28, 0.08, cabinL - 0.22), bodyMat);
  roof.position.set(0, baseBottomY + bodyH + cabinH + 0.06, -0.2);
  roof.castShadow = true;
  group.add(roof);

  // Subtle side mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.18, 0.1, 0.16);
  [-1, 1].forEach((dir) => {
    const mirror = new THREE.Mesh(mirrorGeo, bodyMat);
    mirror.position.set(dir * (bodyW / 2 + 0.07), baseBottomY + bodyH + 0.18, 0.6);
    group.add(mirror);
  });

  // Wheels
  const wheelY = 0.34;
  addWheelPair(group, bodyW / 2 - 0.04, wheelY, 1.24, tireMat, rimMat);
  addWheelPair(group, bodyW / 2 - 0.04, wheelY, -1.24, tireMat, rimMat);

  // Front headlights
  const hlGeo = isEv
    ? new THREE.BoxGeometry(bodyW - 0.34, 0.09, 0.08)
    : new THREE.BoxGeometry(0.38, 0.12, 0.08);
  if (isEv) {
    const bar = new THREE.Mesh(hlGeo, headMat);
    bar.position.set(0, baseBottomY + bodyH * 0.68, bodyL / 2 + 0.01);
    group.add(bar);
  } else {
    [-0.58, 0.58].forEach((hx) => {
      const hl = new THREE.Mesh(hlGeo, headMat);
      hl.position.set(hx, baseBottomY + bodyH * 0.68, bodyL / 2 + 0.01);
      group.add(hl);
    });
  }

  // Rear taillights
  const tlGeo = new THREE.BoxGeometry(0.42, 0.11, 0.08);
  [-0.56, 0.56].forEach((tx) => {
    const tl = new THREE.Mesh(tlGeo, tailMat);
    tl.position.set(tx, baseBottomY + bodyH * 0.72, -bodyL / 2 - 0.01);
    group.add(tl);
  });

  // EV roof rails accent
  if (isEv) {
    const railGeo = new THREE.BoxGeometry(0.06, 0.06, cabinL - 0.45);
    [-0.64, 0.64].forEach((rx) => {
      const rail = new THREE.Mesh(railGeo, rimMat);
      rail.position.set(rx, baseBottomY + bodyH + cabinH + 0.12, -0.2);
      group.add(rail);
    });
  }

  return group;
}

export function buildEvChargerPedestal(isCharging: boolean): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.45 });
  const ledColor = isCharging ? 0x10b981 : 0x38bdf8;
  const ledMat = new THREE.MeshStandardMaterial({
    color: ledColor,
    emissive: ledColor,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.42), baseMat);
  plinth.position.y = 0.07;
  group.add(plinth);

  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.25, 0.22), bodyMat);
  stand.position.y = 0.76;
  stand.castShadow = true;
  group.add(stand);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.03), ledMat);
  screen.position.set(0, 1.05, 0.115);
  group.add(screen);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.26), ledMat);
  cap.position.y = 1.42;
  group.add(cap);

  if (isCharging) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.17, 0.92, 0.04),
      new THREE.Vector3(0.45, 0.45, 0.28),
      new THREE.Vector3(0.25, 0.35, 0.68),
      new THREE.Vector3(0.05, 0.58, 0.95),
    ]);
    const cable = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 12, 0.025, 6, false),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 })
    );
    group.add(cable);
  }

  return group;
}

export function buildSafetyCone(): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.55 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.42), baseMat);
  base.position.y = 0.025;
  group.add(base);

  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.62, 10), coneMat);
  cone.position.y = 0.36;
  cone.castShadow = true;
  group.add(cone);

  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, 0.11, 10), stripeMat);
  band.position.y = 0.38;
  group.add(band);

  return group;
}

export function buildGateBooth(): THREE.Group {
  const group = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.4, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.7 });
  const armMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.4 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), wallMat);
  cabin.position.y = 1.1;
  cabin.castShadow = true;
  group.add(cabin);

  const windowBand = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.8, 1.5), glassMat);
  windowBand.position.y = 1.38;
  group.add(windowBand);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.22, 2.35), roofMat);
  roof.position.y = 2.32;
  roof.castShadow = true;
  group.add(roof);

  // Boom barrier post & arm
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.95, 0.32), postMat);
  pedestal.position.set(1.5, 0.475, 0);
  pedestal.castShadow = true;
  group.add(pedestal);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.09, 0.09), armMat);
  arm.position.set(3.4, 0.86, 0);
  group.add(arm);

  return group;
}

export function buildStylizedTree(): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x785038, roughness: 0.92 });
  const leafMatA = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 });
  const leafMatB = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.78 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 1.5, 8), trunkMat);
  trunk.position.y = 0.75;
  trunk.castShadow = true;
  group.add(trunk);

  const crownA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), leafMatA);
  crownA.position.set(0, 2.1, 0);
  crownA.castShadow = true;
  group.add(crownA);

  const crownB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), leafMatB);
  crownB.position.set(0.35, 2.65, 0.18);
  group.add(crownB);

  return group;
}
