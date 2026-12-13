import { describe, expect, it } from 'vitest';
import { ALL_AUDIO_EVENT_KINDS, MedievalAudio } from '../src/audio/sfx';
import { DIRECTIONS_8, getArrowAngle, getUnitPose } from '../src/render/animation';
import type {
  AudioEvent,
  AudioEventKind,
  Direction8,
  Projectile,
  Unit,
  UnitState,
  UnitType,
} from '../src/sim/types';
import { formatCountdown, UNIT_LABELS } from '../src/ui/scribeHud';

function makeSiegeUnit(type: 'battering_ram' | 'catapult', overrides: Partial<Unit> = {}): Unit {
  return {
    id: type === 'battering_ram' ? 201 : 202,
    type,
    faction: 'enemy',
    x: 16,
    y: 8,
    direction: 'S',
    hp: type === 'battering_ram' ? 320 : 180,
    maxHp: type === 'battering_ram' ? 320 : 180,
    state: 'idle',
    wallHeight: 0,
    path: [],
    pathIndex: 0,
    targetUnitId: null,
    targetBuildingId: null,
    moveTarget: null,
    attackTimer: 0,
    animTimer: 0.6,
    attackAnimTimer: 0,
    selected: false,
    ...overrides,
  };
}

function makeBoulder(overrides: Partial<Projectile> = {}): Projectile {
  return {
    id: 500,
    kind: 'boulder',
    faction: 'enemy',
    sourceUnitId: 202,
    targetUnitId: null,
    targetBuildingId: 10,
    startX: 20,
    startY: 6,
    startZ: 0.6,
    targetX: 20,
    targetY: 16,
    targetZ: 1.0,
    x: 20,
    y: 6,
    z: 0.6,
    progress: 0.1,
    duration: 1.15,
    arcHeight: 4.5,
    damage: 65,
    ...overrides,
  };
}

describe('Phase 5 Polish — Siege Engine Poses, Boulder Arcs, Procedural Audio & HUD Helpers', () => {
  it('computes valid deterministic 8-directional poses for battering_ram and catapult across all states', () => {
    const siegeTypes: readonly ('battering_ram' | 'catapult')[] = ['battering_ram', 'catapult'];
    const states: readonly UnitState[] = ['idle', 'moving', 'attacking'];
    const backDirs = new Set<Direction8>(['N', 'NE', 'NW']);
    const flipDirs = new Set<Direction8>(['W', 'NW', 'SW']);

    for (const type of siegeTypes) {
      expect(UNIT_LABELS[type]).toBeTruthy();

      for (const dir of DIRECTIONS_8) {
        for (const state of states) {
          const unit = makeSiegeUnit(type, {
            direction: dir,
            state,
            animTimer: 0.75,
            attackAnimTimer: state === 'attacking' ? 0.18 : 0,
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
    }

    // Verify every UnitType has a display label
    const allTypes: readonly UnitType[] = [
      'lord',
      'archer',
      'spearman',
      'swordsman',
      'battering_ram',
      'catapult',
    ];
    for (const t of allTypes) {
      expect(typeof UNIT_LABELS[t]).toBe('string');
      expect(UNIT_LABELS[t].length).toBeGreaterThan(0);
    }
  });

  it('computes valid finite launch and impact tangent angles for high-arc catapult boulders', () => {
    const trajectories: Array<{ startX: number; startY: number; targetX: number; targetY: number }> = [
      { startX: 20, startY: 6, targetX: 20, targetY: 16 }, // Southbound siege shot
      { startX: 8, startY: 20, targetX: 18, targetY: 20 }, // Eastbound siege shot
      { startX: 34, startY: 20, targetX: 24, targetY: 20 }, // Westbound siege shot
      { startX: 10, startY: 10, targetX: 18, targetY: 18 }, // Diagonal shot
    ];

    for (const traj of trajectories) {
      const launchAngle = getArrowAngle(makeBoulder({ ...traj, progress: 0.08, arcHeight: 4.5 }));
      const apexAngle = getArrowAngle(makeBoulder({ ...traj, progress: 0.5, arcHeight: 4.5 }));
      const impactAngle = getArrowAngle(makeBoulder({ ...traj, progress: 0.92, arcHeight: 4.5 }));

      expect(Number.isFinite(launchAngle)).toBe(true);
      expect(Number.isFinite(apexAngle)).toBe(true);
      expect(Number.isFinite(impactAngle)).toBe(true);

      // Upward launch pitch has sin(angle) < 0; downward impact descent has sin(angle) > 0
      expect(Math.sin(launchAngle)).toBeLessThan(0);
      expect(Math.sin(impactAngle)).toBeGreaterThan(0);
    }
  });

  it('safely initializes MedievalAudio, toggles mute, and plays all 13 AudioEventKinds in headless Node', () => {
    const audio = new MedievalAudio();

    expect(audio.isMuted()).toBe(false);
    expect(() => audio.unlock()).not.toThrow();

    expect(audio.toggleMute()).toBe(true);
    expect(audio.isMuted()).toBe(true);
    expect(audio.toggleMute()).toBe(false);
    expect(audio.isMuted()).toBe(false);

    audio.setMuted(true);
    expect(audio.isMuted()).toBe(true);
    audio.setMuted(false);
    expect(audio.isMuted()).toBe(false);

    const expectedKinds: readonly AudioEventKind[] = [
      'war_horn',
      'bow_twang',
      'sword_clash',
      'wood_chop',
      'stone_mine',
      'gold_clink',
      'build_place',
      'gate_clang',
      'ram_thud',
      'catapult_launch',
      'wall_collapse',
      'victory_fanfare',
      'defeat_toll',
    ];
    expect(ALL_AUDIO_EVENT_KINDS.length).toBeGreaterThanOrEqual(expectedKinds.length);
    for (const kind of expectedKinds) {
      expect(ALL_AUDIO_EVENT_KINDS).toContain(kind);
    }

    // Individual playEvent calls must not throw in Node (including back-to-back throttled repeats)
    for (const kind of expectedKinds) {
      expect(() => audio.playEvent(kind)).not.toThrow();
      expect(() => audio.playEvent(kind)).not.toThrow();
    }

    // Batch playback of all 13 events must not throw while unmuted or muted
    const batch: AudioEvent[] = expectedKinds.map((kind, idx) => ({
      id: idx + 1,
      kind,
      tick: idx + 10,
    }));
    expect(() => audio.playBatch(batch)).not.toThrow();

    audio.setMuted(true);
    expect(() => audio.playBatch(batch)).not.toThrow();
  });

  it('formats siege countdown timers cleanly as MM:SS', () => {
    expect(formatCountdown(55)).toBe('00:55');
    expect(formatCountdown(60)).toBe('01:00');
    expect(formatCountdown(125.2)).toBe('02:06');
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(-4)).toBe('00:00');
    expect(formatCountdown(Number.NaN)).toBe('00:00');
  });
});
