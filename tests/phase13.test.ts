import { describe, expect, it } from 'vitest';
import {
  UNIT_DEFS,
  commandUnitsMove,
  recruitUnit,
  spawnUnit,
} from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import { findUnitPath, isTileWalkable } from '../src/sim/pathfinding';
import type { MapData, SimState, Tile } from '../src/sim/types';

function makeFlatGrassMap(width = 32, height = 32): MapData {
  const tiles: Tile[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      tiles.push({
        x,
        y,
        terrain: 'grass',
        elevation: 0,
        wood: 0,
        stone: 0,
        variant: (x + y) % 4,
        passable: true,
        buildable: true,
      });
    }
  }
  return {
    width,
    height,
    seed: 42,
    tiles,
    keepSite: { x: Math.floor(width / 2), y: Math.floor(height / 2) },
  };
}

function stepSeconds(engine: GameEngine, seconds: number): void {
  const ticks = Math.round(seconds * 10);
  for (let i = 0; i < ticks; i++) {
    engine.step(0.1);
  }
}

function findValidSpot(
  engine: GameEngine,
  type: Parameters<GameEngine['placeBuilding']>[0],
  anchor: { x: number; y: number },
): { x: number; y: number } | null {
  for (let r = 2; r <= 18; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const tx = anchor.x + dx;
        const ty = anchor.y + dy;
        if (engine.canPlaceBuilding(type, tx, ty).valid) {
          return { x: tx, y: ty };
        }
      }
    }
  }
  return null;
}

describe('Phase 13 — Effortless Gatehouse Climbing, Rooftop Spread & Unreachable Hint', () => {
  it('allows friendly troops to climb directly onto a Gatehouse via internal turret stairs (no Stone Stairs needed) and walk onto connected walls & towers', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 250;
    state.resources.wood = 200;

    // Gatehouse at (10, 8)..(11, 9) connected to stone_wall (12..13, 8) and square_tower (14..15, 8..9)
    const gateRes = engine.placeBuilding('gatehouse', 10, 8, 'ew');
    expect(gateRes.ok).toBe(true);
    const gate = gateRes.building!;
    expect(engine.placeWallLine(12, 8, 13, 8).placed).toHaveLength(2);
    expect(engine.placeBuilding('square_tower', 14, 8).ok).toBe(true);

    // Close gatehouse and verify NO stone_stairs exist anywhere
    expect(engine.toggleGatehouse(gate.id)).toBe(false);
    expect(state.buildings.some((b) => b.type === 'stone_stairs')).toBe(false);

    // Player archer on ground at (8, 11) marches onto the Square Tower rooftop at (14, 8) via gatehouse turret stairs
    const archer = spawnUnit(state, 'archer', 'player', 8, 11);
    const towerPath = findUnitPath(state, archer, { x: 14, y: 8 });
    expect(towerPath.length).toBeGreaterThan(0);
    expect(towerPath[towerPath.length - 1]).toEqual({ x: 14, y: 8 });

    engine.selectUnits([archer.id]);
    expect(engine.commandSelectedMove({ x: 14, y: 8 })).toBe(1);
    stepSeconds(engine, 6);

    expect(Math.round(archer.x)).toBe(14);
    expect(Math.round(archer.y)).toBe(8);
    expect(archer.wallHeight).toBe(2);

    // Enemy unit is still strictly blocked from climbing the closed gatehouse or tower
    const enemy = engine.spawnEnemyUnit('spearman', 10, 6);
    expect(findUnitPath(state, enemy, { x: 14, y: 8 })).toEqual([]);
    expect(findUnitPath(state, enemy, { x: 10, y: 8 })).toEqual([]);
  });

  it('spreads multiple troops neatly across distinct battlement tiles on a Square Tower and connected walls', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 250;
    state.resources.wood = 200;

    // Gatehouse (10, 8) + wall (12, 8) + 2x2 Square Tower (13..14, 8..9)
    expect(engine.placeBuilding('gatehouse', 10, 8, 'ew').ok).toBe(true);
    expect(engine.placeBuilding('stone_wall', 12, 8).ok).toBe(true);
    expect(engine.placeBuilding('square_tower', 13, 8).ok).toBe(true);

    const archers = [
      spawnUnit(state, 'archer', 'player', 9, 12),
      spawnUnit(state, 'archer', 'player', 10, 12),
      spawnUnit(state, 'archer', 'player', 11, 12),
      spawnUnit(state, 'archer', 'player', 12, 12),
    ];

    const commanded = commandUnitsMove(
      state,
      archers.map((a) => a.id),
      { x: 13, y: 8 },
    );
    expect(commanded).toBe(4);

    stepSeconds(engine, 6);

    const occupied = new Set(archers.map((a) => `${Math.round(a.x)},${Math.round(a.y)}`));
    expect(occupied.size).toBe(4);
    for (const a of archers) {
      expect(a.wallHeight).toBe(2);
    }
  });

  it('pushes a helpful Scribe alert when a ground soldier is ordered onto an isolated wall with no stairs or gatehouse', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 100;

    expect(engine.placeBuilding('stone_wall', 6, 6).ok).toBe(true);
    const archer = spawnUnit(state, 'archer', 'player', 6, 9);

    const commanded = commandUnitsMove(state, [archer.id], { x: 6, y: 6 });
    expect(commanded).toBe(0);
    expect(
      state.popularity.alerts.some((a) =>
        a.message.includes('Attach Stone Stairs or a Gatehouse so troops can climb onto walls!'),
      ),
    ).toBe(true);
  });
});

describe('Phase 13 — Expanded Arsenal, Dual-Output Workshops & 3 New Barracks Units', () => {
  it('crafts crossbows, pikes, and maces alongside bows, spears, and swords in workshops', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;
    state.resources.wood = 200;
    state.resources.stone = 100;
    state.resources.gold = 400;
    engine.setRationLevel('none');
    state.popularity.score = 80;

    expect(state.resources.crossbows).toBe(3);
    expect(state.resources.pikes).toBe(2);
    expect(state.resources.maces).toBe(2);

    const stockpile = state.buildings.find((b) => b.type === 'stockpile')!;
    const armourySpot = findValidSpot(engine, 'armoury', stockpile)!;
    expect(engine.placeBuilding('armoury', armourySpot.x, armourySpot.y).ok).toBe(true);

    const fletcherSpot = findValidSpot(engine, 'fletcher', stockpile)!;
    expect(engine.placeBuilding('fletcher', fletcherSpot.x, fletcherSpot.y).ok).toBe(true);

    const poleturnerSpot = findValidSpot(engine, 'poleturner', stockpile)!;
    expect(engine.placeBuilding('poleturner', poleturnerSpot.x, poleturnerSpot.y).ok).toBe(true);

    const blacksmithSpot = findValidSpot(engine, 'blacksmith', stockpile)!;
    expect(engine.placeBuilding('blacksmith', blacksmithSpot.x, blacksmithSpot.y).ok).toBe(true);

    const xbowsBefore = state.resources.crossbows;
    const pikesBefore = state.resources.pikes;
    const macesBefore = state.resources.maces;

    for (let i = 0; i < 600; i++) {
      engine.step(0.1);
      if (
        state.resources.crossbows > xbowsBefore &&
        state.resources.pikes > pikesBefore &&
        state.resources.maces > macesBefore
      ) {
        break;
      }
    }

    expect(state.resources.crossbows).toBeGreaterThan(xbowsBefore);
    expect(state.resources.pikes).toBeGreaterThan(pikesBefore);
    expect(state.resources.maces).toBeGreaterThan(macesBefore);
  });

  it('recruits crossbowman, maceman, and pikeman with exact stats and fires bolt projectiles', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.wood = 200;
    state.resources.stone = 200;
    state.resources.gold = 300;

    expect(engine.placeBuilding('barracks', 10, 10).ok).toBe(true);

    const xbowRes = recruitUnit(state, 'crossbowman');
    const maceRes = recruitUnit(state, 'maceman');
    const pikeRes = recruitUnit(state, 'pikeman');

    expect(xbowRes.ok).toBe(true);
    expect(maceRes.ok).toBe(true);
    expect(pikeRes.ok).toBe(true);

    expect(xbowRes.unit!.maxHp).toBe(UNIT_DEFS.crossbowman.maxHp);
    expect(maceRes.unit!.maxHp).toBe(UNIT_DEFS.maceman.maxHp);
    expect(pikeRes.unit!.maxHp).toBe(UNIT_DEFS.pikeman.maxHp);

    expect(state.resources.crossbows).toBe(2);
    expect(state.resources.maces).toBe(1);
    expect(state.resources.pikes).toBe(1);
    expect(state.population).toBe(5);

    // Crossbowman fires 'bolt' projectiles at nearby enemy
    const xbow = xbowRes.unit!;
    xbow.x = 6;
    xbow.y = 6;
    engine.spawnEnemyUnit('spearman', 11, 6);

    let sawBolt = false;
    for (let i = 0; i < 30; i++) {
      engine.step(0.1);
      if (state.projectiles.some((p) => p.kind === 'bolt')) {
        sawBolt = true;
        break;
      }
    }
    expect(sawBolt).toBe(true);
  });
});

describe('Phase 13 — Living Castle Pets & Valley Wildlife', () => {
  it('spawns 2 hounds, 2 sheep, and 4 deer that wander safely on walkable tiles and stay out of water/solid buildings', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    expect(state.animals).toHaveLength(8);
    expect(state.animals.filter((a) => a.kind === 'hound')).toHaveLength(2);
    expect(state.animals.filter((a) => a.kind === 'sheep')).toHaveLength(2);
    expect(state.animals.filter((a) => a.kind === 'deer')).toHaveLength(4);

    const startPositions = state.animals.map((a) => ({ x: a.x, y: a.y }));

    stepSeconds(engine, 8);

    const movedAny = state.animals.some(
      (a, idx) =>
        Math.hypot(a.x - startPositions[idx].x, a.y - startPositions[idx].y) > 0.2,
    );
    expect(movedAny).toBe(true);

    for (const animal of state.animals) {
      expect(isTileWalkable(state, Math.round(animal.x), Math.round(animal.y))).toBe(true);
    }
  });
});
