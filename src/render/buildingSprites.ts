import type { BuildingOrientation, BuildingType, Resources } from '../sim/types';
import type { SpriteEntry } from './sprites';
import keepArtUrl from '../assets/keep-art.png';
import barracksArtUrl from '../assets/barracks-art.png';
import granaryArtUrl from '../assets/granary-art.png';
import greatTowerArtUrl from '../assets/great-tower-art.png';
import squareTowerArtUrl from '../assets/square-tower-art.png';
import gatehouseEwArtUrl from '../assets/gatehouse-ew-art.png';
import gatehouseNsArtUrl from '../assets/gatehouse-ns-art.png';
import hovelArtUrl from '../assets/hovel-art.png';
import windmillArtUrl from '../assets/windmill-art.png';
import bakeryArtUrl from '../assets/bakery-art.png';
import hunterPostArtUrl from '../assets/hunter-post-art.png';
import woodcutterArtUrl from '../assets/woodcutter-art.png';
import { loadBarracksArtwork, loadGranaryArtwork, loadKeepArtwork, loadSpriteArtwork } from './keepArtwork';

interface Pt {
  x: number;
  y: number;
}

interface BoxColors {
  top: string;
  left: string;
  right: string;
  outline?: string;
}

const OUTLINE_DARK = '#261e16';

// Harmonized Stronghold: Definitive Edition material palettes matching
// keep-art.png, granary-art.png, barracks-art.png, and oak-tree.png.
const STONE_KEEP_BODY: BoxColors = {
  top: '#b3a382',
  left: '#9d8f74',
  right: '#706550',
  outline: '#383126',
};

const STONE_KEEP_TURRET: BoxColors = {
  top: '#c4b595',
  left: '#9d8f74',
  right: '#615745',
  outline: '#383126',
};

const STONE_PLINTH: BoxColors = {
  top: '#a39373',
  left: '#8e8067',
  right: '#524939',
  outline: '#383126',
};

const OAK_TIMBER_WARM: BoxColors = {
  top: '#846240',
  left: '#6e5034',
  right: '#543b24',
  outline: '#2b1d10',
};

const OAK_TIMBER_DARK: BoxColors = {
  top: '#6e5034',
  left: '#543b24',
  right: '#3b2817',
  outline: '#21150b',
};

const STUCCO_PLASTER: BoxColors = {
  top: '#cfc1a5',
  left: '#cfc1a5',
  right: '#b5a587',
  outline: '#3b2817',
};

function createSpriteCanvas(
  width: number,
  height: number,
): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D context for building sprite');
  }
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function iso(ax: number, ay: number, u: number, v: number, z = 0): Pt {
  return {
    x: ax + (u - v) * 32,
    y: ay + (u + v) * 16 - z,
  };
}

function poly(
  ctx: CanvasRenderingContext2D,
  pts: readonly Pt[],
  fill: string,
  stroke?: string,
  lineWidth = 1,
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function line(
  ctx: CanvasRenderingContext2D,
  a: Pt,
  b: Pt,
  stroke: string,
  lineWidth = 1,
): void {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function hash2(a: number, b: number, salt: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Draws a soft feathered ground ambient-occlusion shadow + directional cast shadow
 * beneath an isometric building footprint so structures sit organically on the valley terrain.
 */
function drawFootprintBase(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  halfSpan: number,
  fill: string,
  edgeStroke: string,
): void {
  // Multi-layered soft feathered ambient-occlusion ground halo
  const aoLayers: ReadonlyArray<readonly [number, number, number, string]> = [
    [halfSpan + 0.14, 2, 2, 'rgba(22, 18, 12, 0.08)'],
    [halfSpan + 0.07, 1.5, 1.5, 'rgba(20, 16, 10, 0.14)'],
    [halfSpan + 0.02, 0.5, 0.5, 'rgba(18, 14, 9, 0.18)'],
  ];
  for (const [span, ox, oy, col] of aoLayers) {
    poly(
      ctx,
      [
        iso(ax + ox, ay + oy, -span, -span, 0),
        iso(ax + ox, ay + oy, span, -span, 0),
        iso(ax + ox, ay + oy, span, span, 0),
        iso(ax + ox, ay + oy, -span, span, 0),
      ],
      col,
    );
  }

  // Soft 2-stage directional bottom-right cast shadow
  const sh = halfSpan;
  poly(
    ctx,
    [
      iso(ax + 8, ay + 5, -sh, -sh, 0),
      iso(ax + 8, ay + 5, sh, -sh, 0),
      iso(ax + 8, ay + 5, sh, sh, 0),
      iso(ax + 8, ay + 5, -sh, sh, 0),
    ],
    'rgba(18, 14, 9, 0.12)',
  );
  poly(
    ctx,
    [
      iso(ax + 5, ay + 3, -sh, -sh, 0),
      iso(ax + 5, ay + 3, sh, -sh, 0),
      iso(ax + 5, ay + 3, sh, sh, 0),
      iso(ax + 5, ay + 3, -sh, sh, 0),
    ],
    'rgba(18, 14, 9, 0.22)',
  );

  const pad = halfSpan - 0.05;
  poly(
    ctx,
    [
      iso(ax, ay, -pad, -pad, 0),
      iso(ax, ay, pad, -pad, 0),
      iso(ax, ay, pad, pad, 0),
      iso(ax, ay, -pad, pad, 0),
    ],
    fill,
    edgeStroke,
    0.85,
  );

  // Subtle organic earth/stone dither flecks across the base pad
  const seed = Math.round(halfSpan * 100);
  const speckCount = Math.max(8, Math.round(halfSpan * 18));
  for (let i = 0; i < speckCount; i++) {
    const u = (hash2(i, seed, 11) * 2 - 1) * (pad - 0.08);
    const v = (hash2(i, seed, 23) * 2 - 1) * (pad - 0.08);
    const p = iso(ax, ay, u, v, 0.2);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(224, 206, 170, 0.12)'
        : i % 3 === 1
          ? 'rgba(34, 28, 20, 0.16)'
          : 'rgba(99, 108, 62, 0.14)';
    ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 1);
  }
}

/**
 * Draws an axis-aligned 3D isometric box from [u0..u1] x [v0..v1] x [z0..z1].
 * Visible faces: Top (z1), SW front-left (v = v1), SE front-right (u = u1).
 */
function drawIsoBox(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  z1: number,
  colors: BoxColors,
  detail?: 'stone' | 'wood' | 'plaster' | 'brick',
): void {
  const stroke = colors.outline ?? OUTLINE_DARK;
  const pTL = iso(ax, ay, u0, v0, z1);
  const pTR = iso(ax, ay, u1, v0, z1);
  const pTC = iso(ax, ay, u1, v1, z1);
  const pTW = iso(ax, ay, u0, v1, z1);

  const pBR = iso(ax, ay, u1, v0, z0);
  const pBC = iso(ax, ay, u1, v1, z0);
  const pBW = iso(ax, ay, u0, v1, z0);

  // SW front-left face (sunlit side)
  poly(ctx, [pTW, pTC, pBC, pBW], colors.left, stroke, 1);
  // SE front-right face (shaded side)
  poly(ctx, [pTC, pTR, pBR, pBC], colors.right, stroke, 1);
  // Top face
  poly(ctx, [pTL, pTR, pTC, pTW], colors.top, stroke, 1);

  const h = z1 - z0;
  if (detail === 'stone' && h >= 6) {
    // Hand-dressed weathered medieval limestone/sandstone masonry matching keep-art.png.
    const courseHeight = 5.5;
    const courseCount = Math.ceil(h / courseHeight);
    const swTints = [
      'rgba(226, 210, 174, 0.17)',
      'rgba(46, 39, 28, 0.14)',
      'rgba(206, 190, 154, 0.12)',
      'rgba(56, 48, 36, 0.18)',
      'rgba(238, 224, 192, 0.10)',
    ];
    const seTints = [
      'rgba(196, 180, 146, 0.11)',
      'rgba(34, 28, 20, 0.18)',
      'rgba(176, 160, 128, 0.08)',
      'rgba(42, 35, 25, 0.22)',
      'rgba(210, 194, 160, 0.07)',
    ];
    for (let c = 0; c < courseCount; c++) {
      const lo = z0 + c * courseHeight + 0.4;
      const hi = Math.min(z1 - 0.4, lo + courseHeight - 0.9);
      if (hi <= lo) continue;

      const leftCount = Math.max(2, Math.ceil((u1 - u0) * 3.5));
      const rightCount = Math.max(2, Math.ceil((v1 - v0) * 3.5));

      for (let j = -1; j < leftCount; j++) {
        const a = Math.max(u0, u0 + ((j + (c % 2) * 0.5) * (u1 - u0)) / leftCount);
        const b = Math.min(u1, u0 + ((j + 1 + (c % 2) * 0.5) * (u1 - u0)) / leftCount);
        if (b <= a + 0.02) continue;
        const rnd = hash2(j + 11, c + 3, Math.round(h * 13 + (u1 - u0) * 31));
        const tint = swTints[Math.floor(rnd * swTints.length)];
        poly(
          ctx,
          [
            iso(ax, ay, a, v1, lo),
            iso(ax, ay, b, v1, lo),
            iso(ax, ay, b, v1, hi),
            iso(ax, ay, a, v1, hi),
          ],
          tint,
        );
        // Subtle olive moss plinth weathering along ground-contact courses
        if (z0 <= 2 && c <= 1 && rnd > 0.34) {
          const mossCol = c === 0 ? 'rgba(99, 108, 62, 0.44)' : 'rgba(80, 89, 50, 0.28)';
          const mossHi = Math.min(hi, lo + (c === 0 ? 4.2 : 2.5));
          poly(
            ctx,
            [
              iso(ax, ay, a, v1, lo),
              iso(ax, ay, b, v1, lo),
              iso(ax, ay, b, v1, mossHi),
              iso(ax, ay, a, v1, mossHi),
            ],
            mossCol,
          );
        }
        // Vertical ashlar mortar joint
        line(ctx, iso(ax, ay, a, v1, lo), iso(ax, ay, a, v1, hi), 'rgba(56, 49, 38, 0.44)', 0.85);
        // Sunlit chiseled top bevel highlight on dressed block
        if (b - a > 0.09) {
          line(
            ctx,
            iso(ax, ay, a + 0.02, v1, hi - 0.45),
            iso(ax, ay, b - 0.02, v1, hi - 0.45),
            'rgba(246, 234, 202, 0.22)',
            0.75,
          );
        }
      }

      for (let j = -1; j < rightCount; j++) {
        const a = Math.max(v0, v0 + ((j + (c % 2) * 0.5) * (v1 - v0)) / rightCount);
        const b = Math.min(v1, v0 + ((j + 1 + (c % 2) * 0.5) * (v1 - v0)) / rightCount);
        if (b <= a + 0.02) continue;
        const rnd = hash2(j + 17, c + 5, Math.round(h * 19 + (v1 - v0) * 29));
        const tint = seTints[Math.floor(rnd * seTints.length)];
        poly(
          ctx,
          [
            iso(ax, ay, u1, a, lo),
            iso(ax, ay, u1, b, lo),
            iso(ax, ay, u1, b, hi),
            iso(ax, ay, u1, a, hi),
          ],
          tint,
        );
        // Subtle olive moss weathering on shaded SE ground-contact courses
        if (z0 <= 2 && c <= 1 && rnd > 0.32) {
          const mossCol = c === 0 ? 'rgba(80, 89, 50, 0.46)' : 'rgba(68, 76, 42, 0.28)';
          const mossHi = Math.min(hi, lo + (c === 0 ? 4.2 : 2.4));
          poly(
            ctx,
            [
              iso(ax, ay, u1, a, lo),
              iso(ax, ay, u1, b, lo),
              iso(ax, ay, u1, b, mossHi),
              iso(ax, ay, u1, a, mossHi),
            ],
            mossCol,
          );
        }
        line(ctx, iso(ax, ay, u1, a, lo), iso(ax, ay, u1, a, hi), 'rgba(32, 26, 18, 0.50)', 0.85);
      }
    }
    // Horizontal ashlar mortar bed joints
    for (let z = z0 + courseHeight; z < z1 - 0.8; z += courseHeight) {
      line(ctx, iso(ax, ay, u0, v1, z), iso(ax, ay, u1, v1, z), 'rgba(56, 49, 38, 0.44)', 0.9);
      line(ctx, iso(ax, ay, u1, v1, z), iso(ax, ay, u1, v0, z), 'rgba(32, 26, 18, 0.52)', 0.9);
    }
    // Subtle sunlit bevel edge along top sunlit corner of stone block
    line(ctx, pTW, pTC, 'rgba(246, 236, 208, 0.34)', 0.9);
    line(ctx, pTL, pTW, 'rgba(246, 236, 208, 0.24)', 0.8);
  } else if (detail === 'wood' && h >= 4) {
    // Weathered dark-oak horizontal plank courses matching granary-art.png & barracks-art.png
    const step = 4;
    let row = 0;
    for (let z = z0; z < z1 - 1; z += step) {
      const zNext = Math.min(z1, z + step);
      const jitter = hash2(row, Math.round(z1), 77);
      const plankTint =
        jitter > 0.55 ? 'rgba(182, 140, 88, 0.12)' : 'rgba(28, 17, 9, 0.14)';
      poly(
        ctx,
        [
          iso(ax, ay, u0, v1, z),
          iso(ax, ay, u1, v1, z),
          iso(ax, ay, u1, v1, zNext),
          iso(ax, ay, u0, v1, zNext),
        ],
        plankTint,
      );
      if (z > z0) {
        line(ctx, iso(ax, ay, u0, v1, z), iso(ax, ay, u1, v1, z), 'rgba(34, 21, 11, 0.48)', 0.95);
        line(
          ctx,
          iso(ax, ay, u0, v1, z - 0.6),
          iso(ax, ay, u1, v1, z - 0.6),
          'rgba(202, 162, 110, 0.15)',
          0.7,
        );
        line(ctx, iso(ax, ay, u1, v1, z), iso(ax, ay, u1, v0, z), 'rgba(24, 15, 8, 0.54)', 0.95);
      }
      row++;
    }
  } else if (detail === 'brick' && h >= 4) {
    const step = 3.8;
    let row = 0;
    for (let z = z0 + step; z < z1; z += step) {
      line(ctx, iso(ax, ay, u0, v1, z), iso(ax, ay, u1, v1, z), 'rgba(54, 24, 14, 0.48)', 0.9);
      line(ctx, iso(ax, ay, u1, v1, z), iso(ax, ay, u1, v0, z), 'rgba(38, 16, 10, 0.54)', 0.9);
      const offset = row % 2 === 0 ? 0.34 : 0.66;
      const uMid = u0 + (u1 - u0) * offset;
      const vMid = v0 + (v1 - v0) * (1 - offset);
      line(
        ctx,
        iso(ax, ay, uMid, v1, z - step),
        iso(ax, ay, uMid, v1, z),
        'rgba(52, 22, 14, 0.36)',
        0.8,
      );
      line(
        ctx,
        iso(ax, ay, u1, vMid, z - step),
        iso(ax, ay, u1, vMid, z),
        'rgba(36, 15, 9, 0.42)',
        0.8,
      );
      row++;
    }
  } else if (detail === 'plaster' && h >= 10) {
    // Subtle aged lime-wash plaster weathering matching barracks-art.png stucco
    for (let i = 0; i < 6; i++) {
      const tu = u0 + (u1 - u0) * (0.12 + hash2(i, 3, 41) * 0.72);
      const tz = z0 + h * (0.15 + hash2(i, 7, 43) * 0.68);
      const p = iso(ax, ay, tu, v1, tz);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 110, 82, 0.14)' : 'rgba(244, 234, 210, 0.15)';
      ctx.fillRect(Math.round(p.x - 2), Math.round(p.y - 1), 5, 3);
    }

    // Classic medieval Tudor dark-oak half-timber framing matching barracks-art.png
    const beamDark = '#3b2817';
    const beamMid = '#543b24';
    const uMid = (u0 + u1) * 0.5;
    const vMid = (v0 + v1) * 0.5;
    const zMid = (z0 + z1) * 0.52;

    // Sill & wall-plate horizontal oak beams
    line(ctx, iso(ax, ay, u0, v1, z0 + 0.8), iso(ax, ay, u1, v1, z0 + 0.8), beamDark, 1.8);
    line(ctx, iso(ax, ay, u1, v1, z0 + 0.8), iso(ax, ay, u1, v0, z0 + 0.8), beamDark, 1.8);
    line(ctx, iso(ax, ay, u0, v1, z1 - 0.6), iso(ax, ay, u1, v1, z1 - 0.6), beamMid, 1.8);
    line(ctx, iso(ax, ay, u1, v1, z1 - 0.6), iso(ax, ay, u1, v0, z1 - 0.6), beamDark, 1.8);

    // Vertical corner & center posts
    line(ctx, iso(ax, ay, u0, v1, z0), iso(ax, ay, u0, v1, z1), beamMid, 2.2);
    line(ctx, iso(ax, ay, uMid, v1, z0), iso(ax, ay, uMid, v1, z1), beamMid, 1.6);
    line(ctx, iso(ax, ay, u1, v1, z0), iso(ax, ay, u1, v1, z1), beamDark, 2.2);
    line(ctx, iso(ax, ay, u1, vMid, z0), iso(ax, ay, u1, vMid, z1), beamDark, 1.6);
    line(ctx, iso(ax, ay, u1, v0, z0), iso(ax, ay, u1, v0, z1), beamDark, 2.2);

    // Horizontal cross-beam & diagonal Tudor knee braces
    line(ctx, iso(ax, ay, u0, v1, zMid), iso(ax, ay, u1, v1, zMid), beamMid, 1.6);
    line(ctx, iso(ax, ay, u1, v1, zMid), iso(ax, ay, u1, v0, zMid), beamDark, 1.6);
    line(ctx, iso(ax, ay, u0, v1, z0), iso(ax, ay, uMid, v1, zMid), beamMid, 1.3);
    line(ctx, iso(ax, ay, u1, v1, z0), iso(ax, ay, uMid, v1, zMid), beamMid, 1.2);
    line(ctx, iso(ax, ay, u1, vMid, z0), iso(ax, ay, u1, v0, zMid), beamDark, 1.3);
  }
}

/**
 * Draws an isometric pitched gable roof with ridge along the U axis (NW-SE ridge)
 * or V axis (NE-SW ridge), with specialized golden-ochre thatch, weathered terracotta
 * clay tiles, or timber/slate shingles.
 */
function drawIsoGableRoof(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  zBase: number,
  ridgeH: number,
  axis: 'u' | 'v',
  colors: {
    sunSlope: string;
    shadeSlope: string;
    gableWall: string;
    ridgeBeam: string;
    stripeColor: string;
  },
  roofStyle: 'thatch' | 'tile' | 'shingle' = 'shingle',
): void {
  const zPeak = zBase + ridgeH;

  if (axis === 'u') {
    const vMid = (v0 + v1) * 0.5;
    const ridgeA = iso(ax, ay, u0, vMid, zPeak);
    const ridgeB = iso(ax, ay, u1, vMid, zPeak);
    const eSW0 = iso(ax, ay, u0, v1, zBase);
    const eSW1 = iso(ax, ay, u1, v1, zBase);
    const eNE0 = iso(ax, ay, u0, v0, zBase);
    const eNE1 = iso(ax, ay, u1, v0, zBase);

    // Back NE roof slope (subtle glimpse on top)
    poly(ctx, [ridgeA, ridgeB, eNE1, eNE0], colors.shadeSlope, OUTLINE_DARK, 1);
    // Sunlit SW roof slope
    poly(ctx, [ridgeA, ridgeB, eSW1, eSW0], colors.sunSlope, OUTLINE_DARK, 1);
    // Front SE gable triangle
    poly(ctx, [ridgeB, eNE1, eSW1], colors.gableWall, OUTLINE_DARK, 1);
    // Subtle dark-oak gable truss cross-beam
    line(
      ctx,
      iso(ax, ay, u1, vMid, zPeak - 1),
      iso(ax, ay, u1, vMid, zBase + 1),
      '#3b2817',
      1.3,
    );

    if (roofStyle === 'thatch') {
      // Shaggy golden-ochre straw strokes matching granary-art.png
      const strawCount = 16;
      for (let i = 1; i < strawCount; i++) {
        const t = i / strawCount;
        const u = u0 + (u1 - u0) * t;
        const rnd = hash2(i, Math.round(zBase), 103);
        const col =
          rnd > 0.62
            ? 'rgba(232, 206, 132, 0.42)'
            : rnd > 0.28
              ? 'rgba(125, 93, 40, 0.45)'
              : 'rgba(166, 130, 63, 0.42)';
        line(
          ctx,
          iso(ax, ay, u, vMid, zPeak - 0.5),
          iso(ax, ay, u, v1, zBase - 0.6),
          col,
          1.1,
        );
      }
      // Layered bundled thatch course tiers + sunlit golden highlights
      for (let row = 1; row <= 5; row++) {
        const t = row / 6;
        const v = vMid + (v1 - vMid) * t;
        const z = zPeak + (zBase - zPeak) * t;
        line(ctx, iso(ax, ay, u0, v, z), iso(ax, ay, u1, v, z), 'rgba(92, 66, 24, 0.34)', 0.9);
        for (let col = 0; col < 10; col++) {
          const u = u0 + (u1 - u0) * ((col + (row % 2) * 0.42 + 0.12) / 10);
          const p = iso(ax, ay, u, v, z);
          const strokeCol =
            (col + row) % 3 === 0 ? 'rgba(244, 220, 146, 0.44)' : 'rgba(125, 93, 40, 0.34)';
          line(ctx, { x: p.x, y: p.y - 0.5 }, { x: p.x - 1.5, y: p.y + 2.2 }, strokeCol, 0.9);
        }
      }
      // Thick overhanging straw eave shadow lip
      line(ctx, eSW0, eSW1, '#61461c', 1.8);
      // Pegged timber ridge pole with golden straw binding
      line(ctx, ridgeA, ridgeB, colors.ridgeBeam, 2.4);
      line(
        ctx,
        { x: ridgeA.x, y: ridgeA.y - 0.8 },
        { x: ridgeB.x, y: ridgeB.y - 0.8 },
        'rgba(232, 204, 130, 0.55)',
        1,
      );
    } else if (roofStyle === 'tile') {
      // Weathered medieval clay terracotta tiles matching barracks-art.png
      const rows = 6;
      const cols = 8;
      for (let r = 0; r < rows; r++) {
        const t0 = r / rows;
        const t1 = (r + 1) / rows;
        const va = vMid + (v1 - vMid) * t0;
        const vb = vMid + (v1 - vMid) * t1;
        const za = zPeak + (zBase - zPeak) * t0;
        const zb = zPeak + (zBase - zPeak) * t1;
        for (let c = 0; c < cols; c++) {
          const ua = u0 + ((u1 - u0) * c) / cols;
          const ub = u0 + ((u1 - u0) * (c + 1)) / cols;
          const rnd = hash2(c + 5, r + 7, Math.round(zBase * 3));
          const tileTint =
            rnd > 0.66
              ? 'rgba(205, 118, 82, 0.24)'
              : rnd < 0.30
                ? 'rgba(58, 22, 13, 0.26)'
                : 'rgba(130, 56, 36, 0.12)';
          poly(
            ctx,
            [
              iso(ax, ay, ua, va, za),
              iso(ax, ay, ub, va, za),
              iso(ax, ay, ub, vb, zb),
              iso(ax, ay, ua, vb, zb),
            ],
            tileTint,
          );
        }
        // Dark overlapping clay-tile course shadow
        line(ctx, iso(ax, ay, u0, vb, zb), iso(ax, ay, u1, vb, zb), 'rgba(46, 18, 11, 0.48)', 0.9);
        // Sunlit warm lip on top edge of course
        if (r > 0) {
          line(
            ctx,
            iso(ax, ay, u0, va, za),
            iso(ax, ay, u1, va, za),
            'rgba(226, 152, 116, 0.24)',
            0.7,
          );
        }
      }
      // Vertical tile flutes running down slope
      for (let c = 1; c < cols; c++) {
        const u = u0 + ((u1 - u0) * c) / cols;
        line(ctx, iso(ax, ay, u, vMid, zPeak), iso(ax, ay, u, v1, zBase), colors.stripeColor, 0.9);
      }
      // Heavy terracotta ridge capping beam
      line(ctx, ridgeA, ridgeB, colors.ridgeBeam, 2.5);
      line(
        ctx,
        { x: ridgeA.x, y: ridgeA.y - 0.8 },
        { x: ridgeB.x, y: ridgeB.y - 0.8 },
        'rgba(218, 144, 108, 0.42)',
        0.9,
      );
    } else {
      // Shingled wood / slate roof
      const stripes = 7;
      for (let i = 1; i < stripes; i++) {
        const t = i / stripes;
        const u = u0 + (u1 - u0) * t;
        line(ctx, iso(ax, ay, u, vMid, zPeak), iso(ax, ay, u, v1, zBase), colors.stripeColor, 0.9);
      }
      for (let row = 1; row <= 5; row++) {
        const t = row / 6;
        const v = vMid + (v1 - vMid) * t;
        const z = zPeak + (zBase - zPeak) * t;
        line(ctx, iso(ax, ay, u0, v, z), iso(ax, ay, u1, v, z), 'rgba(28, 22, 16, 0.28)', 0.85);
        for (let col = 0; col < 7; col++) {
          const u = u0 + (u1 - u0) * ((col + (row % 2) * 0.45 + 0.15) / 7);
          const p = iso(ax, ay, u, v, z);
          line(ctx, { x: p.x, y: p.y }, { x: p.x + 2, y: p.y + 1 }, 'rgba(235, 222, 188, 0.22)', 0.8);
        }
      }
      line(ctx, ridgeA, ridgeB, colors.ridgeBeam, 2.2);
    }
  } else {
    const uMid = (u0 + u1) * 0.5;
    const ridgeA = iso(ax, ay, uMid, v0, zPeak);
    const ridgeB = iso(ax, ay, uMid, v1, zPeak);
    const eNW = iso(ax, ay, u0, v0, zBase);
    const eSW = iso(ax, ay, u0, v1, zBase);
    const eNE = iso(ax, ay, u1, v0, zBase);
    const eSE = iso(ax, ay, u1, v1, zBase);

    // Sunlit NW/W slope
    poly(ctx, [ridgeA, ridgeB, eSW, eNW], colors.sunSlope, OUTLINE_DARK, 1);
    // Shaded SE/E slope
    poly(ctx, [ridgeA, ridgeB, eSE, eNE], colors.shadeSlope, OUTLINE_DARK, 1);
    // Front SW gable triangle
    poly(ctx, [ridgeB, eSW, eSE], colors.gableWall, OUTLINE_DARK, 1);

    const stripes = 6;
    for (let i = 1; i < stripes; i++) {
      const t = i / stripes;
      const v = v0 + (v1 - v0) * t;
      line(ctx, iso(ax, ay, uMid, v, zPeak), iso(ax, ay, u1, v, zBase), colors.stripeColor, 1);
    }
    for (let row = 1; row <= 5; row++) {
      const t = row / 6;
      const u = uMid + (u1 - uMid) * t;
      const z = zPeak + (zBase - zPeak) * t;
      line(ctx, iso(ax, ay, u, v0, z), iso(ax, ay, u, v1, z), 'rgba(31, 22, 14, 0.24)', 0.8);
      for (let col = 0; col < 7; col++) {
        const v = v0 + (v1 - v0) * ((col + (row % 2) * 0.45 + 0.15) / 7);
        const p = iso(ax, ay, u, v, z);
        line(ctx, { x: p.x, y: p.y }, { x: p.x - 2, y: p.y + 1 }, 'rgba(255, 231, 170, 0.20)', 0.8);
      }
    }
    line(ctx, ridgeA, ridgeB, colors.ridgeBeam, 2.2);
  }
}

/**
 * Draws corbel stone brackets & deep machicolation underside shadow pockets directly beneath
 * overhanging battlements on towers and gatehouses — echoing keep-art.png's fortress silhouette.
 */
function drawMachicolations(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  zParapet: number,
  corbelDrop: number,
  countPerSide: number,
): void {
  const zLow = zParapet - corbelDrop;
  // Deep shadow recess band tucked directly under parapet overhang
  poly(
    ctx,
    [
      iso(ax, ay, u0, v1, zParapet),
      iso(ax, ay, u1, v1, zParapet),
      iso(ax, ay, u1, v1, zParapet - 2.2),
      iso(ax, ay, u0, v1, zParapet - 2.2),
    ],
    'rgba(32, 26, 18, 0.55)',
  );
  poly(
    ctx,
    [
      iso(ax, ay, u1, v1, zParapet),
      iso(ax, ay, u1, v0, zParapet),
      iso(ax, ay, u1, v0, zParapet - 2.2),
      iso(ax, ay, u1, v1, zParapet - 2.2),
    ],
    'rgba(24, 19, 13, 0.62)',
  );

  // Carved projecting stone corbel teeth along visible SW & SE faces
  const du = (u1 - u0) / (countPerSide * 2 + 1);
  for (let i = 0; i < countPerSide; i++) {
    const ua = u0 + (i * 2 + 1) * du;
    const ub = ua + du * 0.92;
    // Shadow tooth between corbels
    poly(
      ctx,
      [
        iso(ax, ay, ua, v1 + 0.01, zLow),
        iso(ax, ay, ub, v1 + 0.01, zLow),
        iso(ax, ay, ub, v1 + 0.01, zParapet),
        iso(ax, ay, ua, v1 + 0.01, zParapet),
      ],
      '#9d8f74',
      '#383126',
      0.7,
    );
    line(
      ctx,
      iso(ax, ay, ua, v1 + 0.01, zLow + 0.5),
      iso(ax, ay, ub, v1 + 0.01, zLow + 0.5),
      'rgba(32, 26, 18, 0.62)',
      1.1,
    );
  }

  const dv = (v1 - v0) / (countPerSide * 2 + 1);
  for (let i = 0; i < countPerSide; i++) {
    const va = v0 + (i * 2 + 1) * dv;
    const vb = va + dv * 0.92;
    poly(
      ctx,
      [
        iso(ax, ay, u1 + 0.01, va, zLow),
        iso(ax, ay, u1 + 0.01, vb, zLow),
        iso(ax, ay, u1 + 0.01, vb, zParapet),
        iso(ax, ay, u1 + 0.01, va, zParapet),
      ],
      '#706550',
      '#383126',
      0.7,
    );
    line(
      ctx,
      iso(ax, ay, u1 + 0.01, va, zLow + 0.5),
      iso(ax, ay, u1 + 0.01, vb, zLow + 0.5),
      'rgba(24, 19, 13, 0.68)',
      1.1,
    );
  }
}

/**
 * Draws crenellated warm limestone merlons with chiseled bevel highlights around a parapet rim.
 */
function drawCrenellations(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  zBase: number,
  merlonH: number,
  merlonThick: number,
  countPerSide: number,
): void {
  const stoneColors: BoxColors = {
    top: '#c4b595',
    left: '#a39373',
    right: '#706550',
    outline: '#383126',
  };
  const du = (u1 - u0) / (countPerSide * 2 - 1);
  const dv = (v1 - v0) / (countPerSide * 2 - 1);

  const drawMerlon = (mu0: number, mv0: number, mu1: number, mv1: number): void => {
    drawIsoBox(ctx, ax, ay, mu0, mv0, mu1, mv1, zBase, zBase + merlonH, stoneColors);
    // Chiseled sunlit top bevel highlight matching keep-art.png merlon caps
    line(
      ctx,
      iso(ax, ay, mu0, mv1, zBase + merlonH),
      iso(ax, ay, mu1, mv1, zBase + merlonH),
      'rgba(248, 238, 212, 0.45)',
      0.9,
    );
    line(
      ctx,
      iso(ax, ay, mu0, mv0, zBase + merlonH),
      iso(ax, ay, mu0, mv1, zBase + merlonH),
      'rgba(248, 238, 212, 0.32)',
      0.8,
    );
  };

  // Back NW edge (v = v0)
  for (let i = 0; i < countPerSide; i++) {
    const ua = u0 + i * 2 * du;
    drawMerlon(ua, v0, ua + du, v0 + merlonThick);
  }
  // Back NE edge (u = u0)
  for (let i = 1; i < countPerSide - 1; i++) {
    const va = v0 + i * 2 * dv;
    drawMerlon(u0, va, u0 + merlonThick, va + dv);
  }
  // Front SW edge (v = v1)
  for (let i = 0; i < countPerSide; i++) {
    const ua = u0 + i * 2 * du;
    drawMerlon(ua, v1 - merlonThick, ua + du, v1);
  }
  // Front SE edge (u = u1)
  for (let i = 1; i < countPerSide - 1; i++) {
    const va = v0 + i * 2 * dv;
    drawMerlon(u1 - merlonThick, va, u1, va + dv);
  }
}

/**
 * Pixel-art offset from the Keep center (screenX, screenY) to mount the animated royal pennant.
 */
export const KEEP_BANNER_OFFSET = { x: -4, y: -74 } as const;
export const SQUARE_TOWER_BANNER_OFFSET = { x: 0, y: -96 } as const;
export const GREAT_TOWER_BANNER_OFFSET = { x: 0, y: -140 } as const;

// ---------------------------------------------------------------------------
// 1. STONE KEEP (3x3) — Warm limestone fallback matching keep-art.png
// ---------------------------------------------------------------------------
function buildKeepSprite(): SpriteEntry {
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Ground courtyard & heavy weathered limestone plinth
  drawFootprintBase(ctx, ax, ay, 1.48, '#736855', '#3e372b');
  drawIsoBox(ctx, ax, ay, -1.36, -1.36, 1.36, 1.36, 0, 7, STONE_PLINTH, 'stone');

  const turretStone: BoxColors = STONE_KEEP_TURRET;
  const bodyStone: BoxColors = STONE_KEEP_BODY;

  // North turret
  drawIsoBox(ctx, ax, ay, -1.22, -1.22, -0.58, -0.58, 7, 56, turretStone, 'stone');
  drawCrenellations(ctx, ax, ay, -1.24, -1.24, -0.56, -0.56, 56, 5, 0.14, 2);

  // Main fortress keep core
  drawIsoBox(ctx, ax, ay, -1.04, -1.04, 1.04, 1.04, 7, 46, bodyStone, 'stone');
  drawMachicolations(ctx, ax, ay, -1.04, -1.04, 1.04, 1.04, 46, 5, 4);
  drawCrenellations(ctx, ax, ay, -1.06, -1.06, 1.06, 1.06, 46, 5, 0.14, 4);

  // West turret (left)
  drawIsoBox(ctx, ax, ay, -1.24, 0.56, -0.56, 1.24, 7, 56, turretStone, 'stone');
  drawCrenellations(ctx, ax, ay, -1.26, 0.54, -0.54, 1.26, 56, 5, 0.14, 2);

  // East turret (right)
  drawIsoBox(ctx, ax, ay, 0.56, -1.24, 1.24, -0.56, 7, 56, turretStone, 'stone');
  drawCrenellations(ctx, ax, ay, 0.54, -1.26, 1.26, -0.54, 56, 5, 0.14, 2);

  // Inner rooftop penthouse & watch turret (holds the royal banner)
  drawIsoBox(ctx, ax, ay, -0.45, -0.45, 0.45, 0.45, 46, 62, turretStone, 'stone');
  drawCrenellations(ctx, ax, ay, -0.47, -0.47, 0.47, 0.47, 62, 4, 0.12, 2);
  // Roof wooden hatch on keep roof
  poly(
    ctx,
    [
      iso(ax, ay, 0.1, 0.1, 47),
      iso(ax, ay, 0.55, 0.1, 47),
      iso(ax, ay, 0.55, 0.55, 47),
      iso(ax, ay, 0.1, 0.55, 47),
    ],
    '#543b24',
    OUTLINE_DARK,
    1,
  );

  // South front turret (closest)
  drawIsoBox(ctx, ax, ay, 0.56, 0.56, 1.24, 1.24, 7, 56, turretStone, 'stone');
  drawCrenellations(ctx, ax, ay, 0.54, 0.54, 1.26, 1.26, 56, 5, 0.14, 2);

  // Arched timber portcullis gatehouse on SW front face (v = 1.04)
  const gateL = -0.34;
  const gateR = 0.34;
  drawIsoBox(
    ctx,
    ax,
    ay,
    gateL - 0.1,
    0.96,
    gateR + 0.1,
    1.18,
    7,
    29,
    { top: '#b3a382', left: '#8e8067', right: '#615745', outline: '#383126' },
    'stone',
  );
  poly(
    ctx,
    [
      iso(ax, ay, gateL, 1.19, 7),
      iso(ax, ay, gateR, 1.19, 7),
      iso(ax, ay, gateR, 1.19, 21),
      iso(ax, ay, 0.15, 1.19, 25),
      iso(ax, ay, -0.15, 1.19, 25),
      iso(ax, ay, gateL, 1.19, 21),
    ],
    '#1d1712',
    '#383126',
    1,
  );
  for (let i = -2; i <= 2; i++) {
    const u = i * 0.12;
    line(ctx, iso(ax, ay, u, 1.2, 9), iso(ax, ay, u, 1.2, 23), '#595854', 1.2);
  }
  for (let z = 12; z <= 21; z += 4) {
    line(ctx, iso(ax, ay, gateL + 0.04, 1.2, z), iso(ax, ay, gateR - 0.04, 1.2, z), '#4c4b47', 1.2);
  }

  // Arrow-slit embrasures on SW & SE walls and turrets
  const slits: Array<[number, number, number, 'sw' | 'se']> = [
    [-0.9, 1.25, 36, 'sw'],
    [-0.9, 1.25, 22, 'sw'],
    [0.9, 1.25, 36, 'sw'],
    [0.9, 1.25, 22, 'sw'],
    [1.05, -0.18, 30, 'se'],
    [1.05, 0.2, 30, 'se'],
    [1.25, -0.9, 36, 'se'],
    [1.25, 0.9, 36, 'se'],
  ];
  for (const [u, v, z, face] of slits) {
    const pTop = iso(ax, ay, u, v, z + 5);
    const pBot = iso(ax, ay, u, v, z - 4);
    line(ctx, pTop, pBot, '#1e1915', 2);
    if (face === 'sw') {
      line(ctx, iso(ax, ay, u - 0.05, v, z + 1), iso(ax, ay, u + 0.05, v, z + 1), '#1e1915', 1.2);
    } else {
      line(ctx, iso(ax, ay, u, v - 0.05, z + 1), iso(ax, ay, u, v + 0.05, z + 1), '#1e1915', 1.2);
    }
  }

  // Crimson-and-gold wall heraldic shield above gatehouse
  const shTop = iso(ax, ay, 0, 1.19, 39);
  const shL = iso(ax, ay, -0.14, 1.19, 37);
  const shR = iso(ax, ay, 0.14, 1.19, 37);
  const shBot = iso(ax, ay, 0, 1.19, 31);
  poly(ctx, [shL, shTop, shR, shBot], '#9e2f2b', '#d4af37', 1);

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 2. STOCKPILE (3x3) + Live Goods Overlay
// ---------------------------------------------------------------------------
function buildStockpileSprite(): SpriteEntry {
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 1.46, '#5c4b37', '#35291c');

  // Heavy weathered dark-oak plank storage deck
  drawIsoBox(
    ctx,
    ax,
    ay,
    -1.36,
    -1.36,
    1.36,
    1.36,
    0,
    5,
    { top: '#8c6e4b', left: '#6e5034', right: '#543b24', outline: '#3b2817' },
    'wood',
  );

  // Subtle plank-to-plank oak grain & seam lines across deck top
  for (let i = -1.15; i <= 1.15; i += 0.23) {
    line(ctx, iso(ax, ay, i, -1.34, 5), iso(ax, ay, i, 1.34, 5), 'rgba(46, 31, 18, 0.42)', 0.7);
    line(
      ctx,
      iso(ax, ay, i + 0.04, -1.32, 5.1),
      iso(ax, ay, i + 0.04, 1.32, 5.1),
      'rgba(196, 162, 114, 0.16)',
      0.6,
    );
  }
  // Cross sleeper seams dividing the 4 storage quadrants cleanly
  line(ctx, iso(ax, ay, -1.34, 0, 5.1), iso(ax, ay, 1.34, 0, 5.1), 'rgba(52, 36, 20, 0.52)', 1.1);
  line(ctx, iso(ax, ay, 0, -1.34, 5.1), iso(ax, ay, 0, 1.34, 5.1), 'rgba(52, 36, 20, 0.52)', 1.1);

  // Corner weathered oak bollards / timber posts with stone footings
  const corners: Array<[number, number]> = [
    [-1.3, -1.3],
    [1.16, -1.3],
    [-1.3, 1.16],
    [1.16, 1.16],
  ];
  for (const [cu, cv] of corners) {
    drawIsoBox(ctx, ax, ay, cu, cv, cu + 0.16, cv + 0.16, 5, 13, OAK_TIMBER_WARM);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Renders live stacked timber logs, warm limestone blocks, wheat sheaves, and flour sacks
 * directly on the Stockpile timber deck proportional to actual stored resource counts.
 */
export function drawStockpileGoods(
  ctx: CanvasRenderingContext2D,
  resources: Readonly<Resources>,
  screenX: number,
  screenY: number,
): void {
  const ax = screenX;
  const ay = screenY;

  // 1. NW Quadrant: Cut Timber Logs (wood)
  const woodStacks = Math.min(9, Math.ceil(resources.wood / 18));
  if (woodStacks > 0) {
    const logCols = 3;
    for (let i = 0; i < woodStacks; i++) {
      const layer = Math.floor(i / logCols);
      const col = i % logCols;
      const u0 = -1.16;
      const u1 = -0.22;
      const v0 = -1.1 + col * 0.28 + layer * 0.07;
      const z0 = 5 + layer * 5;
      drawIsoBox(ctx, ax, ay, u0, v0, u1, v0 + 0.22, z0, z0 + 5, {
        top: '#7e5d3c',
        left: '#5c4128',
        right: '#c4a272', // pale warm cut log end-grain
        outline: '#3b2817',
      });
    }
  }

  // 2. NE Quadrant: Dressed Warm Limestone Blocks (stone — matching keep-art.png)
  const stoneBlocks = Math.min(8, Math.ceil(resources.stone / 12));
  if (stoneBlocks > 0) {
    for (let i = 0; i < stoneBlocks; i++) {
      const layer = Math.floor(i / 4);
      const slot = i % 4;
      const gx = slot % 2;
      const gy = Math.floor(slot / 2);
      const u0 = 0.22 + gx * 0.45;
      const v0 = -1.12 + gy * 0.45;
      const z0 = 5 + layer * 7;
      drawIsoBox(ctx, ax, ay, u0, v0, u0 + 0.38, v0 + 0.38, z0, z0 + 7, {
        top: '#c4b595',
        left: '#9d8f74',
        right: '#706550',
        outline: '#383126',
      });
      for (let j = 0; j < 5; j++) {
        const du = 0.04 + hash2(i, j, 91) * 0.29;
        const dv = 0.04 + hash2(i, j, 92) * 0.29;
        const p = iso(ax, ay, u0 + du, v0 + dv, z0 + 7.2);
        ctx.fillStyle = j % 2 ? 'rgba(56, 49, 38, 0.24)' : 'rgba(244, 232, 200, 0.26)';
        ctx.fillRect(p.x, p.y, 1, 0.65);
      }
    }
  }

  // 3. SW Quadrant: Golden Wheat Sheaves (wheat)
  const wheatBundles = Math.min(6, Math.ceil(resources.wheat / 3));
  if (wheatBundles > 0) {
    for (let i = 0; i < wheatBundles; i++) {
      const layer = Math.floor(i / 3);
      const col = i % 3;
      const u0 = -1.12 + col * 0.32;
      const v0 = 0.26 + layer * 0.14;
      const z0 = 5 + layer * 6;
      drawIsoBox(ctx, ax, ay, u0, v0, u0 + 0.26, v0 + 0.72, z0, z0 + 6, {
        top: '#d9b552',
        left: '#b89036',
        right: '#8a6822',
      });
      const midV = v0 + 0.36;
      line(ctx, iso(ax, ay, u0, midV, z0 + 6), iso(ax, ay, u0 + 0.26, midV, z0 + 6), '#5c3d1e', 1.4);
    }
  }

  // 4. SE Quadrant: Tied Linen Flour Sacks (flour)
  const flourSacks = Math.min(8, Math.ceil(resources.flour / 2));
  if (flourSacks > 0) {
    for (let i = 0; i < flourSacks; i++) {
      const layer = Math.floor(i / 4);
      const slot = i % 4;
      const gx = slot % 2;
      const gy = Math.floor(slot / 2);
      const pt = iso(ax, ay, 0.38 + gx * 0.44, 0.38 + gy * 0.44, 8 + layer * 6);
      ctx.fillStyle = '#ddd4be';
      ctx.strokeStyle = '#5c4e3d';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#efe7d4';
      ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 6), 4, 3);
      ctx.fillStyle = '#6e4d2c';
      ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 4), 4, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. GRANARY (2x2) + Live Apples/Bread Display (warm fallback matching granary-art.png)
// ---------------------------------------------------------------------------
function buildGranarySprite(): SpriteEntry {
  const w = 160;
  const h = 150;
  const ax = 80;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.96, '#5c4d3a', '#352b1f');

  // 4 sturdy mossy fieldstone-and-oak stilts lifting the granary above rodents & dampness
  const stilts: Array<[number, number]> = [
    [-0.82, -0.82],
    [0.64, -0.82],
    [-0.82, 0.64],
    [0.64, 0.64],
  ];
  for (const [su, sv] of stilts) {
    drawIsoBox(ctx, ax, ay, su, sv, su + 0.18, sv + 0.18, 0, 10, OAK_TIMBER_DARK);
  }

  poly(
    ctx,
    [
      iso(ax, ay, -0.78, -0.78, 1),
      iso(ax, ay, 0.78, -0.78, 1),
      iso(ax, ay, 0.78, 0.78, 1),
      iso(ax, ay, -0.78, 0.78, 1),
    ],
    'rgba(18, 14, 10, 0.44)',
  );

  // Elevated plank platform & porch
  drawIsoBox(ctx, ax, ay, -0.88, -0.88, 0.88, 0.88, 9, 13, OAK_TIMBER_WARM, 'wood');

  // Wooden entry ramp / steps descending from front SW porch
  poly(
    ctx,
    [
      iso(ax, ay, -0.25, 0.88, 12),
      iso(ax, ay, 0.28, 0.88, 12),
      iso(ax, ay, 0.28, 1.15, 0),
      iso(ax, ay, -0.25, 1.15, 0),
    ],
    '#7c5d3b',
    OUTLINE_DARK,
    1,
  );
  for (let s = 1; s <= 3; s++) {
    const t = s / 4;
    line(
      ctx,
      iso(ax, ay, -0.24, 0.88 + t * 0.27, 12 * (1 - t)),
      iso(ax, ay, 0.27, 0.88 + t * 0.27, 12 * (1 - t)),
      '#3b2817',
      1,
    );
  }

  // Main weathered oak timber storehouse on back two-thirds of platform
  drawIsoBox(ctx, ax, ay, -0.8, -0.82, 0.78, 0.42, 13, 36, OAK_TIMBER_WARM, 'wood');
  line(ctx, iso(ax, ay, -0.78, 0.43, 14), iso(ax, ay, 0.76, 0.43, 35), '#3b2817', 1.5);
  line(ctx, iso(ax, ay, 0.79, 0.41, 14), iso(ax, ay, 0.79, -0.8, 35), '#2e1e10', 1.5);

  poly(
    ctx,
    [
      iso(ax, ay, -0.24, 0.43, 13),
      iso(ax, ay, 0.24, 0.43, 13),
      iso(ax, ay, 0.24, 0.43, 29),
      iso(ax, ay, -0.24, 0.43, 29),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1,
  );
  line(ctx, iso(ax, ay, 0, 0.44, 13), iso(ax, ay, 0, 0.44, 29), '#21150c', 1.2);

  // Steep golden-ochre thatched gable roof matching granary-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.88,
    -0.88,
    0.86,
    0.5,
    35,
    19,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#6e5034',
      ridgeBeam: '#543b24',
      stripeColor: 'rgba(125, 93, 40, 0.5)',
    },
    'thatch',
  );

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Draws dynamic visible apple baskets & golden bread crates on the Granary's raised porch.
 */
export function drawGranaryGoods(
  ctx: CanvasRenderingContext2D,
  resources: Readonly<Resources>,
  screenX: number,
  screenY: number,
): void {
  const ax = screenX;
  const ay = screenY;

  // Apple basket on left porch corner
  if (resources.apples > 0) {
    const count = Math.min(2, Math.ceil(resources.apples / 16));
    for (let i = 0; i < count; i++) {
      const u = -0.64 + i * 0.24;
      const v = 0.62;
      drawIsoBox(ctx, ax, ay, u, v, u + 0.2, v + 0.2, 13, 18, {
        top: '#9a7243',
        left: '#7d5932',
        right: '#5d4023',
      });
      const top = iso(ax, ay, u + 0.1, v + 0.1, 18);
      const appleOffsets: Array<[number, number]> = [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 1],
      ];
      for (const [dx, dy] of appleOffsets) {
        ctx.fillStyle = '#cc322b';
        ctx.fillRect(Math.round(top.x + dx - 1), Math.round(top.y + dy - 1), 3, 3);
        ctx.fillStyle = '#f06454';
        ctx.fillRect(Math.round(top.x + dx - 1), Math.round(top.y + dy - 1), 1, 1);
      }
    }
  }

  // Bread crates on right porch corner
  if (resources.bread > 0) {
    const count = Math.min(2, Math.ceil(resources.bread / 10));
    for (let i = 0; i < count; i++) {
      const u = 0.36 + i * 0.22;
      const v = 0.6;
      drawIsoBox(ctx, ax, ay, u, v, u + 0.22, v + 0.22, 13, 18, {
        top: '#8c6940',
        left: '#6d502f',
        right: '#503920',
      });
      const top = iso(ax, ay, u + 0.11, v + 0.11, 19);
      ctx.fillStyle = '#d99a44';
      ctx.fillRect(Math.round(top.x - 4), Math.round(top.y - 1), 4, 3);
      ctx.fillRect(Math.round(top.x + 1), Math.round(top.y - 2), 4, 3);
      ctx.fillStyle = '#f0be6a';
      ctx.fillRect(Math.round(top.x - 3), Math.round(top.y - 1), 2, 1);
      ctx.fillRect(Math.round(top.x + 2), Math.round(top.y - 2), 2, 1);
    }
  }

  // Smoked meat haunches on center-front porch crate when meat > 0
  if (resources.meat > 0) {
    const count = Math.min(2, Math.ceil(resources.meat / 10));
    for (let i = 0; i < count; i++) {
      const u = -0.14 + i * 0.24;
      const v = 0.64;
      drawIsoBox(ctx, ax, ay, u, v, u + 0.2, v + 0.2, 13, 17.5, {
        top: '#8a6239',
        left: '#684828',
        right: '#4b331b',
      });
      const top = iso(ax, ay, u + 0.1, v + 0.1, 18.5);
      ctx.fillStyle = '#8b2e24';
      ctx.beginPath();
      ctx.ellipse(Math.round(top.x - 1), Math.round(top.y), 4.2, 2.4, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b84a39';
      ctx.fillRect(Math.round(top.x - 3), Math.round(top.y - 1), 3, 1);
      ctx.fillStyle = '#e8dec8';
      ctx.fillRect(Math.round(top.x + 3), Math.round(top.y - 1), 2, 1.5);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. HOVEL (2x2)
// ---------------------------------------------------------------------------
function buildHovelSprite(): SpriteEntry {
  const w = 160;
  const h = 150;
  const ax = 80;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#665740', '#382f21');

  // Warm weathered limestone foundation plinth with subtle mossy weathering
  drawIsoBox(ctx, ax, ay, -0.78, -0.72, 0.76, 0.72, 0, 5, STONE_PLINTH, 'stone');

  // Warm weathered limestone chimney rising at back-left
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.82,
    -0.38,
    -0.54,
    -0.08,
    5,
    46,
    STONE_KEEP_BODY,
    'stone',
  );

  // Warm stucco plaster & dark-oak Tudor half-timber cottage walls
  drawIsoBox(ctx, ax, ay, -0.74, -0.68, 0.72, 0.68, 5, 25, STUCCO_PLASTER, 'plaster');

  // Weathered dark-oak plank door on SW face
  poly(
    ctx,
    [
      iso(ax, ay, -0.18, 0.69, 5),
      iso(ax, ay, 0.16, 0.69, 5),
      iso(ax, ay, 0.16, 0.69, 19),
      iso(ax, ay, -0.18, 0.69, 19),
    ],
    '#543b24',
    OUTLINE_DARK,
    1,
  );
  line(ctx, iso(ax, ay, -0.01, 0.695, 5), iso(ax, ay, -0.01, 0.695, 19), '#2b1d10', 0.9);

  // Warm amber candle-lit leaded window on SE face
  poly(
    ctx,
    [
      iso(ax, ay, 0.73, -0.18, 12),
      iso(ax, ay, 0.73, 0.18, 12),
      iso(ax, ay, 0.73, 0.18, 19),
      iso(ax, ay, 0.73, -0.18, 19),
    ],
    '#e8b24c',
    '#3b2817',
    1.5,
  );
  line(ctx, iso(ax, ay, 0.74, 0, 12), iso(ax, ay, 0.74, 0, 19), '#3b2817', 1);
  line(ctx, iso(ax, ay, 0.74, -0.17, 15.5), iso(ax, ay, 0.74, 0.17, 15.5), '#3b2817', 0.9);

  // Golden-ochre shaggy thatched gable roof matching granary-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.86,
    -0.78,
    0.84,
    0.78,
    24,
    19,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#b5a587',
      ridgeBeam: '#543b24',
      stripeColor: 'rgba(125, 93, 40, 0.50)',
    },
    'thatch',
  );

  // Small stacked firewood logs beside the front wall
  drawIsoBox(ctx, ax, ay, 0.34, 0.7, 0.7, 0.88, 0, 5, {
    top: '#755535',
    left: '#543b24',
    right: '#c4a272',
    outline: '#2b1d10',
  });

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 5. WOODCUTTER'S HUT (2x2)
// ---------------------------------------------------------------------------
function buildWoodcutterSprite(): SpriteEntry {
  const w = 160;
  const h = 150;
  const ax = 80;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Sawdust & packed-earth workyard with soft feathered AO shadow
  drawFootprintBase(ctx, ax, ay, 0.94, '#6a563b', '#3a2d1d');

  // Rough-hewn weathered dark-oak timber shelter on back half
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.84,
    -0.84,
    0.7,
    0.05,
    0,
    22,
    OAK_TIMBER_WARM,
    'wood',
  );
  // Corner timber posts framing shelter front
  line(ctx, iso(ax, ay, -0.84, 0.05, 0), iso(ax, ay, -0.84, 0.05, 22), '#3b2817', 2);
  line(ctx, iso(ax, ay, 0.7, 0.05, 0), iso(ax, ay, 0.7, 0.05, 22), '#3b2817', 2);

  // Open dark doorway on shelter front
  poly(
    ctx,
    [
      iso(ax, ay, -0.35, 0.06, 0),
      iso(ax, ay, 0.16, 0.06, 0),
      iso(ax, ay, 0.16, 0.06, 16),
      iso(ax, ay, -0.35, 0.06, 16),
    ],
    '#221810',
    '#3b2817',
    1,
  );
  // Shaggy golden-ochre thatched gable roof matching granary-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.92,
    -0.9,
    0.78,
    0.14,
    21,
    13,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#543b24',
      ridgeBeam: '#3b2817',
      stripeColor: 'rgba(125, 93, 40, 0.50)',
    },
    'thatch',
  );

  // Chunky oak chopping stump in front-left yard
  const stumpBase = iso(ax, ay, -0.35, 0.56, 0);
  const stumpTop = iso(ax, ay, -0.35, 0.56, 7);
  ctx.fillStyle = '#543b24';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 1;
  ctx.fillRect(Math.round(stumpBase.x - 6), Math.round(stumpTop.y), 12, 8);
  ctx.strokeRect(Math.round(stumpBase.x - 6), Math.round(stumpTop.y), 12, 8);
  ctx.fillStyle = '#d3b27f';
  ctx.beginPath();
  ctx.ellipse(stumpTop.x, stumpTop.y, 6, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Iron-headed felling axe wedged into chopping block
  line(
    ctx,
    { x: stumpTop.x + 1, y: stumpTop.y },
    { x: stumpTop.x + 10, y: stumpTop.y - 11 },
    '#6e5034',
    2,
  );
  poly(
    ctx,
    [
      { x: stumpTop.x - 1, y: stumpTop.y - 1 },
      { x: stumpTop.x + 4, y: stumpTop.y - 5 },
      { x: stumpTop.x + 6, y: stumpTop.y - 1 },
      { x: stumpTop.x + 1, y: stumpTop.y + 1 },
    ],
    '#a7adb3',
    '#2a2d30',
    1,
  );

  // Neatly stacked split firewood logs on front-right yard
  for (let layer = 0; layer < 2; layer++) {
    for (let col = 0; col < 3 - layer; col++) {
      const u0 = 0.16;
      const u1 = 0.8;
      const v0 = 0.34 + col * 0.2 + layer * 0.1;
      const z0 = layer * 4;
      drawIsoBox(ctx, ax, ay, u0, v0, u1, v0 + 0.18, z0, z0 + 4, {
        top: '#825f3c',
        left: '#5c4127',
        right: '#d2b282',
        outline: '#2b1d10',
      });
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 6. STONE QUARRY (3x3) — Warm carved limestone matching keep-art.png
// ---------------------------------------------------------------------------
function buildQuarrySprite(): SpriteEntry {
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Dusty crushed warm-limestone apron
  drawFootprintBase(ctx, ax, ay, 1.46, '#877961', '#473e30');

  // Recessed stepped warm limestone quarry pit (left-center)
  poly(
    ctx,
    [
      iso(ax, ay, -1.22, -1.12, 0),
      iso(ax, ay, 0.38, -1.12, 0),
      iso(ax, ay, 0.38, 0.62, 0),
      iso(ax, ay, -1.22, 0.62, 0),
    ],
    '#5c5241',
    '#383126',
    1.2,
  );
  // Inner deeper warm-sandstone cut walls
  poly(
    ctx,
    [
      iso(ax, ay, -1.22, -1.12, 0),
      iso(ax, ay, 0.38, -1.12, 0),
      iso(ax, ay, 0.22, -0.96, -8),
      iso(ax, ay, -1.06, -0.96, -8),
    ],
    '#796d58',
    '#383126',
    1,
  );
  poly(
    ctx,
    [
      iso(ax, ay, -1.22, -1.12, 0),
      iso(ax, ay, -1.22, 0.62, 0),
      iso(ax, ay, -1.06, 0.46, -8),
      iso(ax, ay, -1.06, -0.96, -8),
    ],
    '#92846c',
    '#383126',
    1,
  );
  // Deep pit floor
  poly(
    ctx,
    [
      iso(ax, ay, -1.06, -0.96, -8),
      iso(ax, ay, 0.22, -0.96, -8),
      iso(ax, ay, 0.22, 0.46, -8),
      iso(ax, ay, -1.06, 0.46, -8),
    ],
    '#463e31',
  );
  // Chiseled strata lines along pit walls
  line(ctx, iso(ax, ay, -1.14, -1.04, -4), iso(ax, ay, 0.3, -1.04, -4), 'rgba(42, 35, 25, 0.45)', 1);
  line(ctx, iso(ax, ay, -1.14, -1.04, -4), iso(ax, ay, -1.14, 0.54, -4), 'rgba(42, 35, 25, 0.42)', 1);

  // Raised cut warm-limestone rock ledge at back-right
  drawIsoBox(
    ctx,
    ax,
    ay,
    0.45,
    -1.25,
    1.32,
    -0.25,
    0,
    14,
    STONE_KEEP_BODY,
    'stone',
  );

  // Stacked dressed warm limestone ashlar blocks on front-right loading yard
  const blockPositions: Array<[number, number, number]> = [
    [0.52, 0.22, 0],
    [0.92, 0.22, 0],
    [0.52, 0.64, 0],
    [0.92, 0.64, 0],
    [0.68, 0.38, 8],
  ];
  for (const [bu, bv, bz] of blockPositions) {
    drawIsoBox(ctx, ax, ay, bu, bv, bu + 0.35, bv + 0.35, bz, bz + 8, {
      top: '#c4b595',
      left: '#9d8f74',
      right: '#706550',
      outline: '#383126',
    });
  }

  // Heavy weathered dark-oak A-frame quarry crane rising from center-right
  const legA = iso(ax, ay, 0.56, -0.25, 0);
  const legB = iso(ax, ay, 0.56, 0.35, 0);
  const apex = iso(ax, ay, 0.35, -0.05, 52);
  const jibTip = iso(ax, ay, -0.55, -0.22, 58);
  const tailBase = iso(ax, ay, 1.12, -0.55, 14);

  // Crane wooden winch base
  drawIsoBox(ctx, ax, ay, 0.4, -0.32, 0.82, 0.32, 0, 8, OAK_TIMBER_WARM);

  // Back counterweight timber & A-frame beams
  line(ctx, tailBase, apex, '#47311d', 3);
  line(ctx, legA, apex, '#5c4127', 3.5);
  line(ctx, legB, apex, '#6e5034', 3.5);
  line(ctx, apex, jibTip, '#6e5034', 3.5);
  line(ctx, iso(ax, ay, 0.42, 0.05, 34), iso(ax, ay, -0.15, -0.14, 55), '#4b341e', 2);

  // Rope pulley & hoisted warm limestone block suspended above pit
  const slingTop = iso(ax, ay, -0.55, -0.22, 26);
  line(ctx, jibTip, slingTop, '#cfb886', 1.4);
  line(ctx, apex, iso(ax, ay, 0.62, 0.02, 10), '#bea674', 1.2);
  drawIsoBox(ctx, ax, ay, -0.74, -0.4, -0.34, 0.0, 14, 24, {
    top: '#c4b595',
    left: '#9d8f74',
    right: '#706550',
    outline: '#383126',
  });
  line(ctx, iso(ax, ay, -0.74, 0, 14), slingTop, '#543b24', 1.2);
  line(ctx, iso(ax, ay, -0.34, 0, 14), slingTop, '#543b24', 1.2);

  // Wooden winch wheel
  const wheel = iso(ax, ay, 0.72, 0.34, 9);
  ctx.strokeStyle = '#3b2817';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(wheel.x, wheel.y, 7, 0, Math.PI * 2);
  ctx.stroke();
  line(ctx, { x: wheel.x - 6, y: wheel.y }, { x: wheel.x + 6, y: wheel.y }, '#6e5034', 1.2);
  line(ctx, { x: wheel.x, y: wheel.y - 6 }, { x: wheel.x, y: wheel.y + 6 }, '#6e5034', 1.2);

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 7. APPLE ORCHARD (3x3, growthStage 0..3) — Warm dappled sunlit foliage matching oak-tree.png
// ---------------------------------------------------------------------------
function drawOrchardTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  stage: number,
  seed: number,
): void {
  // Soft feathered two-layer ground contact shadow
  ctx.fillStyle = 'rgba(22, 28, 13, 0.16)';
  ctx.beginPath();
  ctx.ellipse(x + 4, y + 2.5, 14.5, 6.5, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(18, 24, 10, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x + 3.5, y + 2, 10.5, 4.5, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // Gnarled furrowed dark-oak apple trunk with subtle root flare
  ctx.fillStyle = '#6e5034';
  ctx.fillRect(Math.round(x - 2), Math.round(y - 16), 3, 17);
  ctx.fillStyle = '#543b24';
  ctx.fillRect(Math.round(x), Math.round(y - 16), 2, 17);
  ctx.fillStyle = '#3b2817';
  ctx.fillRect(Math.round(x + 1), Math.round(y - 16), 2, 17);
  ctx.fillStyle = '#543b24';
  ctx.fillRect(Math.round(x - 3), Math.round(y - 1), 6, 2);

  // Warm dappled olive-gold canopy clusters matching oak-tree.png
  const radiusScale = 0.85 + stage * 0.06;
  const blobs: Array<[number, number, number, string]> = [
    [-6.5, -19, 9.2 * radiusScale, '#34471b'],
    [6.5, -18.5, 8.8 * radiusScale, '#283914'],
    [0, -23.5, 10.5 * radiusScale, '#4a6024'],
    [4.5, -22, 7.6 * radiusScale, '#5c732c'],
    [-3.5, -26.5, 8.2 * radiusScale, '#7b8d35'],
    [-5, -28, 5.2 * radiusScale, '#9da640'],
  ];
  for (const [bx, by, r, col] of blobs) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x + bx, y + by, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine sunlit leaf-cluster flecks breaking up the canopy silhouette
  for (let i = 0; i < 14; i++) {
    const ox = (hash2(i, seed, 7) - 0.5) * 20;
    const oy = -23 + (hash2(i, seed, 19) - 0.5) * 14;
    const sunlit = ox < 1 && oy < -21;
    ctx.fillStyle = sunlit ? '#b1b54a' : ox > 3 ? '#293a14' : '#6c8231';
    ctx.fillRect(Math.round(x + ox), Math.round(y + oy), 2, 2);
  }

  // Stage-specific blossoms or ripening crimson apples
  if (stage === 0) {
    for (let i = 0; i < 6; i++) {
      const ox = (hash2(i, seed, 13) - 0.5) * 16;
      const oy = -24 + (hash2(i, seed, 29) - 0.5) * 11;
      ctx.fillStyle = '#f4e6de';
      ctx.fillRect(Math.round(x + ox), Math.round(y + oy), 2, 2);
    }
  } else if (stage === 1) {
    for (let i = 0; i < 6; i++) {
      const ox = (hash2(i, seed, 41) - 0.5) * 16;
      const oy = -23 + (hash2(i, seed, 53) - 0.5) * 11;
      ctx.fillStyle = '#a4bd4c';
      ctx.fillRect(Math.round(x + ox), Math.round(y + oy), 2, 2);
    }
  } else if (stage === 2) {
    for (let i = 0; i < 8; i++) {
      const ox = (hash2(i, seed, 61) - 0.5) * 17;
      const oy = -23 + (hash2(i, seed, 73) - 0.5) * 12;
      ctx.fillStyle = '#ba422e';
      ctx.fillRect(Math.round(x + ox), Math.round(y + oy), 3, 3);
    }
  } else {
    for (let i = 0; i < 12; i++) {
      const ox = (hash2(i, seed, 83) - 0.5) * 19;
      const oy = -23 + (hash2(i, seed, 97) - 0.5) * 13;
      const px = Math.round(x + ox);
      const py = Math.round(y + oy);
      ctx.fillStyle = '#c82b24';
      ctx.fillRect(px, py, 3, 3);
      ctx.fillStyle = '#f56858';
      ctx.fillRect(px, py, 1, 1);
    }
  }
}

function buildAppleOrchardSprite(growthStage: number): SpriteEntry {
  const stage = Math.max(0, Math.min(3, Math.floor(growthStage)));
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Subtle lush olive-meadow clearing blending softly into valley grass
  drawFootprintBase(ctx, ax, ay, 1.44, 'rgba(79, 102, 46, 0.44)', 'rgba(54, 70, 30, 0.50)');

  // Weathered dark-oak split-rail fence posts
  const postColors: BoxColors = OAK_TIMBER_WARM;
  const posts: Array<[number, number]> = [
    [-1.38, -1.38],
    [1.28, -1.38],
    [-1.38, 1.28],
    [1.28, 1.28],
    [0, -1.38],
    [-1.38, 0],
    [1.28, 0],
  ];
  for (const [pu, pv] of posts) {
    drawIsoBox(ctx, ax, ay, pu, pv, pu + 0.1, pv + 0.1, 0, 9, postColors);
  }
  line(ctx, iso(ax, ay, -1.34, -1.34, 6), iso(ax, ay, 1.32, -1.34, 6), '#6e5034', 1.6);
  line(ctx, iso(ax, ay, -1.34, -1.34, 3), iso(ax, ay, 1.32, -1.34, 3), '#543b24', 1.3);
  line(ctx, iso(ax, ay, -1.34, -1.34, 6), iso(ax, ay, -1.34, 1.32, 6), '#543b24', 1.6);
  line(ctx, iso(ax, ay, -1.34, -1.34, 3), iso(ax, ay, -1.34, 1.32, 3), '#3b2817', 1.3);

  // 4 Isometric Apple Trees drawn in strict back-to-front painter's order
  const treeCoords: Array<[number, number, number]> = [
    [-0.68, -0.68, 1],
    [0.64, -0.68, 2],
    [-0.68, 0.64, 3],
    [0.64, 0.64, 4],
  ];
  for (const [tu, tv, seed] of treeCoords) {
    const pt = iso(ax, ay, tu, tv, 0);
    drawOrchardTree(ctx, pt.x, pt.y, stage, seed + stage * 17);
  }

  // Wooden harvest basket near front entrance
  drawIsoBox(ctx, ax, ay, -0.1, 1.02, 0.18, 1.28, 0, 6, OAK_TIMBER_WARM);
  if (stage >= 2) {
    const bTop = iso(ax, ay, 0.04, 1.15, 6);
    ctx.fillStyle = '#cf3028';
    ctx.fillRect(Math.round(bTop.x - 3), Math.round(bTop.y - 1), 6, 3);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 8. WHEAT FARM (3x3, growthStage 0..3) — Warm dappled sunlit wheat & thatched shed
// ---------------------------------------------------------------------------
function buildWheatFarmSprite(growthStage: number): SpriteEntry {
  const stage = Math.max(0, Math.min(3, Math.floor(growthStage)));
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Rich plowed dark-loam field base with soft AO border
  drawFootprintBase(ctx, ax, ay, 1.44, '#4c3a25', '#2e2215');

  // Isometric plowed furrow ridges across the 3x3 field
  const furrowCount = 11;
  for (let i = 0; i < furrowCount; i++) {
    const v = -1.28 + (i / (furrowCount - 1)) * 2.56;
    const pA = iso(ax, ay, -1.28, v, 0);
    const pB = iso(ax, ay, 1.28, v, 0);
    line(ctx, pA, pB, i % 2 === 0 ? '#3a2b1a' : '#5e4930', 2.2);
  }

  // Weathered dark-oak farmer's tool shed with golden-ochre thatch at back-north corner
  drawIsoBox(
    ctx,
    ax,
    ay,
    -1.26,
    -1.26,
    -0.52,
    -0.58,
    0,
    17,
    OAK_TIMBER_WARM,
    'wood',
  );
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -1.32,
    -1.32,
    -0.46,
    -0.52,
    16,
    10,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#543b24',
      ridgeBeam: '#3b2817',
      stripeColor: 'rgba(125, 93, 40, 0.48)',
    },
    'thatch',
  );

  // Render growthStage wheat stalks row-by-row back-to-front with dappled sunlight depth
  if (stage > 0) {
    const stalkH = stage === 1 ? 5.5 : stage === 2 ? 10.5 : 14.5;
    const baseCol = stage === 1 ? '#618232' : stage === 2 ? '#9da63c' : '#cba03c';
    const tipCol = stage === 1 ? '#87a846' : stage === 2 ? '#c9bc4e' : '#ebd06b';
    const shadeCol = stage === 1 ? '#405b20' : stage === 2 ? '#6f7929' : '#967022';

    for (let row = 0; row < 12; row++) {
      const v = -1.22 + (row / 11) * 2.46;
      for (let col = 0; col < 14; col++) {
        const u = -1.22 + (col / 13) * 2.46;
        if (u < -0.38 && v < -0.42) continue;

        const pt = iso(ax, ay, u, v, 0);
        const hJitter = (hash2(row, col, stage * 31) - 0.5) * 3.2;
        const sunPatch = Math.sin(u * 2.2 + v * 1.8) > 0.15;
        const lean = stage === 3 ? 2.2 : stage === 2 ? 1.1 : 0.4;
        const sh = Math.max(3, stalkH + hJitter);

        ctx.strokeStyle = !sunPatch && (row + col) % 2 === 0 ? shadeCol : baseCol;
        ctx.lineWidth = stage === 3 ? 1.8 : 1.3;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + lean, pt.y - sh);
        ctx.stroke();

        ctx.fillStyle = sunPatch ? tipCol : baseCol;
        ctx.fillRect(Math.round(pt.x + lean - 1), Math.round(pt.y - sh - 1), stage === 3 ? 3 : 2, 2);
      }
    }
  }

  // Front weathered dark-oak field edging rail
  line(ctx, iso(ax, ay, -1.36, 1.36, 2), iso(ax, ay, 1.36, 1.36, 2), '#6e5034', 1.8);
  line(ctx, iso(ax, ay, 1.36, 1.36, 2), iso(ax, ay, 1.36, -1.36, 2), '#543b24', 1.8);

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 9. WINDMILL (2x2) + Live Rotating Sails
// ---------------------------------------------------------------------------
function buildWindmillSprite(): SpriteEntry {
  const w = 160;
  const h = 150;
  const ax = 80;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#6b5e4a', '#3b3327');

  // Heavy tapered warm weathered limestone lower tower (z = 0..24) matching keep-art.png
  drawIsoBox(ctx, ax, ay, -0.66, -0.66, 0.66, 0.66, 0, 12, STONE_PLINTH, 'stone');
  drawIsoBox(ctx, ax, ay, -0.56, -0.56, 0.56, 0.56, 12, 24, STONE_KEEP_BODY, 'stone');

  // Arched dark-oak mill doorway on SW base wall
  poly(
    ctx,
    [
      iso(ax, ay, -0.18, 0.67, 0),
      iso(ax, ay, 0.18, 0.67, 0),
      iso(ax, ay, 0.18, 0.67, 11),
      iso(ax, ay, -0.18, 0.67, 11),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1,
  );

  // Rear diagonal weathered oak tail-pole
  line(ctx, iso(ax, ay, -0.35, -0.35, 52), iso(ax, ay, -0.95, -0.78, 2), '#543b24', 2.2);

  // Weathered dark-oak timber-clad upper millhouse tower (z = 24..54)
  drawIsoBox(ctx, ax, ay, -0.48, -0.48, 0.48, 0.48, 24, 54, OAK_TIMBER_WARM, 'wood');
  // Timber corner trim posts
  line(ctx, iso(ax, ay, -0.48, 0.48, 24), iso(ax, ay, -0.48, 0.48, 54), '#3b2817', 1.6);
  line(ctx, iso(ax, ay, 0.48, 0.48, 24), iso(ax, ay, 0.48, 0.48, 54), '#3b2817', 1.6);

  // Small timber shuttered mill loft window on SW wall
  poly(
    ctx,
    [
      iso(ax, ay, -0.14, 0.49, 34),
      iso(ax, ay, 0.14, 0.49, 34),
      iso(ax, ay, 0.14, 0.49, 42),
      iso(ax, ay, -0.14, 0.49, 42),
    ],
    '#281c12',
    '#543b24',
    1,
  );

  // Conical weathered dark-oak shingle cap (z = 54..68)
  const apex = iso(ax, ay, 0, 0, 69);
  const cNW = iso(ax, ay, -0.54, -0.54, 53);
  const cNE = iso(ax, ay, 0.54, -0.54, 53);
  const cSE = iso(ax, ay, 0.54, 0.54, 53);
  const cSW = iso(ax, ay, -0.54, 0.54, 53);
  poly(ctx, [apex, cNW, cSW], '#6e5034', OUTLINE_DARK, 1);
  poly(ctx, [apex, cSW, cSE], '#543b24', OUTLINE_DARK, 1);
  poly(ctx, [apex, cSE, cNE], '#3b2817', OUTLINE_DARK, 1);

  // Projecting dark-oak windshaft axle boss on SE face
  drawIsoBox(ctx, ax, ay, 0.44, -0.08, 0.62, 0.08, 45, 51, OAK_TIMBER_DARK);

  // Flour sack waiting beside front doorstep
  const s1 = iso(ax, ay, 0.42, 0.72, 3);
  ctx.fillStyle = '#ddd4be';
  ctx.strokeStyle = '#5c4e3d';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(s1.x, s1.y, 5, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Live-renders the Windmill's 4 rotating timber-and-canvas sails in crisp 2:1 isometric alignment.
 */
export function drawWindmillSails(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  angle: number,
): void {
  // Axle hub center on the SE upper mill wall
  const hubX = screenX + 16;
  const hubY = screenY - 62;

  // Map 2D wheel plane (lx, ly) into SE isometric wall plane
  const project = (lx: number, ly: number): Pt => ({
    x: hubX + lx * 0.76,
    y: hubY - lx * 0.38 + ly,
  });

  ctx.save();
  const sailLen = 35;
  const sailStart = 7;
  const sailWidth = 9.5;

  for (let i = 0; i < 4; i++) {
    const a = angle + i * (Math.PI * 0.5);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // Perpendicular vector for canvas vane offset
    const px = -sin;
    const py = cos;

    const p0 = project(0, 0);
    const pTip = project(cos * sailLen, sin * sailLen);

    // Linen canvas cloth sail panel trailing one side of spar
    const c1 = project(cos * sailStart, sin * sailStart);
    const c2 = project(cos * (sailLen - 1), sin * (sailLen - 1));
    const c3 = project(cos * (sailLen - 1) + px * sailWidth, sin * (sailLen - 1) + py * sailWidth);
    const c4 = project(cos * sailStart + px * sailWidth, sin * sailStart + py * sailWidth);

    // Subtle sunlit vs shaded canvas contrast depending on blade angle
    const sunlit = sin < 0.2;
    poly(ctx, [c1, c2, c3, c4], sunlit ? '#e4d8bd' : '#c6b899', '#5a462c', 1);

    // Lattice cross-rungs across the canvas sail
    for (let r = 1; r <= 3; r++) {
      const dist = sailStart + ((sailLen - sailStart) * r) / 4;
      const ra = project(cos * dist, sin * dist);
      const rb = project(cos * dist + px * sailWidth, sin * dist + py * sailWidth);
      line(ctx, ra, rb, 'rgba(92, 65, 36, 0.65)', 1);
    }

    // Main timber spar
    line(ctx, p0, pTip, '#4c341d', 2.4);
  }

  // Iron center hub cap
  ctx.fillStyle = '#3b3732';
  ctx.strokeStyle = '#999286';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(hubX, hubY, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 10. BAKERY (2x2) + Live Hearth Glow
// ---------------------------------------------------------------------------
function buildBakerySprite(): SpriteEntry {
  const w = 160;
  const h = 150;
  const ax = 80;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#685944', '#3a3022');

  // Warm weathered limestone hearth foundation
  drawIsoBox(ctx, ax, ay, -0.8, -0.78, 0.78, 0.74, 0, 5, STONE_PLINTH, 'stone');

  // Tall weathered medieval clay-brick chimney stack at back
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.8,
    -0.46,
    -0.46,
    -0.1,
    5,
    50,
    { top: '#8f4a34', left: '#964b34', right: '#6b3221', outline: '#361a11' },
    'brick',
  );

  // Main half-timber dark-oak & warm stucco medieval bakehouse matching barracks-art.png
  drawIsoBox(ctx, ax, ay, -0.74, -0.72, 0.72, 0.46, 5, 26, STUCCO_PLASTER, 'plaster');

  // Weathered medieval clay terracotta tile roof matching barracks-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.84,
    -0.8,
    0.82,
    0.56,
    25,
    18,
    'u',
    {
      sunSlope: '#964b34',
      shadeSlope: '#7a3926',
      gableWall: '#b5a587',
      ridgeBeam: '#5d2819',
      stripeColor: 'rgba(56, 20, 12, 0.48)',
    },
    'tile',
  );

  // Protruding domed clay-brick beehive bread oven on front-left (SW)
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.74,
    0.32,
    -0.1,
    0.86,
    4,
    17,
    { top: '#a6553b', left: '#964b34', right: '#6b3221', outline: '#361a11' },
    'brick',
  );
  // Domed oven crown
  const domeC = iso(ax, ay, -0.42, 0.59, 17);
  ctx.fillStyle = '#9e4f36';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(domeC.x, domeC.y, 13, 8, 0, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Arched dark oven firebox mouth
  poly(
    ctx,
    [
      iso(ax, ay, -0.58, 0.87, 6),
      iso(ax, ay, -0.26, 0.87, 6),
      iso(ax, ay, -0.26, 0.87, 13),
      iso(ax, ay, -0.42, 0.87, 16),
      iso(ax, ay, -0.58, 0.87, 13),
    ],
    '#24140d',
    '#4c2519',
    1,
  );

  // Weathered oak flour barrel beside bakehouse door
  const barrel = iso(ax, ay, 0.14, 0.62, 5);
  ctx.fillStyle = '#6e5034';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 1;
  ctx.fillRect(Math.round(barrel.x - 4), Math.round(barrel.y - 7), 8, 9);
  ctx.strokeRect(Math.round(barrel.x - 4), Math.round(barrel.y - 7), 8, 9);
  ctx.fillStyle = '#eae1ce';
  ctx.beginPath();
  ctx.ellipse(barrel.x, barrel.y - 7, 4, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark-oak bread cooling rack holding golden loaves on front-right
  drawIsoBox(ctx, ax, ay, 0.34, 0.52, 0.8, 0.82, 0, 7, OAK_TIMBER_WARM);
  for (let i = 0; i < 3; i++) {
    const lp = iso(ax, ay, 0.44 + i * 0.13, 0.66, 8);
    ctx.fillStyle = '#d8973f';
    ctx.fillRect(Math.round(lp.x - 2), Math.round(lp.y - 2), 5, 3);
    ctx.fillStyle = '#f2c16b';
    ctx.fillRect(Math.round(lp.x - 1), Math.round(lp.y - 2), 3, 1);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Draws warm pulsing hearth firelight inside the Bakery's domed brick oven when active.
 */
export function drawBakeryOvenGlow(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  animTime: number,
): void {
  const mouth = iso(screenX, screenY, -0.42, 0.87, 10);
  const pulse = 0.82 + 0.18 * Math.sin(animTime * 9.5) * Math.cos(animTime * 5.2);

  ctx.save();
  // Warm radiating oven hearth glow
  const grad = ctx.createRadialGradient(mouth.x, mouth.y, 1, mouth.x, mouth.y, 15 * pulse);
  grad.addColorStop(0, 'rgba(255, 224, 118, 0.88)');
  grad.addColorStop(0.45, 'rgba(240, 118, 34, 0.45)');
  grad.addColorStop(1, 'rgba(220, 72, 20, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(mouth.x, mouth.y, 15 * pulse, 0, Math.PI * 2);
  ctx.fill();

  // Bright embers inside firebox arch
  ctx.fillStyle = '#ffdf88';
  ctx.fillRect(Math.round(mouth.x - 3), Math.round(mouth.y - 2), 6, 4);
  ctx.fillStyle = '#f07b26';
  ctx.fillRect(Math.round(mouth.x - 4), Math.round(mouth.y), 8, 2);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 11. FLOWER GARDEN (1x1) — Good Factor Structure
// ---------------------------------------------------------------------------
function buildFlowerGardenSprite(): SpriteEntry {
  const w = 96;
  const h = 110;
  const ax = 48;
  const ay = 82;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Warm limestone cobblestone square garden pad & soft AO shadow
  drawFootprintBase(ctx, ax, ay, 0.48, '#7a6f5b', '#3e372b');

  // Low warm cut-limestone garden curb border matching keep-art.png
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.44,
    -0.44,
    0.44,
    0.44,
    0,
    3,
    { top: '#b3a382', left: '#9d8f74', right: '#706550', outline: '#383126' },
  );

  // Dark fertile garden soil interior
  poly(
    ctx,
    [
      iso(ax, ay, -0.38, -0.38, 3),
      iso(ax, ay, 0.38, -0.38, 3),
      iso(ax, ay, 0.38, 0.38, 3),
      iso(ax, ay, -0.38, 0.38, 3),
    ],
    '#433322',
    '#2a1f14',
    1,
  );

  // Warm sandstone pebble cross-paths dividing the 4 rose beds
  poly(
    ctx,
    [
      iso(ax, ay, -0.38, -0.07, 3.2),
      iso(ax, ay, 0.38, -0.07, 3.2),
      iso(ax, ay, 0.38, 0.07, 3.2),
      iso(ax, ay, -0.38, 0.07, 3.2),
    ],
    '#b3a382',
  );
  poly(
    ctx,
    [
      iso(ax, ay, -0.07, -0.38, 3.2),
      iso(ax, ay, 0.07, -0.38, 3.2),
      iso(ax, ay, 0.07, 0.38, 3.2),
      iso(ax, ay, -0.07, 0.38, 3.2),
    ],
    '#b3a382',
  );

  const hedgeColors: BoxColors = {
    top: '#5c732c',
    left: '#435820',
    right: '#2d3d16',
    outline: '#1d280e',
  };

  // Back trimmed boxwood hedges (NW & NE perimeter) drawn before centerpiece
  drawIsoBox(ctx, ax, ay, -0.4, -0.4, 0.4, -0.28, 3, 9, hedgeColors);
  drawIsoBox(ctx, ax, ay, -0.4, -0.28, -0.28, 0.4, 3, 9, hedgeColors);

  // Helper to paint a vibrant medieval rose cluster at (u, v)
  const drawRoseBed = (
    uCenter: number,
    vCenter: number,
    blooms: ReadonlyArray<readonly [number, number, string, string]>,
  ): void => {
    const base = iso(ax, ay, uCenter, vCenter, 4);
    ctx.fillStyle = '#39521e';
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c782d';
    ctx.fillRect(Math.round(base.x - 4), Math.round(base.y - 2), 8, 3);

    for (const [du, dv, mainCol, hiCol] of blooms) {
      const p = iso(ax, ay, uCenter + du, vCenter + dv, 6.5);
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      ctx.fillStyle = '#283d15';
      ctx.fillRect(px - 2, py, 4, 2);
      ctx.fillStyle = mainCol;
      ctx.fillRect(px - 2, py - 2, 3, 3);
      ctx.fillStyle = hiCol;
      ctx.fillRect(px - 1, py - 2, 1, 1);
    }
  };

  // Back rose beds (North & West quadrants)
  drawRoseBed(-0.18, -0.18, [
    [-0.05, -0.03, '#d43538', '#ff7b78'],
    [0.05, 0.02, '#e6b832', '#ffeb8a'],
    [0.0, -0.05, '#c92b30', '#f76c6a'],
  ]);
  drawRoseBed(0.18, -0.18, [
    [-0.04, 0.02, '#4774cc', '#98bdff'],
    [0.05, -0.03, '#e6b832', '#ffeb8a'],
    [0.01, -0.05, '#f2ead4', '#ffffff'],
  ]);

  // Central carved warm limestone sundial / birdbath pedestal
  drawIsoBox(ctx, ax, ay, -0.12, -0.12, 0.12, 0.12, 3, 6, {
    top: '#b3a382',
    left: '#9d8f74',
    right: '#706550',
    outline: '#383126',
  });
  drawIsoBox(ctx, ax, ay, -0.06, -0.06, 0.06, 0.06, 6, 15, {
    top: '#c4b595',
    left: '#a39373',
    right: '#706550',
    outline: '#383126',
  });
  drawIsoBox(ctx, ax, ay, -0.13, -0.13, 0.13, 0.13, 15, 18, {
    top: '#cfc1a0',
    left: '#b3a382',
    right: '#7f725a',
    outline: '#383126',
  });

  // Shimmering birdbath water & small brass sundial gnomon
  const topDial = iso(ax, ay, 0, 0, 18.5);
  ctx.fillStyle = '#477e8f';
  ctx.beginPath();
  ctx.ellipse(topDial.x, topDial.y, 4.5, 2.3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#96c8d6';
  ctx.fillRect(Math.round(topDial.x - 2), Math.round(topDial.y - 1), 2, 1);
  poly(
    ctx,
    [
      { x: topDial.x - 1, y: topDial.y },
      { x: topDial.x + 2, y: topDial.y },
      { x: topDial.x + 1, y: topDial.y - 4 },
    ],
    '#d8b048',
    '#5c4416',
    0.8,
  );

  // Front rose beds (South-West & South-East quadrants)
  drawRoseBed(-0.18, 0.18, [
    [-0.04, -0.02, '#4774cc', '#98bdff'],
    [0.05, 0.03, '#d43538', '#ff7b78'],
    [-0.01, 0.05, '#f2ead4', '#ffffff'],
  ]);
  drawRoseBed(0.18, 0.18, [
    [-0.05, 0.02, '#e6b832', '#ffeb8a'],
    [0.04, -0.03, '#d43538', '#ff7b78'],
    [0.02, 0.05, '#4774cc', '#98bdff'],
  ]);

  // Front trimmed boxwood hedges (SE & SW perimeter with center garden archway gaps)
  drawIsoBox(ctx, ax, ay, 0.28, -0.28, 0.4, -0.09, 3, 9, hedgeColors);
  drawIsoBox(ctx, ax, ay, 0.28, 0.09, 0.4, 0.4, 3, 9, hedgeColors);
  drawIsoBox(ctx, ax, ay, -0.28, 0.28, -0.09, 0.4, 3, 9, hedgeColors);
  drawIsoBox(ctx, ax, ay, 0.09, 0.28, 0.28, 0.4, 3, 9, hedgeColors);

  // Crisp sunlit golden-olive leaf highlight dots along hedge tops
  const hedgeDots: Array<[number, number]> = [
    [-0.34, -0.34],
    [0.0, -0.34],
    [0.34, -0.34],
    [-0.34, 0.0],
    [0.34, 0.24],
    [-0.2, 0.34],
    [0.2, 0.34],
  ];
  for (const [hu, hv] of hedgeDots) {
    const p = iso(ax, ay, hu, hv, 9.5);
    ctx.fillStyle = '#8fa040';
    ctx.fillRect(Math.round(p.x - 1), Math.round(p.y - 1), 2, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 12. GALLOWS (1x1) — Fear Factor Structure
// ---------------------------------------------------------------------------
function buildGallowsSprite(): SpriteEntry {
  const w = 96;
  const h = 110;
  const ax = 48;
  const ay = 82;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Grim packed-earth & soft feathered AO shadow pad
  drawFootprintBase(ctx, ax, ay, 0.48, '#544536', '#2a2017');

  const darkOak: BoxColors = OAK_TIMBER_DARK;
  const timberPost: BoxColors = OAK_TIMBER_WARM;

  // Heavy corner dark-oak stilts supporting the raised scaffold deck
  const legs: Array<[number, number]> = [
    [-0.38, -0.36],
    [0.26, -0.36],
    [-0.38, 0.26],
    [0.26, 0.26],
  ];
  for (const [lu, lv] of legs) {
    drawIsoBox(ctx, ax, ay, lu, lv, lu + 0.12, lv + 0.12, 0, 9, timberPost);
  }

  poly(
    ctx,
    [
      iso(ax, ay, -0.36, -0.34, 0.5),
      iso(ax, ay, 0.36, -0.34, 0.5),
      iso(ax, ay, 0.36, 0.36, 0.5),
      iso(ax, ay, -0.36, 0.36, 0.5),
    ],
    'rgba(16, 12, 8, 0.48)',
  );

  // Raised weathered dark-oak scaffold platform
  drawIsoBox(ctx, ax, ay, -0.4, -0.38, 0.4, 0.38, 8, 12, darkOak, 'wood');

  for (let u = -0.28; u <= 0.28; u += 0.14) {
    line(ctx, iso(ax, ay, u, -0.36, 12), iso(ax, ay, u, 0.36, 12), 'rgba(30, 20, 12, 0.48)', 1);
  }

  poly(
    ctx,
    [
      iso(ax, ay, -0.02, -0.14, 12.2),
      iso(ax, ay, 0.24, -0.14, 12.2),
      iso(ax, ay, 0.24, 0.14, 12.2),
      iso(ax, ay, -0.02, 0.14, 12.2),
    ],
    '#543b24',
    '#22160c',
    1.2,
  );
  const hingeA = iso(ax, ay, 0.0, -0.08, 12.5);
  const hingeB = iso(ax, ay, 0.0, 0.08, 12.5);
  ctx.fillStyle = '#2d2b29';
  ctx.fillRect(Math.round(hingeA.x - 1), Math.round(hingeA.y - 1), 2, 2);
  ctx.fillRect(Math.round(hingeB.x - 1), Math.round(hingeB.y - 1), 2, 2);

  // Wooden access steps descending the front SW edge
  poly(
    ctx,
    [
      iso(ax, ay, -0.24, 0.38, 11),
      iso(ax, ay, 0.06, 0.38, 11),
      iso(ax, ay, 0.06, 0.56, 0),
      iso(ax, ay, -0.24, 0.56, 0),
    ],
    '#6e5034',
    '#21150b',
    1,
  );
  for (let s = 1; s <= 3; s++) {
    const t = s / 4;
    line(
      ctx,
      iso(ax, ay, -0.23, 0.38 + t * 0.18, 11 * (1 - t)),
      iso(ax, ay, 0.05, 0.38 + t * 0.18, 11 * (1 - t)),
      '#2e1f11',
      1,
    );
  }

  // Tall weathered upright oak beam
  drawIsoBox(ctx, ax, ay, -0.34, -0.2, -0.2, -0.06, 12, 50, timberPost, 'wood');

  // Angled diagonal knee-brace supporting the crossbeam
  poly(
    ctx,
    [
      iso(ax, ay, -0.2, -0.14, 34),
      iso(ax, ay, -0.2, -0.14, 39),
      iso(ax, ay, 0.0, -0.14, 48),
      iso(ax, ay, -0.06, -0.14, 48),
    ],
    '#543b24',
    '#1c140d',
    1,
  );

  // Horizontal overhanging top crossbeam extending above the trapdoor
  drawIsoBox(ctx, ax, ay, -0.36, -0.21, 0.22, -0.05, 47, 52, timberPost, 'wood');

  // Braided hemp rope tied around crossbeam & hanging down with coiled noose loop
  const ropeTop = iso(ax, ay, 0.11, -0.11, 50);
  const ropeAnchor = iso(ax, ay, 0.11, -0.11, 47);
  const ropeKnot = iso(ax, ay, 0.11, -0.11, 31);

  ctx.fillStyle = '#c4a466';
  ctx.fillRect(Math.round(ropeTop.x - 2), Math.round(ropeTop.y - 2), 4, 5);
  ctx.fillStyle = '#755c32';
  ctx.fillRect(Math.round(ropeTop.x - 2), Math.round(ropeTop.y), 4, 1);

  line(ctx, ropeAnchor, ropeKnot, '#2a1f12', 3);
  line(ctx, ropeAnchor, ropeKnot, '#d0b374', 1.4);

  const kx = Math.round(ropeKnot.x);
  const ky = Math.round(ropeKnot.y);
  ctx.fillStyle = '#2a1f12';
  ctx.fillRect(kx - 2, ky - 2, 5, 5);
  ctx.fillStyle = '#caa96b';
  ctx.fillRect(kx - 1, ky - 1, 3, 3);
  ctx.fillStyle = '#8b6f3d';
  ctx.fillRect(kx - 1, ky, 3, 1);

  ctx.strokeStyle = '#241a10';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(kx, ky + 6, 3.2, 4.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#d4b678';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(kx, ky + 6, 3.2, 4.8, 0, 0, Math.PI * 2);
  ctx.stroke();

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 11. STONE WALL (1x1) + Auto-Connecting Curtain Wall Helper
// ---------------------------------------------------------------------------
export interface WallNeighbors {
  /** Adjacent fortification at (x, y - 1) — NW/back-right edge (v = -0.5) */
  n: boolean;
  /** Adjacent fortification at (x, y + 1) — SW/front-left edge (v = +0.5) */
  s: boolean;
  /** Adjacent fortification at (x + 1, y) — SE/front-right edge (u = +0.5) */
  e: boolean;
  /** Adjacent fortification at (x - 1, y) — NE/back-left edge (u = -0.5) */
  w: boolean;
}

const WALL_STONE: BoxColors = {
  top: '#b3a382',
  left: '#9d8f74',
  right: '#706550',
  outline: '#383126',
};

const WALL_MERLON: BoxColors = {
  top: '#c4b595',
  left: '#a39373',
  right: '#706550',
  outline: '#383126',
};

function drawChiseledMerlon(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  z0: number,
  z1: number,
): void {
  drawIsoBox(ctx, ax, ay, u0, v0, u1, v1, z0, z1, WALL_MERLON);
  line(
    ctx,
    iso(ax, ay, u0, v1, z1),
    iso(ax, ay, u1, v1, z1),
    'rgba(248, 238, 212, 0.48)',
    0.9,
  );
  line(
    ctx,
    iso(ax, ay, u0, v0, z1),
    iso(ax, ay, u0, v1, z1),
    'rgba(248, 238, 212, 0.34)',
    0.8,
  );
}

function buildStoneWallSprite(): SpriteEntry {
  const w = 88;
  const h = 90;
  const ax = 44;
  const ay = 66;
  const wallZ = 30;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Soft warm ambient-occlusion shadow & mossy stone footing
  drawFootprintBase(ctx, ax, ay, 0.5, '#665d4c', '#383126');

  // Main warm weathered limestone ashlar wall block up to parapet walkway z = 30
  drawIsoBox(ctx, ax, ay, -0.44, -0.44, 0.44, 0.44, 0, wallZ, WALL_STONE, 'stone');

  // Subtle corbelled rim shadow band right under parapet walkway
  line(
    ctx,
    iso(ax, ay, -0.44, 0.44, wallZ - 1.8),
    iso(ax, ay, 0.44, 0.44, wallZ - 1.8),
    'rgba(32, 26, 18, 0.45)',
    1.1,
  );
  line(
    ctx,
    iso(ax, ay, 0.44, 0.44, wallZ - 1.8),
    iso(ax, ay, 0.44, -0.44, wallZ - 1.8),
    'rgba(24, 19, 13, 0.55)',
    1.1,
  );

  // Recessed warm sandstone flagstone parapet walkway
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, -0.34, wallZ + 0.2),
      iso(ax, ay, 0.34, -0.34, wallZ + 0.2),
      iso(ax, ay, 0.34, 0.34, wallZ + 0.2),
      iso(ax, ay, -0.34, 0.34, wallZ + 0.2),
    ],
    '#b3a382',
    '#615745',
    0.8,
  );
  line(ctx, iso(ax, ay, 0, -0.32, wallZ + 0.3), iso(ax, ay, 0, 0.32, wallZ + 0.3), 'rgba(56, 49, 38, 0.36)', 0.8);
  line(ctx, iso(ax, ay, -0.32, 0, wallZ + 0.3), iso(ax, ay, 0.32, 0, wallZ + 0.3), 'rgba(56, 49, 38, 0.36)', 0.8);

  // Corner crenellation merlons with chiseled sunlit bevel caps
  drawChiseledMerlon(ctx, ax, ay, -0.46, -0.46, -0.22, -0.22, wallZ, wallZ + 5);
  drawChiseledMerlon(ctx, ax, ay, 0.22, -0.46, 0.46, -0.22, wallZ, wallZ + 5);
  drawChiseledMerlon(ctx, ax, ay, -0.46, 0.22, -0.22, 0.46, wallZ, wallZ + 5);
  drawChiseledMerlon(ctx, ax, ay, 0.22, 0.22, 0.46, 0.46, wallZ, wallZ + 5);

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Bridges adjacent stone wall, gatehouse, tower, or stair tiles seamlessly along N/S/E/W edges
 * so dragged curtain walls form an unbroken warm-limestone medieval battlement walkway.
 */
export function drawWallConnectors(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  neighbors: Readonly<WallNeighbors>,
): void {
  const ax = screenX;
  const ay = screenY;
  const wallZ = 30;
  const bridgeStone: BoxColors = {
    top: '#b3a382',
    left: '#9d8f74',
    right: '#706550',
    outline: 'rgba(56, 49, 38, 0.65)',
  };

  // Back connections first (w: u = -0.5, n: v = -0.5)
  if (neighbors.w) {
    drawIsoBox(ctx, ax, ay, -0.54, -0.42, -0.36, 0.42, 0, wallZ, bridgeStone, 'stone');
    poly(
      ctx,
      [
        iso(ax, ay, -0.54, -0.32, wallZ + 0.4),
        iso(ax, ay, -0.2, -0.32, wallZ + 0.4),
        iso(ax, ay, -0.2, 0.32, wallZ + 0.4),
        iso(ax, ay, -0.54, 0.32, wallZ + 0.4),
      ],
      '#b3a382',
    );
  }

  if (neighbors.n) {
    drawIsoBox(ctx, ax, ay, -0.42, -0.54, 0.42, -0.36, 0, wallZ, bridgeStone, 'stone');
    poly(
      ctx,
      [
        iso(ax, ay, -0.32, -0.54, wallZ + 0.4),
        iso(ax, ay, 0.32, -0.54, wallZ + 0.4),
        iso(ax, ay, 0.32, -0.2, wallZ + 0.4),
        iso(ax, ay, -0.32, -0.2, wallZ + 0.4),
      ],
      '#b3a382',
    );
  }

  // Front connections (e: u = +0.5, s: v = +0.5)
  if (neighbors.e) {
    drawIsoBox(ctx, ax, ay, 0.36, -0.42, 0.54, 0.42, 0, wallZ, bridgeStone, 'stone');
    poly(
      ctx,
      [
        iso(ax, ay, 0.2, -0.32, wallZ + 0.4),
        iso(ax, ay, 0.54, -0.32, wallZ + 0.4),
        iso(ax, ay, 0.54, 0.32, wallZ + 0.4),
        iso(ax, ay, 0.2, 0.32, wallZ + 0.4),
      ],
      '#b3a382',
    );
  }

  if (neighbors.s) {
    drawIsoBox(ctx, ax, ay, -0.42, 0.36, 0.42, 0.54, 0, wallZ, bridgeStone, 'stone');
    poly(
      ctx,
      [
        iso(ax, ay, -0.32, 0.2, wallZ + 0.4),
        iso(ax, ay, 0.32, 0.2, wallZ + 0.4),
        iso(ax, ay, 0.32, 0.54, wallZ + 0.4),
        iso(ax, ay, -0.32, 0.54, wallZ + 0.4),
      ],
      '#b3a382',
    );
  }
}

// ---------------------------------------------------------------------------
// 12. STONE STAIRS (1x1) — Dual-Axis Rotatable ('ew' | 'ns')
// ---------------------------------------------------------------------------
function buildStoneStairsSprite(orientation: BuildingOrientation = 'ew'): SpriteEntry {
  const w = 88;
  const h = 90;
  const ax = 44;
  const ay = 66;
  const topZ = 30;
  const railTopZ = topZ + 2;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.48, '#665d4c', '#383126');

  const stepColors: BoxColors = {
    top: '#cfc09f',
    left: '#a39478',
    right: '#706550',
    outline: '#383126',
  };
  const stepCount = 6;

  if (orientation === 'ew') {
    // 'ew': Stone steps ascend cleanly along the X-axis (NW <-> SE) up to z = 30px parapet.
    drawIsoBox(
      ctx,
      ax,
      ay,
      -0.44,
      -0.44,
      -0.16,
      0.44,
      0,
      topZ,
      WALL_STONE,
      'stone',
    );

    // Crisp top landing flagstone slab flush with adjacent wall parapets (z = 30px)
    poly(
      ctx,
      [
        iso(ax, ay, -0.43, -0.36, topZ + 0.2),
        iso(ax, ay, -0.16, -0.36, topZ + 0.2),
        iso(ax, ay, -0.16, 0.36, topZ + 0.2),
        iso(ax, ay, -0.43, 0.36, topZ + 0.2),
      ],
      '#d4c6a6',
      '#615745',
      0.9,
    );
    line(ctx, iso(ax, ay, -0.3, -0.36, topZ + 0.3), iso(ax, ay, -0.3, 0.36, topZ + 0.3), 'rgba(56, 49, 38, 0.42)', 0.8);
    line(ctx, iso(ax, ay, -0.43, 0, topZ + 0.3), iso(ax, ay, -0.16, 0, topZ + 0.3), 'rgba(56, 49, 38, 0.42)', 0.8);

    // Back NE low stone balustrade stringer curb with chamfered cap stones
    poly(
      ctx,
      [
        iso(ax, ay, -0.18, -0.44, railTopZ),
        iso(ax, ay, -0.18, -0.36, railTopZ),
        iso(ax, ay, 0.46, -0.36, 5),
        iso(ax, ay, 0.46, -0.44, 5),
      ],
      '#b8a887',
      '#383126',
      1,
    );

    // 6 sunlit carved limestone step treads rising up to z = 30px parapet height
    for (let i = 0; i < stepCount; i++) {
      const u0 = -0.16 + i * 0.1;
      const u1 = u0 + 0.11;
      const zTop = Math.round(topZ - i * 4.8);
      drawIsoBox(ctx, ax, ay, u0, -0.38, u1, 0.38, 0, zTop, stepColors);
      line(
        ctx,
        iso(ax, ay, u0, 0.38, zTop),
        iso(ax, ay, u1, 0.38, zTop),
        'rgba(250, 240, 214, 0.45)',
        0.9,
      );
      line(
        ctx,
        iso(ax, ay, u0 + 0.05, -0.38, zTop + 0.1),
        iso(ax, ay, u0 + 0.05, 0.38, zTop + 0.1),
        'rgba(56, 49, 38, 0.25)',
        0.7,
      );
    }

    // Front SW weathered sandstone outer handrail with chamfered cap stones + mossy ground base plinth
    poly(
      ctx,
      [
        iso(ax, ay, -0.18, 0.44, railTopZ),
        iso(ax, ay, 0.46, 0.44, 5),
        iso(ax, ay, 0.46, 0.44, 0),
        iso(ax, ay, -0.18, 0.44, 0),
      ],
      '#8e8067',
      '#383126',
      1,
    );
    poly(
      ctx,
      [
        iso(ax, ay, -0.18, 0.44, 3.5),
        iso(ax, ay, 0.46, 0.44, 2.5),
        iso(ax, ay, 0.46, 0.44, 0),
        iso(ax, ay, -0.18, 0.44, 0),
      ],
      'rgba(92, 104, 56, 0.52)',
    );
    poly(
      ctx,
      [
        iso(ax, ay, -0.18, 0.36, railTopZ),
        iso(ax, ay, -0.18, 0.44, railTopZ),
        iso(ax, ay, 0.46, 0.44, 5),
        iso(ax, ay, 0.46, 0.36, 5),
      ],
      '#cbbd9d',
      '#383126',
      1,
    );
    // Chamfered cap joints along handrail
    for (const uCap of [-0.04, 0.14, 0.32]) {
      const zCap = railTopZ - ((uCap + 0.18) / 0.64) * (railTopZ - 5);
      line(ctx, iso(ax, ay, uCap, 0.36, zCap), iso(ax, ay, uCap, 0.44, zCap), '#4e4435', 0.9);
    }
  } else {
    // 'ns': Stone steps ascend cleanly along the Y-axis (NE <-> SW) up to z = 30px parapet.
    drawIsoBox(
      ctx,
      ax,
      ay,
      -0.44,
      -0.44,
      0.44,
      -0.16,
      0,
      topZ,
      WALL_STONE,
      'stone',
    );

    // Crisp top landing flagstone slab flush with adjacent wall parapets (z = 30px)
    poly(
      ctx,
      [
        iso(ax, ay, -0.36, -0.43, topZ + 0.2),
        iso(ax, ay, 0.36, -0.43, topZ + 0.2),
        iso(ax, ay, 0.36, -0.16, topZ + 0.2),
        iso(ax, ay, -0.36, -0.16, topZ + 0.2),
      ],
      '#d4c6a6',
      '#615745',
      0.9,
    );
    line(ctx, iso(ax, ay, -0.36, -0.3, topZ + 0.3), iso(ax, ay, 0.36, -0.3, topZ + 0.3), 'rgba(56, 49, 38, 0.42)', 0.8);
    line(ctx, iso(ax, ay, 0, -0.43, topZ + 0.3), iso(ax, ay, 0, -0.16, topZ + 0.3), 'rgba(56, 49, 38, 0.42)', 0.8);

    // Back NW weathered sandstone handrail
    poly(
      ctx,
      [
        iso(ax, ay, -0.44, -0.18, railTopZ),
        iso(ax, ay, -0.36, -0.18, railTopZ),
        iso(ax, ay, -0.36, 0.46, 5),
        iso(ax, ay, -0.44, 0.46, 5),
      ],
      '#cbbd9d',
      '#383126',
      1,
    );

    // 6 sunlit carved limestone step treads rising up to z = 30px parapet height
    for (let i = 0; i < stepCount; i++) {
      const v0 = -0.16 + i * 0.1;
      const v1 = v0 + 0.11;
      const zTop = Math.round(topZ - i * 4.8);
      drawIsoBox(ctx, ax, ay, -0.38, v0, 0.38, v1, 0, zTop, stepColors);
      line(
        ctx,
        iso(ax, ay, -0.38, v1, zTop),
        iso(ax, ay, 0.38, v1, zTop),
        'rgba(250, 240, 214, 0.45)',
        0.9,
      );
      line(
        ctx,
        iso(ax, ay, -0.38, v0 + 0.05, zTop + 0.1),
        iso(ax, ay, 0.38, v0 + 0.05, zTop + 0.1),
        'rgba(56, 49, 38, 0.25)',
        0.7,
      );
    }

    // Front SE shaded weathered sandstone outer handrail with chamfered cap stones + mossy base plinth
    poly(
      ctx,
      [
        iso(ax, ay, 0.44, -0.18, railTopZ),
        iso(ax, ay, 0.44, 0.46, 5),
        iso(ax, ay, 0.44, 0.46, 0),
        iso(ax, ay, 0.44, -0.18, 0),
      ],
      '#615745',
      '#383126',
      1,
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.44, -0.18, 3.5),
        iso(ax, ay, 0.44, 0.46, 2.5),
        iso(ax, ay, 0.44, 0.46, 0),
        iso(ax, ay, 0.44, -0.18, 0),
      ],
      'rgba(80, 92, 48, 0.54)',
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.36, -0.18, railTopZ),
        iso(ax, ay, 0.44, -0.18, railTopZ),
        iso(ax, ay, 0.44, 0.46, 5),
        iso(ax, ay, 0.36, 0.46, 5),
      ],
      '#a89878',
      '#383126',
      1,
    );
    for (const vCap of [-0.04, 0.14, 0.32]) {
      const zCap = railTopZ - ((vCap + 0.18) / 0.64) * (railTopZ - 5);
      line(ctx, iso(ax, ay, 0.36, vCap, zCap), iso(ax, ay, 0.44, vCap, zCap), '#4e4435', 0.9);
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 13. GATEHOUSE (2x2) — Dual-Axis Rotatable ('ew' | 'ns') + Sliding Portcullis
// ---------------------------------------------------------------------------
export interface GatehouseArchGeometry {
  side: 'sw' | 'se';
  offsetX: number;
  offsetY: number;
  slantDir: -1 | 1;
}

/**
 * Pure zero-DOM isometric geometry descriptor for the Gatehouse front archway & portcullis:
 * - `'ew'`: Wall runs along X-axis (NW <-> SE); front archway & portcullis face SW (down-left).
 * - `'ns'`: Wall runs along Y-axis (NE <-> SW); front archway & portcullis face SE (down-right).
 */
export function getGatehouseArchGeometry(
  orientation: BuildingOrientation = 'ew',
): GatehouseArchGeometry {
  const faceOffset = 0.86;
  if (orientation === 'ns') {
    return {
      side: 'se',
      offsetX: faceOffset * 32,
      offsetY: faceOffset * 16,
      slantDir: 1,
    };
  }
  return {
    side: 'sw',
    offsetX: -faceOffset * 32,
    offsetY: faceOffset * 16,
    slantDir: -1,
  };
}

function buildGatehouseSprite(orientation: BuildingOrientation = 'ew'): SpriteEntry {
  const w = 176;
  const h = 172;
  const ax = 88;
  const ay = 124;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  const turretStone: BoxColors = STONE_KEEP_TURRET;
  const bridgeStone: BoxColors = WALL_STONE;
  const turretHeight = 48;

  drawFootprintBase(ctx, ax, ay, 0.98, '#6e6350', '#383126');

  if (orientation === 'ew') {
    // 'ew': Wall runs along X-axis (NW <-> SE); road & portcullis pass along Y-axis (NE <-> SW).
    poly(
      ctx,
      [
        iso(ax, ay, -0.36, -0.96, 0.5),
        iso(ax, ay, 0.36, -0.96, 0.5),
        iso(ax, ay, 0.36, 0.96, 0.5),
        iso(ax, ay, -0.36, 0.96, 0.5),
      ],
      '#84765e',
      '#463d30',
      1,
    );

    // Rear / NW flanking turret with corbelled machicolations & crenellations (56px total height)
    drawIsoBox(ctx, ax, ay, -0.96, -0.86, -0.4, 0.86, 0, turretHeight, turretStone, 'stone');
    drawMachicolations(ctx, ax, ay, -0.96, -0.86, -0.4, 0.86, turretHeight, 5, 2);
    drawCrenellations(ctx, ax, ay, -0.98, -0.88, -0.38, 0.88, turretHeight, 6, 0.14, 2);

    // Deeper recessed 3D stone archway tunnel inside SW gateway
    poly(
      ctx,
      [
        iso(ax, ay, -0.36, 0.84, 0),
        iso(ax, ay, 0.36, 0.84, 0),
        iso(ax, ay, 0.36, 0.84, 18),
        iso(ax, ay, 0.2, 0.84, 21),
        iso(ax, ay, -0.2, 0.84, 21),
        iso(ax, ay, -0.36, 0.84, 18),
      ],
      '#18120e',
      '#383126',
      1,
    );
    // Recessed inner tunnel side jambs & cobblestone floor depth
    poly(
      ctx,
      [
        iso(ax, ay, -0.35, 0.84, 0),
        iso(ax, ay, -0.28, 0.56, 0),
        iso(ax, ay, -0.28, 0.56, 17),
        iso(ax, ay, -0.35, 0.84, 18),
      ],
      '#342c24',
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.35, 0.84, 0),
        iso(ax, ay, 0.28, 0.56, 0),
        iso(ax, ay, 0.28, 0.56, 17),
        iso(ax, ay, 0.35, 0.84, 18),
      ],
      '#241e18',
    );
    poly(
      ctx,
      [
        iso(ax, ay, -0.28, 0.56, 0),
        iso(ax, ay, 0.28, 0.56, 0),
        iso(ax, ay, 0.35, 0.84, 0),
        iso(ax, ay, -0.35, 0.84, 0),
      ],
      '#595042',
    );

    // Wider center fortified fighting bridge connecting the twin turrets (walkway deck at z = 24)
    drawIsoBox(ctx, ax, ay, -0.42, -0.82, 0.42, 0.84, 19, 24, bridgeStone, 'stone');

    // Crisp wide paved flagstone parapet walkway (z = 24px) spanning straight across between twin turrets
    poly(
      ctx,
      [
        iso(ax, ay, -0.4, -0.76, 24.3),
        iso(ax, ay, 0.4, -0.76, 24.3),
        iso(ax, ay, 0.4, 0.76, 24.3),
        iso(ax, ay, -0.4, 0.76, 24.3),
      ],
      '#cfc09f',
      '#615745',
      0.9,
    );
    for (const vSlab of [-0.5, -0.17, 0.17, 0.5]) {
      line(ctx, iso(ax, ay, -0.4, vSlab, 24.4), iso(ax, ay, 0.4, vSlab, 24.4), 'rgba(56, 49, 38, 0.36)', 0.8);
    }
    line(ctx, iso(ax, ay, 0, -0.76, 24.4), iso(ax, ay, 0, 0.76, 24.4), 'rgba(56, 49, 38, 0.32)', 0.8);

    // Warm dressed limestone arch voussoirs framing the front SW gateway opening
    poly(
      ctx,
      [
        iso(ax, ay, -0.36, 0.84, 17),
        iso(ax, ay, -0.2, 0.84, 21),
        iso(ax, ay, 0.2, 0.84, 21),
        iso(ax, ay, 0.36, 0.84, 17),
        iso(ax, ay, 0.36, 0.84, 21),
        iso(ax, ay, 0.2, 0.84, 24),
        iso(ax, ay, -0.2, 0.84, 24),
        iso(ax, ay, -0.36, 0.84, 21),
      ],
      '#b3a382',
      '#383126',
      1,
    );
    // Keystone radial mortar lines
    line(ctx, iso(ax, ay, -0.2, 0.845, 21), iso(ax, ay, -0.22, 0.845, 24), '#383126', 0.8);
    line(ctx, iso(ax, ay, 0, 0.845, 21), iso(ax, ay, 0, 0.845, 24), '#383126', 0.8);
    line(ctx, iso(ax, ay, 0.2, 0.845, 21), iso(ax, ay, 0.22, 0.845, 24), '#383126', 0.8);

    // Low front SW & back NE crenellated parapet merlons along the bridge walkway
    drawChiseledMerlon(ctx, ax, ay, -0.26, 0.74, -0.05, 0.85, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, 0.05, 0.74, 0.26, 0.85, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, -0.26, -0.84, -0.05, -0.73, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, 0.05, -0.84, 0.26, -0.73, 24, 29);

    // Front / SE flanking turret with corbelled machicolations & crenellations (56px total height)
    drawIsoBox(ctx, ax, ay, 0.4, -0.86, 0.96, 0.86, 0, turretHeight, turretStone, 'stone');
    drawMachicolations(ctx, ax, ay, 0.4, -0.86, 0.96, 0.86, turretHeight, 5, 2);
    drawCrenellations(ctx, ax, ay, 0.38, -0.88, 0.98, 0.88, turretHeight, 6, 0.14, 2);

    // Arrow slits on both taller gatehouse turrets
    const slits: Array<[number, number, number]> = [
      [-0.68, 0.87, 39],
      [-0.68, 0.87, 25],
      [-0.68, 0.87, 12],
      [0.68, 0.87, 39],
      [0.68, 0.87, 25],
      [0.68, 0.87, 12],
      [0.97, 0.0, 39],
      [0.97, 0.0, 25],
      [0.97, 0.0, 12],
    ];
    for (const [u, v, z] of slits) {
      line(ctx, iso(ax, ay, u, v, z + 4), iso(ax, ay, u, v, z - 4), '#1c1713', 2);
    }

    // Crimson-and-gold heraldic shield crest above SW gate archway
    const shT = iso(ax, ay, 0, 0.85, 29);
    const shL = iso(ax, ay, -0.1, 0.85, 27.5);
    const shR = iso(ax, ay, 0.1, 0.85, 27.5);
    const shB = iso(ax, ay, 0, 0.85, 23);
    poly(ctx, [shL, shT, shR, shB], '#9e2f2b', '#e2be52', 1);
  } else {
    // 'ns': Wall runs along Y-axis (NE <-> SW); road & portcullis pass along X-axis (NW <-> SE).
    poly(
      ctx,
      [
        iso(ax, ay, -0.96, -0.36, 0.5),
        iso(ax, ay, 0.96, -0.36, 0.5),
        iso(ax, ay, 0.96, 0.36, 0.5),
        iso(ax, ay, -0.96, 0.36, 0.5),
      ],
      '#84765e',
      '#463d30',
      1,
    );

    // Rear / NE flanking turret with corbelled machicolations & crenellations (56px total height)
    drawIsoBox(ctx, ax, ay, -0.86, -0.96, 0.86, -0.4, 0, turretHeight, turretStone, 'stone');
    drawMachicolations(ctx, ax, ay, -0.86, -0.96, 0.86, -0.4, turretHeight, 5, 2);
    drawCrenellations(ctx, ax, ay, -0.88, -0.98, 0.88, -0.38, turretHeight, 6, 0.14, 2);

    // Deeper recessed 3D stone archway tunnel inside SE gateway
    poly(
      ctx,
      [
        iso(ax, ay, 0.84, -0.36, 0),
        iso(ax, ay, 0.84, 0.36, 0),
        iso(ax, ay, 0.84, 0.36, 18),
        iso(ax, ay, 0.84, 0.2, 21),
        iso(ax, ay, 0.84, -0.2, 21),
        iso(ax, ay, 0.84, -0.36, 18),
      ],
      '#18120e',
      '#383126',
      1,
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.84, -0.35, 0),
        iso(ax, ay, 0.56, -0.28, 0),
        iso(ax, ay, 0.56, -0.28, 17),
        iso(ax, ay, 0.84, -0.35, 18),
      ],
      '#342c24',
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.84, 0.35, 0),
        iso(ax, ay, 0.56, 0.28, 0),
        iso(ax, ay, 0.56, 0.28, 17),
        iso(ax, ay, 0.84, 0.35, 18),
      ],
      '#241e18',
    );
    poly(
      ctx,
      [
        iso(ax, ay, 0.56, -0.28, 0),
        iso(ax, ay, 0.56, 0.28, 0),
        iso(ax, ay, 0.84, 0.35, 0),
        iso(ax, ay, 0.84, -0.35, 0),
      ],
      '#595042',
    );

    // Wider center fortified fighting bridge connecting the twin NE & SW turrets
    drawIsoBox(ctx, ax, ay, -0.82, -0.42, 0.84, 0.42, 19, 24, bridgeStone, 'stone');

    // Crisp wide paved flagstone parapet walkway (z = 24px) spanning straight across between twin turrets
    poly(
      ctx,
      [
        iso(ax, ay, -0.76, -0.4, 24.3),
        iso(ax, ay, 0.76, -0.4, 24.3),
        iso(ax, ay, 0.76, 0.4, 24.3),
        iso(ax, ay, -0.76, 0.4, 24.3),
      ],
      '#cfc09f',
      '#615745',
      0.9,
    );
    for (const uSlab of [-0.5, -0.17, 0.17, 0.5]) {
      line(ctx, iso(ax, ay, uSlab, -0.4, 24.4), iso(ax, ay, uSlab, 0.4, 24.4), 'rgba(56, 49, 38, 0.36)', 0.8);
    }
    line(ctx, iso(ax, ay, -0.76, 0, 24.4), iso(ax, ay, 0.76, 0, 24.4), 'rgba(56, 49, 38, 0.32)', 0.8);

    // Warm dressed limestone arch voussoirs framing the front SE gateway opening
    poly(
      ctx,
      [
        iso(ax, ay, 0.84, -0.36, 17),
        iso(ax, ay, 0.84, -0.2, 21),
        iso(ax, ay, 0.84, 0.2, 21),
        iso(ax, ay, 0.84, 0.36, 17),
        iso(ax, ay, 0.84, 0.36, 21),
        iso(ax, ay, 0.84, 0.2, 24),
        iso(ax, ay, 0.84, -0.2, 24),
        iso(ax, ay, 0.84, -0.36, 21),
      ],
      '#84765e',
      '#383126',
      1,
    );
    line(ctx, iso(ax, ay, 0.845, -0.2, 21), iso(ax, ay, 0.845, -0.22, 24), '#383126', 0.8);
    line(ctx, iso(ax, ay, 0.845, 0, 21), iso(ax, ay, 0.845, 0, 24), '#383126', 0.8);
    line(ctx, iso(ax, ay, 0.845, 0.2, 21), iso(ax, ay, 0.845, 0.22, 24), '#383126', 0.8);

    // Low front SE & back NW crenellated parapet merlons
    drawChiseledMerlon(ctx, ax, ay, 0.74, -0.26, 0.85, -0.05, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, 0.74, 0.05, 0.85, 0.26, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, -0.84, -0.26, -0.73, -0.05, 24, 29);
    drawChiseledMerlon(ctx, ax, ay, -0.84, 0.05, -0.73, 0.26, 24, 29);

    // Crimson-and-gold heraldic shield crest above SE gate archway
    const shT = iso(ax, ay, 0.85, 0, 29);
    const shL = iso(ax, ay, 0.85, 0.1, 27.5);
    const shR = iso(ax, ay, 0.85, -0.1, 27.5);
    const shB = iso(ax, ay, 0.85, 0, 23);
    poly(ctx, [shL, shT, shR, shB], '#9e2f2b', '#e2be52', 1);

    // Front / SW flanking turret with corbelled machicolations & crenellations (56px total height)
    drawIsoBox(ctx, ax, ay, -0.86, 0.4, 0.86, 0.96, 0, turretHeight, turretStone, 'stone');
    drawMachicolations(ctx, ax, ay, -0.86, 0.4, 0.86, 0.96, turretHeight, 5, 2);
    drawCrenellations(ctx, ax, ay, -0.88, 0.38, 0.88, 0.98, turretHeight, 6, 0.14, 2);

    // Arrow slits on both taller gatehouse turrets
    const slits: Array<[number, number, number]> = [
      [0.87, -0.68, 39],
      [0.87, -0.68, 25],
      [0.87, -0.68, 12],
      [0.87, 0.68, 39],
      [0.87, 0.68, 25],
      [0.87, 0.68, 12],
      [0.0, 0.97, 39],
      [0.0, 0.97, 25],
      [0.0, 0.97, 12],
    ];
    for (const [u, v, z] of slits) {
      line(ctx, iso(ax, ay, u, v, z + 4), iso(ax, ay, u, v, z - 4), '#1c1713', 2);
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Renders the animated iron portcullis grate inside the Gatehouse archway.
 * `openAmount = 1` raises the grate cleanly up into the archway lintel;
 * `openAmount = 0` drops the heavy iron lattice flush to the cobblestone threshold.
 * Aligns seamlessly to the SW archway (`'ew'`) or SE archway (`'ns'`).
 */
export function drawGatehousePortcullis(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  openAmount: number,
  orientation: BuildingOrientation = 'ew',
): void {
  const clamped = Math.max(0, Math.min(1, openAmount));
  const geom = getGatehouseArchGeometry(orientation);
  const baseX = screenX + geom.offsetX;
  const baseY = screenY + geom.offsetY;

  const archPt = (span: number, z: number): Pt => {
    const dx = span * 32;
    return {
      x: baseX + dx,
      y: baseY - geom.slantDir * dx * 0.5 - z,
    };
  };

  const archTop = 19.5;
  const bottomZ = 1 + clamped * 15.5;
  const barHighlight = geom.side === 'se' ? '#5e6368' : '#6e7276';
  const crossHighlight = geom.side === 'se' ? '#505559' : '#5e6266';

  ctx.save();

  if (clamped < 0.85) {
    poly(
      ctx,
      [
        archPt(-0.34, bottomZ),
        archPt(0.34, bottomZ),
        archPt(0.34, archTop),
        archPt(-0.34, archTop),
      ],
      `rgba(16, 13, 11, ${(0.55 * (1 - clamped)).toFixed(3)})`,
    );
  }

  for (let i = -2; i <= 2; i++) {
    const span = i * 0.135;
    const pBot = archPt(span, bottomZ);
    const pTop = archPt(span, archTop);
    line(ctx, pBot, pTop, '#1f1e1d', 2.4);
    line(ctx, pBot, pTop, barHighlight, 1.1);

    const spikeTip = archPt(span, Math.max(0, bottomZ - 2));
    line(ctx, pBot, spikeTip, '#9da3a8', 1.3);
  }

  for (let offset = 1; offset <= 15; offset += 4.5) {
    const z = bottomZ + offset;
    if (z > archTop - 0.5) continue;
    const pL = archPt(-0.33, z);
    const pR = archPt(0.33, z);
    line(ctx, pL, pR, '#1d1c1b', 2.2);
    line(ctx, pL, pR, crossHighlight, 1.1);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// 14. SQUARE TOWER (2x2) — Warm weathered limestone & machicolations matching keep-art.png
// ---------------------------------------------------------------------------
function buildSquareTowerSprite(): SpriteEntry {
  const w = 180;
  const h = 184;
  const ax = 90;
  const ay = 134;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.99, '#665d4c', '#383126');

  // Heavy flared warm weathered limestone base plinth with mossy bottom courses
  drawIsoBox(ctx, ax, ay, -0.96, -0.96, 0.96, 0.96, 0, 10, STONE_PLINTH, 'stone');

  // Taller, bolder corner dressed masonry buttresses grounding the tower
  const buttressColors: BoxColors = {
    top: '#b3a382',
    left: '#8e8067',
    right: '#615745',
    outline: '#383126',
  };
  drawIsoBox(ctx, ax, ay, -0.98, 0.56, -0.6, 0.98, 10, 38, buttressColors, 'stone');
  drawIsoBox(ctx, ax, ay, 0.56, -0.98, 0.98, -0.6, 10, 38, buttressColors, 'stone');

  // Tall imposing warm limestone watchtower shaft rising cleanly to fighting rooftop deck at z = 48
  drawIsoBox(ctx, ax, ay, -0.88, -0.88, 0.88, 0.88, 10, 48, STONE_KEEP_TURRET, 'stone');

  // Wider overhanging corbel brackets & deep machicolation shadow teeth beneath battlements
  drawMachicolations(ctx, ax, ay, -0.88, -0.88, 0.88, 0.88, 48, 6.5, 4);

  // Front corner buttress (drawn after shaft for clean overlap)
  drawIsoBox(ctx, ax, ay, 0.58, 0.58, 0.98, 0.98, 10, 40, buttressColors, 'stone');

  // Crisp spacious warm sandstone flagstone fighting deck at z = 48px (clear platform for garrisoned archers!)
  poly(
    ctx,
    [
      iso(ax, ay, -0.74, -0.74, 48.3),
      iso(ax, ay, 0.74, -0.74, 48.3),
      iso(ax, ay, 0.74, 0.74, 48.3),
      iso(ax, ay, -0.74, 0.74, 48.3),
    ],
    '#c4b595',
    '#615745',
    1,
  );
  // Subtle alternating flagstone slab highlights
  poly(
    ctx,
    [
      iso(ax, ay, -0.37, -0.37, 48.35),
      iso(ax, ay, 0, -0.37, 48.35),
      iso(ax, ay, 0, 0, 48.35),
      iso(ax, ay, -0.37, 0, 48.35),
    ],
    'rgba(232, 218, 186, 0.35)',
  );
  poly(
    ctx,
    [
      iso(ax, ay, 0, 0, 48.35),
      iso(ax, ay, 0.37, 0, 48.35),
      iso(ax, ay, 0.37, 0.37, 48.35),
      iso(ax, ay, 0, 0.37, 48.35),
    ],
    'rgba(232, 218, 186, 0.32)',
  );
  // Rooftop stone paving grid
  for (const offset of [-0.37, 0, 0.37]) {
    line(
      ctx,
      iso(ax, ay, offset, -0.72, 48.4),
      iso(ax, ay, offset, 0.72, 48.4),
      'rgba(56, 49, 38, 0.38)',
      0.8,
    );
    line(
      ctx,
      iso(ax, ay, -0.72, offset, 48.4),
      iso(ax, ay, 0.72, offset, 48.4),
      'rgba(56, 49, 38, 0.38)',
      0.8,
    );
  }

  // Dark oak-and-stone rooftop stairwell access hatch
  drawIsoBox(ctx, ax, ay, -0.56, -0.56, -0.12, -0.12, 48.3, 50.2, STONE_PLINTH);
  poly(
    ctx,
    [
      iso(ax, ay, -0.51, -0.51, 50.3),
      iso(ax, ay, -0.17, -0.51, 50.3),
      iso(ax, ay, -0.17, -0.17, 50.3),
      iso(ax, ay, -0.51, -0.17, 50.3),
    ],
    '#4c341f',
    OUTLINE_DARK,
    1,
  );
  // Oak plank seam & forged iron hatch ring
  line(ctx, iso(ax, ay, -0.34, -0.5, 50.4), iso(ax, ay, -0.34, -0.18, 50.4), '#26180d', 0.8);
  line(ctx, iso(ax, ay, -0.48, -0.34, 50.4), iso(ax, ay, -0.2, -0.34, 50.4), '#26180d', 0.7);
  const ringPt = iso(ax, ay, -0.26, -0.26, 50.6);
  ctx.fillStyle = '#8b949e';
  ctx.fillRect(Math.round(ringPt.x - 1), Math.round(ringPt.y - 1), 2.5, 2.5);

  // Heavy overhanging crenellated merlons with chiseled bevel caps (z = 48..54)
  drawCrenellations(ctx, ax, ay, -0.92, -0.92, 0.92, 0.92, 48, 6, 0.14, 4);

  // Narrow defensive arrow slits with stone sills on SW and SE walls
  const towerSlits: Array<[number, number, number, 'sw' | 'se']> = [
    [-0.36, 0.89, 36, 'sw'],
    [0.28, 0.89, 36, 'sw'],
    [-0.04, 0.89, 22, 'sw'],
    [0.89, -0.36, 36, 'se'],
    [0.89, 0.28, 36, 'se'],
    [0.89, -0.04, 22, 'se'],
  ];
  for (const [u, v, z, face] of towerSlits) {
    line(ctx, iso(ax, ay, u, v, z + 5), iso(ax, ay, u, v, z - 4), '#1c1713', 2);
    if (face === 'sw') {
      line(ctx, iso(ax, ay, u - 0.05, v, z + 1), iso(ax, ay, u + 0.05, v, z + 1), '#1c1713', 1.2);
      line(ctx, iso(ax, ay, u - 0.05, v, z - 4.4), iso(ax, ay, u + 0.05, v, z - 4.4), '#c4b595', 0.8);
    } else {
      line(ctx, iso(ax, ay, u, v - 0.05, z + 1), iso(ax, ay, u, v + 0.05, z + 1), '#1c1713', 1.2);
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 14b. GREAT LOOKOUT TOWER (3x3, wallHeight: 3, z = 72px)
// ---------------------------------------------------------------------------
function buildGreatTowerSprite(): SpriteEntry {
  const w = 240;
  const h = 256;
  const ax = 120;
  const ay = 188;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 1.46, '#665d4c', '#383126');

  // Heavy flared warm weathered limestone plinth with mossy bottom courses
  drawIsoBox(ctx, ax, ay, -1.42, -1.42, 1.42, 1.42, 0, 12, STONE_PLINTH, 'stone');

  // Massive corner dressed masonry buttresses grounding the Great Tower
  const buttressColors: BoxColors = {
    top: '#b3a382',
    left: '#8e8067',
    right: '#615745',
    outline: '#383126',
  };
  drawIsoBox(ctx, ax, ay, -1.42, 1.0, -1.0, 1.42, 12, 56, buttressColors, 'stone');
  drawIsoBox(ctx, ax, ay, 1.0, -1.42, 1.42, -1.0, 12, 56, buttressColors, 'stone');

  // Towering warm limestone fortress shaft rising to z = 72px
  drawIsoBox(ctx, ax, ay, -1.3, -1.3, 1.3, 1.3, 12, 72, STONE_KEEP_TURRET, 'stone');

  // Deep overhanging machicolation corbels beneath the 72px battlements
  drawMachicolations(ctx, ax, ay, -1.3, -1.3, 1.3, 1.3, 72, 6.5, 6);

  // Front corner buttress (drawn after shaft for crisp overlap)
  drawIsoBox(ctx, ax, ay, 1.0, 1.0, 1.42, 1.42, 12, 58, buttressColors, 'stone');

  // Wide spacious 3x3 flagstone rooftop battlement (z = 72px)
  poly(
    ctx,
    [
      iso(ax, ay, -1.14, -1.14, 72.3),
      iso(ax, ay, 1.14, -1.14, 72.3),
      iso(ax, ay, 1.14, 1.14, 72.3),
      iso(ax, ay, -1.14, 1.14, 72.3),
    ],
    '#c4b595',
    '#615745',
    1,
  );
  // Subtle alternating flagstone slab highlights
  for (const [su, sv] of [
    [-0.57, -0.57],
    [0.19, -0.57],
    [-0.19, 0.19],
    [0.57, 0.57],
  ] as const) {
    poly(
      ctx,
      [
        iso(ax, ay, su - 0.36, sv - 0.36, 72.35),
        iso(ax, ay, su, sv - 0.36, 72.35),
        iso(ax, ay, su, sv, 72.35),
        iso(ax, ay, su - 0.36, sv, 72.35),
      ],
      'rgba(232, 218, 186, 0.30)',
    );
  }
  // Rooftop stone paving grid
  for (const offset of [-0.76, -0.38, 0, 0.38, 0.76]) {
    line(
      ctx,
      iso(ax, ay, offset, -1.12, 72.4),
      iso(ax, ay, offset, 1.12, 72.4),
      'rgba(56, 49, 38, 0.36)',
      0.8,
    );
    line(
      ctx,
      iso(ax, ay, -1.12, offset, 72.4),
      iso(ax, ay, 1.12, offset, 72.4),
      'rgba(56, 49, 38, 0.36)',
      0.8,
    );
  }

  // Oak-and-stone rooftop stairwell access hatch
  drawIsoBox(ctx, ax, ay, -0.82, -0.82, -0.3, -0.3, 72.3, 74.6, STONE_PLINTH);
  poly(
    ctx,
    [
      iso(ax, ay, -0.76, -0.76, 74.7),
      iso(ax, ay, -0.36, -0.76, 74.7),
      iso(ax, ay, -0.36, -0.36, 74.7),
      iso(ax, ay, -0.76, -0.36, 74.7),
    ],
    '#4c341f',
    OUTLINE_DARK,
    1,
  );
  line(ctx, iso(ax, ay, -0.56, -0.74, 74.8), iso(ax, ay, -0.56, -0.38, 74.8), '#26180d', 0.9);
  const hatchRing = iso(ax, ay, -0.44, -0.44, 75);
  ctx.fillStyle = '#8b949e';
  ctx.fillRect(Math.round(hatchRing.x - 1), Math.round(hatchRing.y - 1), 2.5, 2.5);

  // Chiseled crenellated merlons around the entire 3x3 parapet (z = 72..78)
  drawCrenellations(ctx, ax, ay, -1.34, -1.34, 1.34, 1.34, 72, 6, 0.14, 6);

  // Multi-tier defensive arrow slits on SW and SE fortress faces
  const greatSlits: Array<[number, number, number, 'sw' | 'se']> = [
    [-0.64, 1.31, 59, 'sw'],
    [0.0, 1.31, 59, 'sw'],
    [0.64, 1.31, 59, 'sw'],
    [-0.45, 1.31, 42, 'sw'],
    [0.45, 1.31, 42, 'sw'],
    [0.0, 1.31, 25, 'sw'],
    [1.31, -0.64, 59, 'se'],
    [1.31, 0.0, 59, 'se'],
    [1.31, 0.64, 59, 'se'],
    [1.31, -0.45, 42, 'se'],
    [1.31, 0.45, 42, 'se'],
    [1.31, 0.0, 25, 'se'],
  ];
  for (const [u, v, z, face] of greatSlits) {
    line(ctx, iso(ax, ay, u, v, z + 5), iso(ax, ay, u, v, z - 4), '#1c1713', 2);
    if (face === 'sw') {
      line(ctx, iso(ax, ay, u - 0.05, v, z + 1), iso(ax, ay, u + 0.05, v, z + 1), '#1c1713', 1.2);
      line(ctx, iso(ax, ay, u - 0.05, v, z - 4.4), iso(ax, ay, u + 0.05, v, z - 4.4), '#c4b595', 0.8);
    } else {
      line(ctx, iso(ax, ay, u, v - 0.05, z + 1), iso(ax, ay, u, v + 0.05, z + 1), '#1c1713', 1.2);
    }
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 14c. HUNTER'S POST (2x2) — Rustic Woodland Hunting Lodge
// ---------------------------------------------------------------------------
function buildHunterPostSprite(): SpriteEntry {
  const w = 164;
  const h = 152;
  const ax = 82;
  const ay = 108;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#5a503a', '#352e20');

  // Mossy stone foundation under the lodge cabin
  drawIsoBox(ctx, ax, ay, -0.82, -0.82, 0.52, 0.12, 0, 4, STONE_PLINTH, 'stone');

  // Timber-and-plaster woodland hunting lodge cabin
  drawIsoBox(ctx, ax, ay, -0.78, -0.78, 0.48, 0.08, 4, 23, OAK_TIMBER_WARM, 'wood');
  // Timber corner posts
  line(ctx, iso(ax, ay, -0.78, 0.08, 4), iso(ax, ay, -0.78, 0.08, 23), '#3b2817', 2);
  line(ctx, iso(ax, ay, 0.48, 0.08, 4), iso(ax, ay, 0.48, 0.08, 23), '#3b2817', 2);

  // Dark oak cabin doorway
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, 0.09, 4),
      iso(ax, ay, 0.08, 0.09, 4),
      iso(ax, ay, 0.08, 0.09, 17),
      iso(ax, ay, -0.34, 0.09, 17),
    ],
    '#221810',
    '#3b2817',
    1,
  );

  // Stag antlers mounted over the lodge doorway
  const antC = iso(ax, ay, -0.13, 0.1, 20);
  line(ctx, antC, { x: antC.x - 6, y: antC.y - 5 }, '#dfd3b8', 1.4);
  line(ctx, { x: antC.x - 3, y: antC.y - 2.5 }, { x: antC.x - 4, y: antC.y - 6 }, '#dfd3b8', 1.1);
  line(ctx, antC, { x: antC.x + 6, y: antC.y - 5 }, '#dfd3b8', 1.4);
  line(ctx, { x: antC.x + 3, y: antC.y - 2.5 }, { x: antC.x + 4, y: antC.y - 6 }, '#dfd3b8', 1.1);

  // Shaggy golden-ochre thatched gable roof
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.86,
    -0.86,
    0.56,
    0.16,
    22,
    13,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#543b24',
      ridgeBeam: '#3b2817',
      stripeColor: 'rgba(125, 93, 40, 0.50)',
    },
    'thatch',
  );

  // Wooden drying hide rack on front-left yard with stretched tanned deer pelt
  const rL0 = iso(ax, ay, -0.74, 0.44, 0);
  const rL1 = iso(ax, ay, -0.74, 0.44, 15);
  const rR0 = iso(ax, ay, -0.26, 0.72, 0);
  const rR1 = iso(ax, ay, -0.26, 0.72, 15);
  line(ctx, rL0, rL1, '#4a331d', 2);
  line(ctx, rR0, rR1, '#4a331d', 2);
  line(ctx, rL1, rR1, '#5e4226', 1.8);
  poly(
    ctx,
    [
      iso(ax, ay, -0.68, 0.47, 14),
      iso(ax, ay, -0.32, 0.68, 14),
      iso(ax, ay, -0.35, 0.66, 4),
      iso(ax, ay, -0.65, 0.49, 4),
    ],
    '#9c6b3b',
    '#4a2e16',
    1,
  );

  // Split-log bench beside the doorway
  drawIsoBox(ctx, ax, ay, 0.16, 0.24, 0.66, 0.42, 0, 4.5, OAK_TIMBER_DARK);

  // Straw archery target on tripod stand in front-right yard
  const tgtBase = iso(ax, ay, 0.56, 0.58, 0);
  const tgtC = iso(ax, ay, 0.56, 0.58, 10);
  line(ctx, { x: tgtBase.x - 5, y: tgtBase.y + 1 }, tgtC, '#4f3820', 1.6);
  line(ctx, { x: tgtBase.x + 5, y: tgtBase.y + 1 }, tgtC, '#4f3820', 1.6);
  ctx.fillStyle = '#d9b55c';
  ctx.strokeStyle = '#4a3519';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(tgtC.x, tgtC.y, 6, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#9e2f2b';
  ctx.beginPath();
  ctx.ellipse(tgtC.x, tgtC.y, 3.2, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2d36b';
  ctx.beginPath();
  ctx.ellipse(tgtC.x, tgtC.y, 1.3, 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 15. ARMOURY (2x2) + Live Weapon Rack Display Helper
// ---------------------------------------------------------------------------
function buildArmourySprite(): SpriteEntry {
  const w = 160;
  const h = 148;
  const ax = 80;
  const ay = 104;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.96, '#645947', '#383126');

  // Heavy warm weathered limestone foundation plinth & floor deck
  drawIsoBox(ctx, ax, ay, -0.88, -0.88, 0.88, 0.88, 0, 6, STONE_PLINTH, 'stone');

  // Back fortified warm limestone stone vault
  drawIsoBox(ctx, ax, ay, -0.82, -0.82, 0.82, 0.16, 6, 30, STONE_KEEP_BODY, 'stone');

  // Open weathered dark-oak pillared weapon rack porch along SW front
  drawIsoBox(ctx, ax, ay, -0.82, 0.7, -0.68, 0.84, 6, 26, OAK_TIMBER_WARM);
  drawIsoBox(ctx, ax, ay, -0.06, 0.7, 0.08, 0.84, 6, 26, OAK_TIMBER_WARM);
  drawIsoBox(ctx, ax, ay, 0.68, 0.7, 0.82, 0.84, 6, 26, OAK_TIMBER_WARM);

  // Dark-oak weapon rack rails along the back porch wall
  drawIsoBox(ctx, ax, ay, -0.74, 0.22, 0.74, 0.38, 6, 11, OAK_TIMBER_DARK);

  // Iron-banded heavy oak vault door
  poly(
    ctx,
    [
      iso(ax, ay, -0.2, 0.17, 6),
      iso(ax, ay, 0.2, 0.17, 6),
      iso(ax, ay, 0.2, 0.17, 23),
      iso(ax, ay, -0.2, 0.17, 23),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1,
  );
  line(ctx, iso(ax, ay, -0.19, 0.18, 12), iso(ax, ay, 0.19, 0.18, 12), '#52565a', 1.6);
  line(ctx, iso(ax, ay, -0.19, 0.18, 18), iso(ax, ay, 0.19, 0.18, 18), '#52565a', 1.6);

  // Weathered dark slate-iron pitched gable roof overhanging the porch
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.9,
    -0.88,
    0.9,
    0.86,
    28,
    19,
    'u',
    {
      sunSlope: '#606970',
      shadeSlope: '#444b52',
      gableWall: '#8e8067',
      ridgeBeam: '#383838',
      stripeColor: 'rgba(26, 29, 34, 0.48)',
    },
    'shingle',
  );

  // Crossed-swords heraldic shield mounted on the SE gable
  const crest = iso(ax, ay, 0.9, 0.0, 35);
  ctx.fillStyle = '#334d6e';
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(crest.x, crest.y - 5);
  ctx.lineTo(crest.x + 5, crest.y - 2);
  ctx.lineTo(crest.x + 3, crest.y + 4);
  ctx.lineTo(crest.x, crest.y + 6);
  ctx.lineTo(crest.x - 3, crest.y + 4);
  ctx.lineTo(crest.x - 5, crest.y - 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Renders live stocked Bows, Spears, and Swords on the Armoury's open front porch racks
 * proportional to actual castle weapon counts.
 */
export function drawArmouryWeapons(
  ctx: CanvasRenderingContext2D,
  resources: Readonly<Resources>,
  screenX: number,
  screenY: number,
): void {
  const ax = screenX;
  const ay = screenY;

  // 1. Left porch rack: Curved Yew Bows
  const bowCount = Math.min(4, resources.bows);
  for (let i = 0; i < bowCount; i++) {
    const pt = iso(ax, ay, -0.66 + i * 0.12, 0.56, 12);
    ctx.strokeStyle = '#2b1b0e';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - 4, 6, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    ctx.strokeStyle = '#b57b3c';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y - 4, 6, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();

    ctx.strokeStyle = '#dfd6be';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(pt.x + 1, pt.y - 10);
    ctx.lineTo(pt.x + 1, pt.y + 2);
    ctx.stroke();
  }

  // 2. Center porch rack: Upright Ash Spears with steel heads
  const spearCount = Math.min(4, resources.spears);
  for (let i = 0; i < spearCount; i++) {
    const base = iso(ax, ay, -0.12 + i * 0.11, 0.58, 7);
    const tip = iso(ax, ay, -0.08 + i * 0.11, 0.52, 23);
    line(ctx, base, tip, '#322214', 2.4);
    line(ctx, base, tip, '#9a7446', 1.2);
    ctx.fillStyle = '#d3dce2';
    ctx.fillRect(Math.round(tip.x - 1), Math.round(tip.y - 3), 3, 4);
  }

  // 3. Right porch rack: Steel Broadswords with brass hilts
  const swordCount = Math.min(4, resources.swords);
  for (let i = 0; i < swordCount; i++) {
    const hilt = iso(ax, ay, 0.34 + i * 0.11, 0.58, 19);
    const bladeTip = iso(ax, ay, 0.34 + i * 0.11, 0.58, 8);
    line(ctx, hilt, bladeTip, '#23282e', 3);
    line(ctx, hilt, bladeTip, '#d4dde4', 1.6);
    ctx.fillStyle = '#ddb846';
    ctx.fillRect(Math.round(hilt.x - 3), Math.round(hilt.y - 1), 6, 2);
  }
}

// ---------------------------------------------------------------------------
// 16. FLETCHER'S WORKSHOP (2x2)
// ---------------------------------------------------------------------------
function buildFletcherSprite(): SpriteEntry {
  const w = 156;
  const h = 144;
  const ax = 78;
  const ay = 100;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#5e4e38', '#352b1d');

  // Low warm limestone foundation curb
  drawIsoBox(ctx, ax, ay, -0.86, -0.86, 0.74, 0.28, 0, 4, STONE_PLINTH, 'stone');

  // Dark-oak half-timber & warm stucco bowyer cottage matching barracks-art.png
  drawIsoBox(ctx, ax, ay, -0.84, -0.84, 0.72, 0.26, 4, 24, STUCCO_PLASTER, 'plaster');

  // Forest-green painted workshop door & shuttered window
  poly(
    ctx,
    [
      iso(ax, ay, -0.45, 0.27, 4),
      iso(ax, ay, -0.1, 0.27, 4),
      iso(ax, ay, -0.1, 0.27, 18),
      iso(ax, ay, -0.45, 0.27, 18),
    ],
    '#3d5b32',
    OUTLINE_DARK,
    1,
  );
  poly(
    ctx,
    [
      iso(ax, ay, 0.16, 0.27, 10),
      iso(ax, ay, 0.48, 0.27, 10),
      iso(ax, ay, 0.48, 0.27, 18),
      iso(ax, ay, 0.16, 0.27, 18),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1,
  );

  // Weathered medieval terracotta clay-tile roof matching barracks-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.92,
    -0.9,
    0.8,
    0.34,
    23,
    18,
    'u',
    {
      sunSlope: '#964b34',
      shadeSlope: '#7a3926',
      gableWall: '#b5a587',
      ridgeBeam: '#5d2819',
      stripeColor: 'rgba(56, 20, 12, 0.48)',
    },
    'tile',
  );

  // Outdoor weathered oak fletching workbench with scattered wood shavings
  drawIsoBox(ctx, ax, ay, -0.78, 0.46, 0.08, 0.84, 0, 8, OAK_TIMBER_WARM);
  const shavingPts: Array<[number, number, number]> = [
    [-0.55, 0.64, 9],
    [-0.25, 0.72, 9],
    [-0.38, 0.56, 9],
    [-0.6, 0.9, 1],
    [-0.1, 0.9, 1],
  ];
  for (const [u, v, z] of shavingPts) {
    const pt = iso(ax, ay, u, v, z);
    ctx.fillStyle = '#e2c994';
    ctx.fillRect(Math.round(pt.x - 2), Math.round(pt.y - 1), 4, 2);
  }

  // Upright rack of hanging curved yew bow staves on right yard
  drawIsoBox(ctx, ax, ay, 0.26, 0.48, 0.78, 0.78, 0, 5, OAK_TIMBER_DARK);
  for (let i = 0; i < 3; i++) {
    const bp = iso(ax, ay, 0.36 + i * 0.16, 0.62, 13);
    ctx.strokeStyle = '#311f10';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, 7, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#be8240';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, 7, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
  }

  // Barrel brimming with white goose-feather arrows
  const brl = iso(ax, ay, -0.78, 0.38, 7);
  ctx.fillStyle = '#543b24';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 1;
  ctx.fillRect(Math.round(brl.x - 4), Math.round(brl.y - 2), 8, 9);
  ctx.strokeRect(Math.round(brl.x - 4), Math.round(brl.y - 2), 8, 9);
  ctx.fillStyle = '#f2ece0';
  ctx.fillRect(Math.round(brl.x - 3), Math.round(brl.y - 6), 2, 4);
  ctx.fillRect(Math.round(brl.x), Math.round(brl.y - 7), 2, 5);
  ctx.fillRect(Math.round(brl.x + 2), Math.round(brl.y - 5), 2, 3);

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 17. POLETURNER'S WORKSHOP (2x2)
// ---------------------------------------------------------------------------
function buildPoleturnerSprite(): SpriteEntry {
  const w = 156;
  const h = 144;
  const ax = 78;
  const ay = 100;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.94, '#5e4f39', '#352b1d');

  // Low stone plinth + weathered dark-oak timber workshop main structure
  drawIsoBox(ctx, ax, ay, -0.86, -0.86, 0.68, 0.24, 0, 4, STONE_PLINTH, 'stone');
  drawIsoBox(ctx, ax, ay, -0.84, -0.84, 0.66, 0.22, 4, 24, OAK_TIMBER_WARM, 'wood');

  // Doorway
  poly(
    ctx,
    [
      iso(ax, ay, -0.35, 0.23, 4),
      iso(ax, ay, 0.05, 0.23, 4),
      iso(ax, ay, 0.05, 0.23, 18),
      iso(ax, ay, -0.35, 0.23, 18),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1,
  );

  // Steep golden-ochre shaggy thatched roof matching granary-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.92,
    -0.9,
    0.74,
    0.3,
    23,
    18,
    'u',
    {
      sunSlope: '#c7a45e',
      shadeSlope: '#a6823f',
      gableWall: '#6e5034',
      ridgeBeam: '#543b24',
      stripeColor: 'rgba(125, 93, 40, 0.50)',
    },
    'thatch',
  );

  // Outdoor wood-turning pole lathe bench (front left)
  drawIsoBox(ctx, ax, ay, -0.78, 0.44, 0.14, 0.84, 0, 8, OAK_TIMBER_WARM);
  line(ctx, iso(ax, ay, -0.74, 0.64, 11), iso(ax, ay, 0.12, 0.64, 11), '#302011', 3);
  line(ctx, iso(ax, ay, -0.74, 0.64, 11), iso(ax, ay, 0.12, 0.64, 11), '#d6b682', 1.6);

  // Bundle of tall wooden spear shafts with iron tips leaning against the SE eaves
  for (let i = 0; i < 4; i++) {
    const base = iso(ax, ay, 0.42 + i * 0.11, 0.74 - i * 0.08, 1);
    const tip = iso(ax, ay, 0.62 + i * 0.08, 0.22 - i * 0.06, 30);
    line(ctx, base, tip, '#2b1d10', 2.6);
    line(ctx, base, tip, '#b38d58', 1.3);
    ctx.fillStyle = '#ccd5dc';
    ctx.fillRect(Math.round(tip.x - 1), Math.round(tip.y - 3), 3, 4);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 18. BLACKSMITH'S FORGE (2x2) + Live Glowing Hearth Helper
// ---------------------------------------------------------------------------
function buildBlacksmithSprite(): SpriteEntry {
  const w = 160;
  const h = 152;
  const ax = 80;
  const ay = 106;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  drawFootprintBase(ctx, ax, ay, 0.96, '#50473d', '#2b251e');

  // Heavy warm weathered limestone ashlar smithy workshop
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.86,
    -0.86,
    0.58,
    0.22,
    0,
    25,
    { top: '#a39373', left: '#8e8067', right: '#615745', outline: '#383126' },
    'stone',
  );

  // Tall soot-darkened medieval clay-brick forge chimney stack on NW corner
  drawIsoBox(
    ctx,
    ax,
    ay,
    -0.82,
    -0.82,
    -0.28,
    -0.28,
    25,
    49,
    { top: '#4f3a30', left: '#8a4531', right: '#5d2819', outline: '#2e150e' },
    'brick',
  );
  poly(
    ctx,
    [
      iso(ax, ay, -0.74, -0.74, 49),
      iso(ax, ay, -0.36, -0.74, 49),
      iso(ax, ay, -0.36, -0.36, 49),
      iso(ax, ay, -0.74, -0.36, 49),
    ],
    '#1b1715',
  );

  // Weathered medieval clay terracotta roof matching barracks-art.png
  drawIsoGableRoof(
    ctx,
    ax,
    ay,
    -0.9,
    -0.88,
    0.66,
    0.3,
    24,
    15,
    'u',
    {
      sunSlope: '#964b34',
      shadeSlope: '#7a3926',
      gableWall: '#7f725a',
      ridgeBeam: '#5d2819',
      stripeColor: 'rgba(56, 20, 12, 0.50)',
    },
    'tile',
  );

  // Glowing brick & stone hearth arch recessed on SW front wall
  poly(
    ctx,
    [
      iso(ax, ay, -0.58, 0.24, 3),
      iso(ax, ay, -0.1, 0.24, 3),
      iso(ax, ay, -0.1, 0.24, 16),
      iso(ax, ay, -0.34, 0.24, 19),
      iso(ax, ay, -0.58, 0.24, 16),
    ],
    '#2a140d',
    '#4d4236',
    1.2,
  );
  poly(
    ctx,
    [
      iso(ax, ay, -0.52, 0.25, 4),
      iso(ax, ay, -0.16, 0.25, 4),
      iso(ax, ay, -0.2, 0.25, 9),
      iso(ax, ay, -0.48, 0.25, 9),
    ],
    '#c84a18',
  );

  // Weathered oak tree-stump block & forged cast-iron anvil in front courtyard
  drawIsoBox(ctx, ax, ay, -0.24, 0.46, 0.14, 0.78, 0, 7, OAK_TIMBER_WARM);
  drawIsoBox(ctx, ax, ay, -0.2, 0.52, 0.12, 0.72, 7, 13, {
    top: '#6e757c',
    left: '#4c5258',
    right: '#2f3338',
  });
  const hornBase = iso(ax, ay, 0.12, 0.62, 11);
  const hornTip = iso(ax, ay, 0.28, 0.62, 12);
  line(ctx, hornBase, hornTip, '#5c6268', 3);

  // Wooden quenching water tub beside the anvil
  drawIsoBox(ctx, ax, ay, -0.78, 0.52, -0.44, 0.84, 0, 8, {
    top: '#326375',
    left: '#6e5034',
    right: '#543b24',
    outline: '#2b1d10',
  });

  // Finished steel sword rack on right yard
  drawIsoBox(ctx, ax, ay, 0.36, 0.36, 0.82, 0.78, 0, 5, OAK_TIMBER_DARK);
  for (let i = 0; i < 3; i++) {
    const sTop = iso(ax, ay, 0.46 + i * 0.13, 0.56, 17);
    const sBot = iso(ax, ay, 0.46 + i * 0.13, 0.56, 6);
    line(ctx, sTop, sBot, '#22262b', 2.6);
    line(ctx, sTop, sBot, '#d4dde4', 1.4);
    ctx.fillStyle = '#dcb644';
    ctx.fillRect(Math.round(sTop.x - 2), Math.round(sTop.y - 1), 5, 2);
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

/**
 * Renders live flickering hearth firelight & molten orange anvil glow on an active Blacksmith.
 */
export function drawBlacksmithForgeGlow(
  ctx: CanvasRenderingContext2D,
  screenX: number,
  screenY: number,
  animTime: number,
): void {
  const hearth = iso(screenX, screenY, -0.34, 0.28, 9);
  const pulse = 0.78 + 0.22 * Math.sin(animTime * 12.5) * Math.cos(animTime * 5.7);

  ctx.save();
  const grad = ctx.createRadialGradient(hearth.x, hearth.y, 2, hearth.x, hearth.y, 26 * pulse);
  grad.addColorStop(0, 'rgba(255, 224, 112, 0.88)');
  grad.addColorStop(0.42, 'rgba(246, 118, 28, 0.52)');
  grad.addColorStop(1, 'rgba(220, 62, 16, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(hearth.x, hearth.y, 26 * pulse, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fff0a4';
  ctx.fillRect(Math.round(hearth.x - 4), Math.round(hearth.y - 2), 8, 4);

  for (let i = 0; i < 3; i++) {
    const phase = (animTime * 1.6 + i * 0.37) % 1;
    const sx = hearth.x + Math.sin(animTime * 6 + i * 2) * 5;
    const sy = hearth.y - 4 - phase * 20;
    ctx.fillStyle = `rgba(255, 198, 76, ${(1 - phase).toFixed(3)})`;
    ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 19. STONE BARRACKS (3x3) — Warm limestone fallback matching barracks-art.png
// ---------------------------------------------------------------------------
function buildBarracksSprite(): SpriteEntry {
  const w = 224;
  const h = 186;
  const ax = 112;
  const ay = 128;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Packed-earth military parade ground & cobblestone base
  drawFootprintBase(ctx, ax, ay, 1.46, '#6d5e48', '#393024');
  poly(
    ctx,
    [
      iso(ax, ay, -1.32, 0.05, 0.5),
      iso(ax, ay, 1.32, 0.05, 0.5),
      iso(ax, ay, 1.32, 1.32, 0.5),
      iso(ax, ay, -1.32, 1.32, 0.5),
    ],
    '#826f53',
    '#4a3f2f',
    1,
  );

  // Main fortified warm limestone barracks hall spanning rear half of courtyard
  drawIsoBox(ctx, ax, ay, -1.3, -1.32, 1.3, 0.14, 0, 34, STONE_KEEP_BODY, 'stone');
  drawCrenellations(ctx, ax, ay, -1.32, -1.34, 1.32, 0.16, 34, 5, 0.14, 5);

  // Flanking front corner guard bastions
  drawIsoBox(ctx, ax, ay, -1.32, -0.3, -0.82, 0.24, 0, 41, STONE_KEEP_TURRET, 'stone');
  drawCrenellations(ctx, ax, ay, -1.34, -0.32, -0.8, 0.26, 41, 4, 0.12, 2);
  drawIsoBox(ctx, ax, ay, 0.82, -0.3, 1.32, 0.24, 0, 41, STONE_KEEP_TURRET, 'stone');
  drawCrenellations(ctx, ax, ay, 0.8, -0.32, 1.34, 0.26, 41, 4, 0.12, 2);

  // Heavy arched wooden barracks entrance doorway
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, 0.16, 0),
      iso(ax, ay, 0.34, 0.16, 0),
      iso(ax, ay, 0.34, 0.16, 20),
      iso(ax, ay, 0.18, 0.16, 24),
      iso(ax, ay, -0.18, 0.16, 24),
      iso(ax, ay, -0.34, 0.16, 20),
    ],
    '#3b2817',
    OUTLINE_DARK,
    1.2,
  );
  line(ctx, iso(ax, ay, 0, 0.17, 0), iso(ax, ay, 0, 0.17, 24), '#21150c', 1.2);

  // Twin crimson-and-gold royal barracks banners flanking the doorway
  const bannerAnchors: Array<[number, number]> = [
    [-0.58, 0.18],
    [0.58, 0.18],
  ];
  for (const [bu, bv] of bannerAnchors) {
    const pTopL = iso(ax, ay, bu - 0.12, bv, 28);
    const pTopR = iso(ax, ay, bu + 0.12, bv, 28);
    const pBotR = iso(ax, ay, bu + 0.12, bv, 11);
    const pMid = iso(ax, ay, bu, bv, 8);
    const pBotL = iso(ax, ay, bu - 0.12, bv, 11);
    poly(ctx, [pTopL, pTopR, pBotR, pMid, pBotL], '#a12a25', '#d9b44a', 1);
    line(ctx, iso(ax, ay, bu, bv, 25), iso(ax, ay, bu, bv, 13), '#e6c65c', 1.4);
  }

  // Straw archery target with crimson/gold bullseye (front-left courtyard)
  const tgtBase = iso(ax, ay, -0.82, 0.86, 0);
  const tgtCtr = iso(ax, ay, -0.82, 0.86, 13);
  line(ctx, { x: tgtBase.x - 6, y: tgtBase.y + 1 }, tgtCtr, '#543b24', 1.6);
  line(ctx, { x: tgtBase.x + 6, y: tgtBase.y + 1 }, tgtCtr, '#543b24', 1.6);
  ctx.fillStyle = '#d4b464';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(tgtCtr.x, tgtCtr.y, 7.5, 9, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ebe4d4';
  ctx.beginPath();
  ctx.ellipse(tgtCtr.x, tgtCtr.y, 5.2, 6.2, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c42e28';
  ctx.beginPath();
  ctx.ellipse(tgtCtr.x, tgtCtr.y, 3.2, 3.8, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ecc84a';
  ctx.fillRect(Math.round(tgtCtr.x - 1), Math.round(tgtCtr.y - 1), 2, 2);

  // Wooden T-shaped sparring pell dummy (front-center courtyard)
  const dumBase = iso(ax, ay, 0.05, 0.92, 0);
  const dumHead = iso(ax, ay, 0.05, 0.92, 20);
  line(ctx, dumBase, dumHead, '#382514', 4);
  line(ctx, dumBase, dumHead, '#8a663e', 2.2);
  line(
    ctx,
    iso(ax, ay, -0.14, 0.92, 14),
    iso(ax, ay, 0.24, 0.92, 14),
    '#382514',
    3.2,
  );
  line(
    ctx,
    iso(ax, ay, -0.14, 0.92, 14),
    iso(ax, ay, 0.24, 0.92, 14),
    '#9a7446',
    1.8,
  );
  ctx.fillStyle = '#7c848c';
  ctx.strokeStyle = OUTLINE_DARK;
  ctx.lineWidth = 0.8;
  ctx.fillRect(Math.round(dumHead.x - 3), Math.round(dumHead.y - 4), 6, 5);
  ctx.strokeRect(Math.round(dumHead.x - 3), Math.round(dumHead.y - 4), 6, 5);

  // Heraldic shield wall rack (front-right courtyard)
  drawIsoBox(ctx, ax, ay, 0.56, 0.72, 1.16, 1.02, 0, 5, OAK_TIMBER_DARK);
  const shieldColors = ['#9c2c27', '#2f5482', '#9c2c27'];
  for (let i = 0; i < 3; i++) {
    const sc = iso(ax, ay, 0.68 + i * 0.18, 0.88, 12);
    ctx.fillStyle = shieldColors[i];
    ctx.strokeStyle = '#e0bc52';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sc.x - 4, sc.y - 5);
    ctx.lineTo(sc.x + 4, sc.y - 5);
    ctx.lineTo(sc.x + 4, sc.y + 1);
    ctx.lineTo(sc.x, sc.y + 5);
    ctx.lineTo(sc.x - 4, sc.y + 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 24. KILL PIT / SPIKE TRAP (1x1) — Castle Defense Trap
// ---------------------------------------------------------------------------
function buildKillPitSprite(): SpriteEntry {
  const w = 96;
  const h = 110;
  const ax = 48;
  const ay = 82;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Dark packed-earth & soft feathered AO shadow pad
  drawFootprintBase(ctx, ax, ay, 0.46, '#4b3b2a', '#241a10');

  const timberRim: BoxColors = OAK_TIMBER_DARK;

  // Back rough-hewn timber pit curbing (NW & NE rims)
  drawIsoBox(ctx, ax, ay, -0.41, -0.41, 0.41, -0.32, 0, 2.5, timberRim, 'wood');
  drawIsoBox(ctx, ax, ay, -0.41, -0.32, -0.32, 0.41, 0, 2.5, timberRim, 'wood');

  // Sunken dark-earth killing pit interior
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, -0.34, 0.4),
      iso(ax, ay, 0.34, -0.34, 0.4),
      iso(ax, ay, 0.34, 0.34, 0.4),
      iso(ax, ay, -0.34, 0.34, 0.4),
    ],
    '#1c130c',
    '#120c07',
    1,
  );

  // Inner sunken earthen wall shading (NW & NE inner faces)
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, -0.34, 2.2),
      iso(ax, ay, 0.34, -0.34, 2.2),
      iso(ax, ay, 0.3, -0.3, 0.2),
      iso(ax, ay, -0.3, -0.3, 0.2),
    ],
    '#2c1f14',
  );
  poly(
    ctx,
    [
      iso(ax, ay, -0.34, -0.34, 2.2),
      iso(ax, ay, -0.34, 0.34, 2.2),
      iso(ax, ay, -0.3, 0.3, 0.2),
      iso(ax, ay, -0.3, -0.3, 0.2),
    ],
    '#23180f',
  );

  // Deep shadow floor of the pit
  poly(
    ctx,
    [
      iso(ax, ay, -0.26, -0.26, 0.2),
      iso(ax, ay, 0.28, -0.26, 0.2),
      iso(ax, ay, 0.28, 0.28, 0.2),
      iso(ax, ay, -0.26, 0.28, 0.2),
    ],
    '#120b06',
  );

  // Angled sharp iron-tipped oak stakes bristling out of the pit (sorted back-to-front)
  const stakes: ReadonlyArray<{ u: number; v: number; leanX: number; height: number }> = [
    { u: -0.18, v: -0.18, leanX: -2, height: 11 },
    { u: 0.04, v: -0.2, leanX: 1, height: 12 },
    { u: 0.2, v: -0.14, leanX: 2.5, height: 10 },
    { u: -0.2, v: 0.04, leanX: -2.5, height: 11.5 },
    { u: 0.0, v: 0.0, leanX: 0.5, height: 13.5 },
    { u: 0.19, v: 0.05, leanX: 2, height: 11 },
    { u: -0.14, v: 0.2, leanX: -1.5, height: 10.5 },
    { u: 0.08, v: 0.21, leanX: 1.5, height: 11.5 },
  ];

  for (const s of stakes) {
    const base = iso(ax, ay, s.u, s.v, 0.5);
    const tip = { x: base.x + s.leanX, y: base.y - s.height };
    const mid = {
      x: base.x + s.leanX * 0.65,
      y: base.y - s.height * 0.65,
    };

    // Dark outline casing for oak stake
    line(ctx, base, tip, '#1a120b', 3.8);
    // Tapered oak shaft
    line(ctx, base, mid, '#6e5034', 2.4);
    line(ctx, { x: base.x + 0.5, y: base.y }, { x: mid.x + 0.5, y: mid.y }, '#8b6844', 1);

    // Sharp forged iron spike tip
    poly(
      ctx,
      [
        { x: mid.x - 1.5, y: mid.y + 0.5 },
        tip,
        { x: mid.x + 1.5, y: mid.y + 0.5 },
      ],
      '#b8c4cf',
      '#1e242b',
      0.8,
    );
    // Gleaming steel edge highlight
    line(ctx, { x: mid.x - 0.3, y: mid.y }, tip, '#eef5fc', 0.9);
  }

  // Front rough timber curbing (SW & SE rims) framing the pit
  drawIsoBox(ctx, ax, ay, -0.32, 0.32, 0.41, 0.41, 0, 2.5, timberRim, 'wood');
  drawIsoBox(ctx, ax, ay, 0.32, -0.32, 0.41, 0.32, 0, 2.5, timberRim, 'wood');

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// 25. FIRE BRAZIER (1x1) — Wrought-Iron Tripod Cauldron with Glowing Coals
// ---------------------------------------------------------------------------
function buildBrazierSprite(): SpriteEntry {
  const w = 96;
  const h = 110;
  const ax = 48;
  const ay = 82;
  const [canvas, ctx] = createSpriteCanvas(w, h);

  // Scorched cobblestone & ash hearth pad
  drawFootprintBase(ctx, ax, ay, 0.42, '#5e5548', '#2a241d');

  // Subtle dark-iron ash shadow under tripod
  poly(
    ctx,
    [
      iso(ax, ay, -0.22, -0.22, 0.4),
      iso(ax, ay, 0.22, -0.22, 0.4),
      iso(ax, ay, 0.22, 0.22, 0.4),
      iso(ax, ay, -0.22, 0.22, 0.4),
    ],
    'rgba(18, 14, 10, 0.55)',
  );

  // Three splayed wrought-iron tripod legs converging up to the cauldron base
  const feet: ReadonlyArray<[number, number]> = [
    [0.0, -0.24],
    [-0.22, 0.16],
    [0.22, 0.16],
  ];
  const hub = iso(ax, ay, 0, 0, 11);
  for (const [fu, fv] of feet) {
    const foot = iso(ax, ay, fu, fv, 0.8);
    line(ctx, foot, hub, '#191b1f', 4.2);
    line(ctx, foot, hub, '#3c414a', 2.2);
    // Iron foot pad
    ctx.fillStyle = '#25282e';
    ctx.fillRect(Math.round(foot.x - 2), Math.round(foot.y - 1), 4, 2);
  }

  // Wrought-iron cross brace ring at mid-height
  const ringPts = [
    iso(ax, ay, 0, -0.14, 6),
    iso(ax, ay, 0.14, 0, 6),
    iso(ax, ay, 0, 0.14, 6),
    iso(ax, ay, -0.14, 0, 6),
  ];
  poly(ctx, ringPts, 'rgba(0,0,0,0)', '#2d3138', 1.8);

  // Lower cauldron bowl & riveted iron base
  const bowlBase = iso(ax, ay, 0, 0, 11);
  ctx.fillStyle = '#262930';
  ctx.strokeStyle = '#14161a';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(bowlBase.x, bowlBase.y - 2, 11, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Glowing red-orange coal & ember bed inside the basket
  const coalCenter = iso(ax, ay, 0, 0, 15.5);
  ctx.fillStyle = '#6e1408';
  ctx.beginPath();
  ctx.ellipse(coalCenter.x, coalCenter.y, 11.5, 6.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#c4330e';
  ctx.beginPath();
  ctx.ellipse(coalCenter.x, coalCenter.y - 0.5, 9.2, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f26b1d';
  ctx.beginPath();
  ctx.ellipse(coalCenter.x - 1, coalCenter.y - 1, 6.5, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffb538';
  ctx.beginPath();
  ctx.ellipse(coalCenter.x, coalCenter.y - 1.2, 3.6, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wrought-iron basket cage vertical ribs & upper rim
  const rimY = coalCenter.y - 3.5;
  const botY = bowlBase.y - 1;
  const ribOffsets = [-10, -5, 0, 5, 10];
  for (const rx of ribOffsets) {
    line(
      ctx,
      { x: bowlBase.x + rx * 0.8, y: botY },
      { x: coalCenter.x + rx * 1.05, y: rimY + (rx === 0 ? 4 : 2) },
      '#22252b',
      2,
    );
    line(
      ctx,
      { x: bowlBase.x + rx * 0.8, y: botY },
      { x: coalCenter.x + rx * 1.05, y: rimY + (rx === 0 ? 4 : 2) },
      '#4f5661',
      0.8,
    );
  }

  // Upper wrought-iron basket rim
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.ellipse(coalCenter.x, rimY + 2, 12, 6.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#535a66';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(coalCenter.x, rimY + 2, 12, 6.2, 0, 0, Math.PI * 2);
  ctx.stroke();

  return { canvas, anchorX: ax, anchorY: ay };
}

// ---------------------------------------------------------------------------
// Building Sprite Cache / Atlas
// ---------------------------------------------------------------------------
export class BuildingSpriteAtlas {
  private readonly staticSprites: Partial<Record<BuildingType, SpriteEntry>> = {};
  private readonly gatehouseSprites: Record<BuildingOrientation, SpriteEntry>;
  private readonly stairsSprites: Record<BuildingOrientation, SpriteEntry>;
  private readonly orchardStages: SpriteEntry[] = [];
  private readonly wheatStages: SpriteEntry[] = [];

  constructor() {
    this.staticSprites.keep = buildKeepSprite();
    loadKeepArtwork(this.staticSprites.keep, keepArtUrl);
    this.staticSprites.stockpile = buildStockpileSprite();
    this.staticSprites.granary = buildGranarySprite();
    loadGranaryArtwork(this.staticSprites.granary, granaryArtUrl);
    this.staticSprites.hovel = buildHovelSprite();
    loadSpriteArtwork(this.staticSprites.hovel, hovelArtUrl, 134, 124, 13, 16);
    this.staticSprites.woodcutter = buildWoodcutterSprite();
    loadSpriteArtwork(this.staticSprites.woodcutter, woodcutterArtUrl, 134, 125, 13, 15);
    this.staticSprites.quarry = buildQuarrySprite();
    this.staticSprites.mill = buildWindmillSprite();
    loadSpriteArtwork(this.staticSprites.mill, windmillArtUrl, 134, 136, 13, 4);
    this.staticSprites.bakery = buildBakerySprite();
    loadSpriteArtwork(this.staticSprites.bakery, bakeryArtUrl, 134, 132, 13, 8);
    this.staticSprites.flower_garden = buildFlowerGardenSprite();
    this.staticSprites.gallows = buildGallowsSprite();
    this.staticSprites.kill_pit = buildKillPitSprite();
    this.staticSprites.brazier = buildBrazierSprite();
    this.staticSprites.stone_wall = buildStoneWallSprite();

    this.stairsSprites = {
      ew: buildStoneStairsSprite('ew'),
      ns: buildStoneStairsSprite('ns'),
    };
    this.gatehouseSprites = {
      ew: buildGatehouseSprite('ew'),
      ns: buildGatehouseSprite('ns'),
    };
    loadSpriteArtwork(this.gatehouseSprites.ew, gatehouseEwArtUrl, 134, 148, 21, 8);
    loadSpriteArtwork(this.gatehouseSprites.ns, gatehouseNsArtUrl, 134, 148, 21, 8);
    this.staticSprites.stone_stairs = this.stairsSprites.ew;
    this.staticSprites.gatehouse = this.gatehouseSprites.ew;

    this.staticSprites.square_tower = buildSquareTowerSprite();
    loadSpriteArtwork(this.staticSprites.square_tower, squareTowerArtUrl, 134, 162, 23, 4);
    this.staticSprites.great_tower = buildGreatTowerSprite();
    loadSpriteArtwork(this.staticSprites.great_tower, greatTowerArtUrl, 192, 228, 24, 8);
    this.staticSprites.hunter_post = buildHunterPostSprite();
    loadSpriteArtwork(this.staticSprites.hunter_post, hunterPostArtUrl, 134, 132, 15, 8);
    this.staticSprites.armoury = buildArmourySprite();
    this.staticSprites.fletcher = buildFletcherSprite();
    this.staticSprites.poleturner = buildPoleturnerSprite();
    this.staticSprites.blacksmith = buildBlacksmithSprite();
    this.staticSprites.barracks = buildBarracksSprite();
    loadBarracksArtwork(this.staticSprites.barracks, barracksArtUrl);

    for (let s = 0; s < 4; s++) {
      this.orchardStages.push(buildAppleOrchardSprite(s));
      this.wheatStages.push(buildWheatFarmSprite(s));
    }
  }

  public getBuildingSprite(
    type: BuildingType,
    growthStage = 0,
    orientation: BuildingOrientation = 'ew',
  ): SpriteEntry {
    const stage = Math.max(0, Math.min(3, Math.floor(growthStage)));
    if (type === 'apple_orchard') {
      return this.orchardStages[stage];
    }
    if (type === 'wheat_farm') {
      return this.wheatStages[stage];
    }
    if (type === 'gatehouse') {
      return this.gatehouseSprites[orientation] ?? this.gatehouseSprites.ew;
    }
    if (type === 'stone_stairs') {
      return this.stairsSprites[orientation] ?? this.stairsSprites.ew;
    }
    const entry = this.staticSprites[type];
    if (!entry) {
      throw new Error(`Missing building sprite for type: ${type}`);
    }
    return entry;
  }

  public get(
    type: BuildingType,
    growthStage = 0,
    orientation: BuildingOrientation = 'ew',
  ): SpriteEntry {
    return this.getBuildingSprite(type, growthStage, orientation);
  }
}
