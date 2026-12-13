import type {
  BuildingOrientation,
  CameraRotation,
  Direction8,
  GridPoint,
  MapData,
  ScreenPoint,
  Tile,
  TileCoord,
} from './types';

/** Classic 2:1 isometric tile geometry constants (in world pixels). */
export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;
export const ELEVATION_STEP = 12;

const HALF_TILE_WIDTH = TILE_WIDTH / 2;
const HALF_TILE_HEIGHT = TILE_HEIGHT / 2;
const DIAMOND_EPSILON = 1e-9;

const DIRECTIONS_8_CW: readonly Direction8[] = [
  'N',
  'NE',
  'E',
  'SE',
  'S',
  'SW',
  'W',
  'NW',
] as const;

/**
 * Projects fractional or integer grid coordinates to 2:1 isometric world pixels.
 * Tile (x, y) is centered at gridToScreen(x, y, tile.elevation).
 */
export function gridToScreen(gx: number, gy: number, elevation = 0): ScreenPoint {
  return {
    x: (gx - gy) * HALF_TILE_WIDTH,
    y: (gx + gy) * HALF_TILE_HEIGHT - elevation * ELEVATION_STEP,
  };
}

/**
 * Exact analytical inverse of gridToScreen for a given elevation plane.
 */
export function screenToGrid(sx: number, sy: number, elevation = 0): GridPoint {
  const adjustedY = sy + elevation * ELEVATION_STEP;
  const gxMinusGy = sx / HALF_TILE_WIDTH;
  const gxPlusGy = adjustedY / HALF_TILE_HEIGHT;
  return {
    gx: (gxPlusGy + gxMinusGy) * 0.5,
    gy: (gxPlusGy - gxMinusGy) * 0.5,
  };
}

/**
 * Painter's algorithm depth sort key.
 * Higher values are drawn later (closer to the viewer).
 */
export function getDepthKey(gx: number, gy: number, layer = 0): number {
  return (gx + gy) * 100 + layer;
}

/**
 * Accurate elevated-terrain tile picking.
 * Checks candidate tiles around the flat projection in front-to-back painter's order,
 * testing top diamond faces first and elevated cliff skirts second.
 */
export function screenToTile(sx: number, sy: number, map: MapData): TileCoord | null {
  const flat = screenToGrid(sx, sy, 0);

  const minX = Math.max(0, Math.floor(flat.gx) - 2);
  const maxX = Math.min(map.width - 1, Math.ceil(flat.gx) + 4);
  const minY = Math.max(0, Math.floor(flat.gy) - 2);
  const maxY = Math.min(map.height - 1, Math.ceil(flat.gy) + 4);

  if (minX > maxX || minY > maxY) {
    return null;
  }

  const candidates: Tile[] = [];
  for (let ty = minY; ty <= maxY; ty++) {
    const rowOffset = ty * map.width;
    for (let tx = minX; tx <= maxX; tx++) {
      candidates.push(map.tiles[rowOffset + tx]);
    }
  }

  // Front-to-back order: tiles drawn later visually occlude tiles behind them.
  candidates.sort((a, b) => {
    const depthDiff = b.x + b.y - (a.x + a.y);
    if (depthDiff !== 0) return depthDiff;
    return b.elevation - a.elevation;
  });

  // Pass 1: Test top diamond faces.
  for (const tile of candidates) {
    const center = gridToScreen(tile.x, tile.y, tile.elevation);
    const normDist =
      Math.abs(sx - center.x) / HALF_TILE_WIDTH + Math.abs(sy - center.y) / HALF_TILE_HEIGHT;
    if (normDist <= 1 + DIAMOND_EPSILON) {
      return { x: tile.x, y: tile.y };
    }
  }

  // Pass 2: Test visible cliff side faces of elevated tiles so there are no dead picking gaps.
  for (const tile of candidates) {
    if (tile.elevation <= 0) continue;
    const center = gridToScreen(tile.x, tile.y, tile.elevation);
    const dx = Math.abs(sx - center.x);
    if (dx < HALF_TILE_WIDTH) {
      const lowerEdgeY = center.y + (1 - dx / HALF_TILE_WIDTH) * HALF_TILE_HEIGHT;
      const cliffBottomY = lowerEdgeY + tile.elevation * ELEVATION_STEP;
      if (sy > lowerEdgeY && sy < cliffBottomY) {
        return { x: tile.x, y: tile.y };
      }
    }
  }

  return null;
}

/**
 * Rotates canonical world grid coordinates (gx, gy) into view-space rotated grid coordinates
 * for the given 90-degree Stronghold isometric camera angle (0 = N, 1 = E, 2 = S, 3 = W).
 */
export function rotateGrid(
  gx: number,
  gy: number,
  rotation: CameraRotation,
  width: number,
  height: number,
): GridPoint {
  switch (rotation) {
    case 0:
      return { gx, gy };
    case 1:
      return { gx: gy, gy: width - 1 - gx };
    case 2:
      return { gx: width - 1 - gx, gy: height - 1 - gy };
    case 3:
      return { gx: height - 1 - gy, gy: gx };
  }
}

/**
 * Exact analytical inverse of rotateGrid.
 * Maps rotated view-space grid coordinates (rx, ry) back to canonical world grid coordinates.
 */
export function unrotateGrid(
  rx: number,
  ry: number,
  rotation: CameraRotation,
  width: number,
  height: number,
): GridPoint {
  switch (rotation) {
    case 0:
      return { gx: rx, gy: ry };
    case 1:
      return { gx: width - 1 - ry, gy: rx };
    case 2:
      return { gx: width - 1 - rx, gy: height - 1 - ry };
    case 3:
      return { gx: ry, gy: height - 1 - rx };
  }
}

/**
 * Projects canonical world grid coordinates to 2:1 isometric world pixels under a camera rotation.
 */
export function gridToScreenRotated(
  gx: number,
  gy: number,
  elevation: number,
  rotation: CameraRotation,
  width: number,
  height: number,
): ScreenPoint {
  const rot = rotateGrid(gx, gy, rotation, width, height);
  return gridToScreen(rot.gx, rot.gy, elevation);
}

/**
 * Exact analytical inverse of gridToScreenRotated for a given elevation plane and camera rotation.
 */
export function screenToGridRotated(
  sx: number,
  sy: number,
  elevation: number,
  rotation: CameraRotation,
  width: number,
  height: number,
): GridPoint {
  const rot = screenToGrid(sx, sy, elevation);
  return unrotateGrid(rot.gx, rot.gy, rotation, width, height);
}

/**
 * Painter's algorithm depth sort key in rotated camera space.
 * Higher values are drawn later (closer to the viewer).
 */
export function getRotatedDepthKey(
  gx: number,
  gy: number,
  rotation: CameraRotation,
  width: number,
  height: number,
  layer = 0,
): number {
  const rot = rotateGrid(gx, gy, rotation, width, height);
  return getDepthKey(rot.gx, rot.gy, layer);
}

/**
 * Accurate elevated-terrain tile picking across all 4 isometric camera rotations.
 * Tests candidate tiles in rotated front-to-back painter's order (top diamond faces first,
 * elevated cliff skirts second). Identical to screenToTile when rotation === 0.
 */
export function screenToTileRotated(
  sx: number,
  sy: number,
  map: MapData,
  rotation: CameraRotation,
): TileCoord | null {
  if (rotation === 0) {
    return screenToTile(sx, sy, map);
  }

  const flatRot = screenToGrid(sx, sy, 0);
  const rotWidth = rotation % 2 === 1 ? map.height : map.width;
  const rotHeight = rotation % 2 === 1 ? map.width : map.height;

  const minRx = Math.max(0, Math.floor(flatRot.gx) - 2);
  const maxRx = Math.min(rotWidth - 1, Math.ceil(flatRot.gx) + 4);
  const minRy = Math.max(0, Math.floor(flatRot.gy) - 2);
  const maxRy = Math.min(rotHeight - 1, Math.ceil(flatRot.gy) + 4);

  if (minRx > maxRx || minRy > maxRy) {
    return null;
  }

  interface RotatedCandidate {
    tile: Tile;
    rx: number;
    ry: number;
  }

  const candidates: RotatedCandidate[] = [];
  for (let ry = minRy; ry <= maxRy; ry++) {
    for (let rx = minRx; rx <= maxRx; rx++) {
      const orig = unrotateGrid(rx, ry, rotation, map.width, map.height);
      const tx = Math.round(orig.gx);
      const ty = Math.round(orig.gy);
      if (tx < 0 || tx >= map.width || ty < 0 || ty >= map.height) {
        continue;
      }
      candidates.push({
        tile: map.tiles[ty * map.width + tx],
        rx,
        ry,
      });
    }
  }

  // Front-to-back order in rotated view space: tiles drawn later visually occlude tiles behind them.
  candidates.sort((a, b) => {
    const depthDiff = b.rx + b.ry - (a.rx + a.ry);
    if (depthDiff !== 0) return depthDiff;
    return b.tile.elevation - a.tile.elevation;
  });

  // Pass 1: Test top diamond faces.
  for (const { tile, rx, ry } of candidates) {
    const center = gridToScreen(rx, ry, tile.elevation);
    const normDist =
      Math.abs(sx - center.x) / HALF_TILE_WIDTH + Math.abs(sy - center.y) / HALF_TILE_HEIGHT;
    if (normDist <= 1 + DIAMOND_EPSILON) {
      return { x: tile.x, y: tile.y };
    }
  }

  // Pass 2: Test visible cliff side faces of elevated tiles so there are no dead picking gaps.
  for (const { tile, rx, ry } of candidates) {
    if (tile.elevation <= 0) continue;
    const center = gridToScreen(rx, ry, tile.elevation);
    const dx = Math.abs(sx - center.x);
    if (dx < HALF_TILE_WIDTH) {
      const lowerEdgeY = center.y + (1 - dx / HALF_TILE_WIDTH) * HALF_TILE_HEIGHT;
      const cliffBottomY = lowerEdgeY + tile.elevation * ELEVATION_STEP;
      if (sy > lowerEdgeY && sy < cliffBottomY) {
        return { x: tile.x, y: tile.y };
      }
    }
  }

  return null;
}

/**
 * Rotates an 8-way screen-space bearing from canonical camera angle (rotation = 0)
 * into the rotated camera's visual screen space.
 * Because camera rotation +1 orbits 90° CW around the map, world movement vectors rotate 90° CCW
 * on screen (-2 steps per quarter-turn in the clockwise DIRECTIONS_8_CW table).
 */
export function rotateDirection8(dir: Direction8, rotation: CameraRotation): Direction8 {
  if (rotation === 0) {
    return dir;
  }
  const index = DIRECTIONS_8_CW.indexOf(dir);
  if (index === -1) {
    return dir;
  }
  const rotatedIndex = (((index - rotation * 2) % 8) + 8) % 8;
  return DIRECTIONS_8_CW[rotatedIndex];
}

/**
 * Maps a canonical fortification orientation ('ew' | 'ns') to its visual screen orientation
 * under the current camera rotation (odd quarter-turns swap 'ew' <-> 'ns').
 */
export function getVisualOrientation(
  orientation: BuildingOrientation,
  rotation: CameraRotation,
): BuildingOrientation {
  return rotation % 2 === 1 ? (orientation === 'ew' ? 'ns' : 'ew') : orientation;
}

/**
 * Returns the cardinal compass label for the current camera rotation angle.
 */
export function getCompassLabel(rotation: CameraRotation): 'N' | 'E' | 'S' | 'W' {
  switch (rotation) {
    case 0:
      return 'N';
    case 1:
      return 'E';
    case 2:
      return 'S';
    case 3:
      return 'W';
  }
}
