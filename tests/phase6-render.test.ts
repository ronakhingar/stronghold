import { describe, expect, it, vi } from 'vitest';
import {
  drawGatehousePortcullis,
  getGatehouseArchGeometry,
} from '../src/render/buildingSprites';

function createMockCanvasContext() {
  const moveTos: Array<{ x: number; y: number }> = [];
  const lineTos: Array<{ x: number; y: number }> = [];

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => {
      moveTos.push({ x, y });
    }),
    lineTo: vi.fn((x: number, y: number) => {
      lineTos.push({ x, y });
    }),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, moveTos, lineTos };
}

describe('Phase 6 Render Helpers — Dual-Axis Gatehouse Archway & Sliding Portcullis Geometry', () => {
  it('returns opposite front archway sides, horizontal offsets, and slant directions for ew vs ns', () => {
    const ew = getGatehouseArchGeometry('ew');
    const ns = getGatehouseArchGeometry('ns');
    const defaultGeom = getGatehouseArchGeometry();

    // Default orientation matches 'ew'
    expect(defaultGeom).toEqual(ew);

    // Opposite front archway sides ('sw' for E-W wall vs 'se' for N-S wall)
    expect(ew.side).toBe('sw');
    expect(ns.side).toBe('se');

    // Finite, symmetric opposite horizontal offsets & matching positive vertical offset
    expect(Number.isFinite(ew.offsetX)).toBe(true);
    expect(Number.isFinite(ns.offsetX)).toBe(true);
    expect(Number.isFinite(ew.offsetY)).toBe(true);
    expect(Number.isFinite(ns.offsetY)).toBe(true);
    expect(ew.offsetX).toBeLessThan(0);
    expect(ns.offsetX).toBeGreaterThan(0);
    expect(ew.offsetX).toBeCloseTo(-ns.offsetX, 6);
    expect(ew.offsetY).toBeGreaterThan(0);
    expect(ew.offsetY).toBeCloseTo(ns.offsetY, 6);

    // Opposite isometric slant directions (-1 vs 1)
    expect(ew.slantDir).toBe(-1);
    expect(ns.slantDir).toBe(1);
    expect(ew.slantDir).toBe(-ns.slantDir);
  });

  it('draws the sliding iron portcullis inside the SW archway for ew and SE archway for ns', () => {
    const screenX = 320;
    const screenY = 240;

    // Closed 'ew' portcullis renders entirely on the SW (left) side of the gatehouse anchor
    const ewClosed = createMockCanvasContext();
    drawGatehousePortcullis(ewClosed.ctx, screenX, screenY, 0, 'ew');
    expect(ewClosed.moveTos.length).toBeGreaterThan(0);
    expect(ewClosed.lineTos.length).toBeGreaterThan(0);
    for (const pt of [...ewClosed.moveTos, ...ewClosed.lineTos]) {
      expect(pt.x).toBeLessThan(screenX);
    }

    // Closed 'ns' portcullis renders entirely on the SE (right) side of the gatehouse anchor
    const nsClosed = createMockCanvasContext();
    drawGatehousePortcullis(nsClosed.ctx, screenX, screenY, 0, 'ns');
    expect(nsClosed.moveTos.length).toBeGreaterThan(0);
    expect(nsClosed.lineTos.length).toBeGreaterThan(0);
    for (const pt of [...nsClosed.moveTos, ...nsClosed.lineTos]) {
      expect(pt.x).toBeGreaterThan(screenX);
    }

    // Raising the portcullis (openAmount = 1) lifts its lowest drawn vertex strictly higher on screen
    const nsOpen = createMockCanvasContext();
    drawGatehousePortcullis(nsOpen.ctx, screenX, screenY, 1, 'ns');
    const maxClosedY = Math.max(...nsClosed.lineTos.map((p) => p.y));
    const maxOpenY = Math.max(...nsOpen.lineTos.map((p) => p.y));
    expect(maxOpenY).toBeLessThan(maxClosedY);
  });
});
