import * as THREE from 'three';
import { InteractionTarget, LanguageCode, ResolvedGraphicsQuality, ShadowQuality } from '../types/game';
import { t } from '../i18n/translations';

export const WORLD_SCALE = 0.05; // 100 game units = 5 Three.js meters
export const PALACE_FLOOR_HEIGHT_GU = 84; // 4.2m per floor
export const PALACE_FLOOR_HEIGHT_M = PALACE_FLOOR_HEIGHT_GU * WORLD_SCALE; // 4.2m

export interface PalaceWallSeg {
  x1: number; // local to palace center (in game units)
  y1: number;
  x2: number;
  y2: number;
  thickness: number;
  floor: 0 | 1 | 2 | 'both' | 'all';
  height?: number; // override height in meters (e.g. 1.1m balcony railing)
  kind?: 'wall' | 'window' | 'railing' | 'perimeter' | 'arch';
}

export interface PalaceRect {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface PalaceStaircase {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  dir: 'north' | 'south' | 'east' | 'west'; // direction walking UP from fromFloor -> fromFloor + 1
  fromFloor?: 0 | 1;
}

export interface PalaceFurnitureSpec {
  id: string;
  floor: 0 | 1 | 2;
  lx: number;
  ly: number;
  w: number; // game units
  d: number; // game units
  rot?: number;
  kind:
    | 'bed'
    | 'sofa'
    | 'table_round'
    | 'banquet_table'
    | 'kitchen_counter'
    | 'kitchen_island'
    | 'bathtub'
    | 'vanity'
    | 'bookshelf'
    | 'desk'
    | 'rug'
    | 'wardrobe'
    | 'fountain'
    | 'chest'
    | 'planter';
  solid?: boolean;
  action?: 'rest' | 'feast' | 'fountain' | 'treasure' | 'library';
}

export interface PalaceLightSpec {
  lx: number;
  ly: number;
  floor: 0 | 1 | 2 | 'exterior';
  kind: 'chandelier' | 'sconce' | 'garden_lamp';
  color: string;
  intensity: number;
  distance: number;
}

export interface PalaceBlueprint {
  id: 'solarium' | 'imperial';
  nameEn: string;
  nameFa: string;
  cx: number;
  cy: number;
  baseTerrainY: number; // Three.js meters
  theme: 'solarium' | 'imperial';
  groundsRect: PalaceRect; // local coords around (cx, cy)
  buildingRect: PalaceRect; // local coords around (cx, cy)
  /** Floor 1 walkable slabs (omits central atrium & staircase well so you see Floor 0 below) */
  floor1Slabs: PalaceRect[];
  /** Optional Floor 2 walkable slabs (rooms, galleries, balconies & sky terraces) */
  floor2Slabs?: PalaceRect[];
  /** Staircases connecting floors */
  stairs: PalaceStaircase[];
  /** Walls & perimeter barriers (all doorways are real open gaps!) */
  walls: PalaceWallSeg[];
  /** Decorative & interactive furniture */
  furniture: PalaceFurnitureSpec[];
  /** Interior & exterior light fixtures */
  lights: PalaceLightSpec[];
  /** Exterior entrance walkways (for stone paving) */
  walkways: PalaceRect[];
  /** Roof configuration for multi-floor palaces */
  numFloors?: 2 | 3;
}

/** Helper to build a wall line with an open doorway gap along X or Y */
function wallWithDoorX(
  x1: number,
  x2: number,
  y: number,
  doorCenterX: number,
  doorHalfWidth: number,
  thickness: number,
  floor: 0 | 1 | 2 | 'both' | 'all',
  kind: PalaceWallSeg['kind'] = 'wall'
): PalaceWallSeg[] {
  const d1 = doorCenterX - doorHalfWidth;
  const d2 = doorCenterX + doorHalfWidth;
  const res: PalaceWallSeg[] = [];
  if (d1 > x1 + 4) res.push({ x1, y1: y, x2: d1, y2: y, thickness, floor, kind });
  if (x2 > d2 + 4) res.push({ x1: d2, y1: y, x2, y2: y, thickness, floor, kind });
  return res;
}

function wallWithTwoDoorsX(
  x1: number,
  x2: number,
  y: number,
  door1X: number,
  door2X: number,
  doorHalfWidth: number,
  thickness: number,
  floor: 0 | 1 | 2,
  kind: PalaceWallSeg['kind'] = 'wall'
): PalaceWallSeg[] {
  const res: PalaceWallSeg[] = [];
  if (door1X - doorHalfWidth > x1 + 4) {
    res.push({ x1, y1: y, x2: door1X - doorHalfWidth, y2: y, thickness, floor, kind });
  }
  if (door2X - doorHalfWidth > door1X + doorHalfWidth + 4) {
    res.push({
      x1: door1X + doorHalfWidth,
      y1: y,
      x2: door2X - doorHalfWidth,
      y2: y,
      thickness,
      floor,
      kind,
    });
  }
  if (door2X + doorHalfWidth < x2 - 4) {
    res.push({ x1: door2X + doorHalfWidth, y1: y, x2, y2: y, thickness, floor, kind });
  }
  return res;
}

function wallWithDoorY(
  x: number,
  y1: number,
  y2: number,
  doorCenterY: number,
  doorHalfWidth: number,
  thickness: number,
  floor: 0 | 1 | 2 | 'both' | 'all',
  kind: PalaceWallSeg['kind'] = 'wall'
): PalaceWallSeg[] {
  const d1 = doorCenterY - doorHalfWidth;
  const d2 = doorCenterY + doorHalfWidth;
  const res: PalaceWallSeg[] = [];
  if (d1 > y1 + 4) res.push({ x1: x, y1, x2: x, y2: d1, thickness, floor, kind });
  if (y2 > d2 + 4) res.push({ x1: x, y1: d2, x2: x, y2, thickness, floor, kind });
  return res;
}

function wallWithTwoDoorsY(
  x: number,
  y1: number,
  y2: number,
  door1Y: number,
  door2Y: number,
  doorHalfWidth: number,
  thickness: number,
  floor: 0 | 1 | 2,
  kind: PalaceWallSeg['kind'] = 'wall'
): PalaceWallSeg[] {
  const res: PalaceWallSeg[] = [];
  if (door1Y - doorHalfWidth > y1 + 4) {
    res.push({ x1: x, y1, x2: x, y2: door1Y - doorHalfWidth, thickness, floor, kind });
  }
  if (door2Y - doorHalfWidth > door1Y + doorHalfWidth + 4) {
    res.push({
      x1: x,
      y1: door1Y + doorHalfWidth,
      x2: x,
      y2: door2Y - doorHalfWidth,
      thickness,
      floor,
      kind,
    });
  }
  if (door2Y + doorHalfWidth < y2 - 4) {
    res.push({ x1: x, y1: door2Y + doorHalfWidth, x2: x, y2, thickness, floor, kind });
  }
  return res;
}

/* ============================================================================
   PALACE 1: SOLARIUM ROYAL ESTATE (Main Island — Southern Coastal Terrace)
   Center: (2620, 2180), Perimeter Grounds: 760x600 (38m x 30m)
   Building: 560x360 (28m x 18m) + 2 Floors + Duplex Atrium + Balcony
============================================================================ */
const SOLARIUM_PALACE: PalaceBlueprint = {
  id: 'solarium',
  nameEn: 'Solarium Royal Palace',
  nameFa: 'کاخ سلطنتی سولاریوم',
  cx: 2620,
  cy: 2130,
  baseTerrainY: 1.55,
  theme: 'solarium',
  groundsRect: { xMin: -380, xMax: 380, yMin: -250, yMax: 350 },
  buildingRect: { xMin: -280, xMax: 280, yMin: -180, yMax: 180 },
  floor1Slabs: [
    // West Upper Wing
    { xMin: -280, xMax: -80, yMin: -180, yMax: 180 },
    // East Upper Wing
    { xMin: 80, xMax: 280, yMin: -180, yMax: 180 },
    // North Mezzanine Landing (connects stairs top at y=-110 to West & East wings)
    { xMin: -80, xMax: 80, yMin: -180, yMax: -110 },
    // Narrow side overlook walkways flanking the atrium
    { xMin: -80, xMax: -44, yMin: -110, yMax: 180 },
    { xMin: 44, xMax: 80, yMin: -110, yMax: 180 },
    // South Sea-View Balcony
    { xMin: -175, xMax: 175, yMin: 180, yMax: 238 },
  ],
  stairs: [
    // Central Grand Staircase: Floor 0 at y=+15 climbing North to Floor 1 at y=-110
    { xMin: -38, xMax: 38, yMin: -110, yMax: 15, dir: 'north' },
  ],
  walkways: [
    // South Royal Gate Promenade
    { xMin: -65, xMax: 65, yMin: 180, yMax: 375 },
    // West Garden Gate Path
    { xMin: -405, xMax: -280, yMin: -45, yMax: 45 },
    // Courtyard cross-walk
    { xMin: -220, xMax: 220, yMin: 235, yMax: 295 },
  ],
  walls: [
    // --- OUTER PERIMETER WALLS (Wide Open South & West Grand Gates!) ---
    ...wallWithDoorX(-380, 380, 350, 0, 72, 16, 0, 'perimeter'), // Open 144gu South Gate
    { x1: -380, y1: -250, x2: 380, y2: -250, thickness: 16, floor: 0, kind: 'perimeter' }, // North wall
    ...wallWithDoorY(-380, -250, 350, 0, 62, 16, 0, 'perimeter'), // Open 124gu West Gate
    { x1: 380, y1: -250, x2: 380, y2: 350, thickness: 16, floor: 0, kind: 'perimeter' }, // East wall

    // --- PALACE EXTERIOR WALLS (GROUND FLOOR = 0) ---
    ...wallWithDoorX(-280, 280, 180, 0, 56, 14, 0, 'window'), // South front facade w/ 112gu Grand Entrance
    { x1: -280, y1: -180, x2: 280, y2: -180, thickness: 14, floor: 0, kind: 'window' }, // North rear facade
    ...wallWithDoorY(-280, -180, 180, 0, 42, 14, 0, 'window'), // West side facade w/ garden door
    { x1: 280, y1: -180, x2: 280, y2: 180, thickness: 14, floor: 0, kind: 'window' }, // East side facade

    // --- PALACE EXTERIOR WALLS (UPPER FLOOR = 1) ---
    // South wall has two open doors onto the South Sea-View Balcony at x=-120 and x=+120
    ...wallWithDoorX(-280, 0, 180, -120, 28, 14, 1, 'window'),
    ...wallWithDoorX(0, 280, 180, 120, 28, 14, 1, 'window'),
    { x1: -280, y1: -180, x2: 280, y2: -180, thickness: 14, floor: 1, kind: 'window' },
    { x1: -280, y1: -180, x2: -280, y2: 180, thickness: 14, floor: 1, kind: 'window' },
    { x1: 280, y1: -180, x2: 280, y2: 180, thickness: 14, floor: 1, kind: 'window' },

    // --- SOUTH BALCONY RAILINGS (Floor 1) ---
    { x1: -175, y1: 238, x2: 175, y2: 238, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: -175, y1: 180, x2: -175, y2: 238, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: 175, y1: 180, x2: 175, y2: 238, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },

    // --- FLOOR 0 INTERIOR ROOM PARTITIONS ---
    // West Atrium Wall (doors to Dining/Kitchen at y=-85 and Living Room at y=+95)
    ...wallWithDoorY(-80, -180, 10, -85, 32, 10, 0),
    ...wallWithDoorY(-80, 10, 180, 95, 32, 10, 0),
    // West Wing Cross Wall between Kitchen/Dining & Living Room (door at x=-180)
    ...wallWithDoorX(-280, -80, 10, -180, 32, 10, 0),
    // East Atrium Wall (doors to Guest Suite at y=-85 and Reception Salon at y=+95)
    ...wallWithDoorY(80, -180, 10, -85, 32, 10, 0),
    ...wallWithDoorY(80, 10, 180, 95, 32, 10, 0),
    // East Wing Cross Wall between Guest Suite & Reception Salon (door at x=+140)
    ...wallWithDoorX(80, 280, 10, 140, 28, 10, 0),
    // Ground Bathroom Partition inside North-East corner (x=200, y=-180..+10, door at y=-85)
    ...wallWithDoorY(200, -180, 10, -85, 26, 9, 0),
    // Staircase side balustrades (keep player neatly on the steps on Floor 0 & Floor 1)
    { x1: -40, y1: -110, x2: -40, y2: 15, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    { x1: 40, y1: -110, x2: 40, y2: 15, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    { x1: -44, y1: 15, x2: -44, y2: 180, thickness: 6, floor: 1, height: 1.1, kind: 'railing' },
    { x1: 44, y1: 15, x2: 44, y2: 180, thickness: 6, floor: 1, height: 1.1, kind: 'railing' },

    // --- FLOOR 1 INTERIOR ROOM PARTITIONS ---
    // Upper West Corridor Walls (doors at y=-145 into Study/Library & y=+95? Wait: doorway at y=-145 into Study)
    ...wallWithDoorY(-80, -180, -10, -142, 28, 10, 1),
    { x1: -80, y1: -10, x2: -80, y2: 180, thickness: 10, floor: 1 },
    // Partition between North-West Library & South-West Master Suite (door at x=-180)
    ...wallWithDoorX(-280, -80, -10, -210, 32, 10, 1),
    // Master Ensuite Bathroom inside South-West wing (x=-155, y=-10..180, door at y=+80)
    ...wallWithDoorY(-155, -10, 180, 80, 26, 9, 1),
    // Upper East Corridor Walls (door at y=-142 into Upper Lounge)
    ...wallWithDoorY(80, -180, -10, -142, 28, 10, 1),
    { x1: 80, y1: -10, x2: 80, y2: 180, thickness: 10, floor: 1 },
    // Partition between Upper Lounge & Royal Bedroom (door at x=+180)
    ...wallWithDoorX(80, 280, -10, 180, 32, 10, 1),
  ],
  furniture: [
    // Courtyard Twin Marble Fountains (flanking South Promenade)
    { id: 'sol_fountain_w', floor: 0, lx: -165, ly: 270, w: 54, d: 54, kind: 'fountain', solid: true, action: 'fountain' },
    { id: 'sol_fountain_e', floor: 0, lx: 165, ly: 270, w: 54, d: 54, kind: 'fountain', solid: true, action: 'fountain' },
    // Foyer Royal Carpet & Planters
    { id: 'sol_foyer_rug', floor: 0, lx: 0, ly: 105, w: 72, d: 110, kind: 'rug', solid: false },
    { id: 'sol_planter_1', floor: 0, lx: -65, ly: 162, w: 18, d: 18, kind: 'planter', solid: true },
    { id: 'sol_planter_2', floor: 0, lx: 65, ly: 162, w: 18, d: 18, kind: 'planter', solid: true },
    // Floor 0 SW Living Room
    { id: 'sol_living_rug', floor: 0, lx: -180, ly: 95, w: 92, d: 76, kind: 'rug', solid: false },
    { id: 'sol_sofa_1', floor: 0, lx: -230, ly: 95, w: 26, d: 68, kind: 'sofa', solid: true },
    { id: 'sol_sofa_2', floor: 0, lx: -175, ly: 145, w: 68, d: 26, kind: 'sofa', solid: true },
    { id: 'sol_coffee_tbl', floor: 0, lx: -175, ly: 95, w: 32, d: 22, kind: 'table_round', solid: true },
    // Floor 0 NW Grand Kitchen & Banquet Dining
    { id: 'sol_banquet', floor: 0, lx: -145, ly: -90, w: 68, d: 38, kind: 'banquet_table', solid: true, action: 'feast' },
    { id: 'sol_k_counter', floor: 0, lx: -252, ly: -115, w: 28, d: 110, kind: 'kitchen_counter', solid: true },
    { id: 'sol_k_island', floor: 0, lx: -205, ly: -145, w: 56, d: 24, kind: 'kitchen_island', solid: true },
    // Floor 0 SE Reception Salon
    { id: 'sol_salon_rug', floor: 0, lx: 185, ly: 95, w: 90, d: 76, kind: 'rug', solid: false },
    { id: 'sol_salon_sofa', floor: 0, lx: 235, ly: 95, w: 26, d: 68, kind: 'sofa', solid: true },
    { id: 'sol_salon_tbl', floor: 0, lx: 175, ly: 95, w: 36, d: 36, kind: 'table_round', solid: true },
    // Floor 0 NE Guest Bedroom & Marble Bath
    { id: 'sol_guest_bed', floor: 0, lx: 140, ly: -135, w: 52, d: 44, kind: 'bed', solid: true, action: 'rest' },
    { id: 'sol_guest_wardrobe', floor: 0, lx: 105, ly: -28, w: 40, d: 20, kind: 'wardrobe', solid: true },
    { id: 'sol_bath0_tub', floor: 0, lx: 248, ly: -140, w: 38, d: 26, kind: 'bathtub', solid: true },
    { id: 'sol_bath0_vanity', floor: 0, lx: 248, ly: -32, w: 24, d: 40, kind: 'vanity', solid: true },
    // Floor 1 NW Private Study / Library & Royal Treasure Chest
    { id: 'sol_lib_desk', floor: 1, lx: -195, ly: -110, w: 52, d: 28, kind: 'desk', solid: true, action: 'library' },
    { id: 'sol_lib_shelf1', floor: 1, lx: -255, ly: -95, w: 22, d: 95, kind: 'bookshelf', solid: true },
    { id: 'sol_lib_chest', floor: 1, lx: -125, ly: -155, w: 28, d: 20, kind: 'chest', solid: true, action: 'treasure' },
    // Floor 1 SW Master Suite & Master Bath
    { id: 'sol_master_bed', floor: 1, lx: -225, ly: 85, w: 58, d: 48, kind: 'bed', solid: true, action: 'rest' },
    { id: 'sol_master_rug', floor: 1, lx: -215, ly: 85, w: 78, d: 78, kind: 'rug', solid: false },
    { id: 'sol_master_tub', floor: 1, lx: -115, ly: 140, w: 42, d: 28, kind: 'bathtub', solid: true },
    { id: 'sol_master_vanity', floor: 1, lx: -112, ly: 22, w: 36, d: 22, kind: 'vanity', solid: true },
    // Floor 1 NE Upper Lounge & SE Royal Bedroom
    { id: 'sol_up_sofa', floor: 1, lx: 225, ly: -95, w: 26, d: 68, kind: 'sofa', solid: true },
    { id: 'sol_up_tbl', floor: 1, lx: 165, ly: -95, w: 34, d: 34, kind: 'table_round', solid: true },
    { id: 'sol_se_bed', floor: 1, lx: 215, ly: 95, w: 52, d: 46, kind: 'bed', solid: true, action: 'rest' },
    { id: 'sol_se_chest', floor: 1, lx: 120, ly: 32, w: 28, d: 20, kind: 'chest', solid: true, action: 'treasure' },
  ],
  lights: [
    // Bright Chandeliers & Ceiling Lights (Active Night & Day)
    { lx: 0, ly: 75, floor: 1, kind: 'chandelier', color: '#ffd980', intensity: 2.9, distance: 32 },
    { lx: -180, ly: 95, floor: 0, kind: 'chandelier', color: '#ffd57a', intensity: 2.2, distance: 20 },
    { lx: -180, ly: -95, floor: 0, kind: 'chandelier', color: '#ffe199', intensity: 2.2, distance: 20 },
    { lx: 180, ly: 95, floor: 0, kind: 'chandelier', color: '#ffd57a', intensity: 2.2, distance: 20 },
    { lx: 165, ly: -95, floor: 0, kind: 'sconce', color: '#ffcf6e', intensity: 1.8, distance: 16 },
    { lx: -185, ly: -95, floor: 1, kind: 'chandelier', color: '#ffd980', intensity: 2.1, distance: 20 },
    { lx: -200, ly: 85, floor: 1, kind: 'chandelier', color: '#ffd57a', intensity: 2.1, distance: 20 },
    { lx: 185, ly: -95, floor: 1, kind: 'sconce', color: '#ffd980', intensity: 1.9, distance: 18 },
    { lx: 185, ly: 95, floor: 1, kind: 'sconce', color: '#ffd57a', intensity: 1.9, distance: 18 },
    // Exterior Courtyard & Grand Gate Lamps
    { lx: -85, ly: 350, floor: 'exterior', kind: 'garden_lamp', color: '#ffcb6b', intensity: 2.4, distance: 22 },
    { lx: 85, ly: 350, floor: 'exterior', kind: 'garden_lamp', color: '#ffcb6b', intensity: 2.4, distance: 22 },
    { lx: -380, ly: -70, floor: 'exterior', kind: 'garden_lamp', color: '#ffcb6b', intensity: 2.1, distance: 18 },
    { lx: -380, ly: 70, floor: 'exterior', kind: 'garden_lamp', color: '#ffcb6b', intensity: 2.1, distance: 18 },
    { lx: -165, ly: 225, floor: 'exterior', kind: 'garden_lamp', color: '#ffe082', intensity: 2.0, distance: 18 },
    { lx: 165, ly: 225, floor: 'exterior', kind: 'garden_lamp', color: '#ffe082', intensity: 2.0, distance: 18 },
  ],
};

/* ============================================================================
   PALACE 2: GRAND OBSIDIAN-JADE IMPERIAL PALACE (Stormfang Isle — ~10x Expansion)
   Center: (6820, 1580), Perimeter Grounds: 1600x1320 (80m x 66m)
   Main Palace: 1160x1000 (58m x 50m) × 3 Interconnected Floors + Sky Terraces (~10x!)
============================================================================ */
const IMPERIAL_PALACE: PalaceBlueprint = {
  id: 'imperial',
  nameEn: 'Obsidian-Jade Imperial Palace',
  nameFa: 'کاخ امپراتوری ابسیدین و یشم',
  cx: 6820,
  cy: 1580,
  baseTerrainY: 2.0,
  theme: 'imperial',
  numFloors: 3,
  groundsRect: { xMin: -820, xMax: 780, yMin: -660, yMax: 660 },
  buildingRect: { xMin: -580, xMax: 580, yMin: -500, yMax: 500 },
  floor1Slabs: [
    // North Upper Wing
    { xMin: -580, xMax: 580, yMin: -500, yMax: -140 },
    // South Upper Wing
    { xMin: -580, xMax: 580, yMin: 140, yMax: 500 },
    // West Atrium Gallery
    { xMin: -580, xMax: -140, yMin: -140, yMax: 140 },
    // East Mezzanine Landing (top of Twin Ground->1 Stairs at x=190)
    { xMin: 190, xMax: 580, yMin: -140, yMax: 140 },
    // West Colonnade Balcony (Floor 1 exterior terrace)
    { xMin: -665, xMax: -580, yMin: -320, yMax: 320 },
    // East Sea-View Balcony Terrace (Floor 1 exterior terrace)
    { xMin: 580, xMax: 685, yMin: -280, yMax: 280 },
  ],
  floor2Slabs: [
    // West Covered Crown Wing + Sky Terrace edges (completely clear of 1->2 stairwells -290..-150)
    { xMin: -580, xMax: -290, yMin: -500, yMax: 500 },
    // North Sky Terrace outer strip & East terrace section
    { xMin: -290, xMax: -150, yMin: -500, yMax: -318 },
    { xMin: -150, xMax: 580, yMin: -500, yMax: -240 },
    // South Sky Terrace outer strip & East terrace section
    { xMin: -290, xMax: -150, yMin: 318, yMax: 500 },
    { xMin: -150, xMax: 580, yMin: 240, yMax: 500 },
    // North & South Triple-Height Atrium Gallery Corridors
    { xMin: -290, xMax: 290, yMin: -240, yMax: -140 },
    { xMin: -290, xMax: 290, yMin: 140, yMax: 240 },
    // East Royal Observatory & Sky Hall
    { xMin: 290, xMax: 580, yMin: -240, yMax: 240 },
    // Floor 2 West Crown Balcony
    { xMin: -665, xMax: -580, yMin: -170, yMax: 170 },
  ],
  stairs: [
    // Ground (0) -> Second Floor (1) Twin Imperial Staircases flanking Central Processional Aisle
    { xMin: 50, xMax: 190, yMin: -135, yMax: -65, dir: 'east', fromFloor: 0 },
    { xMin: 50, xMax: 190, yMin: 65, yMax: 135, dir: 'east', fromFloor: 0 },
    // Second Floor (1) -> Third Floor (2) Twin Wing Staircases (walk West from x=-150 up to x=-290)
    { xMin: -290, xMax: -150, yMin: -315, yMax: -245, dir: 'west', fromFloor: 1 },
    { xMin: -290, xMax: -150, yMin: 245, yMax: 315, dir: 'west', fromFloor: 1 },
  ],
  walkways: [
    // Grand West Gate Promenade (leads straight from ws_palace_imperial at 5860 to West Portico at -580)
    { xMin: -980, xMax: -580, yMin: -88, yMax: 88 },
    // North Garden Gate Path
    { xMin: -85, xMax: 85, yMin: -720, yMax: -500 },
    // South Garden Gate Path
    { xMin: -85, xMax: 85, yMin: 500, yMax: 720 },
    // East Garden Exit Path
    { xMin: 580, xMax: 820, yMin: -80, yMax: 80 },
  ],
  walls: [
    // --- OUTER PERIMETER CITADEL WALLS (Wide Open West, North, South & East Gates) ---
    ...wallWithDoorY(-820, -660, 660, 0, 82, 18, 0, 'perimeter'),
    ...wallWithDoorY(780, -660, 660, 0, 74, 18, 0, 'perimeter'),
    ...wallWithDoorX(-820, 780, -660, 0, 76, 18, 0, 'perimeter'),
    ...wallWithDoorX(-820, 780, 660, 0, 76, 18, 0, 'perimeter'),

    // --- FLOOR 0 EXTERIOR FACADE WALLS ---
    ...wallWithDoorY(-580, -500, 500, 0, 84, 14, 0, 'window'), // 168gu Grand West Entrance
    ...wallWithDoorY(580, -500, 500, 0, 55, 14, 0, 'window'), // East Garden Portal
    ...wallWithDoorX(-580, 580, -500, 0, 55, 14, 0, 'window'), // North Courtyard Door
    ...wallWithDoorX(-580, 580, 500, 0, 55, 14, 0, 'window'), // South Garden Door

    // --- FLOOR 1 EXTERIOR FACADE WALLS (Doors onto West Colonnade & East Sea-View Terrace) ---
    ...wallWithTwoDoorsY(-580, -500, 0, -215, -28, 34, 14, 1, 'window'),
    ...wallWithTwoDoorsY(-580, 0, 500, 28, 215, 34, 14, 1, 'window'),
    ...wallWithTwoDoorsY(580, -500, 0, -185, -28, 34, 14, 1, 'window'),
    ...wallWithTwoDoorsY(580, 0, 500, 28, 185, 34, 14, 1, 'window'),
    { x1: -580, y1: -500, x2: 580, y2: -500, thickness: 14, floor: 1, kind: 'window' },
    { x1: -580, y1: 500, x2: 580, y2: 500, thickness: 14, floor: 1, kind: 'window' },

    // --- FLOOR 1 EXTERIOR BALCONY RAILINGS ---
    { x1: -665, y1: -320, x2: -665, y2: 320, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: -665, y1: -320, x2: -580, y2: -320, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: -665, y1: 320, x2: -580, y2: 320, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },

    { x1: 685, y1: -280, x2: 685, y2: 280, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: 580, y1: -280, x2: 685, y2: -280, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: 580, y1: 280, x2: 685, y2: 280, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },

    // --- FLOOR 0 INTERIOR ROOM PARTITIONS ---
    ...wallWithTwoDoorsX(-580, 580, -140, -360, 340, 42, 10, 0),
    ...wallWithDoorY(60, -500, -140, -320, 40, 10, 0), // NW Banquet Hall <-> NE Kitchen
    ...wallWithTwoDoorsX(-580, 580, 140, -360, 340, 42, 10, 0),
    ...wallWithDoorY(60, 140, 500, 320, 40, 10, 0), // SW Lounge <-> SE Suites
    ...wallWithDoorX(60, 580, 330, 360, 38, 10, 0), // SE Jade Bath Sub-Suite
    ...wallWithDoorY(210, -140, 140, 0, 58, 12, 0), // Grand Arch into East Throne Chamber!

    // --- FLOOR 0->1 STAIRCASE RAILS & FLOOR 1 ATRIUM BALUSTRADES ---
    { x1: 50, x2: 190, y1: -138, y2: -138, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    { x1: 50, x2: 190, y1: -62, y2: -62, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    { x1: 50, x2: 190, y1: 62, y2: 62, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    { x1: 50, x2: 190, y1: 138, y2: 138, thickness: 8, floor: 'both', height: 1.1, kind: 'railing' },
    // Floor 1 atrium railings preventing accidental fall into Floor 0 void (leaves x=190,-55..55 open? No, east mezzanine edge is at x=190 between -62 and 62!)
    { x1: -140, x2: 50, y1: -140, y2: -140, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: -140, x2: 50, y1: 140, y2: 140, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: -140, x2: -140, y1: -140, y2: 140, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },
    { x1: 190, x2: 190, y1: -62, y2: 62, thickness: 8, floor: 1, height: 1.15, kind: 'railing' },

    // --- FLOOR 1 INTERIOR ROOM PARTITIONS ---
    ...wallWithTwoDoorsX(-580, 580, -140, -370, 350, 42, 10, 1),
    ...wallWithDoorY(0, -500, -140, -320, 40, 10, 1), // NW Library <-> NE Ambassador Suites
    ...wallWithTwoDoorsX(-580, 580, 140, -370, 350, 42, 10, 1),
    ...wallWithDoorY(0, 140, 500, 320, 40, 10, 1), // SW Jade Bathhouse <-> SE Vault & Study
    // Floor 1->2 Staircase side rails (East opening x=-150 stays wide open on Floor 1!)
    { x1: -290, x2: -150, y1: -318, y2: -318, thickness: 8, floor: 1, height: 1.1, kind: 'railing' },
    { x1: -290, x2: -150, y1: -242, y2: -242, thickness: 8, floor: 1, height: 1.1, kind: 'railing' },
    { x1: -290, x2: -150, y1: 242, y2: 242, thickness: 8, floor: 1, height: 1.1, kind: 'railing' },
    { x1: -290, x2: -150, y1: 318, y2: 318, thickness: 8, floor: 1, height: 1.1, kind: 'railing' },

    // --- FLOOR 2 INTERIOR WALLS, ATRIUM BALUSTRADES & OPEN SKY TERRACE PARAPETS ---
    // West Covered Crown Hall walls (x:-580..-290, y:-240..240)
    ...wallWithDoorY(-580, -240, 240, 0, 52, 14, 2, 'window'), // Opens to West Crown Balcony
    ...wallWithDoorX(-580, -290, -240, -435, 44, 12, 2, 'window'), // Opens to North Sky Terrace
    ...wallWithDoorX(-580, -290, 240, -435, 44, 12, 2, 'window'), // Opens to South Sky Terrace
    { x1: -290, y1: -140, x2: -290, y2: 140, thickness: 8, floor: 2, height: 1.15, kind: 'railing' }, // Atrium edge (N/S galleries wide open!)
    // East Royal Observatory Hall walls (x:290..580, y:-240..240)
    { x1: 580, y1: -240, x2: 580, y2: 240, thickness: 14, floor: 2, kind: 'window' },
    ...wallWithDoorX(290, 580, -240, 435, 44, 12, 2, 'window'), // Opens to North Sky Terrace
    ...wallWithDoorX(290, 580, 240, 435, 44, 12, 2, 'window'), // Opens to South Sky Terrace
    { x1: 290, y1: -140, x2: 290, y2: 140, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    // North & South Gallery inner atrium rails + outer terrace rails
    { x1: -290, x2: 290, y1: -140, y2: -140, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -290, x2: 290, y1: 140, y2: 140, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    ...wallWithDoorX(-290, 290, -240, -20, 48, 8, 2, 'railing'), // Gallery->North Terrace open passage
    ...wallWithDoorX(-290, 290, 240, -20, 48, 8, 2, 'railing'), // Gallery->South Terrace open passage
    // Floor 2 Stairwell Guard Rails (only West exit x=-290 open!)
    { x1: -150, y1: -318, x2: -150, y2: -242, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -290, y1: -318, x2: -150, y2: -318, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -290, y1: -242, x2: -150, y2: -242, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -150, y1: 242, x2: -150, y2: 318, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -290, y1: 242, x2: -150, y2: 242, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -290, y1: 318, x2: -150, y2: 318, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    // Floor 2 Outer Terrace & Crown Balcony Parapet Railings
    { x1: -580, y1: -500, x2: 580, y2: -500, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -580, y1: 500, x2: 580, y2: 500, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -580, y1: -500, x2: -580, y2: -240, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -580, y1: 240, x2: -580, y2: 500, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: 580, y1: -500, x2: 580, y2: -240, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: 580, y1: 240, x2: 580, y2: 500, thickness: 10, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -665, y1: -170, x2: -665, y2: 170, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -665, y1: -170, x2: -580, y2: -170, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
    { x1: -665, y1: 170, x2: -580, y2: 170, thickness: 8, floor: 2, height: 1.15, kind: 'railing' },
  ],
  furniture: [
    // --- EXTERIOR COURTYARD FOUNTAINS & ROYAL PLANTERS ---
    { id: 'imp_fountain_nw', floor: 0, lx: -700, ly: -230, w: 72, d: 72, kind: 'fountain', solid: true, action: 'fountain' },
    { id: 'imp_fountain_sw', floor: 0, lx: -700, ly: 230, w: 72, d: 72, kind: 'fountain', solid: true, action: 'fountain' },
    { id: 'imp_courtyard_planter_1', floor: 0, lx: -700, ly: -450, w: 36, d: 36, kind: 'planter', solid: true },
    { id: 'imp_courtyard_planter_2', floor: 0, lx: -700, ly: 450, w: 36, d: 36, kind: 'planter', solid: true },

    // --- FLOOR 0: GRAND ATRIUM & EAST THRONE AUDIENCE HALL ---
    { id: 'imp_atrium_rug', floor: 0, lx: -240, ly: 0, w: 360, d: 130, kind: 'rug', solid: false },
    { id: 'imp_throne_rug', floor: 0, lx: 390, ly: 0, w: 280, d: 120, kind: 'rug', solid: false },
    { id: 'imp_throne_table', floor: 0, lx: 460, ly: 0, w: 68, d: 110, kind: 'banquet_table', solid: true, action: 'feast' },
    { id: 'imp_throne_chest', floor: 0, lx: 525, ly: -92, w: 36, d: 26, kind: 'chest', solid: true, action: 'treasure' },

    // Floor 0 NW Banquet Hall
    { id: 'imp_banquet_main', floor: 0, lx: -260, ly: -320, w: 240, d: 62, kind: 'banquet_table', solid: true, action: 'feast' },
    { id: 'imp_banquet_rug', floor: 0, lx: -260, ly: -320, w: 310, d: 140, kind: 'rug', solid: false },
    { id: 'imp_nw_sofa', floor: 0, lx: -510, ly: -410, w: 34, d: 92, kind: 'sofa', solid: true },

    // Floor 0 NE Imperial Kitchen
    { id: 'imp_k_island', floor: 0, lx: 290, ly: -320, w: 160, d: 44, kind: 'kitchen_island', solid: true, action: 'feast' },
    { id: 'imp_k_counter_n', floor: 0, lx: 320, ly: -465, w: 260, d: 34, kind: 'kitchen_counter', solid: true },
    { id: 'imp_k_counter_e', floor: 0, lx: 540, ly: -340, w: 34, d: 180, kind: 'kitchen_counter', solid: true },

    // Floor 0 SW Reception Lounge & Gallery
    { id: 'imp_liv_sofa_1', floor: 0, lx: -475, ly: 320, w: 36, d: 130, kind: 'sofa', solid: true },
    { id: 'imp_liv_tbl', floor: 0, lx: -340, ly: 320, w: 62, d: 62, kind: 'table_round', solid: true },
    { id: 'imp_sw_bookshelf', floor: 0, lx: -150, ly: 465, w: 180, d: 26, kind: 'bookshelf', solid: true },

    // Floor 0 SE Guest Wing & Bath
    { id: 'imp_guest_bed', floor: 0, lx: 240, ly: 225, w: 72, d: 56, kind: 'bed', solid: true, action: 'rest' },
    { id: 'imp_guest_wardrobe', floor: 0, lx: 530, ly: 210, w: 32, d: 78, kind: 'wardrobe', solid: true },
    { id: 'imp_bath0_tub', floor: 0, lx: 470, ly: 435, w: 78, d: 44, kind: 'bathtub', solid: true },
    { id: 'imp_bath0_vanity', floor: 0, lx: 210, ly: 460, w: 80, d: 30, kind: 'vanity', solid: true },

    // --- FLOOR 1: IMPERIAL LIBRARY, AMBASSADOR SUITES, JADE BATHHOUSE & ROYAL VAULT ---
    { id: 'imp_lib_desk', floor: 1, lx: -455, ly: -415, w: 96, d: 40, kind: 'desk', solid: true, action: 'library' },
    { id: 'imp_lib_shelf_w', floor: 1, lx: -545, ly: -340, w: 28, d: 190, kind: 'bookshelf', solid: true },
    { id: 'imp_lib_shelf_n', floor: 1, lx: -165, ly: -468, w: 170, d: 28, kind: 'bookshelf', solid: true },

    { id: 'imp_amb_bed', floor: 1, lx: 310, ly: -395, w: 82, d: 66, kind: 'bed', solid: true, action: 'rest' },
    { id: 'imp_amb_rug', floor: 1, lx: 310, ly: -310, w: 170, d: 150, kind: 'rug', solid: false },
    { id: 'imp_amb_wardrobe', floor: 1, lx: 535, ly: -330, w: 32, d: 88, kind: 'wardrobe', solid: true },

    { id: 'imp_jade_tub', floor: 1, lx: -445, ly: 420, w: 110, d: 56, kind: 'bathtub', solid: true },
    { id: 'imp_jade_vanity', floor: 1, lx: -540, ly: 310, w: 30, d: 92, kind: 'vanity', solid: true },

    { id: 'imp_vault_chest', floor: 1, lx: 465, ly: 425, w: 46, d: 32, kind: 'chest', solid: true, action: 'treasure' },
    { id: 'imp_vault_desk', floor: 1, lx: 245, ly: 330, w: 88, d: 42, kind: 'desk', solid: true, action: 'library' },

    // --- FLOOR 2: SOVEREIGN CROWN SUITE, SKY TERRACES & ROYAL OBSERVATORY ---
    { id: 'imp_crown_bed', floor: 2, lx: -465, ly: -90, w: 96, d: 78, kind: 'bed', solid: true, action: 'rest' },
    { id: 'imp_crown_rug', floor: 2, lx: -435, ly: 0, w: 185, d: 210, kind: 'rug', solid: false },
    { id: 'imp_crown_desk', floor: 2, lx: -465, ly: 120, w: 84, d: 38, kind: 'desk', solid: true, action: 'library' },
    { id: 'imp_obs_chest', floor: 2, lx: 495, ly: 0, w: 46, d: 34, kind: 'chest', solid: true, action: 'treasure' },
    { id: 'imp_obs_table', floor: 2, lx: 415, ly: 0, w: 68, d: 68, kind: 'table_round', solid: true },
    { id: 'imp_sky_planter_n', floor: 2, lx: 120, ly: -380, w: 42, d: 42, kind: 'planter', solid: true },
    { id: 'imp_sky_planter_s', floor: 2, lx: 120, ly: 380, w: 42, d: 42, kind: 'planter', solid: true },
  ],
  lights: [
    // Floor 0 & Atrium Warm Amber Chandeliers + Sconces
    { lx: -280, ly: 0, floor: 0, kind: 'chandelier', color: '#ffe0a3', intensity: 3.4, distance: 38 },
    { lx: 380, ly: 0, floor: 0, kind: 'chandelier', color: '#ffe5ad', intensity: 3.2, distance: 34 },
    { lx: -280, ly: -320, floor: 0, kind: 'chandelier', color: '#ffd888', intensity: 2.9, distance: 34 },
    { lx: 310, ly: -320, floor: 0, kind: 'chandelier', color: '#ffe2a6', intensity: 2.9, distance: 34 },
    { lx: -280, ly: 320, floor: 0, kind: 'chandelier', color: '#ffd888', intensity: 2.9, distance: 34 },
    { lx: 310, ly: 320, floor: 0, kind: 'chandelier', color: '#ffe0a3', intensity: 2.9, distance: 34 },
    // Floor 1 Chandeliers & Jade Sconces
    { lx: -290, ly: -320, floor: 1, kind: 'chandelier', color: '#ffe0a3', intensity: 3.0, distance: 34 },
    { lx: 300, ly: -320, floor: 1, kind: 'chandelier', color: '#ffe0a3', intensity: 3.0, distance: 34 },
    { lx: -290, ly: 320, floor: 1, kind: 'chandelier', color: '#a7f3d0', intensity: 2.8, distance: 34 },
    { lx: 300, ly: 320, floor: 1, kind: 'chandelier', color: '#ffe0a3', intensity: 3.0, distance: 34 },
    { lx: 0, ly: 0, floor: 2, kind: 'chandelier', color: '#ffe5ad', intensity: 3.5, distance: 42 },
    // Floor 2 Covered Suites & Sky Terraces
    { lx: -435, ly: 0, floor: 2, kind: 'chandelier', color: '#ffe0a3', intensity: 3.1, distance: 32 },
    { lx: 435, ly: 0, floor: 2, kind: 'chandelier', color: '#ffd888', intensity: 3.1, distance: 32 },
    { lx: 60, ly: -370, floor: 2, kind: 'sconce', color: '#a7f3d0', intensity: 2.4, distance: 26 },
    { lx: 60, ly: 370, floor: 2, kind: 'sconce', color: '#a7f3d0', intensity: 2.4, distance: 26 },
    // Exterior Gate, Portico & Courtyard Garden Lamps
    { lx: -820, ly: -105, floor: 'exterior', kind: 'garden_lamp', color: '#ffd166', intensity: 2.8, distance: 30 },
    { lx: -820, ly: 105, floor: 'exterior', kind: 'garden_lamp', color: '#ffd166', intensity: 2.8, distance: 30 },
    { lx: -610, ly: -105, floor: 'exterior', kind: 'garden_lamp', color: '#a7f3d0', intensity: 2.6, distance: 26 },
    { lx: -610, ly: 105, floor: 'exterior', kind: 'garden_lamp', color: '#a7f3d0', intensity: 2.6, distance: 26 },
    { lx: 0, ly: 660, floor: 'exterior', kind: 'garden_lamp', color: '#ffd166', intensity: 2.6, distance: 26 },
    { lx: 0, ly: -660, floor: 'exterior', kind: 'garden_lamp', color: '#ffd166', intensity: 2.6, distance: 26 },
  ],
};

export const PALACES: PalaceBlueprint[] = [SOLARIUM_PALACE, IMPERIAL_PALACE];

/* ============================================================================
   UNIFIED PALACE PHYSICS, MULTI-FLOOR ELEVATION & COLLISION ENGINE
============================================================================ */

export function getPalaceAt(x: number, y: number): { palace: PalaceBlueprint; insideBuilding: boolean; inGrounds: boolean } | null {
  for (const p of PALACES) {
    const lx = x - p.cx;
    const ly = y - p.cy;
    const inGrounds =
      lx >= p.groundsRect.xMin - 40 &&
      lx <= p.groundsRect.xMax + 40 &&
      ly >= p.groundsRect.yMin - 40 &&
      ly <= p.groundsRect.yMax + 40;
    if (!inGrounds) continue;
    const insideBuilding =
      lx >= p.buildingRect.xMin &&
      lx <= p.buildingRect.xMax &&
      ly >= p.buildingRect.yMin &&
      ly <= p.buildingRect.yMax;
    return { palace: p, insideBuilding, inGrounds: true };
  }
  return null;
}

/** Smoothly flattens terrain across each palace estate so buildings sit flush on flat stone/garden grounds */
export function getPalaceTerrainOverride(x: number, y: number): { weight: number; targetY: number } | null {
  for (const p of PALACES) {
    const lx = x - p.cx;
    const ly = y - p.cy;
    const pad = 95;
    if (
      lx >= p.groundsRect.xMin - pad &&
      lx <= p.groundsRect.xMax + pad &&
      ly >= p.groundsRect.yMin - pad &&
      ly <= p.groundsRect.yMax + pad
    ) {
      const dx = Math.max(0, p.groundsRect.xMin - lx, lx - p.groundsRect.xMax);
      const dy = Math.max(0, p.groundsRect.yMin - ly, ly - p.groundsRect.yMax);
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.1) return { weight: 1, targetY: p.baseTerrainY };
      if (dist < pad) {
        const w = 1 - dist / pad;
        return { weight: w * w * (3 - 2 * w), targetY: p.baseTerrainY };
      }
    }
  }
  return null;
}

function pointInRect(lx: number, ly: number, r: PalaceRect, pad = 0): boolean {
  return lx >= r.xMin - pad && lx <= r.xMax + pad && ly >= r.yMin - pad && ly <= r.yMax + pad;
}

/**
 * Computes player floor (0, 1, or 2) and continuous elevation (in game units above terrain)
 * cleanly supporting walking up/down multi-flight staircases and across upper rooms, balconies & terraces.
 */
export function computePalaceFloorAndElevation(
  x: number,
  y: number,
  prevFloor: number,
  region: string
): { floor: number; elevation: number; palaceId: string | null } {
  if (region !== 'main') return { floor: 0, elevation: 0, palaceId: null };

  for (const p of PALACES) {
    const lx = x - p.cx;
    const ly = y - p.cy;
    if (!pointInRect(lx, ly, p.groundsRect, 60)) continue;

    // 1. Check staircases matching neighboring floor (smooth ramp between fromFloor and fromFloor+1)
    for (const st of p.stairs) {
      const fromFl = st.fromFloor ?? 0;
      if (Math.abs(prevFloor - fromFl) <= 1 || prevFloor === fromFl + 1) {
        // Only engage stairs between prevFloor and adjacent floor when inside stair footprint
        const nearSourceFloor = prevFloor === fromFl || prevFloor === fromFl + 1;
        if (nearSourceFloor && lx >= st.xMin && lx <= st.xMax && ly >= st.yMin - 6 && ly <= st.yMax + 6) {
          let ratio = 0;
          if (st.dir === 'north') {
            ratio = (st.yMax - ly) / Math.max(1, st.yMax - st.yMin);
          } else if (st.dir === 'south') {
            ratio = (ly - st.yMin) / Math.max(1, st.yMax - st.yMin);
          } else if (st.dir === 'east') {
            ratio = (lx - st.xMin) / Math.max(1, st.xMax - st.xMin);
          } else {
            ratio = (st.xMax - lx) / Math.max(1, st.xMax - st.xMin);
          }
          ratio = Math.max(0, Math.min(1, ratio));
          return {
            floor: ratio >= 0.52 ? fromFl + 1 : fromFl,
            elevation: (fromFl + ratio) * PALACE_FLOOR_HEIGHT_GU,
            palaceId: p.id,
          };
        }
      }
    }

    // 2. If currently on Floor 2, stay on Floor 2 while over any Floor 2 slab
    if (prevFloor === 2 && p.floor2Slabs) {
      const onFloor2 = p.floor2Slabs.some((slab) => pointInRect(lx, ly, slab, 6));
      if (onFloor2) {
        return { floor: 2, elevation: PALACE_FLOOR_HEIGHT_GU * 2, palaceId: p.id };
      }
    }

    // 3. If currently on Floor 1 (or stepping onto Floor 1), stay while over any Floor 1 slab
    if (prevFloor >= 1) {
      const onUpperSlab = p.floor1Slabs.some((slab) => pointInRect(lx, ly, slab, 6));
      if (onUpperSlab) {
        return { floor: 1, elevation: PALACE_FLOOR_HEIGHT_GU, palaceId: p.id };
      }
    }

    // 4. Otherwise Ground Floor (marble podium slightly elevated +8gu inside building)
    const inBuilding = pointInRect(lx, ly, p.buildingRect, 4);
    return {
      floor: 0,
      elevation: inBuilding ? 8 : 0,
      palaceId: p.id,
    };
  }

  return { floor: 0, elevation: 0, palaceId: null };
}

function circleIntersectsSegment(
  cx: number,
  cy: number,
  r: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfThick: number
): boolean {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.001) return Math.hypot(cx - x1, cy - y1) < r + halfThick;
  let tVal = ((cx - x1) * vx + (cy - y1) * vy) / lenSq;
  tVal = Math.max(0, Math.min(1, tVal));
  const px = x1 + tVal * vx;
  const py = y1 + tVal * vy;
  return Math.hypot(cx - px, cy - py) < r + halfThick;
}

/** Checks exact per-floor palace walls, railings, and solid furniture */
export function checkPalaceCollision(
  x: number,
  y: number,
  floor: number,
  radius: number,
  region: string
): boolean {
  if (region !== 'main') return false;

  for (const p of PALACES) {
    const lx = x - p.cx;
    const ly = y - p.cy;
    if (!pointInRect(lx, ly, p.groundsRect, 30)) continue;

    // Check walls matching current floor
    for (const w of p.walls) {
      const matchesFloor =
        w.floor === 'all' ||
        w.floor === floor ||
        (w.floor === 'both' && (floor === 0 || floor === 1));
      if (!matchesFloor) continue;
      if (circleIntersectsSegment(lx, ly, radius, w.x1, w.y1, w.x2, w.y2, w.thickness * 0.5)) {
        return true;
      }
    }

    // Check solid furniture on current floor
    for (const f of p.furniture) {
      if (!f.solid || f.floor !== floor) continue;
      const hw = f.w * 0.45 + radius * 0.72;
      const hd = f.d * 0.45 + radius * 0.72;
      if (Math.abs(lx - f.lx) < hw && Math.abs(ly - f.ly) < hd) {
        return true;
      }
    }

    // Prevent falling off Floor 1 open balconies/mezzanine into atrium void
    if (floor === 1) {
      const onStairs = p.stairs.some(
        (st) =>
          ((st.fromFloor ?? 0) === 0 || st.fromFloor === 1) &&
          lx >= st.xMin - 4 &&
          lx <= st.xMax + 4 &&
          ly >= st.yMin - 8 &&
          ly <= st.yMax + 8
      );
      const onSlab = p.floor1Slabs.some((sl) => pointInRect(lx, ly, sl, 0.5));
      if (!onStairs && !onSlab) return true;
    }

    // Prevent falling off Floor 2 open balconies/sky terraces into lower voids
    if (floor === 2 && p.floor2Slabs) {
      const onStairs = p.stairs.some(
        (st) =>
          st.fromFloor === 1 &&
          lx >= st.xMin - 4 &&
          lx <= st.xMax + 4 &&
          ly >= st.yMin - 8 &&
          ly <= st.yMax + 8
      );
      const onSlab = p.floor2Slabs.some((sl) => pointInRect(lx, ly, sl, 0.5));
      if (!onStairs && !onSlab) return true;
    }
  }
  return false;
}

/** Blocks arrows/bullets from passing through solid palace exterior/interior walls */
export function checkPalaceProjectileHit(x: number, y: number, z: number, region: string): boolean {
  if (region !== 'main') return false;
  const projFloor: 0 | 1 | 2 =
    z >= PALACE_FLOOR_HEIGHT_GU * 1.65 ? 2 : z >= PALACE_FLOOR_HEIGHT_GU * 0.65 ? 1 : 0;

  for (const p of PALACES) {
    const lx = x - p.cx;
    const ly = y - p.cy;
    if (!pointInRect(lx, ly, p.groundsRect, 20)) continue;
    for (const w of p.walls) {
      if (w.kind === 'railing') continue; // can shoot over low balcony railings!
      const matchesFloor =
        w.floor === 'all' ||
        w.floor === projFloor ||
        (w.floor === 'both' && (projFloor === 0 || projFloor === 1));
      if (!matchesFloor) continue;
      if (circleIntersectsSegment(lx, ly, 4, w.x1, w.y1, w.x2, w.y2, w.thickness * 0.5)) {
        return true;
      }
    }
  }
  return false;
}

export function getPalaceNearbyInteractives(
  px: number,
  py: number,
  floor: number,
  region: string,
  lang: LanguageCode = 'en'
): { dist: number; target: InteractionTarget }[] {
  if (region !== 'main') return [];
  const results: { dist: number; target: InteractionTarget }[] = [];

  for (const p of PALACES) {
    const lx = px - p.cx;
    const ly = py - p.cy;
    if (!pointInRect(lx, ly, p.groundsRect, 40)) continue;

    for (const f of p.furniture) {
      if (!f.action || f.floor !== floor) continue;
      const d = Math.hypot(lx - f.lx, ly - f.ly);
      if (d < 84) {
        const label =
          f.action === 'rest'
            ? t(lang, 'palaceRestLabel')
            : f.action === 'feast'
            ? t(lang, 'palaceFeastLabel')
            : f.action === 'fountain'
            ? t(lang, 'palaceFountainLabel')
            : f.action === 'treasure'
            ? t(lang, 'palaceTreasureLabel')
            : t(lang, 'palaceLibraryLabel');
        const actionLabel =
          f.action === 'rest'
            ? t(lang, 'palaceRestAction')
            : f.action === 'feast'
            ? t(lang, 'palaceFeastAction')
            : f.action === 'fountain'
            ? t(lang, 'palaceFountainAction')
            : f.action === 'treasure'
            ? t(lang, 'palaceTreasureAction')
            : t(lang, 'palaceLibraryAction');
        results.push({
          dist: d,
          target: {
            kind: 'palace_object',
            id: f.id,
            label,
            actionLabel,
            icon: f.action === 'rest' ? 'bed' : f.action === 'feast' ? 'food' : f.action === 'fountain' ? 'water' : 'chest',
            x: p.cx + f.lx,
            y: p.cy + f.ly,
            palaceAction: f.action,
            palaceId: p.id,
          },
        });
      }
    }
  }

  results.sort((a, b) => a.dist - b.dist);
  return results;
}

export function getPalaceNearestInteractive(
  px: number,
  py: number,
  floor: number,
  region: string,
  lang: LanguageCode = 'en'
): { dist: number; target: InteractionTarget } | null {
  const list = getPalaceNearbyInteractives(px, py, floor, region, lang);
  return list[0] || null;
}

/* ============================================================================
   3D PALACE PROCEDURAL TEXTURES & ARCHITECTURE BUILDER
============================================================================ */

function makeCanvasTex(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export interface PalaceRenderHandle {
  group: THREE.Group;
  interiorLights: THREE.PointLight[];
  exteriorLights: THREE.PointLight[];
  windowMeshes: THREE.Mesh[];
  fountainRings: THREE.Mesh[];
  dispose: () => void;
}

export function buildPalaces3D(options: {
  quality: ResolvedGraphicsQuality;
  shadowQuality: ShadowQuality;
}): PalaceRenderHandle {
  const root = new THREE.Group();
  const interiorLights: THREE.PointLight[] = [];
  const exteriorLights: THREE.PointLight[] = [];
  const windowMeshes: THREE.Mesh[] = [];
  const fountainRings: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = (tx: THREE.CanvasTexture): THREE.CanvasTexture => {
    textures.push(tx);
    return tx;
  };

  const texRes = options.quality === 'low' ? 128 : 256;
  const castShadows = options.shadowQuality === 'high' || options.shadowQuality === 'medium';

  // Rich procedural marble, dark basalt, parquet wood, stone paving, and royal rug textures
  const creamMarbleTex = trackTex(
    makeCanvasTex(
      texRes,
      (ctx, s) => {
        ctx.fillStyle = '#f4efe6';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(182, 165, 138, 0.35)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 10; i++) {
          ctx.beginPath();
          ctx.moveTo((i * s) / 10, 0);
          ctx.bezierCurveTo(s * 0.3, s * 0.4, s * 0.7, s * 0.6, ((i + 2) * s) / 10, s);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(155, 140, 120, 0.4)';
        ctx.strokeRect(0, 0, s / 2, s / 2);
        ctx.strokeRect(s / 2, s / 2, s / 2, s / 2);
      },
      6,
      6
    )
  );

  const imperialTileTex = trackTex(
    makeCanvasTex(
      texRes,
      (ctx, s) => {
        ctx.fillStyle = '#252b31';
        ctx.fillRect(0, 0, s, s);
        ctx.fillStyle = '#1b2226';
        ctx.fillRect(0, 0, s / 2, s / 2);
        ctx.fillRect(s / 2, s / 2, s / 2, s / 2);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.25)';
        ctx.lineWidth = 2;
        ctx.strokeRect(2, 2, s - 4, s - 4);
      },
      6,
      6
    )
  );

  const parquetTex = trackTex(
    makeCanvasTex(
      texRes,
      (ctx, s) => {
        ctx.fillStyle = '#8b572a';
        ctx.fillRect(0, 0, s, s);
        for (let y = 0; y < s; y += s / 8) {
          ctx.fillStyle = (y / (s / 8)) % 2 === 0 ? 'rgba(65, 34, 10, 0.25)' : 'rgba(185, 126, 68, 0.18)';
          ctx.fillRect(0, y, s, s / 8 - 1);
        }
      },
      5,
      5
    )
  );

  const pavingTex = trackTex(
    makeCanvasTex(
      texRes,
      (ctx, s) => {
        ctx.fillStyle = '#cbbba2';
        ctx.fillRect(0, 0, s, s);
        ctx.strokeStyle = 'rgba(110, 96, 78, 0.42)';
        ctx.lineWidth = 2;
        const step = s / 4;
        for (let x = 0; x < s; x += step) {
          for (let y = 0; y < s; y += step) {
            ctx.strokeRect(x + 1, y + 1, step - 2, step - 2);
          }
        }
      },
      4,
      4
    )
  );

  for (const palace of PALACES) {
    const pGroup = new THREE.Group();
    pGroup.position.set(palace.cx * WORLD_SCALE, palace.baseTerrainY, palace.cy * WORLD_SCALE);
    const isImperial = palace.theme === 'imperial';

    // Theme Palette Materials
    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#2b3138' : '#f3ead9',
        roughness: 0.72,
        metalness: isImperial ? 0.14 : 0.04,
      })
    );
    const perimeterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#374151' : '#e6dcc8',
        roughness: 0.82,
        metalness: 0.08,
      })
    );
    const trimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#10b981' : '#d4a64a',
        roughness: 0.34,
        metalness: 0.62,
      })
    );
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5b82e',
        roughness: 0.25,
        metalness: 0.78,
      })
    );
    const floor0Mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: isImperial ? imperialTileTex : creamMarbleTex,
        roughness: 0.32,
        metalness: 0.08,
      })
    );
    const floor1Mat = trackMat(
      new THREE.MeshStandardMaterial({
        map: parquetTex,
        roughness: 0.48,
        metalness: 0.05,
      })
    );
    const pavingMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: pavingTex,
        color: isImperial ? '#94a3b8' : '#efe3ce',
        roughness: 0.86,
      })
    );
    const roofMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#0f172a' : '#c05638',
        roughness: 0.64,
        metalness: isImperial ? 0.28 : 0.08,
      })
    );
    const woodFurnMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#4a2614' : '#7c4a24',
        roughness: 0.56,
      })
    );
    const fabricMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isImperial ? '#065f46' : '#8b1e24',
        roughness: 0.85,
      })
    );
    const pillowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff8ec',
        roughness: 0.78,
      })
    );
    const waterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0284c7',
        emissiveIntensity: 0.45,
        roughness: 0.14,
        metalness: 0.2,
      })
    );
    const windowGlowMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#f59e0b',
        emissiveIntensity: 0.95,
        transparent: true,
        opacity: 0.72,
        roughness: 0.18,
      })
    );

    // Cached BoxGeometry factory to cut GPU draw overhead across 3-floor wings
    const boxCache = new Map<string, THREE.BoxGeometry>();
    const getBoxGeo = (wM: number, hM: number, dM: number) => {
      const key = `${wM.toFixed(2)}_${hM.toFixed(2)}_${dM.toFixed(2)}`;
      let g = boxCache.get(key);
      if (!g) {
        g = trackGeo(new THREE.BoxGeometry(wM, hM, dM));
        boxCache.set(key, g);
      }
      return g;
    };

    const addBox = (
      wM: number,
      hM: number,
      dM: number,
      xM: number,
      yM: number,
      zM: number,
      mat: THREE.Material,
      shadow = castShadows
    ) => {
      const m = new THREE.Mesh(getBoxGeo(wM, hM, dM), mat);
      m.position.set(xM, yM, zM);
      m.castShadow = shadow;
      m.receiveShadow = true;
      pGroup.add(m);
      return m;
    };

    // 1. Landscaped Estate Courtyard Lawn & Paved Royal Walkways
    const gw = (palace.groundsRect.xMax - palace.groundsRect.xMin) * WORLD_SCALE;
    const gd = (palace.groundsRect.yMax - palace.groundsRect.yMin) * WORLD_SCALE;
    const gcx = ((palace.groundsRect.xMin + palace.groundsRect.xMax) * 0.5) * WORLD_SCALE;
    const gcz = ((palace.groundsRect.yMin + palace.groundsRect.yMax) * 0.5) * WORLD_SCALE;
    const gardenLawn = new THREE.Mesh(
      getBoxGeo(gw, 0.16, gd),
      trackMat(new THREE.MeshStandardMaterial({ color: isImperial ? '#1e462a' : '#2e6f38', roughness: 0.92 }))
    );
    gardenLawn.position.set(gcx, 0.04, gcz);
    gardenLawn.receiveShadow = true;
    pGroup.add(gardenLawn);

    for (const wk of palace.walkways) {
      const ww = (wk.xMax - wk.xMin) * WORLD_SCALE;
      const wd = (wk.yMax - wk.yMin) * WORLD_SCALE;
      addBox(
        ww,
        0.18,
        wd,
        ((wk.xMin + wk.xMax) * 0.5) * WORLD_SCALE,
        0.1,
        ((wk.yMin + wk.yMax) * 0.5) * WORLD_SCALE,
        pavingMat,
        false
      );
    }

    // 2. Ground Floor Podium Marble Slab (+0.4m = +8 game units)
    const bw = (palace.buildingRect.xMax - palace.buildingRect.xMin) * WORLD_SCALE;
    const bd = (palace.buildingRect.yMax - palace.buildingRect.yMin) * WORLD_SCALE;
    const bcx = ((palace.buildingRect.xMin + palace.buildingRect.xMax) * 0.5) * WORLD_SCALE;
    const bcz = ((palace.buildingRect.yMin + palace.buildingRect.yMax) * 0.5) * WORLD_SCALE;
    addBox(bw + 0.6, 0.42, bd + 0.6, bcx, 0.21, bcz, floor0Mat, false);

    // 3. Upper Floor Slabs (Floor 1 & optional Floor 2)
    for (const slab of palace.floor1Slabs) {
      const sw = (slab.xMax - slab.xMin) * WORLD_SCALE;
      const sd = (slab.yMax - slab.yMin) * WORLD_SCALE;
      const scx = ((slab.xMin + slab.xMax) * 0.5) * WORLD_SCALE;
      const scz = ((slab.yMin + slab.yMax) * 0.5) * WORLD_SCALE;
      addBox(sw, 0.28, sd, scx, PALACE_FLOOR_HEIGHT_M - 0.1, scz, floor1Mat, castShadows);
    }
    if (palace.floor2Slabs) {
      for (const slab of palace.floor2Slabs) {
        const sw = (slab.xMax - slab.xMin) * WORLD_SCALE;
        const sd = (slab.yMax - slab.yMin) * WORLD_SCALE;
        const scx = ((slab.xMin + slab.xMax) * 0.5) * WORLD_SCALE;
        const scz = ((slab.yMin + slab.yMax) * 0.5) * WORLD_SCALE;
        addBox(sw, 0.28, sd, scx, PALACE_FLOOR_HEIGHT_M * 2 - 0.1, scz, isImperial ? floor0Mat : floor1Mat, castShadows);
      }
    }

    // Grand Roof & Skylight Dome (3 floors on Imperial with open-air sky terraces & luminous skylight dome!)
    const floorsCount = palace.numFloors ?? 2;
    const roofY = PALACE_FLOOR_HEIGHT_M * floorsCount;
    if (floorsCount === 3 && isImperial) {
      // Covered roofs over West Crown Hall & East Observatory + Atrium Galleries, keeping North/South Sky Terraces open to sky!
      const westW = (-290 - -580) * WORLD_SCALE + 0.6;
      const hallD = (240 - -240) * WORLD_SCALE + 0.6;
      const westCx = ((-580 + -290) * 0.5) * WORLD_SCALE;
      addBox(westW, 0.42, hallD, westCx, roofY + 0.21, 0, roofMat, castShadows);
      addBox(westW + 0.4, 0.24, hallD + 0.4, westCx, roofY + 0.52, 0, trimMat, false);

      const eastCx = ((290 + 580) * 0.5) * WORLD_SCALE;
      addBox(westW, 0.42, hallD, eastCx, roofY + 0.21, 0, roofMat, castShadows);
      addBox(westW + 0.4, 0.24, hallD + 0.4, eastCx, roofY + 0.52, 0, trimMat, false);

      // North & South Mezzanine Canopy Beams (-290..290)
      const galW = (290 - -290) * WORLD_SCALE;
      const galD = (240 - 140) * WORLD_SCALE;
      addBox(galW, 0.36, galD, 0, roofY + 0.18, -190 * WORLD_SCALE, roofMat, false);
      addBox(galW, 0.36, galD, 0, roofY + 0.18, 190 * WORLD_SCALE, roofMat, false);

      // Skylight Glass Canopy & Imperial Cupola over Central Triple-Height Atrium (-290..290, -140..140)
      const skylightGlassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: '#d8f3dc',
          emissive: '#34d399',
          emissiveIntensity: 0.2,
          transparent: true,
          opacity: 0.36,
          roughness: 0.12,
        })
      );
      addBox(galW, 0.14, 280 * WORLD_SCALE, 0, roofY + 0.15, 0, skylightGlassMat, false);
      const domeBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.6, 6.8, 2.2, 16)), roofMat);
      domeBase.position.set(0, roofY + 1.4, 0);
      pGroup.add(domeBase);
      const domeCupola = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(5.1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)),
        goldMat
      );
      domeCupola.position.set(0, roofY + 2.4, 0);
      pGroup.add(domeCupola);
    } else {
      addBox(bw + 1.4, 0.45, bd + 1.4, bcx, roofY + 0.22, bcz, roofMat, castShadows);
      addBox(bw + 1.8, 0.28, bd + 1.8, bcx, roofY + 0.52, bcz, trimMat, false);
      const domeBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 4.1, 1.8, 12)), roofMat);
      domeBase.position.set(bcx, roofY + 1.35, bcz);
      pGroup.add(domeBase);
      const domeCupola = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(2.7, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52)),
        goldMat
      );
      domeCupola.position.set(bcx, roofY + 2.15, bcz);
      pGroup.add(domeCupola);
    }

    // 4. Grand Staircase Steps (real 3D stepped marble treads fromFloor -> fromFloor+1!)
    for (const st of palace.stairs) {
      const fromFl = st.fromFloor ?? 0;
      const startYM = fromFl === 0 ? 0.4 : fromFl * PALACE_FLOOR_HEIGHT_M;
      const endYM = (fromFl + 1) * PALACE_FLOOR_HEIGHT_M;
      const numSteps = 16;
      const sw = (st.xMax - st.xMin) * WORLD_SCALE;
      const sd = (st.yMax - st.yMin) * WORLD_SCALE;
      const scx = ((st.xMin + st.xMax) * 0.5) * WORLD_SCALE;
      const scz = ((st.yMin + st.yMax) * 0.5) * WORLD_SCALE;
      for (let i = 0; i < numSteps; i++) {
        const frac = (i + 0.5) / numSteps;
        const stepY = startYM + frac * (endYM - startYM);
        let sx = scx;
        let sz = scz;
        let treadW = sw;
        let treadD = sd / numSteps;
        if (st.dir === 'north') {
          sz = st.yMax * WORLD_SCALE - frac * sd;
        } else if (st.dir === 'south') {
          sz = st.yMin * WORLD_SCALE + frac * sd;
        } else if (st.dir === 'east') {
          sx = st.xMin * WORLD_SCALE + frac * sw;
          treadW = sw / numSteps;
          treadD = sd;
        } else {
          sx = st.xMax * WORLD_SCALE - frac * sw;
          treadW = sw / numSteps;
          treadD = sd;
        }
        addBox(treadW + 0.08, 0.34, treadD + 0.08, sx, stepY - 0.14, sz, i % 2 === 0 ? floor0Mat : trimMat, false);
      }
    }

    // 5. Walls, Tall Illuminated Windows, Balcony Railings & Open Grand Perimeter Gates
    for (const w of palace.walls) {
      const dx = (w.x2 - w.x1) * WORLD_SCALE;
      const dz = (w.y2 - w.y1) * WORLD_SCALE;
      const len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      const angle = Math.atan2(dx, dz);
      const midX = ((w.x1 + w.x2) * 0.5) * WORLD_SCALE;
      const midZ = ((w.y1 + w.y2) * 0.5) * WORLD_SCALE;
      const thickM = Math.max(0.28, w.thickness * WORLD_SCALE);

      const buildWallOnFloor = (fl: 0 | 1 | 2) => {
        const baseY = fl === 0 ? 0.4 : fl * PALACE_FLOOR_HEIGHT_M;
        const hM =
          w.height ??
          (w.kind === 'perimeter' ? 3.6 : w.kind === 'railing' ? 1.15 : PALACE_FLOOR_HEIGHT_M - 0.1);
        const segGroup = new THREE.Group();
        segGroup.position.set(midX, baseY + hM * 0.5, midZ);
        segGroup.rotation.y = angle + Math.PI / 2;

        const mat = w.kind === 'perimeter' ? perimeterMat : w.kind === 'railing' ? trimMat : wallMat;
        const mainMesh = new THREE.Mesh(getBoxGeo(len, hM, thickM), mat);
        mainMesh.castShadow = castShadows && w.kind !== 'railing';
        mainMesh.receiveShadow = true;
        segGroup.add(mainMesh);

        // Decorative crown/base trim on major walls
        if (w.kind !== 'railing') {
          const cap = new THREE.Mesh(getBoxGeo(len + 0.1, 0.22, thickM + 0.14), trimMat);
          cap.position.y = hM * 0.5 - 0.1;
          segGroup.add(cap);
        }

        // Tall luminous palace windows along exterior facade walls
        if (w.kind === 'window' && len >= 3.2) {
          const count = Math.max(1, Math.floor(len / 4.4));
          for (let i = 0; i < count; i++) {
            const wx = -len * 0.5 + ((i + 0.5) / count) * len;
            const winMesh = new THREE.Mesh(getBoxGeo(1.65, 2.35, thickM + 0.08), windowGlowMat);
            winMesh.position.set(wx, 0.15, 0);
            segGroup.add(winMesh);
            windowMeshes.push(winMesh);
          }
        }
        pGroup.add(segGroup);
      };

      if (w.floor === 'all') {
        buildWallOnFloor(0);
        buildWallOnFloor(1);
        if (floorsCount >= 3) buildWallOnFloor(2);
      } else if (w.floor === 'both') {
        buildWallOnFloor(0);
        buildWallOnFloor(1);
      } else {
        buildWallOnFloor(w.floor);
      }
    }

    // 6. Grand Gate Archways & Monumental Colonnade Columns
    const addGrandGateArch = (xM: number, zM: number, rotY: number, spanM: number, hScale = 1) => {
      const gArch = new THREE.Group();
      gArch.position.set(xM, 0, zM);
      gArch.rotation.y = rotY;
      [-spanM * 0.5, spanM * 0.5].forEach((px) => {
        const pillar = new THREE.Mesh(getBoxGeo(1.15 * hScale, 5.2 * hScale, 1.15 * hScale), perimeterMat);
        pillar.position.set(px, 2.6 * hScale, 0);
        pillar.castShadow = castShadows;
        const finial = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.55 * hScale, 10, 8)), goldMat);
        finial.position.set(px, 5.55 * hScale, 0);
        gArch.add(pillar, finial);
      });
      const lintel = new THREE.Mesh(getBoxGeo(spanM + 1.8 * hScale, 0.95 * hScale, 1.3 * hScale), trimMat);
      lintel.position.set(0, 4.95 * hScale, 0);
      gArch.add(lintel);
      pGroup.add(gArch);
    };

    if (palace.id === 'solarium') {
      addGrandGateArch(0, 350 * WORLD_SCALE, 0, 7.6);
      addGrandGateArch(-380 * WORLD_SCALE, 0, Math.PI / 2, 6.6);
      [-3.4, 3.4].forEach((cxM) => {
        const col = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.36, 0.44, PALACE_FLOOR_HEIGHT_M * 1.9, 10)),
          wallMat
        );
        col.position.set(cxM, PALACE_FLOOR_HEIGHT_M * 0.95, 194 * WORLD_SCALE);
        col.castShadow = castShadows;
        pGroup.add(col);
      });
    } else {
      // Monumental Imperial Perimeter Gate Arches (West, North, South, East)
      addGrandGateArch(-820 * WORLD_SCALE, 0, Math.PI / 2, 9.6, 1.3);
      addGrandGateArch(780 * WORLD_SCALE, 0, Math.PI / 2, 8.2, 1.15);
      addGrandGateArch(0, -660 * WORLD_SCALE, 0, 8.4, 1.15);
      addGrandGateArch(0, 660 * WORLD_SCALE, 0, 8.4, 1.15);

      // Grand Colonnades along West Portico & Central Atrium
      const porticoColGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.56, PALACE_FLOOR_HEIGHT_M * 2.9, 12));
      [-15.5, -10.5, -5.2, 5.2, 10.5, 15.5].forEach((czM) => {
        const col = new THREE.Mesh(porticoColGeo, wallMat);
        col.position.set(-635 * WORLD_SCALE, PALACE_FLOOR_HEIGHT_M * 1.45, czM);
        col.castShadow = castShadows;
        const cap = new THREE.Mesh(getBoxGeo(1.3, 0.4, 1.3), goldMat);
        cap.position.set(-635 * WORLD_SCALE, PALACE_FLOOR_HEIGHT_M * 2.9, czM);
        pGroup.add(col, cap);
      });
      // East Terrace Colonnade Pillars
      const eastColGeo = trackGeo(new THREE.CylinderGeometry(0.38, 0.46, PALACE_FLOOR_HEIGHT_M * 1.9, 10));
      [-12.5, -6.2, 6.2, 12.5].forEach((czM) => {
        const col = new THREE.Mesh(eastColGeo, wallMat);
        col.position.set(650 * WORLD_SCALE, PALACE_FLOOR_HEIGHT_M * 0.95, czM);
        col.castShadow = castShadows;
        pGroup.add(col);
      });
    }

    // 7. Interior & Courtyard Luxury Furniture
    for (const f of palace.furniture) {
      const fx = f.lx * WORLD_SCALE;
      const fz = f.ly * WORLD_SCALE;
      const fy = f.floor === 0 ? 0.42 : f.floor * PALACE_FLOOR_HEIGHT_M + 0.05;
      const fw = f.w * WORLD_SCALE;
      const fd = f.d * WORLD_SCALE;
      const fg = new THREE.Group();
      fg.position.set(fx, fy, fz);

      switch (f.kind) {
        case 'rug': {
          const rug = new THREE.Mesh(getBoxGeo(fw, 0.04, fd), fabricMat);
          rug.position.y = 0.02;
          const border = new THREE.Mesh(getBoxGeo(fw * 0.86, 0.045, fd * 0.86), goldMat);
          border.position.y = 0.025;
          fg.add(rug, border);
          break;
        }
        case 'bed': {
          const frame = new THREE.Mesh(getBoxGeo(fw, 0.38, fd), woodFurnMat);
          frame.position.y = 0.22;
          const mattress = new THREE.Mesh(getBoxGeo(fw * 0.92, 0.34, fd * 0.9), pillowMat);
          mattress.position.y = 0.5;
          const blanket = new THREE.Mesh(getBoxGeo(fw * 0.65, 0.36, fd * 0.88), fabricMat);
          blanket.position.set(fw * 0.14, 0.51, 0);
          const head = new THREE.Mesh(getBoxGeo(0.24, 1.35, fd), woodFurnMat);
          head.position.set(-fw * 0.46, 0.68, 0);
          fg.add(frame, mattress, blanket, head);
          break;
        }
        case 'sofa': {
          const base = new THREE.Mesh(getBoxGeo(fw, 0.45, fd), fabricMat);
          base.position.y = 0.25;
          const back = new THREE.Mesh(getBoxGeo(fw * 0.28, 0.85, fd), fabricMat);
          back.position.set(-fw * 0.35, 0.55, 0);
          fg.add(base, back);
          break;
        }
        case 'banquet_table':
        case 'desk':
        case 'table_round': {
          const isRound = f.kind === 'table_round';
          const top = new THREE.Mesh(
            isRound
              ? trackGeo(new THREE.CylinderGeometry(fw * 0.5, fw * 0.5, 0.14, 14))
              : getBoxGeo(fw, 0.14, fd),
            woodFurnMat
          );
          top.position.y = 0.78;
          const leg = new THREE.Mesh(getBoxGeo(fw * 0.45, 0.75, fd * 0.45), woodFurnMat);
          leg.position.y = 0.38;
          fg.add(top, leg);
          if (f.kind === 'banquet_table') {
            const platter = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.25, 0.12, 10)), goldMat);
            platter.position.y = 0.91;
            fg.add(platter);
          }
          break;
        }
        case 'kitchen_counter':
        case 'kitchen_island':
        case 'vanity': {
          const cab = new THREE.Mesh(getBoxGeo(fw, 0.86, fd), woodFurnMat);
          cab.position.y = 0.43;
          const counter = new THREE.Mesh(getBoxGeo(fw + 0.12, 0.12, fd + 0.12), floor0Mat);
          counter.position.y = 0.9;
          fg.add(cab, counter);
          break;
        }
        case 'bathtub': {
          const outer = new THREE.Mesh(getBoxGeo(fw, 0.65, fd), pillowMat);
          outer.position.y = 0.32;
          const water = new THREE.Mesh(getBoxGeo(fw * 0.8, 0.12, fd * 0.74), waterMat);
          water.position.y = 0.62;
          fg.add(outer, water);
          break;
        }
        case 'bookshelf':
        case 'wardrobe': {
          const body = new THREE.Mesh(getBoxGeo(fw, 2.2, fd), woodFurnMat);
          body.position.y = 1.1;
          fg.add(body);
          if (f.kind === 'bookshelf') {
            for (let s = 0; s < 3; s++) {
              const row = new THREE.Mesh(getBoxGeo(fw + 0.04, 0.28, fd * 0.86), s % 2 === 0 ? fabricMat : goldMat);
              row.position.y = 0.55 + s * 0.58;
              fg.add(row);
            }
          }
          break;
        }
        case 'chest': {
          const box = new THREE.Mesh(getBoxGeo(fw, 0.65, fd), woodFurnMat);
          box.position.y = 0.32;
          const band = new THREE.Mesh(getBoxGeo(fw + 0.06, 0.18, fd + 0.06), goldMat);
          band.position.y = 0.52;
          fg.add(box, band);
          break;
        }
        case 'fountain': {
          const basin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(fw * 0.48, fw * 0.54, 0.65, 12)), perimeterMat);
          basin.position.y = 0.32;
          const pool = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(fw * 0.42, fw * 0.42, 0.12, 12)), waterMat);
          pool.position.y = 0.62;
          const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.36, 1.5, 10)), trimMat);
          spire.position.y = 0.95;
          const ring = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(fw * 0.32, 0.06, 6, 18)), waterMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = 0.72;
          fountainRings.push(ring);
          fg.add(basin, pool, spire, ring);
          break;
        }
        case 'planter': {
          const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.32, 0.6, 8)), trimMat);
          pot.position.y = 0.3;
          const bush = new THREE.Mesh(
            trackGeo(new THREE.DodecahedronGeometry(0.55, 1)),
            trackMat(new THREE.MeshStandardMaterial({ color: '#2e8b3c', roughness: 0.82 }))
          );
          bush.position.y = 0.85;
          fg.add(pot, bush);
          break;
        }
      }
      pGroup.add(fg);
    }

    // 8. Chandeliers, Wall Sconces & Courtyard Garden Lamps (Professional Day & Night Lighting!)
    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff3c4',
        emissive: '#ffb74d',
        emissiveIntensity: 2.0,
      })
    );
    const chanRingGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.08, 6, 16));
    const chanCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    const lampPostGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.14, 2.7, 7));
    const lampGlobeGeo = trackGeo(new THREE.SphereGeometry(0.28, 8, 8));
    const sconceGeo = trackGeo(new THREE.SphereGeometry(0.22, 8, 8));

    for (const l of palace.lights) {
      const lxM = l.lx * WORLD_SCALE;
      const lzM = l.ly * WORLD_SCALE;
      const lyM =
        l.floor === 'exterior'
          ? 2.85
          : (l.floor + 1) * PALACE_FLOOR_HEIGHT_M - 0.65;

      if (l.kind === 'chandelier') {
        const ring = new THREE.Mesh(chanRingGeo, goldMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(lxM, lyM, lzM);
        const core = new THREE.Mesh(chanCoreGeo, bulbMat);
        core.position.set(lxM, lyM - 0.15, lzM);
        pGroup.add(ring, core);
      } else if (l.kind === 'garden_lamp') {
        const post = new THREE.Mesh(lampPostGeo, trimMat);
        post.position.set(lxM, 1.35, lzM);
        const globe = new THREE.Mesh(lampGlobeGeo, bulbMat);
        globe.position.set(lxM, 2.85, lzM);
        pGroup.add(post, globe);
      } else {
        const sconceY = l.floor === 2 ? PALACE_FLOOR_HEIGHT_M * 2 + 1.45 : lyM;
        if (l.floor === 2) {
          const post = new THREE.Mesh(lampPostGeo, trimMat);
          post.scale.set(0.85, 0.55, 0.85);
          post.position.set(lxM, PALACE_FLOOR_HEIGHT_M * 2 + 0.72, lzM);
          pGroup.add(post);
        }
        const sconce = new THREE.Mesh(sconceGeo, bulbMat);
        sconce.position.set(lxM, sconceY, lzM);
        pGroup.add(sconce);
      }

      // Add real Three.js PointLights (budgeted by Graphics Preset; primary chandeliers always active!)
      const allowLight =
        options.quality === 'ultra' ||
        options.quality === 'high' ||
        (options.quality === 'medium' && l.kind !== 'sconce') ||
        (options.quality === 'low' && l.kind === 'chandelier');

      if (allowLight) {
        const pt = new THREE.PointLight(l.color, l.intensity, l.distance, 1.35);
        const lightY = l.floor === 2 && l.kind === 'sconce' ? PALACE_FLOOR_HEIGHT_M * 2 + 1.65 : lyM - 0.35;
        pt.position.set(lxM, lightY, lzM);
        pGroup.add(pt);
        if (l.floor === 'exterior') {
          exteriorLights.push(pt);
        } else {
          interiorLights.push(pt);
        }
      }
    }

    root.add(pGroup);
  }

  return {
    group: root,
    interiorLights,
    exteriorLights,
    windowMeshes,
    fountainRings,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
