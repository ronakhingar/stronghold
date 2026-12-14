import { BUILDING_DEFS, CAMPFIRE_SEAT_OFFSETS } from './buildings';
import { getTile } from './map';
import {
  findBuildingAccessTile,
  findNearestWalkableTile,
  findPath,
  isTileWalkable,
} from './pathfinding';
import type {
  Building,
  BuildingType,
  Direction8,
  Peasant,
  PeasantRole,
  PeasantState,
  ResourceType,
  SimState,
  Tile,
  TileCoord,
  VisualEffect,
} from './types';
import { emitAudioEvent } from './waves';

const DIRECTIONS_8: readonly Direction8[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
const SECTOR_ANGLE = Math.PI / 4;
const MAX_EFFECTS = 140;

// Work cycle durations (seconds)
const WOODCUTTER_CHOP_TIME = 2.2;
const QUARRY_MINE_TIME = 2.6;
const ORCHARD_HARVEST_TIME = 2.5;
const WHEAT_HARVEST_TIME = 3.0;
const MILL_GRIND_TIME = 2.0;
const BAKERY_BAKE_TIME = 2.2;
const HUNTER_HUNT_TIME = 2.8;
const FLETCHER_CRAFT_TIME = 3.0;
const POLETURNER_CRAFT_TIME = 2.6;
const BLACKSMITH_FORGE_TIME = 3.4;

// Resource yields per haul
const WOOD_HARVEST_AMOUNT = 4;
const STONE_HARVEST_AMOUNT = 6;
const APPLES_HARVEST_AMOUNT = 6;
const WHEAT_HARVEST_AMOUNT = 4;
const FLOUR_PRODUCE_AMOUNT = 2;
const BREAD_PRODUCE_AMOUNT = 4;
const MEAT_HARVEST_AMOUNT = 5;

const RESOURCE_LABELS: Record<ResourceType, string> = {
  wood: 'Wood',
  stone: 'Stone',
  gold: 'Gold',
  wheat: 'Wheat',
  flour: 'Flour',
  apples: 'Apples',
  bread: 'Bread',
  meat: 'Meat',
  bows: 'Bows',
  spears: 'Spears',
  swords: 'Swords',
  crossbows: 'Crossbows',
  pikes: 'Pikes',
  maces: 'Maces',
};

/**
 * Converts a grid movement delta (dx, dy) into the exact visual 8-way isometric
 * compass direction by projecting into 2:1 screen space: (dx - dy, (dx + dy) * 0.5).
 */
export function deltaToDirection8(dx: number, dy: number): Direction8 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    return 'S';
  }

  const screenDx = dx - dy;
  const screenDy = (dx + dy) * 0.5;
  const shiftedAngle = Math.atan2(screenDy, screenDx) + Math.PI / 2;
  const sector = Math.round(shiftedAngle / SECTOR_ANGLE);
  const index = ((sector % 8) + 8) % 8;
  return DIRECTIONS_8[index];
}

function roleForBuilding(type: BuildingType): PeasantRole {
  switch (type) {
    case 'woodcutter':
      return 'woodcutter';
    case 'quarry':
      return 'mason';
    case 'apple_orchard':
      return 'orchard_farmer';
    case 'wheat_farm':
      return 'wheat_farmer';
    case 'mill':
      return 'miller';
    case 'bakery':
      return 'baker';
    case 'hunter_post':
      return 'hunter';
    case 'fletcher':
      return 'fletcher';
    case 'poleturner':
      return 'poleturner';
    case 'blacksmith':
      return 'blacksmith';
    default:
      return 'idle';
  }
}

function getBuildingCenter(building: Building): { x: number; y: number } {
  return {
    x: building.x + (building.width - 1) * 0.5,
    y: building.y + (building.height - 1) * 0.5,
  };
}

function emitEffect(
  state: SimState,
  kind: VisualEffect['kind'],
  x: number,
  y: number,
  maxAge: number,
  text?: string,
): void {
  state.effects.push({
    id: state.nextEntityId++,
    kind,
    x,
    y,
    text,
    age: 0,
    maxAge,
  });

  if (state.effects.length > MAX_EFFECTS) {
    state.effects.splice(0, state.effects.length - MAX_EFFECTS);
  }
}

function findStorageBuilding(state: SimState, resource: ResourceType): Building | null {
  let storageType: BuildingType = 'stockpile';
  if (resource === 'apples' || resource === 'bread' || resource === 'meat') {
    storageType = 'granary';
  } else if (
    resource === 'bows' ||
    resource === 'spears' ||
    resource === 'swords' ||
    resource === 'crossbows' ||
    resource === 'pikes' ||
    resource === 'maces'
  ) {
    storageType = 'armoury';
  }

  for (let i = 0; i < state.buildings.length; i++) {
    if (state.buildings[i].type === storageType) {
      return state.buildings[i];
    }
  }
  return null;
}

function sendPeasantToTile(
  state: SimState,
  peasant: Peasant,
  dest: TileCoord,
  nextState: PeasantState,
): boolean {
  const start: TileCoord = {
    x: Math.round(peasant.x),
    y: Math.round(peasant.y),
  };

  peasant.state = nextState;
  peasant.targetX = dest.x;
  peasant.targetY = dest.y;

  if (start.x === dest.x && start.y === dest.y) {
    peasant.path = [];
    peasant.pathIndex = 0;
    return true;
  }

  const path = findPath(state, start, dest);
  peasant.path = path;
  peasant.pathIndex = 0;
  return path.length > 0;
}

function sendPeasantToBuilding(
  state: SimState,
  peasant: Peasant,
  building: Building,
  nextState: PeasantState,
): boolean {
  const access = findBuildingAccessTile(state, building, peasant.x, peasant.y);
  if (!access) {
    return false;
  }
  return sendPeasantToTile(state, peasant, access, nextState);
}

function getCampfireSeatForPeasant(state: SimState, peasant: Peasant): {
  x: number;
  y: number;
  facing: Direction8;
  walkTile: TileCoord;
} {
  const slot = Math.abs(peasant.id) % CAMPFIRE_SEAT_OFFSETS.length;
  const [ox, oy, facing] = CAMPFIRE_SEAT_OFFSETS[slot];
  const sx = state.campfire.x + ox;
  const sy = state.campfire.y + oy;
  const walkTile =
    findNearestWalkableTile(state, sx, sy, 4) ?? {
      x: state.campfire.x,
      y: state.campfire.y,
    };
  return { x: sx, y: sy, facing, walkTile };
}

/**
 * Advances a peasant smoothly along their A* waypoint path.
 * Reroutes cleanly if a newly placed building blocks an upcoming waypoint.
 * Returns true when the peasant has arrived at their destination.
 */
function advancePeasantMovement(state: SimState, peasant: Peasant, dt: number): boolean {
  const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
  const effectiveSpeed = peasant.speed * speedMult;
  peasant.animTimer += dt * speedMult;

  // Check if next waypoint was obstructed by newly constructed building
  if (peasant.pathIndex < peasant.path.length) {
    const nextWp = peasant.path[peasant.pathIndex];
    if (!isTileWalkable(state, nextWp.x, nextWp.y)) {
      const targetTile: TileCoord = {
        x: Math.round(peasant.targetX),
        y: Math.round(peasant.targetY),
      };
      const resolvedTarget = isTileWalkable(state, targetTile.x, targetTile.y)
        ? targetTile
        : findNearestWalkableTile(state, targetTile.x, targetTile.y, 4);

      if (resolvedTarget) {
        peasant.targetX = resolvedTarget.x;
        peasant.targetY = resolvedTarget.y;
        peasant.path = findPath(
          state,
          { x: Math.round(peasant.x), y: Math.round(peasant.y) },
          resolvedTarget,
        );
        peasant.pathIndex = 0;
      }
    }
  }

  if (peasant.pathIndex < peasant.path.length) {
    let remaining = effectiveSpeed * dt;
    while (remaining > 0 && peasant.pathIndex < peasant.path.length) {
      const wp = peasant.path[peasant.pathIndex];
      const dx = wp.x - peasant.x;
      const dy = wp.y - peasant.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 1e-6) {
        peasant.x = wp.x;
        peasant.y = wp.y;
        peasant.pathIndex++;
        continue;
      }

      peasant.direction = deltaToDirection8(dx, dy);

      if (dist <= remaining) {
        peasant.x = wp.x;
        peasant.y = wp.y;
        remaining -= dist;
        peasant.pathIndex++;
      } else {
        peasant.x += (dx / dist) * remaining;
        peasant.y += (dy / dist) * remaining;
        remaining = 0;
      }
    }

    return peasant.pathIndex >= peasant.path.length;
  }

  // No path remaining: check proximity to target.
  const dx = peasant.targetX - peasant.x;
  const dy = peasant.targetY - peasant.y;
  const dist = Math.hypot(dx, dy);

  if (dist <= 0.12) {
    peasant.x = peasant.targetX;
    peasant.y = peasant.targetY;
    return true;
  }

  // Only allow short sub-tile step when already on/adjacent to target tile.
  if (dist <= 1.25) {
    peasant.direction = deltaToDirection8(dx, dy);
    const step = effectiveSpeed * dt;
    if (dist <= step) {
      peasant.x = peasant.targetX;
      peasant.y = peasant.targetY;
      return true;
    }
    peasant.x += (dx / dist) * step;
    peasant.y += (dy / dist) * step;
    return false;
  }

  // Otherwise try re-pathing periodically without ever walking straight over water.
  peasant.workTimer += dt;
  if (peasant.workTimer >= 0.75) {
    peasant.workTimer = 0;
    const goal: TileCoord = {
      x: Math.round(peasant.targetX),
      y: Math.round(peasant.targetY),
    };
    const walkableGoal = isTileWalkable(state, goal.x, goal.y)
      ? goal
      : findNearestWalkableTile(state, goal.x, goal.y, 4);
    if (walkableGoal) {
      peasant.targetX = walkableGoal.x;
      peasant.targetY = walkableGoal.y;
      peasant.path = findPath(
        state,
        { x: Math.round(peasant.x), y: Math.round(peasant.y) },
        walkableGoal,
      );
      peasant.pathIndex = 0;
    }
  }

  return false;
}

/**
 * Finds the nearest reachable forest tile with remaining wood from `origin`.
 */
function findNearestReachableForest(
  state: SimState,
  origin: TileCoord,
  fromPos: TileCoord,
): Tile | null {
  const { width, height, tiles } = state.map;
  const candidates: Array<{ tile: Tile; distSq: number }> = [];

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const tile = tiles[row + x];
      if (tile.terrain !== 'forest' || tile.wood <= 0) continue;
      if (!isTileWalkable(state, x, y)) continue;
      const dx = x - origin.x;
      const dy = y - origin.y;
      candidates.push({ tile, distSq: dx * dx + dy * dy });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.distSq !== b.distSq) return a.distSq - b.distSq;
    if (a.tile.y !== b.tile.y) return a.tile.y - b.tile.y;
    return a.tile.x - b.tile.x;
  });

  // Verify reachability for top closest candidates (avoids picking trees across the river).
  const checkLimit = Math.min(candidates.length, 24);
  for (let i = 0; i < checkLimit; i++) {
    const cand = candidates[i].tile;
    if (cand.x === fromPos.x && cand.y === fromPos.y) {
      return cand;
    }
    const path = findPath(state, fromPos, { x: cand.x, y: cand.y });
    if (path.length > 0) {
      return cand;
    }
  }

  return null;
}

function findQuarryStoneTile(state: SimState, quarry: Building): Tile | null {
  for (let ty = quarry.y; ty < quarry.y + quarry.height; ty++) {
    for (let tx = quarry.x; tx < quarry.x + quarry.width; tx++) {
      const tile = getTile(state.map, tx, ty);
      if (tile && tile.terrain === 'stone' && tile.stone > 0) {
        return tile;
      }
    }
  }
  return null;
}

/**
 * Finds a reachable open grass or forest-edge tile 6..10 tiles from the Hunter's Post
 * (falling back to any nearby walkable grass/forest tile on compact maps).
 */
function findHunterGrounds(
  state: SimState,
  origin: TileCoord,
  fromPos: TileCoord,
): Tile | null {
  const { width, height, tiles } = state.map;
  const preferred: Array<{ tile: Tile; score: number }> = [];
  const fallback: Array<{ tile: Tile; score: number }> = [];

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const tile = tiles[row + x];
      if (tile.terrain !== 'grass' && tile.terrain !== 'forest') continue;
      if (!isTileWalkable(state, x, y)) continue;
      const dist = Math.hypot(x - origin.x, y - origin.y);
      if (dist >= 6 && dist <= 10) {
        // Slight preference for forest-edge / 8-tile valley radius
        const forestBonus = tile.terrain === 'forest' ? -0.5 : 0;
        preferred.push({ tile, score: Math.abs(dist - 8) + forestBonus });
      } else if (dist >= 2) {
        fallback.push({ tile, score: Math.abs(dist - 6) });
      }
    }
  }

  const sortCandidates = (list: Array<{ tile: Tile; score: number }>) =>
    list.sort((a, b) => {
      if (Math.abs(a.score - b.score) > 1e-6) return a.score - b.score;
      if (a.tile.y !== b.tile.y) return a.tile.y - b.tile.y;
      return a.tile.x - b.tile.x;
    });

  sortCandidates(preferred);
  sortCandidates(fallback);

  const candidates = preferred.length > 0 ? preferred : fallback;
  const checkLimit = Math.min(candidates.length, 24);
  for (let i = 0; i < checkLimit; i++) {
    const cand = candidates[i].tile;
    if (cand.x === fromPos.x && cand.y === fromPos.y) {
      return cand;
    }
    const path = findPath(state, fromPos, { x: cand.x, y: cand.y });
    if (path.length > 0) {
      return cand;
    }
  }

  return null;
}

function crossedInterval(prevTime: number, nextTime: number, interval: number): boolean {
  return Math.floor(prevTime / interval) < Math.floor(nextTime / interval);
}

function depositCarriedResource(state: SimState, peasant: Peasant): void {
  if (!peasant.carrying || peasant.carryAmount <= 0) return;
  const resource = peasant.carrying;
  const amount = peasant.carryAmount;
  state.resources[resource] += amount;

  emitEffect(
    state,
    'resource_popup',
    peasant.x,
    peasant.y,
    1.4,
    `+${amount} ${RESOURCE_LABELS[resource]}`,
  );

  peasant.carrying = null;
  peasant.carryAmount = 0;
}

function updateWoodcutter(state: SimState, peasant: Peasant, building: Building, dt: number): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const fromTile: TileCoord = { x: Math.round(peasant.x), y: Math.round(peasant.y) };
    const forestTile = findNearestReachableForest(
      state,
      { x: Math.round(center.x), y: Math.round(center.y) },
      fromTile,
    );

    if (forestTile) {
      peasant.workTimer = 0;
      sendPeasantToTile(state, peasant, { x: forestTile.x, y: forestTile.y }, 'walking_to_resource');
    }
    return;
  }

  if (peasant.state === 'walking_to_resource') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const tile = getTile(state.map, Math.round(peasant.x), Math.round(peasant.y));
    if (tile && tile.terrain === 'forest' && tile.wood > 0) {
      peasant.state = 'working';
      peasant.workTimer = 0;
    } else {
      // Tree was depleted while en route; find another tree or return to hut.
      const nextTree = findNearestReachableForest(
        state,
        { x: Math.round(center.x), y: Math.round(center.y) },
        { x: Math.round(peasant.x), y: Math.round(peasant.y) },
      );
      if (nextTree) {
        sendPeasantToTile(state, peasant, { x: nextTree.x, y: nextTree.y }, 'walking_to_resource');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'working') {
    const tile = getTile(state.map, Math.round(peasant.x), Math.round(peasant.y));
    if (!tile || tile.terrain !== 'forest' || tile.wood <= 0) {
      sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      return;
    }

    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    const prevTimer = peasant.workTimer;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;
    building.workProgress = Math.max(
      building.workProgress,
      Math.min(1, peasant.workTimer / WOODCUTTER_CHOP_TIME),
    );

    if (crossedInterval(prevTimer, peasant.workTimer, 0.55)) {
      emitEffect(state, 'woodchips', peasant.x, peasant.y, 0.55);
    }
    if (crossedInterval(prevTimer, peasant.workTimer, 1.1)) {
      emitAudioEvent(state, 'wood_chop');
    }

    if (peasant.workTimer >= WOODCUTTER_CHOP_TIME) {
      const harvested = Math.min(WOOD_HARVEST_AMOUNT, tile.wood);
      tile.wood -= harvested;
      if (tile.wood <= 0) {
        tile.wood = 0;
        tile.terrain = 'grass';
        tile.buildable = true;
        tile.passable = true;
      }

      peasant.carrying = 'wood';
      peasant.carryAmount = harvested;
      peasant.workTimer = 0;

      const stockpile = findStorageBuilding(state, 'wood');
      if (stockpile) {
        sendPeasantToBuilding(state, peasant, stockpile, 'hauling_to_storage');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    depositCarriedResource(state, peasant);
    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateMason(state: SimState, peasant: Peasant, building: Building, dt: number): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const stoneTile = findQuarryStoneTile(state, building);
    if (stoneTile) {
      peasant.state = 'working';
      peasant.workTimer = 0;
      peasant.direction = deltaToDirection8(center.x - peasant.x, center.y - peasant.y);
    }
    return;
  }

  if (peasant.state === 'working') {
    const stoneTile = findQuarryStoneTile(state, building);
    if (!stoneTile) {
      peasant.workTimer = 0;
      return;
    }

    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    const prevTimer = peasant.workTimer;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;
    building.workProgress = Math.max(
      building.workProgress,
      Math.min(1, peasant.workTimer / QUARRY_MINE_TIME),
    );

    if (crossedInterval(prevTimer, peasant.workTimer, 0.65)) {
      emitEffect(state, 'stonechips', center.x, center.y, 0.6);
    }
    if (crossedInterval(prevTimer, peasant.workTimer, 1.3)) {
      emitAudioEvent(state, 'stone_mine');
    }

    if (peasant.workTimer >= QUARRY_MINE_TIME) {
      const harvested = Math.min(STONE_HARVEST_AMOUNT, stoneTile.stone);
      stoneTile.stone = Math.max(0, stoneTile.stone - harvested);

      peasant.carrying = 'stone';
      peasant.carryAmount = harvested;
      peasant.workTimer = 0;

      const stockpile = findStorageBuilding(state, 'stone');
      if (stockpile) {
        sendPeasantToBuilding(state, peasant, stockpile, 'hauling_to_storage');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    depositCarriedResource(state, peasant);
    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateHunter(state: SimState, peasant: Peasant, building: Building, dt: number): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const ground = findHunterGrounds(
      state,
      { x: Math.round(center.x), y: Math.round(center.y) },
      { x: Math.round(peasant.x), y: Math.round(peasant.y) },
    );
    if (ground) {
      peasant.workTimer = 0;
      sendPeasantToTile(state, peasant, { x: ground.x, y: ground.y }, 'walking_to_resource');
    }
    return;
  }

  if (peasant.state === 'walking_to_resource') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    peasant.state = 'working';
    peasant.workTimer = 0;
    return;
  }

  if (peasant.state === 'working') {
    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    const prevTimer = peasant.workTimer;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;
    building.workProgress = Math.max(
      building.workProgress,
      Math.min(1, peasant.workTimer / HUNTER_HUNT_TIME),
    );

    if (crossedInterval(prevTimer, peasant.workTimer, 1.4)) {
      emitEffect(state, 'dust', peasant.x, peasant.y, 0.6);
      emitAudioEvent(state, 'bow_twang');
    }

    if (peasant.workTimer >= HUNTER_HUNT_TIME) {
      peasant.carrying = 'meat';
      peasant.carryAmount = MEAT_HARVEST_AMOUNT;
      peasant.workTimer = 0;

      const granary = findStorageBuilding(state, 'meat');
      if (granary) {
        sendPeasantToBuilding(state, peasant, granary, 'hauling_to_storage');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    depositCarriedResource(state, peasant);
    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateFarmWorker(
  state: SimState,
  peasant: Peasant,
  building: Building,
  dt: number,
  workDuration: number,
  outputResource: 'apples' | 'wheat',
  outputAmount: number,
): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    peasant.state = 'working';
    peasant.workTimer = 0;
    peasant.direction = deltaToDirection8(center.x - peasant.x, center.y - peasant.y);
    return;
  }

  if (peasant.state === 'working') {
    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;

    const progress = Math.min(1, peasant.workTimer / workDuration);
    building.workProgress = Math.max(building.workProgress, progress);
    building.growthStage = Math.min(3, Math.floor(progress * 4));

    if (peasant.workTimer >= workDuration) {
      peasant.carrying = outputResource;
      peasant.carryAmount = outputAmount;
      peasant.workTimer = 0;
      building.growthStage = 0;

      const storage = findStorageBuilding(state, outputResource);
      if (storage) {
        sendPeasantToBuilding(state, peasant, storage, 'hauling_to_storage');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    depositCarriedResource(state, peasant);
    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateProcessorWorker(
  state: SimState,
  peasant: Peasant,
  building: Building,
  dt: number,
  inputResource: 'wheat' | 'flour',
  outputResource: 'flour' | 'bread',
  outputAmount: number,
  processTime: number,
  emitSmoke: boolean,
): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    if (peasant.carrying === inputResource && peasant.carryAmount > 0) {
      peasant.carrying = null;
      peasant.carryAmount = 0;
      peasant.state = 'working';
      peasant.workTimer = 0;
      peasant.direction = deltaToDirection8(center.x - peasant.x, center.y - peasant.y);
      return;
    }

    // Waiting at workshop for input in Stockpile.
    if (state.resources[inputResource] >= 1) {
      const stockpile = findStorageBuilding(state, inputResource);
      if (stockpile) {
        sendPeasantToBuilding(state, peasant, stockpile, 'fetching_input');
      }
    } else {
      peasant.animTimer += dt;
    }
    return;
  }

  if (peasant.state === 'fetching_input') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    if (state.resources[inputResource] >= 1) {
      state.resources[inputResource] -= 1;
      peasant.carrying = inputResource;
      peasant.carryAmount = 1;
      peasant.workTimer = 0;
      sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
    } else {
      peasant.animTimer += dt;
    }
    return;
  }

  if (peasant.state === 'working') {
    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    const prevTimer = peasant.workTimer;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;
    building.workProgress = Math.max(
      building.workProgress,
      Math.min(1, peasant.workTimer / processTime),
    );

    if (emitSmoke && crossedInterval(prevTimer, peasant.workTimer, 0.55)) {
      emitEffect(state, 'smoke', center.x, center.y, 1.2);
    }

    if (peasant.workTimer >= processTime) {
      peasant.carrying = outputResource;
      peasant.carryAmount = outputAmount;
      peasant.workTimer = 0;

      const outputStorage = findStorageBuilding(state, outputResource);
      if (outputStorage) {
        sendPeasantToBuilding(state, peasant, outputStorage, 'hauling_to_storage');
      } else {
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    depositCarriedResource(state, peasant);

    // If input is available, immediately fetch the next sack (miller is already at Stockpile!).
    if (state.resources[inputResource] >= 1) {
      const inputStorage = findStorageBuilding(state, inputResource);
      if (outputResource === 'flour' && inputStorage) {
        // Miller just dropped flour at Stockpile — grab wheat directly for the next grind.
        state.resources[inputResource] -= 1;
        peasant.carrying = inputResource;
        peasant.carryAmount = 1;
        sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
        return;
      }
      if (inputStorage) {
        sendPeasantToBuilding(state, peasant, inputStorage, 'fetching_input');
        return;
      }
    }

    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateWeaponWorkshopWorker(
  state: SimState,
  peasant: Peasant,
  building: Building,
  dt: number,
  inputResource: 'wood' | 'stone',
  outputResource: 'bows' | 'spears' | 'swords',
  processTime: number,
  workEffectKind: 'woodchips' | 'forge_spark',
  secondaryOutputResource?: 'crossbows' | 'pikes' | 'maces',
): void {
  const center = getBuildingCenter(building);

  if (peasant.state === 'walking_to_work') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    // If holding a finished weapon while waiting for an Armoury to be built, deliver it now.
    if (peasant.carrying === outputResource && peasant.carryAmount > 0) {
      const armoury = findStorageBuilding(state, outputResource);
      if (armoury) {
        sendPeasantToBuilding(state, peasant, armoury, 'hauling_to_storage');
      } else {
        peasant.animTimer += dt;
      }
      return;
    }

    // If returning with raw material, begin crafting/forging.
    if (peasant.carrying === inputResource && peasant.carryAmount > 0) {
      peasant.carrying = null;
      peasant.carryAmount = 0;
      peasant.state = 'working';
      peasant.workTimer = 0;
      peasant.direction = deltaToDirection8(center.x - peasant.x, center.y - peasant.y);
      return;
    }

    // Requires an Armoury to deliver finished weapons; wait at workshop if none exists yet.
    const armoury = findStorageBuilding(state, outputResource);
    if (!armoury) {
      peasant.animTimer += dt;
      return;
    }

    if (state.resources[inputResource] >= 1) {
      const stockpile = findStorageBuilding(state, inputResource);
      if (stockpile) {
        sendPeasantToBuilding(state, peasant, stockpile, 'fetching_input');
      }
    } else {
      peasant.animTimer += dt;
    }
    return;
  }

  if (peasant.state === 'fetching_input') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const armoury = findStorageBuilding(state, outputResource);
    if (!armoury) {
      sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      return;
    }

    if (state.resources[inputResource] >= 1) {
      state.resources[inputResource] -= 1;
      peasant.carrying = inputResource;
      peasant.carryAmount = 1;
      peasant.workTimer = 0;
      sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
    } else {
      peasant.animTimer += dt;
    }
    return;
  }

  if (peasant.state === 'working') {
    const speedMult = state.popularity?.workSpeedMultiplier ?? 1;
    const workDt = dt * speedMult;
    const prevTimer = peasant.workTimer;
    peasant.workTimer += workDt;
    peasant.animTimer += workDt;
    building.active = true;
    building.workProgress = Math.max(
      building.workProgress,
      Math.min(1, peasant.workTimer / processTime),
    );

    if (crossedInterval(prevTimer, peasant.workTimer, 0.65)) {
      emitEffect(state, workEffectKind, center.x, center.y, 0.6);
    }

    if (peasant.workTimer >= processTime) {
      peasant.carrying = outputResource;
      peasant.carryAmount = 1;
      peasant.workTimer = 0;

      const armoury = findStorageBuilding(state, outputResource);
      if (armoury) {
        sendPeasantToBuilding(state, peasant, armoury, 'hauling_to_storage');
      } else {
        peasant.state = 'walking_to_work';
        peasant.path = [];
        peasant.pathIndex = 0;
      }
    }
    return;
  }

  if (peasant.state === 'hauling_to_storage') {
    const arrived = advancePeasantMovement(state, peasant, dt);
    if (!arrived) return;

    const armoury = findStorageBuilding(state, outputResource);
    if (!armoury) {
      sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
      return;
    }

    depositCarriedResource(state, peasant);
    if (secondaryOutputResource) {
      state.resources[secondaryOutputResource] += 1;
      emitEffect(
        state,
        'resource_popup',
        peasant.x,
        peasant.y - 0.35,
        1.4,
        `+1 ${RESOURCE_LABELS[secondaryOutputResource]}`,
      );
    }

    if (state.resources[inputResource] >= 1) {
      const stockpile = findStorageBuilding(state, inputResource);
      if (stockpile) {
        sendPeasantToBuilding(state, peasant, stockpile, 'fetching_input');
        return;
      }
    }

    sendPeasantToBuilding(state, peasant, building, 'walking_to_work');
  }
}

function updateIdleOrReturningPeasant(state: SimState, peasant: Peasant, dt: number): void {
  if (peasant.state === 'idle_campfire') {
    peasant.animTimer += dt;
    return;
  }

  if (peasant.state === 'returning_to_campfire') {
    const seat = getCampfireSeatForPeasant(state, peasant);
    if (
      peasant.path.length === 0 &&
      Math.hypot(seat.walkTile.x - peasant.x, seat.walkTile.y - peasant.y) > 1.25
    ) {
      sendPeasantToTile(state, peasant, seat.walkTile, 'returning_to_campfire');
    }

    const arrived = advancePeasantMovement(state, peasant, dt);
    if (arrived) {
      peasant.state = 'idle_campfire';
      peasant.direction = seat.facing;
      peasant.path = [];
      peasant.pathIndex = 0;
      peasant.workTimer = 0;
    }
  }
}

function assignIdleWorkers(state: SimState): void {
  for (let i = 0; i < state.buildings.length; i++) {
    const building = state.buildings[i];
    const def = BUILDING_DEFS[building.type];
    if (def.maxWorkers <= 0) continue;

    while (building.workerIds.length < def.maxWorkers) {
      const center = getBuildingCenter(building);
      let bestPeasant: Peasant | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let j = 0; j < state.peasants.length; j++) {
        const p = state.peasants[j];
        if (p.assignedBuildingId !== null || p.role !== 'idle') continue;
        if (p.state !== 'idle_campfire' && p.state !== 'returning_to_campfire') continue;

        const dist = Math.hypot(p.x - center.x, p.y - center.y);
        const statePenalty = p.state === 'idle_campfire' ? 0 : 10;
        const score = dist + statePenalty;

        if (score < bestScore) {
          bestScore = score;
          bestPeasant = p;
        }
      }

      if (!bestPeasant) break;

      bestPeasant.assignedBuildingId = building.id;
      bestPeasant.role = roleForBuilding(building.type);
      bestPeasant.carrying = null;
      bestPeasant.carryAmount = 0;
      bestPeasant.workTimer = 0;
      building.workerIds.push(bestPeasant.id);

      sendPeasantToBuilding(state, bestPeasant, building, 'walking_to_work');
    }
  }
}

/**
 * Ages active visual effects and removes expired ones.
 */
export function ageVisualEffects(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }
  for (let i = state.effects.length - 1; i >= 0; i--) {
    const eff = state.effects[i];
    eff.age += dt;
    if (eff.age >= eff.maxAge) {
      state.effects.splice(i, 1);
    }
  }
}

/**
 * Gently animates and wanders Castle Hounds, grazing Sheep, and Valley Deer across walkable tiles,
 * pausing to sniff/graze/wag and staying out of water or solid buildings.
 */
export function tickAnimals(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0 || !state.animals || state.animals.length === 0) {
    return;
  }

  for (let i = 0; i < state.animals.length; i++) {
    const animal = state.animals[i];
    animal.animTimer += dt;

    if (animal.pauseTimer > 0) {
      animal.pauseTimer -= dt;
      if (animal.pauseTimer <= 0) {
        const seed = (state.tick + 17) * 1103515245 + animal.id * 12345;
        const ox = ((Math.abs(seed) % 7) - 3);
        const oy = ((Math.abs(seed >> 4) % 7) - 3);
        const cx = Math.round(animal.x) + ox;
        const cy = Math.round(animal.y) + oy;
        if (
          (ox !== 0 || oy !== 0) &&
          isTileWalkable(state, cx, cy)
        ) {
          animal.targetX = cx;
          animal.targetY = cy;
        } else {
          const fallback = findNearestWalkableTile(
            state,
            Math.round(animal.x) + (ox === 0 ? 1 : Math.sign(ox)),
            Math.round(animal.y) + (oy === 0 ? 1 : Math.sign(oy)),
            3,
          );
          if (fallback && isTileWalkable(state, fallback.x, fallback.y)) {
            animal.targetX = fallback.x;
            animal.targetY = fallback.y;
          } else {
            animal.pauseTimer = 1.2;
          }
        }
      }
      continue;
    }

    const dx = animal.targetX - animal.x;
    const dy = animal.targetY - animal.y;
    const dist = Math.hypot(dx, dy);

    const speed = animal.kind === 'deer' ? 2.1 : animal.kind === 'hound' ? 1.8 : 1.0;
    const step = speed * dt;

    if (dist <= 1e-4 || dist <= step) {
      const tx = Math.round(animal.targetX);
      const ty = Math.round(animal.targetY);
      if (isTileWalkable(state, tx, ty)) {
        animal.x = animal.targetX;
        animal.y = animal.targetY;
      }
      const pauseSeed = Math.abs((state.tick * 31 + animal.id * 97) % 20);
      animal.pauseTimer = 1.4 + pauseSeed * 0.1;
      continue;
    }

    const nx = animal.x + (dx / dist) * step;
    const ny = animal.y + (dy / dist) * step;
    if (!isTileWalkable(state, Math.round(nx), Math.round(ny))) {
      animal.targetX = animal.x;
      animal.targetY = animal.y;
      animal.pauseTimer = 1.1;
      continue;
    }

    animal.direction = deltaToDirection8(dx, dy);
    animal.x = nx;
    animal.y = ny;
  }
}

/**
 * Advances the physical medieval economy by one fixed simulation step `dt`.
 */
export function tickEconomy(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  // 1. Age and prune visual effects
  ageVisualEffects(state, dt);

  // 1b. Update wandering castle pets & valley wildlife
  tickAnimals(state, dt);

  // 2. Keep population count synced (immigration/emigration is governed by tickPopularity)
  state.population = state.peasants.length;

  // 3. Index buildings, reset per-tick active flags, and reconcile worker links
  const buildingById = new Map<number, Building>();
  const peasantIds = new Set<number>();
  for (let i = 0; i < state.peasants.length; i++) {
    peasantIds.add(state.peasants[i].id);
  }

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    buildingById.set(b.id, b);
    b.active = false;
    b.workProgress = 0;
    if (b.workerIds.length > 0) {
      b.workerIds = b.workerIds.filter((wid) => peasantIds.has(wid));
    }
  }

  // Release any peasant pointing at a removed building
  for (let i = 0; i < state.peasants.length; i++) {
    const p = state.peasants[i];
    if (p.assignedBuildingId !== null && !buildingById.has(p.assignedBuildingId)) {
      p.assignedBuildingId = null;
      p.role = 'idle';
      p.carrying = null;
      p.carryAmount = 0;
      p.workTimer = 0;
      p.state = 'returning_to_campfire';
      p.path = [];
      p.pathIndex = 0;
    }
  }

  // 4. Auto-assign idle campfire peasants to understaffed buildings
  assignIdleWorkers(state);

  // 5. Update every peasant's movement, production, and hauling state machine
  for (let i = 0; i < state.peasants.length; i++) {
    const peasant = state.peasants[i];
    if (peasant.assignedBuildingId === null || peasant.role === 'idle') {
      updateIdleOrReturningPeasant(state, peasant, dt);
      continue;
    }

    const building = buildingById.get(peasant.assignedBuildingId);
    if (!building) {
      updateIdleOrReturningPeasant(state, peasant, dt);
      continue;
    }

    switch (peasant.role) {
      case 'woodcutter':
        updateWoodcutter(state, peasant, building, dt);
        break;
      case 'mason':
        updateMason(state, peasant, building, dt);
        break;
      case 'orchard_farmer':
        updateFarmWorker(
          state,
          peasant,
          building,
          dt,
          ORCHARD_HARVEST_TIME,
          'apples',
          APPLES_HARVEST_AMOUNT,
        );
        break;
      case 'wheat_farmer':
        updateFarmWorker(
          state,
          peasant,
          building,
          dt,
          WHEAT_HARVEST_TIME,
          'wheat',
          WHEAT_HARVEST_AMOUNT,
        );
        break;
      case 'miller':
        updateProcessorWorker(
          state,
          peasant,
          building,
          dt,
          'wheat',
          'flour',
          FLOUR_PRODUCE_AMOUNT,
          MILL_GRIND_TIME,
          false,
        );
        break;
      case 'baker':
        updateProcessorWorker(
          state,
          peasant,
          building,
          dt,
          'flour',
          'bread',
          BREAD_PRODUCE_AMOUNT,
          BAKERY_BAKE_TIME,
          true,
        );
        break;
      case 'hunter':
        updateHunter(state, peasant, building, dt);
        break;
      case 'fletcher':
        updateWeaponWorkshopWorker(
          state,
          peasant,
          building,
          dt,
          'wood',
          'bows',
          FLETCHER_CRAFT_TIME,
          'woodchips',
          'crossbows',
        );
        break;
      case 'poleturner':
        updateWeaponWorkshopWorker(
          state,
          peasant,
          building,
          dt,
          'wood',
          'spears',
          POLETURNER_CRAFT_TIME,
          'woodchips',
          'pikes',
        );
        break;
      case 'blacksmith':
        updateWeaponWorkshopWorker(
          state,
          peasant,
          building,
          dt,
          'stone',
          'swords',
          BLACKSMITH_FORGE_TIME,
          'forge_spark',
          'maces',
        );
        break;
    }
  }
}
