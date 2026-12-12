import * as THREE from 'three';
import { RegionId } from '../types/game';
import {
  distanceToStream,
  getIslandNormalizedDistSq,
  getRegionEllipse,
  getStormfangDistSq,
  isOnMainSeaBridge,
  MAIN_SEA_BRIDGE,
} from '../utils/gameSimulation';
export { getRegionEllipse } from '../utils/gameSimulation';
import { getPalaceTerrainOverride } from './palaces';

export const WORLD_SCALE = 0.05;

export function toThreeX(worldX: number): number {
  return worldX * WORLD_SCALE;
}

export function toThreeZ(worldY: number): number {
  return worldY * WORLD_SCALE;
}

export function fromThreeX(tx: number): number {
  return tx / WORLD_SCALE;
}

export function fromThreeY(tz: number): number {
  return tz / WORLD_SCALE;
}

export function getMainBridgeSurfaceHeight(worldX: number, worldY: number): number {
  if (!isOnMainSeaBridge(worldX, worldY)) return -99;
  const span = MAIN_SEA_BRIDGE.xMax - MAIN_SEA_BRIDGE.xMin;
  const t = Math.max(0, Math.min(1, (worldX - MAIN_SEA_BRIDGE.xMin) / span));
  return 0.85 + Math.sin(t * Math.PI) * 2.05;
}

export function getWalkableHeight(
  worldX: number,
  worldY: number,
  region: RegionId = 'main',
  elevationGu = 0
): number {
  const th = getTerrainHeight(worldX, worldY, region);
  let base = th;
  if (region === 'main' && isOnMainSeaBridge(worldX, worldY)) {
    base = Math.max(th, getMainBridgeSurfaceHeight(worldX, worldY));
  }
  return base + elevationGu * WORLD_SCALE;
}

/**
 * Computes deterministic 3D terrain elevation (in Three.js meters) for any 2D game coordinate.
 * Water surface sits at y = 0.0.
 */
export function getTerrainHeight(worldX: number, worldY: number, region: RegionId = 'main'): number {
  const distSq = getIslandNormalizedDistSq(worldX, worldY, region);

  if (region === 'sunken_vault') {
    if (distSq > 1.0) {
      const wall = Math.min(8.5, (distSq - 1.0) * 16.0);
      return 0.7 + wall + Math.sin(worldX * 0.02) * 0.35;
    }
    return 0.45 + Math.sin(worldX * 0.008) * 0.14 + Math.cos(worldY * 0.009) * 0.12;
  }

  if (distSq > 1.0) {
    // Submerge smoothly into shallow reef shelf then deep seafloor
    const depth = Math.min(3.6, (distSq - 1.0) * 11.5);
    return -0.22 - depth;
  }

  // Smooth rise from shoreline (distSq=1) inland (distSq=0)
  const inlandFactor = Math.max(0, 1 - distSq);
  let h = 0.08 + Math.pow(inlandFactor, 0.72) * 1.45;

  // Natural rolling hills
  h +=
    (Math.sin(worldX * 0.0045 + 0.4) * Math.cos(worldY * 0.0048 - 0.2) * 0.52 +
      Math.sin(worldX * 0.011 - worldY * 0.009) * 0.22) *
    Math.min(1, inlandFactor * 2.2);

  if (region === 'main') {
    const stormDistSq = getStormfangDistSq(worldX, worldY);
    if (stormDistSq < 1.0) {
      // Stormfang Citadel Isle dramatic relief: highland obsidian cliffs, central Warlord Keep plateau, pond basin
      const dKeep = Math.hypot((worldX - 5260) / 390, (worldY - 1310) / 330);
      if (dKeep < 1.0) {
        const keepPlateau = Math.min(1, (1 - dKeep) * 1.6);
        h += keepPlateau * 2.35;
      }
      const dObsRidge = Math.hypot((worldX - 5420) / 360, (worldY - 940) / 280);
      if (dObsRidge < 1.1) {
        const m = Math.max(0, 1 - dObsRidge / 1.1);
        h += m * m * 4.2;
      }
      const dSouthCliff = Math.hypot((worldX - 5380) / 340, (worldY - 1780) / 270);
      if (dSouthCliff < 1.0) {
        const m = Math.max(0, 1 - dSouthCliff);
        h += m * m * 3.1;
      }
      // Stormfang freshwater basin (4860, 1680)
      const dStormPond = Math.hypot(worldX - 4860, worldY - 1680);
      if (dStormPond < 120) {
        const carve = Math.max(0, 1 - dStormPond / 120);
        h -= carve * carve * 1.35;
      }
      // Smooth bridge landing pad on western beachhead (4340, 1350)
      const dBridgeWest = Math.hypot(worldX - 4340, worldY - 1350);
      if (dBridgeWest < 150) {
        const blend = (1 - dBridgeWest / 150) * 0.65;
        h = h * (1 - blend) + 0.85 * blend;
      }
    } else {
      // Northern Rocky Highlands (x < 1050, y < 980)
      const dHigh = Math.hypot((worldX - 660) / 480, (worldY - 620) / 420);
      if (dHigh < 1.2) {
        const m = Math.max(0, 1 - dHigh / 1.2);
        h += m * m * 4.4;
      }

      // Cascade Falls Cliff Ridge (NE corner)
      const dFalls = Math.hypot((worldX - 2850) / 420, (worldY - 640) / 360);
      if (dFalls < 1.15) {
        const m = Math.max(0, 1 - dFalls / 1.15);
        h += m * m * 4.8;
      }

      // Northern Stone Ruins elevated terrace
      const dRuins = Math.hypot((worldX - 1880) / 420, (worldY - 760) / 280);
      if (dRuins < 1.0) {
        h += (1 - dRuins) * 1.4;
      }

      // Carve Forest Stream & Freshwater Pond depression smoothly
      const stream = distanceToStream(worldX, worldY);
      if (stream.dist < 62) {
        const carve = Math.max(0, 1 - stream.dist / 62);
        h -= carve * carve * 1.35;
      }
      const dPond = Math.hypot(worldX - 2160, worldY - 1360);
      if (dPond < 135) {
        const carve = Math.max(0, 1 - dPond / 135);
        h -= carve * carve * 1.45;
      }
      // Flatten gentle base clearing around starter camp (1890, 1410)
      const dCamp = Math.hypot(worldX - 1890, worldY - 1410);
      if (dCamp < 280) {
        const flatBlend = (1 - dCamp / 280) * 0.55;
        h = h * (1 - flatBlend) + 1.35 * flatBlend;
      }
      // Smooth bridge landing pad on eastern beachhead (3500, 1350)
      const dBridgeEast = Math.hypot(worldX - 3500, worldY - 1350);
      if (dBridgeEast < 150) {
        const blend = (1 - dBridgeEast / 150) * 0.65;
        h = h * (1 - blend) + 0.85 * blend;
      }
    }
  } else if (region === 'ashpeak_isle') {
    // Dramatic Volcanic Caldera cone around (1560, 810)
    const dVolc = Math.hypot(worldX - 1560, worldY - 810);
    if (dVolc < 620) {
      const rim = Math.exp(-Math.pow((dVolc - 210) / 140, 2));
      h += rim * 5.2;
      if (dVolc < 145) {
        h -= (1 - dVolc / 145) * 1.8;
      }
    }
  } else if (region === 'emerald_jungle') {
    // Jade Temple plateau
    const dTemple = Math.hypot(worldX - 1650, worldY - 820);
    if (dTemple < 420) {
      h += (1 - dTemple / 420) * 2.4;
    }
    // Twin Falls ridge
    const dTwin = Math.hypot(worldX - 960, worldY - 460);
    if (dTwin < 360) {
      h += (1 - dTwin / 360) * 3.1;
    }
  } else if (region === 'shadow_hollow') {
    // Hollow misty depression in southern swamps
    if (worldY > 1050 && inlandFactor > 0.2) {
      h -= 0.45 * Math.min(1, (worldY - 1050) / 400);
    }
  } else if (region === 'mist_reef') {
    // Gentle coral ridge toward center
    h += Math.max(0, 1 - distSq * 1.4) * 1.1;
  }

  if (region === 'main') {
    const palaceFlat = getPalaceTerrainOverride(worldX, worldY);
    if (palaceFlat) {
      h = h * (1 - palaceFlat.weight) + palaceFlat.targetY * palaceFlat.weight;
    }
  }

  return h;
}

export function getRegionColorPalette(region: RegionId) {
  switch (region) {
    case 'mist_reef':
      return {
        sand: new THREE.Color('#efd395'),
        grassLow: new THREE.Color('#3b945e'),
        grassHigh: new THREE.Color('#27724d'),
        rock: new THREE.Color('#64748b'),
        waterShallow: '#2bc7e8',
        waterDeep: '#095a8f',
        fog: '#b2dce8',
        skyTop: '#3c8ec4',
        skyHorizon: '#b9e3ee',
      };
    case 'shadow_hollow':
      return {
        sand: new THREE.Color('#8c7c61'),
        grassLow: new THREE.Color('#3d5a3b'),
        grassHigh: new THREE.Color('#273b29'),
        rock: new THREE.Color('#475569'),
        waterShallow: '#285e5a',
        waterDeep: '#10292b',
        fog: '#1c3335',
        skyTop: '#16282e',
        skyHorizon: '#2a4649',
      };
    case 'ashpeak_isle':
      return {
        sand: new THREE.Color('#5a514c'),
        grassLow: new THREE.Color('#3b3330'),
        grassHigh: new THREE.Color('#282220'),
        rock: new THREE.Color('#443c3a'),
        waterShallow: '#455a64',
        waterDeep: '#1c262b',
        fog: '#3a2b28',
        skyTop: '#241b1b',
        skyHorizon: '#5e3b31',
      };
    case 'emerald_jungle':
      return {
        sand: new THREE.Color('#e9cb87'),
        grassLow: new THREE.Color('#2f8f46'),
        grassHigh: new THREE.Color('#1d6131'),
        rock: new THREE.Color('#5c6f68'),
        waterShallow: '#1bb3cc',
        waterDeep: '#095175',
        fog: '#8fd1ba',
        skyTop: '#2886a3',
        skyHorizon: '#9be0ca',
      };
    case 'sunken_vault':
      return {
        sand: new THREE.Color('#2d3345'),
        grassLow: new THREE.Color('#343c52'),
        grassHigh: new THREE.Color('#222736'),
        rock: new THREE.Color('#1a1e2b'),
        waterShallow: '#144d63',
        waterDeep: '#091f2e',
        fog: '#0d111c',
        skyTop: '#080b14',
        skyHorizon: '#141a2b',
      };
      default:
        return {
          sand: new THREE.Color('#efd392'),
          grassLow: new THREE.Color('#4f9e34'),
          grassHigh: new THREE.Color('#307625'),
          rock: new THREE.Color('#707a84'),
          waterShallow: '#22bae8',
          waterDeep: '#095996',
          fog: '#9cd8f0',
          skyTop: '#1f70c8',
          skyHorizon: '#9fdcf4',
        };
  }
}

export function createProceduralTexture(
  kind: 'ground' | 'bark' | 'stone' | 'wood',
  maxAnisotropy = 8,
  size = 512
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const scale = size / 256;

  if (kind === 'ground') {
    ctx.fillStyle = '#dcdad4';
    ctx.fillRect(0, 0, size, size);
    // Multi-scale organic earth/turf patches
    for (let i = 0; i < 110; i++) {
      const rx = Math.abs((Math.sin(i * 19.31) * 32411.7) % 1) * size;
      const ry = Math.abs((Math.sin(i * 47.17) * 21319.9) % 1) * size;
      const rad = (10 + (i % 18)) * scale;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(182, 190, 174, 0.16)' : 'rgba(244, 242, 234, 0.16)';
      ctx.beginPath();
      ctx.arc(rx, ry, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine soil & grass fiber micro-grain
    for (let i = 0; i < 9200; i++) {
      const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1);
      const y = Math.abs((Math.sin(i * 78.233) * 19341.123) % 1);
      const px = x * size;
      const py = y * size;
      const shade = i % 5 === 0 ? 242 : i % 5 === 1 ? 186 : i % 5 === 2 ? 214 : i % 5 === 3 ? 202 : 226;
      ctx.fillStyle = `rgb(${shade},${shade + 1},${shade - 2})`;
      ctx.fillRect(px, py, (1.6 + (i % 2)) * scale, (1.8 + ((i + 1) % 2)) * scale);
    }
    // Pebbles & natural mineral flecks
    for (let i = 0; i < 900; i++) {
      const px = (i * 197) % size;
      const py = (i * 313) % size;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(72, 78, 70, 0.17)' : 'rgba(255, 252, 242, 0.18)';
      ctx.beginPath();
      ctx.arc(px, py, (0.9 + (i % 3) * 0.55) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'bark') {
    ctx.fillStyle = '#5c3318';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 72; i++) {
      const x = (i / 72) * size;
      ctx.fillStyle = i % 3 === 0 ? '#3c200d' : i % 3 === 1 ? '#784623' : '#65381b';
      ctx.fillRect(x, 0, (3.2 + (i % 2) * 1.4) * scale, size);
    }
    for (let i = 0; i < 560; i++) {
      const px = (i * 73) % size;
      const py = (i * 137) % size;
      ctx.fillStyle =
        i % 5 === 0
          ? 'rgba(18, 8, 2, 0.45)'
          : i % 5 === 1
          ? 'rgba(176, 120, 70, 0.24)'
          : 'rgba(74, 102, 54, 0.16)';
      ctx.fillRect(px, py, 2.2 * scale, (12 + (i % 16)) * scale);
    }
  } else if (kind === 'stone') {
    ctx.fillStyle = '#86909a';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2000; i++) {
      const px = (i * 97) % size;
      const py = (i * 53) % size;
      const w = (4 + (i % 10)) * scale;
      const h = (3.5 + ((i * 3) % 8)) * scale;
      const v = 98 + (i % 68);
      ctx.fillStyle = `rgb(${v},${v + 4},${v + 9})`;
      ctx.fillRect(px, py, w, h);
    }
    ctx.strokeStyle = 'rgba(28, 35, 45, 0.28)';
    ctx.lineWidth = Math.max(1, 1.3 * scale);
    for (let k = 0; k < 22; k++) {
      const y = (k / 22) * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.35, y + ((k % 3) - 1) * 7 * scale, size * 0.7, y - ((k % 2) - 0.5) * 6 * scale, size, y + ((k % 3) - 1) * 5 * scale);
      ctx.stroke();
    }
    // Subtle moss flecks
    for (let i = 0; i < 240; i++) {
      const px = (i * 149) % size;
      const py = (i * 223) % size;
      ctx.fillStyle = 'rgba(74, 112, 68, 0.14)';
      ctx.fillRect(px, py, 3 * scale, 2.5 * scale);
    }
  } else {
    ctx.fillStyle = '#a36230';
    ctx.fillRect(0, 0, size, size);
    for (let p = 0; p < 8; p++) {
      const y = (p / 8) * size;
      ctx.fillStyle = p % 2 === 0 ? '#975829' : '#b5713a';
      ctx.fillRect(0, y, size, size / 8 - 2 * scale);
      ctx.fillStyle = 'rgba(64, 30, 7, 0.25)';
      for (let g = 0; g < 4; g++) {
        ctx.fillRect(0, y + (3 + g * 6.5) * scale, size, 1.2 * scale);
      }
      // Subtle wood knot
      ctx.fillStyle = 'rgba(60, 28, 8, 0.35)';
      ctx.beginPath();
      ctx.ellipse(((p * 89 + 44) % (size - 24)) + 12, y + size / 16, 4.5 * scale, 2.5 * scale, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#47240b';
      ctx.fillRect(0, y + size / 8 - 2 * scale, size, 2 * scale);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  if (kind === 'ground') {
    tex.repeat.set(48, 34);
  } else if (kind === 'wood') {
    tex.repeat.set(2, 2);
  }
  return tex;
}

export function getRegionCenterThree(region: RegionId): THREE.Vector3 {
  const e = getRegionEllipse(region);
  return new THREE.Vector3(toThreeX(e.cx), 0, toThreeZ(e.cy));
}

/**
 * Synchronized 4-harmonic ocean wave height & surface slope (exact match to Ocean Shader vertex displacement)
 */
export function getOceanWaveState(
  tx: number,
  tz: number,
  elapsed: number,
  waveAmp = 0.21
): { height: number; slopeX: number; slopeZ: number } {
  const a1 = tx * 0.34 + elapsed * 1.55;
  const b1 = tz * 0.30 - elapsed * 1.15;
  const a2 = tx * 0.58 - tz * 0.44 + elapsed * 2.15;
  const a3 = tx * 0.22 + tz * 0.62 - elapsed * 1.40;
  const a4 = tx * 0.14 + tz * 0.18 + elapsed * 0.85;

  const w1 = Math.sin(a1) * Math.cos(b1);
  const w2 = Math.sin(a2) * 0.48;
  const w3 = Math.cos(a3) * 0.34;
  const w4 = Math.sin(a4) * 0.42;

  const height = (w1 + w2 + w3 + w4) * waveAmp;
  const slopeX =
    (Math.cos(a1) * Math.cos(b1) * 0.34 +
      Math.cos(a2) * 0.58 * 0.48 -
      Math.sin(a3) * 0.22 * 0.34 +
      Math.cos(a4) * 0.14 * 0.42) *
    waveAmp;
  const slopeZ =
    (-Math.sin(a1) * Math.sin(b1) * 0.30 -
      Math.cos(a2) * 0.44 * 0.48 -
      Math.sin(a3) * 0.62 * 0.34 +
      Math.cos(a4) * 0.18 * 0.42) *
    waveAmp;

  return { height, slopeX, slopeZ };
}
