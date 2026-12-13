import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/sim/buildings';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import {
  POPULARITY_CYCLE_SECONDS,
  RATION_CONFIG,
  TAX_CONFIG,
  computeFearFactor,
  evaluatePopularityBreakdown,
} from '../src/sim/popularity';
import type { BuildingType, RationLevel, SimState, TaxLevel, TileCoord } from '../src/sim/types';

function stepSeconds(engine: GameEngine, seconds: number): void {
  const stepSize = 0.2;
  const fullSteps = Math.floor(seconds / stepSize);
  const remainder = seconds - fullSteps * stepSize;
  for (let i = 0; i < fullSteps; i++) {
    engine.step(stepSize);
  }
  if (remainder > 1e-6) {
    engine.step(remainder);
  }
}

function findValidSpots(engine: GameEngine, type: BuildingType, count: number): TileCoord[] {
  const state = engine.getState();
  const { width, height } = state.map;
  const ref = state.map.keepSite;
  const candidates: Array<{ x: number; y: number; distSq: number }> = [];

  for (let y = 0; y < height; y++) {
    if (y > 33) continue;
    for (let x = 0; x < width; x++) {
      if (engine.canPlaceBuilding(type, x, y).valid) {
        const dx = x - ref.x;
        const dy = y - ref.y;
        candidates.push({ x, y, distSq: dx * dx + dy * dy });
      }
    }
  }

  candidates.sort((a, b) => a.distSq - b.distSq);

  const chosen: TileCoord[] = [];
  const def = BUILDING_DEFS[type];
  for (const cand of candidates) {
    const overlapsChosen = chosen.some(
      (c) =>
        cand.x < c.x + def.width &&
        cand.x + def.width > c.x &&
        cand.y < c.y + def.height &&
        cand.y + def.height > c.y,
    );
    if (!overlapsChosen) {
      chosen.push({ x: cand.x, y: cand.y });
      if (chosen.length >= count) break;
    }
  }
  return chosen;
}

describe('Phase 3 — Initial Popularity State', () => {
  it('initializes with score 65, full rations, no tax, 2 food types variety bonus (+2), and totalDelta +3', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const pop = engine.getState().popularity;

    expect(pop.score).toBe(65);
    expect(pop.rationLevel).toBe('full');
    expect(pop.taxLevel).toBe('no_tax');
    expect(pop.fearFactor).toBe(0);
    expect(pop.workSpeedMultiplier).toBe(1.0);
    expect(pop.foodTypesAvailable).toBe(2);
    expect(pop.scribeMood).toBe('neutral');
    expect(pop.lastAlert).toBe('Your people are content, My Lord.');
    expect(pop.alerts).toEqual([]);
    expect(pop.breakdown).toEqual({
      foodRations: 0,
      foodVariety: 2,
      taxes: 1,
      fearFactor: 0,
      totalDelta: 3,
    });
  });
});

describe('Phase 3 — Food Rations, Consumption & Starvation Alerts', () => {
  it('applies exact ration modifiers and consumes Granary food evenly across apples and bread', () => {
    const levels: RationLevel[] = ['none', 'half', 'full', 'double'];

    for (const level of levels) {
      const engine = new GameEngine(generateValleyMap(48, 48, 1066));
      const state = engine.getState();
      engine.setRationLevel(level);

      const expectedMod = RATION_CONFIG[level].popularityMod;
      expect(state.popularity.breakdown.foodRations).toBe(expectedMod);

      const startApples = state.resources.apples; // 24
      const startBread = state.resources.bread; // 12
      const startTotalFood = startApples + startBread;
      const startScore = state.popularity.score;
      const expectedConsumed =
        level === 'none'
          ? 0
          : Math.ceil(state.population * RATION_CONFIG[level].foodPerPeasant);

      // Run exactly 1 popularity cycle (5 simulated seconds)
      stepSeconds(engine, POPULARITY_CYCLE_SECONDS);

      const endTotalFood = state.resources.apples + state.resources.bread;
      expect(startTotalFood - endTotalFood).toBe(expectedConsumed);

      // When both food types exist and consumption >= 2, both are consumed evenly to preserve variety
      if (expectedConsumed >= 2) {
        const applesUsed = startApples - state.resources.apples;
        const breadUsed = startBread - state.resources.bread;
        expect(Math.abs(applesUsed - breadUsed)).toBeLessThanOrEqual(1);
        expect(state.resources.apples).toBeGreaterThan(0);
        expect(state.resources.bread).toBeGreaterThan(0);
      }

      // Popularity score shifts by exact expected breakdown delta (foodRations + 2 variety + 1 no_tax)
      const expectedScore = Math.min(100, Math.max(0, startScore + expectedMod + 2 + 1));
      expect(state.popularity.score).toBe(expectedScore);
    }
  });

  it('forces -8 starvation penalty and emits Scribe danger alert when Granary is empty', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    state.resources.apples = 0;
    state.resources.bread = 0;
    engine.setRationLevel('double'); // Even double rations cannot feed an empty Granary

    const evaluated = evaluatePopularityBreakdown(state);
    expect(evaluated.starving).toBe(true);
    expect(evaluated.foodTypesAvailable).toBe(0);
    expect(evaluated.breakdown.foodRations).toBe(-8);
    expect(evaluated.breakdown.foodVariety).toBe(0);
    expect(evaluated.breakdown.totalDelta).toBe(-7); // -8 starving + 0 variety + 1 no_tax

    const scoreBefore = state.popularity.score;
    stepSeconds(engine, POPULARITY_CYCLE_SECONDS);

    expect(state.popularity.score).toBe(scoreBefore - 7);
    expect(state.popularity.lastAlert).toContain('The Granary is empty');
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'danger' && a.message.includes('The Granary is empty'),
      ),
    ).toBe(true);

    // Confirm alert deduplication prevents spam within 100 ticks
    const countAfterFirst = state.popularity.alerts.filter((a) =>
      a.message.includes('The Granary is empty'),
    ).length;
    expect(countAfterFirst).toBe(1);
  });
});

describe('Phase 3 — Food Variety Bonus', () => {
  it('grants +2 popularity when both apples and bread are stocked, and 0 when 1 or 0 types remain', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    // Both apples (24) and bread (12) present
    let evalRes = evaluatePopularityBreakdown(state);
    expect(evalRes.foodTypesAvailable).toBe(2);
    expect(evalRes.breakdown.foodVariety).toBe(2);

    // Only apples present
    state.resources.bread = 0;
    evalRes = evaluatePopularityBreakdown(state);
    expect(evalRes.foodTypesAvailable).toBe(1);
    expect(evalRes.breakdown.foodVariety).toBe(0);

    // Only bread present
    state.resources.apples = 0;
    state.resources.bread = 10;
    evalRes = evaluatePopularityBreakdown(state);
    expect(evalRes.foodTypesAvailable).toBe(1);
    expect(evalRes.breakdown.foodVariety).toBe(0);

    // Neither present
    state.resources.bread = 0;
    evalRes = evaluatePopularityBreakdown(state);
    expect(evalRes.foodTypesAvailable).toBe(0);
    expect(evalRes.breakdown.foodVariety).toBe(0);
  });
});

describe('Phase 3 — Tax Tiers & Treasury Flow', () => {
  it('applies all 6 tax tiers accurately to popularity breakdown and gold collection/bribes', () => {
    const tiers: TaxLevel[] = [
      'generous_bribe',
      'no_tax',
      'low_tax',
      'average_tax',
      'high_tax',
      'cruel_tax',
    ];

    for (const tier of tiers) {
      const engine = new GameEngine(generateValleyMap(48, 48, 1066));
      const state = engine.getState();
      engine.setTaxLevel(tier);

      const cfg = TAX_CONFIG[tier];
      expect(state.popularity.breakdown.taxes).toBe(cfg.popularityMod);

      const startGold = state.resources.gold; // 200
      const startScore = state.popularity.score; // 65
      const expectedGoldDelta = Math.round(state.population * cfg.goldPerPeasant);

      stepSeconds(engine, POPULARITY_CYCLE_SECONDS);

      expect(state.resources.gold).toBe(startGold + expectedGoldDelta);
      expect(state.popularity.lastGoldDelta).toBe(expectedGoldDelta);
      expect(state.popularity.score).toBe(
        Math.min(100, Math.max(0, startScore + cfg.popularityMod + 2)),
      );
    }
  });

  it('safely falls back when generous_bribe has zero gold without going negative', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    state.resources.gold = 0;
    engine.setTaxLevel('generous_bribe');

    // Cannot get +3 bribe bonus without gold
    expect(state.popularity.breakdown.taxes).toBe(0);

    const scoreBefore = state.popularity.score;
    stepSeconds(engine, POPULARITY_CYCLE_SECONDS);

    expect(state.resources.gold).toBe(0);
    expect(state.popularity.lastGoldDelta).toBe(0);
    // Only +2 food variety applies (0 rations + 2 variety + 0 fallback tax)
    expect(state.popularity.score).toBe(scoreBefore + 2);
  });
});

describe('Phase 3 — Fear vs. Good Buildings & Work Speed Multiplier', () => {
  it('enforces gold/wood placement costs, updates fearFactor & popularity, and clamps workSpeedMultiplier in [0.85, 1.30]', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    // Reject flower_garden when gold < 20
    state.resources.gold = 10;
    const [testSpot] = findValidSpots(engine, 'hovel', 1);
    const gardenCheck = engine.canPlaceBuilding('flower_garden', testSpot.x, testSpot.y);
    expect(gardenCheck.valid).toBe(false);
    expect(gardenCheck.reason?.toLowerCase()).toContain('gold');

    // Restore treasury and place 6 Flower Gardens (fearFactor clamps at -5, speed clamps at 0.85)
    state.resources.gold = 500;
    state.resources.wood = 200;
    const gardenSpots = findValidSpots(engine, 'flower_garden', 6);
    expect(gardenSpots).toHaveLength(6);

    const goldBeforeFirstGarden = state.resources.gold;
    expect(engine.placeBuilding('flower_garden', gardenSpots[0].x, gardenSpots[0].y).ok).toBe(true);
    expect(state.resources.gold).toBe(goldBeforeFirstGarden - 20);
    expect(state.popularity.fearFactor).toBe(-1);
    expect(state.popularity.breakdown.fearFactor).toBe(2);
    expect(state.popularity.workSpeedMultiplier).toBe(0.94);

    for (let i = 1; i < 6; i++) {
      expect(engine.placeBuilding('flower_garden', gardenSpots[i].x, gardenSpots[i].y).ok).toBe(
        true,
      );
    }

    const maxGood = computeFearFactor(state);
    expect(maxGood.fearFactor).toBe(-5);
    expect(maxGood.popularityMod).toBe(10);
    expect(maxGood.workSpeedMultiplier).toBe(0.85);
    expect(state.popularity.workSpeedMultiplier).toBe(0.85);

    // Fresh engine for Gallows (+Fear, wood 10 + gold 25)
    const fearEngine = new GameEngine(generateValleyMap(48, 48, 1066));
    const fearState = fearEngine.getState() as SimState;
    fearState.resources.gold = 500;
    fearState.resources.wood = 200;

    const gallowsSpots = findValidSpots(fearEngine, 'gallows', 6);
    expect(gallowsSpots).toHaveLength(6);

    const woodBefore = fearState.resources.wood;
    const goldBefore = fearState.resources.gold;
    expect(fearEngine.placeBuilding('gallows', gallowsSpots[0].x, gallowsSpots[0].y).ok).toBe(true);
    expect(fearState.resources.wood).toBe(woodBefore - 10);
    expect(fearState.resources.gold).toBe(goldBefore - 25);
    expect(fearState.popularity.fearFactor).toBe(1);
    expect(fearState.popularity.breakdown.fearFactor).toBe(-2);
    expect(fearState.popularity.workSpeedMultiplier).toBe(1.06);

    for (let i = 1; i < 6; i++) {
      expect(fearEngine.placeBuilding('gallows', gallowsSpots[i].x, gallowsSpots[i].y).ok).toBe(
        true,
      );
    }

    const maxFear = computeFearFactor(fearState);
    expect(maxFear.fearFactor).toBe(5);
    expect(maxFear.popularityMod).toBe(-10);
    expect(maxFear.workSpeedMultiplier).toBe(1.3);
    expect(fearState.popularity.workSpeedMultiplier).toBe(1.3);
  });

  it('scales worker productivity faster under Fear (gallows) than under Good (flower gardens)', () => {
    const goodEngine = new GameEngine(generateValleyMap(48, 48, 1066));
    const fearEngine = new GameEngine(generateValleyMap(48, 48, 1066));
    const goodState = goodEngine.getState() as SimState;
    const fearState = fearEngine.getState() as SimState;

    goodState.resources.gold = 400;
    fearState.resources.gold = 400;
    fearState.resources.wood = 200;

    // Place identical apple orchards on both engines
    const [orchardSpot] = findValidSpots(goodEngine, 'apple_orchard', 1);
    expect(goodEngine.placeBuilding('apple_orchard', orchardSpot.x, orchardSpot.y).ok).toBe(true);
    expect(fearEngine.placeBuilding('apple_orchard', orchardSpot.x, orchardSpot.y).ok).toBe(true);

    // Add 3 Flower Gardens (0.85x speed) to goodEngine and 5 Gallows (1.30x speed) to fearEngine
    for (const spot of findValidSpots(goodEngine, 'flower_garden', 3)) {
      expect(goodEngine.placeBuilding('flower_garden', spot.x, spot.y).ok).toBe(true);
    }
    for (const spot of findValidSpots(fearEngine, 'gallows', 5)) {
      expect(fearEngine.placeBuilding('gallows', spot.x, spot.y).ok).toBe(true);
    }

    // Keep rations off so apple counts purely reflect orchard delivery output
    goodEngine.setRationLevel('none');
    fearEngine.setRationLevel('none');
    // Keep popularity above 50 on fearEngine so orchard farmer stays staffed
    fearState.popularity.score = 100;
    goodState.popularity.score = 100;

    stepSeconds(goodEngine, 25);
    stepSeconds(fearEngine, 25);

    expect(fearState.resources.apples).toBeGreaterThan(goodState.resources.apples);
  });
});

describe('Phase 3 — Dynamic Immigration & Emigration', () => {
  it('immigrates new peasants up to housingCap after placing a Hovel while popularity > 50', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    // Ensure the Granary stays stocked for all 16 incoming peasants over the 35s growth window
    state.resources.apples = 100;
    state.resources.bread = 100;

    const [hovelSpot] = findValidSpots(engine, 'hovel', 1);
    expect(engine.placeBuilding('hovel', hovelSpot.x, hovelSpot.y).ok).toBe(true);
    expect(state.housingCap).toBe(16);
    expect(state.population).toBe(8);

    // Starting score is 65 (> 50) with +3/cycle, so campfire immigration fills to 16
    stepSeconds(engine, 35);

    expect(state.popularity.score).toBeGreaterThanOrEqual(70);
    expect(state.population).toBe(16);
    expect(state.peasants).toHaveLength(16);
    expect(state.popularity.scribeMood).toBe('happy');
  });

  it('emigrates peasants under cruel_tax + none rations and maintains zero dangling building.workerIds', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    // Staff multiple workplaces so all 8 peasants are working (forces emigration to unassign workers cleanly!)
    const wcSpots = findValidSpots(engine, 'woodcutter', 4);
    for (const spot of wcSpots) {
      expect(engine.placeBuilding('woodcutter', spot.x, spot.y).ok).toBe(true);
    }
    const millSpots = findValidSpots(engine, 'mill', 2);
    for (const spot of millSpots) {
      expect(engine.placeBuilding('mill', spot.x, spot.y).ok).toBe(true);
    }

    // Let workers get assigned to all 6 buildings (4*1 + 2*2 = 8 workers!)
    stepSeconds(engine, 1.0);
    const totalAssignedBefore = state.buildings.reduce((sum, b) => sum + b.workerIds.length, 0);
    expect(totalAssignedBefore).toBe(8);

    // Impose cruel taxation and zero rations (-10 - 8 + 2 = -16 per 5s cycle -> drops below 50 on cycle 1!)
    engine.setTaxLevel('cruel_tax');
    engine.setRationLevel('none');

    // Simulate 35 seconds -> popularity crashes into angry (< 30) and peasants emigrate
    stepSeconds(engine, 35);

    expect(state.popularity.score).toBeLessThan(30);
    expect(state.popularity.scribeMood).toBe('angry');
    expect(state.population).toBeLessThan(8);
    expect(state.population).toBeGreaterThanOrEqual(1);
    expect(state.peasants).toHaveLength(state.population);
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'warn' && a.message.includes('People are leaving the castle'),
      ),
    ).toBe(true);

    // Verify ZERO dangling workerIds across every building
    const livePeasantIds = new Set(state.peasants.map((p) => p.id));
    for (const b of state.buildings) {
      for (const wid of b.workerIds) {
        expect(livePeasantIds.has(wid)).toBe(true);
      }
    }
  });
});
