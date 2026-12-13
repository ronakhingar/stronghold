import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearCharacterArtworkCache,
  computeSpriteMotion,
  getPeasantArtKey,
  getPeasantImage,
  getPeasantSpriteHeight,
  getUnitArtKey,
  getUnitImage,
  getUnitSpriteHeight,
} from '../src/render/characterArtwork';
import { drawPeasant } from '../src/render/peasantRenderer';
import { drawUnit, UNIT_WALL_ELEVATION_PX } from '../src/render/unitRenderer';
import type { Peasant, PeasantRole, Unit, UnitFaction, UnitType } from '../src/sim/types';

const ALL_PEASANT_ROLES: readonly PeasantRole[] = [
  'idle',
  'woodcutter',
  'mason',
  'orchard_farmer',
  'wheat_farmer',
  'miller',
  'baker',
  'fletcher',
  'poleturner',
  'blacksmith',
] as const;

const ALL_UNIT_TYPES: readonly UnitType[] = [
  'lord',
  'archer',
  'spearman',
  'swordsman',
  'battering_ram',
  'catapult',
] as const;

const ALL_FACTIONS: readonly UnitFaction[] = ['player', 'enemy'] as const;

function makePeasant(overrides: Partial<Peasant> = {}): Peasant {
  return {
    id: 1,
    x: 10,
    y: 10,
    direction: 'SE',
    role: 'woodcutter',
    state: 'walking_to_work',
    assignedBuildingId: 2,
    targetX: 12,
    targetY: 10,
    path: [],
    pathIndex: 0,
    carrying: null,
    carryAmount: 0,
    workTimer: 0,
    animTimer: 0.5,
    speed: 2,
    ...overrides,
  };
}

function makeUnit(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 1,
    type: 'swordsman',
    faction: 'player',
    x: 12,
    y: 12,
    direction: 'SE',
    hp: 100,
    maxHp: 100,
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

function makeMockCtx() {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    filter: 'none',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
  };
}

afterEach(() => {
  clearCharacterArtworkCache();
  vi.unstubAllGlobals();
});

describe('Phase 8 Character & Siege Artwork — Keys, Sizing, Motion & Fail-Safe Loading', () => {
  it('maps every PeasantRole to a valid character artwork key and positive sprite height', () => {
    const validKeys = new Set([
      'peasant-idle',
      'peasant-woodcutter',
      'peasant-farmer',
      'peasant-baker',
      'peasant-mason',
    ]);

    for (const role of ALL_PEASANT_ROLES) {
      const key = getPeasantArtKey(role);
      const height = getPeasantSpriteHeight(role);

      expect(validKeys.has(key)).toBe(true);
      expect(Number.isFinite(height)).toBe(true);
      expect(height).toBeGreaterThanOrEqual(24);
      expect(height).toBeLessThanOrEqual(48);
    }

    expect(getPeasantArtKey('idle')).toBe('peasant-idle');
    expect(getPeasantArtKey('woodcutter')).toBe('peasant-woodcutter');
    expect(getPeasantArtKey('fletcher')).toBe('peasant-woodcutter');
    expect(getPeasantArtKey('poleturner')).toBe('peasant-woodcutter');
    expect(getPeasantArtKey('orchard_farmer')).toBe('peasant-farmer');
    expect(getPeasantArtKey('wheat_farmer')).toBe('peasant-farmer');
    expect(getPeasantArtKey('baker')).toBe('peasant-baker');
    expect(getPeasantArtKey('miller')).toBe('peasant-baker');
    expect(getPeasantArtKey('mason')).toBe('peasant-mason');
    expect(getPeasantArtKey('blacksmith')).toBe('peasant-mason');
  });

  it('maps every (UnitType, UnitFaction) to a valid unit artwork key with distinct player/enemy infantry', () => {
    const validKeys = new Set([
      'unit-lord',
      'unit-archer',
      'unit-spearman',
      'unit-swordsman',
      'unit-battering-ram',
      'unit-catapult',
      'unit-enemy-archer',
      'unit-enemy-spearman',
      'unit-enemy-swordsman',
    ]);

    for (const type of ALL_UNIT_TYPES) {
      const height = getUnitSpriteHeight(type);
      expect(Number.isFinite(height)).toBe(true);
      expect(height).toBeGreaterThan(0);

      for (const faction of ALL_FACTIONS) {
        const key = getUnitArtKey(type, faction);
        expect(validKeys.has(key)).toBe(true);
      }
    }

    // Distinct keys for player vs enemy infantry classes
    expect(getUnitArtKey('archer', 'player')).not.toBe(getUnitArtKey('archer', 'enemy'));
    expect(getUnitArtKey('spearman', 'player')).not.toBe(getUnitArtKey('spearman', 'enemy'));
    expect(getUnitArtKey('swordsman', 'player')).not.toBe(getUnitArtKey('swordsman', 'enemy'));

    expect(getUnitArtKey('archer', 'player')).toBe('unit-archer');
    expect(getUnitArtKey('archer', 'enemy')).toBe('unit-enemy-archer');
    expect(getUnitArtKey('spearman', 'player')).toBe('unit-spearman');
    expect(getUnitArtKey('spearman', 'enemy')).toBe('unit-enemy-spearman');
    expect(getUnitArtKey('swordsman', 'player')).toBe('unit-swordsman');
    expect(getUnitArtKey('swordsman', 'enemy')).toBe('unit-enemy-swordsman');
    expect(getUnitArtKey('lord', 'player')).toBe('unit-lord');
    expect(getUnitArtKey('battering_ram', 'enemy')).toBe('unit-battering-ram');
    expect(getUnitArtKey('catapult', 'enemy')).toBe('unit-catapult');

    // Proportioned target heights
    expect(getUnitSpriteHeight('lord')).toBe(41);
    expect(getUnitSpriteHeight('archer')).toBe(35);
    expect(getUnitSpriteHeight('spearman')).toBe(36);
    expect(getUnitSpriteHeight('swordsman')).toBe(36);
    expect(getUnitSpriteHeight('battering_ram')).toBe(58);
    expect(getUnitSpriteHeight('catapult')).toBe(58);
  });

  it('computes finite, bounded sprite motion transforms across all states for infantry and siege engines', () => {
    const states = ['idle_campfire', 'idle', 'moving', 'working', 'attacking', 'dead'] as const;
    const timers = [0, 0.15, 0.42, 1.37, 4.9];
    const progresses = [0, 0.25, 0.5, 0.75, 1];

    for (const isSiege of [false, true]) {
      for (const state of states) {
        for (const t of timers) {
          for (const p of progresses) {
            const m = computeSpriteMotion(state, t, p, isSiege);

            expect(Number.isFinite(m.bobY)).toBe(true);
            expect(Number.isFinite(m.tiltRad)).toBe(true);
            expect(Number.isFinite(m.lungeX)).toBe(true);
            expect(Number.isFinite(m.scaleY)).toBe(true);

            expect(Math.abs(m.bobY)).toBeLessThanOrEqual(4);
            expect(Math.abs(m.tiltRad)).toBeLessThanOrEqual(0.35);
            expect(Math.abs(m.lungeX)).toBeLessThanOrEqual(10);
            expect(m.scaleY).toBeGreaterThanOrEqual(0.8);
            expect(m.scaleY).toBeLessThanOrEqual(1.15);
          }
        }
      }
    }

    // Campfire idle applies a gentle seated crouch (~0.88 scaleY)
    const campfire = computeSpriteMotion('idle_campfire', 0, 0, false);
    expect(campfire.scaleY).toBeCloseTo(0.88, 2);

    // Infantry attack lunges forward at peak strike progress
    const meleePeak = computeSpriteMotion('attacking', 0.3, 0.5, false, 'swordsman');
    expect(meleePeak.lungeX).toBeGreaterThan(2);

    // Battering ram slams forward heavily; catapult kicks back on launch snap
    const ramPeak = computeSpriteMotion('attacking', 0.3, 0.5, true, 'battering_ram');
    expect(ramPeak.lungeX).toBeGreaterThan(4);
    const catapultSnap = computeSpriteMotion('attacking', 0.3, 0.72, true, 'catapult');
    expect(catapultSnap.lungeX).toBeLessThan(-2);

    // Non-finite inputs never produce NaN
    const safe = computeSpriteMotion('attacking', Number.NaN, Number.POSITIVE_INFINITY, false);
    expect(Number.isFinite(safe.bobY)).toBe(true);
    expect(Number.isFinite(safe.tiltRad)).toBe(true);
    expect(Number.isFinite(safe.lungeX)).toBe(true);
    expect(Number.isFinite(safe.scaleY)).toBe(true);
  });

  it('fails safe cleanly in Node without throwing when Image is unavailable', () => {
    vi.stubGlobal('Image', undefined);

    for (const role of ALL_PEASANT_ROLES) {
      expect(() => getPeasantImage(role)).not.toThrow();
      expect(getPeasantImage(role)).toBeNull();
    }

    for (const type of ALL_UNIT_TYPES) {
      for (const faction of ALL_FACTIONS) {
        expect(() => getUnitImage(type, faction)).not.toThrow();
        expect(getUnitImage(type, faction)).toBeNull();
      }
    }
  });

  it('renders transparent PNG sprites with directional flip, cargo, wall elevation, and smoothing when loaded', () => {
    class LoadedImage {
      complete = true;
      naturalWidth = 160;
      naturalHeight = 256;
      decoding = '';
      src = '';
    }
    vi.stubGlobal('Image', LoadedImage);

    // Peasant sprite path with West-facing mirror and carried wood log
    const pCtx = makeMockCtx();
    drawPeasant(
      pCtx as unknown as CanvasRenderingContext2D,
      makePeasant({ direction: 'W', carrying: 'wood' }),
      200,
      150,
    );
    expect(pCtx.drawImage).toHaveBeenCalledOnce();
    expect(pCtx.imageSmoothingEnabled).toBe(true);
    expect(pCtx.imageSmoothingQuality).toBe('high');
    expect(pCtx.scale).toHaveBeenCalledWith(-1, 1);

    // Unit sprite path on stone wall parapet (wallHeight = 2) with selection & damage
    const uCtx = makeMockCtx();
    drawUnit(
      uCtx as unknown as CanvasRenderingContext2D,
      makeUnit({
        type: 'archer',
        faction: 'player',
        direction: 'SW',
        wallHeight: 2,
        hp: 30,
        maxHp: 55,
        selected: true,
        state: 'attacking',
        attackAnimTimer: 0.15,
      }),
      300,
      200,
    );
    expect(uCtx.drawImage).toHaveBeenCalledOnce();
    expect(uCtx.imageSmoothingEnabled).toBe(true);
    expect(uCtx.imageSmoothingQuality).toBe('high');
    expect(uCtx.scale).toHaveBeenCalledWith(-1, 1);
    // Ground shadow ellipse is drawn at lifted screenY = 200 - 2 * UNIT_WALL_ELEVATION_PX (+ 2 feet anchor)
    const liftedY = 200 - 2 * UNIT_WALL_ELEVATION_PX + 2;
    expect(uCtx.ellipse).toHaveBeenCalledWith(300, liftedY, 8, 3.4, 0, 0, Math.PI * 2);
  });
});
