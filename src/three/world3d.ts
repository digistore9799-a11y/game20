import * as THREE from 'three';
import { getRegionBounds } from '../data/gameData';
import {
  AnimalSpecies,
  EnemySpecies,
  GrassDetail,
  ItemId,
  RegionId,
  ResourceNode,
  StructureType,
} from '../types/game';
import {
  CASCADE_STREAM_POINTS,
  getIslandNormalizedDistSq,
  getStormfangDistSq,
  isOnMainSeaBridge,
  MAIN_SEA_BRIDGE,
  MAIN_STREAM_POINTS,
} from '../utils/gameSimulation';
import {
  createProceduralTexture,
  getMainBridgeSurfaceHeight,
  getRegionColorPalette,
  getRegionEllipse,
  getTerrainHeight,
  toThreeX,
  toThreeZ,
  WORLD_SCALE,
} from './terrain';
import { STARTER_ISLAND_ELLIPSE, STORMFANG_ISLAND_ELLIPSE } from '../data/gameData';
import { getPalaceAt } from './palaces';

export interface RegionEnvironmentBundle {
  group: THREE.Group;
  waterUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uNightFactor: { value: number };
    uBoat0: { value: THREE.Vector4 };
    uBoat1: { value: THREE.Vector4 };
  } | null;
  grassUniforms: { uTime: { value: number }; uWind: { value: number } } | null;
  lavaGlowMeshes: THREE.Mesh[];
  dispose: () => void;
}

export interface HeroVisualRefs {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  slashAura: THREE.Mesh;
  torchLight: THREE.PointLight;
  setToolVisual: (toolId: ItemId) => void;
  getToolGroup: () => THREE.Group | null;
}

export interface EnemyVisualRefs {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hpFill: THREE.Mesh;
  windupRing: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
}

export interface StructureVisualRefs {
  root: THREE.Group;
  flameMesh?: THREE.Mesh;
  pointLight?: THREE.PointLight;
  turretHead?: THREE.Group;
}

export interface SharedMaterials {
  bark: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  groundTex: THREE.CanvasTexture;
  barkTex: THREE.CanvasTexture;
  stoneTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  dispose: () => void;
}

export function createSharedMaterials(maxAnisotropy: number, texSize = 512): SharedMaterials {
  const groundTex = createProceduralTexture('ground', maxAnisotropy, texSize);
  const barkTex = createProceduralTexture('bark', maxAnisotropy, texSize);
  const stoneTex = createProceduralTexture('stone', maxAnisotropy, texSize);
  const woodTex = createProceduralTexture('wood', maxAnisotropy, texSize);

  const bark = new THREE.MeshStandardMaterial({
    map: barkTex,
    bumpMap: barkTex,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.04,
  });
  const stone = new THREE.MeshStandardMaterial({
    map: stoneTex,
    bumpMap: stoneTex,
    bumpScale: 0.08,
    roughness: 0.86,
    metalness: 0.08,
  });
  const wood = new THREE.MeshStandardMaterial({
    map: woodTex,
    bumpMap: woodTex,
    bumpScale: 0.04,
    roughness: 0.74,
    metalness: 0.06,
  });

  return {
    bark,
    stone,
    wood,
    groundTex,
    barkTex,
    stoneTex,
    woodTex,
    dispose: () => {
      groundTex.dispose();
      barkTex.dispose();
      stoneTex.dispose();
      woodTex.dispose();
      bark.dispose();
      stone.dispose();
      wood.dispose();
    },
  };
}

export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m.dispose());
    } else if (mat) {
      mat.dispose();
    }
  });
}

function createCurvedGrassBladeGeometry(): THREE.BufferGeometry {
  // 5-blade sculpted botanical tuft (4 curved segments per blade + root-to-tip AO vertex gradient)
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeConfigs = [
    { ang: 0.15, offset: 0.08, lean: 0.28, height: 0.96, width: 0.072 },
    { ang: 1.42, offset: 0.11, lean: 0.34, height: 0.82, width: 0.068 },
    { ang: 2.68, offset: 0.09, lean: 0.26, height: 1.04, width: 0.076 },
    { ang: 3.94, offset: 0.12, lean: 0.32, height: 0.88, width: 0.066 },
    { ang: 5.18, offset: 0.07, lean: 0.22, height: 0.74, width: 0.064 },
  ];
  let vertOffset = 0;

  for (let b = 0; b < bladeConfigs.length; b++) {
    const cfg = bladeConfigs[b];
    const cosA = Math.cos(cfg.ang);
    const sinA = Math.sin(cfg.ang);
    const ox = cosA * cfg.offset;
    const oz = sinA * cfg.offset;

    const segs = 4;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = cfg.width * (1 - Math.pow(t, 1.28) * 0.93);
      const y = t * cfg.height;
      const forward = t * t * cfg.lean;
      const px = ox + cosA * forward;
      const pz = oz + sinA * forward;
      const sideX = -sinA * w;
      const sideZ = cosA * w;

      // Dark grounded AO root -> rich emerald mid -> warm sunlit tip
      const r = 0.34 + t * 0.78;
      const g = 0.44 + t * 0.74;
      const bl = 0.30 + t * 0.52;

      positions.push(px - sideX, y, pz - sideZ);
      uvs.push(0, t);
      colors.push(r, g, bl);

      positions.push(px + sideX, y, pz + sideZ);
      uvs.push(1, t);
      colors.push(r, g, bl);
    }

    for (let s = 0; s < segs; s++) {
      const i0 = vertOffset + s * 2;
      const i1 = i0 + 1;
      const i2 = i0 + 2;
      const i3 = i0 + 3;
      indices.push(i0, i1, i2, i1, i3, i2);
    }
    vertOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildRegionEnvironment(
  region: RegionId,
  grassDetail: GrassDetail,
  waterEffects: boolean,
  shared: SharedMaterials
): RegionEnvironmentBundle {
  const group = new THREE.Group();
  const bounds = getRegionBounds(region);
  const w3 = bounds.width * WORLD_SCALE;
  const h3 = bounds.height * WORLD_SCALE;
  const palette = getRegionColorPalette(region);
  const lavaGlowMeshes: THREE.Mesh[] = [];

  // 1. High-resolution Sculpted Terrain Mesh with Vertex Color Biomes
  const segX = region === 'main' ? 240 : 108;
  const segZ = region === 'main' ? 120 : 80;
  const terrainGeo = new THREE.PlaneGeometry(w3, h3, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(w3 / 2, 0, h3 / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();
  const stormHighColor = new THREE.Color('#2d5939');
  const stormRockColor = new THREE.Color('#424a56');

  for (let i = 0; i < posAttr.count; i++) {
    const tx = posAttr.getX(i);
    const tz = posAttr.getZ(i);
    const wx = tx / WORLD_SCALE;
    const wy = tz / WORLD_SCALE;
    const elev = getTerrainHeight(wx, wy, region);
    posAttr.setY(i, elev);

    const distSq = getIslandNormalizedDistSq(wx, wy, region);
    const isStormfang = region === 'main' && getStormfangDistSq(wx, wy) < 1.05;

    if (region === 'sunken_vault') {
      if (distSq > 0.96) {
        tmpColor.copy(palette.rock);
      } else {
        tmpColor.copy(palette.grassLow).lerp(palette.grassHigh, Math.sin(wx * 0.015) * 0.5 + 0.5);
      }
    } else if (distSq > 0.78 || elev < 0.72) {
      const sandBlend = Math.min(1, Math.max(0, (distSq - 0.72) * 3.5));
      tmpColor.copy(palette.grassLow).lerp(palette.sand, Math.max(0.4, sandBlend));
      // Wet sand darkening along ocean surf zone
      if (distSq > 0.93 && distSq <= 1.03) {
        const wet = Math.min(1, (distSq - 0.93) / 0.08);
        tmpColor.multiplyScalar(1.0 - wet * 0.16);
      }
    } else if (elev > 3.2) {
      const rockBlend = Math.min(1, (elev - 3.2) / 2.2);
      tmpColor
        .copy(isStormfang ? stormHighColor : palette.grassHigh)
        .lerp(isStormfang ? stormRockColor : palette.rock, rockBlend);
    } else {
      const patch =
        (Math.sin(wx * 0.008) * Math.cos(wy * 0.008) + Math.sin((wx + wy) * 0.017) * 0.35) *
          0.38 +
        0.5;
      if (isStormfang) {
        tmpColor.copy(stormHighColor).lerp(palette.grassHigh, Math.max(0, Math.min(1, patch)) * 0.72);
      } else {
        tmpColor.copy(palette.grassLow).lerp(palette.grassHigh, Math.max(0, Math.min(1, patch)));
      }
    }

    // Volcanic ember tint inside Ashpeak caldera
    if (region === 'ashpeak_isle') {
      const dVolc = Math.hypot(wx - 1560, wy - 810);
      if (dVolc < 145) {
        tmpColor.set('#cf421b');
      }
    }

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: shared.groundTex,
    bumpMap: shared.groundTex,
    bumpScale: 0.035,
    vertexColors: true,
    roughness: region === 'sunken_vault' ? 0.85 : 0.93,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Volcanic lava core glow for Ashpeak Isle
  if (region === 'ashpeak_isle') {
    const lavaGeo = new THREE.CircleGeometry(128 * WORLD_SCALE, 32);
    lavaGeo.rotateX(-Math.PI / 2);
    const lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff5722',
      emissive: '#ff3d00',
      emissiveIntensity: 1.8,
      roughness: 0.3,
    });
    const lavaPool = new THREE.Mesh(lavaGeo, lavaMat);
    lavaPool.position.set(toThreeX(1560), 0.75, toThreeZ(810));
    group.add(lavaPool);
    lavaGlowMeshes.push(lavaPool);
  }

  // 2. Upgraded HD Fresnel Ocean & Coastal Water Shader (with Depth Gradient, Breaking Surf & Live Boat Wakes)
  let waterUniforms: RegionEnvironmentBundle['waterUniforms'] = null;
  if (region !== 'sunken_vault') {
    const isMain = region === 'main';
    const waterPad = isMain ? 1100 : 320;
    const segX = isMain ? 160 : 112;
    const segZ = isMain ? 104 : 76;
    const waterGeo = new THREE.PlaneGeometry(w3 + waterPad, h3 + waterPad, segX, segZ);
    waterGeo.rotateX(-Math.PI / 2);
    waterGeo.translate(w3 / 2, 0.0, h3 / 2);

    const activeEll = isMain ? STARTER_ISLAND_ELLIPSE : getRegionEllipse(region);

    waterUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
      uSunColor: { value: new THREE.Color('#fff5dd') },
      uSkyColor: { value: new THREE.Color(palette.skyHorizon) },
      uNightFactor: { value: 0 },
      uBoat0: { value: new THREE.Vector4(-9999, -9999, 0, 0) },
      uBoat1: { value: new THREE.Vector4(-9999, -9999, 0, 0) },
    };
    const waterMat = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        uTime: waterUniforms.uTime,
        uSunDir: waterUniforms.uSunDir,
        uSunColor: waterUniforms.uSunColor,
        uSkyColor: waterUniforms.uSkyColor,
        uNightFactor: waterUniforms.uNightFactor,
        uBoat0: waterUniforms.uBoat0,
        uBoat1: waterUniforms.uBoat1,
        uShallow: { value: new THREE.Color(palette.waterShallow) },
        uDeep: { value: new THREE.Color(palette.waterDeep) },
        uWaveAmp: { value: waterEffects ? 0.21 : 0.05 },
        uPrimaryEllipse: {
          value: new THREE.Vector4(
            activeEll.cx * WORLD_SCALE,
            activeEll.cy * WORLD_SCALE,
            activeEll.rx * WORLD_SCALE,
            activeEll.ry * WORLD_SCALE
          ),
        },
        uStormEllipse: {
          value: new THREE.Vector4(
            STORMFANG_ISLAND_ELLIPSE.cx * WORLD_SCALE,
            STORMFANG_ISLAND_ELLIPSE.cy * WORLD_SCALE,
            STORMFANG_ISLAND_ELLIPSE.rx * WORLD_SCALE,
            STORMFANG_ISLAND_ELLIPSE.ry * WORLD_SCALE
          ),
        },
        uIsMain: { value: isMain ? 1.0 : 0.0 },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uWaveAmp;
        varying vec3 vWorldPos3;
        varying float vWave;
        varying vec3 vNormalApprox;
        void main() {
          vec3 pos = position;
          float a1 = pos.x * 0.34 + uTime * 1.55;
          float b1 = pos.z * 0.30 - uTime * 1.15;
          float a2 = (pos.x * 0.58 - pos.z * 0.44) + uTime * 2.15;
          float a3 = (pos.x * 0.22 + pos.z * 0.62) - uTime * 1.40;
          float a4 = (pos.x * 0.14 + pos.z * 0.18) + uTime * 0.85;
          float w1 = sin(a1) * cos(b1);
          float w2 = sin(a2) * 0.48;
          float w3 = cos(a3) * 0.34;
          float w4 = sin(a4) * 0.42;
          float w = (w1 + w2 + w3 + w4) * uWaveAmp;
          pos.y += w;
          vWave = w;
          float ddx = (cos(a1) * cos(b1) * 0.34
                     + cos(a2) * 0.58 * 0.48
                     - sin(a3) * 0.22 * 0.34
                     + cos(a4) * 0.14 * 0.42) * uWaveAmp;
          float ddz = (-sin(a1) * sin(b1) * 0.30
                     - cos(a2) * 0.44 * 0.48
                     - sin(a3) * 0.62 * 0.34
                     + cos(a4) * 0.18 * 0.42) * uWaveAmp;
          vNormalApprox = normalize(vec3(-ddx, 1.0, -ddz));
          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos3 = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uShallow;
        uniform vec3 uDeep;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform float uNightFactor;
        uniform vec4 uBoat0;
        uniform vec4 uBoat1;
        uniform vec4 uPrimaryEllipse;
        uniform vec4 uStormEllipse;
        uniform float uIsMain;
        varying vec3 vWorldPos3;
        varying float vWave;
        varying vec3 vNormalApprox;

        float boatWakeMask(vec3 wp, vec4 boat, out vec2 rippleDir) {
          rippleDir = vec2(0.0);
          if (boat.x < -5000.0) return 0.0;
          vec2 delta = wp.xz - boat.xy;
          float ch = cos(boat.z);
          float sh = sin(boat.z);
          // fwd along boat heading (+cos, +sin), side perpendicular
          float fwd = delta.x * ch + delta.y * sh;
          float side = -delta.x * sh + delta.y * ch;
          float spd = clamp(boat.w, 0.0, 1.0);

          // Gentle ambient collar ripples around stationary or slow hull
          float hullDist = length(vec2(fwd * 0.52, side * 1.15));
          float ring = smoothstep(2.6, 1.25, hullDist) * (0.35 + 0.65 * sin(hullDist * 7.5 - uTime * 3.8) * 0.5 + 0.5);

          // Kelvin V-wake astern (fwd < 1.2, expands as |fwd| grows)
          float trailLen = mix(2.2, 13.5, spd);
          float astern = clamp((1.0 - fwd) / max(0.01, trailLen), 0.0, 1.0);
          float inTrail = step(fwd, 1.2) * (1.0 - smoothstep(0.55, 1.0, astern));
          float vArm = 0.72 + max(0.0, 1.0 - fwd) * 0.34;
          float vEdge = smoothstep(0.65, 0.08, abs(abs(side) - vArm));
          float centerWash = smoothstep(0.85, 0.05, abs(side)) * smoothstep(0.85, 0.0, astern);
          float wakeWaves = 0.55 + 0.45 * sin(fwd * 2.8 + uTime * (4.0 + spd * 8.0));
          float wake = (ring * 0.42 + (vEdge * 0.75 + centerWash * 0.9) * inTrail * spd * wakeWaves);
          if (wake > 0.01) {
            rippleDir = normalize(delta + vec2(0.0001)) * wake * (0.28 + spd * 0.5);
          }
          return clamp(wake, 0.0, 1.0);
        }

        void main() {
          vec2 rDir0 = vec2(0.0);
          vec2 rDir1 = vec2(0.0);
          float wake0 = boatWakeMask(vWorldPos3, uBoat0, rDir0);
          float wake1 = boatWakeMask(vWorldPos3, uBoat1, rDir1);
          float boatChurn = clamp(wake0 + wake1, 0.0, 1.0);

          float r1 = sin(vWorldPos3.x * 1.35 + uTime * 2.4) * cos(vWorldPos3.z * 1.25 - uTime * 1.9);
          float r2 = sin(vWorldPos3.x * 2.6 - vWorldPos3.z * 2.1 + uTime * 3.1) * 0.5;
          float r3 = cos(vWorldPos3.x * 4.2 + vWorldPos3.z * 3.9 - uTime * 3.8) * 0.25;
          float ripple = r1 + r2 + r3;

          vec3 normalShift = vec3(
            ripple * 0.09 + rDir0.x * 0.35 + rDir1.x * 0.35,
            0.0,
            ripple * -0.08 + rDir0.y * 0.35 + rDir1.y * 0.35
          );
          vec3 n = normalize(vNormalApprox + normalShift);
          vec3 viewDir = normalize(cameraPosition - vWorldPos3);
          float ndotv = max(dot(viewDir, n), 0.0);
          float fresnel = pow(1.0 - ndotv, 3.0);

          // Island coastal depth mask (1.0 near sandy reefs, 0.0 deep open pelagic sea)
          vec2 pNorm = (vWorldPos3.xz - uPrimaryEllipse.xy) / uPrimaryEllipse.zw;
          float dIsland = length(pNorm);
          if (uIsMain > 0.5) {
            vec2 sNorm = (vWorldPos3.xz - uStormEllipse.xy) / uStormEllipse.zw;
            dIsland = min(dIsland, length(sNorm));
          }
          float shoreFactor = 1.0 - smoothstep(0.95, 1.55, dIsland);
          float surfLine = smoothstep(1.11, 1.01, dIsland) * smoothstep(0.92, 1.0, dIsland);
          float surfWave = 0.5 + 0.5 * sin(dIsland * 55.0 - uTime * 2.8 + ripple * 1.4);

          vec3 lightDir = normalize(uSunDir);
          vec3 halfVec = normalize(lightDir + viewDir);
          float specBroad = pow(max(dot(n, halfVec), 0.0), 26.0);
          float specSharp = pow(max(dot(n, halfVec), 0.0), 130.0);

          float foamCrest = smoothstep(0.14, 0.30, vWave + ripple * 0.045);
          float caustic = smoothstep(0.28, 1.0, sin(vWorldPos3.x * 0.9 + uTime * 1.7) * cos(vWorldPos3.z * 0.9 - uTime * 1.3));

          float dayDepthShade = mix(0.68, 1.0, shoreFactor);
          float nightScale = mix(1.0, 0.24, uNightFactor);
          vec3 shallowTint = uShallow * mix(1.0, 0.28, uNightFactor) + vec3(0.06, 0.14, 0.16) * caustic * shoreFactor * (1.0 - uNightFactor);
          vec3 deepTint = uDeep * nightScale * dayDepthShade;

          float colorBlend = clamp(shoreFactor * 0.72 + 0.14 + vWave * 1.7, 0.0, 1.0);
          vec3 waterBase = mix(deepTint, shallowTint, colorBlend);

          // Rich day azure/horizon reflection & subtle moonlit night shimmer
          vec3 skyZenith = mix(uSkyColor * 0.85, vec3(0.03, 0.07, 0.14), uNightFactor);
          vec3 reflCol = mix(skyZenith, uSkyColor * mix(1.08, 0.58, uNightFactor), pow(1.0 - ndotv, 1.4));
          vec3 col = mix(waterBase, reflCol, clamp(fresnel * mix(0.76, 0.44, uNightFactor), 0.0, 0.80));

          float sunStrength = mix(1.0, 0.38, uNightFactor);
          col += uSunColor * (specBroad * 0.28 + specSharp * 0.95) * sunStrength;

          vec3 foamCol = mix(vec3(0.95, 0.99, 1.0), vec3(0.45, 0.56, 0.72), uNightFactor);
          float totalFoam = clamp(foamCrest * 0.36 + surfLine * surfWave * 0.78 + boatChurn * 0.85, 0.0, 1.0);
          col = mix(col, foamCol, totalFoam);

          float shallowAlpha = mix(0.99, 0.78, smoothstep(0.45, 0.92, shoreFactor));
          gl_FragColor = vec4(col, shallowAlpha);
        }
      `,
    });

    const ocean = new THREE.Mesh(waterGeo, waterMat);
    ocean.position.y = 0.0;
    group.add(ocean);
  }

  // Starter Island freshwater stream, ponds + Great Sea Bridge + Stormfang Citadel Ruins
  if (region === 'main') {
    const streamMat = new THREE.MeshStandardMaterial({
      color: '#2bb8eb',
      emissive: '#0a4a6e',
      emissiveIntensity: 0.22,
      roughness: 0.15,
      metalness: 0.18,
      transparent: true,
      opacity: 0.86,
    });
    const addStreamCurve = (pts: [number, number][]) => {
      const curve = new THREE.CatmullRomCurve3(
        pts.map(([x, y]) => {
          const h = Math.max(0.18, getTerrainHeight(x, y, 'main') + 0.12);
          return new THREE.Vector3(toThreeX(x), h, toThreeZ(y));
        })
      );
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 1.15, 6, false), streamMat);
      tube.scale.set(1, 0.16, 1);
      group.add(tube);
    };
    addStreamCurve(MAIN_STREAM_POINTS);
    addStreamCurve(CASCADE_STREAM_POINTS);

    const pondMesh = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.18, 24), streamMat);
    pondMesh.position.set(toThreeX(2160), 0.26, toThreeZ(1360));
    group.add(pondMesh);

    // Stormfang Citadel freshwater pool
    const stormPondMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 0.18, 22), streamMat);
    stormPondMesh.position.set(toThreeX(4860), 0.26, toThreeZ(1680));
    group.add(stormPondMesh);

    // Great Sea Bridge ("Titan's Crossing"): walkable arched timber-and-stone span over open sea
    const bridgeGroup = new THREE.Group();
    const deckWidth3 = MAIN_SEA_BRIDGE.halfWidth * 2 * WORLD_SCALE;
    const bridgeCenterZ3 = toThreeZ(MAIN_SEA_BRIDGE.yCenter);
    const spanX = MAIN_SEA_BRIDGE.xMax - MAIN_SEA_BRIDGE.xMin;
    const segCount = 38;
    const segWorldLen = spanX / segCount;
    const plankLen3 = segWorldLen * WORLD_SCALE + 0.08;
    const ironTrimMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.6,
      roughness: 0.35,
    });
    const lanternFlameMat = new THREE.MeshStandardMaterial({
      color: '#ffd54f',
      emissive: '#ff9100',
      emissiveIntensity: 2.0,
    });

    for (let s = 0; s < segCount; s++) {
      const wx = MAIN_SEA_BRIDGE.xMin + (s + 0.5) * segWorldLen;
      const yDeck = getMainBridgeSurfaceHeight(wx, MAIN_SEA_BRIDGE.yCenter);
      const yNext = getMainBridgeSurfaceHeight(
        Math.min(MAIN_SEA_BRIDGE.xMax, wx + segWorldLen * 0.5),
        MAIN_SEA_BRIDGE.yCenter
      );
      const yPrev = getMainBridgeSurfaceHeight(
        Math.max(MAIN_SEA_BRIDGE.xMin, wx - segWorldLen * 0.5),
        MAIN_SEA_BRIDGE.yCenter
      );
      const slopeAngle = Math.atan2(yNext - yPrev, segWorldLen * WORLD_SCALE);
      const tx = toThreeX(wx);

      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(plankLen3, 0.24, deckWidth3),
        shared.wood
      );
      plank.position.set(tx, yDeck - 0.12, bridgeCenterZ3);
      plank.rotation.z = slopeAngle;
      plank.receiveShadow = true;
      plank.castShadow = true;
      bridgeGroup.add(plank);

      // Edge timber stringers
      [-1, 1].forEach((side) => {
        const zSide = bridgeCenterZ3 + side * (deckWidth3 * 0.5 - 0.18);
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(plankLen3 + 0.04, 0.18, 0.22),
          shared.bark
        );
        rail.position.set(tx, yDeck + 0.92, zSide);
        rail.rotation.z = slopeAngle;
        bridgeGroup.add(rail);

        if (s % 3 === 0) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.14, 0.16, 1.35, 7),
            shared.bark
          );
          post.position.set(tx, yDeck + 0.58, zSide);
          post.castShadow = true;
          bridgeGroup.add(post);

          // Glowing bridge braziers every 6 segments
          if (s % 6 === 0) {
            const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.14, 0.22, 7), ironTrimMat);
            cup.position.set(tx, yDeck + 1.34, zSide);
            const flame = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), lanternFlameMat);
            flame.position.set(tx, yDeck + 1.54, zSide);
            bridgeGroup.add(cup, flame);
          }
        }
      });

      // Deep ocean stone & timber pilings every 4 segments
      if (s % 4 === 2) {
        const pilingHeight = yDeck + 4.0;
        [-1, 1].forEach((side) => {
          const zPile = bridgeCenterZ3 + side * (deckWidth3 * 0.42);
          const pier = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.55, pilingHeight, 8),
            shared.stone
          );
          pier.position.set(tx, yDeck - pilingHeight * 0.5 - 0.18, zPile);
          pier.castShadow = true;
          bridgeGroup.add(pier);
        });
      }
    }

    // Two warm lights illuminating the sea bridge at night
    [3760, 4080].forEach((lx) => {
      const ly = getMainBridgeSurfaceHeight(lx, MAIN_SEA_BRIDGE.yCenter);
      const bLight = new THREE.PointLight('#ff9800', 2.2, 26, 1.35);
      bLight.position.set(toThreeX(lx), ly + 2.4, bridgeCenterZ3);
      bridgeGroup.add(bLight);
    });

    // Twin Stone Arch Gateways at Starter East Beach & Stormfang West Beach
    [MAIN_SEA_BRIDGE.xMin + 24, MAIN_SEA_BRIDGE.xMax - 24].forEach((gx, idx) => {
      const gy = getMainBridgeSurfaceHeight(gx, MAIN_SEA_BRIDGE.yCenter);
      const tx = toThreeX(gx);
      const archPillarH = 4.2;
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, archPillarH, 1.1), shared.stone);
      pL.position.set(tx, gy + archPillarH * 0.5 - 0.2, bridgeCenterZ3 - deckWidth3 * 0.48);
      const pR = pL.clone();
      pR.position.z = bridgeCenterZ3 + deckWidth3 * 0.48;
      const lintel = new THREE.Mesh(
        new THREE.BoxGeometry(1.3, 0.9, deckWidth3 + 1.1),
        shared.stone
      );
      lintel.position.set(tx, gy + archPillarH - 0.1, bridgeCenterZ3);
      const runeGem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: idx === 0 ? '#38bdf8' : '#ef4444',
          emissive: idx === 0 ? '#0284c7' : '#dc2626',
          emissiveIntensity: 1.8,
        })
      );
      runeGem.position.set(tx, gy + archPillarH + 0.65, bridgeCenterZ3);
      bridgeGroup.add(pL, pR, lintel, runeGem);
    });

    group.add(bridgeGroup);

    // Stormfang Citadel Warlord Keep Ruined Battlements around (5260, 1310)
    const keepGroup = new THREE.Group();
    const keepCx = 5260;
    const keepCy = 1310;
    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.88,
      metalness: 0.12,
    });
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.2;
      const rx = keepCx + Math.cos(ang) * 215;
      const ry = keepCy + Math.sin(ang) * 185;
      const rh = getTerrainHeight(rx, ry, 'main');
      const colH = 2.6 + (k % 3) * 1.1;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.35, colH, 1.35), pillarMat);
      pillar.position.set(toThreeX(rx), rh + colH * 0.5 - 0.2, toThreeZ(ry));
      pillar.rotation.y = ang;
      pillar.castShadow = true;
      keepGroup.add(pillar);

      if (k % 2 === 0) {
        const brazier = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 8, 8),
          new THREE.MeshStandardMaterial({
            color: '#ff7043',
            emissive: '#ef4444',
            emissiveIntensity: 2.1,
          })
        );
        brazier.position.set(toThreeX(rx), rh + colH + 0.1, toThreeZ(ry));
        keepGroup.add(brazier);
      }
    }
    const keepLight = new THREE.PointLight('#ff5722', 2.4, 28, 1.4);
    keepLight.position.set(
      toThreeX(keepCx),
      getTerrainHeight(keepCx, keepCy, 'main') + 3.2,
      toThreeZ(keepCy)
    );
    keepGroup.add(keepLight);
    group.add(keepGroup);
  }

  // 3. Instanced Wind-Swaying 3D Grass Tufts (5-blade AO-shaded botanical clusters)
  let grassUniforms: { uTime: { value: number }; uWind: { value: number } } | null = null;
  if (region !== 'sunken_vault' && region !== 'ashpeak_isle') {
    const targetCount =
      grassDetail === 'extreme'
        ? 24000
        : grassDetail === 'ultra'
        ? 16500
        : grassDetail === 'dense'
        ? 9500
        : 4500;
    const regionMultiplier = region === 'main' ? 1.0 : 0.65;
    const maxBlades = Math.round(targetCount * regionMultiplier);

    const grassGeo = createCurvedGrassBladeGeometry();
    grassUniforms = { uTime: { value: 0 }, uWind: { value: 1.0 } };
    const grassMat = new THREE.MeshStandardMaterial({
      color: region === 'shadow_hollow' ? '#587850' : region === 'emerald_jungle' ? '#36b550' : '#73c944',
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = grassUniforms!.uTime;
      shader.uniforms.uWind = grassUniforms!.uWind;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           uniform float uWind;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hFactor = clamp(position.y / 1.05, 0.0, 1.0);
           vec4 worldOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
           float gustWave = sin(uTime * 2.1 + worldOrigin.x * 0.24 + worldOrigin.z * 0.19) * 0.22
                          + cos(uTime * 3.6 + worldOrigin.z * 0.42 - worldOrigin.x * 0.18) * 0.09;
           float breeze = gustWave * uWind;
           transformed.x += breeze * hFactor * hFactor;
           transformed.z += breeze * 0.52 * hFactor * hFactor;`
        );
    };

    const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxBlades);
    grassInst.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let placed = 0;
    let attempts = 0;

    while (placed < maxBlades && attempts < maxBlades * 5) {
      attempts++;
      const wx = 180 + Math.random() * (bounds.width - 360);
      const wy = 180 + Math.random() * (bounds.height - 360);
      if (region === 'main' && (isOnMainSeaBridge(wx, wy) || getPalaceAt(wx, wy))) continue;
      const distSq = getIslandNormalizedDistSq(wx, wy, region);
      if (distSq > 0.76) continue;
      const elev = getTerrainHeight(wx, wy, region);
      if (elev < 0.7 || elev > 4.4) continue;

      dummy.position.set(toThreeX(wx), elev - 0.06, toThreeZ(wy));
      dummy.rotation.set((Math.random() - 0.5) * 0.12, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.12);
      const s = 0.72 + Math.random() * 0.78;
      dummy.scale.set(s, s * (0.82 + Math.random() * 0.55), s);
      dummy.updateMatrix();
      grassInst.setMatrixAt(placed, dummy.matrix);

      const isStormfangSpot = region === 'main' && getStormfangDistSq(wx, wy) < 1.0;
      const baseHue = region === 'shadow_hollow' ? 0.28 : isStormfangSpot ? 0.3 : 0.265;
      const hueShift = (Math.random() - 0.5) * 0.065;
      const lightShift = 0.8 + Math.random() * 0.42;
      tint.setHSL(
        baseHue + hueShift,
        region === 'shadow_hollow' ? 0.34 : isStormfangSpot ? 0.48 : 0.64,
        (isStormfangSpot ? 0.32 : 0.4) * lightShift
      );
      grassInst.setColorAt(placed, tint);
      placed++;
    }

    grassInst.count = placed;
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    group.add(grassInst);

    // 4. Wildflowers & Shoreline Cattail Reeds (InstancedMesh)
    const flowerCount = Math.round(placed * 0.1);
    if (flowerCount > 24) {
      const flowerGeo = new THREE.CylinderGeometry(0.16, 0.05, 0.28, 6);
      flowerGeo.translate(0, 0.3, 0);
      const flowerMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.58,
      });
      const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
      flowerInst.frustumCulled = false;

      const flowerPalette = ['#ffd54f', '#ff8a80', '#80deea', '#f48fb1', '#fff59d', '#c4b5fd'];
      let fPlaced = 0;
      for (let i = 0; i < flowerCount * 4 && fPlaced < flowerCount; i++) {
        const wx = 200 + Math.random() * (bounds.width - 400);
        const wy = 200 + Math.random() * (bounds.height - 400);
        if (region === 'main' && (isOnMainSeaBridge(wx, wy) || getPalaceAt(wx, wy))) continue;
        if (getIslandNormalizedDistSq(wx, wy, region) > 0.72) continue;
        const elev = getTerrainHeight(wx, wy, region);
        if (elev < 0.78 || elev > 3.6) continue;

        dummy.position.set(toThreeX(wx), elev - 0.02, toThreeZ(wy));
        dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
        const fs = 0.72 + Math.random() * 0.62;
        dummy.scale.set(fs, fs, fs);
        dummy.updateMatrix();
        flowerInst.setMatrixAt(fPlaced, dummy.matrix);
        tint.set(flowerPalette[fPlaced % flowerPalette.length]);
        flowerInst.setColorAt(fPlaced, tint);
        fPlaced++;
      }
      flowerInst.count = fPlaced;
      flowerInst.instanceMatrix.needsUpdate = true;
      if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
      flowerInst.computeBoundingSphere();
      group.add(flowerInst);
    }

    // Tall coastal & pondside reeds
    const reedCap = grassDetail === 'extreme' ? 950 : grassDetail === 'ultra' ? 600 : 300;
    const reedGeo = new THREE.ConeGeometry(0.06, 1.35, 5);
    reedGeo.translate(0, 0.66, 0);
    const reedMat = new THREE.MeshStandardMaterial({
      color: '#6ca844',
      roughness: 0.78,
    });
    const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedCap);
    reedInst.frustumCulled = false;
    let rPlaced = 0;
    for (let i = 0; i < reedCap * 8 && rPlaced < reedCap; i++) {
      const wx = 180 + Math.random() * (bounds.width - 360);
      const wy = 180 + Math.random() * (bounds.height - 360);
      if (region === 'main' && (isOnMainSeaBridge(wx, wy) || getPalaceAt(wx, wy))) continue;
      const distSq = getIslandNormalizedDistSq(wx, wy, region);
      const elev = getTerrainHeight(wx, wy, region);
      if ((distSq >= 0.72 && distSq <= 0.95 && elev >= 0.25 && elev <= 0.9) || (elev >= 0.25 && elev <= 0.8)) {
        dummy.position.set(toThreeX(wx), elev - 0.05, toThreeZ(wy));
        dummy.rotation.set((Math.random() - 0.5) * 0.16, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.16);
        const rs = 0.75 + Math.random() * 0.6;
        dummy.scale.set(rs, rs * (0.85 + Math.random() * 0.45), rs);
        dummy.updateMatrix();
        reedInst.setMatrixAt(rPlaced, dummy.matrix);
        rPlaced++;
      }
    }
    if (rPlaced > 0) {
      reedInst.count = rPlaced;
      reedInst.instanceMatrix.needsUpdate = true;
      reedInst.computeBoundingSphere();
      group.add(reedInst);
    } else {
      reedGeo.dispose();
      reedMat.dispose();
    }
  }

  // 5. Distant Horizon Sea-Stacks / Silhouette Cliffs
  if (region !== 'sunken_vault') {
    const rockMat = new THREE.MeshStandardMaterial({
      color: region === 'ashpeak_isle' ? '#2e2726' : '#4a6070',
      roughness: 0.92,
    });
    const stackMargin = region === 'main' ? 350 : 22;
    const seaStackOffsets = [
      [-stackMargin, -stackMargin * 0.75],
      [w3 + stackMargin, -stackMargin * 0.65],
      [w3 + stackMargin * 1.05, h3 + stackMargin * 0.8],
      [-stackMargin * 1.05, h3 + stackMargin * 0.75],
      [w3 * 0.5, -stackMargin * 1.15],
      [w3 * 0.62, h3 + stackMargin * 1.1],
    ];
    seaStackOffsets.forEach(([sx, sz], idx) => {
      const stackGroup = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.ConeGeometry(4.2 + (idx % 3) * 1.4, 8.5 + idx * 1.2, 6),
        rockMat
      );
      base.position.y = 3.2;
      const side = new THREE.Mesh(new THREE.DodecahedronGeometry(2.8, 0), rockMat);
      side.position.set(2.4, 1.2, -1.6);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.5, 5), rockMat);
      peak.position.set(-1.6, 2.2, 1.4);
      stackGroup.add(base, side, peak);
      stackGroup.position.set(sx, -0.5, sz);
      group.add(stackGroup);
    });
  }

  return {
    group,
    waterUniforms,
    grassUniforms,
    lavaGlowMeshes,
    dispose: () => {
      disposeObjectTree(group);
    },
  };
}

export function updateToolAnimation(
  toolGroup: THREE.Group | null,
  bowCharge: number,
  muzzleFlashAmt: number
): void {
  if (!toolGroup) return;
  const flash = toolGroup.userData.muzzleFlash as THREE.Mesh | undefined;
  if (flash) {
    flash.visible = muzzleFlashAmt > 0.08;
    const s = 0.65 + muzzleFlashAmt * 1.15;
    flash.scale.set(s, s, s * 1.45);
  }
  const arrow = toolGroup.userData.nockedArrow as THREE.Group | undefined;
  const strTop = toolGroup.userData.bowStringTop as THREE.Mesh | undefined;
  const strBot = toolGroup.userData.bowStringBot as THREE.Mesh | undefined;
  if (arrow) {
    const pull = THREE.MathUtils.clamp(bowCharge, 0, 1) * 0.36;
    arrow.position.z = 0.24 - pull;
    arrow.position.y = 0.35;
  }
  if (strTop && strBot) {
    const pull = THREE.MathUtils.clamp(bowCharge, 0, 1);
    strTop.rotation.x = pull * 0.48;
    strTop.position.z = -0.05 - pull * 0.14;
    strBot.rotation.x = -pull * 0.48;
    strBot.position.z = -0.05 - pull * 0.14;
  }
}

export function buildToolMesh(toolId: ItemId): THREE.Group {
  const g = new THREE.Group();
  const handleMat = new THREE.MeshStandardMaterial({ color: '#7a451c', roughness: 0.8 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 1.25, 8), handleMat);
  shaft.position.y = 0.55;
  g.add(shaft);

  if (toolId === 'flintlock_pistol' || toolId === 'island_carbine' || toolId === 'blunderbuss_shotgun') {
    shaft.visible = false;
    const woodStockMat = new THREE.MeshStandardMaterial({
      color: toolId === 'island_carbine' ? '#5c3114' : toolId === 'blunderbuss_shotgun' ? '#4a230f' : '#7c431d',
      roughness: 0.54,
      metalness: 0.08,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.28,
      metalness: 0.85,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.25,
      metalness: 0.88,
    });

    // Oriented forward along +Y (or rotated naturally with arm holding it forward along +Z when arm extends)
    const barrelLen = toolId === 'island_carbine' ? 1.48 : toolId === 'blunderbuss_shotgun' ? 1.08 : 0.72;
    const barrelRad = toolId === 'blunderbuss_shotgun' ? 0.082 : toolId === 'island_carbine' ? 0.044 : 0.048;

    // Grip & Stock
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.34, 0.16), woodStockMat);
    grip.position.set(0, 0.12, -0.04);
    grip.rotation.x = -0.35;
    g.add(grip);

    if (toolId !== 'flintlock_pistol') {
      const buttStock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.52), woodStockMat);
      buttStock.position.set(0, 0.24, -0.22);
      buttStock.rotation.x = 0.18;
      const buttPlate = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.17, 0.04), brassMat);
      buttPlate.position.set(0, 0.2, -0.47);
      g.add(buttStock, buttPlate);
    }

    // Wooden Forend & Receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.14, 0.38), brassMat);
    receiver.position.set(0, 0.32, 0.14);
    const forend = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, barrelLen * 0.62), woodStockMat);
    forend.position.set(0, 0.28, 0.28 + barrelLen * 0.26);
    g.add(receiver, forend);

    // Barrel + Flared Blunderbuss Bell or Rifle Sight
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(
        toolId === 'blunderbuss_shotgun' ? barrelRad * 1.55 : barrelRad,
        barrelRad,
        barrelLen,
        12
      ),
      toolId === 'blunderbuss_shotgun' ? brassMat : steelMat
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.36, 0.18 + barrelLen * 0.5);
    g.add(barrel);

    // Barrel bands & Iron sights
    const band = new THREE.Mesh(new THREE.CylinderGeometry(barrelRad + 0.015, barrelRad + 0.015, 0.07, 10), brassMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.34, 0.18 + barrelLen * 0.65);
    const sight = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.06, 0.04), brassMat);
    sight.position.set(0, 0.42, 0.14 + barrelLen);
    const triggerGuard = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.016, 6, 12, Math.PI), brassMat);
    triggerGuard.rotation.y = Math.PI / 2;
    triggerGuard.rotation.z = Math.PI;
    triggerGuard.position.set(0, 0.24, 0.06);
    g.add(band, sight, triggerGuard);

    // Muzzle Flash Sphere (toggled dynamically on shot!)
    const flash = new THREE.Mesh(
      new THREE.OctahedronGeometry(toolId === 'blunderbuss_shotgun' ? 0.34 : 0.24, 1),
      new THREE.MeshBasicMaterial({
        color: '#ffdd66',
        transparent: true,
        opacity: 0.92,
      })
    );
    flash.position.set(0, 0.36, 0.25 + barrelLen);
    flash.visible = false;
    g.add(flash);
    g.userData.muzzleFlash = flash;
  } else if (toolId === 'citadel_blade') {
    shaft.visible = false;
    const hilt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.45, 8),
      new THREE.MeshStandardMaterial({ color: '#4c1d95', roughness: 0.55 })
    );
    hilt.position.y = 0.22;
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.11, 0.14),
      new THREE.MeshStandardMaterial({ color: '#f5b82e', metalness: 0.78, roughness: 0.24 })
    );
    guard.position.y = 0.48;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 1.18, 0.05),
      new THREE.MeshStandardMaterial({
        color: '#ef4444',
        emissive: '#b91c1c',
        emissiveIntensity: 1.15,
        metalness: 0.75,
        roughness: 0.22,
      })
    );
    blade.position.y = 1.08;
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.28, 4),
      new THREE.MeshStandardMaterial({
        color: '#fde047',
        emissive: '#f97316',
        emissiveIntensity: 1.4,
      })
    );
    tip.position.y = 1.8;
    tip.rotation.y = Math.PI / 4;
    g.add(hilt, guard, blade, tip);
  } else if (toolId === 'hunter_bow') {
    shaft.visible = false;
    const limbMat = new THREE.MeshStandardMaterial({ color: '#8f4f20', roughness: 0.58 });
    const gripMat = new THREE.MeshStandardMaterial({ color: '#4c2700', roughness: 0.85 });
    const brassTipMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.78, roughness: 0.26 });

    const bowCurve = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.05, 8, 20, Math.PI * 0.88),
      limbMat
    );
    bowCurve.rotation.z = -Math.PI * 0.44;
    bowCurve.position.set(0, 0.35, 0.16);
    const gripWrap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 8), gripMat);
    gripWrap.position.set(0, 0.35, 0.77);

    // Split top & bottom animated bowstring segments
    const strMat = new THREE.MeshStandardMaterial({ color: '#f5efe0', roughness: 0.85 });
    const bowStringTop = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.56, 6), strMat);
    bowStringTop.position.set(0, 0.63, -0.05);
    const bowStringBot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.56, 6), strMat);
    bowStringBot.position.set(0, 0.07, -0.05);

    // Nocked arrow group (shaft + steel arrowhead + red fletching)
    const nockedArrow = new THREE.Group();
    nockedArrow.position.set(0, 0.35, 0.24);
    const arrShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 1.05, 6),
      new THREE.MeshStandardMaterial({ color: '#d4a36a', roughness: 0.68 })
    );
    arrShaft.rotation.x = Math.PI / 2;
    const arrHead = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.14, 5), brassTipMat);
    arrHead.rotation.x = Math.PI / 2;
    arrHead.position.z = 0.54;
    const fletch = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 0.16),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.7 })
    );
    fletch.position.z = -0.45;
    nockedArrow.add(arrShaft, arrHead, fletch);

    g.add(bowCurve, gripWrap, bowStringTop, bowStringBot, nockedArrow);
    g.userData.nockedArrow = nockedArrow;
    g.userData.bowStringTop = bowStringTop;
    g.userData.bowStringBot = bowStringBot;
  } else if (toolId === 'torch' || toolId === 'lantern') {
    const isLantern = toolId === 'lantern';
    const flame = new THREE.Mesh(
      new THREE.SphereGeometry(isLantern ? 0.18 : 0.16, 10, 10),
      new THREE.MeshStandardMaterial({
        color: '#ffb74d',
        emissive: '#ff6d00',
        emissiveIntensity: 2.2,
      })
    );
    flame.position.y = 1.22;
    g.add(flame);
    if (isLantern) {
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(0.22, 0.2, 6),
        new THREE.MeshStandardMaterial({ color: '#37474f', metalness: 0.6, roughness: 0.4 })
      );
      cap.position.y = 1.4;
      g.add(cap);
    }
  } else if (toolId.includes('spear')) {
    const tipColor = toolId === 'obsidian_spear' ? '#7c3aed' : toolId === 'iron_spear' ? '#b0bec5' : '#d7ccc8';
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.11, 0.44, 6),
      new THREE.MeshStandardMaterial({
        color: tipColor,
        metalness: toolId === 'wood_spear' ? 0.05 : 0.65,
        roughness: 0.32,
        emissive: toolId === 'obsidian_spear' ? '#4c1d95' : '#000000',
      })
    );
    tip.position.y = 1.32;
    g.add(tip);
  } else if (toolId.includes('pickaxe')) {
    const headColor = toolId === 'obsidian_pickaxe' ? '#7c3aed' : '#90a4ae';
    const pick = new THREE.Mesh(
      new THREE.BoxGeometry(0.75, 0.12, 0.12),
      new THREE.MeshStandardMaterial({ color: headColor, metalness: 0.6, roughness: 0.35 })
    );
    pick.position.y = 1.12;
    g.add(pick);
  } else {
    // Axe / Watering Can default blade
    const bladeColor = toolId === 'steel_axe' ? '#e2e8f0' : toolId === 'stone_axe' ? '#90a4ae' : '#cfd8dc';
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.24, 0.08),
      new THREE.MeshStandardMaterial({ color: bladeColor, metalness: 0.62, roughness: 0.35 })
    );
    blade.position.set(0.14, 1.05, 0);
    g.add(blade);
  }
  return g;
}

export function createHeroMesh(): HeroVisualRefs {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const bootMat = new THREE.MeshStandardMaterial({ color: '#4c2700', roughness: 0.85 });
  const tunicMat = new THREE.MeshStandardMaterial({ color: '#1b7a38', roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#f3c69f', roughness: 0.68 });
  const packMat = new THREE.MeshStandardMaterial({ color: '#8f5527', roughness: 0.82 });
  const hatMat = new THREE.MeshStandardMaterial({ color: '#c48d56', roughness: 0.78 });

  // Articulated legs + boots (grounded at y=0)
  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.35, 6, 10), bootMat);
  leftLeg.position.set(-0.18, 0.34, 0);
  leftLeg.castShadow = true;

  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.35, 6, 10), bootMat);
  rightLeg.position.set(0.18, 0.34, 0);
  rightLeg.castShadow = true;

  // Torso tunic + belt
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.85, 12), tunicMat);
  torso.position.y = 1.02;
  torso.castShadow = true;

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: '#f5b82e', metalness: 0.5, roughness: 0.35 })
  );
  belt.position.y = 0.75;

  // Explorer backpack + bedroll
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.28), packMat);
  backpack.position.set(0, 1.08, -0.34);
  backpack.castShadow = true;

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 0.5, 10),
    new THREE.MeshStandardMaterial({ color: '#d87a42', roughness: 0.8 })
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 1.42, -0.34);

  // Head + Explorer Wide-Brim Hat + Leather Hatband & Scarf Collar
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.66;

  const scarf = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.35, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: '#c2410c', roughness: 0.82 })
  );
  scarf.position.y = -0.22;

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), skinMat);
  head.castShadow = true;

  const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.54, 0.06, 18), hatMat);
  hatBrim.position.y = 0.18;
  hatBrim.castShadow = true;

  const hatBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.295, 0.305, 0.07, 14),
    new THREE.MeshStandardMaterial({ color: '#451a03', roughness: 0.7 })
  );
  hatBand.position.y = 0.23;

  const hatCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.24, 14), hatMat);
  hatCrown.position.y = 0.33;
  hatCrown.castShadow = true;

  // Eyes facing +Z forward
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1108', roughness: 0.4 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), eyeMat);
  eyeL.position.set(-0.1, 0.02, 0.24);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;

  headGroup.add(scarf, head, hatBrim, hatBand, hatCrown, eyeL, eyeR);

  // Left arm + Swinging Right Arm with swappable tool
  const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 8), tunicMat);
  leftArm.position.set(-0.44, 1.05, 0.05);
  leftArm.rotation.z = 0.2;

  const rightArm = new THREE.Group();
  rightArm.position.set(0.44, 1.24, 0.08);
  const rArmMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 6, 8), tunicMat);
  rArmMesh.position.set(0, -0.22, 0.12);
  rArmMesh.rotation.x = Math.PI * 0.3;
  rightArm.add(rArmMesh);

  let currentToolId: ItemId | null = null;
  let toolHolder: THREE.Group | null = null;

  const setToolVisual = (toolId: ItemId) => {
    if (currentToolId === toolId && toolHolder) return;
    currentToolId = toolId;
    if (toolHolder) {
      rightArm.remove(toolHolder);
      disposeObjectTree(toolHolder);
    }
    toolHolder = buildToolMesh(toolId);
    const isGunOrBow =
      toolId === 'hunter_bow' ||
      toolId === 'flintlock_pistol' ||
      toolId === 'island_carbine' ||
      toolId === 'blunderbuss_shotgun';
    if (isGunOrBow) {
      toolHolder.position.set(0.0, -0.44, 0.28);
      toolHolder.rotation.set(0.05, 0, 0);
    } else {
      toolHolder.position.set(0.04, -0.35, 0.34);
      toolHolder.rotation.x = Math.PI * 0.36;
    }
    rightArm.add(toolHolder);
  };
  setToolVisual('wood_axe');

  // Attack swing arc disc
  const slashAura = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 2.35, 22, 1, -Math.PI * 0.45, Math.PI * 0.9),
    new THREE.MeshBasicMaterial({
      color: '#f5b82e',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  slashAura.rotation.x = -Math.PI / 2;
  slashAura.rotation.z = Math.PI / 2;
  slashAura.position.y = 0.92;

  const torchLight = new THREE.PointLight('#ff9800', 0, 18, 1.6);
  torchLight.position.set(0, 2.2, 0.4);

  bodyGroup.add(
    leftLeg,
    rightLeg,
    torso,
    belt,
    backpack,
    bedroll,
    headGroup,
    leftArm,
    rightArm,
    slashAura,
    torchLight
  );

  return {
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    bodyGroup,
    headGroup,
    slashAura,
    torchLight,
    setToolVisual,
    getToolGroup: () => toolHolder,
  };
}

export function createAnimalMesh(species: AnimalSpecies): THREE.Group {
  const g = new THREE.Group();
  const darkEye = new THREE.MeshStandardMaterial({ color: '#1b1108', roughness: 0.3 });

  if (species === 'hen') {
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#fffdf7', roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), whiteMat);
    body.scale.set(1, 0.88, 1.2);
    body.position.y = 0.34;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), whiteMat);
    head.position.set(0, 0.62, 0.24);
    const comb = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.12, 0.18),
      new THREE.MeshStandardMaterial({ color: '#e53935', roughness: 0.6 })
    );
    comb.position.set(0, 0.78, 0.24);
    const beak = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.16, 5),
      new THREE.MeshStandardMaterial({ color: '#fb8c00', roughness: 0.5 })
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.6, 0.42);
    g.add(body, head, comb, beak);
  } else if (species === 'sheep') {
    const woolMat = new THREE.MeshStandardMaterial({ color: '#fcf8ef', roughness: 0.95 });
    const faceMat = new THREE.MeshStandardMaterial({ color: '#cfa782', roughness: 0.75 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), woolMat);
    body.scale.set(1.05, 0.92, 1.25);
    body.position.y = 0.52;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), woolMat);
    puff.position.set(0, 0.72, -0.1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), faceMat);
    head.position.set(0, 0.68, 0.5);
    const legGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.36, 6);
    [[-0.2, 0.2], [0.2, 0.2], [-0.2, -0.22], [0.2, -0.22]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, faceMat);
      leg.position.set(lx, 0.18, lz);
      g.add(leg);
    });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), darkEye);
    eL.position.set(-0.1, 0.72, 0.7);
    const eR = eL.clone();
    eR.position.x = 0.1;
    g.add(body, puff, head, eL, eR);
  } else {
    // Rabbit
    const furMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 8), furMat);
    body.scale.set(0.95, 0.85, 1.25);
    body.position.y = 0.26;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), furMat);
    head.position.set(0, 0.42, 0.25);
    const earGeo = new THREE.CapsuleGeometry(0.04, 0.24, 4, 6);
    const earL = new THREE.Mesh(earGeo, furMat);
    earL.position.set(-0.07, 0.66, 0.22);
    const earR = earL.clone();
    earR.position.x = 0.07;
    const tail = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 6, 6),
      new THREE.MeshStandardMaterial({ color: '#ffffff' })
    );
    tail.position.set(0, 0.28, -0.32);
    g.add(body, head, earL, earR, tail);
  }

  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return g;
}

export function createEnemyMesh(species: EnemySpecies, isLeader?: boolean): EnemyVisualRefs {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const hitMeshes: THREE.Mesh[] = [];

  const colorMap: Record<EnemySpecies, string> = {
    wolf: '#607d8b',
    bear: '#5d4037',
    goblin: '#43a047',
    shadow_beast: '#241b35',
    bandit: '#b71c1c',
    bandit_scout: '#e65100',
    bandit_brute: '#4a148c',
    jungle_panther: '#1e293b',
    stone_golem: '#52635d',
  };

  const scaleMult =
    species === 'stone_golem'
      ? 1.55
      : species === 'bear' || species === 'bandit_brute'
      ? 1.32
      : isLeader
      ? 1.28
      : 1.0;

  const mainMat = new THREE.MeshStandardMaterial({
    color: colorMap[species],
    roughness: species === 'stone_golem' ? 0.92 : 0.72,
    metalness: species === 'stone_golem' ? 0.12 : 0.05,
  });

  const eyeColor =
    species === 'shadow_beast'
      ? '#ff1744'
      : species === 'stone_golem'
      ? '#10b981'
      : '#ffd54f';
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: eyeColor,
    emissiveIntensity: 1.8,
  });

  const isQuadruped = species === 'wolf' || species === 'bear' || species === 'jungle_panther';

  if (isQuadruped) {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.82, 6, 10), mainMat);
    torso.rotation.x = Math.PI / 2;
    torso.position.y = 0.66;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.29, 10, 8), mainMat);
    head.position.set(0, 0.84, 0.62);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.24), mainMat);
    snout.position.set(0, 0.78, 0.88);
    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 5), mainMat);
    earL.position.set(-0.16, 1.12, 0.54);
    const earR = earL.clone();
    earR.position.x = 0.16;
    const legGeo = new THREE.CylinderGeometry(0.09, 0.07, 0.52, 6);
    [[-0.22, 0.36], [0.22, 0.36], [-0.22, -0.36], [0.22, -0.36]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, mainMat);
      leg.position.set(lx, 0.26, lz);
      bodyGroup.add(leg);
    });
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eL.position.set(-0.12, 0.9, 0.86);
    const eR = eL.clone();
    eR.position.x = 0.12;
    bodyGroup.add(torso, head, snout, earL, earR, eL, eR);
    hitMeshes.push(torso, head);
  } else {
    // Bipedal humanoid / golem / goblin / shadow beast
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.32, 0.95, 10), mainMat);
    torso.position.y = 0.98;
    const head = new THREE.Mesh(
      species === 'stone_golem'
        ? new THREE.DodecahedronGeometry(0.34, 0)
        : new THREE.SphereGeometry(0.28, 10, 8),
      mainMat
    );
    head.position.y = 1.72;
    const legGeo = new THREE.CapsuleGeometry(0.13, 0.36, 5, 8);
    const legL = new THREE.Mesh(legGeo, mainMat);
    legL.position.set(-0.18, 0.34, 0);
    const legR = legL.clone();
    legR.position.x = 0.18;
    const armGeo = new THREE.CapsuleGeometry(0.11, 0.52, 5, 8);
    const armL = new THREE.Mesh(armGeo, mainMat);
    armL.position.set(-0.46, 1.08, 0.14);
    armL.rotation.x = -0.45;
    const armR = armL.clone();
    armR.position.x = 0.46;

    // Weapon / Crystal Core
    const weapon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.08, 1.05, 6),
      new THREE.MeshStandardMaterial({
        color: species === 'stone_golem' ? '#10b981' : '#94a3b8',
        emissive: species === 'stone_golem' ? '#059669' : '#000000',
        metalness: 0.6,
        roughness: 0.35,
      })
    );
    weapon.position.set(0.52, 1.1, 0.45);
    weapon.rotation.x = Math.PI * 0.32;

    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eL.position.set(-0.1, 1.74, 0.25);
    const eR = eL.clone();
    eR.position.x = 0.1;

    bodyGroup.add(torso, head, legL, legR, armL, armR, weapon, eL, eR);
    hitMeshes.push(torso, head);
  }

  if (isLeader) {
    const crown = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.38, 5),
      new THREE.MeshStandardMaterial({
        color: species === 'bandit_brute' ? '#ef4444' : '#f5b82e',
        emissive: species === 'bandit_brute' ? '#b91c1c' : '#a16207',
        emissiveIntensity: 0.9,
        metalness: 0.8,
        roughness: 0.22,
      })
    );
    crown.position.y = isQuadruped ? 1.3 : 2.22;
    bodyGroup.add(crown);
    if (!isQuadruped && species === 'bandit_brute') {
      const pauldronMat = new THREE.MeshStandardMaterial({
        color: '#f5b82e',
        metalness: 0.78,
        roughness: 0.25,
      });
      const pL = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), pauldronMat);
      pL.position.set(-0.48, 1.45, 0);
      const pR = pL.clone();
      pR.position.x = 0.48;
      bodyGroup.add(pL, pR);
    }
  }

  bodyGroup.scale.setScalar(scaleMult);
  bodyGroup.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });

  // 3D Health bar above enemy
  const hpBg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.16),
    new THREE.MeshBasicMaterial({ color: '#1b1108', side: THREE.DoubleSide })
  );
  const barY = (isQuadruped ? 1.65 : 2.5) * scaleMult;
  hpBg.position.y = barY;
  root.add(hpBg);

  const hpFill = new THREE.Mesh(
    new THREE.PlaneGeometry(1.32, 0.1),
    new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide })
  );
  hpFill.position.set(0, barY, 0.02);
  root.add(hpFill);

  // Windup ground telegraph ring
  const windupRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.25, 24),
    new THREE.MeshBasicMaterial({
      color: '#ff3d00',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
  );
  windupRing.rotation.x = -Math.PI / 2;
  windupRing.position.y = 0.08;
  root.add(windupRing);

  return { root, bodyGroup, hpFill, windupRing, hitMeshes };
}

export function createResourceNodeMesh(
  node: ResourceNode,
  shared: SharedMaterials
): THREE.Group {
  const g = new THREE.Group();

  const seedVal = Math.abs(Math.sin(node.x * 12.9898 + node.y * 78.233) * 43758.5453) % 1;

  switch (node.type) {
    case 'oak_tree':
    case 'pine_tree': {
      const isPine = node.type === 'pine_tree';
      const treeScale = 0.92 + seedVal * 0.28;
      g.rotation.y = seedVal * Math.PI * 2;
      g.scale.setScalar(treeScale);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.44, isPine ? 2.4 : 2.1, 9),
        shared.bark
      );
      trunk.position.y = isPine ? 1.2 : 1.05;
      trunk.castShadow = true;
      trunk.receiveShadow = true;
      g.add(trunk);

      // Flared root buttresses for natural grounding
      for (let r = 0; r < 4; r++) {
        const ra = (r / 4) * Math.PI * 2 + seedVal;
        const rootMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 0.55, 6), shared.bark);
        rootMesh.position.set(Math.cos(ra) * 0.34, 0.16, Math.sin(ra) * 0.34);
        rootMesh.rotation.z = -Math.cos(ra) * 0.55;
        rootMesh.rotation.x = Math.sin(ra) * 0.55;
        rootMesh.castShadow = true;
        g.add(rootMesh);
      }

      if (isPine) {
        const pineDark = new THREE.MeshStandardMaterial({ color: '#1b5327', roughness: 0.84 });
        const pineLight = new THREE.MeshStandardMaterial({ color: '#276c34', roughness: 0.82 });
        for (let i = 0; i < 4; i++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry(1.65 - i * 0.32, 1.65 - i * 0.14, 9),
            i % 2 === 0 ? pineDark : pineLight
          );
          cone.position.y = 1.9 + i * 0.84;
          cone.rotation.y = i * 0.45;
          cone.castShadow = true;
          cone.receiveShadow = true;
          g.add(cone);
        }
      } else {
        // Organic angled limbs + multi-shaded 5-cluster broad crown
        for (let b = 0; b < 3; b++) {
          const ba = (b / 3) * Math.PI * 2 + 0.4;
          const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 1.05, 6), shared.bark);
          limb.position.set(Math.cos(ba) * 0.36, 1.95, Math.sin(ba) * 0.36);
          limb.rotation.z = -Math.cos(ba) * 0.62;
          limb.rotation.x = Math.sin(ba) * 0.62;
          limb.castShadow = true;
          g.add(limb);
        }
        const leafDeep = new THREE.MeshStandardMaterial({ color: '#236e30', roughness: 0.84 });
        const leafMid = new THREE.MeshStandardMaterial({ color: '#2f8a3e', roughness: 0.8 });
        const leafSun = new THREE.MeshStandardMaterial({ color: '#43a047', roughness: 0.78 });
        const clusters: [number, number, number, number, THREE.MeshStandardMaterial][] = [
          [0, 2.88, 0, 1.38, leafSun],
          [0.82, 2.45, 0.48, 1.05, leafMid],
          [-0.78, 2.52, -0.44, 1.02, leafDeep],
          [-0.36, 2.48, 0.78, 0.96, leafMid],
          [0.45, 2.55, -0.74, 0.94, leafDeep],
        ];
        for (const [cx, cy, cz, rad, mat] of clusters) {
          const c = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
          c.position.set(cx, cy, cz);
          c.scale.set(1.08, 0.88, 1.05);
          c.castShadow = true;
          c.receiveShadow = true;
          g.add(c);
        }
      }
      break;
    }

    case 'palm_tree': {
      const segMat = shared.bark;
      g.rotation.y = seedVal * Math.PI * 2;
      for (let i = 0; i < 5; i++) {
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22 - i * 0.018, 0.29 - i * 0.02, 0.76, 8),
          segMat
        );
        seg.position.set(i * 0.15, 0.36 + i * 0.68, i * 0.05);
        seg.rotation.z = -0.14 - i * 0.02;
        seg.castShadow = true;
        seg.receiveShadow = true;
        g.add(seg);
      }
      const frondMat = new THREE.MeshStandardMaterial({ color: '#3b9a43', roughness: 0.76, side: THREE.DoubleSide });
      const frondTipMat = new THREE.MeshStandardMaterial({ color: '#56b54f', roughness: 0.75, side: THREE.DoubleSide });
      const crownX = 0.62;
      const crownY = 3.35;
      const crownZ = 0.22;
      for (let f = 0; f < 7; f++) {
        const ang = (f / 7) * Math.PI * 2;
        const frondPivot = new THREE.Group();
        frondPivot.position.set(crownX, crownY, crownZ);
        frondPivot.rotation.y = ang;

        const inner = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 1.25), frondMat);
        inner.position.set(0, 0.08, 0.65);
        inner.rotation.x = 0.12;
        inner.castShadow = true;

        const outer = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 1.15), frondTipMat);
        outer.position.set(0, -0.22, 1.72);
        outer.rotation.x = 0.56;
        outer.castShadow = true;

        frondPivot.add(inner, outer);
        g.add(frondPivot);
      }
      const cocoMat = new THREE.MeshStandardMaterial({ color: '#5d381a', roughness: 0.78 });
      [
        [crownX + 0.16, crownY - 0.26, crownZ + 0.14],
        [crownX - 0.14, crownY - 0.28, crownZ - 0.12],
        [crownX + 0.02, crownY - 0.32, crownZ - 0.2],
      ].forEach(([cx, cy, cz]) => {
        const coco = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), cocoMat);
        coco.position.set(cx, cy, cz);
        coco.castShadow = true;
        g.add(coco);
      });
      break;
    }

    case 'stone_rock':
    case 'metal_vein':
    case 'obsidian_vein':
    case 'reef_crystal': {
      g.rotation.y = seedVal * Math.PI * 2;
      const base = new THREE.Mesh(new THREE.DodecahedronGeometry(1.18, 1), shared.stone);
      base.scale.set(1.24, 0.76, 1.08);
      base.position.y = 0.56;
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      const sideRock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), shared.stone);
      sideRock.position.set(0.72, 0.38, 0.42);
      sideRock.scale.set(1.05, 0.72, 0.95);
      sideRock.castShadow = true;
      g.add(sideRock);

      if (node.type === 'stone_rock') {
        const sub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.48, 0), shared.stone);
        sub.position.set(-0.66, 0.32, -0.35);
        sub.castShadow = true;
        g.add(sub);
      } else {
        const gemColor =
          node.type === 'obsidian_vein'
            ? '#7c3aed'
            : node.type === 'reef_crystal'
            ? '#22d3ee'
            : '#93c5fd';
        const gemMat = new THREE.MeshStandardMaterial({
          color: gemColor,
          emissive: gemColor,
          emissiveIntensity: node.type === 'metal_vein' ? 0.38 : 1.2,
          roughness: 0.2,
          metalness: 0.6,
        });
        for (let i = 0; i < 4; i++) {
          const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.34 + (i % 2) * 0.14, 0), gemMat);
          spire.scale.set(0.72, 1.75, 0.72);
          spire.position.set((i - 1.5) * 0.42, 0.92 + (i % 2) * 0.28, (i % 2 === 0 ? 1 : -1) * 0.26);
          spire.rotation.set(0.22 * (i - 1), i, 0.16);
          spire.castShadow = true;
          g.add(spire);
        }
      }
      break;
    }

    case 'berry_bush':
    case 'herb_patch': {
      g.rotation.y = seedVal * Math.PI * 2;
      const bushDark = new THREE.MeshStandardMaterial({ color: '#246b29', roughness: 0.84 });
      const bushBright = new THREE.MeshStandardMaterial({ color: '#388e3c', roughness: 0.8 });
      const puffs: [number, number, number, number][] = [
        [0, 0.56, 0, 0.64],
        [-0.42, 0.42, 0.22, 0.48],
        [0.44, 0.44, -0.18, 0.48],
        [0.14, 0.45, 0.42, 0.44],
      ];
      puffs.forEach(([px, py, pz, pr], i) => {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(pr, 1), i === 0 ? bushBright : bushDark);
        puff.position.set(px, py, pz);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      });
      const dotColor = node.type === 'berry_bush' ? '#ef4444' : '#a7f3d0';
      const dotMat = new THREE.MeshStandardMaterial({
        color: dotColor,
        emissive: node.type === 'berry_bush' ? '#7f1d1d' : '#065f46',
        emissiveIntensity: 0.25,
        roughness: 0.35,
      });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2;
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 7, 7), dotMat);
        dot.position.set(Math.cos(ang) * 0.48, 0.56 + (i % 3) * 0.14, Math.sin(ang) * 0.48);
        g.add(dot);
      }
      break;
    }

    case 'waystone':
    case 'mist_obelisk': {
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.35, 0.45, 6), shared.stone);
      plinth.position.y = 0.22;
      const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.58, 2.7, 6), shared.stone);
      obelisk.position.y = 1.6;
      const runeColor = node.type === 'mist_obelisk' ? '#10b981' : '#38bdf8';
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshStandardMaterial({
          color: runeColor,
          emissive: runeColor,
          emissiveIntensity: 1.6,
          roughness: 0.15,
        })
      );
      crystal.position.y = 3.35;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.72, 0.06, 6, 20),
        new THREE.MeshStandardMaterial({ color: runeColor, emissive: runeColor, emissiveIntensity: 1.1 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.85;
      g.add(plinth, obelisk, crystal, ring);
      break;
    }

    case 'shore_dock': {
      // Wooden pier planks + 4 posts + moored outrigger boat
      for (let i = 0; i < 6; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 0.48), shared.wood);
        plank.position.set(0, 0.52, -1.3 + i * 0.56);
        plank.castShadow = true;
        g.add(plank);
      }
      [[-1.1, -1.2], [1.1, -1.2], [-1.1, 1.4], [1.1, 1.4]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 1.25, 7), shared.bark);
        post.position.set(px, 0.55, pz);
        g.add(post);
      });
      // Moored sailboat hull + white sail
      const boatHull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.42, 2.4), shared.wood);
      boatHull.position.set(2.2, 0.25, 0.4);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), shared.bark);
      mast.position.set(2.2, 1.4, 0.4);
      const sail = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 1.4, 1.25),
        new THREE.MeshStandardMaterial({ color: '#fff8e1', roughness: 0.75 })
      );
      sail.position.set(2.2, 1.55, 0.72);
      g.add(boatHull, mast, sail);
      break;
    }

    case 'waterfall': {
      const cliff = new THREE.Mesh(new THREE.ConeGeometry(2.8, 5.2, 6), shared.stone);
      cliff.position.set(0, 2.3, -1.1);
      const cascade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 1.3, 4.4, 10),
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.85,
        })
      );
      cascade.position.set(0, 2.0, 0.3);
      const splashPool = new THREE.Mesh(
        new THREE.CylinderGeometry(2.4, 2.4, 0.16, 18),
        new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#0ea5e9', emissiveIntensity: 0.4 })
      );
      splashPool.position.set(0, 0.12, 1.1);
      g.add(cliff, cascade, splashPool);
      break;
    }

    case 'supply_crate':
    case 'ancient_chest':
    case 'treasure_buried': {
      const isChest = node.type === 'ancient_chest';
      const isDig = node.type === 'treasure_buried';
      const box = new THREE.Mesh(
        isDig ? new THREE.SphereGeometry(0.75, 10, 6) : new THREE.BoxGeometry(1.25, 0.85, 0.95),
        isChest
          ? new THREE.MeshStandardMaterial({ color: '#f5b82e', metalness: 0.6, roughness: 0.32 })
          : shared.wood
      );
      box.position.y = isDig ? 0.18 : 0.42;
      if (isDig) box.scale.set(1.2, 0.48, 1.2);
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.36, 0.32),
        new THREE.MeshStandardMaterial({
          color: isDig ? '#10b981' : '#f5b82e',
          emissive: isDig ? '#059669' : '#d97706',
          emissiveIntensity: 0.8,
        })
      );
      trim.position.y = isDig ? 0.56 : 0.88;
      g.add(box, trim);
      break;
    }

    case 'lantern_shrine':
    case 'ruin_relic': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 0.5, 6), shared.stone);
      base.position.y = 0.25;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, 0.45), shared.stone);
      pillar.position.y = 1.05;
      const orbColor = node.type === 'lantern_shrine' ? '#ffb300' : '#f5b82e';
      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.34, 0),
        new THREE.MeshStandardMaterial({
          color: orbColor,
          emissive: orbColor,
          emissiveIntensity: 1.6,
        })
      );
      orb.position.y = 1.98;
      g.add(base, pillar, orb);
      break;
    }

    case 'cavern_entrance':
    case 'cavern_exit': {
      const archL = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), shared.stone);
      archL.position.set(-1.15, 0.95, 0);
      const archR = archL.clone();
      archR.position.x = 1.15;
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.85, 1.3), shared.stone);
      archTop.position.set(0, 1.85, 0);
      const portal = new THREE.Mesh(
        new THREE.CylinderGeometry(1.05, 1.05, 0.2, 16),
        new THREE.MeshStandardMaterial({
          color: node.type === 'cavern_exit' ? '#f5b82e' : '#22d3ee',
          emissive: node.type === 'cavern_exit' ? '#d97706' : '#0891b2',
          emissiveIntensity: 1.4,
        })
      );
      portal.position.y = 0.12;
      g.add(archL, archR, archTop, portal);
      break;
    }

    case 'lava_vent': {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.45, 0.72, 9), shared.stone);
      rim.position.y = 0.36;
      const magma = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.75, 0.2, 12),
        new THREE.MeshStandardMaterial({
          color: '#ff5722',
          emissive: '#ff3d00',
          emissiveIntensity: 2.0,
        })
      );
      magma.position.y = 0.68;
      g.add(rim, magma);
      break;
    }

    default: {
      // fishing_spot, fresh_pond, tide_pool, swamp_pool, driftwood, abandoned_camp
      const isWaterNode =
        node.type === 'fishing_spot' ||
        node.type === 'fresh_pond' ||
        node.type === 'tide_pool' ||
        node.type === 'swamp_pool';
      if (isWaterNode) {
        const ringColor = node.type === 'swamp_pool' ? '#4d7c0f' : '#38bdf8';
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1.2, 0.12, 6, 20),
          new THREE.MeshStandardMaterial({
            color: ringColor,
            emissive: ringColor,
            emissiveIntensity: 0.7,
          })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.22;
        const inner = new THREE.Mesh(
          new THREE.CircleGeometry(1.05, 18),
          new THREE.MeshStandardMaterial({
            color: node.type === 'swamp_pool' ? '#365314' : '#0ea5e9',
            transparent: true,
            opacity: 0.75,
          })
        );
        inner.rotation.x = -Math.PI / 2;
        inner.position.y = 0.14;
        g.add(ring, inner);
      } else {
        const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.9, 7), shared.bark);
        log1.rotation.z = Math.PI / 2;
        log1.rotation.y = 0.3;
        log1.position.y = 0.2;
        const log2 = log1.clone();
        log2.rotation.y = -0.6;
        log2.position.set(0.2, 0.26, 0.25);
        g.add(log1, log2);
      }
      break;
    }
  }

  return g;
}

export function createStructureMesh(
  type: StructureType,
  shared: SharedMaterials
): StructureVisualRefs {
  const root = new THREE.Group();
  let flameMesh: THREE.Mesh | undefined;
  let pointLight: THREE.PointLight | undefined;
  let turretHead: THREE.Group | undefined;

  const roofMat = new THREE.MeshStandardMaterial({ color: '#c84b26', roughness: 0.78 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.35 });

  switch (type) {
    case 'house': {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.32, 4.9), shared.stone);
      plinth.position.y = 0.16;
      const walls = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 4.4), shared.wood);
      walls.position.y = 1.65;
      // Corner timber beams
      [[-2.78, -2.18], [2.78, -2.18], [-2.78, 2.18], [2.78, 2.18]].forEach(([bx, bz]) => {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.9, 0.28), shared.bark);
        beam.position.set(bx, 1.65, bz);
        root.add(beam);
      });
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.55, 2.35, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 4.22;
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(1.15, 1.85, 0.18),
        new THREE.MeshStandardMaterial({ color: '#4e2c15', roughness: 0.85 })
      );
      door.position.set(0, 1.15, 2.24);
      const porchStep = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.22, 0.75), shared.stone);
      porchStep.position.set(0, 0.12, 2.68);
      const winMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.25 });
      const winR = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.78, 0.16), winMat);
      winR.position.set(1.65, 1.82, 2.24);
      const winL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.78, 0.16), winMat);
      winL.position.set(-1.65, 1.82, 2.24);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.78, 2.3, 0.78), shared.stone);
      chimney.position.set(-1.85, 3.85, -1.1);
      const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.18, 0.95), shared.stone);
      chimneyCap.position.set(-1.85, 5.05, -1.1);
      root.add(plinth, walls, roof, door, porchStep, winR, winL, chimney, chimneyCap);
      pointLight = new THREE.PointLight('#ffb74d', 1.4, 16, 1.4);
      pointLight.position.set(0, 2.5, 3.0);
      root.add(pointLight);
      break;
    }

    case 'workshop': {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.25, 4.2), shared.stone);
      floor.position.y = 0.12;
      [[-2.2, -1.7], [2.2, -1.7], [-2.2, 1.7], [2.2, 1.7]].forEach(([px, pz]) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 2.6, 7), shared.bark);
        post.position.set(px, 1.3, pz);
        root.add(post);
      });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.35, 4.5), roofMat);
      canopy.position.y = 2.65;
      const forge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 1.4), shared.stone);
      forge.position.set(-1.3, 0.9, -0.8);
      const embers = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 8, 8),
        new THREE.MeshStandardMaterial({ color: '#ff7043', emissive: '#ff3d00', emissiveIntensity: 1.8 })
      );
      embers.position.set(-1.3, 1.15, -0.1);
      const anvil = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.55), ironMat);
      anvil.position.set(1.2, 0.62, 0.4);
      root.add(floor, canopy, forge, embers, anvil);
      pointLight = new THREE.PointLight('#ff6d00', 1.4, 14, 1.5);
      pointLight.position.set(-1.3, 1.8, 0.2);
      root.add(pointLight);
      break;
    }

    case 'storage': {
      const barn = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.5, 3.8), shared.wood);
      barn.position.y = 1.25;
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 4.8, 3), roofMat);
      roof.rotation.z = Math.PI / 2;
      roof.scale.set(0.65, 1, 1);
      roof.position.y = 3.1;
      const lock = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.55, 0.2),
        new THREE.MeshStandardMaterial({ color: '#f5b82e', metalness: 0.7, roughness: 0.25 })
      );
      lock.position.set(0, 1.3, 1.92);
      root.add(barn, roof, lock);
      break;
    }

    case 'farm': {
      const border = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.36, 3.6), shared.wood);
      border.position.y = 0.18;
      const soil = new THREE.Mesh(
        new THREE.BoxGeometry(4.1, 0.42, 3.1),
        new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.96 })
      );
      soil.position.y = 0.22;
      const sproutMat = new THREE.MeshStandardMaterial({ color: '#43a047', roughness: 0.75 });
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          const sprout = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 5), sproutMat);
          sprout.position.set(c * 1.1, 0.62, r * 0.85);
          root.add(sprout);
        }
      }
      root.add(border, soil);
      break;
    }

    case 'wall': {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.45, 0.45), shared.wood);
      rail.position.y = 1.1;
      for (let i = -2; i <= 2; i++) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.4, 7), shared.bark);
        post.position.set(i * 0.9, 1.2, 0);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.45, 7), shared.bark);
        tip.position.set(i * 0.9, 2.6, 0);
        root.add(post, tip);
      }
      root.add(rail);
      break;
    }

    case 'watchtower': {
      [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]].forEach(([px, pz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 4.4, 7), shared.bark);
        leg.position.set(px, 2.2, pz);
        root.add(leg);
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.35, 2.9), shared.wood);
      deck.position.y = 3.8;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(2.35, 1.45, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 5.4;
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 8, 8),
        new THREE.MeshStandardMaterial({ color: '#ffd54f', emissive: '#ff9800', emissiveIntensity: 1.5 })
      );
      beacon.position.y = 4.35;
      root.add(deck, roof, beacon);
      pointLight = new THREE.PointLight('#ffb74d', 1.8, 22, 1.4);
      pointLight.position.y = 4.5;
      root.add(pointLight);
      break;
    }

    case 'arrow_tower': {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.75, 2.8, 8), shared.stone);
      base.position.y = 1.4;
      const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.5, 0.45, 8), shared.wood);
      platform.position.y = 2.95;

      turretHead = new THREE.Group();
      turretHead.position.y = 3.45;
      const mount = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.95), ironMat);
      const bowArms = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.24), shared.wood);
      bowArms.position.z = 0.35;
      const boltTip = new THREE.Mesh(
        new THREE.ConeGeometry(0.12, 0.55, 6),
        new THREE.MeshStandardMaterial({ color: '#f5b82e', emissive: '#d97706', emissiveIntensity: 1.0 })
      );
      boltTip.rotation.x = Math.PI / 2;
      boltTip.position.set(0, 0.12, 0.85);
      turretHead.add(mount, bowArms, boltTip);

      root.add(base, platform, turretHead);
      pointLight = new THREE.PointLight('#f5b82e', 1.2, 14, 1.5);
      pointLight.position.y = 3.8;
      root.add(pointLight);
      break;
    }

    case 'campfire': {
      const emberBed = new THREE.Mesh(
        new THREE.CylinderGeometry(0.75, 0.88, 0.14, 12),
        new THREE.MeshStandardMaterial({
          color: '#7c2d12',
          emissive: '#ea580c',
          emissiveIntensity: 1.4,
          roughness: 0.85,
        })
      );
      emberBed.position.y = 0.08;
      root.add(emberBed);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), shared.stone);
        st.position.set(Math.cos(a) * 1.06, 0.19, Math.sin(a) * 1.06);
        st.scale.set(1.1, 0.75, 0.95);
        root.add(st);
      }
      for (let i = 0; i < 4; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.48, 7), shared.bark);
        log.rotation.z = Math.PI / 2 - 0.15;
        log.rotation.y = (i * Math.PI) / 4;
        log.position.y = 0.24;
        root.add(log);
      }
      flameMesh = new THREE.Mesh(
        new THREE.ConeGeometry(0.46, 1.2, 8),
        new THREE.MeshStandardMaterial({
          color: '#fb923c',
          emissive: '#f97316',
          emissiveIntensity: 2.2,
          roughness: 0.28,
        })
      );
      flameMesh.position.y = 0.72;
      const innerCore = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.72, 7),
        new THREE.MeshBasicMaterial({ color: '#fef08a' })
      );
      innerCore.position.y = -0.15;
      flameMesh.add(innerCore);
      pointLight = new THREE.PointLight('#ff9100', 2.8, 22, 1.35);
      pointLight.position.y = 1.35;
      root.add(flameMesh, pointLight);
      break;
    }

    case 'well': {
      const curb = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 1.1, 14), shared.stone);
      curb.position.y = 0.55;
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.15, 0.2, 14),
        new THREE.MeshStandardMaterial({ color: '#29b6f6', roughness: 0.15 })
      );
      water.position.y = 0.82;
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.8, 6), shared.bark);
      pL.position.set(-1.15, 1.7, 0);
      const pR = pL.clone();
      pR.position.x = 1.15;
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.9, 1.1, 4), shared.wood);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = 3.0;
      root.add(curb, water, pL, pR, roof);
      break;
    }

    case 'torch_post': {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.3, 7), shared.bark);
      post.position.y = 1.15;
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.18, 0.32, 8), ironMat);
      cup.position.y = 2.35;
      flameMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 8, 8),
        new THREE.MeshStandardMaterial({
          color: '#ffb74d',
          emissive: '#ff6d00',
          emissiveIntensity: 2.2,
        })
      );
      flameMesh.position.y = 2.65;
      pointLight = new THREE.PointLight('#ff9800', 2.0, 18, 1.4);
      pointLight.position.y = 2.8;
      root.add(post, cup, flameMesh, pointLight);
      break;
    }

    case 'bridge': {
      for (let i = -3; i <= 3; i++) {
        const plank = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 3.2), shared.wood);
        plank.position.set(i * 0.76, 0.22, 0);
        root.add(plank);
      }
      const rail1 = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.18, 0.18), shared.bark);
      rail1.position.set(0, 0.52, -1.5);
      const rail2 = rail1.clone();
      rail2.position.z = 1.5;
      root.add(rail1, rail2);
      break;
    }
  }

  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = type !== 'bridge' && type !== 'farm';
      o.receiveShadow = true;
    }
  });

  return { root, flameMesh, pointLight, turretHead };
}
