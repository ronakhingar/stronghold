import type { MapData, MapStats, TerrainType, Tile } from './types';

export const PLAYABLE_MAP_WIDTH = 80;
export const PLAYABLE_MAP_HEIGHT = 80;

/**
 * Deterministic 32-bit PRNG (Mulberry32).
 * Produces uniform floats in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic 2D smooth value noise in [0, 1].
 */
function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);

  const n00 = hash2D(ix, iy, seed);
  const n10 = hash2D(ix + 1, iy, seed);
  const n01 = hash2D(ix, iy + 1, seed);
  const n11 = hash2D(ix + 1, iy + 1, seed);

  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

/**
 * Multi-octave fractional Brownian motion value noise in [0, 1].
 */
function fbm2D(x: number, y: number, seed: number, octaves = 3): number {
  let total = 0;
  let amplitude = 1;
  let frequency = 1;
  let maxValue = 0;

  for (let i = 0; i < octaves; i++) {
    total += valueNoise2D(x * frequency, y * frequency, seed + i * 1013) * amplitude;
    maxValue += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  return total / maxValue;
}

function isPassable(terrain: TerrainType): boolean {
  return terrain !== 'water' && terrain !== 'stone';
}

function isBuildable(terrain: TerrainType): boolean {
  return terrain === 'grass' || terrain === 'fertile';
}

/**
 * Generates a deterministic Stronghold-style medieval European valley map.
 */
export function generateValleyMap(width = 48, height = 48, seed = 1066): MapData {
  const rng = mulberry32(seed);
  const keepSite = {
    x: Math.floor(width / 2),
    y: Math.floor(height / 2),
  };

  const keepRadius = Math.max(4, Math.min(width, height) * 0.155);
  const riverPhase1 = rng() * Math.PI * 2;
  const riverPhase2 = rng() * Math.PI * 2;

  const riverSeed = (seed ^ 0x13579bdf) >>> 0;
  const elevSeed = (seed ^ 0x2468ace0) >>> 0;
  const forestSeed = (seed ^ 0x369cf258) >>> 0;
  const stoneSeed = (seed ^ 0x48bf369c) >>> 0;
  const fertileSeed = (seed ^ 0x5ad248bf) >>> 0;

  // Precompute meandering river center & half-width per column along the southern flank.
  const riverCenterY = new Float64Array(width);
  const riverHalfWidth = new Float64Array(width);
  const minRiverY = height * 0.73;
  const maxRiverY = height * 0.87;
  const baseRiverY = height * 0.79;

  for (let x = 0; x < width; x++) {
    const wave =
      Math.sin(x * 0.15 + riverPhase1) * (height * 0.05) +
      Math.cos(x * 0.065 + riverPhase2) * (height * 0.03) +
      (valueNoise2D(x * 0.14, 1.7, riverSeed) - 0.5) * 2.2;
    riverCenterY[x] = Math.max(minRiverY, Math.min(maxRiverY, baseRiverY + wave));
    riverHalfWidth[x] = 1.55 + (valueNoise2D(x * 0.18, 8.3, riverSeed) - 0.5) * 0.7;
  }

  // Define distinct rocky stone outcrop clusters near the northern/western/eastern hills.
  const outcropCenters = [
    {
      x: width * 0.19 + (rng() - 0.5) * 4,
      y: height * 0.21 + (rng() - 0.5) * 4,
      radius: Math.max(2.1, Math.min(width, height) * 0.058),
    },
    {
      x: width * 0.8 + (rng() - 0.5) * 4,
      y: height * 0.19 + (rng() - 0.5) * 4,
      radius: Math.max(2.1, Math.min(width, height) * 0.06),
    },
    {
      x: width * 0.14 + (rng() - 0.5) * 3,
      y: height * 0.49 + (rng() - 0.5) * 4,
      radius: Math.max(1.9, Math.min(width, height) * 0.052),
    },
    {
      x: width * 0.85 + (rng() - 0.5) * 3,
      y: height * 0.45 + (rng() - 0.5) * 4,
      radius: Math.max(1.9, Math.min(width, height) * 0.05),
    },
  ];

  const tiles: Tile[] = new Array<Tile>(width * height);

  // Pass 1: Assign base elevation & hydrology (water, sand, fertile valley, grass, hills).
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const distToKeep = Math.hypot(x - keepSite.x, y - keepSite.y);
      const rCenter = riverCenterY[x];
      const rHalf = riverHalfWidth[x];
      const signedRiverDist = rCenter - y; // positive = north (valley side) of river
      const absRiverDist = Math.abs(signedRiverDist);

      const nx = x / width;
      const ny = y / height;

      let terrain: TerrainType = 'grass';
      let elevation = 1;

      if (absRiverDist <= rHalf) {
        terrain = 'water';
        elevation = 0;
      } else if (
        absRiverDist <= rHalf + 1.15 &&
        valueNoise2D(x * 0.38, y * 0.38, riverSeed + 77) > 0.34
      ) {
        terrain = 'sand';
        elevation = 0;
      } else if (distToKeep <= keepRadius) {
        // Clear, flat buildable central plateau for the Keep, Stockpile, and Granary.
        terrain = 'grass';
        elevation = 1;
      } else {
        const fertileNoise = (fbm2D(x * 0.14, y * 0.14, fertileSeed, 2) - 0.5) * 2.8;
        const onNorthFertileBand =
          signedRiverDist > 0 && absRiverDist <= rHalf + 6.4 + fertileNoise;
        const onSouthFertileBank =
          signedRiverDist < 0 && absRiverDist <= rHalf + 2.8 + fertileNoise * 0.5;

        if (onNorthFertileBand || onSouthFertileBank) {
          terrain = 'fertile';
          elevation = absRiverDist <= rHalf + 3.4 ? 0 : 1;
        } else {
          // Determine scenic hills/ridge elevation (0 near river bottom, 1 meadow, 2 ridges/hills).
          if (absRiverDist <= rHalf + 2.5) {
            elevation = 0;
          } else {
            const northBias = Math.max(0, 1 - ny / 0.28);
            const westBias = ny < 0.65 ? Math.max(0, 1 - nx / 0.2) : 0;
            const eastBias = ny < 0.65 ? Math.max(0, (nx - 0.8) / 0.2) : 0;
            const rimBias = Math.max(northBias, westBias * 0.85, eastBias * 0.85);
            const hillNoise = fbm2D(x * 0.11, y * 0.11, elevSeed, 3);
            const hillScore = hillNoise * 0.65 + rimBias * 0.55;

            if (
              distToKeep > keepRadius + 4.5 &&
              absRiverDist > rHalf + 6.5 &&
              hillScore > 0.63
            ) {
              elevation = 2;
            } else {
              elevation = 1;
            }
          }
        }
      }

      tiles[y * width + x] = {
        x,
        y,
        terrain,
        elevation,
        wood: 0,
        stone: 0,
        variant: Math.floor(rng() * 4),
        passable: isPassable(terrain),
        buildable: isBuildable(terrain),
      };
    }
  }

  // Pass 2: Smooth elevation so no two 8-adjacent tiles differ by more than 1.
  // Because elevations are in {0, 1, 2}, lowering any 2 adjacent to a 0 down to 1
  // guarantees |e(a) - e(b)| <= 1 everywhere without modifying water (0) or keep plateau (1).
  const toLower: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (tiles[idx].elevation !== 2) continue;

      let touchesZero = false;
      for (let dy = -1; dy <= 1 && !touchesZero; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          if (tiles[ny * width + nx].elevation === 0) {
            touchesZero = true;
            break;
          }
        }
      }
      if (touchesZero) {
        toLower.push(idx);
      }
    }
  }
  for (const idx of toLower) {
    tiles[idx].elevation = 1;
  }

  // Pass 3: Place distinct rocky stone outcrops near the hills/ridges.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = tiles[y * width + x];
      if (tile.terrain !== 'grass') continue;

      const distToKeep = Math.hypot(x - keepSite.x, y - keepSite.y);
      if (distToKeep <= keepRadius + 2.5) continue;

      const rockJitter = (fbm2D(x * 0.28, y * 0.28, stoneSeed, 2) - 0.5) * 1.4;
      for (const outcrop of outcropCenters) {
        const dist = Math.hypot(x - outcrop.x, y - outcrop.y);
        if (dist <= outcrop.radius + rockJitter) {
          tile.terrain = 'stone';
          tile.stone = 250 + Math.floor(rng() * 151); // [250, 400]
          tile.wood = 0;
          tile.passable = false;
          tile.buildable = false;
          break;
        }
      }
    }
  }

  // Pass 4: Grow dense harvestable pine/oak forest clusters in N / E / W quadrants & south bank.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = tiles[y * width + x];
      if (tile.terrain !== 'grass') continue;

      const distToKeep = Math.hypot(x - keepSite.x, y - keepSite.y);
      if (distToKeep <= keepRadius + 0.5) continue;

      const nx = x / width;
      const ny = y / height;
      const inNorthQuad = ny < 0.36;
      const inWestQuad = nx < 0.34 && ny < 0.72;
      const inEastQuad = nx > 0.66 && ny < 0.72;
      const southOfRiver = y > riverCenterY[x] + riverHalfWidth[x] + 2.0;

      const quadrantBonus =
        (inNorthQuad ? 0.16 : 0) +
        (inWestQuad ? 0.14 : 0) +
        (inEastQuad ? 0.14 : 0) +
        (southOfRiver ? 0.12 : 0);

      const forestNoise = fbm2D(x * 0.13, y * 0.13, forestSeed, 3);
      const canopyCluster = valueNoise2D(x * 0.24, y * 0.24, forestSeed + 503);
      const forestScore = forestNoise * 0.65 + canopyCluster * 0.35 + quadrantBonus;

      if (forestScore > 0.62) {
        tile.terrain = 'forest';
        tile.wood = 100 + Math.floor(rng() * 61); // [100, 160]
        tile.stone = 0;
        tile.passable = true;
        tile.buildable = false;
      }
    }
  }

  return {
    width,
    height,
    seed,
    tiles,
    keepSite,
  };
}

/**
 * Safe bounds-checked tile accessor. Returns null if (x, y) is outside the map.
 */
export function getTile(map: MapData, x: number, y: number): Tile | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return null;
  }
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) {
    return null;
  }
  return map.tiles[y * map.width + x];
}

/**
 * Computes summary counts per terrain type plus total harvestable wood & stone.
 */
export function getMapStats(map: MapData): MapStats {
  const counts: Record<TerrainType, number> = {
    grass: 0,
    fertile: 0,
    forest: 0,
    stone: 0,
    water: 0,
    sand: 0,
  };

  let totalWood = 0;
  let totalStone = 0;

  for (const tile of map.tiles) {
    counts[tile.terrain]++;
    totalWood += tile.wood;
    totalStone += tile.stone;
  }

  return {
    totalTiles: map.tiles.length,
    counts,
    totalWood,
    totalStone,
  };
}
