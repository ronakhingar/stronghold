import { computeHousingCap, getBuildingAt } from './buildings';
import { deltaToDirection8 } from './economy';
import {
  findBuildingAccessTile,
  findNearestWalkableTile,
  findUnitPath,
  getTileWallHeight,
  isTileElevatedWalkable,
  isTileStairs,
  isTileWalkable,
} from './pathfinding';
import { pushScribeAlert, refreshPopularityMetrics } from './popularity';
import type {
  Building,
  BuildingType,
  CollapsedBlueprint,
  SimState,
  TileCoord,
  Unit,
  UnitDef,
  UnitFaction,
  UnitType,
  VisualEffect,
} from './types';
import { emitAudioEvent } from './waves';

export type RecruitableUnitType =
  | 'archer'
  | 'crossbowman'
  | 'spearman'
  | 'pikeman'
  | 'maceman'
  | 'swordsman';

export interface RecruitUnitResult {
  ok: boolean;
  unit?: Unit;
  reason?: string;
}

export interface ElevationBonus {
  rangeMultiplier: number;
  incomingDamageMultiplier: number;
}

export const UNIT_DEFS: Record<UnitType, UnitDef> = {
  lord: {
    type: 'lord',
    name: 'The Lord',
    maxHp: 500,
    attackDamage: 48,
    attackRange: 1.4,
    attackCooldown: 0.9,
    moveSpeed: 2.4,
    isRanged: false,
    goldCost: 0,
    recruitable: false,
    description: 'Your armored sovereign. Leads Ironkeep and fights fiercely in close combat.',
  },
  archer: {
    type: 'archer',
    name: 'Archer',
    maxHp: 55,
    attackDamage: 12,
    attackRange: 7.0,
    attackCooldown: 1.35,
    moveSpeed: 2.8,
    isRanged: true,
    goldCost: 12,
    weaponCost: 'bows',
    recruitable: true,
    description: 'Longbowman who gains bonus range and cover atop stone walls and square towers.',
  },
  crossbowman: {
    type: 'crossbowman',
    name: 'Crossbowman',
    maxHp: 75,
    attackDamage: 19,
    attackRange: 7.5,
    attackCooldown: 1.65,
    moveSpeed: 2.3,
    isRanged: true,
    goldCost: 20,
    weaponCost: 'crossbows',
    recruitable: true,
    description: 'Armored marksman firing high-velocity steel bolts with devastating piercing power.',
  },
  spearman: {
    type: 'spearman',
    name: 'Spearman',
    maxHp: 80,
    attackDamage: 11,
    attackRange: 1.35,
    attackCooldown: 1.0,
    moveSpeed: 2.9,
    isRanged: false,
    goldCost: 8,
    weaponCost: 'spears',
    recruitable: true,
    description: 'Swift infantry armed with an ash spear for holding gates and skirmishing.',
  },
  pikeman: {
    type: 'pikeman',
    name: 'Heavy Pikeman',
    maxHp: 175,
    attackDamage: 16,
    attackRange: 1.7,
    attackCooldown: 1.05,
    moveSpeed: 2.0,
    isRanged: false,
    goldCost: 22,
    weaponCost: 'pikes',
    recruitable: true,
    description: 'Heavy plate-armored bulwark with long pike reach to hold castle breaches.',
  },
  maceman: {
    type: 'maceman',
    name: 'Maceman',
    maxHp: 115,
    attackDamage: 22,
    attackRange: 1.35,
    attackCooldown: 0.85,
    moveSpeed: 3.3,
    isRanged: false,
    goldCost: 18,
    weaponCost: 'maces',
    recruitable: true,
    description: 'Fast armored shock troop wielding a spiked iron mace.',
  },
  swordsman: {
    type: 'swordsman',
    name: 'Swordsman',
    maxHp: 130,
    attackDamage: 19,
    attackRange: 1.35,
    attackCooldown: 0.95,
    moveSpeed: 2.3,
    isRanged: false,
    goldCost: 20,
    weaponCost: 'swords',
    recruitable: true,
    description: 'Heavy steel-armored knight with high health and devastating sword strikes.',
  },
  battering_ram: {
    type: 'battering_ram',
    name: 'Battering Ram',
    maxHp: 320,
    attackDamage: 60,
    attackRange: 1.6,
    attackCooldown: 2.0,
    moveSpeed: 1.25,
    isRanged: false,
    goldCost: 0,
    recruitable: false,
    description: 'Iron-capped timber siege ram built to smash stone walls and castle gatehouses.',
  },
  catapult: {
    type: 'catapult',
    name: 'Catapult',
    maxHp: 180,
    attackDamage: 65,
    attackRange: 11.0,
    attackCooldown: 3.6,
    moveSpeed: 1.0,
    isRanged: true,
    goldCost: 0,
    recruitable: false,
    description: 'Long-range siege engine that hurls crushing boulders at towers, walls, and troops.',
  },
};

export const GATE_AUTO_CLOSE_RADIUS = 7.5;
export const GATE_AUTO_OPEN_RADIUS = 9.5;

const AGGRO_RANGE = 9.0;
const MAX_EFFECTS = 140;
const RAM_UNIT_DAMAGE = 14;
const CATAPULT_SPLASH_RADIUS = 1.5;
const KEEP_MIN_HP = 50;
const COLLAPSE_FALL_DAMAGE = 15;
const BRAZIER_FLAME_RADIUS = 3.5;
const FLAMING_ARROW_BONUS = 5;
const FLAMING_ARROW_SIEGE_BONUS = 10;
const SPIKE_TRAP_DAMAGE = 45;
const SPIKE_TRAP_COOLDOWN = 1.5;

const FORTIFICATION_TYPES: ReadonlySet<BuildingType> = new Set<BuildingType>([
  'stone_wall',
  'gatehouse',
  'square_tower',
  'great_tower',
  'stone_stairs',
]);

const FORMATION_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
  [2, 1],
  [-2, 1],
  [1, 2],
  [-1, 2],
];

export function isFortificationType(type: BuildingType): boolean {
  return FORTIFICATION_TYPES.has(type);
}

function isNearBrazier(state: SimState, ux: number, uy: number): boolean {
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (b.type === 'brazier' && b.hp > 0) {
      if (Math.hypot(b.x + 0.5 - ux, b.y + 0.5 - uy) <= BRAZIER_FLAME_RADIUS) {
        return true;
      }
    }
  }
  return false;
}

function emitCombatEffect(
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

function getBuildingCenter(building: Building): { x: number; y: number } {
  return {
    x: building.x + (building.width - 1) * 0.5,
    y: building.y + (building.height - 1) * 0.5,
  };
}

function distanceToBuilding(ux: number, uy: number, building: Building): number {
  const nearestX = Math.max(building.x, Math.min(ux, building.x + building.width - 1));
  const nearestY = Math.max(building.y, Math.min(uy, building.y + building.height - 1));
  return Math.hypot(nearestX - ux, nearestY - uy);
}

/**
 * Returns the elevation range multiplier and incoming damage multiplier for a fortification height:
 * - Ground (`0`): 1.00x range, 1.00x damage taken
 * - Stone Wall / Gatehouse (`1`): 1.25x range, 0.75x damage taken
 * - Square Tower (`2`): 1.40x range, 0.65x damage taken
 * - Great Lookout Tower (`3+`): 1.55x range, 0.55x damage taken
 */
export function getUnitElevationBonus(wallHeight: number): ElevationBonus {
  if (wallHeight >= 3) {
    return { rangeMultiplier: 1.55, incomingDamageMultiplier: 0.55 };
  }
  if (wallHeight >= 2) {
    return { rangeMultiplier: 1.4, incomingDamageMultiplier: 0.65 };
  }
  if (wallHeight === 1) {
    return { rangeMultiplier: 1.25, incomingDamageMultiplier: 0.75 };
  }
  return { rangeMultiplier: 1.0, incomingDamageMultiplier: 1.0 };
}

/**
 * Computes effective attack range for a unit, applying elevation bonuses to ranged units.
 */
export function getEffectiveAttackRange(unit: Unit): number {
  const def = UNIT_DEFS[unit.type];
  if (!def.isRanged) {
    return def.attackRange;
  }
  return def.attackRange * getUnitElevationBonus(unit.wallHeight).rangeMultiplier;
}

/**
 * Spawns a military unit at tile coordinates (x, y) for the specified faction.
 */
export function spawnUnit(
  state: SimState,
  type: UnitType,
  faction: UnitFaction,
  x: number,
  y: number,
): Unit {
  const def = UNIT_DEFS[type];
  const tx = Math.round(x);
  const ty = Math.round(y);
  let wallHeight = 0;

  if (faction === 'player') {
    const b = getBuildingAt(state, tx, ty);
    if (
      b &&
      (b.type === 'stone_wall' ||
        b.type === 'square_tower' ||
        b.type === 'great_tower' ||
        (b.type === 'gatehouse' && b.gateOpen === false))
    ) {
      wallHeight = getTileWallHeight(state, tx, ty);
    }
  }

  const unit: Unit = {
    id: state.nextEntityId++,
    type,
    faction,
    x,
    y,
    direction: 'S',
    hp: def.maxHp,
    maxHp: def.maxHp,
    state: 'idle',
    wallHeight,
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

  state.units.push(unit);
  return unit;
}

/**
 * Recruits a player soldier at the Stone Barracks by converting 1 idle campfire peasant,
 * spending the required gold and 1 matching weapon (`bows`, `spears`, or `swords`).
 */
export function recruitUnit(
  state: SimState,
  type: RecruitableUnitType,
): RecruitUnitResult {
  const def = UNIT_DEFS[type];
  if (!def.recruitable) {
    return { ok: false, reason: `${def.name} cannot be recruited` };
  }

  const barracks = state.buildings.find((b) => b.type === 'barracks');
  if (!barracks) {
    return { ok: false, reason: 'Requires a Stone Barracks to recruit troops' };
  }

  // Find an idle campfire peasant (preferring seated idle_campfire peasants first)
  let peasantIndex = -1;
  for (let i = 0; i < state.peasants.length; i++) {
    const p = state.peasants[i];
    if (p.role === 'idle' && p.assignedBuildingId === null && p.state === 'idle_campfire') {
      peasantIndex = i;
      break;
    }
  }
  if (peasantIndex === -1) {
    for (let i = 0; i < state.peasants.length; i++) {
      const p = state.peasants[i];
      if (p.role === 'idle' && p.assignedBuildingId === null) {
        peasantIndex = i;
        break;
      }
    }
  }
  if (peasantIndex === -1) {
    return { ok: false, reason: 'No idle campfire peasant available for recruitment' };
  }

  if (state.resources.gold < def.goldCost) {
    return {
      ok: false,
      reason: `Not enough gold (need ${def.goldCost}, have ${state.resources.gold})`,
    };
  }

  if (def.weaponCost && state.resources[def.weaponCost] < 1) {
    return {
      ok: false,
      reason: `Requires 1 ${def.weaponCost} in the Armoury`,
    };
  }

  const spawnTile =
    findBuildingAccessTile(
      state,
      barracks,
      barracks.x + (barracks.width - 1) * 0.5,
      barracks.y + barracks.height,
    ) ??
    findNearestWalkableTile(
      state,
      barracks.x + (barracks.width - 1) * 0.5,
      barracks.y + barracks.height,
      6,
    );

  if (!spawnTile) {
    return { ok: false, reason: 'No clear ground beside the Barracks' };
  }

  // Consume idle campfire peasant, gold, and weapon
  state.peasants.splice(peasantIndex, 1);
  state.population = state.peasants.length;
  state.resources.gold -= def.goldCost;
  if (def.weaponCost) {
    state.resources[def.weaponCost] -= 1;
  }

  const unit = spawnUnit(state, type, 'player', spawnTile.x, spawnTile.y);
  emitCombatEffect(state, 'dust', spawnTile.x, spawnTile.y, 0.55);

  return { ok: true, unit };
}

function collectBattlementSpreadTargets(
  state: SimState,
  gx: number,
  gy: number,
  neededCount: number,
): TileCoord[] {
  const result: TileCoord[] = [];
  const seen = new Set<string>();
  const pushTile = (tx: number, ty: number) => {
    const key = `${tx},${ty}`;
    if (seen.has(key)) return;
    if (!isTileElevatedWalkable(state, tx, ty)) return;
    seen.add(key);
    result.push({ x: tx, y: ty });
  };

  pushTile(gx, gy);

  // 1. Prioritize all tiles of the clicked fortification structure (e.g. 2x2/3x3 tower or gatehouse)
  const clickedBld = getBuildingAt(state, gx, gy);
  if (clickedBld && isTileElevatedWalkable(state, gx, gy)) {
    const bldTiles: TileCoord[] = [];
    for (let ty = clickedBld.y; ty < clickedBld.y + clickedBld.height; ty++) {
      for (let tx = clickedBld.x; tx < clickedBld.x + clickedBld.width; tx++) {
        if (tx === gx && ty === gy) continue;
        bldTiles.push({ x: tx, y: ty });
      }
    }
    bldTiles.sort((a, b) => {
      const da = Math.hypot(a.x - gx, a.y - gy);
      const db = Math.hypot(b.x - gx, b.y - gy);
      if (Math.abs(da - db) > 1e-6) return da - db;
      return a.y !== b.y ? a.y - b.y : a.x - b.x;
    });
    for (let i = 0; i < bldTiles.length; i++) {
      pushTile(bldTiles[i].x, bldTiles[i].y);
    }
  }

  // 2. BFS outward across connected battlements so larger squads spread along adjacent walls/towers
  const maxCandidates = Math.max(neededCount, 16);
  let head = 0;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ];
  while (head < result.length && result.length < maxCandidates) {
    const cur = result[head++];
    for (let d = 0; d < dirs.length; d++) {
      const nx = cur.x + dirs[d][0];
      const ny = cur.y + dirs[d][1];
      if (Math.max(Math.abs(nx - gx), Math.abs(ny - gy)) > 8) continue;
      pushTile(nx, ny);
      if (result.length >= maxCandidates) break;
    }
  }

  return result;
}

/**
 * Commands player units to march to `goal` using elevation-aware pathfinding.
 * Multiple units marching to ground spread neatly into a tight formation;
 * units ordered onto walls, gatehouses, or towers spread across distinct walkable battlement tiles.
 */
export function commandUnitsMove(
  state: SimState,
  unitIds: number[],
  goal: TileCoord,
  preferElevated = false,
): number {
  const idSet = new Set(unitIds);
  const targets = state.units.filter(
    (u) => idSet.has(u.id) && u.faction === 'player' && u.state !== 'dead' && u.hp > 0,
  );
  if (targets.length === 0) return 0;

  const gx = Math.round(goal.x);
  const gy = Math.round(goal.y);
  const goalIsElevated = isTileElevatedWalkable(state, gx, gy);

  const battlementTargets =
    goalIsElevated && targets.length > 1
      ? collectBattlementSpreadTargets(state, gx, gy, targets.length)
      : null;

  const usedTiles = new Set<string>();
  let commanded = 0;

  for (let i = 0; i < targets.length; i++) {
    const unit = targets[i];
    let assignedGoal: TileCoord = { x: gx, y: gy };

    if (battlementTargets && battlementTargets.length > 0) {
      assignedGoal = battlementTargets[i % battlementTargets.length];
    } else if (!goalIsElevated && targets.length > 1) {
      for (let k = 0; k < FORMATION_OFFSETS.length; k++) {
        const [ox, oy] = FORMATION_OFFSETS[k];
        const cx = gx + ox;
        const cy = gy + oy;
        const key = `${cx},${cy}`;
        if (usedTiles.has(key)) continue;
        if (isTileWalkable(state, cx, cy) || isTileStairs(state, cx, cy)) {
          assignedGoal = { x: cx, y: cy };
          usedTiles.add(key);
          break;
        }
      }
    }

    unit.targetUnitId = null;
    unit.targetBuildingId = null;
    unit.preferElevated = preferElevated;

    const ux = Math.round(unit.x);
    const uy = Math.round(unit.y);

    if (ux === assignedGoal.x && uy === assignedGoal.y) {
      unit.moveTarget = assignedGoal;
      unit.path = [];
      unit.pathIndex = 0;
      unit.state = 'idle';
      commanded++;
      continue;
    }

    const path = findUnitPath(state, unit, assignedGoal, undefined, preferElevated);
    if (path.length > 0) {
      unit.path = path;
      unit.pathIndex = 0;
      unit.moveTarget = assignedGoal;
      unit.state = 'moving';
      commanded++;
    } else if (assignedGoal.x !== gx || assignedGoal.y !== gy) {
      // Fallback to primary goal if offset was unreachable
      const fallbackPath = findUnitPath(state, unit, { x: gx, y: gy }, undefined, preferElevated);
      if (fallbackPath.length > 0) {
        unit.path = fallbackPath;
        unit.pathIndex = 0;
        unit.moveTarget = { x: gx, y: gy };
        unit.state = 'moving';
        commanded++;
      }
    }
  }

  if (
    commanded === 0 &&
    goalIsElevated &&
    !isTileWalkable(state, gx, gy) &&
    targets.some((u) => u.wallHeight === 0)
  ) {
    pushScribeAlert(
      state,
      'warn',
      'Attach Stone Stairs or a Gatehouse so troops can climb onto walls!',
    );
  }

  return commanded;
}

/**
 * Commands player units to engage a specific enemy unit.
 */
export function commandUnitsAttack(
  state: SimState,
  unitIds: number[],
  targetUnitId: number,
): number {
  const target = state.units.find(
    (u) => u.id === targetUnitId && u.state !== 'dead' && u.hp > 0,
  );
  if (!target) return 0;

  const idSet = new Set(unitIds);
  let commanded = 0;

  for (let i = 0; i < state.units.length; i++) {
    const unit = state.units[i];
    if (!idSet.has(unit.id)) continue;
    if (unit.faction !== 'player' || unit.state === 'dead' || unit.hp <= 0) continue;
    if (unit.faction === target.faction || unit.id === target.id) continue;

    unit.targetUnitId = target.id;
    unit.targetBuildingId = null;
    unit.moveTarget = null;

    const dist = Math.hypot(target.x - unit.x, target.y - unit.y);
    const effectiveRange = getEffectiveAttackRange(unit);
    const def = UNIT_DEFS[unit.type];

    if (dist <= effectiveRange && (def.isRanged || unit.wallHeight === target.wallHeight)) {
      unit.path = [];
      unit.pathIndex = 0;
      unit.state = 'attacking';
    } else {
      const path = findUnitPath(state, unit, {
        x: Math.round(target.x),
        y: Math.round(target.y),
      });
      unit.path = path;
      unit.pathIndex = 0;
      unit.state = path.length > 0 ? 'moving' : 'attacking';
    }

    commanded++;
  }

  return commanded;
}

/**
 * Deals structural damage to a building. Non-Keep structures collapse when HP hits 0,
 * leaving passable rubble, releasing workers, grounding garrisoned troops with fall damage,
 * firing breach alerts/audio, and immediately clearing enemy paths so invaders swarm through the breach.
 * Returns `true` if the building collapsed.
 */
export function damageBuilding(state: SimState, building: Building, damage: number): boolean {
  if (!Number.isFinite(damage) || damage <= 0 || building.hp <= 0) {
    return false;
  }

  const center = getBuildingCenter(building);

  if (building.type === 'keep') {
    // The Stone Keep itself cannot collapse; defeat occurs if The Lord falls.
    building.hp = Math.max(KEEP_MIN_HP, building.hp - damage);
  } else {
    building.hp = Math.max(0, building.hp - damage);
  }

  emitCombatEffect(state, 'hit_spark', center.x, center.y, 0.35);
  emitCombatEffect(state, 'stonechips', center.x, center.y, 0.6);

  if (building.hp > 0 && building.hp <= building.maxHp * 0.45) {
    emitCombatEffect(state, 'fire_flame', center.x, center.y, 0.75);
    emitCombatEffect(state, 'smoke', center.x, center.y, 1.0);
  }

  if (building.hp > 0) {
    return false;
  }

  // Building collapsed! Remove from state.buildings.
  const bIdx = state.buildings.findIndex((b) => b.id === building.id);
  if (bIdx !== -1) {
    state.buildings.splice(bIdx, 1);
  }

  // Release any assigned workers cleanly back to the campfire.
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

  // Recompute housing capacity and popularity metrics.
  state.housingCap = computeHousingCap(state.buildings);
  if (state.popularity) {
    refreshPopularityMetrics(state);
  }

  // Leave passable rubble patches across the collapsed building footprint, remembering the blueprint.
  if (state.rubble) {
    const collapsedBlueprint: CollapsedBlueprint = {
      type: building.type,
      originX: building.x,
      originY: building.y,
      width: building.width,
      height: building.height,
      orientation: building.orientation,
    };
    for (let ty = building.y; ty < building.y + building.height; ty++) {
      for (let tx = building.x; tx < building.x + building.width; tx++) {
        const existing = state.rubble.find((r) => r.x === tx && r.y === ty);
        if (existing) {
          existing.collapsedBuilding = { ...collapsedBlueprint };
        } else {
          state.rubble.push({
            x: tx,
            y: ty,
            variant: ((tx * 7 + ty * 13 + building.id) >>> 0) % 4,
            collapsedBuilding: { ...collapsedBlueprint },
          });
        }
      }
    }
  }

  // Ground any units standing on the collapsed footprint and apply fall damage.
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.hp <= 0 || u.state === 'dead') continue;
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
      applyDamageToUnit(state, u, COLLAPSE_FALL_DAMAGE, true);
    }
  }

  emitCombatEffect(state, 'rubble_collapse', center.x, center.y, 1.2);
  emitCombatEffect(state, 'dust', center.x, center.y, 0.95);
  emitAudioEvent(state, 'wall_collapse');

  if (isFortificationType(building.type)) {
    if (state.siege) {
      state.siege.wallsBreached += 1;
    }
    pushScribeAlert(state, 'danger', 'A fortification has been breached, My Lord!');
    emitAudioEvent(state, 'voice_wall_breached');
  }

  // Dynamic Breach Re-Pathfinding: clear paths & siege targets on all live enemies so they
  // immediately re-evaluate and rush through the newly opened breach toward The Lord.
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.faction === 'enemy' && u.hp > 0 && u.state !== 'dead') {
      u.path = [];
      u.pathIndex = 0;
      u.targetBuildingId = null;
    }
  }

  return true;
}

function updateUnitWallHeightOnTileChange(
  state: SimState,
  unit: Unit,
  prevTx: number,
  prevTy: number,
  newTx: number,
  newTy: number,
): void {
  if (unit.faction !== 'player') {
    unit.wallHeight = 0;
    return;
  }

  const tileHeight = getTileWallHeight(state, newTx, newTy);
  if (tileHeight <= 0) {
    unit.wallHeight = 0;
    return;
  }

  const building = getBuildingAt(state, newTx, newTy);
  if (!building) {
    unit.wallHeight = 0;
    return;
  }

  if (
    building.type === 'stone_wall' ||
    building.type === 'square_tower' ||
    building.type === 'great_tower' ||
    (building.type === 'gatehouse' && building.gateOpen === false)
  ) {
    unit.wallHeight = tileHeight;
    return;
  }

  // Open gatehouse tile: stay on battlements if entering from walls or stairs,
  // or if climbing internal turret stairs toward an elevated wall/tower/garrison target;
  // stay on ground (0) if passing through the open gateway archway.
  if (building.type === 'gatehouse') {
    const nextWp = unit.path[unit.pathIndex];
    const nextIsElevatedOnly =
      nextWp !== undefined &&
      isTileElevatedWalkable(state, nextWp.x, nextWp.y) &&
      !isTileWalkable(state, nextWp.x, nextWp.y);
    const garrisoningHere =
      unit.pathIndex >= unit.path.length && unit.preferElevated === true;
    if (
      unit.wallHeight > 0 ||
      isTileStairs(state, prevTx, prevTy) ||
      nextIsElevatedOnly ||
      garrisoningHere
    ) {
      unit.wallHeight = tileHeight;
    } else {
      unit.wallHeight = 0;
    }
  }
}

function isWaypointStillValidForUnit(state: SimState, unit: Unit, wp: TileCoord): boolean {
  if (unit.faction === 'enemy') {
    return isTileWalkable(state, wp.x, wp.y);
  }
  return (
    isTileWalkable(state, wp.x, wp.y) ||
    isTileStairs(state, wp.x, wp.y) ||
    isTileElevatedWalkable(state, wp.x, wp.y)
  );
}

/**
 * Moves a unit smoothly along `unit.path`.
 * Returns true if the unit reached the end of its path (or had no path left).
 */
function advanceUnitMovement(
  state: SimState,
  unit: Unit,
  moveSpeed: number,
  dt: number,
): boolean {
  unit.animTimer += dt;

  if (unit.pathIndex >= unit.path.length) {
    return true;
  }

  // Check obstruction (e.g. Gatehouse was closed mid-march)
  const upcoming = unit.path[unit.pathIndex];
  if (!isWaypointStillValidForUnit(state, unit, upcoming)) {
    unit.path = [];
    unit.pathIndex = 0;
    return true;
  }

  let remaining = moveSpeed * dt;

  while (remaining > 0 && unit.pathIndex < unit.path.length) {
    const wp = unit.path[unit.pathIndex];
    if (!isWaypointStillValidForUnit(state, unit, wp)) {
      unit.path = [];
      unit.pathIndex = 0;
      return true;
    }

    const dx = wp.x - unit.x;
    const dy = wp.y - unit.y;
    const dist = Math.hypot(dx, dy);

    const prevTx = Math.round(unit.x);
    const prevTy = Math.round(unit.y);

    if (dist <= 1e-6) {
      unit.x = wp.x;
      unit.y = wp.y;
      unit.pathIndex++;
      updateUnitWallHeightOnTileChange(state, unit, prevTx, prevTy, wp.x, wp.y);
      continue;
    }

    unit.direction = deltaToDirection8(dx, dy);

    if (dist <= remaining) {
      unit.x = wp.x;
      unit.y = wp.y;
      remaining -= dist;
      unit.pathIndex++;
    } else {
      unit.x += (dx / dist) * remaining;
      unit.y += (dy / dist) * remaining;
      remaining = 0;
    }

    const newTx = Math.round(unit.x);
    const newTy = Math.round(unit.y);
    if (newTx !== prevTx || newTy !== prevTy) {
      updateUnitWallHeightOnTileChange(state, unit, prevTx, prevTy, newTx, newTy);
    }
  }

  return unit.pathIndex >= unit.path.length;
}

function applyDamageToUnit(
  state: SimState,
  target: Unit,
  rawDamage: number,
  emitBlood: boolean,
): void {
  if (target.hp <= 0 || target.state === 'dead') return;

  const { incomingDamageMultiplier } = getUnitElevationBonus(target.wallHeight);
  const finalDamage = Math.max(1, Math.round(rawDamage * incomingDamageMultiplier));

  target.hp -= finalDamage;
  emitCombatEffect(state, 'hit_spark', target.x, target.y, 0.35);
  if (emitBlood) {
    emitCombatEffect(state, 'blood_hit', target.x, target.y, 0.45);
  }

  if (target.hp <= 0) {
    target.hp = 0;
    target.state = 'dead';
    target.selected = false;
    if (target.faction === 'enemy' && state.siege) {
      state.siege.totalEnemiesKilled += 1;
    }
  }
}

function findNearestEnemy(
  state: SimState,
  unit: Unit,
  maxRadius: number,
  requireSameWallHeight: boolean,
): Unit | null {
  let best: Unit | null = null;
  let bestDistSq = maxRadius * maxRadius;

  for (let i = 0; i < state.units.length; i++) {
    const other = state.units[i];
    if (other.faction === unit.faction) continue;
    if (other.hp <= 0 || other.state === 'dead') continue;
    if (requireSameWallHeight && other.wallHeight !== unit.wallHeight) continue;

    const dx = other.x - unit.x;
    const dy = other.y - unit.y;
    const distSq = dx * dx + dy * dy;

    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      best = other;
    }
  }

  return best;
}

function findPlayerLordOrNearestDefender(state: SimState, unit: Unit): Unit | null {
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.faction === 'player' && u.type === 'lord' && u.hp > 0 && u.state !== 'dead') {
      return u;
    }
  }

  return findNearestEnemy(state, unit, 999, false);
}

function getFortificationPriorityPenalty(
  unitType: UnitType,
  buildingType: BuildingType,
): number {
  if (unitType === 'battering_ram') {
    if (buildingType === 'gatehouse') return 0;
    if (buildingType === 'stone_wall') return 2.5;
    if (buildingType === 'square_tower' || buildingType === 'great_tower') return 4.5;
    return 7.5;
  }
  if (unitType === 'catapult') {
    if (buildingType === 'square_tower' || buildingType === 'great_tower') return 0;
    if (buildingType === 'gatehouse') return 2.0;
    if (buildingType === 'stone_wall') return 4.0;
    return 7.5;
  }
  // Infantry breaching blocked perimeter: prefer Gatehouse & Stone Wall closest to attacker.
  if (buildingType === 'gatehouse') return 0;
  if (buildingType === 'stone_wall') return 1.5;
  if (buildingType === 'square_tower' || buildingType === 'great_tower') return 4.0;
  return 6.5;
}

function findFortificationTarget(
  state: SimState,
  unit: Unit,
  requireReachableAccess: boolean,
): { building: Building; path: TileCoord[] } | null {
  const candidates: Array<{ building: Building; score: number }> = [];

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (!isFortificationType(b.type) || b.hp <= 0) continue;
    const dist = distanceToBuilding(unit.x, unit.y, b);
    const penalty = getFortificationPriorityPenalty(unit.type, b.type);
    candidates.push({ building: b, score: dist + penalty });
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (Math.abs(a.score - b.score) > 1e-6) return a.score - b.score;
    return a.building.id - b.building.id;
  });

  if (!requireReachableAccess) {
    return { building: candidates[0].building, path: [] };
  }

  const effectiveRange = Math.max(1.5, getEffectiveAttackRange(unit));
  const checkLimit = Math.min(candidates.length, 16);
  const ux = Math.round(unit.x);
  const uy = Math.round(unit.y);

  for (let i = 0; i < checkLimit; i++) {
    const b = candidates[i].building;
    if (distanceToBuilding(unit.x, unit.y, b) <= effectiveRange) {
      return { building: b, path: [] };
    }
    const access = findBuildingAccessTile(state, b, unit.x, unit.y);
    if (!access) continue;
    if (access.x === ux && access.y === uy) {
      return { building: b, path: [] };
    }
    const path = findUnitPath(state, unit, access);
    if (path.length > 0) {
      return { building: b, path };
    }
  }

  return null;
}

function fireBoulderProjectile(
  state: SimState,
  unit: Unit,
  targetX: number,
  targetY: number,
  targetZ: number,
  targetUnitId: number | null,
  targetBuildingId: number | null,
  damage: number,
): void {
  const dist = Math.hypot(targetX - unit.x, targetY - unit.y);
  const startZ = 0.65;
  state.projectiles.push({
    id: state.nextEntityId++,
    kind: 'boulder',
    faction: unit.faction,
    sourceUnitId: unit.id,
    targetUnitId,
    targetBuildingId,
    startX: unit.x,
    startY: unit.y,
    startZ,
    targetX,
    targetY,
    targetZ,
    x: unit.x,
    y: unit.y,
    z: startZ,
    progress: 0,
    duration: Math.max(0.55, dist / 9),
    arcHeight: 2.2 + dist * 0.22,
    damage,
  });
  emitAudioEvent(state, 'catapult_launch');
}

function updateProjectiles(state: SimState, dt: number): void {
  const unitById = new Map<number, Unit>();
  for (let i = 0; i < state.units.length; i++) {
    unitById.set(state.units[i].id, state.units[i]);
  }

  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const proj = state.projectiles[i];

    // Gently track live unit target for arrows so they reliably strike moving skirmishers.
    const liveTarget =
      proj.targetUnitId !== null ? unitById.get(proj.targetUnitId) ?? null : null;
    if (
      (proj.kind === 'arrow' || proj.kind === 'bolt') &&
      liveTarget &&
      liveTarget.hp > 0 &&
      liveTarget.state !== 'dead'
    ) {
      proj.targetX = liveTarget.x;
      proj.targetY = liveTarget.y;
      proj.targetZ = liveTarget.wallHeight * 0.85 + 0.25;
    }

    proj.progress += dt / Math.max(0.05, proj.duration);
    const t = Math.min(1, proj.progress);

    proj.x = proj.startX + (proj.targetX - proj.startX) * t;
    proj.y = proj.startY + (proj.targetY - proj.startY) * t;
    const linearZ = proj.startZ + (proj.targetZ - proj.startZ) * t;
    proj.z = linearZ + 4 * proj.arcHeight * t * (1 - t);

    if (proj.progress >= 1) {
      if (proj.kind === 'boulder') {
        emitCombatEffect(state, 'boulder_impact', proj.targetX, proj.targetY, 0.85);
        emitCombatEffect(state, 'stonechips', proj.targetX, proj.targetY, 0.7);

        if (proj.targetBuildingId !== null) {
          const b = state.buildings.find((bld) => bld.id === proj.targetBuildingId);
          if (b && b.hp > 0) {
            damageBuilding(state, b, proj.damage);
          }
        }

        // Splash damage to opposing units within 1.5 tiles of boulder impact.
        const splashDamage = Math.max(1, Math.round(proj.damage * 0.45));
        const splashRadiusSq = CATAPULT_SPLASH_RADIUS * CATAPULT_SPLASH_RADIUS;
        for (let j = 0; j < state.units.length; j++) {
          const u = state.units[j];
          if (u.faction === proj.faction || u.hp <= 0 || u.state === 'dead') continue;
          const dx = u.x - proj.targetX;
          const dy = u.y - proj.targetY;
          if (dx * dx + dy * dy <= splashRadiusSq) {
            applyDamageToUnit(state, u, splashDamage, true);
          }
        }
      } else {
        if (liveTarget && liveTarget.hp > 0 && liveTarget.state !== 'dead') {
          applyDamageToUnit(state, liveTarget, proj.damage, true);
        } else if (proj.targetBuildingId !== null) {
          const b = state.buildings.find((bld) => bld.id === proj.targetBuildingId);
          if (b && b.hp > 0) {
            damageBuilding(state, b, proj.damage);
          }
        }

        emitCombatEffect(state, 'arrow_stick', proj.targetX, proj.targetY, 1.1);
        if (proj.isFlaming) {
          emitCombatEffect(state, 'fire_flame', proj.targetX, proj.targetY, 0.7);
        }
      }

      state.projectiles.splice(i, 1);
    }
  }
}

function stepAttackBuilding(
  state: SimState,
  unit: Unit,
  building: Building,
  dt: number,
): void {
  const def = UNIT_DEFS[unit.type];
  const effectiveRange =
    unit.type === 'battering_ram' || def.isRanged
      ? getEffectiveAttackRange(unit)
      : Math.max(1.5, def.attackRange);
  const distToBld = distanceToBuilding(unit.x, unit.y, building);
  const center = getBuildingCenter(building);

  if (distToBld <= effectiveRange) {
    unit.state = 'attacking';
    unit.path = [];
    unit.pathIndex = 0;
    unit.direction = deltaToDirection8(center.x - unit.x, center.y - unit.y);
    unit.animTimer += dt;

    if (unit.attackTimer <= 0) {
      unit.attackTimer = def.attackCooldown;
      unit.attackAnimTimer = unit.type === 'battering_ram' || unit.type === 'catapult' ? 0.45 : 0.35;

      if (unit.type === 'catapult') {
        fireBoulderProjectile(
          state,
          unit,
          center.x,
          center.y,
          (building.wallHeight ?? 1) * 0.6 + 0.2,
          null,
          building.id,
          def.attackDamage,
        );
      } else if (unit.type === 'battering_ram') {
        emitAudioEvent(state, 'ram_thud');
        damageBuilding(state, building, def.attackDamage);
      } else if (def.isRanged) {
        const startZ = unit.wallHeight * 0.85 + 0.35;
        const dist = Math.hypot(center.x - unit.x, center.y - unit.y);
        const isBolt = unit.type === 'crossbowman';
        const isFlaming = unit.type === 'archer' && isNearBrazier(state, unit.x, unit.y);
        state.projectiles.push({
          id: state.nextEntityId++,
          kind: isBolt ? 'bolt' : 'arrow',
          faction: unit.faction,
          sourceUnitId: unit.id,
          targetUnitId: null,
          targetBuildingId: building.id,
          startX: unit.x,
          startY: unit.y,
          startZ,
          targetX: center.x,
          targetY: center.y,
          targetZ: (building.wallHeight ?? 1) * 0.6 + 0.2,
          x: unit.x,
          y: unit.y,
          z: startZ,
          progress: 0,
          duration: isBolt ? Math.max(0.16, dist / 20) : Math.max(0.22, dist / 14),
          arcHeight: isBolt ? 0.45 + dist * 0.06 : 1.4 + dist * 0.16,
          damage: def.attackDamage + (isFlaming ? FLAMING_ARROW_BONUS : 0),
          ...(isFlaming ? { isFlaming: true } : {}),
        });
        emitAudioEvent(state, 'bow_twang');
      } else {
        emitAudioEvent(state, 'sword_clash');
        damageBuilding(state, building, def.attackDamage);
      }
    }
    return;
  }

  // March toward the target building until within attack range.
  if (unit.pathIndex >= unit.path.length) {
    const access =
      findBuildingAccessTile(state, building, unit.x, unit.y) ??
      findNearestWalkableTile(state, center.x, center.y, 6);
    if (access) {
      unit.path = findUnitPath(state, unit, access);
      unit.pathIndex = 0;
    }
  }

  if (unit.pathIndex < unit.path.length) {
    unit.state = 'moving';
    advanceUnitMovement(state, unit, def.moveSpeed, dt);
  } else {
    unit.targetBuildingId = null;
    unit.state = 'idle';
    unit.animTimer += dt;
  }
}

function emitDamagedBuildingFires(state: SimState): void {
  if (state.tick % 12 !== 0) {
    return;
  }

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (b.hp <= 0 || b.hp >= b.maxHp * 0.45) continue;

    const center = getBuildingCenter(b);
    const jitterX = (((state.tick + b.id * 3) % 5) - 2) * 0.12;
    const jitterY = (((state.tick + b.id * 7) % 5) - 2) * 0.12;
    emitCombatEffect(state, 'fire_flame', center.x + jitterX, center.y + jitterY, 0.85);
    if (state.tick % 24 === 0) {
      emitCombatEffect(state, 'smoke', center.x, center.y, 1.3);
    }
  }
}

/**
 * Authentic Stronghold (2001) automatic Gatehouse portcullis control:
 * - Slams an open, non-manually-locked Gatehouse shut when any live enemy unit enters
 *   `GATE_AUTO_CLOSE_RADIUS` (7.5 tiles), emitting `'gate_clang'`, `'gate_dust'`,
 *   a Scribe warning alert, and clearing enemy paths so invaders immediately react.
 * - Raises an auto-closed Gatehouse back open once all live enemies are beyond
 *   `GATE_AUTO_OPEN_RADIUS` (9.5 tiles) or defeated, using hysteresis to prevent chattering.
 */
export function tickGatehouseProximity(state: SimState): void {
  let anyGateSlammed = false;

  for (let i = 0; i < state.buildings.length; i++) {
    const building = state.buildings[i];
    if (building.type !== 'gatehouse' || building.hp <= 0 || building.gateManualLock) {
      continue;
    }

    const cx = building.x + building.width / 2;
    const cy = building.y + building.height / 2;

    let minEnemyDist = Number.POSITIVE_INFINITY;
    for (let uIdx = 0; uIdx < state.units.length; uIdx++) {
      const u = state.units[uIdx];
      if (u.faction !== 'enemy' || u.hp <= 0 || u.state === 'dead') {
        continue;
      }
      const dist = Math.hypot(u.x - cx, u.y - cy);
      if (dist < minEnemyDist) {
        minEnemyDist = dist;
      }
    }

    if (minEnemyDist <= GATE_AUTO_CLOSE_RADIUS && building.gateOpen !== false) {
      building.gateOpen = false;
      building.gateAutoClosed = true;
      anyGateSlammed = true;

      const fxCenter = getBuildingCenter(building);
      emitAudioEvent(state, 'gate_clang');
      emitAudioEvent(state, 'voice_gate_closing');
      emitCombatEffect(state, 'gate_dust', fxCenter.x, fxCenter.y, 0.75);
      pushScribeAlert(state, 'warn', 'Closing the gatehouse — enemies are near, My Lord!');
    } else if (
      minEnemyDist > GATE_AUTO_OPEN_RADIUS &&
      building.gateAutoClosed === true &&
      building.gateOpen === false
    ) {
      building.gateOpen = true;
      building.gateAutoClosed = false;

      const fxCenter = getBuildingCenter(building);
      emitAudioEvent(state, 'gate_clang');
      emitCombatEffect(state, 'gate_dust', fxCenter.x, fxCenter.y, 0.75);
    }
  }

  // Clear enemy paths immediately when a gatehouse slams shut so invaders react to the sealed portcullis
  if (anyGateSlammed) {
    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.faction === 'enemy' && u.hp > 0 && u.state !== 'dead' && u.path.length > 0) {
        u.path = [];
        u.pathIndex = 0;
      }
    }
  }
}

const HUNTER_ARROW_RANGE = 6.5;
const HUNTER_ARROW_DAMAGE = 8;
const HUNTER_ARROW_COOLDOWN = 1.7;
const PEASANT_MELEE_RANGE = 1.65;
const PEASANT_MELEE_COOLDOWN = 1.4;
const ARMED_WORKER_ROLES = new Set(['woodcutter', 'mason', 'blacksmith']);

/**
 * Allows bow-armed Hunters to loose parabolic arrows at nearby enemies and
 * workers/peasants to defend themselves in close-quarters melee against raiders.
 */
export function tickPeasantDefense(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  const enemies = state.units.filter(
    (u) => u.faction === 'enemy' && u.hp > 0 && u.state !== 'dead',
  );

  for (let i = 0; i < state.peasants.length; i++) {
    const peasant = state.peasants[i];
    if (peasant.attackTimer && peasant.attackTimer > 0) {
      peasant.attackTimer = Math.max(0, peasant.attackTimer - dt);
    }

    if (enemies.length === 0 || (peasant.attackTimer ?? 0) > 0) {
      continue;
    }

    if (peasant.role === 'hunter') {
      let nearest: Unit | null = null;
      let bestDistSq = HUNTER_ARROW_RANGE * HUNTER_ARROW_RANGE;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (e.hp <= 0 || e.state === 'dead') continue;
        const dx = e.x - peasant.x;
        const dy = e.y - peasant.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          nearest = e;
        }
      }

      if (nearest) {
        peasant.attackTimer = HUNTER_ARROW_COOLDOWN;
        peasant.direction = deltaToDirection8(nearest.x - peasant.x, nearest.y - peasant.y);
        const dist = Math.sqrt(bestDistSq);
        const startZ = 0.35;
        const targetZ = nearest.wallHeight * 0.85 + 0.25;
        state.projectiles.push({
          id: state.nextEntityId++,
          kind: 'arrow',
          faction: 'player',
          sourceUnitId: peasant.id,
          targetUnitId: nearest.id,
          targetBuildingId: null,
          startX: peasant.x,
          startY: peasant.y,
          startZ,
          targetX: nearest.x,
          targetY: nearest.y,
          targetZ,
          x: peasant.x,
          y: peasant.y,
          z: startZ,
          progress: 0,
          duration: Math.max(0.22, dist / 14),
          arcHeight: 1.4 + dist * 0.16,
          damage: HUNTER_ARROW_DAMAGE,
        });
        emitAudioEvent(state, 'bow_twang');
      }
      continue;
    }

    // Armed workers & peasants fight back in melee if an enemy gets within 1.65 tiles
    let nearestMelee: Unit | null = null;
    let bestMeleeDistSq = PEASANT_MELEE_RANGE * PEASANT_MELEE_RANGE;
    for (let j = 0; j < enemies.length; j++) {
      const e = enemies[j];
      if (e.hp <= 0 || e.state === 'dead') continue;
      const dx = e.x - peasant.x;
      const dy = e.y - peasant.y;
      const distSq = dx * dx + dy * dy;
      if (distSq <= bestMeleeDistSq) {
        bestMeleeDistSq = distSq;
        nearestMelee = e;
      }
    }

    if (nearestMelee) {
      peasant.attackTimer = PEASANT_MELEE_COOLDOWN;
      peasant.direction = deltaToDirection8(
        nearestMelee.x - peasant.x,
        nearestMelee.y - peasant.y,
      );
      const damage = ARMED_WORKER_ROLES.has(peasant.role) ? 7 : 4;
      emitAudioEvent(state, peasant.role === 'woodcutter' ? 'wood_chop' : 'sword_clash');
      applyDamageToUnit(state, nearestMelee, damage, true);
    }
  }
}

/**
 * Triggers concealed Spike Traps (`kill_pit`) when live enemy units step onto them,
 * dealing 45 piercing damage per charge (3 charges total; safe for friendly units).
 */
function tickSpikeTraps(state: SimState, dt: number): void {
  for (let i = 0; i < state.units.length; i++) {
    const unit = state.units[i];
    if (unit.faction !== 'enemy' || unit.hp <= 0 || unit.state === 'dead') {
      continue;
    }

    if ((unit.trapCooldown ?? 0) > 0) {
      unit.trapCooldown = Math.max(0, (unit.trapCooldown ?? 0) - dt);
    }
    if ((unit.trapCooldown ?? 0) > 0) {
      continue;
    }

    const tx = Math.round(unit.x);
    const ty = Math.round(unit.y);

    for (let bIdx = state.buildings.length - 1; bIdx >= 0; bIdx--) {
      const b = state.buildings[bIdx];
      if (b.type !== 'kill_pit' || b.hp <= 0 || (b.trapCharges ?? 0) <= 0) {
        continue;
      }
      if (tx >= b.x && tx < b.x + b.width && ty >= b.y && ty < b.y + b.height) {
        unit.trapCooldown = SPIKE_TRAP_COOLDOWN;
        b.trapCharges = (b.trapCharges ?? 0) - 1;
        applyDamageToUnit(state, unit, SPIKE_TRAP_DAMAGE, true);
        emitAudioEvent(state, 'sword_clash');
        if (b.trapCharges <= 0) {
          state.buildings.splice(bIdx, 1);
        }
        break;
      }
    }
  }
}

/**
 * Advances unit movement, elevation transitions, siege AI, structural breaching,
 * melee/ranged/boulder combat, and death cleanup by one fixed step `dt`.
 */
export function tickCombat(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  // 0. Automatic Stronghold Gatehouse proximity slam/reopen check
  tickGatehouseProximity(state);

  // 1. Advance airborne projectiles and resolve arrow/boulder impacts
  updateProjectiles(state, dt);

  // Build quick unit & building lookup maps
  const unitById = new Map<number, Unit>();
  for (let i = 0; i < state.units.length; i++) {
    unitById.set(state.units[i].id, state.units[i]);
  }
  const buildingById = new Map<number, Building>();
  for (let i = 0; i < state.buildings.length; i++) {
    buildingById.set(state.buildings[i].id, state.buildings[i]);
  }

  // 2. Update every live unit
  for (let i = 0; i < state.units.length; i++) {
    const unit = state.units[i];
    if (unit.hp <= 0 || unit.state === 'dead') {
      continue;
    }

    if (unit.attackTimer > 0) {
      unit.attackTimer = Math.max(0, unit.attackTimer - dt);
    }
    if (unit.attackAnimTimer > 0) {
      unit.attackAnimTimer = Math.max(0, unit.attackAnimTimer - dt);
    }

    const def = UNIT_DEFS[unit.type];
    const effectiveRange = getEffectiveAttackRange(unit);

    // Explicit move order takes priority until unit reaches destination
    if (unit.moveTarget !== null && unit.targetUnitId === null) {
      const arrived = advanceUnitMovement(state, unit, def.moveSpeed, dt);
      if (arrived) {
        unit.moveTarget = null;
        unit.path = [];
        unit.pathIndex = 0;
        unit.state = 'idle';
      } else {
        unit.state = 'moving';
      }
      continue;
    }

    // 2a. Siege Engines (Battering Ram & Catapult) prioritize standing fortifications first
    if (unit.faction === 'enemy' && (unit.type === 'battering_ram' || unit.type === 'catapult')) {
      let targetBuilding =
        unit.targetBuildingId !== null ? buildingById.get(unit.targetBuildingId) ?? null : null;
      if (targetBuilding && targetBuilding.hp <= 0) {
        targetBuilding = null;
        unit.targetBuildingId = null;
      }

      if (!targetBuilding) {
        const fortTarget = findFortificationTarget(
          state,
          unit,
          unit.type === 'battering_ram',
        );
        if (fortTarget) {
          targetBuilding = fortTarget.building;
          unit.targetBuildingId = fortTarget.building.id;
          unit.targetUnitId = null;
          if (fortTarget.path.length > 0) {
            unit.path = fortTarget.path;
            unit.pathIndex = 0;
          }
        }
      }

      if (targetBuilding) {
        stepAttackBuilding(state, unit, targetBuilding, dt);
        continue;
      }
    }

    // 2b. Validate current combat unit target
    let target =
      unit.targetUnitId !== null ? unitById.get(unit.targetUnitId) ?? null : null;
    if (target && (target.hp <= 0 || target.state === 'dead')) {
      target = null;
      unit.targetUnitId = null;
      unit.path = [];
      unit.pathIndex = 0;
      unit.state = 'idle';
    }

    // Auto-acquire nearest hostile unit when idle (or when enemy infantry spots nearby player troops)
    if (!target) {
      if (unit.wallHeight > 0) {
        // Elevated garrison holds its wall/tower position and only engages enemies in range
        target = findNearestEnemy(state, unit, effectiveRange, !def.isRanged);
      } else {
        const searchRadius = Math.max(effectiveRange, AGGRO_RANGE);
        target = findNearestEnemy(
          state,
          unit,
          searchRadius,
          !def.isRanged && unit.faction === 'enemy',
        );
      }
      if (target) {
        // If enemy infantry was marching on a wall and a reachable player defender is right here,
        // engage the defender unless blocked behind walls.
        unit.targetUnitId = target.id;
      }
    }

    // 2c. Enemy infantry already committed to breaching a blocking fortification
    if (unit.faction === 'enemy' && unit.targetBuildingId !== null) {
      const targetBuilding = buildingById.get(unit.targetBuildingId) ?? null;
      if (!targetBuilding || targetBuilding.hp <= 0) {
        unit.targetBuildingId = null;
        unit.path = [];
        unit.pathIndex = 0;
      } else {
        // If a nearby defender is immediately within attack range, fight the defender!
        const closeTarget =
          target &&
          Math.hypot(target.x - unit.x, target.y - unit.y) <= effectiveRange &&
          (def.isRanged || unit.wallHeight === target.wallHeight);
        if (!closeTarget) {
          // Periodically check if a gate opened so infantry can rush straight to The Lord.
          let pathOpened = false;
          if (state.tick % 20 === 0) {
            const lord = findPlayerLordOrNearestDefender(state, unit);
            if (lord) {
              const directPath = findUnitPath(state, unit, {
                x: Math.round(lord.x),
                y: Math.round(lord.y),
              });
              if (directPath.length > 0) {
                unit.targetBuildingId = null;
                unit.targetUnitId = lord.id;
                unit.path = directPath;
                unit.pathIndex = 0;
                target = lord;
                pathOpened = true;
              }
            }
          }

          if (!pathOpened) {
            unit.targetUnitId = null;
            stepAttackBuilding(state, unit, targetBuilding, dt);
            continue;
          }
        } else {
          unit.targetBuildingId = null;
        }
      }
    }

    // 2d. Enemy units with no nearby target advance toward The Lord (or breach sealed walls!)
    if (!target && unit.faction === 'enemy') {
      const primaryTarget = findPlayerLordOrNearestDefender(state, unit);
      if (primaryTarget) {
        target = primaryTarget;
        unit.targetUnitId = primaryTarget.id;
      }
    }

    if (!target) {
      unit.state = 'idle';
      unit.animTimer += dt;
      continue;
    }

    const dist = Math.hypot(target.x - unit.x, target.y - unit.y);
    const canStrikeElevation = def.isRanged || unit.wallHeight === target.wallHeight;

    if (dist <= effectiveRange && canStrikeElevation) {
      unit.state = 'attacking';
      unit.path = [];
      unit.pathIndex = 0;
      unit.direction = deltaToDirection8(target.x - unit.x, target.y - unit.y);
      unit.animTimer += dt;

      if (unit.attackTimer <= 0) {
        unit.attackTimer = def.attackCooldown;
        unit.attackAnimTimer = unit.type === 'battering_ram' || unit.type === 'catapult' ? 0.45 : 0.35;

        if (unit.type === 'catapult') {
          fireBoulderProjectile(
            state,
            unit,
            target.x,
            target.y,
            target.wallHeight * 0.85 + 0.25,
            target.id,
            null,
            def.attackDamage,
          );
        } else if (def.isRanged) {
          const startZ = unit.wallHeight * 0.85 + 0.35;
          const targetZ = target.wallHeight * 0.85 + 0.25;
          const isBolt = unit.type === 'crossbowman';
          const isFlaming = unit.type === 'archer' && isNearBrazier(state, unit.x, unit.y);
          const isSiegeTarget = target.type === 'battering_ram' || target.type === 'catapult';
          const flameBonus = isFlaming
            ? isSiegeTarget
              ? FLAMING_ARROW_SIEGE_BONUS
              : FLAMING_ARROW_BONUS
            : 0;
          state.projectiles.push({
            id: state.nextEntityId++,
            kind: isBolt ? 'bolt' : 'arrow',
            faction: unit.faction,
            sourceUnitId: unit.id,
            targetUnitId: target.id,
            targetBuildingId: null,
            startX: unit.x,
            startY: unit.y,
            startZ,
            targetX: target.x,
            targetY: target.y,
            targetZ,
            x: unit.x,
            y: unit.y,
            z: startZ,
            progress: 0,
            duration: isBolt ? Math.max(0.16, dist / 20) : Math.max(0.22, dist / 14),
            arcHeight: isBolt ? 0.45 + dist * 0.06 : 1.4 + dist * 0.16,
            damage: def.attackDamage + flameBonus,
            ...(isFlaming ? { isFlaming: true } : {}),
          });
          emitAudioEvent(state, 'bow_twang');
        } else if (unit.type === 'battering_ram') {
          emitAudioEvent(state, 'ram_thud');
          applyDamageToUnit(state, target, RAM_UNIT_DAMAGE, false);
        } else {
          emitAudioEvent(state, 'sword_clash');
          applyDamageToUnit(state, target, def.attackDamage, false);
        }
      }
      continue;
    }

    // Target is out of range
    if (unit.wallHeight > 0) {
      // Defenders stationed on walls/towers hold their elevated position instead of abandoning it
      unit.targetUnitId = null;
      unit.path = [];
      unit.pathIndex = 0;
      unit.state = 'idle';
      unit.animTimer += dt;
      continue;
    }

    // Ground unit pursues target
    const targetTile: TileCoord = {
      x: Math.round(target.x),
      y: Math.round(target.y),
    };
    const lastWp = unit.path.length > 0 ? unit.path[unit.path.length - 1] : null;
    const needsRepath =
      unit.pathIndex >= unit.path.length ||
      !lastWp ||
      Math.hypot(lastWp.x - targetTile.x, lastWp.y - targetTile.y) > 1.5;

    if (needsRepath) {
      let path = findUnitPath(state, unit, targetTile);
      if (path.length === 0) {
        const nearGoal = findNearestWalkableTile(state, target.x, target.y, 2);
        if (nearGoal) {
          path = findUnitPath(state, unit, nearGoal);
        }
      }
      unit.path = path;
      unit.pathIndex = 0;
    }

    if (unit.pathIndex < unit.path.length) {
      unit.state = 'moving';
      advanceUnitMovement(state, unit, def.moveSpeed, dt);
    } else if (unit.faction === 'enemy') {
      // Blocked from reaching The Lord / player unit (castle sealed by walls & closed gatehouses):
      // immediately target the nearest reachable blocking fortification and bash it down!
      unit.targetUnitId = null;
      const fortTarget = findFortificationTarget(state, unit, true);
      if (fortTarget) {
        unit.targetBuildingId = fortTarget.building.id;
        unit.path = fortTarget.path;
        unit.pathIndex = 0;
        stepAttackBuilding(state, unit, fortTarget.building, dt);
      } else {
        unit.state = 'idle';
        unit.animTimer += dt;
      }
    } else {
      // Player unit cannot reach target (e.g. across the river)
      unit.targetUnitId = null;
      unit.state = 'idle';
      unit.animTimer += dt;
    }
  }

  // 3. Emit subtle fire/smoke on heavily damaged buildings
  emitDamagedBuildingFires(state);

  // 3a. Trigger concealed Spike Traps (`kill_pit`) for stepping enemies
  tickSpikeTraps(state, dt);

  // 3b. Hunters fire arrows & workers/peasants fight back in melee against raiders
  tickPeasantDefense(state, dt);

  // 4. Clean up dead units
  for (let i = state.units.length - 1; i >= 0; i--) {
    const u = state.units[i];
    if (u.hp <= 0 || u.state === 'dead') {
      if (u.state !== 'dead' && u.faction === 'enemy' && state.siege) {
        state.siege.totalEnemiesKilled += 1;
      }
      state.units.splice(i, 1);
    }
  }
}
