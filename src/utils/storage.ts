import {
  DEFAULT_SETTINGS,
  INITIAL_BOOKS,
  INITIAL_CLUES,
  V1_WORLD_OFFSET_X,
  V1_WORLD_OFFSET_Y,
  V3_TO_V4_OFFSET_X,
  V3_TO_V4_OFFSET_Y,
  createExpansionAnimals,
  createExpansionEnemies,
  createExpansionNodes,
  createNewGameState,
} from '../data/gameData';
import { GameSettings, GameState, ResourceNode, WorldAnimal, WorldEnemy } from '../types/game';

const SAVE_KEY = 'island_lost_memories_save_v1';
const SETTINGS_KEY = 'island_lost_memories_settings_v1';

export function migrateGameState(rawState: Partial<GameState>): GameState {
  const base = createNewGameState();
  const ver = rawState.version || 1;
  const isV1 = ver < 2;
  const isPreV4 = ver < 4;

  const shiftMainX = (isV1 ? V1_WORLD_OFFSET_X : 0) + (isPreV4 ? V3_TO_V4_OFFSET_X : 0);
  const shiftMainY = (isV1 ? V1_WORLD_OFFSET_Y : 0) + (isPreV4 ? V3_TO_V4_OFFSET_Y : 0);
  const activeRegion = rawState.activeRegion || 'main';
  const playerShiftX = activeRegion === 'main' ? shiftMainX : 0;
  const playerShiftY = activeRegion === 'main' ? shiftMainY : 0;

  const rawHotbar = Array.isArray(rawState.player?.hotbar)
    ? rawState.player.hotbar.slice(0, 6)
    : [...base.player.hotbar];
  while (rawHotbar.length < 6) {
    rawHotbar.push(null);
  }

  const player = {
    ...base.player,
    ...rawState.player,
    x: (rawState.player?.x ?? base.player.x - playerShiftX) + playerShiftX,
    y: (rawState.player?.y ?? base.player.y - playerShiftY) + playerShiftY,
    hotbar: rawHotbar,
    activeHotbarIndex: Math.min(5, Math.max(0, rawState.player?.activeHotbarIndex ?? 0)),
  };

  const structures = (rawState.structures || base.structures).map((st) => ({
    ...st,
    x: st.x + shiftMainX,
    y: st.y + shiftMainY,
    hp: st.hp ?? 150,
    maxHp: st.maxHp ?? 150,
  }));

  // Migrate existing nodes & append expansion nodes
  const migratedNodes: ResourceNode[] = (rawState.nodes || base.nodes).map((n) => {
    const reg = n.region || 'main';
    const sx = reg === 'main' ? shiftMainX : 0;
    const sy = reg === 'main' ? shiftMainY : 0;
    const nx = n.x + sx;
    const ny = n.y + sy;
    if (n.id === 'dock_1' && isPreV4) {
      return {
        ...n,
        region: reg,
        x: 1920,
        y: 2240,
      };
    }
    return {
      ...n,
      region: reg,
      x: nx,
      y: ny,
    };
  });
  const nodeIds = new Set(migratedNodes.map((n) => n.id));
  for (const expNode of createExpansionNodes()) {
    if (!nodeIds.has(expNode.id)) {
      migratedNodes.push({ ...expNode, region: expNode.region || 'main' });
    }
  }

  // Migrate animals & append expansion animals
  const migratedAnimals: WorldAnimal[] = (rawState.animals || base.animals).map((a) => {
    const reg = a.region || 'main';
    const sx = reg === 'main' ? shiftMainX : 0;
    const sy = reg === 'main' ? shiftMainY : 0;
    return {
      ...a,
      region: reg,
      x: a.x + sx,
      y: a.y + sy,
    };
  });
  const animalIds = new Set(migratedAnimals.map((a) => a.id));
  for (const expAnimal of createExpansionAnimals()) {
    if (!animalIds.has(expAnimal.id)) {
      migratedAnimals.push({ ...expAnimal, region: expAnimal.region || 'main' });
    }
  }

  // Migrate enemies & append expansion enemies (preserving patrol metadata on matching IDs)
  const expansionEnemies = createExpansionEnemies();
  const expansionEnemyMap = new Map(expansionEnemies.map((e) => [e.id, e]));
  const migratedEnemies: WorldEnemy[] = (rawState.enemies || base.enemies).map((en) => {
    const reg = en.region || 'main';
    const sx = reg === 'main' ? shiftMainX : 0;
    const sy = reg === 'main' ? shiftMainY : 0;
    const expTemplate = expansionEnemyMap.get(en.id);
    const shiftedPatrol = en.patrolPoints
      ? en.patrolPoints.map(([px, py]): [number, number] => [px + sx, py + sy])
      : expTemplate?.patrolPoints;
    return {
      ...en,
      region: reg,
      x: en.x + sx,
      y: en.y + sy,
      homeX: en.homeX + sx,
      homeY: en.homeY + sy,
      aiState: en.aiState ?? expTemplate?.aiState,
      patrolPoints: shiftedPatrol,
      isLeader: en.isLeader ?? expTemplate?.isLeader,
    };
  });
  const enemyIds = new Set(migratedEnemies.map((en) => en.id));
  for (const expEnemy of expansionEnemies) {
    if (!enemyIds.has(expEnemy.id)) {
      migratedEnemies.push({ ...expEnemy, region: expEnemy.region || 'main' });
    }
  }

  // Merge clues & books so newly added story clues/books appear cleanly in existing saves
  const existingClues = rawState.clues || [];
  const clueIds = new Set(existingClues.map((c) => c.id));
  const mergedClues = [
    ...existingClues,
    ...INITIAL_CLUES.filter((c) => !clueIds.has(c.id)).map((c) => ({ ...c })),
  ];

  const existingBooks = rawState.books || [];
  const bookIds = new Set(existingBooks.map((b) => b.id));
  const mergedBooks = [
    ...existingBooks,
    ...INITIAL_BOOKS.filter((b) => !bookIds.has(b.id)).map((b) => ({ ...b })),
  ];

  // Adjust legacy palm/ore nodes that sit inside new Palace footprints
  const finalNodes = migratedNodes.map((n) => {
    if (n.id === 'palm_main_3' && n.x < 3060 && n.y > 1800) {
      return { ...n, x: 3140, y: 1960 };
    }
    if (n.id === 'storm_obsidian_2' && n.x >= 5580 && n.y > 1150 && n.y < 1800) {
      return { ...n, x: 5620, y: 920 };
    }
    if (n.id === 'ws_palace_imperial' && n.x < 5800) {
      return { ...n, x: 5860, y: 1580 };
    }
    if (n.id === 'storm_oak_east_1' && n.x >= 6000 && n.x <= 7600) {
      return { ...n, x: 7780, y: 1140 };
    }
    if (n.id === 'storm_palm_east_1' && n.x >= 6000 && n.x <= 7600) {
      return { ...n, x: 7780, y: 1980 };
    }
    return n;
  });

  // Ensure boats are hydrated and safe if loading an older save
  const defaultBoats = base.boats || [];
  const savedBoatsMap = new Map((rawState.boats || []).map((b) => [b.id, b]));
  const migratedBoats = defaultBoats.map((defBoat) => {
    const existing = savedBoatsMap.get(defBoat.id);
    if (!existing) return { ...defBoat };
    const merged = {
      ...defBoat,
      ...existing,
      speed: 0,
      targetSpeed: 0,
      turnRate: 0,
      occupant: 'none' as const,
    };
    const legacyInland =
      (defBoat.id === 'boat_outrigger' && Math.abs(merged.x - 2032) < 8 && Math.abs(merged.y - 2625) < 8) ||
      (defBoat.id === 'boat_cruiser' && Math.abs(merged.x - 2468) < 8 && Math.abs(merged.y - 2707) < 8);
    if (legacyInland) {
      return { ...defBoat };
    }
    return merged;
  });

  // If saved player position was inside old Imperial Palace footprint, place safely outside new West Gate
  let safePx = player.x;
  let safePy = player.y;
  let safeFloor = player.floor ?? 0;
  let safeElev = player.elevation ?? 0;
  if (
    activeRegion === 'main' &&
    !rawState.boats &&
    safePx >= 5650 &&
    safePx <= 6200 &&
    safePy >= 1150 &&
    safePy <= 1900
  ) {
    safePx = 5880;
    safePy = 1580;
    safeFloor = 0;
    safeElev = 0;
  }

  const mergedInv = { ...base.inventory, ...rawState.inventory };
  if ((rawState.version || 1) < 5) {
    mergedInv.flintlock_pistol = Math.max(1, mergedInv.flintlock_pistol || 0);
    mergedInv.hunter_bow = Math.max(1, mergedInv.hunter_bow || 0);
    mergedInv.bullet_ammo = Math.max(18, mergedInv.bullet_ammo || 0);
    mergedInv.arrow_bundle = Math.max(18, mergedInv.arrow_bundle || 0);
  }

  return {
    ...base,
    ...rawState,
    version: 5,
    meters: { ...base.meters, ...rawState.meters },
    player: {
      ...player,
      x: safePx,
      y: safePy,
      floor: safeFloor,
      elevation: safeElev,
      boatMode: 'on_foot',
      boatId: null,
      boatAnimTimer: 0,
      magazine: {
        flintlock_pistol: 6,
        island_carbine: 12,
        blunderbuss_shotgun: 4,
        ...(player.magazine || {}),
      },
      reloadTimer: 0,
      bowCharge: 0,
    },
    inventory: mergedInv,
    skills: { ...base.skills, ...rawState.skills },
    structures,
    nodes: finalNodes,
    plots: rawState.plots && rawState.plots.length > 0 ? rawState.plots : base.plots,
    animals: migratedAnimals,
    enemies: migratedEnemies,
    boats: migratedBoats,
    clues: mergedClues,
    books: mergedBooks,
    discoveredZones: rawState.discoveredZones || base.discoveredZones,
    discoveredWaystones: rawState.discoveredWaystones || base.discoveredWaystones,
    achievementsUnlocked: rawState.achievementsUnlocked || base.achievementsUnlocked,
    mistReefUnlocked: !!rawState.mistReefUnlocked,
    shadowHollowUnlocked: rawState.shadowHollowUnlocked ?? !!rawState.mistReefUnlocked,
    ashpeakUnlocked: rawState.ashpeakUnlocked ?? !!rawState.mistReefUnlocked,
    emeraldJungleUnlocked: rawState.emeraldJungleUnlocked ?? !!rawState.mistReefUnlocked,
    sunkenVaultUnlocked: rawState.sunkenVaultUnlocked ?? false,
    activeRegion,
    scoutTimer: rawState.scoutTimer ?? 0,
    weather: rawState.weather || 'clear',
    weatherTimer: rawState.weatherTimer ?? 48,
    tensionLevel: rawState.tensionLevel ?? 0,
    stats: { ...base.stats, ...rawState.stats },
  };
}

export function hasLocalSave(): boolean {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
}

export function loadGameState(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || typeof parsed !== 'object' || !parsed.player || !parsed.inventory) {
      return null;
    }
    return migrateGameState(parsed);
  } catch {
    return null;
  }
}

export function saveGameState(state: GameState): GameState {
  const stamped: GameState = {
    ...state,
    version: 5,
    lastSavedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(stamped));
  } catch {
    // Ignore quota failures gracefully
  }
  return stamped;
}

export function clearLocalSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Ignore
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const merged: GameSettings = { ...DEFAULT_SETTINGS, ...parsed };
    if (!parsed.settingsVersion || parsed.settingsVersion < 2) {
      merged.cameraMode = 'third_person';
    }
    if (!parsed.settingsVersion || parsed.settingsVersion < 3) {
      merged.grassDetail = 'extreme';
    }
    if (!parsed.settingsVersion || parsed.settingsVersion < 4) {
      merged.settingsVersion = 4;
    }
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore
  }
}
