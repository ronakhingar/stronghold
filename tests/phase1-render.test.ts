import { describe, expect, it } from 'vitest';
import {
  createAmbientBirds,
  DIRECTIONS_8,
  getAnimFrame,
  updateAmbientBirds,
  vectorToDirection8,
  type Direction8,
} from '../src/render/animation';
import { DEFAULT_ZOOM, IsoCamera, MAX_ZOOM, MIN_ZOOM } from '../src/render/camera';
import { generateValleyMap } from '../src/sim/map';

describe('IsoCamera', () => {
  it('round-trips worldToViewport and viewportToWorld accurately across positions and zoom levels', () => {
    const camera = new IsoCamera(1440, 900, DEFAULT_ZOOM);
    const cameraStates = [
      { x: 0, y: 0, zoom: MIN_ZOOM },
      { x: -420.5, y: 318.25, zoom: 1.0 },
      { x: 256, y: 768, zoom: DEFAULT_ZOOM },
      { x: 812.75, y: -194.5, zoom: 1.75 },
      { x: -120, y: 980, zoom: MAX_ZOOM },
    ];
    const samplePoints = [
      { x: 0, y: 0 },
      { x: 128.5, y: -64.25 },
      { x: -912, y: 445.75 },
      { x: 1337, y: 1066 },
    ];

    for (const st of cameraStates) {
      camera.x = st.x;
      camera.y = st.y;
      camera.zoom = st.zoom;

      for (const pt of samplePoints) {
        const vp = camera.worldToViewport(pt.x, pt.y);
        const backWorld = camera.viewportToWorld(vp.x, vp.y);
        expect(backWorld.x).toBeCloseTo(pt.x, 9);
        expect(backWorld.y).toBeCloseTo(pt.y, 9);

        const backVp = camera.worldToViewport(backWorld.x, backWorld.y);
        expect(backVp.x).toBeCloseTo(vp.x, 9);
        expect(backVp.y).toBeCloseTo(vp.y, 9);
      }
    }
  });

  it('zoomAt preserves the exact world point under cursor within < 1e-6', () => {
    const camera = new IsoCamera(1280, 720, 1.0);
    camera.x = 180;
    camera.y = 640;

    const testZooms = [
      { vx: 210, vy: 145, factor: 1.35 },
      { vx: 1040, vy: 590, factor: 1.5 },
      { vx: 640, vy: 360, factor: 0.65 },
      { vx: 85, vy: 680, factor: 0.5 },
      { vx: 920, vy: 220, factor: 3.0 }, // hits MAX_ZOOM clamp
      { vx: 310, vy: 410, factor: 0.1 }, // hits MIN_ZOOM clamp
    ];

    for (const step of testZooms) {
      const worldBefore = camera.viewportToWorld(step.vx, step.vy);
      camera.zoomAt(step.vx, step.vy, step.factor);
      const worldAfter = camera.viewportToWorld(step.vx, step.vy);

      expect(Math.abs(worldAfter.x - worldBefore.x)).toBeLessThan(1e-6);
      expect(Math.abs(worldAfter.y - worldBefore.y)).toBeLessThan(1e-6);
      expect(camera.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
      expect(camera.zoom).toBeLessThanOrEqual(MAX_ZOOM);
    }
  });

  it('getVisibleTileBounds returns valid clamped bounds inside map dimensions', () => {
    const map = generateValleyMap(48, 48, 1066);
    const camera = new IsoCamera(1280, 720, DEFAULT_ZOOM);
    camera.centerOnTile(map.keepSite.x, map.keepSite.y, 1);

    const boundsNormal = camera.getVisibleTileBounds(map);
    expect(boundsNormal.minX).toBeGreaterThanOrEqual(0);
    expect(boundsNormal.minY).toBeGreaterThanOrEqual(0);
    expect(boundsNormal.maxX).toBeLessThanOrEqual(map.width - 1);
    expect(boundsNormal.maxY).toBeLessThanOrEqual(map.height - 1);
    expect(boundsNormal.minX).toBeLessThanOrEqual(boundsNormal.maxX);
    expect(boundsNormal.minY).toBeLessThanOrEqual(boundsNormal.maxY);
    expect(map.keepSite.x).toBeGreaterThanOrEqual(boundsNormal.minX);
    expect(map.keepSite.x).toBeLessThanOrEqual(boundsNormal.maxX);
    expect(map.keepSite.y).toBeGreaterThanOrEqual(boundsNormal.minY);
    expect(map.keepSite.y).toBeLessThanOrEqual(boundsNormal.maxY);

    // Zooming in reduces visible tile count; zooming out expands it, always clamped.
    camera.zoom = MAX_ZOOM;
    const boundsZoomedIn = camera.getVisibleTileBounds(map);
    const countIn =
      (boundsZoomedIn.maxX - boundsZoomedIn.minX + 1) *
      (boundsZoomedIn.maxY - boundsZoomedIn.minY + 1);

    camera.zoom = MIN_ZOOM;
    const boundsZoomedOut = camera.getVisibleTileBounds(map);
    const countOut =
      (boundsZoomedOut.maxX - boundsZoomedOut.minX + 1) *
      (boundsZoomedOut.maxY - boundsZoomedOut.minY + 1);

    expect(boundsZoomedOut.minX).toBeGreaterThanOrEqual(0);
    expect(boundsZoomedOut.maxX).toBeLessThanOrEqual(map.width - 1);
    expect(boundsZoomedOut.minY).toBeGreaterThanOrEqual(0);
    expect(boundsZoomedOut.maxY).toBeLessThanOrEqual(map.height - 1);
    expect(countIn).toBeLessThan(countOut);

    // Corner camera positions stay safely clamped to map limits.
    camera.centerOnTile(0, 0, 2);
    const cornerBounds = camera.getVisibleTileBounds(map);
    expect(cornerBounds.minX).toBe(0);
    expect(cornerBounds.minY).toBe(0);
    expect(cornerBounds.maxX).toBeLessThanOrEqual(map.width - 1);
    expect(cornerBounds.maxY).toBeLessThanOrEqual(map.height - 1);
  });
});

describe('8-directional animation & ambient valley helpers', () => {
  it('vectorToDirection8 maps all 8 cardinal and diagonal directions accurately', () => {
    const cases: Array<[number, number, Direction8]> = [
      [0, -1, 'N'],
      [1, -1, 'NE'],
      [1, 0, 'E'],
      [1, 1, 'SE'],
      [0, 1, 'S'],
      [-1, 1, 'SW'],
      [-1, 0, 'W'],
      [-1, -1, 'NW'],
      // Off-axis vectors within each sector
      [0.2, -10, 'N'],
      [8, -7, 'NE'],
      [10, 1.5, 'E'],
      [6, 7.5, 'SE'],
      [-0.5, 9, 'S'],
      [-7, 6.5, 'SW'],
      [-9, -1, 'W'],
      [-6.5, -7.5, 'NW'],
    ];

    expect(DIRECTIONS_8).toHaveLength(8);
    for (const [dx, dy, expected] of cases) {
      expect(vectorToDirection8(dx, dy)).toBe(expected);
    }

    // Zero vector safely falls back to front-facing 'S'
    expect(vectorToDirection8(0, 0)).toBe('S');
  });

  it('getAnimFrame cycles deterministically within [0, frameCount - 1] with phase offsets', () => {
    // 4-frame animation at 4 fps -> advances 1 frame every 0.25s
    expect(getAnimFrame(0.0, 4, 4)).toBe(0);
    expect(getAnimFrame(0.25, 4, 4)).toBe(1);
    expect(getAnimFrame(0.5, 4, 4)).toBe(2);
    expect(getAnimFrame(0.75, 4, 4)).toBe(3);
    expect(getAnimFrame(1.0, 4, 4)).toBe(0);

    // Phase offsets shift frame deterministically
    expect(getAnimFrame(0.0, 4, 4, 1)).toBe(1);
    expect(getAnimFrame(0.0, 4, 4, 2)).toBe(2);
    expect(getAnimFrame(0.5, 4, 4, 3)).toBe(1);

    // Negative time/offsets and edge frame counts remain strictly in [0, frameCount - 1]
    for (let t = -3.5; t <= 5.5; t += 0.13) {
      const f = getAnimFrame(t, 6, 4, 1.5);
      expect(Number.isInteger(f)).toBe(true);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(4);
    }

    expect(getAnimFrame(1.2, 5, 1)).toBe(0);
    expect(getAnimFrame(1.2, 5, 0)).toBe(0);
    expect(getAnimFrame(Number.NaN, 5, 4)).toBe(0);
  });

  it('createAmbientBirds and updateAmbientBirds advance positions smoothly without NaN', () => {
    const map = generateValleyMap(48, 48, 1066);
    const birdsA = createAmbientBirds(map, 6);
    const birdsB = createAmbientBirds(map, 6);

    // Deterministic spawn for identical map seed
    expect(birdsA).toHaveLength(6);
    expect(birdsA).toEqual(birdsB);

    const initialPositions = birdsA.map((b) => ({ gx: b.gx, gy: b.gy }));

    // Simulate 120 frames (2 full seconds at 60fps)
    for (let i = 0; i < 120; i++) {
      updateAmbientBirds(birdsA, 1 / 60, map);
    }

    // Verify smooth finite motion and edge-wrap bounds
    let movedCount = 0;
    for (let i = 0; i < birdsA.length; i++) {
      const b = birdsA[i];
      expect(Number.isFinite(b.gx)).toBe(true);
      expect(Number.isFinite(b.gy)).toBe(true);
      expect(Number.isFinite(b.altitude)).toBe(true);
      expect(Number.isFinite(b.vx)).toBe(true);
      expect(Number.isFinite(b.vy)).toBe(true);
      expect(b.gx).toBeGreaterThanOrEqual(-6);
      expect(b.gx).toBeLessThanOrEqual(map.width + 6);
      expect(b.gy).toBeGreaterThanOrEqual(-6);
      expect(b.gy).toBeLessThanOrEqual(map.height + 6);

      if (b.gx !== initialPositions[i].gx || b.gy !== initialPositions[i].gy) {
        movedCount++;
      }
    }
    expect(movedCount).toBe(birdsA.length);

    // Invalid dt does not corrupt state
    updateAmbientBirds(birdsA, Number.NaN, map);
    updateAmbientBirds(birdsA, -0.5, map);
    for (const b of birdsA) {
      expect(Number.isNaN(b.gx)).toBe(false);
      expect(Number.isNaN(b.gy)).toBe(false);
    }
  });
});
