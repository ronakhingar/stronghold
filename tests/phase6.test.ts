import { describe, expect, it } from 'vitest';
import {
  detectPreferredOrientation,
  isRotatableBuilding,
  placeBuilding,
} from '../src/sim/buildings';
import { spawnUnit } from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import { findUnitPath, getTileWallHeight } from '../src/sim/pathfinding';
import type { Building, SimState } from '../src/sim/types';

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

function stepSeconds(engine: GameEngine, seconds: number, chunk = 0.1): void {
  const fullSteps = Math.floor(seconds / chunk);
  const remainder = seconds - fullSteps * chunk;
  for (let i = 0; i < fullSteps; i++) {
    engine.step(chunk);
  }
  if (remainder > 1e-6) {
    engine.step(remainder);
  }
}

function pathTouchesBuilding(
  path: ReadonlyArray<{ x: number; y: number }>,
  building: Building,
): boolean {
  return path.some(
    (p) =>
      p.x >= building.x &&
      p.x < building.x + building.width &&
      p.y >= building.y &&
      p.y < building.y + building.height,
  );
}

describe('Phase 6 — Dual-Axis Rotatable Gatehouses & Stone Stairs', () => {
  it('identifies rotatable building types and preserves explicit ew/ns orientations cleanly', () => {
    expect(isRotatableBuilding('gatehouse')).toBe(true);
    expect(isRotatableBuilding('stone_stairs')).toBe(true);
    expect(isRotatableBuilding('stone_wall')).toBe(false);
    expect(isRotatableBuilding('square_tower')).toBe(false);
    expect(isRotatableBuilding('hovel')).toBe(false);
    expect(isRotatableBuilding('barracks')).toBe(false);

    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    // Explicit 'ew' and 'ns' Gatehouses via GameEngine.placeBuilding
    const ewGate = engine.placeBuilding('gatehouse', 2, 2, 'ew');
    const nsGate = engine.placeBuilding('gatehouse', 6, 2, 'ns');
    expect(ewGate.ok).toBe(true);
    expect(nsGate.ok).toBe(true);
    expect(ewGate.building?.orientation).toBe('ew');
    expect(nsGate.building?.orientation).toBe('ns');

    // Explicit 'ew' and 'ns' Stone Stairs via GameEngine.placeBuilding and direct placeBuilding
    const ewStairs = engine.placeBuilding('stone_stairs', 2, 6, 'ew');
    const nsStairs = placeBuilding(state, 'stone_stairs', 4, 6, 'ns');
    expect(ewStairs.ok).toBe(true);
    expect(nsStairs.ok).toBe(true);
    expect(ewStairs.building?.orientation).toBe('ew');
    expect(nsStairs.building?.orientation).toBe('ns');

    // Non-rotatable buildings do not receive an orientation and default to 'ew' in detector
    const wall = engine.placeBuilding('stone_wall', 2, 9);
    const tower = engine.placeBuilding('square_tower', 4, 9);
    expect(wall.ok).toBe(true);
    expect(tower.ok).toBe(true);
    expect(wall.building?.orientation).toBeUndefined();
    expect(tower.building?.orientation).toBeUndefined();
    expect(detectPreferredOrientation(state, 'stone_wall', 10, 10)).toBe('ew');
    expect(detectPreferredOrientation(state, 'hovel', 10, 10)).toBe('ew');
  });

  it('auto-snaps Gatehouse and Stone Stairs orientation via detectPreferredOrientation', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    // 1. Open ground defaults to 'ew'
    expect(detectPreferredOrientation(state, 'gatehouse', 4, 4)).toBe('ew');
    expect(detectPreferredOrientation(state, 'stone_stairs', 4, 4)).toBe('ew');

    // 2. East-West wall line with a 2-tile gap at (4..5, 4) -> Gatehouse snaps to 'ew'
    engine.placeWallLine(1, 4, 3, 4);
    engine.placeWallLine(6, 4, 8, 4);
    expect(detectPreferredOrientation(state, 'gatehouse', 4, 4)).toBe('ew');

    const autoEwGate = engine.placeBuilding('gatehouse', 4, 4);
    expect(autoEwGate.ok).toBe(true);
    expect(autoEwGate.building?.orientation).toBe('ew');

    // Explicit override still wins even when flanked East-West
    engine.demolishBuilding(autoEwGate.building!.id);
    const overriddenGate = engine.placeBuilding('gatehouse', 4, 4, 'ns');
    expect(overriddenGate.ok).toBe(true);
    expect(overriddenGate.building?.orientation).toBe('ns');

    // 3. North-South wall line with a 2-tile gap at (24, 4..5) -> Gatehouse snaps to 'ns'
    engine.placeWallLine(24, 1, 24, 3);
    engine.placeWallLine(24, 6, 24, 8);
    expect(detectPreferredOrientation(state, 'gatehouse', 24, 4)).toBe('ns');

    const autoNsGate = engine.placeBuilding('gatehouse', 24, 4);
    expect(autoNsGate.ok).toBe(true);
    expect(autoNsGate.building?.orientation).toBe('ns');

    // 4. Square Towers flanking North/South also drive 'ns' auto-detection
    expect(engine.placeBuilding('square_tower', 14, 1).ok).toBe(true);
    expect(engine.placeBuilding('square_tower', 14, 5).ok).toBe(true);
    expect(detectPreferredOrientation(state, 'gatehouse', 14, 3)).toBe('ns');

    // 5. Stone Stairs auto-detection: Y-axis adjacency -> 'ns', X-axis adjacency -> 'ew'
    // Adjacent to East-West wall (2, 4) from north at (2, 3) => Y-axis adjacency => 'ns'
    expect(detectPreferredOrientation(state, 'stone_stairs', 2, 3)).toBe('ns');
    const autoNsStairs = engine.placeBuilding('stone_stairs', 2, 3);
    expect(autoNsStairs.ok).toBe(true);
    expect(autoNsStairs.building?.orientation).toBe('ns');

    // Adjacent to North-South wall (24, 2) from west at (23, 2) => X-axis adjacency => 'ew'
    expect(detectPreferredOrientation(state, 'stone_stairs', 23, 2)).toBe('ew');
    const autoEwStairs = engine.placeBuilding('stone_stairs', 23, 2);
    expect(autoEwStairs.ok).toBe(true);
    expect(autoEwStairs.building?.orientation).toBe('ew');
  });

  it('seals an L-shaped corner fortress with both ew & ns Gatehouses and supports continuous archer wall patrols', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 300;
    state.resources.wood = 200;

    // Build an airtight northwest corner fortress enclosing [0..8, 0..8]:
    // - South wall along y = 9: walls (0..3, 9), EW Gatehouse at (4, 9) [4..5, 9..10], walls (6..9, 9)
    // - East wall along x = 9: walls (9, 0..3), NS Gatehouse at (9, 4) [9..10, 4..5], walls (9, 6..8)
    expect(engine.placeWallLine(0, 9, 3, 9).placed).toHaveLength(4);
    expect(engine.placeWallLine(6, 9, 9, 9).placed).toHaveLength(4);
    expect(engine.placeWallLine(9, 0, 9, 3).placed).toHaveLength(4);
    expect(engine.placeWallLine(9, 6, 9, 8).placed).toHaveLength(3);

    // Auto-snapped perpendicular Gatehouses
    const southGateRes = engine.placeBuilding('gatehouse', 4, 9);
    const eastGateRes = engine.placeBuilding('gatehouse', 9, 4);
    expect(southGateRes.ok).toBe(true);
    expect(eastGateRes.ok).toBe(true);

    const southGate = southGateRes.building!;
    const eastGate = eastGateRes.building!;
    expect(southGate.orientation).toBe('ew');
    expect(eastGate.orientation).toBe('ns');
    expect(southGate.gateOpen).toBe(true);
    expect(eastGate.gateOpen).toBe(true);

    // Place 'ns' Stone Stairs inside the South wall at (2, 8)
    const southStairsRes = engine.placeBuilding('stone_stairs', 2, 8);
    expect(southStairsRes.ok).toBe(true);
    expect(southStairsRes.building?.orientation).toBe('ns');

    const invader = spawnUnit(state, 'swordsman', 'enemy', 12, 12);
    const courtyardGoal = { x: 4, y: 4 };

    // 1. Both gates open -> enemy can enter courtyard
    const pathBothOpen = findUnitPath(state, invader, courtyardGoal);
    expect(pathBothOpen.length).toBeGreaterThan(0);
    expect(pathBothOpen[pathBothOpen.length - 1]).toEqual(courtyardGoal);

    // 2. Close South ('ew') Gatehouse only -> enemy routes through open East ('ns') Gatehouse
    expect(engine.toggleGatehouse(southGate.id)).toBe(false);
    expect(southGate.gateOpen).toBe(false);
    expect(eastGate.gateOpen).toBe(true);

    const pathViaEast = findUnitPath(state, invader, courtyardGoal);
    expect(pathViaEast.length).toBeGreaterThan(0);
    expect(pathViaEast[pathViaEast.length - 1]).toEqual(courtyardGoal);
    expect(pathTouchesBuilding(pathViaEast, eastGate)).toBe(true);
    expect(pathTouchesBuilding(pathViaEast, southGate)).toBe(false);

    // 3. Re-open South ('ew') Gatehouse and close East ('ns') Gatehouse -> enemy routes through South Gatehouse
    expect(engine.toggleGatehouse(southGate.id)).toBe(true);
    expect(engine.toggleGatehouse(eastGate.id)).toBe(false);
    expect(southGate.gateOpen).toBe(true);
    expect(eastGate.gateOpen).toBe(false);

    const pathViaSouth = findUnitPath(state, invader, courtyardGoal);
    expect(pathViaSouth.length).toBeGreaterThan(0);
    expect(pathViaSouth[pathViaSouth.length - 1]).toEqual(courtyardGoal);
    expect(pathTouchesBuilding(pathViaSouth, southGate)).toBe(true);
    expect(pathTouchesBuilding(pathViaSouth, eastGate)).toBe(false);

    // 4. Close BOTH Gatehouses -> enemy ground pathfinding is completely blocked from all exterior approaches
    expect(engine.toggleGatehouse(southGate.id)).toBe(false);
    expect(southGate.gateOpen).toBe(false);
    expect(eastGate.gateOpen).toBe(false);

    expect(findUnitPath(state, invader, courtyardGoal)).toEqual([]);
    const southRaider = spawnUnit(state, 'spearman', 'enemy', 5, 13);
    const eastRaider = spawnUnit(state, 'spearman', 'enemy', 13, 5);
    expect(findUnitPath(state, southRaider, courtyardGoal)).toEqual([]);
    expect(findUnitPath(state, eastRaider, courtyardGoal)).toEqual([]);

    // Clear test raiders so live archer patrol movement is uninterrupted by combat targeting
    state.units = state.units.filter((u) => u.faction === 'player');

    // 5. Player Archer climbs 'ns' Stone Stairs and patrols across the continuous wall
    //    AND BOTH perpendicular closed Gatehouses ('ew' South + 'ns' East) seamlessly
    const archer = spawnUnit(state, 'archer', 'player', 2, 7);
    expect(archer.wallHeight).toBe(0);

    const northBattlementGoal = { x: 9, y: 1 };
    const patrolPath = findUnitPath(state, archer, northBattlementGoal);
    expect(patrolPath.length).toBeGreaterThan(0);
    expect(patrolPath[patrolPath.length - 1]).toEqual(northBattlementGoal);
    // Must climb via 'ns' South stairs (2, 8) and traverse both perpendicular closed Gatehouses
    expect(patrolPath.some((p) => p.x === 2 && p.y === 8)).toBe(true);
    expect(pathTouchesBuilding(patrolPath, southGate)).toBe(true);
    expect(pathTouchesBuilding(patrolPath, eastGate)).toBe(true);

    // Execute live movement along the full patrol route across both closed Gatehouses
    engine.selectUnits([archer.id]);
    expect(engine.commandSelectedMove(northBattlementGoal)).toBe(1);
    stepSeconds(engine, 14);

    expect(Math.round(archer.x)).toBe(9);
    expect(Math.round(archer.y)).toBe(1);
    expect(archer.wallHeight).toBe(1);
    expect(getTileWallHeight(state, 9, 1)).toBe(1);

    // 6. Now place perpendicular 'ew' East Stone Stairs at (8, 2) and verify archer can descend,
    //    and a second archer can ascend 'ew' East stairs and patrol south across both closed Gatehouses
    const eastStairsRes = engine.placeBuilding('stone_stairs', 8, 2);
    expect(eastStairsRes.ok).toBe(true);
    expect(eastStairsRes.building?.orientation).toBe('ew');

    const descendPath = findUnitPath(state, archer, { x: 7, y: 2 });
    expect(descendPath.length).toBeGreaterThan(0);
    expect(descendPath.some((p) => p.x === 8 && p.y === 2)).toBe(true);

    expect(engine.commandSelectedMove({ x: 7, y: 2 })).toBe(1);
    stepSeconds(engine, 5);

    expect(Math.round(archer.x)).toBe(7);
    expect(Math.round(archer.y)).toBe(2);
    expect(archer.wallHeight).toBe(0);

    // Remove south stairs briefly to verify reverse climb via 'ew' east stairs -> across both closed Gatehouses
    expect(engine.demolishBuilding(southStairsRes.building!.id)).toBe(true);
    const reversePatrol = findUnitPath(state, archer, { x: 1, y: 9 });
    expect(reversePatrol.length).toBeGreaterThan(0);
    expect(reversePatrol.some((p) => p.x === 8 && p.y === 2)).toBe(true);
    expect(pathTouchesBuilding(reversePatrol, eastGate)).toBe(true);
    expect(pathTouchesBuilding(reversePatrol, southGate)).toBe(true);
  });
});
