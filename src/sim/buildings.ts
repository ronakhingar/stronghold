import { createDefaultCampaignState } from './campaign';
import { getTile } from './map';
import { createInitialPopularity, refreshPopularityMetrics } from './popularity';
import type {
  Building,
  BuildingDef,
  BuildingOrientation,
  BuildingType,
  CastleAnimal,
  CollapsedBlueprint,
  Direction8,
  MapData,
  Peasant,
  Resources,
  ResourceType,
  RubblePatch,
  SimState,
  TileCoord,
  Unit,
} from './types';
import { createInitialSiegeState, emitAudioEvent } from './waves';

export const DEFAULT_PEASANT_SPEED = 2.6;
const LORD_STARTING_HP = 500;

export const BUILDING_DEFS: Record<BuildingType, BuildingDef> = {
  keep: {
    type: 'keep',
    name: 'Stone Keep',
    category: 'core',
    width: 3,
    height: 3,
    cost: {},
    maxWorkers: 0,
    housingBonus: 8,
    buildableByPlayer: false,
    terrainRule: 'any_buildable',
    description: 'The fortified seat of your lordship. Houses 8 peasants and anchors the castle.',
  },
  stockpile: {
    type: 'stockpile',
    name: 'Stockpile',
    category: 'core',
    width: 3,
    height: 3,
    cost: {},
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: false,
    terrainRule: 'any_buildable',
    description: 'Open timber yard for storing wood, stone, wheat, and flour.',
  },
  granary: {
    type: 'granary',
    name: 'Granary',
    category: 'core',
    width: 2,
    height: 2,
    cost: {},
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: false,
    terrainRule: 'any_buildable',
    description: 'Raised timber storehouse protecting apples and freshly baked bread.',
  },
  hovel: {
    type: 'hovel',
    name: 'Hovel',
    category: 'town',
    width: 2,
    height: 2,
    cost: { wood: 8 },
    maxWorkers: 0,
    housingBonus: 8,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Timber-framed peasant cottage that increases housing capacity by +8.',
  },
  woodcutter: {
    type: 'woodcutter',
    name: "Woodcutter's Hut",
    category: 'industry',
    width: 2,
    height: 2,
    cost: { wood: 5 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Fells nearby trees and hauls timber logs to the Stockpile.',
  },
  quarry: {
    type: 'quarry',
    name: 'Stone Quarry',
    category: 'industry',
    width: 3,
    height: 3,
    cost: { wood: 20 },
    maxWorkers: 2,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'stone',
    description: 'Built on rocky stone outcrops. Masons mine stone blocks for the Stockpile.',
  },
  apple_orchard: {
    type: 'apple_orchard',
    name: 'Apple Orchard',
    category: 'food',
    width: 3,
    height: 3,
    cost: { wood: 8 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'fertile',
    description: 'Planted on fertile valley soil. Delivers fresh apples to the Granary.',
  },
  wheat_farm: {
    type: 'wheat_farm',
    name: 'Wheat Farm',
    category: 'food',
    width: 3,
    height: 3,
    cost: { wood: 15 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'fertile',
    description: 'Planted on fertile valley soil. Delivers harvested wheat to the Stockpile.',
  },
  mill: {
    type: 'mill',
    name: 'Windmill',
    category: 'food',
    width: 2,
    height: 2,
    cost: { wood: 20 },
    maxWorkers: 2,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Millers fetch wheat from the Stockpile and grind it into sacks of flour.',
  },
  bakery: {
    type: 'bakery',
    name: 'Bakery',
    category: 'food',
    width: 2,
    height: 2,
    cost: { wood: 12 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Bakers fetch flour from the Stockpile and deliver fresh bread to the Granary.',
  },
  hunter_post: {
    type: 'hunter_post',
    name: "Hunter's Post",
    category: 'food',
    width: 2,
    height: 2,
    cost: { wood: 8 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Sends a bow-armed Hunter into the valley for Meat (+5) who also fires arrows at nearby raiders.',
  },
  flower_garden: {
    type: 'flower_garden',
    name: 'Flower Garden',
    category: 'town',
    width: 1,
    height: 1,
    cost: { gold: 20 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Good Factor (+2 Pop, relaxed pace)',
  },
  gallows: {
    type: 'gallows',
    name: 'Gallows',
    category: 'town',
    width: 1,
    height: 1,
    cost: { wood: 10, gold: 25 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Fear Factor (-2 Pop, +6% worker speed)',
  },
  stone_wall: {
    type: 'stone_wall',
    name: 'Stone Wall',
    category: 'castle',
    width: 1,
    height: 1,
    cost: { stone: 2 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 1,
    description: 'Fortified stone curtain wall. Drag to construct continuous battlements for archers.',
  },
  stone_stairs: {
    type: 'stone_stairs',
    name: 'Stone Stairs',
    category: 'castle',
    width: 1,
    height: 1,
    cost: { stone: 4 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 0,
    description: 'Allows friendly troops to ascend onto adjacent stone walls, gatehouses, and towers.',
  },
  gatehouse: {
    type: 'gatehouse',
    name: 'Gatehouse',
    category: 'castle',
    width: 2,
    height: 2,
    cost: { stone: 12, wood: 4 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 1,
    description: 'Fortified castle gate. Open or close to block invaders while troops cross its battlements.',
  },
  square_tower: {
    type: 'square_tower',
    name: 'Square Tower',
    category: 'castle',
    width: 2,
    height: 2,
    cost: { stone: 16 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 2,
    description: 'High watchtower (+40% archer range, -35% incoming damage) connected via stone walls.',
  },
  great_tower: {
    type: 'great_tower',
    name: 'Great Lookout Tower',
    category: 'castle',
    width: 3,
    height: 3,
    cost: { stone: 28 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 3,
    description: 'Massive 3×3 stronghold tower with wide 9-tile battlement deck (+55% range, -45% damage).',
  },
  armoury: {
    type: 'armoury',
    name: 'Armoury',
    category: 'military',
    width: 2,
    height: 2,
    cost: { wood: 10 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Stores crafted bows, spears, and swords for your Barracks.',
  },
  fletcher: {
    type: 'fletcher',
    name: "Fletcher's Workshop",
    category: 'military',
    width: 2,
    height: 2,
    cost: { wood: 16, gold: 40 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Crafts timber from the Stockpile into war bows and delivers them to the Armoury.',
  },
  poleturner: {
    type: 'poleturner',
    name: "Poleturner's Workshop",
    category: 'military',
    width: 2,
    height: 2,
    cost: { wood: 14, gold: 30 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Shapes timber from the Stockpile into ash spears and delivers them to the Armoury.',
  },
  blacksmith: {
    type: 'blacksmith',
    name: "Blacksmith's Forge",
    category: 'military',
    width: 2,
    height: 2,
    cost: { wood: 18, stone: 6, gold: 60 },
    maxWorkers: 1,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Forges iron-bearing stone from the Stockpile into steel swords for the Armoury.',
  },
  barracks: {
    type: 'barracks',
    name: 'Stone Barracks',
    category: 'military',
    width: 3,
    height: 3,
    cost: { stone: 12, wood: 10 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    description: 'Trains idle campfire peasants into Archers, Spearmen, and Swordsmen using gold and weapons.',
  },
  kill_pit: {
    type: 'kill_pit',
    name: 'Spike Trap',
    category: 'castle',
    width: 1,
    height: 1,
    cost: { wood: 5 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 0,
    description: 'Concealed spike pit: deals 45 damage to enemies stepping across (3 charges; safe for friendly units).',
  },
  brazier: {
    type: 'brazier',
    name: 'Fire Brazier',
    category: 'castle',
    width: 1,
    height: 1,
    cost: { wood: 6, gold: 10 },
    maxWorkers: 0,
    housingBonus: 0,
    buildableByPlayer: true,
    terrainRule: 'any_buildable',
    wallHeight: 0,
    description: "Ignites nearby Archers' arrows within 3.5 tiles (+5 fire damage & scorches siege engines).",
  },
};

const BUILDING_MAX_HP: Record<BuildingType, number> = {
  keep: 1200,
  stockpile: 400,
  granary: 350,
  hovel: 180,
  woodcutter: 160,
  quarry: 300,
  apple_orchard: 160,
  wheat_farm: 160,
  mill: 260,
  bakery: 220,
  hunter_post: 160,
  flower_garden: 80,
  gallows: 140,
  stone_wall: 300,
  stone_stairs: 220,
  gatehouse: 550,
  square_tower: 650,
  great_tower: 950,
  armoury: 220,
  fletcher: 180,
  poleturner: 180,
  blacksmith: 200,
  barracks: 360,
  kill_pit: 120,
  brazier: 140,
};

/** 8 tidy campfire gathering offsets around the central fire tile. */
export const CAMPFIRE_SEAT_OFFSETS: ReadonlyArray<readonly [number, number, Direction8]> = [
  [0.85, 0.0, 'NW'],
  [0.6, 0.6, 'N'],
  [0.0, 0.85, 'NE'],
  [-0.6, 0.6, 'E'],
  [-0.85, 0.0, 'SE'],
  [-0.6, -0.6, 'S'],
  [0.0, -0.85, 'SW'],
  [0.6, -0.6, 'W'],
];

export interface PlacementCheck {
  valid: boolean;
  reason?: string;
}

export interface PlaceBuildingResult {
  ok: boolean;
  building?: Building;
  reason?: string;
}

export interface RepairBuildingResult {
  ok: boolean;
  cost: Partial<Resources>;
  reason?: string;
}

export interface ReconstructCheckResult {
  ok: boolean;
  blueprint?: CollapsedBlueprint;
  cost: Partial<Resources>;
  reason?: string;
}

export interface RepairAndRebuildAllResult {
  repairedCount: number;
  rebuiltCount: number;
}

export interface DamagedOrBreachedSummary {
  damagedCount: number;
  breachedCount: number;
}

function createBuilding(
  id: number,
  type: BuildingType,
  x: number,
  y: number,
  builtAtTick: number,
): Building {
  const def = BUILDING_DEFS[type];
  const maxHp = BUILDING_MAX_HP[type];
  const building: Building = {
    id,
    type,
    x,
    y,
    width: def.width,
    height: def.height,
    hp: maxHp,
    maxHp,
    workerIds: [],
    workProgress: 0,
    active: false,
    growthStage: 0,
    builtAtTick,
    wallHeight: def.wallHeight ?? 0,
  };

  if (type === 'gatehouse') {
    building.gateOpen = true;
  } else if (type === 'kill_pit') {
    building.trapCharges = 3;
  }

  return building;
}

export function computeHousingCap(buildings: readonly Building[]): number {
  let cap = 0;
  for (let i = 0; i < buildings.length; i++) {
    cap += BUILDING_DEFS[buildings[i].type].housingBonus;
  }
  return cap;
}

/**
 * Returns the building occupying tile (tx, ty), or null if empty.
 */
export function getBuildingAt(state: SimState, tx: number, ty: number): Building | null {
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (tx >= b.x && tx < b.x + b.width && ty >= b.y && ty < b.y + b.height) {
      return b;
    }
  }
  return null;
}

/**
 * Validates whether a building of `type` can be placed with top-left corner at `(x, y)`.
 */
export function canPlaceBuilding(
  state: SimState,
  type: BuildingType,
  x: number,
  y: number,
): PlacementCheck {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { valid: false, reason: 'Invalid tile coordinates' };
  }

  const def = BUILDING_DEFS[type];
  if (!def.buildableByPlayer) {
    return { valid: false, reason: `${def.name} cannot be constructed manually` };
  }

  // 1. Bounds check
  if (x < 0 || y < 0 || x + def.width > state.map.width || y + def.height > state.map.height) {
    return { valid: false, reason: 'Out of map bounds' };
  }

  // 2. Overlap with existing buildings
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    const overlaps =
      x < b.x + b.width &&
      x + def.width > b.x &&
      y < b.y + b.height &&
      y + def.height > b.y;
    if (overlaps) {
      return { valid: false, reason: 'Overlaps an existing building' };
    }
  }

  // 3. Overlap with campfire
  if (
    state.campfire.x >= x &&
    state.campfire.x < x + def.width &&
    state.campfire.y >= y &&
    state.campfire.y < y + def.height
  ) {
    return { valid: false, reason: 'Cannot build over the campfire' };
  }

  // 4. Terrain validation
  let fertileCount = 0;
  let stoneCount = 0;

  for (let ty = y; ty < y + def.height; ty++) {
    for (let tx = x; tx < x + def.width; tx++) {
      const tile = getTile(state.map, tx, ty);
      if (!tile) {
        return { valid: false, reason: 'Out of map bounds' };
      }

      if (tile.terrain === 'water') {
        return { valid: false, reason: 'Cannot build on water' };
      }

      if (tile.terrain === 'fertile') fertileCount++;
      if (tile.terrain === 'stone') stoneCount++;

      if (def.terrainRule === 'any_buildable' && !tile.buildable) {
        return { valid: false, reason: 'Requires clear buildable ground' };
      }

      if (def.terrainRule === 'fertile' && tile.terrain === 'stone') {
        return { valid: false, reason: 'Cannot build farms on rocky stone' };
      }
    }
  }

  if (def.terrainRule === 'stone' && stoneCount < 2) {
    return { valid: false, reason: 'Quarry requires at least 2 stone outcrop tiles' };
  }

  if (def.terrainRule === 'fertile' && fertileCount < 5) {
    return { valid: false, reason: `${def.name} requires at least 5 fertile valley tiles` };
  }

  // 5. Resource cost check
  const costEntries = Object.entries(def.cost) as Array<[ResourceType, number | undefined]>;
  for (const [resource, amount] of costEntries) {
    const required = amount ?? 0;
    if (required > 0 && state.resources[resource] < required) {
      return {
        valid: false,
        reason: `Not enough ${resource} (need ${required}, have ${state.resources[resource]})`,
      };
    }
  }

  return { valid: true };
}

/**
 * Returns true if the building type supports dual-axis orientation (`'ew' | 'ns'`).
 */
export function isRotatableBuilding(type: BuildingType): boolean {
  return type === 'gatehouse' || type === 'stone_stairs';
}

function isFortificationAt(state: SimState, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= state.map.width || ty >= state.map.height) {
    return false;
  }
  const b = getBuildingAt(state, tx, ty);
  return (
    b !== null &&
    (b.type === 'stone_wall' ||
      b.type === 'square_tower' ||
      b.type === 'great_tower' ||
      b.type === 'gatehouse')
  );
}

/**
 * Automatically detects the preferred dual-axis orientation (`'ew' | 'ns'`) for a rotatable
 * fortification based on neighboring walls, towers, and gatehouses (Stronghold-style auto-snap).
 *
 * - For `'gatehouse'` (2x2 footprint `[x..x+1, y..y+1]`): counts adjacent fortifications on the
 *   West/East flanks vs North/South flanks; returns `'ns'` when North/South flank count exceeds
 *   West/East flank count, otherwise `'ew'`.
 * - For `'stone_stairs'` (1x1 at `(x, y)`): counts adjacent fortifications along Y-axis vs X-axis;
 *   returns `'ns'` when Y-axis adjacency exceeds X-axis adjacency, otherwise `'ew'`.
 * - For all other buildings, returns `'ew'`.
 */
export function detectPreferredOrientation(
  state: SimState,
  type: BuildingType,
  x: number,
  y: number,
): BuildingOrientation {
  if (type === 'gatehouse') {
    const ewFlanks =
      (isFortificationAt(state, x - 1, y) ? 1 : 0) +
      (isFortificationAt(state, x - 1, y + 1) ? 1 : 0) +
      (isFortificationAt(state, x + 2, y) ? 1 : 0) +
      (isFortificationAt(state, x + 2, y + 1) ? 1 : 0);

    const nsFlanks =
      (isFortificationAt(state, x, y - 1) ? 1 : 0) +
      (isFortificationAt(state, x + 1, y - 1) ? 1 : 0) +
      (isFortificationAt(state, x, y + 2) ? 1 : 0) +
      (isFortificationAt(state, x + 1, y + 2) ? 1 : 0);

    return nsFlanks > ewFlanks ? 'ns' : 'ew';
  }

  if (type === 'stone_stairs') {
    const ewAdjacent =
      (isFortificationAt(state, x - 1, y) ? 1 : 0) +
      (isFortificationAt(state, x + 1, y) ? 1 : 0);

    const nsAdjacent =
      (isFortificationAt(state, x, y - 1) ? 1 : 0) +
      (isFortificationAt(state, x, y + 1) ? 1 : 0);

    return nsAdjacent > ewAdjacent ? 'ns' : 'ew';
  }

  return 'ew';
}

/**
 * Places a player building if valid, deducting resource costs, updating housing cap,
 * and spawning a construction dust visual effect.
 */
export function placeBuilding(
  state: SimState,
  type: BuildingType,
  x: number,
  y: number,
  orientation?: BuildingOrientation,
): PlaceBuildingResult {
  const check = canPlaceBuilding(state, type, x, y);
  if (!check.valid) {
    return { ok: false, reason: check.reason };
  }

  const def = BUILDING_DEFS[type];

  // Deduct resources
  const costEntries = Object.entries(def.cost) as Array<[ResourceType, number | undefined]>;
  for (const [resource, amount] of costEntries) {
    const required = amount ?? 0;
    if (required > 0) {
      state.resources[resource] -= required;
    }
  }

  const building = createBuilding(state.nextEntityId++, type, x, y, state.tick);
  if (isRotatableBuilding(type)) {
    building.orientation = orientation ?? detectPreferredOrientation(state, type, x, y);
  }
  state.buildings.push(building);

  // Clear any rubble patches under the newly built footprint
  if (state.rubble && state.rubble.length > 0) {
    for (let i = state.rubble.length - 1; i >= 0; i--) {
      const r = state.rubble[i];
      if (r.x >= x && r.x < x + def.width && r.y >= y && r.y < y + def.height) {
        state.rubble.splice(i, 1);
      }
    }
  }

  state.housingCap = computeHousingCap(state.buildings);
  if (state.popularity) {
    refreshPopularityMetrics(state);
  }

  // Emit construction dust puff at building center & placement sound
  state.effects.push({
    id: state.nextEntityId++,
    kind: 'dust',
    x: x + (def.width - 1) * 0.5,
    y: y + (def.height - 1) * 0.5,
    age: 0,
    maxAge: 0.9,
  });
  emitAudioEvent(state, 'build_place');

  return { ok: true, building };
}

/**
 * Toggles a Gatehouse between open (passable by ground units/peasants) and closed
 * (blocking ground passage while keeping battlements walkable for defenders).
 * Engaging manual toggle sets `gateManualLock = true` so enemy proximity automation
 * never overrides the player's explicit gate setting until re-enabled.
 * Returns the new open state, or `false` if the building is missing or not a gatehouse.
 */
export function toggleGatehouse(state: SimState, buildingId: number): boolean {
  const building = state.buildings.find((b) => b.id === buildingId);
  if (!building || building.type !== 'gatehouse') {
    return false;
  }
  const nextOpen = building.gateOpen === false;
  building.gateOpen = nextOpen;
  building.gateManualLock = true;
  building.gateAutoClosed = false;
  emitAudioEvent(state, 'gate_clang');
  state.effects.push({
    id: state.nextEntityId++,
    kind: 'gate_dust',
    x: building.x + (building.width - 1) * 0.5,
    y: building.y + (building.height - 1) * 0.5,
    age: 0,
    maxAge: 0.75,
  });
  if (state.effects.length > 140) {
    state.effects.splice(0, state.effects.length - 140);
  }
  return nextOpen;
}

/**
 * Re-enables Stronghold-style automatic enemy-proximity control on a Gatehouse
 * after a manual toggle lock.
 * Returns `true` if the Gatehouse was found and switched back to automatic mode.
 */
export function setGatehouseAutoMode(state: SimState, buildingId: number): boolean {
  const building = state.buildings.find((b) => b.id === buildingId);
  if (!building || building.type !== 'gatehouse') {
    return false;
  }
  building.gateManualLock = false;
  building.gateAutoClosed = building.gateOpen === false;
  return true;
}

/**
 * Computes a clean axis-aligned or L-shaped cardinal-connected line of tile coordinates
 * between (x0, y0) and (x1, y1), ensuring continuous connected stone wall segments.
 */
export function computeWallLineCoords(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): TileCoord[] {
  const sx = Math.round(x0);
  const sy = Math.round(y0);
  const ex = Math.round(x1);
  const ey = Math.round(y1);

  const coords: TileCoord[] = [{ x: sx, y: sy }];
  if (sx === ex && sy === ey) {
    return coords;
  }

  let cx = sx;
  let cy = sy;
  const stepX = ex >= sx ? 1 : -1;
  const stepY = ey >= sy ? 1 : -1;

  if (Math.abs(ex - sx) >= Math.abs(ey - sy)) {
    while (cx !== ex) {
      cx += stepX;
      coords.push({ x: cx, y: cy });
    }
    while (cy !== ey) {
      cy += stepY;
      coords.push({ x: cx, y: cy });
    }
  } else {
    while (cy !== ey) {
      cy += stepY;
      coords.push({ x: cx, y: cy });
    }
    while (cx !== ex) {
      cx += stepX;
      coords.push({ x: cx, y: cy });
    }
  }

  return coords;
}

/**
 * Drag-places a continuous line of `stone_wall` segments from (x0, y0) to (x1, y1),
 * placing every valid tile until stone is exhausted or obstructed tiles are skipped.
 */
export function placeWallLine(
  state: SimState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): { placed: Building[]; skipped: number } {
  const coords = computeWallLineCoords(x0, y0, x1, y1);
  const placed: Building[] = [];
  let skipped = 0;

  for (let i = 0; i < coords.length; i++) {
    const res = placeBuilding(state, 'stone_wall', coords[i].x, coords[i].y);
    if (res.ok && res.building) {
      placed.push(res.building);
    } else {
      skipped++;
    }
  }

  return { placed, skipped };
}

/**
 * Demolishes a non-core building, refunding 50% of its wood/stone/gold cost, releasing
 * assigned workers back to the campfire, and updating housing capacity.
 */
export function demolishBuilding(state: SimState, buildingId: number): boolean {
  const index = state.buildings.findIndex((b) => b.id === buildingId);
  if (index === -1) {
    return false;
  }

  const building = state.buildings[index];
  const def = BUILDING_DEFS[building.type];

  // Refuse to demolish core castle buildings
  if (
    building.type === 'keep' ||
    building.type === 'stockpile' ||
    building.type === 'granary' ||
    !def.buildableByPlayer
  ) {
    return false;
  }

  // Refund 50% of resource costs (wood, stone, gold)
  const costEntries = Object.entries(def.cost) as Array<[ResourceType, number | undefined]>;
  for (const [resource, amount] of costEntries) {
    const costAmt = amount ?? 0;
    if (costAmt > 0) {
      state.resources[resource] += Math.floor(costAmt * 0.5);
    }
  }

  // Release assigned workers back to campfire
  for (let i = 0; i < state.peasants.length; i++) {
    const p = state.peasants[i];
    if (p.assignedBuildingId === building.id) {
      p.assignedBuildingId = null;
      p.role = 'idle';
      p.carrying = null;
      p.carryAmount = 0;
      p.workTimer = 0;
      p.state = 'returning_to_campfire';
      p.targetX = state.campfire.x;
      p.targetY = state.campfire.y;
      p.path = [];
      p.pathIndex = 0;
    }
  }

  // Ground any units standing atop a demolished wall/gatehouse/tower
  if ((building.wallHeight ?? 0) > 0 && state.units) {
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      const ux = Math.round(u.x);
      const uy = Math.round(u.y);
      if (
        ux >= building.x &&
        ux < building.x + building.width &&
        uy >= building.y &&
        uy < building.y + building.height
      ) {
        u.wallHeight = 0;
        u.path = [];
        u.pathIndex = 0;
      }
    }
  }

  // Remove building and recompute housing cap
  state.buildings.splice(index, 1);
  state.housingCap = computeHousingCap(state.buildings);
  if (state.popularity) {
    refreshPopularityMetrics(state);
  }

  // Emit demolition dust puff
  state.effects.push({
    id: state.nextEntityId++,
    kind: 'dust',
    x: building.x + (building.width - 1) * 0.5,
    y: building.y + (building.height - 1) * 0.5,
    age: 0,
    maxAge: 0.9,
  });

  return true;
}

function getRestorationPriority(type: BuildingType): number {
  switch (type) {
    case 'gatehouse':
      return 0;
    case 'square_tower':
    case 'great_tower':
      return 1;
    case 'stone_wall':
      return 2;
    case 'stone_stairs':
      return 3;
    default:
      return 4;
  }
}

/**
 * Computes the proportional repair resource cost (50% of construction cost scaled by missing HP fraction).
 * Returns `{}` when the building is already at full health.
 * Core buildings with empty construction cost use stone (Keep) or wood (Stockpile / Granary).
 */
export function getRepairCost(building: Building): Partial<Resources> {
  if (building.hp >= building.maxHp || building.maxHp <= 0) {
    return {};
  }

  const missingFrac = Math.max(0, Math.min(1, (building.maxHp - building.hp) / building.maxHp));
  const def = BUILDING_DEFS[building.type];
  const costEntries = (
    Object.entries(def.cost) as Array<[ResourceType, number | undefined]>
  ).filter(([, amount]) => (amount ?? 0) > 0);

  if (costEntries.length > 0) {
    const cost: Partial<Resources> = {};
    for (const [resource, amount] of costEntries) {
      const baseAmount = amount ?? 0;
      cost[resource] = Math.max(1, Math.ceil(baseAmount * missingFrac * 0.5));
    }
    return cost;
  }

  if (building.type === 'keep') {
    return { stone: Math.max(2, Math.ceil(12 * missingFrac)) };
  }

  return { wood: Math.max(2, Math.ceil(10 * missingFrac)) };
}

/**
 * Checks whether a damaged building can currently be repaired with the player's available resources.
 */
export function canRepairBuilding(state: SimState, buildingId: number): RepairBuildingResult {
  const building = state.buildings.find((b) => b.id === buildingId);
  if (!building) {
    return { ok: false, cost: {}, reason: 'Building not found' };
  }

  if (building.hp >= building.maxHp) {
    return { ok: false, cost: {}, reason: 'Building is already at full health' };
  }

  const cost = getRepairCost(building);
  const costEntries = Object.entries(cost) as Array<[ResourceType, number | undefined]>;
  for (const [resource, amount] of costEntries) {
    const required = amount ?? 0;
    if (required > 0 && state.resources[resource] < required) {
      return {
        ok: false,
        cost,
        reason: `Not enough ${resource} (need ${required}, have ${state.resources[resource]})`,
      };
    }
  }

  return { ok: true, cost };
}

/**
 * Repairs a damaged building back to full `maxHp`, deducting proportional resources and emitting
 * construction audio and visual feedback.
 */
export function repairBuilding(state: SimState, buildingId: number): RepairBuildingResult {
  const check = canRepairBuilding(state, buildingId);
  if (!check.ok) {
    return check;
  }

  const building = state.buildings.find((b) => b.id === buildingId)!;
  const costEntries = Object.entries(check.cost) as Array<[ResourceType, number | undefined]>;
  for (const [resource, amount] of costEntries) {
    const required = amount ?? 0;
    if (required > 0) {
      state.resources[resource] -= required;
    }
  }

  building.hp = building.maxHp;

  emitAudioEvent(state, 'build_place');
  emitAudioEvent(state, 'voice_repair_done');

  const cx = building.x + (building.width - 1) * 0.5;
  const cy = building.y + (building.height - 1) * 0.5;
  state.effects.push(
    {
      id: state.nextEntityId++,
      kind: 'dust',
      x: cx,
      y: cy,
      age: 0,
      maxAge: 0.9,
    },
    {
      id: state.nextEntityId++,
      kind: 'resource_popup',
      x: cx,
      y: cy,
      text: 'Repaired',
      age: 0,
      maxAge: 1.1,
    },
  );
  if (state.effects.length > 140) {
    state.effects.splice(0, state.effects.length - 140);
  }

  return { ok: true, cost: check.cost };
}

/**
 * Returns the rubble patch at tile `(tx, ty)`, or `null` if none exists.
 */
export function getRubbleAt(state: SimState, tx: number, ty: number): RubblePatch | null {
  if (!state.rubble) {
    return null;
  }
  for (let i = 0; i < state.rubble.length; i++) {
    const r = state.rubble[i];
    if (r.x === tx && r.y === ty) {
      return r;
    }
  }
  return null;
}

/**
 * Validates whether a collapsed building remembered on rubble at `(tx, ty)` can be reconstructed.
 */
export function canReconstructFromRubble(
  state: SimState,
  tx: number,
  ty: number,
): ReconstructCheckResult {
  const rubble = getRubbleAt(state, tx, ty);
  if (!rubble || !rubble.collapsedBuilding) {
    return { ok: false, cost: {}, reason: 'No collapsed building blueprint at this tile' };
  }

  const bp = rubble.collapsedBuilding;
  const cost: Partial<Resources> = { ...BUILDING_DEFS[bp.type].cost };
  const check = canPlaceBuilding(state, bp.type, bp.originX, bp.originY);
  if (!check.valid) {
    return {
      ok: false,
      blueprint: bp,
      cost,
      reason: check.reason,
    };
  }

  return {
    ok: true,
    blueprint: bp,
    cost,
  };
}

/**
 * Reconstructs a collapsed building from its remembered rubble blueprint at `(tx, ty)`,
 * preserving exact origin coordinates and dual-axis orientation, clearing all footprint rubble,
 * and emitting a `'Rebuilt!'` popup.
 */
export function reconstructFromRubble(
  state: SimState,
  tx: number,
  ty: number,
): PlaceBuildingResult {
  const rubble = getRubbleAt(state, tx, ty);
  if (!rubble || !rubble.collapsedBuilding) {
    return { ok: false, reason: 'No collapsed building blueprint at this tile' };
  }

  const bp = rubble.collapsedBuilding;
  const result = placeBuilding(state, bp.type, bp.originX, bp.originY, bp.orientation);
  if (result.ok && result.building) {
    emitAudioEvent(state, 'voice_repair_done');
    state.effects.push({
      id: state.nextEntityId++,
      kind: 'resource_popup',
      x: result.building.x + (result.building.width - 1) * 0.5,
      y: result.building.y + (result.building.height - 1) * 0.5,
      text: 'Rebuilt!',
      age: 0,
      maxAge: 1.1,
    });
    if (state.effects.length > 140) {
      state.effects.splice(0, state.effects.length - 140);
    }
  }

  return result;
}

/**
 * One-click Castle Restoration:
 * 1. Repairs all damaged structures (prioritizing fortifications: gatehouse, square_tower, stone_wall, stone_stairs)
 *    while resources allow.
 * 2. Deduplicates collapsed rubble blueprints by origin and reconstructs each structure via `reconstructFromRubble`
 *    while resources allow.
 */
export function repairAndRebuildAll(state: SimState): RepairAndRebuildAllResult {
  let repairedCount = 0;
  const damaged = state.buildings
    .filter((b) => b.hp < b.maxHp)
    .sort((a, b) => getRestorationPriority(a.type) - getRestorationPriority(b.type) || a.id - b.id);

  for (let i = 0; i < damaged.length; i++) {
    const res = repairBuilding(state, damaged[i].id);
    if (res.ok) {
      repairedCount++;
    }
  }

  let rebuiltCount = 0;
  if (state.rubble && state.rubble.length > 0) {
    const seenOrigins = new Set<string>();
    const uniqueBlueprints: Array<{ tx: number; ty: number; blueprint: CollapsedBlueprint }> = [];
    for (let i = 0; i < state.rubble.length; i++) {
      const r = state.rubble[i];
      if (!r.collapsedBuilding) continue;
      const key = `${r.collapsedBuilding.originX},${r.collapsedBuilding.originY}`;
      if (seenOrigins.has(key)) continue;
      seenOrigins.add(key);
      uniqueBlueprints.push({ tx: r.x, ty: r.y, blueprint: r.collapsedBuilding });
    }

    uniqueBlueprints.sort(
      (a, b) => getRestorationPriority(a.blueprint.type) - getRestorationPriority(b.blueprint.type),
    );

    for (let i = 0; i < uniqueBlueprints.length; i++) {
      const entry = uniqueBlueprints[i];
      const res = reconstructFromRubble(state, entry.tx, entry.ty);
      if (res.ok) {
        rebuiltCount++;
      }
    }
  }

  return { repairedCount, rebuiltCount };
}

/**
 * Counts currently damaged structures and unique collapsed building blueprints awaiting restoration.
 */
export function countDamagedOrBreached(state: SimState): DamagedOrBreachedSummary {
  let damagedCount = 0;
  for (let i = 0; i < state.buildings.length; i++) {
    if (state.buildings[i].hp < state.buildings[i].maxHp) {
      damagedCount++;
    }
  }

  const seenOrigins = new Set<string>();
  if (state.rubble) {
    for (let i = 0; i < state.rubble.length; i++) {
      const bp = state.rubble[i].collapsedBuilding;
      if (!bp) continue;
      seenOrigins.add(`${bp.originX},${bp.originY}`);
    }
  }

  return {
    damagedCount,
    breachedCount: seenOrigins.size,
  };
}

function createCampfirePeasant(
  id: number,
  campfire: TileCoord,
  seatIndex: number,
  animTimer: number,
): Peasant {
  const [ox, oy, facing] = CAMPFIRE_SEAT_OFFSETS[Math.abs(seatIndex) % CAMPFIRE_SEAT_OFFSETS.length];
  const px = campfire.x + ox;
  const py = campfire.y + oy;

  return {
    id,
    x: px,
    y: py,
    direction: facing,
    role: 'idle',
    state: 'idle_campfire',
    assignedBuildingId: null,
    targetX: px,
    targetY: py,
    path: [],
    pathIndex: 0,
    carrying: null,
    carryAmount: 0,
    workTimer: 0,
    animTimer,
    speed: DEFAULT_PEASANT_SPEED,
  };
}

/**
 * Spawns a single idle peasant seated around the castle campfire and increments population.
 */
export function spawnCampfirePeasant(state: SimState): Peasant {
  const id = state.nextEntityId++;
  const peasant = createCampfirePeasant(id, state.campfire, id, 0);
  state.peasants.push(peasant);
  state.population = state.peasants.length;
  return peasant;
}

/**
 * Creates a fresh starting SimState with the Stone Keep, Stockpile, Granary,
 * Campfire, starting treasury/supplies, 8 idle campfire peasants, The Lord, and initial popularity.
 */
export function initializeCastleCore(map: MapData): SimState {
  let nextEntityId = 1;
  const { keepSite } = map;

  const keep = createBuilding(nextEntityId++, 'keep', keepSite.x - 1, keepSite.y - 1, 0);
  const stockpile = createBuilding(nextEntityId++, 'stockpile', keepSite.x - 5, keepSite.y + 1, 0);
  const granary = createBuilding(nextEntityId++, 'granary', keepSite.x + 3, keepSite.y - 3, 0);

  const campfire: TileCoord = {
    x: keepSite.x + 3,
    y: keepSite.y + 1,
  };

  const buildings: Building[] = [keep, stockpile, granary];

  const peasants: Peasant[] = [];
  for (let i = 0; i < 8; i++) {
    peasants.push(createCampfirePeasant(nextEntityId++, campfire, i, i * 0.37));
  }

  const lord: Unit = {
    id: nextEntityId++,
    type: 'lord',
    faction: 'player',
    x: keepSite.x,
    y: keepSite.y + 2,
    direction: 'S',
    hp: LORD_STARTING_HP,
    maxHp: LORD_STARTING_HP,
    state: 'idle',
    wallHeight: 0,
    path: [],
    pathIndex: 0,
    targetUnitId: null,
    targetBuildingId: null,
    moveTarget: null,
    attackTimer: 0,
    animTimer: 0,
    attackAnimTimer: 0,
    selected: false,
  };

  const resources: Resources = {
    wood: 120,
    stone: 40,
    gold: 200,
    wheat: 0,
    flour: 0,
    apples: 24,
    bread: 12,
    meat: 0,
    bows: 4,
    spears: 4,
    swords: 2,
    crossbows: 3,
    pikes: 2,
    maces: 2,
  };

  const isAnimalSpawnClear = (tx: number, ty: number): boolean => {
    const tile = getTile(map, tx, ty);
    if (!tile || !tile.passable) return false;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.type === 'stockpile') continue;
      if (tx >= b.x && tx < b.x + b.width && ty >= b.y && ty < b.y + b.height) {
        return false;
      }
    }
    return true;
  };

  const findClearNear = (cx: number, cy: number, candidates: ReadonlyArray<readonly [number, number]>): TileCoord => {
    for (let i = 0; i < candidates.length; i++) {
      const tx = cx + candidates[i][0];
      const ty = cy + candidates[i][1];
      if (isAnimalSpawnClear(tx, ty)) {
        return { x: tx, y: ty };
      }
    }
    return { x: cx, y: cy };
  };

  const animals: CastleAnimal[] = [];
  const createAnimal = (kind: CastleAnimal['kind'], pos: TileCoord, phase: number): CastleAnimal => ({
    id: nextEntityId++,
    kind,
    x: pos.x,
    y: pos.y,
    direction: 'S',
    targetX: pos.x,
    targetY: pos.y,
    animTimer: phase,
    pauseTimer: 0.4 + phase * 0.5,
  });

  // 2 friendly Castle Hounds near the Keep / Campfire
  const hound1 = findClearNear(keepSite.x, keepSite.y, [
    [1, 2],
    [2, 2],
    [-1, 2],
    [2, 1],
  ]);
  const hound2 = findClearNear(campfire.x, campfire.y, [
    [1, 1],
    [-1, 1],
    [0, 2],
    [2, 0],
  ]);
  animals.push(createAnimal('hound', hound1, 0.1));
  animals.push(createAnimal('hound', hound2, 0.7));

  // 2 grazing Sheep near the Granary
  const sheep1 = findClearNear(granary.x, granary.y, [
    [2, 1],
    [2, 0],
    [-1, 1],
    [0, 2],
  ]);
  const sheep2 = findClearNear(granary.x, granary.y, [
    [1, 2],
    [-1, 0],
    [2, 2],
    [0, -1],
  ]);
  animals.push(createAnimal('sheep', sheep1, 0.3));
  animals.push(createAnimal('sheep', sheep2, 1.1));

  // 4 wild Valley Deer near forest edges (with fallback for flat test maps)
  const deerCoords: TileCoord[] = [];
  for (let ty = 3; ty < map.height - 3 && deerCoords.length < 4; ty += 2) {
    for (let tx = 3; tx < map.width - 3 && deerCoords.length < 4; tx += 2) {
      if (!isAnimalSpawnClear(tx, ty)) continue;
      if (Math.hypot(tx - keepSite.x, ty - keepSite.y) < 8) continue;
      if (deerCoords.some((d) => Math.hypot(d.x - tx, d.y - ty) < 6)) continue;

      const t = getTile(map, tx, ty);
      const nearForest =
        t?.terrain === 'forest' ||
        getTile(map, tx + 1, ty)?.terrain === 'forest' ||
        getTile(map, tx - 1, ty)?.terrain === 'forest' ||
        getTile(map, tx, ty + 1)?.terrain === 'forest' ||
        getTile(map, tx, ty - 1)?.terrain === 'forest';
      if (nearForest) {
        deerCoords.push({ x: tx, y: ty });
      }
    }
  }
  const deerFallbacks: ReadonlyArray<readonly [number, number]> = [
    [4, 4],
    [map.width - 5, 4],
    [4, map.height - 5],
    [map.width - 5, map.height - 5],
  ];
  for (let i = 0; i < 4; i++) {
    const pos =
      deerCoords[i] ??
      findClearNear(deerFallbacks[i][0], deerFallbacks[i][1], [
        [0, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
      ]);
    animals.push(createAnimal('deer', pos, i * 0.45));
  }

  return {
    tick: 0,
    timeSeconds: 0,
    speed: 1,
    map,
    resources,
    buildings,
    peasants,
    units: [lord],
    animals,
    projectiles: [],
    effects: [],
    campfire,
    population: peasants.length,
    housingCap: computeHousingCap(buildings),
    nextEntityId,
    popularity: createInitialPopularity(),
    siege: createInitialSiegeState(),
    gameStatus: 'playing',
    rubble: [],
    audioEvents: [],
    campaign: createDefaultCampaignState(null),
  };
}
