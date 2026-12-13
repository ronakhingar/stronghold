import {
  gridToScreen,
  gridToScreenRotated,
  screenToGrid,
  screenToGridRotated,
  screenToTileRotated,
  TILE_HEIGHT,
  TILE_WIDTH,
  unrotateGrid,
} from '../sim/iso';
import type { CameraRotation, MapData, ScreenPoint } from '../sim/types';

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2.2;
export const DEFAULT_ZOOM = 1.1;

export interface VisibleTileBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface VisibleRotatedTileBounds {
  minRx: number;
  maxRx: number;
  minRy: number;
  maxRy: number;
}

export interface EdgeScrollDelta {
  dx: number;
  dy: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Pure zero-DOM edge-scroll velocity calculation for classic RTS viewport-border panning.
 * Returns a smooth normalized velocity vector in [-1..1] (with diagonal magnitude <= 1)
 * when the cursor lies within edgeMarginPx of any viewport edge, or { dx: 0, dy: 0 }
 * inside the center safe zone or outside the viewport.
 */
export function computeEdgeScrollDelta(
  mouseX: number,
  mouseY: number,
  viewportWidth: number,
  viewportHeight: number,
  edgeMarginPx = 28,
): EdgeScrollDelta {
  if (
    !Number.isFinite(mouseX) ||
    !Number.isFinite(mouseY) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(edgeMarginPx) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    edgeMarginPx <= 0
  ) {
    return { dx: 0, dy: 0 };
  }

  if (mouseX < 0 || mouseX > viewportWidth || mouseY < 0 || mouseY > viewportHeight) {
    return { dx: 0, dy: 0 };
  }

  const marginX = Math.min(edgeMarginPx, viewportWidth * 0.5);
  const marginY = Math.min(edgeMarginPx, viewportHeight * 0.5);

  let dx = 0;
  let dy = 0;

  if (mouseX < marginX) {
    dx = -((marginX - mouseX) / marginX);
  } else if (mouseX > viewportWidth - marginX) {
    dx = (mouseX - (viewportWidth - marginX)) / marginX;
  }

  if (mouseY < marginY) {
    dy = -((marginY - mouseY) / marginY);
  } else if (mouseY > viewportHeight - marginY) {
    dy = (mouseY - (viewportHeight - marginY)) / marginY;
  }

  const len = Math.hypot(dx, dy);
  if (len > 1) {
    dx /= len;
    dy /= len;
  }

  return {
    dx: dx === 0 ? 0 : dx,
    dy: dy === 0 ? 0 : dy,
  };
}

/**
 * Pure 2.5D isometric camera supporting smooth panning, zoom-to-cursor,
 * 4-angle classic Stronghold rotation with center-tile pivot preservation,
 * map boundary clamping, and conservative visible tile culling.
 */
export class IsoCamera {
  /** World-space pixel center of the camera */
  public x = 0;
  public y = 0;
  /** Current zoom scale in [MIN_ZOOM, MAX_ZOOM] */
  public zoom: number;
  /** Active 90-degree isometric camera angle (0 = N, 1 = E, 2 = S, 3 = W) */
  public rotation: CameraRotation = 0;
  /** CSS viewport dimensions in pixels */
  public viewportWidth: number;
  public viewportHeight: number;
  /** Cached map dimensions so centerOnTile works smoothly when rotated */
  private mapWidth = 0;
  private mapHeight = 0;

  constructor(viewportWidth = 1280, viewportHeight = 720, zoom = DEFAULT_ZOOM) {
    this.viewportWidth = Math.max(1, viewportWidth);
    this.viewportHeight = Math.max(1, viewportHeight);
    this.zoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
  }

  public setViewport(width: number, height: number): void {
    if (Number.isFinite(width) && width > 0) {
      this.viewportWidth = width;
    }
    if (Number.isFinite(height) && height > 0) {
      this.viewportHeight = height;
    }
  }

  /**
   * Centers the camera directly on the given canonical grid coordinate and elevation,
   * accounting for the active camera rotation.
   */
  public centerOnTile(gx: number, gy: number, elevation = 0, map?: MapData): void {
    if (map) {
      this.mapWidth = map.width;
      this.mapHeight = map.height;
    }

    if (this.rotation === 0) {
      const world = gridToScreen(gx, gy, elevation);
      this.x = world.x;
      this.y = world.y;
      return;
    }

    const w = map ? map.width : this.mapWidth;
    const h = map ? map.height : this.mapHeight;
    const world =
      w > 0 && h > 0
        ? gridToScreenRotated(gx, gy, elevation, this.rotation, w, h)
        : gridToScreen(gx, gy, elevation);
    this.x = world.x;
    this.y = world.y;
  }

  /**
   * Sets the camera rotation to nextRotation while pivoting smoothly around the exact
   * continuous world grid coordinate currently centered in the viewport.
   */
  public setRotation(nextRotation: CameraRotation, map: MapData): CameraRotation {
    this.mapWidth = map.width;
    this.mapHeight = map.height;

    if (nextRotation === this.rotation) {
      return this.rotation;
    }

    const picked = screenToTileRotated(this.x, this.y, map, this.rotation);
    const centerElevation = picked ? map.tiles[picked.y * map.width + picked.x].elevation : 0;
    const pivot = screenToGridRotated(
      this.x,
      this.y,
      centerElevation,
      this.rotation,
      map.width,
      map.height,
    );

    this.rotation = nextRotation;
    const nextWorld = gridToScreenRotated(
      pivot.gx,
      pivot.gy,
      centerElevation,
      nextRotation,
      map.width,
      map.height,
    );
    this.x = nextWorld.x;
    this.y = nextWorld.y;
    this.clampToMap(map);
    return this.rotation;
  }

  /**
   * Rotates the camera 90° clockwise (0 -> 1 -> 2 -> 3 -> 0) around the center pivot tile.
   */
  public rotateCW(map: MapData): CameraRotation {
    const next = ((this.rotation + 1) % 4) as CameraRotation;
    return this.setRotation(next, map);
  }

  /**
   * Rotates the camera 90° counter-clockwise (0 -> 3 -> 2 -> 1 -> 0) around the center pivot tile.
   */
  public rotateCCW(map: MapData): CameraRotation {
    const next = ((this.rotation + 3) % 4) as CameraRotation;
    return this.setRotation(next, map);
  }

  /**
   * Projects isometric world coordinates into CSS viewport pixel coordinates.
   */
  public worldToViewport(wx: number, wy: number): ScreenPoint {
    return {
      x: (wx - this.x) * this.zoom + this.viewportWidth * 0.5,
      y: (wy - this.y) * this.zoom + this.viewportHeight * 0.5,
    };
  }

  /**
   * Exact analytical inverse of worldToViewport.
   * Projects CSS viewport pixel coordinates into isometric world pixel coordinates.
   */
  public viewportToWorld(vx: number, vy: number): ScreenPoint {
    return {
      x: (vx - this.viewportWidth * 0.5) / this.zoom + this.x,
      y: (vy - this.viewportHeight * 0.5) / this.zoom + this.y,
    };
  }

  /**
   * Pans camera center by viewport-pixel deltas scaled inversely by current zoom.
   * Positive dxViewport moves camera right (east); positive dyViewport moves camera down (south).
   */
  public pan(dxViewport: number, dyViewport: number): void {
    if (!Number.isFinite(dxViewport) || !Number.isFinite(dyViewport)) {
      return;
    }
    this.x += dxViewport / this.zoom;
    this.y += dyViewport / this.zoom;
  }

  /**
   * Zooms the camera by zoomFactor while anchoring the exact world point under (viewportX, viewportY).
   */
  public zoomAt(viewportX: number, viewportY: number, zoomFactor: number): void {
    if (
      !Number.isFinite(viewportX) ||
      !Number.isFinite(viewportY) ||
      !Number.isFinite(zoomFactor) ||
      zoomFactor <= 0
    ) {
      return;
    }

    const worldAnchor = this.viewportToWorld(viewportX, viewportY);
    const nextZoom = clamp(this.zoom * zoomFactor, MIN_ZOOM, MAX_ZOOM);
    if (nextZoom === this.zoom) {
      return;
    }

    this.zoom = nextZoom;
    this.x = worldAnchor.x - (viewportX - this.viewportWidth * 0.5) / this.zoom;
    this.y = worldAnchor.y - (viewportY - this.viewportHeight * 0.5) / this.zoom;
  }

  /**
   * Keeps the camera center comfortably over the isometric valley diamond across all 4 rotations.
   */
  public clampToMap(map: MapData): void {
    this.mapWidth = map.width;
    this.mapHeight = map.height;

    const rotWidth = this.rotation % 2 === 1 ? map.height : map.width;
    const rotHeight = this.rotation % 2 === 1 ? map.width : map.height;

    const north = gridToScreen(0, 0, 2);
    const south = gridToScreen(rotWidth - 1, rotHeight - 1, 0);
    const west = gridToScreen(0, rotHeight - 1, 0);
    const east = gridToScreen(rotWidth - 1, 0, 0);

    const marginX = TILE_WIDTH * 1.5;
    const marginY = TILE_HEIGHT * 2.5;

    this.x = clamp(this.x, west.x - marginX, east.x + marginX);
    this.y = clamp(this.y, north.y - marginY, south.y + marginY);
  }

  /**
   * Computes conservative visible rotated-grid bounds clipped to rotated map dimensions,
   * padded for tall trees, banners, and elevated hills.
   */
  public getVisibleRotatedTileBounds(map: MapData, padTiles = 3): VisibleRotatedTileBounds {
    this.mapWidth = map.width;
    this.mapHeight = map.height;

    const pad = Math.max(0, Math.ceil(padTiles));
    const corners: ScreenPoint[] = [
      this.viewportToWorld(0, 0),
      this.viewportToWorld(this.viewportWidth, 0),
      this.viewportToWorld(0, this.viewportHeight),
      this.viewportToWorld(this.viewportWidth, this.viewportHeight),
    ];

    let minRxRaw = Infinity;
    let maxRxRaw = -Infinity;
    let minRyRaw = Infinity;
    let maxRyRaw = -Infinity;

    // Sample both ground plane (0) and max hill ridge plane (2) so elevated hills never pop.
    for (const corner of corners) {
      for (const elev of [0, 2]) {
        const g = screenToGrid(corner.x, corner.y, elev);
        if (g.gx < minRxRaw) minRxRaw = g.gx;
        if (g.gx > maxRxRaw) maxRxRaw = g.gx;
        if (g.gy < minRyRaw) minRyRaw = g.gy;
        if (g.gy > maxRyRaw) maxRyRaw = g.gy;
      }
    }

    const rotWidth = this.rotation % 2 === 1 ? map.height : map.width;
    const rotHeight = this.rotation % 2 === 1 ? map.width : map.height;
    const lastRx = Math.max(0, rotWidth - 1);
    const lastRy = Math.max(0, rotHeight - 1);

    const minRx = clamp(Math.floor(minRxRaw) - pad, 0, lastRx);
    const maxRx = clamp(Math.ceil(maxRxRaw) + pad, 0, lastRx);
    const minRy = clamp(Math.floor(minRyRaw) - pad, 0, lastRy);
    const maxRy = clamp(Math.ceil(maxRyRaw) + pad, 0, lastRy);

    return {
      minRx: Math.min(minRx, maxRx),
      maxRx: Math.max(minRx, maxRx),
      minRy: Math.min(minRy, maxRy),
      maxRy: Math.max(minRy, maxRy),
    };
  }

  /**
   * Computes conservative canonical grid bounds covering the active (possibly rotated) viewport,
   * clipped to canonical map dimensions.
   */
  public getVisibleTileBounds(map: MapData, padTiles = 3): VisibleTileBounds {
    const rotBounds = this.getVisibleRotatedTileBounds(map, padTiles);
    if (this.rotation === 0) {
      return {
        minX: rotBounds.minRx,
        maxX: rotBounds.maxRx,
        minY: rotBounds.minRy,
        maxY: rotBounds.maxRy,
      };
    }

    const rotCorners = [
      unrotateGrid(rotBounds.minRx, rotBounds.minRy, this.rotation, map.width, map.height),
      unrotateGrid(rotBounds.maxRx, rotBounds.minRy, this.rotation, map.width, map.height),
      unrotateGrid(rotBounds.minRx, rotBounds.maxRy, this.rotation, map.width, map.height),
      unrotateGrid(rotBounds.maxRx, rotBounds.maxRy, this.rotation, map.width, map.height),
    ];

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const c of rotCorners) {
      const gx = Math.round(c.gx);
      const gy = Math.round(c.gy);
      if (gx < minX) minX = gx;
      if (gx > maxX) maxX = gx;
      if (gy < minY) minY = gy;
      if (gy > maxY) maxY = gy;
    }

    const lastX = Math.max(0, map.width - 1);
    const lastY = Math.max(0, map.height - 1);

    return {
      minX: clamp(minX, 0, lastX),
      maxX: clamp(maxX, 0, lastX),
      minY: clamp(minY, 0, lastY),
      maxY: clamp(maxY, 0, lastY),
    };
  }
}
