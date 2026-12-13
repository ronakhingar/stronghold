import { describe, expect, it } from 'vitest';
import {
  BUILDING_DEFS,
  canReconstructFromRubble,
  canRepairBuilding,
  countDamagedOrBreached,
  getRepairCost,
  getRubbleAt,
  reconstructFromRubble,
  repairAndRebuildAll,
  repairBuilding,
} from '../src/sim/buildings';
import { damageBuilding } from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import type { SimState } from '../src/sim/types';

function makeFlatGrassMap(width = 32, height = 32) {
  const map = generateValleyMap(width, height, 1066);
  for (const tile of map.tiles) {
    tile.terrain = 'grass';
    tile.elevation = 1;
    tile.wood = 0;
    tile.stone = 0;
    tile.passable = true;
    tile.buildable = true;
  }
  map.keepSite = { x: 16, y: 16 };
  return map;
}

describe('Phase 9 — Building & Stone Wall Repair', () => {
  it('computes proportional 50% repair costs by missing HP and returns {} at full HP', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    const wall = engine.placeBuilding('stone_wall', 8, 8).building!;
    const gate = engine.placeBuilding('gatehouse', 10, 8, 'ew').building!;
    const tower = engine.placeBuilding('square_tower', 13, 8).building!;
    const hovel = engine.placeBuilding('hovel', 8, 12).building!;
    const keep = state.buildings.find((b) => b.type === 'keep')!;
    const stockpile = state.buildings.find((b) => b.type === 'stockpile')!;
    const granary = state.buildings.find((b) => b.type === 'granary')!;

    // Full HP -> zero repair cost
    expect(getRepairCost(wall)).toEqual({});
    expect(getRepairCost(gate)).toEqual({});
    expect(getRepairCost(keep)).toEqual({});
    expect(engine.getRepairCost(wall.id)).toEqual({});
    expect(engine.getRepairCost(999999)).toEqual({});

    // 50% missing HP on Stone Wall (cost { stone: 2 }) -> ceil(2 * 0.5 * 0.5) = 1 stone
    wall.hp = wall.maxHp * 0.5;
    expect(getRepairCost(wall)).toEqual({ stone: 1 });

    // 50% missing HP on Gatehouse (cost { stone: 12, wood: 4 }) -> { stone: 3, wood: 1 }
    gate.hp = gate.maxHp * 0.5;
    expect(getRepairCost(gate)).toEqual({ stone: 3, wood: 1 });

    // 90% missing HP on Gatehouse -> stone: ceil(12 * 0.9 * 0.5) = 6, wood: ceil(4 * 0.9 * 0.5) = 2
    gate.hp = Math.round(gate.maxHp * 0.1);
    expect(getRepairCost(gate)).toEqual({ stone: 6, wood: 2 });

    // 50% missing HP on Square Tower (cost { stone: 16 }) -> { stone: 4 }
    tower.hp = tower.maxHp * 0.5;
    expect(getRepairCost(tower)).toEqual({ stone: 4 });

    // 50% missing HP on Hovel (cost { wood: 8 }) -> { wood: 2 }
    hovel.hp = hovel.maxHp * 0.5;
    expect(getRepairCost(hovel)).toEqual({ wood: 2 });

    // Core buildings with empty cost tables
    keep.hp = keep.maxHp * 0.5; // missingFrac = 0.5 -> max(2, ceil(12 * 0.5)) = 6 stone
    expect(getRepairCost(keep)).toEqual({ stone: 6 });

    keep.hp = keep.maxHp - 10; // tiny scratch -> min 2 stone
    expect(getRepairCost(keep)).toEqual({ stone: 2 });

    stockpile.hp = stockpile.maxHp * 0.5; // max(2, ceil(10 * 0.5)) = 5 wood
    expect(getRepairCost(stockpile)).toEqual({ wood: 5 });

    granary.hp = granary.maxHp - 5; // min 2 wood
    expect(getRepairCost(granary)).toEqual({ wood: 2 });
  });

  it('repairs damaged Stone Wall, Gatehouse, Square Tower, and Hovel, deducts exact resources, emits audio/effects, and rejects invalid repairs', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    const wall = engine.placeBuilding('stone_wall', 6, 8).building!;
    const gate = engine.placeBuilding('gatehouse', 8, 8, 'ew').building!;
    const tower = engine.placeBuilding('square_tower', 11, 8).building!;
    const hovel = engine.placeBuilding('hovel', 6, 12).building!;

    // Drain initial build_place audio & effects
    engine.drainAudioEvents();
    state.effects.length = 0;

    // Reject full-HP repair
    const fullCheck = engine.canRepairBuilding(wall.id);
    expect(fullCheck.ok).toBe(false);
    expect(fullCheck.cost).toEqual({});
    expect(engine.repairBuilding(wall.id).ok).toBe(false);

    // Damage all 4 buildings to 50% HP
    wall.hp = wall.maxHp * 0.5; // cost: { stone: 1 }
    gate.hp = gate.maxHp * 0.5; // cost: { stone: 3, wood: 1 }
    tower.hp = tower.maxHp * 0.5; // cost: { stone: 4 }
    hovel.hp = hovel.maxHp * 0.5; // cost: { wood: 2 }

    // Reject when short on resources without mutating state
    const savedStone = state.resources.stone;
    const savedWood = state.resources.wood;
    state.resources.stone = 2; // Gatehouse needs 3 stone
    const shortCheck = canRepairBuilding(state, gate.id);
    expect(shortCheck.ok).toBe(false);
    expect(shortCheck.cost).toEqual({ stone: 3, wood: 1 });
    expect(shortCheck.reason).toContain('Not enough stone');
    const shortRepair = repairBuilding(state, gate.id);
    expect(shortRepair.ok).toBe(false);
    expect(gate.hp).toBe(gate.maxHp * 0.5);
    expect(state.resources.stone).toBe(2);

    // Restore resources and repair each building
    state.resources.stone = savedStone;
    state.resources.wood = savedWood;

    const stoneBefore = state.resources.stone;
    const woodBefore = state.resources.wood;

    const rWall = engine.repairBuilding(wall.id);
    const rGate = engine.repairBuilding(gate.id);
    const rTower = engine.repairBuilding(tower.id);
    const rHovel = engine.repairBuilding(hovel.id);

    expect(rWall).toEqual({ ok: true, cost: { stone: 1 } });
    expect(rGate).toEqual({ ok: true, cost: { stone: 3, wood: 1 } });
    expect(rTower).toEqual({ ok: true, cost: { stone: 4 } });
    expect(rHovel).toEqual({ ok: true, cost: { wood: 2 } });

    expect(wall.hp).toBe(wall.maxHp);
    expect(gate.hp).toBe(gate.maxHp);
    expect(tower.hp).toBe(tower.maxHp);
    expect(hovel.hp).toBe(hovel.maxHp);

    // Total deducted: stone = 1 + 3 + 4 = 8; wood = 1 + 2 = 3
    expect(state.resources.stone).toBe(stoneBefore - 8);
    expect(state.resources.wood).toBe(woodBefore - 3);

    // Audio & visual feedback emitted
    const audioKinds = engine.drainAudioEvents().map((e) => e.kind);
    expect(audioKinds.filter((k) => k === 'build_place')).toHaveLength(4);

    const dustEffects = state.effects.filter((e) => e.kind === 'dust');
    const popupEffects = state.effects.filter(
      (e) => e.kind === 'resource_popup' && e.text === 'Repaired',
    );
    expect(dustEffects).toHaveLength(4);
    expect(popupEffects).toHaveLength(4);

    // Gatehouse center is (8 + 0.5, 8 + 0.5)
    expect(
      popupEffects.some((e) => e.x === gate.x + 0.5 && e.y === gate.y + 0.5),
    ).toBe(true);
  });
});

describe('Phase 9 — Collapsed Rubble Blueprint Memory & Reconstruction', () => {
  it('stamps collapsedBuilding metadata onto all rubble patches and reconstructs an "ns" Gatehouse & Stone Wall identically', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    // Place a 2x2 Gatehouse with explicit 'ns' orientation and a 1x1 Stone Wall
    const gate = engine.placeBuilding('gatehouse', 9, 8, 'ns').building!;
    const wall = engine.placeBuilding('stone_wall', 9, 7).building!;
    expect(gate.orientation).toBe('ns');

    // Collapse both via combat damageBuilding
    expect(damageBuilding(state, gate, gate.maxHp + 100)).toBe(true);
    expect(damageBuilding(state, wall, wall.maxHp + 100)).toBe(true);

    // Gatehouse footprint (9..10, 8..9) must have 4 rubble patches all carrying the exact blueprint
    const gateTiles: Array<[number, number]> = [
      [9, 8],
      [10, 8],
      [9, 9],
      [10, 9],
    ];
    for (const [tx, ty] of gateTiles) {
      const rubble = engine.getRubbleAt(tx, ty);
      expect(rubble).not.toBeNull();
      expect(rubble?.collapsedBuilding).toEqual({
        type: 'gatehouse',
        originX: 9,
        originY: 8,
        width: 2,
        height: 2,
        orientation: 'ns',
      });
    }

    // Stone wall rubble patch at (9, 7) carries stone_wall blueprint
    const wallRubble = getRubbleAt(state, 9, 7);
    expect(wallRubble?.collapsedBuilding).toEqual({
      type: 'stone_wall',
      originX: 9,
      originY: 7,
      width: 1,
      height: 1,
      orientation: undefined,
    });

    // canReconstructFromRubble works from a non-origin tile (10, 9) of the 2x2 Gatehouse
    const checkGate = engine.canReconstructFromRubble(10, 9);
    expect(checkGate.ok).toBe(true);
    expect(checkGate.blueprint?.type).toBe('gatehouse');
    expect(checkGate.blueprint?.orientation).toBe('ns');
    expect(checkGate.cost).toEqual(BUILDING_DEFS.gatehouse.cost);

    // Rejects gracefully when short on stone
    const savedStone = state.resources.stone;
    state.resources.stone = 2;
    const shortCheck = canReconstructFromRubble(state, 10, 9);
    expect(shortCheck.ok).toBe(false);
    expect(shortCheck.reason).toContain('Not enough stone');
    expect(reconstructFromRubble(state, 10, 9).ok).toBe(false);
    state.resources.stone = savedStone;

    engine.drainAudioEvents();
    state.effects.length = 0;

    // Reconstruct the 'ns' Gatehouse by clicking its bottom-right rubble tile (10, 9)
    const stoneBeforeGate = state.resources.stone;
    const woodBeforeGate = state.resources.wood;
    const rebuiltGateRes = engine.reconstructFromRubble(10, 9);
    expect(rebuiltGateRes.ok).toBe(true);
    const rebuiltGate = rebuiltGateRes.building!;
    expect(rebuiltGate.type).toBe('gatehouse');
    expect(rebuiltGate.x).toBe(9);
    expect(rebuiltGate.y).toBe(8);
    expect(rebuiltGate.orientation).toBe('ns');
    expect(rebuiltGate.hp).toBe(rebuiltGate.maxHp);

    // Exact cost deducted
    expect(state.resources.stone).toBe(stoneBeforeGate - 12);
    expect(state.resources.wood).toBe(woodBeforeGate - 4);

    // All 4 footprint rubble patches were cleared!
    for (const [tx, ty] of gateTiles) {
      expect(engine.getRubbleAt(tx, ty)).toBeNull();
    }
    // Stone wall rubble at (9, 7) is still intact until rebuilt
    expect(engine.getRubbleAt(9, 7)).not.toBeNull();

    // Emitted 'Rebuilt!' popup and 'build_place' audio
    expect(
      state.effects.some(
        (e) =>
          e.kind === 'resource_popup' &&
          e.text === 'Rebuilt!' &&
          e.x === 9.5 &&
          e.y === 8.5,
      ),
    ).toBe(true);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'build_place')).toBe(true);

    // Reconstruct the Stone Wall as well
    const rebuiltWallRes = engine.reconstructFromRubble(9, 7);
    expect(rebuiltWallRes.ok).toBe(true);
    expect(rebuiltWallRes.building?.type).toBe('stone_wall');
    expect(rebuiltWallRes.building?.x).toBe(9);
    expect(rebuiltWallRes.building?.y).toBe(7);
    expect(engine.getRubbleAt(9, 7)).toBeNull();

    // Non-rubble tile returns ok: false
    expect(engine.canReconstructFromRubble(2, 2).ok).toBe(false);
    expect(engine.reconstructFromRubble(2, 2).ok).toBe(false);
  });
});

describe('Phase 9 — One-Click Castle Restoration, HUD Counters & Gatehouse Auto Mode', () => {
  it('repairs multiple damaged buildings and reconstructs collapsed fortifications in one call with accurate counts', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 300;
    state.resources.wood = 300;

    // Build a castle section: Gatehouse, Square Tower, 3 Stone Walls, and a Hovel
    const gate = engine.placeBuilding('gatehouse', 9, 8, 'ns').building!;
    const tower = engine.placeBuilding('square_tower', 12, 8).building!;
    const wall1 = engine.placeBuilding('stone_wall', 8, 8).building!;
    const wall2 = engine.placeBuilding('stone_wall', 7, 8).building!;
    const wall3 = engine.placeBuilding('stone_wall', 6, 8).building!;
    const hovel = engine.placeBuilding('hovel', 6, 12).building!;

    // Initially nothing damaged or breached
    expect(countDamagedOrBreached(state)).toEqual({ damagedCount: 0, breachedCount: 0 });
    expect(engine.countDamagedOrBreached()).toEqual({ damagedCount: 0, breachedCount: 0 });

    // Damage tower, wall1, and hovel; collapse gatehouse (4 rubble tiles) and wall2 & wall3 (2 rubble tiles)
    tower.hp = tower.maxHp * 0.4;
    wall1.hp = wall1.maxHp * 0.5;
    hovel.hp = hovel.maxHp * 0.5;

    expect(damageBuilding(state, gate, gate.maxHp + 50)).toBe(true);
    expect(damageBuilding(state, wall2, wall2.maxHp + 50)).toBe(true);
    expect(damageBuilding(state, wall3, wall3.maxHp + 50)).toBe(true);

    // 4 + 1 + 1 = 6 rubble patches, deduplicated into 3 unique collapsed structures!
    expect(state.rubble).toHaveLength(6);
    expect(countDamagedOrBreached(state)).toEqual({
      damagedCount: 3,
      breachedCount: 3,
    });

    // Execute One-Click Castle Restoration
    const summary = engine.repairAndRebuildAll();
    expect(summary).toEqual({
      repairedCount: 3,
      rebuiltCount: 3,
    });

    // All damaged structures restored to full HP
    expect(tower.hp).toBe(tower.maxHp);
    expect(wall1.hp).toBe(wall1.maxHp);
    expect(hovel.hp).toBe(hovel.maxHp);

    // All 3 collapsed structures rebuilt at their exact origins & orientation
    const restoredGate = state.buildings.find(
      (b) => b.type === 'gatehouse' && b.x === 9 && b.y === 8,
    );
    expect(restoredGate).toBeDefined();
    expect(restoredGate?.orientation).toBe('ns');
    expect(state.buildings.some((b) => b.type === 'stone_wall' && b.x === 7 && b.y === 8)).toBe(
      true,
    );
    expect(state.buildings.some((b) => b.type === 'stone_wall' && b.x === 6 && b.y === 8)).toBe(
      true,
    );

    // Rubble completely cleared and HUD badge counts drop to 0
    expect(state.rubble).toHaveLength(0);
    expect(countDamagedOrBreached(state)).toEqual({ damagedCount: 0, breachedCount: 0 });
  });

  it('prioritizes fortifications over civilian buildings when resources are tight and exposes setGatehouseAutoMode on GameEngine', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    // Place Hovel first (lower id), then Gatehouse (higher id)
    const hovel = engine.placeBuilding('hovel', 6, 12).building!;
    const gate = engine.placeBuilding('gatehouse', 9, 8, 'ew').building!;

    // Verify setGatehouseAutoMode through GameEngine
    expect(engine.toggleGatehouse(gate.id)).toBe(false);
    expect(gate.gateManualLock).toBe(true);
    expect(engine.setGatehouseAutoMode(gate.id)).toBe(true);
    expect(gate.gateManualLock).toBe(false);
    expect(engine.setGatehouseAutoMode(hovel.id)).toBe(false);

    // Damage both to 50% HP:
    // Gatehouse repair costs { stone: 3, wood: 1 }; Hovel repair costs { wood: 2 }.
    hovel.hp = hovel.maxHp * 0.5;
    gate.hp = gate.maxHp * 0.5;

    // Give just enough stone (3) and wood (2) so Gatehouse MUST be prioritized first (leaving 1 wood, not enough for Hovel's 2 wood)
    state.resources.stone = 3;
    state.resources.wood = 2;

    const result = repairAndRebuildAll(state);
    expect(result).toEqual({ repairedCount: 1, rebuiltCount: 0 });
    expect(gate.hp).toBe(gate.maxHp);
    expect(hovel.hp).toBe(hovel.maxHp * 0.5);
    expect(state.resources.stone).toBe(0);
    expect(state.resources.wood).toBe(1);
    expect(countDamagedOrBreached(state)).toEqual({ damagedCount: 1, breachedCount: 0 });
  });
});
