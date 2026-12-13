import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, getBuildingAt } from '../src/sim/buildings';
import { deltaToDirection8 } from '../src/sim/economy';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap, getTile } from '../src/sim/map';
import {
  findBuildingAccessTile,
  findNearestWalkableTile,
  findPath,
  isTileWalkable,
} from '../src/sim/pathfinding';
import type { BuildingType, Direction8, SimState, TileCoord } from '../src/sim/types';

function stepSeconds(engine: GameEngine, seconds: number): void {
  const steps = Math.ceil(seconds / 0.2);
  for (let i = 0; i < steps; i++) {
    engine.step(0.2);
  }
}

function findValidSpot(
  engine: GameEngine,
  type: BuildingType,
  near?: TileCoord,
): TileCoord | null {
  const state = engine.getState();
  const { width, height } = state.map;
  const ref = near ?? state.map.keepSite;

  let best: TileCoord | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Stay north of the river so workers from the castle can always walk there.
      if (y > 33) continue;
      if (engine.canPlaceBuilding(type, x, y).valid) {
        const dx = x - ref.x;
        const dy = y - ref.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { x, y };
        }
      }
    }
  }
  return best;
}

describe('Phase 2 — Castle Core Initialization', () => {
  it('initializes Keep, Stockpile, and Granary cleanly on buildable tiles with zero overlap, starting resources, and 8 campfire peasants', () => {
    const map = generateValleyMap(48, 48, 1066);
    const engine = new GameEngine(map);
    const state = engine.getState();

    expect(state.buildings).toHaveLength(3);
    const keep = state.buildings.find((b) => b.type === 'keep');
    const stockpile = state.buildings.find((b) => b.type === 'stockpile');
    const granary = state.buildings.find((b) => b.type === 'granary');

    expect(keep).toBeDefined();
    expect(stockpile).toBeDefined();
    expect(granary).toBeDefined();

    // Verify exact footprint tiles are buildable and have zero overlap with each other or campfire
    const occupied = new Set<string>();
    for (const b of state.buildings) {
      for (let ty = b.y; ty < b.y + b.height; ty++) {
        for (let tx = b.x; tx < b.x + b.width; tx++) {
          const key = `${tx},${ty}`;
          expect(occupied.has(key)).toBe(false);
          occupied.add(key);

          const tile = getTile(state.map, tx, ty);
          expect(tile).not.toBeNull();
          expect(tile?.buildable).toBe(true);
          expect(tile?.terrain).toBe('grass');
        }
      }
    }

    // Campfire does not overlap any starting building and sits on walkable grass
    const campfireKey = `${state.campfire.x},${state.campfire.y}`;
    expect(occupied.has(campfireKey)).toBe(false);
    expect(isTileWalkable(state, state.campfire.x, state.campfire.y)).toBe(true);

    // Starting resources match specification (ignoring later-phase weapon stocks)
    expect(state.resources).toMatchObject({
      wood: 120,
      stone: 40,
      gold: 200,
      wheat: 0,
      flour: 0,
      apples: 24,
      bread: 12,
    });

    // 8 idle peasants gathered around campfire, housingCap 8
    expect(state.population).toBe(8);
    expect(state.housingCap).toBe(8);
    expect(state.peasants).toHaveLength(8);
    for (const p of state.peasants) {
      expect(p.role).toBe('idle');
      expect(p.state).toBe('idle_campfire');
      expect(p.assignedBuildingId).toBeNull();
      expect(Math.hypot(p.x - state.campfire.x, p.y - state.campfire.y)).toBeLessThanOrEqual(1.5);
    }
  });
});

describe('Phase 2 — Building Placement & Demolish Rules', () => {
  it('validates and places all 7 buildable structures with cost deduction, terrain rules, and housing bonuses', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    // Core buildings cannot be placed manually
    expect(engine.canPlaceBuilding('keep', 20, 20).valid).toBe(false);
    expect(engine.canPlaceBuilding('stockpile', 20, 20).valid).toBe(false);
    expect(engine.canPlaceBuilding('granary', 20, 20).valid).toBe(false);

    // Water rejection
    const waterTile = state.map.tiles.find((t) => t.terrain === 'water')!;
    expect(waterTile).toBeDefined();
    expect(engine.canPlaceBuilding('hovel', waterTile.x, waterTile.y).valid).toBe(false);
    expect(engine.canPlaceBuilding('quarry', waterTile.x, waterTile.y).valid).toBe(false);
    expect(engine.canPlaceBuilding('wheat_farm', waterTile.x, waterTile.y).valid).toBe(false);

    // Overlap rejection against Keep & Campfire
    const keep = state.buildings.find((b) => b.type === 'keep')!;
    expect(engine.canPlaceBuilding('hovel', keep.x, keep.y).valid).toBe(false);
    expect(engine.canPlaceBuilding('hovel', state.campfire.x, state.campfire.y).valid).toBe(false);

    // Terrain rule rejections on plain central grass plateau
    const grassSpot = findValidSpot(engine, 'hovel')!;
    expect(grassSpot).not.toBeNull();
    expect(engine.canPlaceBuilding('quarry', grassSpot.x, grassSpot.y).valid).toBe(false);
    expect(engine.canPlaceBuilding('apple_orchard', grassSpot.x, grassSpot.y).valid).toBe(false);
    expect(engine.canPlaceBuilding('wheat_farm', grassSpot.x, grassSpot.y).valid).toBe(false);

    // Place all 7 player-buildable buildings and verify exact wood deduction
    const buildables: BuildingType[] = [
      'hovel',
      'woodcutter',
      'quarry',
      'apple_orchard',
      'wheat_farm',
      'mill',
      'bakery',
    ];

    let expectedWood = state.resources.wood; // 120 (total cost of all 7 = 8+5+20+8+15+20+12 = 88)
    for (const type of buildables) {
      const spot = findValidSpot(engine, type);
      expect(spot).not.toBeNull();
      const res = engine.placeBuilding(type, spot!.x, spot!.y);
      expect(res.ok).toBe(true);
      expect(res.building).toBeDefined();

      expectedWood -= BUILDING_DEFS[type].cost.wood ?? 0;
      expect(state.resources.wood).toBe(expectedWood);

      // Placing another building directly on top must fail (overlap rejection)
      expect(engine.canPlaceBuilding('hovel', spot!.x, spot!.y).valid).toBe(false);
    }

    // Hovel increased housingCap from 8 to 16
    expect(state.housingCap).toBe(16);

    // Insufficient wood rejection once wood drops below Quarry cost (20)
    const woodBefore = state.resources.wood; // 32
    const extraMillSpot = findValidSpot(engine, 'mill')!;
    expect(engine.placeBuilding('mill', extraMillSpot.x, extraMillSpot.y).ok).toBe(true);
    expect(state.resources.wood).toBe(woodBefore - 20); // 12 remaining
    const anotherMillSpot = findValidSpot(engine, 'mill')!;
    // findValidSpot checks canPlaceBuilding, so test directly on a known clear grass spot
    expect(anotherMillSpot).toBeNull();
    const hovelSpot = findValidSpot(engine, 'hovel')!;
    expect(hovelSpot).not.toBeNull();
    const tooExpensive = engine.canPlaceBuilding('mill', hovelSpot.x, hovelSpot.y);
    expect(tooExpensive.valid).toBe(false);
    expect(tooExpensive.reason?.toLowerCase()).toContain('wood');
  });

  it('demolish refuses core structures, refunds 50% wood, reduces housingCap, and returns workers to campfire', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    // Refuses core buildings
    for (const core of state.buildings) {
      expect(engine.demolishBuilding(core.id)).toBe(false);
      expect(engine.demolishAt(core.x, core.y)).toBe(false);
    }
    expect(state.buildings).toHaveLength(3);

    // Place Hovel and Woodcutter
    const hovelSpot = findValidSpot(engine, 'hovel')!;
    const hovelRes = engine.placeBuilding('hovel', hovelSpot.x, hovelSpot.y);
    expect(hovelRes.ok).toBe(true);
    expect(state.housingCap).toBe(16);

    const woodcutterSpot = findValidSpot(engine, 'woodcutter')!;
    const woodcutterRes = engine.placeBuilding('woodcutter', woodcutterSpot.x, woodcutterSpot.y);
    expect(woodcutterRes.ok).toBe(true);
    const woodcutterId = woodcutterRes.building!.id;

    // Step briefly so a worker gets assigned to the Woodcutter
    stepSeconds(engine, 1.0);
    const assignedWorker = state.peasants.find((p) => p.assignedBuildingId === woodcutterId);
    expect(assignedWorker).toBeDefined();
    expect(assignedWorker?.role).toBe('woodcutter');

    // Demolish Hovel via demolishAt(interior tile) -> refunds 50% of 8 wood (+4), housingCap back to 8
    const woodBeforeHovelDemolish = state.resources.wood;
    expect(engine.demolishAt(hovelSpot.x + 1, hovelSpot.y + 1)).toBe(true);
    expect(state.resources.wood).toBe(woodBeforeHovelDemolish + 4);
    expect(state.housingCap).toBe(8);
    expect(getBuildingAt(state, hovelSpot.x, hovelSpot.y)).toBeNull();

    // Demolish Woodcutter -> refunds 50% of 5 wood (+2), worker returns to campfire
    const woodBeforeWcDemolish = state.resources.wood;
    expect(engine.demolishBuilding(woodcutterId)).toBe(true);
    expect(state.resources.wood).toBe(woodBeforeWcDemolish + 2);
    expect(assignedWorker?.assignedBuildingId).toBeNull();
    expect(assignedWorker?.role).toBe('idle');
    expect(assignedWorker?.state).toBe('returning_to_campfire');

    // Step simulation so worker actually walks all the way back to idle_campfire
    stepSeconds(engine, 8.0);
    expect(assignedWorker?.state).toBe('idle_campfire');
  });
});

describe('Phase 2 — Deterministic 8-Way A* Pathfinding', () => {
  it('routes around solid buildings and water with valid adjacent steps and no diagonal corner-cutting', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    const keep = state.buildings.find((b) => b.type === 'keep')!;
    const stockpile = state.buildings.find((b) => b.type === 'stockpile')!;

    // Keep tiles are solid; Stockpile tiles are walkable
    expect(isTileWalkable(state, keep.x + 1, keep.y + 1)).toBe(false);
    expect(isTileWalkable(state, stockpile.x + 1, stockpile.y + 1)).toBe(true);

    // Path directly across the Keep from west side to east side must navigate around it
    const start: TileCoord = { x: keep.x - 1, y: keep.y + 1 };
    const goal: TileCoord = { x: keep.x + keep.width, y: keep.y + 1 };
    const path = findPath(state, start, goal);

    expect(path.length).toBeGreaterThan(3);
    expect(path[path.length - 1]).toEqual(goal);

    // Validate every step in path
    let prev = start;
    for (const wp of path) {
      expect(isTileWalkable(state, wp.x, wp.y)).toBe(true);
      const dx = wp.x - prev.x;
      const dy = wp.y - prev.y;
      expect(Math.abs(dx)).toBeLessThanOrEqual(1);
      expect(Math.abs(dy)).toBeLessThanOrEqual(1);
      expect(dx !== 0 || dy !== 0).toBe(true);

      // No diagonal corner-cutting across blocked tiles
      if (dx !== 0 && dy !== 0) {
        expect(isTileWalkable(state, prev.x + dx, prev.y)).toBe(true);
        expect(isTileWalkable(state, prev.x, prev.y + dy)).toBe(true);
      }

      // Never steps inside the Keep
      const inKeep =
        wp.x >= keep.x &&
        wp.x < keep.x + keep.width &&
        wp.y >= keep.y &&
        wp.y < keep.y + keep.height;
      expect(inKeep).toBe(false);

      prev = wp;
    }

    // Deterministic repeatability
    expect(findPath(state, start, goal)).toEqual(path);

    // Already at goal returns empty path
    expect(findPath(state, start, start)).toEqual([]);

    // Unreachable goal across the river returns empty path
    const southBankTile = state.map.tiles.find(
      (t) => t.y >= 45 && t.passable && isTileWalkable(state, t.x, t.y),
    );
    expect(southBankTile).toBeDefined();
    expect(findPath(state, state.campfire, { x: southBankTile!.x, y: southBankTile!.y })).toEqual(
      [],
    );

    // Access tile helpers return walkable tiles
    const keepAccess = findBuildingAccessTile(state, keep, state.campfire.x, state.campfire.y);
    expect(keepAccess).not.toBeNull();
    expect(isTileWalkable(state, keepAccess!.x, keepAccess!.y)).toBe(true);

    const nearestToKeepCenter = findNearestWalkableTile(state, keep.x + 1, keep.y + 1);
    expect(nearestToKeepCenter).not.toBeNull();
    expect(isTileWalkable(state, nearestToKeepCenter!.x, nearestToKeepCenter!.y)).toBe(true);
  });
});

describe('Phase 2 — End-to-End Physical Logistics Production Chains', () => {
  it('maps all 8 grid deltas bijectively to isometric compass directions', () => {
    const expected: Array<[number, number, Direction8]> = [
      [-1, -1, 'N'],
      [0, -1, 'NE'],
      [1, -1, 'E'],
      [1, 0, 'SE'],
      [1, 1, 'S'],
      [0, 1, 'SW'],
      [-1, 1, 'W'],
      [-1, 0, 'NW'],
    ];

    const seen = new Set<Direction8>();
    for (const [dx, dy, dir] of expected) {
      const mapped = deltaToDirection8(dx, dy);
      expect(mapped).toBe(dir);
      seen.add(mapped);
    }
    expect(seen.size).toBe(8);
    expect(deltaToDirection8(0, 0)).toBe('S');
  });

  it('Woodcutter walks to forest, chops wood, hauls to Stockpile, and increases wood stock while updating walking directions', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    // Find a reachable north forest tile and place woodcutter near it
    const forestTile = state.map.tiles.find((t) => t.terrain === 'forest' && t.y < 24 && t.x > 12)!;
    const spot = findValidSpot(engine, 'woodcutter', { x: forestTile.x, y: forestTile.y })!;
    expect(spot).not.toBeNull();

    const placed = engine.placeBuilding('woodcutter', spot.x, spot.y);
    expect(placed.ok).toBe(true);
    const woodAfterPlacement = state.resources.wood;

    let sawWorking = false;
    let sawHauling = false;
    let sawWoodchips = false;
    const observedDirections = new Set<Direction8>();

    for (let i = 0; i < 400; i++) {
      engine.step(0.1); // up to 40s simulated time
      const worker = state.peasants.find((p) => p.role === 'woodcutter');
      if (worker) {
        observedDirections.add(worker.direction);
        if (worker.state === 'working') sawWorking = true;
        if (worker.state === 'hauling_to_storage' && worker.carrying === 'wood') sawHauling = true;
      }
      if (state.effects.some((e) => e.kind === 'woodchips')) sawWoodchips = true;
      if (state.resources.wood > woodAfterPlacement && sawWorking && sawHauling) {
        break;
      }
    }

    expect(sawWorking).toBe(true);
    expect(sawHauling).toBe(true);
    expect(sawWoodchips).toBe(true);
    expect(observedDirections.size).toBeGreaterThanOrEqual(2);
    expect(state.resources.wood).toBeGreaterThan(woodAfterPlacement);
  });

  it('Quarry assigns 2 masons who mine stone outcrop, emit stonechips, and haul stone to Stockpile', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    const spot = findValidSpot(engine, 'quarry')!;
    expect(spot).not.toBeNull();
    const placed = engine.placeBuilding('quarry', spot.x, spot.y);
    expect(placed.ok).toBe(true);

    const initialStone = state.resources.stone; // 40
    let sawStonechips = false;

    for (let i = 0; i < 450; i++) {
      engine.step(0.1); // up to 45s
      if (state.effects.some((e) => e.kind === 'stonechips')) sawStonechips = true;
      if (state.resources.stone >= initialStone + 12) break;
    }

    const masons = state.peasants.filter((p) => p.role === 'mason');
    expect(masons).toHaveLength(2);
    expect(sawStonechips).toBe(true);
    expect(state.resources.stone).toBeGreaterThan(initialStone);
  });

  it('Apple Orchard farmer grows & harvests apples and hauls them to the Granary', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    const spot = findValidSpot(engine, 'apple_orchard')!;
    expect(spot).not.toBeNull();
    const placed = engine.placeBuilding('apple_orchard', spot.x, spot.y);
    expect(placed.ok).toBe(true);
    const orchard = placed.building!;

    const initialApples = state.resources.apples; // 24
    let maxGrowthSeen = 0;

    for (let i = 0; i < 400; i++) {
      engine.step(0.1);
      if (orchard.growthStage > maxGrowthSeen) maxGrowthSeen = orchard.growthStage;
      if (state.resources.apples > initialApples && maxGrowthSeen >= 2) break;
    }

    expect(maxGrowthSeen).toBeGreaterThanOrEqual(2);
    expect(state.resources.apples).toBeGreaterThan(initialApples);
  });

  it('executes full 3-stage Bread chain (Wheat Farm -> Stockpile -> Mill -> Flour -> Bakery -> Bread in Granary)', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    const stockpile = state.buildings.find((b) => b.type === 'stockpile')!;
    const granary = state.buildings.find((b) => b.type === 'granary')!;

    // Place Wheat Farm on fertile valley, Mill near Stockpile, Bakery near Stockpile/Granary
    const farmSpot = findValidSpot(engine, 'wheat_farm', { x: stockpile.x, y: stockpile.y })!;
    const millSpot = findValidSpot(engine, 'mill', { x: stockpile.x, y: stockpile.y })!;
    const bakerySpot = findValidSpot(engine, 'bakery', { x: granary.x, y: granary.y })!;

    expect(farmSpot).not.toBeNull();
    expect(millSpot).not.toBeNull();
    expect(bakerySpot).not.toBeNull();

    const farm = engine.placeBuilding('wheat_farm', farmSpot.x, farmSpot.y).building!;
    const mill = engine.placeBuilding('mill', millSpot.x, millSpot.y).building!;
    const bakery = engine.placeBuilding('bakery', bakerySpot.x, bakerySpot.y).building!;

    const initialBread = state.resources.bread; // 12

    let sawWheatProduced = false;
    let sawMillActive = false;
    let sawFlourProduced = false;
    let sawBakeryActive = false;
    let sawBakerySmoke = false;

    // Simulate up to 90 simulated seconds for complete multi-stage physical hauling
    for (let i = 0; i < 900; i++) {
      engine.step(0.1);

      if (state.resources.wheat > 0) sawWheatProduced = true;
      if (mill.active) sawMillActive = true;
      if (state.resources.flour > 0) sawFlourProduced = true;
      if (bakery.active) sawBakeryActive = true;
      if (state.effects.some((e) => e.kind === 'smoke')) sawBakerySmoke = true;

      if (
        state.resources.bread > initialBread &&
        sawWheatProduced &&
        sawMillActive &&
        sawFlourProduced &&
        sawBakeryActive &&
        sawBakerySmoke
      ) {
        break;
      }
    }

    expect(farm.workerIds).toHaveLength(1);
    expect(mill.workerIds).toHaveLength(2);
    expect(bakery.workerIds).toHaveLength(1);

    expect(sawWheatProduced).toBe(true);
    expect(sawMillActive).toBe(true);
    expect(sawFlourProduced).toBe(true);
    expect(sawBakeryActive).toBe(true);
    expect(sawBakerySmoke).toBe(true);
    expect(state.resources.bread).toBeGreaterThan(initialBread);
  });

  it('never allows walking peasants to step onto impassable water tiles during simulation', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state: Readonly<SimState> = engine.getState();

    const wcSpot = findValidSpot(engine, 'woodcutter')!;
    const orchardSpot = findValidSpot(engine, 'apple_orchard')!;
    expect(engine.placeBuilding('woodcutter', wcSpot.x, wcSpot.y).ok).toBe(true);
    expect(engine.placeBuilding('apple_orchard', orchardSpot.x, orchardSpot.y).ok).toBe(true);

    for (let i = 0; i < 200; i++) {
      engine.step(0.1);
      for (const p of state.peasants) {
        const tile = getTile(state.map, Math.round(p.x), Math.round(p.y));
        expect(tile).not.toBeNull();
        expect(tile?.terrain).not.toBe('water');
      }
    }
  });
});
