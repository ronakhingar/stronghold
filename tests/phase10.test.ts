import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/sim/buildings';
import {
  commandUnitsMove,
  getEffectiveAttackRange,
  getUnitElevationBonus,
  spawnUnit,
} from '../src/sim/combat';
import { FIXED_DT, GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import {
  findUnitPath,
  getTileWallHeight,
  isTileElevatedWalkable,
} from '../src/sim/pathfinding';
import { evaluatePopularityBreakdown, POPULARITY_CYCLE_SECONDS } from '../src/sim/popularity';
import type { SimState } from '../src/sim/types';

function makeFlatGrassMap(width = 36, height = 36) {
  const map = generateValleyMap(width, height, 1066);
  for (const tile of map.tiles) {
    tile.terrain = 'grass';
    tile.elevation = 1;
    tile.wood = 0;
    tile.stone = 0;
    tile.passable = true;
    tile.buildable = true;
  }
  map.keepSite = { x: 18, y: 18 };
  return map;
}

function stepSeconds(engine: GameEngine, seconds: number): void {
  const ticks = Math.ceil(seconds / FIXED_DT);
  for (let i = 0; i < ticks; i++) {
    engine.step(FIXED_DT);
  }
}

describe('Phase 10 — Great Lookout Tower, Hunter Post, Peasant Defense & Garrison Gate', () => {
  it('places great_tower (3x3, wallHeight 3, 950 HP, 28 Stone) and grants archers +55% range & 0.55x incoming damage', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 100;

    expect(BUILDING_DEFS.great_tower.width).toBe(3);
    expect(BUILDING_DEFS.great_tower.height).toBe(3);
    expect(BUILDING_DEFS.great_tower.wallHeight).toBe(3);
    expect(BUILDING_DEFS.great_tower.cost).toEqual({ stone: 28 });

    const placed = engine.placeBuilding('great_tower', 8, 8);
    expect(placed.ok).toBe(true);
    expect(placed.building?.maxHp).toBe(950);
    expect(placed.building?.hp).toBe(950);
    expect(placed.building?.wallHeight).toBe(3);
    expect(state.resources.stone).toBe(72);

    // Every tile of the 3x3 deck reports wallHeight 3 and elevated walkability
    for (let dy = 0; dy < 3; dy++) {
      for (let dx = 0; dx < 3; dx++) {
        expect(getTileWallHeight(state, 8 + dx, 8 + dy)).toBe(3);
        expect(isTileElevatedWalkable(state, 8 + dx, 8 + dy)).toBe(true);
      }
    }

    // Place stone_stairs adjacent to the Great Tower so an archer can ascend
    expect(engine.placeBuilding('stone_stairs', 7, 9).ok).toBe(true);
    const archer = spawnUnit(state, 'archer', 'player', 6, 9);
    expect(archer.wallHeight).toBe(0);

    const moved = commandUnitsMove(state, [archer.id], { x: 9, y: 9 });
    expect(moved).toBe(1);

    stepSeconds(engine, 4);

    expect(Math.round(archer.x)).toBe(9);
    expect(Math.round(archer.y)).toBe(9);
    expect(archer.wallHeight).toBe(3);

    // Elevation bonus: +55% range (7.0 * 1.55 = 10.85) & 0.55x incoming damage
    const bonus = getUnitElevationBonus(archer.wallHeight);
    expect(bonus.rangeMultiplier).toBeCloseTo(1.55, 5);
    expect(bonus.incomingDamageMultiplier).toBeCloseTo(0.55, 5);
    expect(getEffectiveAttackRange(archer)).toBeCloseTo(7.0 * 1.55, 5);

    // Verify real incoming damage reduction from an enemy archer arrow
    const enemyArcher = spawnUnit(state, 'archer', 'enemy', 15, 9);
    const hpBefore = archer.hp;
    enemyArcher.targetUnitId = archer.id;
    stepSeconds(engine, 1.5);
    expect(archer.hp).toBeLessThan(hpBefore);
    // Enemy archer deals 12 base damage -> round(12 * 0.55) = 7 per hit
    expect(hpBefore - archer.hp).toBe(7);
  });

  it('places hunter_post (2x2, 8 Wood), gathers +5 Meat to Granary, and unlocks +4 Food Variety bonus', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    expect(state.resources.meat).toBe(0);

    // Baseline 2-food variety (apples: 24, bread: 12) -> +2 foodVariety
    const baseline = evaluatePopularityBreakdown(state);
    expect(baseline.foodTypesAvailable).toBe(2);
    expect(baseline.breakdown.foodVariety).toBe(2);

    const woodBefore = state.resources.wood;
    const placed = engine.placeBuilding('hunter_post', 10, 10);
    expect(placed.ok).toBe(true);
    expect(placed.building?.width).toBe(2);
    expect(placed.building?.height).toBe(2);
    expect(state.resources.wood).toBe(woodBefore - 8);

    // Pause ration consumption while measuring exact +5 Meat deposit
    engine.setRationLevel('none');
    // Run ticks until hunter is assigned, hunts, and delivers +5 Meat to Granary
    stepSeconds(engine, 22);

    const hunter = state.peasants.find((p) => p.role === 'hunter');
    expect(hunter).toBeDefined();
    expect(state.resources.meat).toBeGreaterThanOrEqual(5);

    const audio = engine.drainAudioEvents();
    expect(audio.some((e) => e.kind === 'bow_twang')).toBe(true);

    // 3 food types available (apples + bread + meat) -> +4 Food Variety bonus!
    const withMeat = evaluatePopularityBreakdown(state);
    expect(withMeat.foodTypesAvailable).toBe(3);
    expect(withMeat.breakdown.foodVariety).toBe(4);

    // Verify Granary consumption splits across all 3 food types
    state.resources.apples = 10;
    state.resources.bread = 10;
    state.resources.meat = 10;
    state.popularity.rationLevel = 'full';
    state.popularity.cycleTimer = 0;
    stepSeconds(engine, POPULARITY_CYCLE_SECONDS + 0.1);
    expect(state.resources.apples).toBeLessThan(10);
    expect(state.resources.bread).toBeLessThan(10);
    expect(state.resources.meat).toBeLessThan(10);
  });

  it('hunters fire parabolic arrows at nearby enemies and woodcutters/peasants fight back in melee', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;

    // 1. Hunter fires arrow within 6.5 tiles (isolated from campfire/Lord)
    expect(engine.placeBuilding('hunter_post', 4, 4).ok).toBe(true);
    stepSeconds(engine, 0.2);
    const hunter = state.peasants.find((p) => p.role === 'hunter')!;
    expect(hunter).toBeDefined();
    hunter.x = 5;
    hunter.y = 5;
    hunter.attackTimer = 0;

    // Place an enemy spearman 4.5 tiles away from the hunter
    const raiderForHunter = spawnUnit(state, 'spearman', 'enemy', 9.5, 5);
    const raiderHpStart = raiderForHunter.hp;

    // Step 0.5s: arrow flight time is ~0.32s, so exactly 1 arrow lands for 8 damage
    stepSeconds(engine, 0.5);
    const eventsAfterShot = engine.drainAudioEvents();
    expect(eventsAfterShot.some((e) => e.kind === 'bow_twang')).toBe(true);
    expect(raiderForHunter.hp).toBe(raiderHpStart - 8);

    // 2. Woodcutter (7 dmg) & idle Peasant (4 dmg) fight back in melee within 1.65 tiles
    // Remove hunter enemy first so we isolate melee test
    raiderForHunter.hp = 0;
    raiderForHunter.state = 'dead';
    stepSeconds(engine, 0.1);

    const woodcutter = state.peasants.find((p) => p.role === 'idle')!;
    woodcutter.role = 'woodcutter';
    woodcutter.x = 25;
    woodcutter.y = 25;
    woodcutter.attackTimer = 0;

    const idlePeasant = state.peasants.find((p) => p.role === 'idle' && p.id !== woodcutter.id)!;
    idlePeasant.x = 28;
    idlePeasant.y = 25;
    idlePeasant.attackTimer = 0;

    const enemyNearWoodcutter = spawnUnit(state, 'swordsman', 'enemy', 25.8, 25);
    const enemyNearIdle = spawnUnit(state, 'swordsman', 'enemy', 28.8, 25);
    const wcEnemyHpStart = enemyNearWoodcutter.hp;
    const idleEnemyHpStart = enemyNearIdle.hp;

    // Step 0.1s so both strike once without enemy killing them first
    stepSeconds(engine, 0.1);

    expect(enemyNearWoodcutter.hp).toBe(wcEnemyHpStart - 7);
    expect(enemyNearIdle.hp).toBe(idleEnemyHpStart - 4);
  });

  it('Garrison Gate (preferElevated = true) routes soldiers onto an OPEN gatehouse battlements via stone_stairs', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 100;
    state.resources.wood = 100;

    // Place an open 2x2 gatehouse at (10, 10) and adjacent stone_stairs at (9, 10)
    const gateRes = engine.placeBuilding('gatehouse', 10, 10, 'ew');
    expect(gateRes.ok).toBe(true);
    const gate = gateRes.building!;
    expect(gate.gateOpen).toBe(true);

    expect(engine.placeBuilding('stone_stairs', 9, 10).ok).toBe(true);

    const spearman = spawnUnit(state, 'spearman', 'player', 7, 10);
    expect(spearman.wallHeight).toBe(0);

    // Without preferElevated, ground unit walks straight onto open gatehouse ground (wallHeight 0)
    const groundPath = findUnitPath(state, spearman, { x: 10, y: 10 }, 3500, false);
    expect(groundPath.length).toBeGreaterThan(0);

    // With preferElevated = true (Garrison Gate), unit must climb stairs onto battlements (wallHeight 1)
    engine.selectUnits([spearman.id]);
    const commanded = engine.commandSelectedMove({ x: 10, y: 10 }, true);
    expect(commanded).toBe(1);

    stepSeconds(engine, 3.0);

    expect(Math.round(spearman.x)).toBe(10);
    expect(Math.round(spearman.y)).toBe(10);
    expect(spearman.wallHeight).toBe(1);
  });
});
