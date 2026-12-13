import { describe, expect, it } from 'vitest';
import {
  getArrowAngle,
  getBuildingDepthKey,
  getPeasantDepthKey,
  getRotatedArrowAngle,
  getRotatedBuildingDepthKey,
  getRotatedPeasantDepthKey,
  getRotatedUnitDepthKey,
  getUnitDepthKey,
  rotateWallNeighbors,
} from '../src/render/animation';
import { rotateGrid, unrotateGrid } from '../src/sim/iso';
import type { Building, CameraRotation, Peasant, Projectile, Unit } from '../src/sim/types';
import { minimapToTileRotated, tileToMinimap, tileToMinimapRotated } from '../src/ui/minimap';

const ALL_ROTATIONS: readonly CameraRotation[] = [0, 1, 2, 3];

function makeBuilding(id: number, x: number, y: number, width = 2, height = 2): Building {
  return {
    id,
    type: 'gatehouse',
    x,
    y,
    width,
    height,
    hp: 300,
    maxHp: 300,
    workerIds: [],
    workProgress: 0,
    active: true,
    growthStage: 0,
    builtAtTick: 0,
    orientation: 'ew',
  };
}

function makePeasant(id: number, x: number, y: number): Peasant {
  return {
    id,
    x,
    y,
    direction: 'S',
    role: 'idle',
    state: 'idle_campfire',
    assignedBuildingId: null,
    targetX: x,
    targetY: y,
    path: [],
    pathIndex: 0,
    carrying: null,
    carryAmount: 0,
    workTimer: 0,
    animTimer: 0,
    speed: 2.2,
  };
}

function makeUnit(id: number, x: number, y: number, wallHeight = 0): Unit {
  return {
    id,
    type: 'archer',
    faction: 'player',
    x,
    y,
    direction: 'S',
    hp: 60,
    maxHp: 60,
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
}

describe('Phase 7 UI — Rotated Isometric Minimap Coordinate Math', () => {
  const MAP_W = 48;
  const MAP_H = 48;
  const CANVAS_SIZE = 148;

  it('round-trips tileToMinimapRotated <-> minimapToTileRotated accurately across all 4 rotations at corners and center', () => {
    const samples = [
      { x: 0, y: 0 },
      { x: 47, y: 0 },
      { x: 0, y: 47 },
      { x: 47, y: 47 },
      { x: 24, y: 24 },
      { x: 12, y: 35 },
      { x: 39, y: 8 },
    ];

    for (const rot of ALL_ROTATIONS) {
      for (const pt of samples) {
        const mini = tileToMinimapRotated(pt.x, pt.y, MAP_W, MAP_H, CANVAS_SIZE, rot);
        const back = minimapToTileRotated(mini.x, mini.y, MAP_W, MAP_H, CANVAS_SIZE, rot);

        expect(Math.abs(back.x - pt.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(back.y - pt.y)).toBeLessThanOrEqual(1);

        if (rot === 0) {
          expect(mini).toEqual(tileToMinimap(pt.x, pt.y, MAP_W, MAP_H, CANVAS_SIZE));
        }
      }
    }
  });

  it('places canonical North (0, 0) at Top (rot=0), Left (rot=1), Bottom (rot=2), and Right (rot=3) of the minimap diamond', () => {
    const mid = CANVAS_SIZE * 0.5;
    const n0 = tileToMinimapRotated(0, 0, MAP_W, MAP_H, CANVAS_SIZE, 0);
    const n1 = tileToMinimapRotated(0, 0, MAP_W, MAP_H, CANVAS_SIZE, 1);
    const n2 = tileToMinimapRotated(0, 0, MAP_W, MAP_H, CANVAS_SIZE, 2);
    const n3 = tileToMinimapRotated(0, 0, MAP_W, MAP_H, CANVAS_SIZE, 3);

    expect(n0.y).toBeLessThan(mid - 40);
    expect(Math.abs(n0.x - mid)).toBeLessThan(5);

    expect(n1.x).toBeLessThan(mid - 40);
    expect(Math.abs(n1.y - mid)).toBeLessThan(5);

    expect(n2.y).toBeGreaterThan(mid + 40);
    expect(Math.abs(n2.x - mid)).toBeLessThan(5);

    expect(n3.x).toBeGreaterThan(mid + 40);
    expect(Math.abs(n3.y - mid)).toBeLessThan(5);
  });

  it('clamps out-of-bounds minimap clicks safely inside [0, 47] across all 4 rotations', () => {
    const clicks = [
      { mx: -80, my: -80 },
      { mx: 0, my: 0 },
      { mx: CANVAS_SIZE, my: 0 },
      { mx: 0, my: CANVAS_SIZE },
      { mx: CANVAS_SIZE, my: CANVAS_SIZE },
      { mx: 400, my: 400 },
    ];

    for (const rot of ALL_ROTATIONS) {
      for (const click of clicks) {
        const tile = minimapToTileRotated(click.mx, click.my, MAP_W, MAP_H, CANVAS_SIZE, rot);
        expect(Number.isInteger(tile.x)).toBe(true);
        expect(Number.isInteger(tile.y)).toBe(true);
        expect(tile.x).toBeGreaterThanOrEqual(0);
        expect(tile.x).toBeLessThanOrEqual(MAP_W - 1);
        expect(tile.y).toBeGreaterThanOrEqual(0);
        expect(tile.y).toBeLessThanOrEqual(MAP_H - 1);
      }
    }
  });
});

describe('Phase 7 UI — Rotated Wall Neighbor Mapping & Entity Depth Sorting', () => {
  const MAP_W = 48;
  const MAP_H = 48;

  it('rotateWallNeighbors matches exact visual cardinal offsets verified directly against unrotateGrid across all 4 rotations', () => {
    const cx = 20;
    const cy = 24;

    const canonicalOffsets: Record<'n' | 'e' | 's' | 'w', [number, number]> = {
      n: [0, -1],
      e: [1, 0],
      s: [0, 1],
      w: [-1, 0],
    };

    const visualOffsets: Record<'n' | 'e' | 's' | 'w', [number, number]> = {
      n: [0, -1],
      e: [1, 0],
      s: [0, 1],
      w: [-1, 0],
    };

    // Test every single-neighbor mask and multi-neighbor masks across all 4 rotations
    const masks: Array<{ n: boolean; e: boolean; s: boolean; w: boolean }> = [
      { n: true, e: false, s: false, w: false },
      { n: false, e: true, s: false, w: false },
      { n: false, e: false, s: true, w: false },
      { n: false, e: false, s: false, w: true },
      { n: true, e: true, s: false, w: false },
      { n: false, e: true, s: true, w: false },
      { n: true, e: false, s: true, w: true },
    ];

    for (const rot of ALL_ROTATIONS) {
      const centerRot = rotateGrid(cx, cy, rot, MAP_W, MAP_H);

      for (const mask of masks) {
        const occupied = new Set<string>();
        for (const dir of ['n', 'e', 's', 'w'] as const) {
          if (mask[dir]) {
            const [dx, dy] = canonicalOffsets[dir];
            occupied.add(`${cx + dx},${cy + dy}`);
          }
        }

        const expectedVisual = { n: false, e: false, s: false, w: false };
        for (const vDir of ['n', 'e', 's', 'w'] as const) {
          const [drx, dry] = visualOffsets[vDir];
          const worldNeighbor = unrotateGrid(
            centerRot.gx + drx,
            centerRot.gy + dry,
            rot,
            MAP_W,
            MAP_H,
          );
          const wx = Math.round(worldNeighbor.gx);
          const wy = Math.round(worldNeighbor.gy);
          expectedVisual[vDir] = occupied.has(`${wx},${wy}`);
        }

        expect(rotateWallNeighbors(mask, rot)).toEqual(expectedVisual);
      }
    }
  });

  it('orders getRotatedBuildingDepthKey, getRotatedPeasantDepthKey, and getRotatedUnitDepthKey back-to-front at all 4 rotations', () => {
    const bBackNW = makeBuilding(1, 5, 5, 2, 2);
    const bFrontSE = makeBuilding(2, 38, 38, 2, 2);
    const bCornerNE = makeBuilding(3, 38, 5, 2, 2);
    const bCornerSW = makeBuilding(4, 5, 38, 2, 2);

    // Rotation 0 matches canonical depth keys exactly
    expect(getRotatedBuildingDepthKey(bBackNW, 0, MAP_W, MAP_H)).toBe(getBuildingDepthKey(bBackNW));
    expect(getRotatedBuildingDepthKey(bBackNW, 0, MAP_W, MAP_H)).toBeLessThan(
      getRotatedBuildingDepthKey(bFrontSE, 0, MAP_W, MAP_H),
    );

    // Rotation 2 (180°): SE is now farthest back, NW is closest front
    expect(getRotatedBuildingDepthKey(bFrontSE, 2, MAP_W, MAP_H)).toBeLessThan(
      getRotatedBuildingDepthKey(bBackNW, 2, MAP_W, MAP_H),
    );

    // Rotation 1 (90° CW): NE (38, 5) is farthest back, SW (5, 38) is closest front
    expect(getRotatedBuildingDepthKey(bCornerNE, 1, MAP_W, MAP_H)).toBeLessThan(
      getRotatedBuildingDepthKey(bCornerSW, 1, MAP_W, MAP_H),
    );

    // Rotation 3 (270° CW): SW (5, 38) is farthest back, NE (38, 5) is closest front
    expect(getRotatedBuildingDepthKey(bCornerSW, 3, MAP_W, MAP_H)).toBeLessThan(
      getRotatedBuildingDepthKey(bCornerNE, 3, MAP_W, MAP_H),
    );

    // Peasant depth keys reverse properly on 180° rotation and match canonical at rot=0
    const pA = makePeasant(10, 6, 6);
    const pB = makePeasant(11, 40, 40);
    expect(getRotatedPeasantDepthKey(pA, 0, MAP_W, MAP_H)).toBe(getPeasantDepthKey(pA));
    expect(getRotatedPeasantDepthKey(pA, 0, MAP_W, MAP_H)).toBeLessThan(
      getRotatedPeasantDepthKey(pB, 0, MAP_W, MAP_H),
    );
    expect(getRotatedPeasantDepthKey(pB, 2, MAP_W, MAP_H)).toBeLessThan(
      getRotatedPeasantDepthKey(pA, 2, MAP_W, MAP_H),
    );

    // Military unit depth keys preserve wall-garrison elevation priority at ALL 4 rotations
    const wallAtCenter = makeBuilding(50, 24, 24, 1, 1);
    const groundUnit = makeUnit(20, 24, 24, 0);
    const garrisonArcher = makeUnit(21, 24, 24, 1);

    expect(getRotatedUnitDepthKey(garrisonArcher, 0, MAP_W, MAP_H)).toBe(
      getUnitDepthKey(garrisonArcher),
    );

    for (const rot of ALL_ROTATIONS) {
      const wallKey = getRotatedBuildingDepthKey(wallAtCenter, rot, MAP_W, MAP_H);
      const groundKey = getRotatedUnitDepthKey(groundUnit, rot, MAP_W, MAP_H);
      const garrisonKey = getRotatedUnitDepthKey(garrisonArcher, rot, MAP_W, MAP_H);

      expect(groundKey).toBeGreaterThan(wallKey);
      expect(garrisonKey).toBeGreaterThan(groundKey);
    }

    // Opposite corners order correctly for units at all 4 rotations
    const uNE = makeUnit(30, 40, 6, 0);
    const uSW = makeUnit(31, 6, 40, 0);
    expect(getRotatedUnitDepthKey(uNE, 1, MAP_W, MAP_H)).toBeLessThan(
      getRotatedUnitDepthKey(uSW, 1, MAP_W, MAP_H),
    );
    expect(getRotatedUnitDepthKey(uSW, 3, MAP_W, MAP_H)).toBeLessThan(
      getRotatedUnitDepthKey(uNE, 3, MAP_W, MAP_H),
    );
  });

  it('getRotatedArrowAngle matches canonical getArrowAngle at rot=0 and rotates horizontal flight tangent accurately at rot=2', () => {
    const proj: Projectile = {
      id: 1,
      kind: 'arrow',
      faction: 'player',
      sourceUnitId: 1,
      targetUnitId: 2,
      targetBuildingId: null,
      startX: 10,
      startY: 20,
      startZ: 0,
      targetX: 20,
      targetY: 20,
      targetZ: 0,
      x: 15,
      y: 20,
      z: 0,
      progress: 0.5, // apex (dz/dt = 0)
      duration: 1,
      arcHeight: 2,
      damage: 10,
    };

    const a0 = getRotatedArrowAngle(proj, 0, MAP_W, MAP_H);
    expect(a0).toBeCloseTo(getArrowAngle(proj), 9);

    // At apex (dz/dt = 0), rot=2 reverses horizontal & vertical screen velocity by PI radians
    const a2 = getRotatedArrowAngle(proj, 2, MAP_W, MAP_H);
    const dot = Math.cos(a0) * Math.cos(a2) + Math.sin(a0) * Math.sin(a2);
    expect(dot).toBeCloseTo(-1, 6);
  });
});
