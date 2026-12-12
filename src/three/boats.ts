import * as THREE from 'three';
import { BoatKind, BoatState } from '../types/game';
import { getOceanWaveState, toThreeX, toThreeZ, WORLD_SCALE } from './terrain';

export interface BoatVisualHandle {
  id: string;
  kind: BoatKind;
  root: THREE.Group;
  hullGroup: THREE.Group;
  helmLocalPos: THREE.Vector3;
  helmWheel: THREE.Object3D;
  propellers: THREE.Object3D[];
  rudders: THREE.Object3D[];
  wakeLeft: THREE.Mesh;
  wakeRight: THREE.Mesh;
  collarFoam: THREE.Mesh;
  lanternMat: THREE.MeshStandardMaterial;
  sprayPoints: THREE.Points;
  sprayPosAttr: THREE.BufferAttribute;
  sprayVel: Float32Array;
  sprayLife: Float32Array;
  dispose: () => void;
}

const _tmpVec = new THREE.Vector3();

function createBoatTeakTexture(maxAnisotropy = 8, tint: 'warm' | 'emerald' = 'warm'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = tint === 'warm' ? '#8c5326' : '#7a4b24';
  ctx.fillRect(0, 0, size, size);

  const plankCount = 12;
  const pw = size / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const x = i * pw;
    ctx.fillStyle = i % 2 === 0 ? (tint === 'warm' ? '#9e6231' : '#89552a') : tint === 'warm' ? '#854d21' : '#73441e';
    ctx.fillRect(x, 0, pw - 2, size);

    // Wood grain lines
    ctx.fillStyle = 'rgba(42, 20, 6, 0.22)';
    for (let g = 0; g < 3; g++) {
      ctx.fillRect(x + 3 + g * 5, 0, 1.3, size);
    }
    // Caulk seam
    ctx.fillStyle = '#29170a';
    ctx.fillRect(x + pw - 2, 0, 2, size);
  }
  // Cross deck plank joins
  ctx.fillStyle = 'rgba(32, 16, 6, 0.55)';
  for (let y = 32; y < size; y += 64) {
    ctx.fillRect(0, y, size, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.repeat.set(1.5, 2.5);
  return tex;
}

function createHullExtrusion(halfWidth: number, halfLength: number, bowSharpness: number, depth: number): THREE.BufferGeometry {
  // Plan view silhouette centered at origin, bow facing +Y in 2D shape (rotated to +Z in 3D)
  const shape = new THREE.Shape();
  const sternW = halfWidth * 0.78;
  const midW = halfWidth;
  shape.moveTo(-sternW, -halfLength);
  shape.lineTo(sternW, -halfLength);
  shape.quadraticCurveTo(midW * 1.06, -halfLength * 0.15, midW, halfLength * 0.28);
  shape.quadraticCurveTo(midW * 0.72, halfLength * 0.78, 0, halfLength * bowSharpness);
  shape.quadraticCurveTo(-midW * 0.72, halfLength * 0.78, -midW, halfLength * 0.28);
  shape.quadraticCurveTo(-midW * 1.06, -halfLength * 0.15, -sternW, -halfLength);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 14,
  });
  // Extrude builds along +Z; rotate so shape +Y becomes 3D +Z (bow forward) and extrusion depth goes along -Y..0
  geo.rotateX(Math.PI / 2);
  geo.translate(0, depth * 0.52, 0);
  geo.computeVertexNormals();
  return geo;
}

function buildSpokedWheel(brassMat: THREE.Material, woodMat: THREE.Material): THREE.Group {
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.028, 8, 20), woodMat);
  const innerBrass = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.014, 6, 16), brassMat);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 10), brassMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(rim, innerBrass, hub);

  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.48, 6), brassMat);
    spoke.rotation.z = (i / 6) * Math.PI;
    wheel.add(spoke);
  }
  return wheel;
}

function buildPropellerAssembly(
  metalMat: THREE.Material,
  bronzeMat: THREE.Material
): { housing: THREE.Group; propSpin: THREE.Group; rudder: THREE.Group } {
  const housing = new THREE.Group();

  const cowling = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.42), metalMat);
  cowling.position.set(0, 0.46, -0.08);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.65, 0.22), metalMat);
  leg.position.set(0, 0.04, -0.1);
  housing.add(cowling, leg);

  const rudder = new THREE.Group();
  rudder.position.set(0, -0.18, -0.18);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.22), metalMat);
  fin.position.set(0, 0, -0.09);
  rudder.add(fin);

  const propSpin = new THREE.Group();
  propSpin.position.set(0, -0.22, -0.22);
  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.14, 8), bronzeMat);
  boss.rotation.x = Math.PI / 2;
  propSpin.add(boss);
  for (let b = 0; b < 3; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.17, 0.018), bronzeMat);
    const ang = (b / 3) * Math.PI * 2;
    blade.position.set(Math.cos(ang) * 0.09, Math.sin(ang) * 0.09, -0.02);
    blade.rotation.z = ang + Math.PI / 2;
    blade.rotation.x = 0.45;
    propSpin.add(blade);
  }
  rudder.add(propSpin);
  housing.add(rudder);

  return { housing, propSpin, rudder };
}

export function createBoatMesh(id: string, kind: BoatKind, maxAnisotropy = 8): BoatVisualHandle {
  const root = new THREE.Group();
  const hullGroup = new THREE.Group();
  root.add(hullGroup);

  const teakTex = createBoatTeakTexture(maxAnisotropy, kind === 'cruiser' ? 'warm' : 'emerald');
  const deckMat = new THREE.MeshStandardMaterial({
    map: teakTex,
    roughness: 0.62,
    metalness: 0.06,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#eab308',
    metalness: 0.85,
    roughness: 0.24,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.88,
    roughness: 0.2,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.72,
    roughness: 0.34,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    metalness: 0.82,
    roughness: 0.28,
  });
  const woodTrimMat = new THREE.MeshStandardMaterial({
    color: kind === 'cruiser' ? '#6d3917' : '#582f12',
    roughness: 0.56,
    metalness: 0.06,
  });
  const cushionMat = new THREE.MeshStandardMaterial({
    color: kind === 'cruiser' ? '#f8fafc' : '#d6b382',
    roughness: 0.74,
  });
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });

  const propellers: THREE.Object3D[] = [];
  const rudders: THREE.Object3D[] = [];
  let helmWheel: THREE.Object3D;
  let helmLocalPos: THREE.Vector3;

  if (kind === 'cruiser') {
    // Cruiser ("Mariner's Sovereign"): sculpted ivory upper hull, navy lower keel, teak deck, cabin awning & twin outboards
    const hullLowerMat = new THREE.MeshStandardMaterial({
      color: '#13314f',
      roughness: 0.38,
      metalness: 0.18,
    });
    const hullUpperMat = new THREE.MeshStandardMaterial({
      color: '#f1f5f9',
      roughness: 0.32,
      metalness: 0.12,
    });

    const keelMesh = new THREE.Mesh(createHullExtrusion(0.96, 2.72, 1.08, 0.58), hullLowerMat);
    keelMesh.position.y = -0.18;
    keelMesh.castShadow = true;
    keelMesh.receiveShadow = true;

    const freeboardMesh = new THREE.Mesh(createHullExtrusion(1.06, 2.82, 1.09, 0.44), hullUpperMat);
    freeboardMesh.position.y = 0.28;
    freeboardMesh.castShadow = true;
    freeboardMesh.receiveShadow = true;

    const deckInset = new THREE.Mesh(createHullExtrusion(0.84, 2.38, 1.02, 0.14), deckMat);
    deckInset.position.y = 0.52;
    deckInset.receiveShadow = true;

    // Brass rub rail & bow stem plate
    const rubRail = new THREE.Mesh(createHullExtrusion(1.09, 2.85, 1.09, 0.07), brassMat);
    rubRail.position.y = 0.54;

    // Transom & Side Gunwales
    const sternWall = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.48, 0.18), hullUpperMat);
    sternWall.position.set(0, 0.72, -2.52);

    // Stern bench & Bow lounger cushions
    const sternSeat = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.26, 0.58), cushionMat);
    sternSeat.position.set(0, 0.68, -2.02);
    const sternBack = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.36, 0.14), cushionMat);
    sternBack.position.set(0, 0.94, -2.26);

    const bowSeat = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.22, 1.15), cushionMat);
    bowSeat.position.set(0, 0.66, 1.48);

    // Helm Console & Compass
    const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.84, 0.58), woodTrimMat);
    consoleBody.position.set(0, 0.86, 0.26);
    consoleBody.castShadow = true;

    const dashPanel = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.18, 0.34), darkMetalMat);
    dashPanel.position.set(0, 1.24, 0.16);
    dashPanel.rotation.x = -0.42;

    const compassDome = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), brassMat);
    compassDome.position.set(0.22, 1.32, 0.28);

    const throttleLever = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), chromeMat);
    throttleLever.position.set(0.32, 1.26, 0.08);
    throttleLever.rotation.x = 0.35;

    helmWheel = buildSpokedWheel(brassMat, woodTrimMat);
    helmWheel.position.set(0, 1.18, -0.06);
    helmWheel.rotation.x = -0.45;

    // Captain's leaning helm bench
    const helmSeat = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.18, 0.42), cushionMat);
    helmSeat.position.set(0, 0.88, -0.82);
    const helmLegs = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.42, 0.12), chromeMat);
    helmLegs.position.set(0, 0.64, -0.82);

    // Wrap-around Windshield
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.46,
      roughness: 0.1,
      metalness: 0.25,
    });
    const windGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.54, 0.06), glassMat);
    windGlass.position.set(0, 1.46, 0.56);
    windGlass.rotation.x = -0.38;
    const windFrame = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.06, 0.08), chromeMat);
    windFrame.position.set(0, 1.72, 0.45);

    // Canvas Bimini Sun-Top Canopy on Stainless Stanchions
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#1e3a5f',
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.07, 1.72), canopyMat);
    canopy.position.set(0, 2.34, -0.45);
    canopy.castShadow = true;

    const poleOffsets: [number, number][] = [
      [-0.82, 0.28],
      [0.82, 0.28],
      [-0.82, -1.16],
      [0.82, -1.16],
    ];
    for (const [px, pz] of poleOffsets) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.65, 8), chromeMat);
      pole.position.set(px, 1.5, pz);
      hullGroup.add(pole);
    }

    // Bow Guard Rails & Brass Lantern
    const bowPost = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.34, 8), brassMat);
    bowPost.position.set(0, 0.82, 2.66);
    const bowLamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), lanternMat);
    bowLamp.position.set(0, 1.02, 2.66);

    hullGroup.add(
      keelMesh,
      freeboardMesh,
      deckInset,
      rubRail,
      sternWall,
      sternSeat,
      sternBack,
      bowSeat,
      consoleBody,
      dashPanel,
      compassDome,
      throttleLever,
      helmWheel,
      helmSeat,
      helmLegs,
      windGlass,
      windFrame,
      canopy,
      bowPost,
      bowLamp
    );

    // Twin Outboard Motors + Propellers + Rudders
    [-0.44, 0.44].forEach((ox) => {
      const ob = buildPropellerAssembly(darkMetalMat, bronzeMat);
      ob.housing.position.set(ox, 0.32, -2.76);
      hullGroup.add(ob.housing);
      propellers.push(ob.propSpin);
      rudders.push(ob.rudder);
    });

    helmLocalPos = new THREE.Vector3(0, 0.6, -0.44);
  } else {
    // Outrigger ("Coral Wave Runner"): Handcrafted teak & emerald voyager pirogue with starboard bamboo-teak ama
    const hullOuterMat = new THREE.MeshStandardMaterial({
      color: '#1f6e68',
      roughness: 0.46,
      metalness: 0.14,
    });
    const carvedProwMat = new THREE.MeshStandardMaterial({
      color: '#c98842',
      roughness: 0.52,
      metalness: 0.08,
    });

    const mainHull = new THREE.Mesh(createHullExtrusion(0.64, 2.68, 1.12, 0.66), hullOuterMat);
    mainHull.position.y = -0.08;
    mainHull.castShadow = true;
    mainHull.receiveShadow = true;

    const upperTrim = new THREE.Mesh(createHullExtrusion(0.67, 2.71, 1.12, 0.11), woodTrimMat);
    upperTrim.position.y = 0.56;

    const floorDeck = new THREE.Mesh(createHullExtrusion(0.5, 2.2, 1.04, 0.1), deckMat);
    floorDeck.position.y = 0.36;
    floorDeck.receiveShadow = true;

    // Swept carved prow ornament (+Z)
    const prow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 6), carvedProwMat);
    prow.rotation.x = Math.PI * 0.32;
    prow.position.set(0, 0.84, 2.86);

    // Forward supply crate & coiled rope detail
    const cargoChest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.32, 0.44), woodTrimMat);
    cargoChest.position.set(0, 0.54, 1.25);
    const chestBand = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.46), brassMat);
    chestBand.position.set(0, 0.62, 1.25);
    const ropeCoil = new THREE.Mesh(
      new THREE.TorusGeometry(0.17, 0.045, 7, 14),
      new THREE.MeshStandardMaterial({ color: '#d6b37c', roughness: 0.9 })
    );
    ropeCoil.rotation.x = Math.PI / 2;
    ropeCoil.position.set(0, 0.45, 1.85);

    // Midship Crossbench & Helm Stand
    const midBench = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.36), woodTrimMat);
    midBench.position.set(0, 0.54, 0.38);

    const helmBench = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.14, 0.42), cushionMat);
    helmBench.position.set(0, 0.56, -0.96);

    const helmPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 0.66, 8), woodTrimMat);
    helmPedestal.position.set(0, 0.72, -0.18);

    helmWheel = buildSpokedWheel(brassMat, woodTrimMat);
    helmWheel.position.set(0, 1.04, -0.28);
    helmWheel.rotation.x = -0.35;

    // Starboard Bamboo-Teak Outrigger Ama (+X side) + Two Curved Crossbeams (Aka)
    const amaGroup = new THREE.Group();
    const amaFloat = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 2.95, 6, 12), carvedProwMat);
    amaFloat.rotation.x = Math.PI / 2;
    amaFloat.position.set(1.75, 0.02, 0.05);
    amaFloat.castShadow = true;
    amaGroup.add(amaFloat);

    [0.95, -0.85].forEach((bz) => {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 1.84, 8), woodTrimMat);
      beam.rotation.z = Math.PI / 2;
      beam.position.set(0.88, 0.52, bz);
      beam.castShadow = true;

      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.54, 7), woodTrimMat);
      strut.position.set(1.75, 0.27, bz);

      const lashing = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.12, 8), brassMat);
      lashing.rotation.z = Math.PI / 2;
      lashing.position.set(1.72, 0.52, bz);
      amaGroup.add(beam, strut, lashing);
    });

    // Stern Brass Lantern Post
    const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.05, 8), woodTrimMat);
    lanternPost.position.set(-0.32, 0.96, -2.28);
    const lanternBulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), lanternMat);
    lanternBulb.position.set(-0.32, 1.52, -2.28);
    const lanternCap = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.11, 8), brassMat);
    lanternCap.position.set(-0.32, 1.64, -2.28);

    hullGroup.add(
      mainHull,
      upperTrim,
      floorDeck,
      prow,
      cargoChest,
      chestBand,
      ropeCoil,
      midBench,
      helmBench,
      helmPedestal,
      helmWheel,
      amaGroup,
      lanternPost,
      lanternBulb,
      lanternCap
    );

    const ob = buildPropellerAssembly(darkMetalMat, bronzeMat);
    ob.housing.position.set(0, 0.26, -2.62);
    hullGroup.add(ob.housing);
    propellers.push(ob.propSpin);
    rudders.push(ob.rudder);

    helmLocalPos = new THREE.Vector3(0, 0.48, -0.58);
  }

  // Dynamic Soft-Feathered Surface Wake Ribbons (mounted on root at water plane, flaring aft along -Z)
  const wakeCanvas = document.createElement('canvas');
  wakeCanvas.width = 64;
  wakeCanvas.height = 128;
  const wctx = wakeCanvas.getContext('2d')!;
  const wImg = wctx.createImageData(64, 128);
  for (let y = 0; y < 128; y++) {
    const v = y / 127; // 0 = near transom (+Z), 1 = far wake tail (-Z)
    const alongFade = Math.sin(Math.min(1, v * 3.5) * Math.PI * 0.5) * Math.pow(1 - v, 1.35);
    for (let x = 0; x < 64; x++) {
      const u = Math.abs((x / 63) * 2 - 1);
      const acrossFade = Math.max(0, 1 - u * u);
      const idx = (y * 64 + x) * 4;
      wImg.data[idx] = 232;
      wImg.data[idx + 1] = 248;
      wImg.data[idx + 2] = 255;
      wImg.data[idx + 3] = Math.round(alongFade * acrossFade * 210);
    }
  }
  wctx.putImageData(wImg, 0, 0);
  const wakeTex = new THREE.CanvasTexture(wakeCanvas);
  wakeTex.colorSpace = THREE.SRGBColorSpace;

  const wakeMatLeft = new THREE.MeshBasicMaterial({
    map: wakeTex,
    color: '#e8f9ff',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const wakeMatRight = wakeMatLeft.clone();
  const wakeGeo = new THREE.PlaneGeometry(0.95, 5.4);
  wakeGeo.rotateX(-Math.PI / 2);

  const wakeLeft = new THREE.Mesh(wakeGeo, wakeMatLeft);
  wakeLeft.position.set(-0.68, 0.05, -4.1);
  wakeLeft.rotation.y = 0.24;

  const wakeRight = new THREE.Mesh(wakeGeo, wakeMatRight);
  wakeRight.position.set(0.68, 0.05, -4.1);
  wakeRight.rotation.y = -0.24;

  const collarGeo = new THREE.RingGeometry(kind === 'cruiser' ? 1.15 : 0.82, kind === 'cruiser' ? 1.55 : 1.15, 28);
  collarGeo.rotateX(-Math.PI / 2);
  collarGeo.scale(1.0, 1.0, 2.35);
  const collarMat = new THREE.MeshBasicMaterial({
    color: '#d8f4ff',
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const collarFoam = new THREE.Mesh(collarGeo, collarMat);
  collarFoam.position.set(0, 0.04, 0);

  root.add(wakeLeft, wakeRight, collarFoam);

  // Zero-GC 48-point Spray & Stern Wash Particle Pool attached in local root space
  const sprayCount = 48;
  const sprayPos = new Float32Array(sprayCount * 3);
  const sprayVel = new Float32Array(sprayCount * 3);
  const sprayLife = new Float32Array(sprayCount);
  for (let i = 0; i < sprayCount; i++) {
    sprayPos[i * 3 + 1] = -99;
    sprayLife[i] = 0;
  }
  const sprayGeo = new THREE.BufferGeometry();
  const sprayPosAttr = new THREE.BufferAttribute(sprayPos, 3);
  sprayGeo.setAttribute('position', sprayPosAttr);
  const sprayMat = new THREE.PointsMaterial({
    color: '#f0fbff',
    size: 0.32,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const sprayPoints = new THREE.Points(sprayGeo, sprayMat);
  sprayPoints.frustumCulled = false;
  root.add(sprayPoints);

  return {
    id,
    kind,
    root,
    hullGroup,
    helmLocalPos,
    helmWheel,
    propellers,
    rudders,
    wakeLeft,
    wakeRight,
    collarFoam,
    lanternMat,
    sprayPoints,
    sprayPosAttr,
    sprayVel,
    sprayLife,
    dispose: () => {
      teakTex.dispose();
      wakeTex.dispose();
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    },
  };
}

export function getBoatWorldHelmPosition(
  handle: BoatVisualHandle,
  outVec: THREE.Vector3 = _tmpVec
): THREE.Vector3 {
  handle.hullGroup.updateWorldMatrix(true, false);
  outVec.copy(handle.helmLocalPos).applyMatrix4(handle.hullGroup.matrixWorld);
  return outVec;
}

export function updateBoatVisual(
  handle: BoatVisualHandle,
  boat: BoatState,
  elapsed: number,
  dt: number,
  waveAmp: number,
  nightFactor: number
): void {
  const tx = toThreeX(boat.x);
  const tz = toThreeZ(boat.y);

  // Sync vertical float & surface wave pitch/roll with exact ocean shader wave function
  const wave = getOceanWaveState(tx, tz, elapsed, waveAmp);
  const speedNorm = Math.max(0, Math.min(1, boat.speed / 400));

  // Draft slightly lower when faster? No, boat planes slightly nose-up & rides waves!
  const planeLift = speedNorm * 0.14;
  handle.root.position.set(tx, wave.height + planeLift, tz);

  // Heading: local +Z aligns with world (+cos(heading), 0, +sin(heading)) when rotation.y = PI/2 - heading
  handle.root.rotation.y = Math.PI / 2 - boat.heading;

  // Project world wave slopes into boat-local forward (+Z) and starboard (+X)
  const fwdX = Math.cos(boat.heading);
  const fwdZ = Math.sin(boat.heading);
  const rightX = -fwdZ;
  const rightZ = fwdX;
  const localSlopeFwd = wave.slopeX * fwdX + wave.slopeZ * fwdZ;
  const localSlopeSide = wave.slopeX * rightX + wave.slopeZ * rightZ;

  const wavePitch = Math.atan(localSlopeFwd) * 1.15;
  const waveRoll = Math.atan(localSlopeSide) * (handle.kind === 'outrigger' ? 0.72 : 1.05);

  const bowUpPitch = -speedNorm * 0.085;
  const idleBobPitch = Math.sin(elapsed * 1.9 + boat.x * 0.03) * 0.018;
  const idleBobRoll = Math.cos(elapsed * 1.55 + boat.y * 0.03) * 0.022;
  const turnBankRoll = THREE.MathUtils.clamp(
    boat.turnRate * (0.09 + speedNorm * 0.18),
    -0.24,
    0.24
  );

  handle.hullGroup.rotation.x = wavePitch + bowUpPitch + idleBobPitch;
  handle.hullGroup.rotation.z = -waveRoll + turnBankRoll + idleBobRoll;

  // Helm wheel, rudders, propellers & lantern glow
  handle.helmWheel.rotation.z = THREE.MathUtils.clamp(-boat.turnRate * 0.95, -1.1, 1.1);
  for (let i = 0; i < handle.rudders.length; i++) {
    handle.rudders[i].rotation.y = THREE.MathUtils.clamp(-boat.turnRate * 0.35, -0.5, 0.5);
  }
  const propSpinDelta = (0.8 + boat.speed * 0.14) * dt;
  for (let i = 0; i < handle.propellers.length; i++) {
    handle.propellers[i].rotation.z += boat.speed > 1.5 ? propSpinDelta : dt * 0.4;
  }

  handle.lanternMat.emissiveIntensity = 0.75 + nightFactor * 1.85;

  // Dynamic V-wake ribbons & waterline foam collar
  const wakeOpacity = speedNorm * 0.52;
  const wakeLenScale = 0.4 + speedNorm * 1.55;
  const wakeSpread = 0.72 + speedNorm * 0.42;
  (handle.wakeLeft.material as THREE.MeshBasicMaterial).opacity = wakeOpacity;
  (handle.wakeRight.material as THREE.MeshBasicMaterial).opacity = wakeOpacity;
  handle.wakeLeft.scale.set(0.8 + speedNorm * 0.7, 1, wakeLenScale);
  handle.wakeRight.scale.set(0.8 + speedNorm * 0.7, 1, wakeLenScale);
  handle.wakeLeft.position.set(-wakeSpread, 0.05, -2.5 - wakeLenScale * 1.9);
  handle.wakeRight.position.set(wakeSpread, 0.05, -2.5 - wakeLenScale * 1.9);

  const collarMat = handle.collarFoam.material as THREE.MeshBasicMaterial;
  collarMat.opacity = 0.16 + speedNorm * 0.42 + Math.sin(elapsed * 3.1) * 0.04;
  const collarPulse = 1 + Math.sin(elapsed * 2.8) * 0.03 + speedNorm * 0.12;
  handle.collarFoam.scale.set(collarPulse, 1, collarPulse);

  // Zero-allocation Bow Spray & Stern Rooster-Tail Particles
  const sprayMat = handle.sprayPoints.material as THREE.PointsMaterial;
  sprayMat.opacity = speedNorm > 0.06 ? 0.38 + speedNorm * 0.52 : 0;
  const arr = handle.sprayPosAttr.array as Float32Array;
  const vel = handle.sprayVel;
  const life = handle.sprayLife;
  const count = life.length;

  for (let i = 0; i < count; i++) {
    if (life[i] > 0) {
      life[i] -= dt * (1.25 + speedNorm * 0.7);
      arr[i * 3] += vel[i * 3] * dt;
      arr[i * 3 + 1] += vel[i * 3 + 1] * dt;
      arr[i * 3 + 2] += vel[i * 3 + 2] * dt;
      vel[i * 3 + 1] -= 6.8 * dt;
      if (life[i] <= 0 || arr[i * 3 + 1] < -0.15) {
        arr[i * 3 + 1] = -99;
        life[i] = 0;
      }
    } else if (speedNorm > 0.08 && Math.random() < speedNorm * 0.55) {
      const isBow = i % 3 !== 0;
      const side = Math.random() < 0.5 ? -1 : 1;
      if (isBow) {
        arr[i * 3] = side * (0.42 + Math.random() * 0.25);
        arr[i * 3 + 1] = 0.12;
        arr[i * 3 + 2] = 1.65 + Math.random() * 0.85;
        vel[i * 3] = side * (1.1 + speedNorm * 1.4);
        vel[i * 3 + 1] = 1.4 + speedNorm * 1.8;
        vel[i * 3 + 2] = -0.8 - speedNorm * 1.1;
      } else {
        arr[i * 3] = (Math.random() - 0.5) * 0.7;
        arr[i * 3 + 1] = 0.1;
        arr[i * 3 + 2] = -2.65;
        vel[i * 3] = (Math.random() - 0.5) * 1.1;
        vel[i * 3 + 1] = 1.2 + speedNorm * 1.9;
        vel[i * 3 + 2] = -2.2 - speedNorm * 2.5;
      }
      life[i] = 0.45 + Math.random() * 0.45;
    }
  }
  handle.sprayPosAttr.needsUpdate = true;

  void WORLD_SCALE;
}
