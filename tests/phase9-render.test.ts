import { describe, expect, it, vi } from 'vitest';
import { getUnitVisualWallHeight } from '../src/render/animation';
import { drawUnit, UNIT_WALL_ELEVATION_PX } from '../src/render/unitRenderer';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import type { SimState, Unit } from '../src/sim/types';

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

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 1,
    type: 'archer',
    faction: 'player',
    x: 5,
    y: 5,
    direction: 'SE',
    hp: 65,
    maxHp: 65,
    state: 'idle',
    wallHeight: 0,
    path: [],
    pathIndex: 0,
    targetUnitId: null,
    targetBuildingId: null,
    moveTarget: null,
    attackTimer: 0,
    animTimer: 0.25,
    attackAnimTimer: 0,
    selected: false,
    ...overrides,
  };
}

describe('Phase 9 Render — 3D Stair Climbing & Visual Wall Height', () => {
  it('returns 0 when unit is standing on flat open ground', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    const unit = makeUnit({ x: 4, y: 4, wallHeight: 0 });
    expect(getUnitVisualWallHeight(unit, state)).toBe(0);
  });

  it('smoothly increases visual height along stone_stairs toward adjacent wall (ew & ns)', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;

    // 'ew' wall at (10, 8), stairs at (11, 8) ascending West (-X) toward the wall
    engine.placeBuilding('stone_wall', 10, 8);
    engine.placeBuilding('stone_stairs', 11, 8, 'ew');

    const hStart = getUnitVisualWallHeight(makeUnit({ x: 11.45, y: 8, wallHeight: 0 }), state);
    const hMid = getUnitVisualWallHeight(makeUnit({ x: 11.0, y: 8, wallHeight: 0 }), state);
    const hTop = getUnitVisualWallHeight(makeUnit({ x: 10.55, y: 8, wallHeight: 0 }), state);

    expect(hStart).toBeGreaterThan(0);
    expect(hStart).toBeLessThan(hMid);
    expect(hMid).toBeLessThan(hTop);
    expect(hTop).toBeLessThanOrEqual(1);

    // 'ns' wall at (8, 10), stairs at (8, 11) ascending North (-Y) toward the wall
    engine.placeBuilding('stone_wall', 8, 10);
    engine.placeBuilding('stone_stairs', 8, 11, 'ns');

    const nsStart = getUnitVisualWallHeight(makeUnit({ x: 8, y: 11.45, wallHeight: 0 }), state);
    const nsMid = getUnitVisualWallHeight(makeUnit({ x: 8, y: 11.0, wallHeight: 0 }), state);
    const nsTop = getUnitVisualWallHeight(makeUnit({ x: 8, y: 10.55, wallHeight: 0 }), state);

    expect(nsStart).toBeGreaterThan(0);
    expect(nsStart).toBeLessThan(nsMid);
    expect(nsMid).toBeLessThan(nsTop);
    expect(nsTop).toBeLessThanOrEqual(1);
  });

  it('returns 1 on stone_wall and garrisoned gatehouse, and 0 when walking through open gatehouse', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;

    engine.placeBuilding('stone_wall', 6, 8);
    engine.placeBuilding('gatehouse', 9, 8, 'ew');

    expect(getUnitVisualWallHeight(makeUnit({ x: 6, y: 8, wallHeight: 1 }), state)).toBe(1);
    expect(getUnitVisualWallHeight(makeUnit({ x: 9.5, y: 8.5, wallHeight: 1 }), state)).toBe(1);
    // Walking through open gatehouse at ground level
    expect(getUnitVisualWallHeight(makeUnit({ x: 9.5, y: 8.5, wallHeight: 0 }), state)).toBe(0);
  });

  it('returns 2 on square_tower', () => {
    const engine = new GameEngine(makeFlatGrassMap());
    const state = engine.getState() as SimState;
    state.resources.stone = 200;

    engine.placeBuilding('square_tower', 12, 12);
    expect(getUnitVisualWallHeight(makeUnit({ x: 12.5, y: 12.5, wallHeight: 2 }), state)).toBe(2);
  });

  it('drawUnit lifts unit and grounded shadow by visualWallHeight * UNIT_WALL_ELEVATION_PX', () => {
    const translateCalls: Array<[number, number]> = [];
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn((x: number, y: number) => {
        translateCalls.push([x, y]);
      }),
      scale: vi.fn(),
      rotate: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      ellipse: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
    } as unknown as CanvasRenderingContext2D;

    const unit = makeUnit({ wallHeight: 0, state: 'dead', hp: 65 });
    // Use idle state so drawUnit executes
    const activeUnit = { ...unit, state: 'idle' as const };
    drawUnit(mockCtx, activeUnit, 100, 200, 0.5);

    const expectedY = Math.round(200 - 0.5 * UNIT_WALL_ELEVATION_PX);
    expect(translateCalls[0]).toEqual([100, expectedY]);
  });
});
