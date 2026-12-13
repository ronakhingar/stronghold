import { describe, expect, it } from 'vitest';
import { minimapToTile, tileToMinimap } from '../src/ui/minimap';
import { formatDelta, formatGoldDelta } from '../src/ui/scribeHud';

describe('Phase 3 UI — Isometric Minimap Coordinate Math', () => {
  const MAP_W = 48;
  const MAP_H = 48;
  const CANVAS_SIZE = 148;

  it('round-trips tileToMinimap <-> minimapToTile accurately across corners and center', () => {
    const samples = [
      { x: 0, y: 0 },
      { x: 47, y: 0 },
      { x: 0, y: 47 },
      { x: 47, y: 47 },
      { x: 24, y: 24 },
      { x: 12, y: 35 },
      { x: 39, y: 8 },
    ];

    for (const pt of samples) {
      const mini = tileToMinimap(pt.x, pt.y, MAP_W, MAP_H, CANVAS_SIZE);
      const back = minimapToTile(mini.x, mini.y, MAP_W, MAP_H, CANVAS_SIZE);

      expect(Math.abs(back.x - pt.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(back.y - pt.y)).toBeLessThanOrEqual(1);
    }
  });

  it('maps grid corners to the exact isometric diamond orientation (N top, E right, W left, S bottom)', () => {
    const north = tileToMinimap(0, 0, MAP_W, MAP_H, CANVAS_SIZE);
    const east = tileToMinimap(MAP_W, 0, MAP_W, MAP_H, CANVAS_SIZE);
    const west = tileToMinimap(0, MAP_H, MAP_W, MAP_H, CANVAS_SIZE);
    const south = tileToMinimap(MAP_W, MAP_H, MAP_W, MAP_H, CANVAS_SIZE);
    const center = tileToMinimap(MAP_W / 2, MAP_H / 2, MAP_W, MAP_H, CANVAS_SIZE);

    expect(north.x).toBeCloseTo(center.x, 5);
    expect(north.y).toBeLessThan(center.y);

    expect(south.x).toBeCloseTo(center.x, 5);
    expect(south.y).toBeGreaterThan(center.y);

    expect(east.x).toBeGreaterThan(center.x);
    expect(east.y).toBeCloseTo(center.y, 5);

    expect(west.x).toBeLessThan(center.x);
    expect(west.y).toBeCloseTo(center.y, 5);
  });

  it('clamps out-of-bounds minimap clicks safely inside [0, 47]', () => {
    const extremeClicks = [
      { mx: -100, my: -100 },
      { mx: 0, my: 0 },
      { mx: CANVAS_SIZE, my: 0 },
      { mx: 0, my: CANVAS_SIZE },
      { mx: CANVAS_SIZE, my: CANVAS_SIZE },
      { mx: 500, my: 500 },
      { mx: -40, my: 74 },
      { mx: 240, my: 74 },
    ];

    for (const click of extremeClicks) {
      const tile = minimapToTile(click.mx, click.my, MAP_W, MAP_H, CANVAS_SIZE);
      expect(Number.isInteger(tile.x)).toBe(true);
      expect(Number.isInteger(tile.y)).toBe(true);
      expect(tile.x).toBeGreaterThanOrEqual(0);
      expect(tile.x).toBeLessThanOrEqual(MAP_W - 1);
      expect(tile.y).toBeGreaterThanOrEqual(0);
      expect(tile.y).toBeLessThanOrEqual(MAP_H - 1);
    }
  });
});

describe('Phase 3 UI — Scribe Book Formatting Helpers', () => {
  it('formats positive, zero, and negative popularity deltas cleanly', () => {
    expect(formatDelta(3)).toBe('+3');
    expect(formatDelta(12)).toBe('+12');
    expect(formatDelta(0)).toBe('0');
    expect(formatDelta(-0)).toBe('0');
    expect(formatDelta(-4)).toBe('-4');
    expect(formatDelta(-10)).toBe('-10');
  });

  it('formats positive, zero, and negative gold cycle deltas cleanly', () => {
    expect(formatGoldDelta(8)).toBe('+8g');
    expect(formatGoldDelta(24)).toBe('+24g');
    expect(formatGoldDelta(0)).toBe('0g');
    expect(formatGoldDelta(-0)).toBe('0g');
    expect(formatGoldDelta(-4)).toBe('-4g');
    expect(formatGoldDelta(-15)).toBe('-15g');
  });
});
