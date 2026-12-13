import { describe, expect, it } from 'vitest';
import {
  DIRECTIONS_8,
  getArrowAngle,
  getBuildingDepthKey,
  getUnitDepthKey,
  getUnitPose,
} from '../src/render/animation';
import type { Building, Direction8, Projectile, Unit, UnitState } from '../src/sim/types';

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 1,
    type: 'archer',
    faction: 'player',
    x: 12,
    y: 12,
    direction: 'S',
    hp: 55,
    maxHp: 55,
    state: 'idle',
    wallHeight: 0,
    path: [],
    pathIndex: 0,
    targetUnitId: null,
    targetBuildingId: null,
    moveTarget: null,
    attackTimer: 0,
    animTimer: 0.4,
    attackAnimTimer: 0,
    selected: false,
    ...overrides,
  };
}

function makeBuilding(overrides: Partial<Building> = {}): Building {
  return {
    id: 1,
    type: 'stone_wall',
    x: 12,
    y: 12,
    width: 1,
    height: 1,
    hp: 300,
    maxHp: 300,
    workerIds: [],
    workProgress: 0,
    active: false,
    growthStage: 0,
    builtAtTick: 0,
    wallHeight: 1,
    ...overrides,
  };
}

function makeArrow(overrides: Partial<Projectile> = {}): Projectile {
  return {
    id: 100,
    kind: 'arrow',
    faction: 'player',
    sourceUnitId: 1,
    targetUnitId: 2,
    targetBuildingId: null,
    startX: 10,
    startY: 10,
    startZ: 0.35,
    targetX: 16,
    targetY: 10,
    targetZ: 0.25,
    x: 10,
    y: 10,
    z: 0.35,
    progress: 0.1,
    duration: 0.5,
    arcHeight: 2.4,
    damage: 12,
    ...overrides,
  };
}

describe('Phase 4 Render Helpers — Military Unit Poses, Wall Elevation Depth & Parabolic Arrows', () => {
  it('computes deterministic finite 8-directional military poses across all directions and states', () => {
    const states: readonly UnitState[] = ['idle', 'moving', 'attacking'];
    const backDirs = new Set<Direction8>(['N', 'NE', 'NW']);
    const flipDirs = new Set<Direction8>(['W', 'NW', 'SW']);

    for (const dir of DIRECTIONS_8) {
      for (const state of states) {
        const unit = makeUnit({
          direction: dir,
          state,
          animTimer: 0.45,
          attackAnimTimer: state === 'attacking' ? 0.2 : 0,
        });
        const pose = getUnitPose(unit);

        expect(Number.isInteger(pose.frame)).toBe(true);
        expect(pose.frame).toBeGreaterThanOrEqual(0);
        expect(pose.frame).toBeLessThan(4);
        expect(Number.isFinite(pose.bobY)).toBe(true);
        expect(Number.isFinite(pose.attackProgress)).toBe(true);
        expect(pose.attackProgress).toBeGreaterThanOrEqual(0);
        expect(pose.attackProgress).toBeLessThanOrEqual(1);
        expect(pose.isFacingBack).toBe(backDirs.has(dir));
        expect(pose.flipX).toBe(flipDirs.has(dir));

        if (state === 'attacking') {
          expect(pose.attackProgress).toBeGreaterThan(0);
        } else {
          expect(pose.attackProgress).toBe(0);
        }
      }
    }

    // Active attack progress progresses smoothly across the attack animation window
    const earlyStrike = getUnitPose(makeUnit({ state: 'attacking', attackAnimTimer: 0.32 }));
    const midStrike = getUnitPose(makeUnit({ state: 'attacking', attackAnimTimer: 0.16 }));
    const lateStrike = getUnitPose(makeUnit({ state: 'attacking', attackAnimTimer: 0.03 }));
    expect(earlyStrike.attackProgress).toBeGreaterThan(0);
    expect(midStrike.attackProgress).toBeGreaterThan(earlyStrike.attackProgress);
    expect(lateStrike.attackProgress).toBeGreaterThan(midStrike.attackProgress);

    // Even between cooldown shots, attacking units stay in an active non-zero draw/windup pose
    const readyDraw = getUnitPose(makeUnit({ state: 'attacking', attackAnimTimer: 0, animTimer: 0.5 }));
    expect(readyDraw.attackProgress).toBeGreaterThan(0);
    expect(readyDraw.attackProgress).toBeLessThanOrEqual(1);

    // Non-finite timers never produce NaN
    const safe = getUnitPose(
      makeUnit({ state: 'attacking', animTimer: Number.NaN, attackAnimTimer: Number.NaN }),
    );
    expect(Number.isFinite(safe.frame)).toBe(true);
    expect(Number.isFinite(safe.bobY)).toBe(true);
    expect(Number.isFinite(safe.attackProgress)).toBe(true);
  });

  it('sorts elevated wall, gatehouse, and tower archers strictly in front of their fortification', () => {
    // 1x1 Stone Wall at (12, 12)
    const wall = makeBuilding({ type: 'stone_wall', x: 12, y: 12, width: 1, height: 1, wallHeight: 1 });
    const wallArcher = makeUnit({ x: 12, y: 12, wallHeight: 1 });
    expect(getUnitDepthKey(wallArcher)).toBeGreaterThan(getBuildingDepthKey(wall));

    // 2x2 Gatehouse at (15, 15): even on the rear-most (15, 15) battlement tile, garrison sorts in front
    const gatehouse = makeBuilding({
      type: 'gatehouse',
      x: 15,
      y: 15,
      width: 2,
      height: 2,
      wallHeight: 1,
      gateOpen: false,
    });
    const gateDepth = getBuildingDepthKey(gatehouse);
    for (let dx = 0; dx < 2; dx++) {
      for (let dy = 0; dy < 2; dy++) {
        const defender = makeUnit({ x: 15 + dx, y: 15 + dy, wallHeight: 1 });
        expect(getUnitDepthKey(defender)).toBeGreaterThan(gateDepth);
      }
    }

    // 2x2 Square Tower at (20, 20) with wallHeight = 2: every rooftop tile sorts strictly in front
    const tower = makeBuilding({
      type: 'square_tower',
      x: 20,
      y: 20,
      width: 2,
      height: 2,
      wallHeight: 2,
    });
    const towerDepth = getBuildingDepthKey(tower);
    for (let dx = 0; dx < 2; dx++) {
      for (let dy = 0; dy < 2; dy++) {
        const towerArcher = makeUnit({ x: 20 + dx, y: 20 + dy, wallHeight: 2 });
        expect(getUnitDepthKey(towerArcher)).toBeGreaterThan(towerDepth);
      }
    }

    // Ground units still strictly increase along isometric x + y depth
    const backGround = makeUnit({ x: 8, y: 8, wallHeight: 0 });
    const frontGround = makeUnit({ x: 9, y: 8, wallHeight: 0 });
    expect(getUnitDepthKey(backGround)).toBeLessThan(getUnitDepthKey(frontGround));
  });

  it('pitches parabolic arrows upward on launch (0.1) and downward on descent (0.9)', () => {
    const trajectories: Array<{ startX: number; startY: number; targetX: number; targetY: number }> = [
      { startX: 10, startY: 10, targetX: 16, targetY: 10 }, // SE screen-right
      { startX: 16, startY: 10, targetX: 10, targetY: 10 }, // NW screen-left
      { startX: 10, startY: 10, targetX: 10, targetY: 16 }, // SW screen-left-down
      { startX: 10, startY: 16, targetX: 10, targetY: 10 }, // NE screen-right-up
    ];

    for (const traj of trajectories) {
      const launchAngle = getArrowAngle(makeArrow({ ...traj, progress: 0.1, arcHeight: 2.6 }));
      const impactAngle = getArrowAngle(makeArrow({ ...traj, progress: 0.9, arcHeight: 2.6 }));

      expect(Number.isFinite(launchAngle)).toBe(true);
      expect(Number.isFinite(impactAngle)).toBe(true);

      // In screen space (+Y down), upward pitch has sin(angle) < 0 and downward descent has sin(angle) > 0
      expect(Math.sin(launchAngle)).toBeLessThan(0);
      expect(Math.sin(impactAngle)).toBeGreaterThan(0);
    }

    // Zero-length or NaN projectile safely returns finite 0
    const degenerate = getArrowAngle(
      makeArrow({ startX: 10, startY: 10, targetX: 10, targetY: 10, arcHeight: 0, startZ: 0, targetZ: 0 }),
    );
    expect(Number.isFinite(degenerate)).toBe(true);
  });
});
