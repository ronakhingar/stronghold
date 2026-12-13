import { describe, expect, it } from 'vitest';
import { vectorToDirection8 } from '../src/render/animation';
import {
  computeEdgeScrollDelta,
  DEFAULT_ZOOM,
  IsoCamera,
  MAX_ZOOM,
  MIN_ZOOM,
} from '../src/render/camera';
import {
  ELEVATION_STEP,
  getCompassLabel,
  getRotatedDepthKey,
  getVisualOrientation,
  gridToScreen,
  gridToScreenRotated,
  rotateDirection8,
  rotateGrid,
  screenToGridRotated,
  screenToTile,
  screenToTileRotated,
  TILE_HEIGHT,
  unrotateGrid,
} from '../src/sim/iso';
import { generateValleyMap } from '../src/sim/map';
import type { CameraRotation, Direction8 } from '../src/sim/types';

const ALL_ROTATIONS: readonly CameraRotation[] = [0, 1, 2, 3];

describe('Phase 7 — 4-Angle Isometric Camera Rotation Math (src/sim/iso.ts)', () => {
  it('round-trips rotateGrid <-> unrotateGrid across all 4 rotations, corners, center, fractional coords, and non-square maps', () => {
    const dimensions: Array<[number, number]> = [
      [48, 48],
      [60, 40],
      [32, 50],
    ];

    for (const [width, height] of dimensions) {
      const coords: Array<[number, number]> = [
        [0, 0],
        [width - 1, 0],
        [0, height - 1],
        [width - 1, height - 1],
        [(width - 1) * 0.5, (height - 1) * 0.5],
        [12.25, 31.75],
        [0.5, height - 1.125],
        [width * 0.333, height * 0.666],
      ];

      for (const rot of ALL_ROTATIONS) {
        for (const [gx, gy] of coords) {
          const rotated = rotateGrid(gx, gy, rot, width, height);
          const restored = unrotateGrid(rotated.gx, rotated.gy, rot, width, height);

          expect(Math.abs(restored.gx - gx)).toBeLessThan(1e-9);
          expect(Math.abs(restored.gy - gy)).toBeLessThan(1e-9);

          // Reverse round-trip: unrotate -> rotate
          const backToRot = rotateGrid(restored.gx, restored.gy, rot, width, height);
          expect(Math.abs(backToRot.gx - rotated.gx)).toBeLessThan(1e-9);
          expect(Math.abs(backToRot.gy - rotated.gy)).toBeLessThan(1e-9);
        }
      }
    }

    // Explicit formula checks on 48x48
    expect(rotateGrid(10, 20, 0, 48, 48)).toEqual({ gx: 10, gy: 20 });
    expect(rotateGrid(10, 20, 1, 48, 48)).toEqual({ gx: 20, gy: 37 });
    expect(rotateGrid(10, 20, 2, 48, 48)).toEqual({ gx: 37, gy: 27 });
    expect(rotateGrid(10, 20, 3, 48, 48)).toEqual({ gx: 27, gy: 10 });
  });

  it('round-trips gridToScreenRotated <-> screenToGridRotated within < 1e-6 across all 4 rotations and elevations 0, 1, 2', () => {
    const width = 48;
    const height = 48;
    const coords: Array<[number, number]> = [
      [0, 0],
      [47, 0],
      [0, 47],
      [47, 47],
      [24, 24],
      [11.375, 36.625],
      [0.25, 46.75],
      [33.333, 19.666],
    ];
    const elevations = [0, 1, 2];

    for (const rot of ALL_ROTATIONS) {
      for (const elev of elevations) {
        for (const [gx, gy] of coords) {
          const screen = gridToScreenRotated(gx, gy, elev, rot, width, height);
          const back = screenToGridRotated(screen.x, screen.y, elev, rot, width, height);

          expect(Math.abs(back.gx - gx)).toBeLessThan(1e-6);
          expect(Math.abs(back.gy - gy)).toBeLessThan(1e-6);

          const screenAgain = gridToScreenRotated(back.gx, back.gy, elev, rot, width, height);
          expect(Math.abs(screenAgain.x - screen.x)).toBeLessThan(1e-6);
          expect(Math.abs(screenAgain.y - screen.y)).toBeLessThan(1e-6);
        }
      }
    }
  });

  it('screenToTileRotated accurately picks every tile on the 48x48 valley map across all 4 rotations (including elevation 2 hills and out-of-bounds null)', () => {
    const map = generateValleyMap(48, 48, 1066);
    const elevatedTile = map.tiles.find((t) => t.elevation === 2);
    expect(elevatedTile).toBeDefined();

    for (const rot of ALL_ROTATIONS) {
      let pickedElev2Count = 0;

      for (const tile of map.tiles) {
        const center = gridToScreenRotated(
          tile.x,
          tile.y,
          tile.elevation,
          rot,
          map.width,
          map.height,
        );
        const picked = screenToTileRotated(center.x, center.y, map, rot);
        expect(picked).toEqual({ x: tile.x, y: tile.y });

        if (rot === 0) {
          expect(picked).toEqual(screenToTile(center.x, center.y, map));
        }
        if (tile.elevation === 2) {
          pickedElev2Count++;
        }
      }

      expect(pickedElev2Count).toBeGreaterThan(0);

      // Out-of-bounds world coordinates return null for every rotation
      const outOfBounds = [
        gridToScreenRotated(-2, 24, 0, rot, map.width, map.height),
        gridToScreenRotated(50, 24, 0, rot, map.width, map.height),
        gridToScreenRotated(24, -2, 0, rot, map.width, map.height),
        gridToScreenRotated(24, 50, 0, rot, map.width, map.height),
        gridToScreenRotated(-5, -5, 0, rot, map.width, map.height),
        { x: 0, y: -500 },
        { x: 0, y: 5000 },
      ];
      for (const pt of outOfBounds) {
        expect(screenToTileRotated(pt.x, pt.y, map, rot)).toBeNull();
      }
    }

    // Elevated hill cliff skirt picking remains gap-free in rotated view
    if (elevatedTile) {
      for (const rot of ALL_ROTATIONS) {
        const center = gridToScreenRotated(
          elevatedTile.x,
          elevatedTile.y,
          elevatedTile.elevation,
          rot,
          map.width,
          map.height,
        );
        const skirtY = center.y + TILE_HEIGHT * 0.5 + ELEVATION_STEP * 0.5;
        const picked = screenToTileRotated(center.x, skirtY, map, rot);
        expect(picked).not.toBeNull();
      }
    }
  });

  it('rotateDirection8 matches the exact rotated screen-space movement vector for all 8 directions across all 4 rotations', () => {
    // Canonical 8 grid movement steps (dx, dy) and their rot=0 screen-space Direction8
    const gridSteps: Array<[number, number, Direction8]> = [
      [-1, -1, 'N'],
      [0, -1, 'NE'],
      [1, -1, 'E'],
      [1, 0, 'SE'],
      [1, 1, 'S'],
      [0, 1, 'SW'],
      [-1, 1, 'W'],
      [-1, 0, 'NW'],
    ];

    const width = 48;
    const height = 48;
    const originX = 24;
    const originY = 24;

    for (const [dx, dy, canonicalDir] of gridSteps) {
      // Confirm canonical rot=0 direction matches screen vector
      const screen0 = vectorToDirection8(dx - dy, (dx + dy) * 0.5);
      expect(screen0).toBe(canonicalDir);

      for (const rot of ALL_ROTATIONS) {
        const rotOrigin = rotateGrid(originX, originY, rot, width, height);
        const rotTarget = rotateGrid(originX + dx, originY + dy, rot, width, height);
        const drx = rotTarget.gx - rotOrigin.gx;
        const dry = rotTarget.gy - rotOrigin.gy;

        // Exact visual screen-space movement vector in the rotated camera view
        const expectedVisualDir = vectorToDirection8(drx - dry, (drx + dry) * 0.5);
        expect(rotateDirection8(canonicalDir, rot)).toBe(expectedVisualDir);
      }
    }

    // Explicit sanity check: +gx ('SE' at rot=0) -> 'NE' at rot=1 -> 'NW' at rot=2 -> 'SW' at rot=3
    expect(rotateDirection8('SE', 0)).toBe('SE');
    expect(rotateDirection8('SE', 1)).toBe('NE');
    expect(rotateDirection8('SE', 2)).toBe('NW');
    expect(rotateDirection8('SE', 3)).toBe('SW');
  });

  it('getVisualOrientation swaps ew <-> ns on odd rotations and preserves on even rotations', () => {
    expect(getVisualOrientation('ew', 0)).toBe('ew');
    expect(getVisualOrientation('ns', 0)).toBe('ns');
    expect(getVisualOrientation('ew', 1)).toBe('ns');
    expect(getVisualOrientation('ns', 1)).toBe('ew');
    expect(getVisualOrientation('ew', 2)).toBe('ew');
    expect(getVisualOrientation('ns', 2)).toBe('ns');
    expect(getVisualOrientation('ew', 3)).toBe('ns');
    expect(getVisualOrientation('ns', 3)).toBe('ew');
  });

  it('getCompassLabel and getRotatedDepthKey reflect all 4 camera orientations accurately', () => {
    expect(getCompassLabel(0)).toBe('N');
    expect(getCompassLabel(1)).toBe('E');
    expect(getCompassLabel(2)).toBe('S');
    expect(getCompassLabel(3)).toBe('W');

    // At rot=0, (0, 0) is farthest back and (47, 47) is closest front
    expect(getRotatedDepthKey(0, 0, 0, 48, 48)).toBeLessThan(
      getRotatedDepthKey(47, 47, 0, 48, 48),
    );
    // At rot=2 (180°), (47, 47) is farthest back and (0, 0) is closest front
    expect(getRotatedDepthKey(47, 47, 2, 48, 48)).toBeLessThan(
      getRotatedDepthKey(0, 0, 2, 48, 48),
    );
    // At rot=1 (90° CW), (47, 0) maps to (rx=0, ry=0) farthest back and (0, 47) maps to (47, 47) front
    expect(getRotatedDepthKey(47, 0, 1, 48, 48)).toBeLessThan(
      getRotatedDepthKey(0, 47, 1, 48, 48),
    );
    // Layer tie-breaker still orders props above terrain at any rotation
    for (const rot of ALL_ROTATIONS) {
      expect(getRotatedDepthKey(20, 25, rot, 48, 48, 0)).toBeLessThan(
        getRotatedDepthKey(20, 25, rot, 48, 48, 10),
      );
    }
  });
});

describe('Phase 7 — IsoCamera Rotation Pivot Preservation & Edge Scroll (src/render/camera.ts)', () => {
  it('IsoCamera.rotateCW and rotateCCW preserve the exact center world tile across full 360-degree spins', () => {
    const map = generateValleyMap(48, 48, 1066);
    const camera = new IsoCamera(1280, 720, DEFAULT_ZOOM);

    // Test both keep site (elevated) and an off-center flat tile
    const testTargets = [
      { gx: map.keepSite.x, gy: map.keepSite.y },
      { gx: 14, gy: 32 },
      { gx: 34, gy: 15 },
    ];

    for (const target of testTargets) {
      const tile = map.tiles[target.gy * map.width + target.gx];
      camera.rotation = 0;
      camera.centerOnTile(target.gx, target.gy, tile.elevation, map);

      const initialX = camera.x;
      const initialY = camera.y;

      // Full 360-degree clockwise spin: 0 -> 1 -> 2 -> 3 -> 0
      const expectedCW: CameraRotation[] = [1, 2, 3, 0];
      for (const expectedRot of expectedCW) {
        const nextRot = camera.rotateCW(map);
        expect(nextRot).toBe(expectedRot);
        expect(camera.rotation).toBe(expectedRot);

        const centerGrid = screenToGridRotated(
          camera.x,
          camera.y,
          tile.elevation,
          camera.rotation,
          map.width,
          map.height,
        );
        expect(Math.abs(centerGrid.gx - target.gx)).toBeLessThan(1e-6);
        expect(Math.abs(centerGrid.gy - target.gy)).toBeLessThan(1e-6);

        const picked = screenToTileRotated(camera.x, camera.y, map, camera.rotation);
        expect(picked).toEqual({ x: target.gx, y: target.gy });
      }

      // After returning to 0°, camera world pixels are restored with zero drift
      expect(Math.abs(camera.x - initialX)).toBeLessThan(1e-6);
      expect(Math.abs(camera.y - initialY)).toBeLessThan(1e-6);

      // Full 360-degree counter-clockwise spin: 0 -> 3 -> 2 -> 1 -> 0
      const expectedCCW: CameraRotation[] = [3, 2, 1, 0];
      for (const expectedRot of expectedCCW) {
        const nextRot = camera.rotateCCW(map);
        expect(nextRot).toBe(expectedRot);
        expect(camera.rotation).toBe(expectedRot);

        const centerGrid = screenToGridRotated(
          camera.x,
          camera.y,
          tile.elevation,
          camera.rotation,
          map.width,
          map.height,
        );
        expect(Math.abs(centerGrid.gx - target.gx)).toBeLessThan(1e-6);
        expect(Math.abs(centerGrid.gy - target.gy)).toBeLessThan(1e-6);
      }

      expect(Math.abs(camera.x - initialX)).toBeLessThan(1e-6);
      expect(Math.abs(camera.y - initialY)).toBeLessThan(1e-6);
    }
  });

  it('centerOnTile, clampToMap, getVisibleRotatedTileBounds, and getVisibleTileBounds remain valid across all 4 rotations', () => {
    const map = generateValleyMap(48, 48, 1066);
    const camera = new IsoCamera(1280, 720, DEFAULT_ZOOM);
    const keepTile = map.tiles[map.keepSite.y * map.width + map.keepSite.x];

    for (const rot of ALL_ROTATIONS) {
      camera.setRotation(rot, map);
      camera.centerOnTile(keepTile.x, keepTile.y, keepTile.elevation, map);

      const expectedWorld = gridToScreenRotated(
        keepTile.x,
        keepTile.y,
        keepTile.elevation,
        rot,
        map.width,
        map.height,
      );
      expect(camera.x).toBeCloseTo(expectedWorld.x, 9);
      expect(camera.y).toBeCloseTo(expectedWorld.y, 9);

      const rotBounds = camera.getVisibleRotatedTileBounds(map);
      const canonBounds = camera.getVisibleTileBounds(map);
      const keepRot = rotateGrid(keepTile.x, keepTile.y, rot, map.width, map.height);

      // Keep site is inside both rotated and canonical visible bounds
      expect(keepRot.gx).toBeGreaterThanOrEqual(rotBounds.minRx);
      expect(keepRot.gx).toBeLessThanOrEqual(rotBounds.maxRx);
      expect(keepRot.gy).toBeGreaterThanOrEqual(rotBounds.minRy);
      expect(keepRot.gy).toBeLessThanOrEqual(rotBounds.maxRy);

      expect(keepTile.x).toBeGreaterThanOrEqual(canonBounds.minX);
      expect(keepTile.x).toBeLessThanOrEqual(canonBounds.maxX);
      expect(keepTile.y).toBeGreaterThanOrEqual(canonBounds.minY);
      expect(keepTile.y).toBeLessThanOrEqual(canonBounds.maxY);

      // Bounds are strictly clamped inside map dimensions
      expect(canonBounds.minX).toBeGreaterThanOrEqual(0);
      expect(canonBounds.maxX).toBeLessThanOrEqual(map.width - 1);
      expect(canonBounds.minY).toBeGreaterThanOrEqual(0);
      expect(canonBounds.maxY).toBeLessThanOrEqual(map.height - 1);

      // Zooming in reduces visible tile count; zooming out expands it
      camera.zoom = MAX_ZOOM;
      const inBounds = camera.getVisibleTileBounds(map);
      const inArea = (inBounds.maxX - inBounds.minX + 1) * (inBounds.maxY - inBounds.minY + 1);

      camera.zoom = MIN_ZOOM;
      const outBounds = camera.getVisibleTileBounds(map);
      const outArea = (outBounds.maxX - outBounds.minX + 1) * (outBounds.maxY - outBounds.minY + 1);
      expect(inArea).toBeLessThan(outArea);
      camera.zoom = DEFAULT_ZOOM;

      // clampToMap keeps extreme coordinates safely near the rotated isometric diamond
      camera.x = 999999;
      camera.y = -999999;
      camera.clampToMap(map);
      const eastEdge = gridToScreen(map.width - 1, 0, 0);
      const northEdge = gridToScreen(0, 0, 2);
      expect(camera.x).toBeLessThanOrEqual(eastEdge.x + 128);
      expect(camera.y).toBeGreaterThanOrEqual(northEdge.y - 128);
    }
  });

  it('computeEdgeScrollDelta returns smooth directional vectors at all 4 borders/corners and { 0, 0 } in center safe zone', () => {
    const w = 1280;
    const h = 720;
    const margin = 32;

    // Center safe zone -> { 0, 0 }
    expect(computeEdgeScrollDelta(640, 360, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(margin, margin, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(w - margin, h - margin, w, h, margin)).toEqual({
      dx: 0,
      dy: 0,
    });

    // All 4 cardinal borders at extreme edge -> full magnitude 1
    expect(computeEdgeScrollDelta(0, 360, w, h, margin)).toEqual({ dx: -1, dy: 0 });
    expect(computeEdgeScrollDelta(w, 360, w, h, margin)).toEqual({ dx: 1, dy: 0 });
    expect(computeEdgeScrollDelta(640, 0, w, h, margin)).toEqual({ dx: 0, dy: -1 });
    expect(computeEdgeScrollDelta(640, h, w, h, margin)).toEqual({ dx: 0, dy: 1 });

    // Smooth linear ramp halfway inside each border margin -> magnitude 0.5
    const halfLeft = computeEdgeScrollDelta(margin * 0.5, 360, w, h, margin);
    expect(halfLeft.dx).toBeCloseTo(-0.5, 6);
    expect(halfLeft.dy).toBe(0);

    const halfBottom = computeEdgeScrollDelta(640, h - margin * 0.5, w, h, margin);
    expect(halfBottom.dx).toBe(0);
    expect(halfBottom.dy).toBeCloseTo(0.5, 6);

    // All 4 corners -> correct quadrant signs, smooth & normalized magnitude <= 1
    const corners: Array<[number, number, number, number]> = [
      [0, 0, -1, -1],
      [w, 0, 1, -1],
      [0, h, -1, 1],
      [w, h, 1, 1],
    ];
    for (const [mx, my, signX, signY] of corners) {
      const delta = computeEdgeScrollDelta(mx, my, w, h, margin);
      expect(Math.sign(delta.dx)).toBe(signX);
      expect(Math.sign(delta.dy)).toBe(signY);
      expect(Math.abs(delta.dx)).toBeLessThanOrEqual(1);
      expect(Math.abs(delta.dy)).toBeLessThanOrEqual(1);
      expect(Math.hypot(delta.dx, delta.dy)).toBeCloseTo(1, 6);
    }

    // Outside viewport or invalid inputs -> safe { 0, 0 }
    expect(computeEdgeScrollDelta(-10, 360, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(w + 10, 360, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(640, -1, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(NaN, 100, w, h, margin)).toEqual({ dx: 0, dy: 0 });
    expect(computeEdgeScrollDelta(10, 10, 0, h, margin)).toEqual({ dx: 0, dy: 0 });
  });
});
