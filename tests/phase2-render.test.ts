import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS_8,
  getBuildingDepthKey,
  getPeasantDepthKey,
  getPeasantPose,
  vectorToDirection8,
  type Direction8 as RenderDirection8,
} from '../src/render/animation';
import { deltaToDirection8 } from '../src/sim/economy';
import type {
  Building,
  Direction8 as SimDirection8,
  Peasant,
  PeasantState,
} from '../src/sim/types';

function makePeasant(overrides: Partial<Peasant> = {}): Peasant {
  return {
    id: 1,
    x: 10,
    y: 10,
    direction: 'S',
    role: 'woodcutter',
    state: 'idle_campfire',
    assignedBuildingId: null,
    targetX: 10,
    targetY: 10,
    path: [],
    pathIndex: 0,
    carrying: null,
    carryAmount: 0,
    workTimer: 0,
    animTimer: 0.4,
    speed: 2.6,
    ...overrides,
  };
}

function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 1,
    type: 'hovel',
    x: 10,
    y: 10,
    width: 2,
    height: 2,
    hp: 180,
    maxHp: 180,
    workerIds: [],
    workProgress: 0,
    active: false,
    growthStage: 0,
    builtAtTick: 0,
    ...overrides,
  };
}

describe('Phase 2 Render Helpers — Direction8, Peasant Pose & Painter Depth Sorting', () => {
  it('maintains single-source Direction8 consistency between sim/types and render/animation', () => {
    // Compile-time bidirectional assignability check
    const fromSim: SimDirection8 = 'NE';
    const asRender: RenderDirection8 = fromSim;
    const backToSim: SimDirection8 = asRender;
    expect(backToSim).toBe('NE');

    // All 8 compass directions are present in canonical clockwise order
    expect(DIRECTIONS_8).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);

    // Verify grid-space deltaToDirection8 matches screen-space vectorToDirection8 projection
    const deltas: Array<[number, number]> = [
      [-1, -1],
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
    ];
    for (const [dx, dy] of deltas) {
      const simDir: SimDirection8 = deltaToDirection8(dx, dy);
      const screenDx = dx - dy;
      const screenDy = (dx + dy) * 0.5;
      const renderDir: RenderDirection8 = vectorToDirection8(screenDx, screenDy);
      expect(simDir).toBe(renderDir);
    }
  });

  it('computes finite deterministic 8-directional poses across all directions and states', () => {
    const states: readonly PeasantState[] = [
      'idle_campfire',
      'walking_to_work',
      'working',
      'hauling_to_storage',
    ];

    const backDirs = new Set<RenderDirection8>(['N', 'NE', 'NW']);
    const leftFlipDirs = new Set<RenderDirection8>(['W', 'NW', 'SW']);

    for (const dir of DIRECTIONS_8) {
      for (const state of states) {
        const peasant = makePeasant({
          direction: dir,
          state,
          carrying: state === 'hauling_to_storage' ? 'wood' : null,
          animTimer: 0.35,
        });
        const pose = getPeasantPose(peasant);

        expect(Number.isInteger(pose.frame)).toBe(true);
        expect(pose.frame).toBeGreaterThanOrEqual(0);
        expect(pose.frame).toBeLessThan(4);
        expect(Number.isFinite(pose.bobY)).toBe(true);
        expect(Number.isFinite(pose.swingAngle)).toBe(true);
        expect(pose.isFacingBack).toBe(backDirs.has(dir));
        expect(pose.flipX).toBe(leftFlipDirs.has(dir));

        if (state === 'idle_campfire') {
          expect(pose.swingAngle).toBe(0);
        }
      }
    }

    // Working state produces active swinging motion over time (including non-zero initial swing)
    const swingSamples: number[] = [];
    for (let t = 0; t <= 1.0; t += 0.1) {
      const pose = getPeasantPose(makePeasant({ state: 'working', animTimer: t }));
      expect(Number.isFinite(pose.swingAngle)).toBe(true);
      swingSamples.push(pose.swingAngle);
    }
    const maxAbsSwing = Math.max(...swingSamples.map((v) => Math.abs(v)));
    expect(maxAbsSwing).toBeGreaterThan(0.7);
    expect(Math.abs(swingSamples[0])).toBeGreaterThan(0.1);
    expect(new Set(swingSamples.map((v) => v.toFixed(3))).size).toBeGreaterThan(4);

    // Non-finite animTimer never produces NaN
    const safePose = getPeasantPose(makePeasant({ state: 'working', animTimer: Number.NaN }));
    expect(Number.isFinite(safePose.frame)).toBe(true);
    expect(Number.isFinite(safePose.bobY)).toBe(true);
    expect(Number.isFinite(safePose.swingAngle)).toBe(true);
  });

  it('strictly orders buildings and peasants back-to-front along isometric x + y depth', () => {
    // Same-size buildings strictly increase in depth along x + y
    const backHovel = makeBuilding({ id: 1, x: 8, y: 10, width: 2, height: 2 });
    const midHovel = makeBuilding({ id: 2, x: 9, y: 10, width: 2, height: 2 });
    const frontHovel = makeBuilding({ id: 3, x: 10, y: 11, width: 2, height: 2 });

    expect(getBuildingDepthKey(backHovel)).toBeLessThan(getBuildingDepthKey(midHovel));
    expect(getBuildingDepthKey(midHovel)).toBeLessThan(getBuildingDepthKey(frontHovel));

    // Peasants strictly increase in depth along x + y
    const pBack = makePeasant({ id: 1, x: 10.0, y: 10.0 });
    const pMid = makePeasant({ id: 2, x: 10.5, y: 10.0 });
    const pFront = makePeasant({ id: 3, x: 11.0, y: 10.5 });

    expect(getPeasantDepthKey(pBack)).toBeLessThan(getPeasantDepthKey(pMid));
    expect(getPeasantDepthKey(pMid)).toBeLessThan(getPeasantDepthKey(pFront));

    // 3x3 Keep at (20, 20): tiles [20..22] x [20..22]
    const keep = makeBuilding({ id: 10, type: 'keep', x: 20, y: 20, width: 3, height: 3 });
    const keepDepth = getBuildingDepthKey(keep);

    // Peasants behind NW/NE walls sort BEFORE the Keep
    const behindNW = makePeasant({ x: 19, y: 21 });
    const behindNE = makePeasant({ x: 21, y: 19 });
    expect(getPeasantDepthKey(behindNW)).toBeLessThan(keepDepth);
    expect(getPeasantDepthKey(behindNE)).toBeLessThan(keepDepth);

    // Peasants in front of SW/SE walls sort AFTER the Keep
    const inFrontSW = makePeasant({ x: 21, y: 23 });
    const inFrontSE = makePeasant({ x: 23, y: 21 });
    expect(getPeasantDepthKey(inFrontSW)).toBeGreaterThan(keepDepth);
    expect(getPeasantDepthKey(inFrontSE)).toBeGreaterThan(keepDepth);
  });
});
