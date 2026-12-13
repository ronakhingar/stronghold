import { ELEVATION_STEP, TILE_HEIGHT, TILE_WIDTH } from '../sim/iso';
import type { TerrainType } from '../sim/types';

export interface SpriteEntry {
  canvas: HTMLCanvasElement;
  anchorX: number;
  anchorY: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function mixRgb(a: RGB, b: RGB, t: number): RGB {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function shadeRgb(c: RGB, factor: number): RGB {
  return {
    r: clampByte(c.r * factor),
    g: clampByte(c.g * factor),
    b: clampByte(c.b * factor),
  };
}

/** Deterministic integer hash in [0, 1) for crisp pixel-level dithering. */
function pixelHash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D context for offscreen sprite');
  }
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

function setPixel(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  color: RGB,
  alpha = 255,
): void {
  const ix = x | 0;
  const iy = y | 0;
  if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
  const idx = (iy * width + ix) * 4;
  data[idx] = clampByte(color.r);
  data[idx + 1] = clampByte(color.g);
  data[idx + 2] = clampByte(color.b);
  data[idx + 3] = clampByte(alpha);
}

/**
 * Tests whether pixel (px, py) lies inside the 64x32 isometric tile diamond.
 * Slightly expanded by 0.015 so neighboring tiles interlock with zero hairline gaps.
 */
function insideDiamond(px: number, py: number): boolean {
  const dx = Math.abs(px + 0.5 - TILE_WIDTH * 0.5) / (TILE_WIDTH * 0.5);
  const dy = Math.abs(py + 0.5 - TILE_HEIGHT * 0.5) / (TILE_HEIGHT * 0.5);
  return dx + dy <= 1.02;
}

function buildTerrainDiamond(
  terrain: TerrainType,
  variant: number,
  waterFrame = 0,
): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(TILE_WIDTH, TILE_HEIGHT);
  const img = ctx.createImageData(TILE_WIDTH, TILE_HEIGHT);
  const data = img.data;
  const seed = variant * 997 + terrain.charCodeAt(0) * 131 + terrain.charCodeAt(1) * 17;

  // Harmonized medieval olive-meadow, warm limestone, and woodland river palettes
  // calibrated directly to oak-tree.png, keep-art.png, granary-art.png, and barracks-art.png.
  const grassMid = hexToRgb('#5f783b');
  const grassShade = hexToRgb('#566f35');
  const grassSun = hexToRgb('#688241');
  const grassDeep = hexToRgb('#4d642e');
  const grassBlade = hexToRgb('#7d964b');
  const meadowStraw = hexToRgb('#968b56');
  const cloverBloom = hexToRgb('#e6e2c4');
  const buttercup = hexToRgb('#e6cc68');

  const fertileMid = hexToRgb('#4f662d');
  const fertileDeep = hexToRgb('#445926');
  const fertileLush = hexToRgb('#637d39');
  const fertileLoam = hexToRgb('#4e432b');

  const forestA = hexToRgb('#485d2b');
  const forestB = hexToRgb('#3b4e23');
  const forestMoss = hexToRgb('#596d32');
  const needle = hexToRgb('#614d30');

  const stoneA = hexToRgb('#9d8f74');
  const stoneB = hexToRgb('#847760');
  const stoneLight = hexToRgb('#b3a382');
  const stoneCrack = hexToRgb('#524939');
  const stoneMoss = hexToRgb('#636c3e');

  const sandA = hexToRgb('#a38f67');
  const sandB = hexToRgb('#8b7854');
  const sandLight = hexToRgb('#b8a47a');
  const pebble = hexToRgb('#6b5d44');
  const bankMoss = hexToRgb('#616c3a');

  const waterDeep = hexToRgb('#244c5c');
  const waterMid = hexToRgb('#326375');
  const waterLight = hexToRgb('#477e8f');
  const waterCrest = hexToRgb('#6198a8');
  const waterGlint = hexToRgb('#9ac9d6');

  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      if (!insideDiamond(x, y)) continue;

      const dx = Math.abs(x + 0.5 - TILE_WIDTH * 0.5) / (TILE_WIDTH * 0.5);
      const dy = Math.abs(y + 0.5 - TILE_HEIGHT * 0.5) / (TILE_HEIGHT * 0.5);
      const diamondDist = dx + dy; // 0 at center, ~1 at border
      // Soft edge blending keeps borders consistent across neighboring diamonds,
      // eliminating repetitive tile-grid / checkerboard artifacts across wide plains.
      const edgeBlend = Math.max(0, Math.min(1, (diamondDist - 0.68) / 0.34));

      const n1 = pixelHash(x, y, seed);
      const n2 = pixelHash(x >> 1, y >> 1, seed + 53);
      const n3 = pixelHash(x >> 2, y >> 2, seed + 191);
      // Multi-scale organic patches give the valley a soft, painted meadow variation.
      const macroWave =
        0.5 +
        0.26 *
          Math.sin(x * 0.13 + variant * 2.1) *
          Math.cos(y * 0.21 - variant * 1.6) +
        0.16 * Math.sin((x + y * 1.4) * 0.11 + variant * 0.9);
      const meadowT = Math.max(0, Math.min(1, macroWave * 0.65 + n3 * 0.23 + n2 * 0.12));

      let col: RGB;

      switch (terrain) {
        case 'grass': {
          // Base blends seamlessly between olive-meadow tones, converging gently toward
          // grassMid/grassShade near diamond borders so adjacent tiles never form a harsh grid.
          const interior =
            meadowT > 0.55
              ? mixRgb(grassMid, grassSun, (meadowT - 0.55) / 0.45)
              : mixRgb(grassDeep, grassShade, meadowT / 0.55);
          const edgeAnchor = mixRgb(grassShade, grassMid, 0.52 + (n2 - 0.5) * 0.24);
          col = mixRgb(interior, edgeAnchor, edgeBlend * 0.68);

          // Fine organic grass-blade micro-dither
          if (n1 > 0.87) {
            col = mixRgb(col, grassBlade, 0.34 * (1 - edgeBlend * 0.45));
          } else if (n1 < 0.11) {
            col = shadeRgb(col, 0.92);
          }

          // Occasional dry meadow straw & sparse tiny sunlit clover / buttercup highlights
          if (edgeBlend < 0.55) {
            if (n1 > 0.9945 && (variant === 0 || variant === 3)) {
              col = mixRgb(col, buttercup, 0.72);
            } else if (n1 > 0.9905 && variant === 1) {
              col = mixRgb(col, cloverBloom, 0.65);
            } else if (n1 > 0.968 && variant !== 2) {
              col = mixRgb(col, meadowStraw, 0.48);
            }
          }
          break;
        }

        case 'fertile': {
          const patch =
            0.5 +
            0.24 *
              Math.sin(x * 0.15 + variant * 1.9) *
              Math.cos(y * 0.23 - variant * 1.3);
          const interior = mixRgb(fertileDeep, fertileMid, patch * 0.65 + n3 * 0.22 + n2 * 0.13);
          const edgeAnchor = mixRgb(fertileDeep, fertileMid, 0.55 + (n2 - 0.5) * 0.2);
          col = mixRgb(interior, edgeAnchor, edgeBlend * 0.65);
          if (n1 > 0.84) {
            col = mixRgb(col, fertileLush, 0.34);
          } else if (n1 < 0.12) {
            col = mixRgb(col, fertileLoam, 0.42);
          }
          break;
        }

        case 'forest': {
          const interior = mixRgb(forestB, forestA, n3 * 0.55 + n2 * 0.45);
          col = mixRgb(interior, forestB, edgeBlend * 0.35);
          if (n1 > 0.85) {
            col = mixRgb(col, needle, 0.54);
          } else if (n1 > 0.72 && n3 > 0.55) {
            col = mixRgb(col, forestMoss, 0.42);
          } else if (n1 < 0.18) {
            col = shadeRgb(col, 0.86);
          }
          break;
        }

        case 'stone': {
          col = mixRgb(stoneB, stoneA, n3 * 0.58 + n2 * 0.42);
          const crackWave = Math.sin((x + variant * 7) * 0.26 + (y - variant * 3) * 0.44);
          if (Math.abs(crackWave) < 0.09 && n2 > 0.34) {
            col = stoneCrack;
          } else if (n1 > 0.82) {
            col = mixRgb(col, stoneLight, 0.55);
          } else if (n1 < 0.12 && n3 > 0.52) {
            col = mixRgb(col, stoneMoss, 0.58);
          } else if (n1 < 0.18) {
            col = shadeRgb(col, 0.86);
          }
          break;
        }

        case 'sand': {
          const interior = mixRgb(sandB, sandA, n3 * 0.55 + n2 * 0.45);
          col = mixRgb(interior, sandA, edgeBlend * 0.35);
          if (n1 > 0.84) {
            col = mixRgb(col, sandLight, 0.5);
          } else if (n1 < 0.12) {
            col = mixRgb(col, pebble, 0.65);
          } else if (edgeBlend > 0.45 && n1 > 0.72 && n3 > 0.6) {
            // Subtle damp mossy riverbank transition specks near tile edges
            col = mixRgb(col, bankMoss, 0.42);
          }
          break;
        }

        case 'water': {
          // Deep woodland river teal-blue gradient with soft animated sunlit water ripples
          const driftX = (x + waterFrame * 4 + variant * 5) % TILE_WIDTH;
          const waveA = Math.sin(driftX * 0.22 + y * 0.48 + variant * 1.4);
          const waveB = Math.cos((driftX - y * 1.25) * 0.19 - waterFrame * (Math.PI * 0.5));
          const current = Math.sin((x * 0.12 + y * 0.35) + waterFrame * (Math.PI * 0.5)) * 0.25;
          const waveVal = waveA * 0.48 + waveB * 0.37 + current;

          const baseMix = Math.max(0, Math.min(1, 0.48 + waveVal * 0.42));
          col =
            baseMix < 0.5
              ? mixRgb(waterDeep, waterMid, baseMix * 2)
              : mixRgb(waterMid, waterLight, (baseMix - 0.5) * 2);

          if (waveVal > 0.48) {
            col = mixRgb(col, waterCrest, 0.46);
          }
          // Soft animated sunlit water shimmer ripples
          const shimmerCheck = pixelHash(driftX >> 1, y, seed + 313);
          if (waveVal > 0.62 && shimmerCheck > 0.66) {
            col = mixRgb(col, waterGlint, 0.72);
          } else if (waveVal < -0.52) {
            col = mixRgb(col, waterDeep, 0.45);
          }
          break;
        }
      }

      // Very gentle interior micro-shading (attenuated to 0 at diamond edges to prevent grid seams)
      const interiorSun = ((0.5 - x / TILE_WIDTH) * 0.03 + (0.5 - y / TILE_HEIGHT) * 0.03) * (1 - edgeBlend);
      setPixel(data, TILE_WIDTH, TILE_HEIGHT, x, y, shadeRgb(col, 1 + interiorSun), 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Builds a pre-rendered pixel-textured beveled cliff skirt for SW (left) or SE (right) face.
 * Canvas dimensions: 32 x (16 + dropHeight + 2).
 * Harmonized with keep-art.png's mossy weathered sandstone & lush meadow grass overhang lip.
 */
function buildCliffSkirt(
  side: 'sw' | 'se',
  dropSteps: number,
  rockTheme: boolean,
): HTMLCanvasElement {
  const halfW = TILE_WIDTH / 2; // 32
  const halfH = TILE_HEIGHT / 2; // 16
  const dropPx = dropSteps * ELEVATION_STEP;
  const height = halfH + dropPx + 2;
  const [canvas, ctx] = createCanvas(halfW, height);
  const img = ctx.createImageData(halfW, height);
  const data = img.data;

  const isSunlit = side === 'sw';
  const seed = (isSunlit ? 401 : 809) + dropSteps * 37 + (rockTheme ? 1009 : 0);

  const lipColor = rockTheme
    ? hexToRgb(isSunlit ? '#b3a382' : '#7f725a')
    : hexToRgb(isSunlit ? '#5f783b' : '#445928');
  const lipHi = rockTheme
    ? hexToRgb(isSunlit ? '#c4b595' : '#8e8067')
    : hexToRgb(isSunlit ? '#6e8844' : '#506730');
  const topsoilA = hexToRgb(isSunlit ? '#634d35' : '#423322');
  const topsoilB = hexToRgb(isSunlit ? '#4f3d29' : '#33271a');
  const strataA = rockTheme
    ? hexToRgb(isSunlit ? '#9d8f74' : '#706550')
    : hexToRgb(isSunlit ? '#92836a' : '#655a47');
  const strataB = rockTheme
    ? hexToRgb(isSunlit ? '#7f725a' : '#524939')
    : hexToRgb(isSunlit ? '#786b55' : '#4f4637');
  const strataLight = rockTheme
    ? hexToRgb(isSunlit ? '#b8a888' : '#857860')
    : hexToRgb(isSunlit ? '#a8997d' : '#786b56');
  const crevice = hexToRgb('#383126');
  const moss = hexToRgb(isSunlit ? '#636c3e' : '#4a532d');

  for (let x = 0; x < halfW; x++) {
    // Top edge slopes down toward center for SW face, and up away from center for SE face.
    const topY = side === 'sw' ? (x / halfW) * halfH : ((halfW - 1 - x) / halfW) * halfH;
    const yStart = Math.floor(topY);
    const yEnd = Math.ceil(topY + dropPx);
    // Natural jagged grass-tuft overhang along top rim
    const lipDepth = rockTheme
      ? 2.2 + pixelHash(x, 1, seed) * 0.9
      : 2.4 + pixelHash(x >> 1, 3, seed) * 1.7 + (pixelHash(x, 7, seed) > 0.65 ? 0.9 : 0);

    for (let y = yStart; y <= yEnd; y++) {
      const depth = y - topY;
      const n1 = pixelHash(x, y, seed);
      const n2 = pixelHash(x >> 1, y >> 1, seed + 71);

      let col: RGB;
      if (depth < lipDepth) {
        // Natural overhanging grass turf or chiseled sandstone ledge lip
        col = depth < 1.2 && n1 > 0.45 ? lipHi : shadeRgb(lipColor, 0.92 + n1 * 0.14);
        if (depth > lipDepth - 0.85) {
          col = shadeRgb(col, 0.82); // tiny shadow tucked right under grass overhang
        }
      } else if (!rockTheme && depth < lipDepth + 2.6) {
        // Rich dark-brown earthy topsoil transition band beneath turf overhang
        col = mixRgb(topsoilB, topsoilA, n2 * 0.65 + n1 * 0.35);
      } else {
        // Stratified mossy weathered sandstone rock strata matching keep-art.png
        const band = Math.sin(depth * 0.78 + x * 0.13 + n2 * 1.45);
        col = mixRgb(strataB, strataA, 0.5 + band * 0.42);
        // Horizontal sedimentary bedding fissures
        if (Math.abs(band) < 0.11 && n2 > 0.42) {
          col = mixRgb(col, crevice, 0.68);
        } else if (n1 > 0.84) {
          col = mixRgb(col, strataLight, 0.52);
        } else if (n1 < 0.15) {
          col = shadeRgb(col, 0.8);
        }
        // Subtle olive moss clinging to damp rock crevices
        if (n2 > 0.72 && n1 > 0.52 && depth > lipDepth + 1.5 && depth < dropPx - 1.5) {
          col = mixRgb(col, moss, 0.56);
        }
        // Ground contact ambient occlusion along cliff toe
        if (depth > dropPx - 2.4) {
          col = shadeRgb(col, 0.78);
        }
      }

      setPixel(data, halfW, height, x, y, col, 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Helper: paints a shaded, dithered pixel-art foliage blob into an ImageData buffer.
 */
function paintFoliageCluster(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  palette: { hi: RGB; mid: RGB; lo: RGB; deep: RGB },
  seed: number,
): void {
  const minX = Math.max(0, Math.floor(cx - rx - 1));
  const maxX = Math.min(w - 1, Math.ceil(cx + rx + 1));
  const minY = Math.max(0, Math.floor(cy - ry - 1));
  const maxY = Math.min(h - 1, Math.ceil(cy + ry + 1));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const dist = dx * dx + dy * dy;
      const edgeNoise = (pixelHash(x, y, seed) - 0.5) * 0.34;
      if (dist + edgeNoise > 1.0) continue;

      // Top-left sunlight directional shading
      const light = -dx * 0.55 - dy * 0.65 + (pixelHash(x, y, seed + 19) - 0.5) * 0.45;
      let col: RGB;
      if (light > 0.42) {
        col = palette.hi;
      } else if (light > -0.05) {
        col = palette.mid;
      } else if (light > -0.45) {
        col = palette.lo;
      } else {
        col = palette.deep;
      }

      setPixel(data, w, h, x, y, col, 255);
    }
  }
}

/**
 * Builds 4 Stronghold-style pixel-shaded tree sprites (2 European Oaks, 2 woodland Pines).
 * Pines are warmly shaded to sit seamlessly beside the painted oak-tree.png artwork.
 */
function buildTreeSprite(variant: number): SpriteEntry {
  const w = 64;
  const h = 76;
  const anchorX = 32;
  const anchorY = 64;
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const seed = 1337 + variant * 409;

  // Soft feathered oval woodland contact shadow grounds each tree organically
  for (let y = 57; y <= 71; y++) {
    for (let x = 8; x <= 56; x++) {
      const d = ((x - 33) / 22.5) ** 2 + ((y - 64) / 6.2) ** 2;
      if (d < 1) {
        const falloff = (1 - d) * (1 - d);
        setPixel(data, w, h, x, y, { r: 22, g: 28, b: 14 }, Math.round(falloff * 78));
      }
    }
  }

  const barkSun = hexToRgb('#7c5337');
  const barkMid = hexToRgb('#5c3b25');
  const barkDark = hexToRgb('#3a2415');
  const rootMoss = hexToRgb('#5d6c34');

  const isPine = variant >= 2;

  if (!isPine) {
    // Broad gnarled European Oak fallback matching oak-tree.png golden-olive canopy
    const oakPalette =
      variant === 0
        ? {
            hi: hexToRgb('#9aa33e'),
            mid: hexToRgb('#6a7d30'),
            lo: hexToRgb('#425420'),
            deep: hexToRgb('#243212'),
          }
        : {
            hi: hexToRgb('#a4a842'),
            mid: hexToRgb('#728432'),
            lo: hexToRgb('#475821'),
            deep: hexToRgb('#283614'),
          };

    // Furrowed oak trunk & roots
    for (let y = 40; y <= 65; y++) {
      const flare = y > 59 ? (y - 59) * 0.75 : 0;
      const lean = Math.sin((y - 40) * 0.12 + variant) * 1.2;
      const halfThick = 2.6 + flare;
      for (let x = Math.floor(32 + lean - halfThick); x <= Math.ceil(32 + lean + halfThick); x++) {
        const rel = x - (32 + lean);
        const grain = pixelHash(x, y, seed + 11);
        let col = rel < -0.6 ? barkSun : rel < 1.2 ? barkMid : barkDark;
        if (grain < 0.22) col = barkDark;
        if (y > 61 && grain > 0.74) col = mixRgb(col, rootMoss, 0.55);
        setPixel(data, w, h, x, y, col, 255);
      }
    }

    const clusters =
      variant === 0
        ? [
            { cx: 23, cy: 39, rx: 11, ry: 9 },
            { cx: 41, cy: 40, rx: 11, ry: 8.5 },
            { cx: 32, cy: 42, rx: 13, ry: 9 },
            { cx: 25, cy: 30, rx: 11, ry: 9.5 },
            { cx: 39, cy: 31, rx: 11, ry: 9 },
            { cx: 32, cy: 23, rx: 11.5, ry: 9.5 },
          ]
        : [
            { cx: 22, cy: 38, rx: 10.5, ry: 8.5 },
            { cx: 42, cy: 38, rx: 10, ry: 8.5 },
            { cx: 32, cy: 41, rx: 12, ry: 9 },
            { cx: 27, cy: 28, rx: 12, ry: 9.5 },
            { cx: 38, cy: 29, rx: 10.5, ry: 9 },
            { cx: 31, cy: 20, rx: 10.5, ry: 8.5 },
          ];

    clusters.forEach((c, idx) => {
      paintFoliageCluster(data, w, h, c.cx, c.cy, c.rx, c.ry, oakPalette, seed + idx * 83);
    });

    for (let i = 0; i < 95; i++) {
      const x = 12 + Math.floor(pixelHash(i, 4, seed) * 40);
      const y = 14 + Math.floor(pixelHash(i, 9, seed + 1) * 34);
      const index = (y * w + x) * 4;
      if (data[index + 3] === 0) continue;
      const light = pixelHash(i, 3, seed + 2);
      if (light > 0.45) {
        setPixel(data, w, h, x, y, light > 0.85 ? oakPalette.hi : oakPalette.mid);
        if (x + 1 < w && data[index + 7] !== 0) setPixel(data, w, h, x + 1, y, oakPalette.hi);
      }
    }
  } else {
    // Tall layered woodland Pine / Spruce harmonized with oak-tree.png's warm sunlit greens
    const pinePalette =
      variant === 2
        ? {
            sunTip: hexToRgb('#879944'),
            hi: hexToRgb('#677d37'),
            mid: hexToRgb('#47602a'),
            lo: hexToRgb('#2d421d'),
            deep: hexToRgb('#192710'),
          }
        : {
            sunTip: hexToRgb('#7d9242'),
            hi: hexToRgb('#5c7436'),
            mid: hexToRgb('#3f5728'),
            lo: hexToRgb('#283c1b'),
            deep: hexToRgb('#162410'),
          };

    // Textured reddish-brown furrowed pine trunk with flared mossy root collar
    for (let y = 44; y <= 65; y++) {
      const flare = y > 60 ? (y - 60) * 0.65 : 0;
      const halfThick = 2.3 + flare;
      for (let x = Math.floor(32 - halfThick); x <= Math.ceil(32 + halfThick); x++) {
        const rel = x - 32;
        const barkGrain = pixelHash(x, y, seed + 31);
        let col = rel < -0.5 ? barkSun : rel < 0.9 ? barkMid : barkDark;
        if (barkGrain < 0.25) col = barkDark;
        else if (barkGrain > 0.84 && rel < 0.4) col = shadeRgb(barkSun, 1.12);
        if (y > 62 && barkGrain > 0.68) col = mixRgb(col, rootMoss, 0.55);
        setPixel(data, w, h, x, y, col, 255);
      }
    }

    // 6 richly sculpted conical bough tiers with sunlit golden-green upper-left boughs
    // and deep woodland shadow cores
    const tiers =
      variant === 2
        ? [
            { yTop: 44, yBot: 56, halfSpan: 16.5 },
            { yTop: 35, yBot: 49, halfSpan: 14.5 },
            { yTop: 26, yBot: 40, halfSpan: 12.0 },
            { yTop: 18, yBot: 31, halfSpan: 9.2 },
            { yTop: 11, yBot: 22, halfSpan: 6.4 },
            { yTop: 5, yBot: 14, halfSpan: 3.6 },
          ]
        : [
            { yTop: 43, yBot: 55, halfSpan: 15.5 },
            { yTop: 33, yBot: 47, halfSpan: 13.5 },
            { yTop: 24, yBot: 38, halfSpan: 11.2 },
            { yTop: 16, yBot: 29, halfSpan: 8.6 },
            { yTop: 9, yBot: 20, halfSpan: 5.8 },
            { yTop: 4, yBot: 13, halfSpan: 3.2 },
          ];

    for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
      const tier = tiers[tIdx];
      const tierH = tier.yBot - tier.yTop;
      for (let y = tier.yTop; y <= tier.yBot; y++) {
        const progress = (y - tier.yTop) / tierH;
        const span = tier.halfSpan * (0.2 + progress * 0.86);
        for (let x = Math.floor(32 - span - 2); x <= Math.ceil(32 + span + 2); x++) {
          const dx = x - 32;
          // Scalloped drooping branch fingers along bottom edge of each tier
          const fingerWave = Math.sin(dx * 0.85 + tIdx * 1.9) * 1.3;
          const jitter = (pixelHash(x, y, seed + tIdx * 59) - 0.5) * 2.1;
          if (Math.abs(dx) > span + jitter + fingerWave * 0.45) continue;

          // Feathered notches between drooping bough tips
          if (
            progress > 0.78 &&
            Math.sin(dx * 1.15 + tIdx * 2.4) < -0.35 &&
            pixelHash(x, y, seed + 17) < 0.65
          ) {
            continue;
          }

          const normX = dx / Math.max(1, span);
          const coreDepth = 1 - Math.abs(normX); // deeper shadow near inner trunk core
          const upperBoost = tIdx >= 3 ? 0.14 : 0;
          const light =
            -normX * 0.62 -
            (progress - 0.32) * 0.68 -
            coreDepth * (progress > 0.55 ? 0.25 : 0.04) +
            upperBoost +
            (pixelHash(x, y, seed + 23) - 0.5) * 0.34;

          let col: RGB;
          if (light > 0.52 && normX < 0.1) col = pinePalette.sunTip;
          else if (light > 0.26) col = pinePalette.hi;
          else if (light > -0.1) col = pinePalette.mid;
          else if (light > -0.45) col = pinePalette.lo;
          else col = pinePalette.deep;

          setPixel(data, w, h, x, y, col, 255);
        }
      }
    }

    // Fine sunlit golden-olive needle tip highlights on top-left bough crests
    for (let i = 0; i < 42; i++) {
      const x = 16 + Math.floor(pixelHash(i, 7, seed + 5) * 20);
      const y = 7 + Math.floor(pixelHash(i, 13, seed + 9) * 44);
      const idx = (y * w + x) * 4;
      if (data[idx + 3] === 0) continue;
      if (pixelHash(i, 19, seed) > 0.52) {
        setPixel(data, w, h, x, y, pinePalette.sunTip, 255);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return { canvas, anchorX, anchorY };
}

/** Replace the two oak variants once the painted sprite is available.
 * The cached procedural canvases remain intact when image loading fails.
 */
export function loadPaintedOaks(
  trees: readonly SpriteEntry[],
  url = `${import.meta.env.BASE_URL}assets/oak-tree.png`,
): void {
  if (typeof Image === 'undefined') return;
  const image = new Image();
  image.onload = () => {
    for (let variant = 0; variant < 2; variant++) {
      const canvas = trees[variant].canvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Keep a subtle contact shadow at the established map-space anchor.
      ctx.fillStyle = 'rgba(25, 32, 16, 0.22)';
      ctx.beginPath();
      ctx.ellipse(32, 64, 20, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      if (variant === 1) {
        ctx.translate(64, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(image, 2, 8, 60, 58);
      ctx.restore();
    }
  };
  image.src = url;
}

/**
 * Builds 3 craggy, layered warm weathered limestone/granite quarry outcrops
 * matching keep-art.png's sandstone palette with mossy crevices & shadowed facets.
 */
function buildStoneOutcrop(variant: number): SpriteEntry {
  const w = 64;
  const h = 52;
  const anchorX = 32;
  const anchorY = 40;
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const seed = 4409 + variant * 521;

  // Soft ground ambient-occlusion shadow anchoring the outcrop to the terrain
  for (let y = 36; y <= 47; y++) {
    for (let x = 8; x <= 56; x++) {
      const d = ((x - 33) / 21) ** 2 + ((y - 42) / 5.2) ** 2;
      if (d < 1) {
        const falloff = (1 - d) * (1 - d);
        setPixel(data, w, h, x, y, { r: 22, g: 19, b: 13 }, Math.round(falloff * 82));
      }
    }
  }

  const glint = hexToRgb('#c4b595');
  const hi = hexToRgb('#a6987e');
  const midA = hexToRgb('#94866e');
  const midB = hexToRgb('#877a64');
  const dark = hexToRgb('#665c4a');
  const deep = hexToRgb('#4f4638');
  const crevice = hexToRgb('#383126');
  const mossHi = hexToRgb('#636c3e');
  const mossLo = hexToRgb('#505932');

  const boulders =
    variant === 0
      ? [
          { cx: 22, cy: 36, rx: 11.5, ry: 8 },
          { cx: 41, cy: 37, rx: 10.5, ry: 7.5 },
          { cx: 31, cy: 29, rx: 14.5, ry: 12 },
          { cx: 27, cy: 22, rx: 9.5, ry: 8 },
        ]
      : variant === 1
        ? [
            { cx: 20, cy: 37, rx: 10.5, ry: 7.5 },
            { cx: 39, cy: 34, rx: 13.5, ry: 10 },
            { cx: 28, cy: 30, rx: 12.5, ry: 10 },
            { cx: 36, cy: 23, rx: 8.8, ry: 8.5 },
          ]
        : [
            { cx: 24, cy: 35, rx: 13.5, ry: 9 },
            { cx: 42, cy: 36, rx: 11.5, ry: 8 },
            { cx: 33, cy: 26, rx: 11.5, ry: 11 },
            { cx: 24, cy: 25, rx: 8.5, ry: 7 },
          ];

  for (let bIdx = 0; bIdx < boulders.length; bIdx++) {
    const b = boulders[bIdx];
    const minX = Math.max(0, Math.floor(b.cx - b.rx - 2));
    const maxX = Math.min(w - 1, Math.ceil(b.cx + b.rx + 2));
    const minY = Math.max(0, Math.floor(b.cy - b.ry - 2));
    const maxY = Math.min(h - 1, Math.ceil(b.cy + b.ry + 2));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        // Faceted polygonal rock profile via L1/L2 blend
        const dx = (x - b.cx) / b.rx;
        const dy = (y - b.cy) / b.ry;
        const facetDist = Math.hypot(dx, dy) * 0.72 + (Math.abs(dx) + Math.abs(dy)) * 0.24;
        const crag = (pixelHash(x >> 1, y >> 1, seed + bIdx * 47) - 0.5) * 0.23;
        if (facetDist + crag > 0.98) continue;

        // Flat grounded base
        if (y > 43) continue;

        const n = pixelHash(x, y, seed + bIdx * 101);
        const strata = Math.sin(y * 0.62 + x * 0.2 + bIdx * 1.7);
        // Sharp sculpted rock planes: sunlit top-left bevel vs shadowed right plane
        const plane = -dx * 0.76 - dy * 0.66 + strata * 0.1;

        let col: RGB;
        if (facetDist > 0.87 && dy > 0.2) {
          col = crevice;
        } else if (plane > 0.68) {
          col = n > 0.35 ? glint : hi;
        } else if (plane > 0.36) {
          col = n > 0.32 ? hi : midA;
        } else if (plane > 0.0) {
          col = n > 0.42 ? midA : midB;
        } else if (plane > -0.36) {
          col = n > 0.35 ? midB : dark;
        } else if (plane > -0.64) {
          col = n > 0.3 ? dark : deep;
        } else {
          col = n > 0.25 ? deep : crevice;
        }

        // Sharp fracture line across stratified boulders
        if (Math.abs(strata) < 0.09 && n > 0.48 && facetDist < 0.82) {
          col = mixRgb(col, crevice, 0.58);
        }

        // Mossy olive crevices along damp lower seams & upper shaded ledges
        if ((y > 36 && n > 0.68) || (Math.abs(plane) < 0.14 && dy > 0.1 && n > 0.82)) {
          col = mixRgb(col, plane > 0 ? mossHi : mossLo, 0.68);
        }

        setPixel(data, w, h, x, y, col, 255);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  return { canvas, anchorX, anchorY };
}

/**
 * Builds the Keep Site packed-earth & warm limestone flagstone camp clearing overlay.
 */
function buildKeepClearing(): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(TILE_WIDTH, TILE_HEIGHT);
  const img = ctx.createImageData(TILE_WIDTH, TILE_HEIGHT);
  const data = img.data;

  const earth = hexToRgb('#7d6b4c');
  const earthDark = hexToRgb('#63543a');
  const flagA = hexToRgb('#a6987e');
  const flagB = hexToRgb('#877a64');

  for (let y = 0; y < TILE_HEIGHT; y++) {
    for (let x = 0; x < TILE_WIDTH; x++) {
      const dx = (x + 0.5 - TILE_WIDTH * 0.5) / 24;
      const dy = (y + 0.5 - TILE_HEIGHT * 0.5) / 12;
      const d = Math.hypot(dx, dy);
      const n = pixelHash(x, y, 7711);
      if (d > 1.0 - n * 0.14) continue;

      const alpha = d > 0.82 ? Math.round((1 - (d - 0.82) / 0.18) * 210) : 230;
      const isFlagstone = d > 0.52 && d < 0.78 && pixelHash(x >> 2, y >> 1, 7723) > 0.42;
      const col = isFlagstone
        ? n > 0.5
          ? flagA
          : flagB
        : n > 0.45
          ? earth
          : earthDark;

      setPixel(data, TILE_WIDTH, TILE_HEIGHT, x, y, col, alpha);
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * Builds 4 animated pixel-art frames of the starter Keep-site Campfire.
 */
function buildCampfireFrame(frame: number): SpriteEntry {
  const w = 48;
  const h = 48;
  const anchorX = 24;
  const anchorY = 34;
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const stoneHi = hexToRgb('#948e82');
  const stoneLo = hexToRgb('#59554d');
  const logA = hexToRgb('#4a3220');
  const logB = hexToRgb('#2d1d12');
  const coal = hexToRgb('#c93b18');
  const flameOuter = hexToRgb('#e6641c');
  const flameMid = hexToRgb('#f5a623');
  const flameCore = hexToRgb('#fff1a8');

  // Ring of 8 river hearth stones
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const sx = Math.round(24 + Math.cos(a) * 9.5);
    const sy = Math.round(33 + Math.sin(a) * 4.8);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx * dx + dy * dy <= 4) {
          setPixel(data, w, h, sx + dx, sy + dy, dy < 0 ? stoneHi : stoneLo, 255);
        }
      }
    }
  }

  // Crossed firewood logs
  for (let i = -7; i <= 7; i++) {
    const y1 = Math.round(32 + i * 0.35);
    const y2 = Math.round(32 - i * 0.35);
    setPixel(data, w, h, 24 + i, y1, logA, 255);
    setPixel(data, w, h, 24 + i, y1 + 1, logB, 255);
    setPixel(data, w, h, 24 + i, y2, logA, 255);
    setPixel(data, w, h, 24 + i, y2 + 1, logB, 255);
  }

  // Glowing coal bed
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if ((dx * dx) / 16 + (dy * dy) / 5 <= 1) {
        const flicker = pixelHash(dx + 10, dy + 10, 900 + frame * 31);
        setPixel(data, w, h, 24 + dx, 32 + dy, flicker > 0.45 ? flameOuter : coal, 255);
      }
    }
  }

  // Animated dancing flame tongues across 4 frames
  const swayOffsets = [-1.4, 0.8, 1.5, -0.7];
  const heights = [15, 17, 14, 16];
  const sway = swayOffsets[frame % 4];
  const flameH = heights[frame % 4];

  for (let dy = 0; dy < flameH; dy++) {
    const progress = dy / flameH; // 0 at base, 1 at tip
    const halfSpan = (1 - progress * 0.88) * 5.2;
    const centerShift = sway * progress * progress * 2.2 + Math.sin(progress * 5 + frame * 1.6) * 1.1;
    const py = Math.round(31 - dy);

    for (let x = Math.floor(24 + centerShift - halfSpan); x <= Math.ceil(24 + centerShift + halfSpan); x++) {
      const dist = Math.abs(x - (24 + centerShift)) / Math.max(0.5, halfSpan);
      if (dist > 1) continue;

      let col: RGB;
      if (progress < 0.42 && dist < 0.48) {
        col = flameCore;
      } else if (progress < 0.74 && dist < 0.76) {
        col = flameMid;
      } else {
        col = flameOuter;
      }
      setPixel(data, w, h, x, py, col, 255);
    }
  }

  // Detached rising flame tip spark
  const sparkY = 12 - (frame % 2) * 2;
  const sparkX = Math.round(24 + sway * 1.6);
  setPixel(data, w, h, sparkX, sparkY, flameMid, 240);
  setPixel(data, w, h, sparkX + (frame % 2 === 0 ? -2 : 2), sparkY + 3, flameOuter, 210);

  ctx.putImageData(img, 0, 0);
  return { canvas, anchorX, anchorY };
}

/**
 * Builds 4 animated pixel-art frames of the fluttering crimson-and-gold Royal Banner.
 */
function buildRoyalBannerFrame(frame: number): SpriteEntry {
  const w = 48;
  const h = 68;
  const anchorX = 16;
  const anchorY = 60;
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const poleLight = hexToRgb('#8a6b48');
  const poleDark = hexToRgb('#4f3b26');
  const ironHi = hexToRgb('#c2c0b8');
  const ironDark = hexToRgb('#676661');
  const crimsonHi = hexToRgb('#be3a34');
  const crimsonMid = hexToRgb('#9e2f2b');
  const crimsonLo = hexToRgb('#731f1c');
  const goldHi = hexToRgb('#f3d76b');
  const goldMid = hexToRgb('#d4af37');

  const poleX = 16;

  // Base stone/timber socket
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= 3) {
        setPixel(data, w, h, poleX + dx, 59 + dy, dy <= 0 ? ironHi : ironDark, 255);
      }
    }
  }

  // Tall oak banner pole
  for (let y = 14; y <= 59; y++) {
    setPixel(data, w, h, poleX, y, poleLight, 255);
    setPixel(data, w, h, poleX + 1, y, poleDark, 255);
  }

  // Iron spearhead finial
  for (let y = 7; y <= 13; y++) {
    const half = y <= 10 ? Math.floor((y - 7) * 0.5) : Math.max(0, 13 - y);
    for (let dx = -half; dx <= half; dx++) {
      setPixel(data, w, h, poleX + dx, y, dx <= 0 ? ironHi : ironDark, 255);
    }
  }

  // Crossbar brass rings
  setPixel(data, w, h, poleX + 2, 17, goldMid, 255);
  setPixel(data, w, h, poleX + 2, 29, goldMid, 255);

  // Fluttering forked crimson-and-gold pennant (length 24px, height 13px)
  const phase = (frame / 4) * Math.PI * 2;
  const flagLen = 24;
  const flagHeight = 13;

  for (let fx = 0; fx < flagLen; fx++) {
    const t = fx / flagLen;
    const wave = Math.sin(t * Math.PI * 2.1 - phase) * (1.2 + t * 2.1);
    const yOffset = Math.round(wave);

    // Subtle taper & forked swallowtail cutout at the trailing edge
    const halfH = (flagHeight * 0.5) * (1 - t * 0.14);
    const forkCut = t > 0.72 ? ((t - 0.72) / 0.28) * (halfH * 0.72) : 0;

    // Fabric fold shading tracks derivative of wave
    const slope = Math.cos(t * Math.PI * 2.1 - phase);

    for (let fy = Math.ceil(-halfH); fy <= Math.floor(halfH); fy++) {
      if (Math.abs(fy) < forkCut) continue;

      const py = 23 + fy + yOffset;
      const px = poleX + 2 + fx;

      // Gold border along top & bottom edges + heraldic gold cross near hoist
      const isBorder = Math.abs(fy) >= halfH - 1.15;
      const isHeraldicCross =
        (fx >= 4 && fx <= 10 && Math.abs(fy) <= 1) ||
        (fx >= 6 && fx <= 8 && Math.abs(fy) <= 3);

      let col: RGB;
      if (isBorder || isHeraldicCross) {
        col = slope > 0.15 ? goldHi : goldMid;
      } else if (slope > 0.35) {
        col = crimsonHi;
      } else if (slope > -0.35) {
        col = crimsonMid;
      } else {
        col = crimsonLo;
      }

      setPixel(data, w, h, px, py, col, 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return { canvas, anchorX, anchorY };
}

/**
 * Builds 2 crisp ambient soaring valley bird frames (wings up / wings down).
 */
function buildBirdFrame(wingsUp: boolean): SpriteEntry {
  const w = 16;
  const h = 12;
  const anchorX = 8;
  const anchorY = 6;
  const [canvas, ctx] = createCanvas(w, h);
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const body = hexToRgb('#2a241e');
  const wingEdge = hexToRgb('#4f463c');

  // Small dark body
  for (let dx = -2; dx <= 2; dx++) {
    setPixel(data, w, h, 8 + dx, 6, body, 235);
  }
  setPixel(data, w, h, 8, 5, wingEdge, 235);

  if (wingsUp) {
    // Swept-up soaring wings
    const pts: Array<[number, number]> = [
      [6, 5], [5, 4], [4, 3], [3, 3], [2, 4],
      [10, 5], [11, 4], [12, 3], [13, 3], [14, 4],
    ];
    for (const [px, py] of pts) {
      setPixel(data, w, h, px, py, wingEdge, 230);
      setPixel(data, w, h, px, py + 1, body, 225);
    }
  } else {
    // Downstroke wings
    const pts: Array<[number, number]> = [
      [6, 6], [5, 7], [4, 8], [3, 8], [2, 7],
      [10, 6], [11, 7], [12, 8], [13, 8], [14, 7],
    ];
    for (const [px, py] of pts) {
      setPixel(data, w, h, px, py, body, 230);
      setPixel(data, w, h, px, py - 1, wingEdge, 200);
    }
  }

  ctx.putImageData(img, 0, 0);
  return { canvas, anchorX, anchorY };
}

/**
 * Pre-renders and caches all Stronghold-style pixel-art terrain, cliffs, props, and animations.
 */
export class SpriteAtlas {
  private readonly terrainTiles: Record<Exclude<TerrainType, 'water'>, HTMLCanvasElement[]>;
  private readonly waterFrames: HTMLCanvasElement[][]; // [variant][frame]
  private readonly cliffSwEarth: Record<number, HTMLCanvasElement>;
  private readonly cliffSeEarth: Record<number, HTMLCanvasElement>;
  private readonly cliffSwRock: Record<number, HTMLCanvasElement>;
  private readonly cliffSeRock: Record<number, HTMLCanvasElement>;
  public readonly trees: readonly SpriteEntry[];
  public readonly stoneOutcrops: readonly SpriteEntry[];
  public readonly campfireFrames: readonly SpriteEntry[];
  public readonly bannerFrames: readonly SpriteEntry[];
  public readonly birdFrames: readonly SpriteEntry[];
  public readonly keepClearing: HTMLCanvasElement;

  constructor() {
    this.terrainTiles = {
      grass: [0, 1, 2, 3].map((v) => buildTerrainDiamond('grass', v)),
      fertile: [0, 1, 2, 3].map((v) => buildTerrainDiamond('fertile', v)),
      forest: [0, 1, 2, 3].map((v) => buildTerrainDiamond('forest', v)),
      stone: [0, 1, 2, 3].map((v) => buildTerrainDiamond('stone', v)),
      sand: [0, 1, 2, 3].map((v) => buildTerrainDiamond('sand', v)),
    };

    this.waterFrames = [0, 1, 2, 3].map((v) =>
      [0, 1, 2, 3].map((f) => buildTerrainDiamond('water', v, f)),
    );

    this.cliffSwEarth = {
      1: buildCliffSkirt('sw', 1, false),
      2: buildCliffSkirt('sw', 2, false),
    };
    this.cliffSeEarth = {
      1: buildCliffSkirt('se', 1, false),
      2: buildCliffSkirt('se', 2, false),
    };
    this.cliffSwRock = {
      1: buildCliffSkirt('sw', 1, true),
      2: buildCliffSkirt('sw', 2, true),
    };
    this.cliffSeRock = {
      1: buildCliffSkirt('se', 1, true),
      2: buildCliffSkirt('se', 2, true),
    };

    this.trees = [0, 1, 2, 3].map((v) => buildTreeSprite(v));
    loadPaintedOaks(this.trees);
    this.stoneOutcrops = [0, 1, 2].map((v) => buildStoneOutcrop(v));
    this.campfireFrames = [0, 1, 2, 3].map((f) => buildCampfireFrame(f));
    this.bannerFrames = [0, 1, 2, 3].map((f) => buildRoyalBannerFrame(f));
    this.birdFrames = [buildBirdFrame(true), buildBirdFrame(false)];
    this.keepClearing = buildKeepClearing();
  }

  public getTerrainSprite(terrain: TerrainType, variant: number, waterFrame: number): HTMLCanvasElement {
    const v = ((variant % 4) + 4) % 4;
    if (terrain === 'water') {
      const f = ((waterFrame % 4) + 4) % 4;
      return this.waterFrames[v][f];
    }
    return this.terrainTiles[terrain][v];
  }

  public getCliffSkirt(side: 'sw' | 'se', dropSteps: number, isRock: boolean): HTMLCanvasElement {
    const clampedDrop = dropSteps >= 2 ? 2 : 1;
    if (side === 'sw') {
      return isRock ? this.cliffSwRock[clampedDrop] : this.cliffSwEarth[clampedDrop];
    }
    return isRock ? this.cliffSeRock[clampedDrop] : this.cliffSeEarth[clampedDrop];
  }
}
