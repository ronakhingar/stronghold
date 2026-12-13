import { describe, expect, it } from 'vitest';
import { FIXED_DT, GameEngine, MAX_FRAME_DELTA, TICK_RATE } from '../src/sim/engine';
import {
  ELEVATION_STEP,
  TILE_HEIGHT,
  TILE_WIDTH,
  getDepthKey,
  gridToScreen,
  screenToGrid,
  screenToTile,
} from '../src/sim/iso';
import { generateValleyMap, getMapStats, getTile } from '../src/sim/map';

describe('Phase 1 — Isometric Projection & Picking (src/sim/iso.ts)', () => {
  it('uses classic 2:1 isometric dimensions', () => {
    expect(TILE_WIDTH).toBe(64);
    expect(TILE_HEIGHT).toBe(32);
    expect(ELEVATION_STEP).toBe(12);
    expect(TILE_WIDTH / TILE_HEIGHT).toBe(2);
  });

  it('round-trips gridToScreen <-> screenToGrid within < 1e-6 across corners, center, fractional coords, and elevations', () => {
    const coords: Array<[number, number]> = [
      [0, 0],
      [47, 47],
      [0, 47],
      [47, 0],
      [24, 24],
      [12.25, 31.75],
      [0.5, 46.875],
      [33.333, 19.666],
      [-2.5, 5.25],
    ];
    const elevations = [0, 1, 2];

    for (const elev of elevations) {
      for (const [gx, gy] of coords) {
        const screen = gridToScreen(gx, gy, elev);
        const back = screenToGrid(screen.x, screen.y, elev);
        expect(Math.abs(back.gx - gx)).toBeLessThan(1e-6);
        expect(Math.abs(back.gy - gy)).toBeLessThan(1e-6);

        // Also check screen -> grid -> screen round-trip
        const screenAgain = gridToScreen(back.gx, back.gy, elev);
        expect(Math.abs(screenAgain.x - screen.x)).toBeLessThan(1e-6);
        expect(Math.abs(screenAgain.y - screen.y)).toBeLessThan(1e-6);
      }
    }
  });

  it('screenToTile picks the exact tile center for every single tile on a generated 48x48 map (including elevated tiles)', () => {
    const map = generateValleyMap(48, 48, 1066);
    const seenElevations = new Set<number>();

    for (const tile of map.tiles) {
      seenElevations.add(tile.elevation);
      const center = gridToScreen(tile.x, tile.y, tile.elevation);
      const picked = screenToTile(center.x, center.y, map);
      expect(picked).toEqual({ x: tile.x, y: tile.y });
    }

    // Confirm we actually exercised elevations 0, 1, and 2.
    expect(seenElevations.has(0)).toBe(true);
    expect(seenElevations.has(1)).toBe(true);
    expect(seenElevations.has(2)).toBe(true);
  });

  it('screenToTile returns null for out-of-bounds world points', () => {
    const map = generateValleyMap(48, 48, 1066);
    const outOfBoundsPoints = [
      gridToScreen(-1, 0, 2),
      gridToScreen(0, -1, 2),
      gridToScreen(-2, 0, 0),
      gridToScreen(0, -2, 0),
      gridToScreen(-5, -5, 0),
      gridToScreen(48, 24, 0),
      gridToScreen(24, 48, 0),
      gridToScreen(48, 48, 0),
      gridToScreen(100, 100, 0),
      { x: 0, y: -500 },
      { x: 0, y: 5000 },
    ];

    for (const pt of outOfBoundsPoints) {
      expect(screenToTile(pt.x, pt.y, map)).toBeNull();
    }
  });

  it('screenToTile accounts for elevation when picking elevated hilltop tiles', () => {
    const map = generateValleyMap(48, 48, 1066);
    const elevatedTile = map.tiles.find((t) => t.elevation === 2);
    expect(elevatedTile).toBeDefined();
    if (!elevatedTile) return;

    const center = gridToScreen(elevatedTile.x, elevatedTile.y, elevatedTile.elevation);
    // Flat screenToGrid at elevation 0 would NOT resolve to the elevated tile's coordinates,
    // proving elevation-aware picking is required.
    const flatGuess = screenToGrid(center.x, center.y, 0);
    expect(Math.round(flatGuess.gx)).not.toBe(elevatedTile.x);

    expect(screenToTile(center.x, center.y, map)).toEqual({
      x: elevatedTile.x,
      y: elevatedTile.y,
    });
  });

  it('getDepthKey strictly orders back-to-front tiles along x + y and respects layers', () => {
    expect(getDepthKey(0, 0)).toBeLessThan(getDepthKey(1, 0));
    expect(getDepthKey(0, 0)).toBeLessThan(getDepthKey(0, 1));
    expect(getDepthKey(10, 10)).toBeLessThan(getDepthKey(10, 11));
    expect(getDepthKey(10, 10)).toBeLessThan(getDepthKey(11, 10));
    expect(getDepthKey(23, 24)).toBeLessThan(getDepthKey(24, 24));
    expect(getDepthKey(47, 46)).toBeLessThan(getDepthKey(47, 47));

    // Same diagonal sum, layer orders props above terrain
    expect(getDepthKey(12, 12, 0)).toBeLessThan(getDepthKey(12, 12, 1));
    expect(getDepthKey(12, 12, 1)).toBeLessThan(getDepthKey(12, 12, 10));
    // Next diagonal row is strictly greater than previous row's sub-layers (< 100)
    expect(getDepthKey(12, 12, 50)).toBeLessThan(getDepthKey(12, 13, 0));
  });
});

describe('Phase 1 — Deterministic 48x48 Medieval Valley Map (src/sim/map.ts)', () => {
  it('generates a 100% deterministic 48x48 valley map for seed 1066', () => {
    const mapA = generateValleyMap(48, 48, 1066);
    const mapB = generateValleyMap(48, 48, 1066);
    const mapOther = generateValleyMap(48, 48, 1337);

    expect(mapA.width).toBe(48);
    expect(mapA.height).toBe(48);
    expect(mapA.seed).toBe(1066);
    expect(mapA.tiles.length).toBe(48 * 48);
    expect(mapA).toEqual(mapB);
    expect(mapA.tiles).not.toEqual(mapOther.tiles);
  });

  it('contains all core terrain types, elevations 0..2, and abundant wood & stone', () => {
    const map = generateValleyMap(48, 48, 1066);
    const stats = getMapStats(map);

    expect(stats.totalTiles).toBe(48 * 48);
    expect(stats.counts.grass).toBeGreaterThan(300);
    expect(stats.counts.fertile).toBeGreaterThan(80);
    expect(stats.counts.forest).toBeGreaterThan(150);
    expect(stats.counts.stone).toBeGreaterThan(30);
    expect(stats.counts.water).toBeGreaterThan(100);

    // Abundant resources within valid per-tile bounds
    expect(stats.totalWood).toBeGreaterThan(15000);
    expect(stats.totalStone).toBeGreaterThan(9000);

    for (const tile of map.tiles) {
      if (tile.terrain === 'forest') {
        expect(tile.wood).toBeGreaterThanOrEqual(100);
        expect(tile.wood).toBeLessThanOrEqual(160);
        expect(tile.stone).toBe(0);
      } else if (tile.terrain === 'stone') {
        expect(tile.stone).toBeGreaterThanOrEqual(250);
        expect(tile.stone).toBeLessThanOrEqual(400);
        expect(tile.wood).toBe(0);
      } else {
        expect(tile.wood).toBe(0);
        expect(tile.stone).toBe(0);
      }
      expect(tile.elevation).toBeGreaterThanOrEqual(0);
      expect(tile.elevation).toBeLessThanOrEqual(2);
    }
  });

  it('provides a clear, flat buildable grass plateau around keepSite', () => {
    const map = generateValleyMap(48, 48, 1066);
    expect(map.keepSite).toEqual({ x: 24, y: 24 });

    let checkedCount = 0;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const dist = Math.hypot(x - map.keepSite.x, y - map.keepSite.y);
        if (dist <= 7) {
          const tile = getTile(map, x, y);
          expect(tile).not.toBeNull();
          expect(tile?.terrain).toBe('grass');
          expect(tile?.buildable).toBe(true);
          expect(tile?.passable).toBe(true);
          expect(tile?.elevation).toBe(1);
          checkedCount++;
        }
      }
    }
    expect(checkedCount).toBeGreaterThan(140);
  });

  it('maintains gentle elevation transitions (max 1 step between any 8-neighbors) and safe getTile bounds', () => {
    const map = generateValleyMap(48, 48, 1066);

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tile = getTile(map, x, y)!;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const neighbor = getTile(map, x + dx, y + dy);
            if (neighbor) {
              expect(Math.abs(tile.elevation - neighbor.elevation)).toBeLessThanOrEqual(1);
            }
          }
        }
      }
    }

    expect(getTile(map, -1, 0)).toBeNull();
    expect(getTile(map, 0, -1)).toBeNull();
    expect(getTile(map, 48, 0)).toBeNull();
    expect(getTile(map, 0, 48)).toBeNull();
    expect(getTile(map, 1.5, 2)).toBeNull();
  });
});

describe('Phase 1 — Fixed-Timestep Simulation Engine (src/sim/engine.ts)', () => {
  it('advances exactly 20 ticks per simulated second at 1x speed', () => {
    expect(TICK_RATE).toBe(20);
    expect(FIXED_DT).toBe(0.05);

    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    let totalTicks = 0;

    // Simulate 60 frames of 1/60s (= 1.0 second)
    for (let i = 0; i < 60; i++) {
      const res = engine.step(1 / 60);
      totalTicks += res.ticksRun;
      expect(res.alpha).toBeGreaterThanOrEqual(0);
      expect(res.alpha).toBeLessThanOrEqual(1);
    }

    expect(totalTicks).toBe(20);
    expect(engine.getState().tick).toBe(20);
    expect(engine.getState().timeSeconds).toBeCloseTo(1.0, 9);
  });

  it('advances exactly 40 ticks per simulated second at 2x speed', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    engine.setSpeed(2);

    let totalTicks = 0;
    for (let i = 0; i < 60; i++) {
      totalTicks += engine.step(1 / 60).ticksRun;
    }

    expect(totalTicks).toBe(40);
    expect(engine.getState().tick).toBe(40);
    expect(engine.getState().timeSeconds).toBeCloseTo(2.0, 9);
  });

  it('advances 0 ticks when paused and restores previous active speed on togglePause()', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    engine.setSpeed(2);
    engine.togglePause();
    expect(engine.getState().speed).toBe(0);

    for (let i = 0; i < 30; i++) {
      const res = engine.step(0.05);
      expect(res.ticksRun).toBe(0);
    }
    expect(engine.getState().tick).toBe(0);
    expect(engine.getState().timeSeconds).toBe(0);

    // Resuming should restore 2x speed
    engine.togglePause();
    expect(engine.getState().speed).toBe(2);
    const res = engine.step(0.1);
    expect(res.ticksRun).toBe(4);
    expect(engine.getState().tick).toBe(4);
  });

  it('clamps huge spiral-of-death frame deltas to MAX_FRAME_DELTA (0.25s)', () => {
    expect(MAX_FRAME_DELTA).toBe(0.25);

    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const spikeResult = engine.step(10.0);

    // 0.25s at 1x / 0.05s = 5 ticks (not 200)
    expect(spikeResult.ticksRun).toBe(5);
    expect(engine.getState().tick).toBe(5);

    // Non-positive or NaN deltas advance 0 ticks
    expect(engine.step(0).ticksRun).toBe(0);
    expect(engine.step(-1).ticksRun).toBe(0);
    expect(engine.step(Number.NaN).ticksRun).toBe(0);
  });
});
