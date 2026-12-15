import type { IsoCamera } from '../render/camera';
import { rotateGrid, screenToGrid, unrotateGrid } from '../sim/iso';
import { getTile } from '../sim/map';
import type {
  BuildingType,
  CameraRotation,
  MapData,
  SimState,
  TerrainType,
  TileCoord,
} from '../sim/types';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getDiamondMetrics(canvasSize: number): { pad: number; cx: number; half: number } {
  const safeSize = Math.max(8, canvasSize);
  const pad = Math.min(6, Math.floor(safeSize * 0.04));
  const half = (safeSize - pad * 2) * 0.5;
  const cx = safeSize * 0.5;
  return { pad, cx, half };
}

/**
 * Pure coordinate helper mapping grid `(tx, ty)` onto an isometric diamond inside
 * a square minimap canvas:
 * - `(0, 0)` at top center
 * - `(mapWidth, 0)` at right corner
 * - `(0, mapHeight)` at left corner
 * - `(mapWidth, mapHeight)` at bottom center
 * Matches the exact isometric orientation of the main Stronghold viewport.
 */
export function tileToMinimap(
  tx: number,
  ty: number,
  mapWidth: number,
  mapHeight: number,
  canvasSize: number,
): { x: number; y: number } {
  const safeW = Math.max(1, mapWidth);
  const safeH = Math.max(1, mapHeight);
  const { pad, cx, half } = getDiamondMetrics(canvasSize);

  const u = tx / safeW;
  const v = ty / safeH;

  return {
    x: cx + (u - v) * half,
    y: pad + (u + v) * half,
  };
}

/**
 * Exact analytical inverse of `tileToMinimap`, clamped safely to
 * `[0, mapWidth - 1]` and `[0, mapHeight - 1]`.
 */
export function minimapToTile(
  mx: number,
  my: number,
  mapWidth: number,
  mapHeight: number,
  canvasSize: number,
): { x: number; y: number } {
  const safeW = Math.max(1, mapWidth);
  const safeH = Math.max(1, mapHeight);
  const { pad, cx, half } = getDiamondMetrics(canvasSize);

  const du = (mx - cx) / half;
  const sv = (my - pad) / half;

  const u = (sv + du) * 0.5;
  const v = (sv - du) * 0.5;

  return {
    x: clamp(Math.round(u * safeW), 0, safeW - 1),
    y: clamp(Math.round(v * safeH), 0, safeH - 1),
  };
}

/**
 * Pure zero-DOM rotated minimap projection mapping canonical world grid `(tx, ty)`
 * onto the isometric minimap diamond under the active 4-angle camera rotation.
 * Identical to `tileToMinimap` when `rotation === 0`.
 */
export function tileToMinimapRotated(
  tx: number,
  ty: number,
  mapWidth: number,
  mapHeight: number,
  canvasSize: number,
  rotation: CameraRotation,
): { x: number; y: number } {
  if (rotation === 0) {
    return tileToMinimap(tx, ty, mapWidth, mapHeight, canvasSize);
  }
  const safeW = Math.max(1, mapWidth);
  const safeH = Math.max(1, mapHeight);
  const rot = rotateGrid(tx, ty, rotation, safeW, safeH);
  const rotW = rotation % 2 === 1 ? safeH : safeW;
  const rotH = rotation % 2 === 1 ? safeW : safeH;
  return tileToMinimap(rot.gx, rot.gy, rotW, rotH, canvasSize);
}

/**
 * Exact analytical inverse of `tileToMinimapRotated`, unrotating clicked minimap pixels
 * back into canonical world tile coordinates clamped safely to `[0, mapWidth - 1] x [0, mapHeight - 1]`.
 */
export function minimapToTileRotated(
  mx: number,
  my: number,
  mapWidth: number,
  mapHeight: number,
  canvasSize: number,
  rotation: CameraRotation,
): { x: number; y: number } {
  if (rotation === 0) {
    return minimapToTile(mx, my, mapWidth, mapHeight, canvasSize);
  }
  const safeW = Math.max(1, mapWidth);
  const safeH = Math.max(1, mapHeight);
  const rotW = rotation % 2 === 1 ? safeH : safeW;
  const rotH = rotation % 2 === 1 ? safeW : safeH;
  const rotTile = minimapToTile(mx, my, rotW, rotH, canvasSize);
  const orig = unrotateGrid(rotTile.x, rotTile.y, rotation, safeW, safeH);
  return {
    x: clamp(Math.round(orig.gx), 0, safeW - 1),
    y: clamp(Math.round(orig.gy), 0, safeH - 1),
  };
}

const TERRAIN_COLORS: Record<TerrainType, [string, string, string]> = {
  grass: ['#4f6b33', '#5c7a3b', '#6d8d47'],
  fertile: ['#385021', '#425d27', '#4e6c2f'],
  forest: ['#233e1b', '#2b4a21', '#345828'],
  stone: ['#767268', '#8b877d', '#a29e93'],
  water: ['#265c78', '#2f6c8a', '#3a7a9a'],
  sand: ['#9a855c', '#ab966a', '#bca678'],
};

const BUILDING_COLORS: Record<BuildingType, { fill: string; stroke?: string }> = {
  keep: { fill: '#f3d054', stroke: '#4a3510' },
  stockpile: { fill: '#dc963b', stroke: '#3a250e' },
  granary: { fill: '#e0a244', stroke: '#3a250e' },
  hovel: { fill: '#d6c198' },
  woodcutter: { fill: '#b68953' },
  quarry: { fill: '#b8b2a6' },
  apple_orchard: { fill: '#94b856' },
  wheat_farm: { fill: '#d8b44c' },
  mill: { fill: '#e0d5be' },
  bakery: { fill: '#c97852' },
  hunter_post: { fill: '#6f8c42' },
  flower_garden: { fill: '#e66ca8', stroke: '#4c9e3d' },
  gallows: { fill: '#d63632', stroke: '#2e0d0c' },
  stone_wall: { fill: '#9f9b90', stroke: '#45423c' },
  stone_stairs: { fill: '#8e8a80' },
  gatehouse: { fill: '#b8b3a6', stroke: '#3a3731' },
  square_tower: { fill: '#ccc7b9', stroke: '#3d3a34' },
  great_tower: { fill: '#cec2a8', stroke: '#3d3a34' },
  armoury: { fill: '#6c8aa8', stroke: '#283645' },
  fletcher: { fill: '#5b9450' },
  poleturner: { fill: '#a98e54' },
  blacksmith: { fill: '#c86e3b', stroke: '#3b1d0d' },
  barracks: { fill: '#4e7aa8', stroke: '#e8c458' },
  kill_pit: { fill: '#6b4e2b', stroke: '#2c1e0e' },
  brazier: { fill: '#e67324', stroke: '#5c2308' },
};

/**
 * Interactive Stronghold-style isometric minimap controller.
 * Pre-renders static valley terrain to an offscreen canvas, overlays live buildings,
 * peasants, and camera viewport frustum, and supports click/drag panning.
 */
export class MinimapController {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly terrainCanvas: HTMLCanvasElement;
  private map: MapData;
  private readonly camera: IsoCamera;
  private readonly size: number;
  private readonly onPan?: (tile: TileCoord) => void;

  private isPointerDown = false;
  private activePointerId: number | null = null;
  private lastRenderedRotation: CameraRotation;

  constructor(
    canvas: HTMLCanvasElement,
    map: MapData,
    camera: IsoCamera,
    onPan?: (tile: TileCoord) => void,
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to initialize minimap 2D context');
    }
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.map = map;
    this.camera = camera;
    this.size = canvas.width || 148;
    this.onPan = onPan;
    this.lastRenderedRotation = camera.rotation;

    this.terrainCanvas = document.createElement('canvas');
    this.terrainCanvas.width = this.size;
    this.terrainCanvas.height = this.size;
    this.prerenderTerrain();

    this.bindPointerEvents();
  }

  private mapTileCenterToMinimap(
    gx: number,
    gy: number,
    mapW: number,
    mapH: number,
    rotation: CameraRotation,
  ): { x: number; y: number } {
    const rotW = rotation % 2 === 1 ? mapH : mapW;
    const rotH = rotation % 2 === 1 ? mapW : mapH;
    const rot = rotateGrid(gx, gy, rotation, mapW, mapH);
    return tileToMinimap(rot.gx + 0.5, rot.gy + 0.5, rotW, rotH, this.size);
  }

  private prerenderTerrain(): void {
    const tctx = this.terrainCanvas.getContext('2d');
    if (!tctx) return;

    const size = this.size;
    const rot = this.lastRenderedRotation;
    const mapW = this.map.width;
    const mapH = this.map.height;
    const rotW = rot % 2 === 1 ? mapH : mapW;
    const rotH = rot % 2 === 1 ? mapW : mapH;
    tctx.imageSmoothingEnabled = false;

    // Deep dark slate background behind the isometric diamond
    tctx.fillStyle = '#15120e';
    tctx.fillRect(0, 0, size, size);

    // Subtle stone diamond backdrop
    const top = tileToMinimap(0, 0, rotW, rotH, size);
    const right = tileToMinimap(rotW, 0, rotW, rotH, size);
    const bottom = tileToMinimap(rotW, rotH, rotW, rotH, size);
    const left = tileToMinimap(0, rotH, rotW, rotH, size);

    tctx.beginPath();
    tctx.moveTo(top.x, top.y - 1);
    tctx.lineTo(right.x + 1, right.y);
    tctx.lineTo(bottom.x, bottom.y + 1);
    tctx.lineTo(left.x - 1, left.y);
    tctx.closePath();
    tctx.fillStyle = '#201c16';
    tctx.fill();

    // Paint every terrain tile as a crisp rotated isometric diamond cell
    const tileStep = Math.max(1.5, ((size - 10) / Math.max(rotW, rotH)) * 0.65);

    for (let ty = 0; ty < mapH; ty++) {
      const rowOffset = ty * mapW;
      for (let tx = 0; tx < mapW; tx++) {
        const tile = this.map.tiles[rowOffset + tx];
        const elevIdx = clamp(Math.round(tile.elevation), 0, 2);
        const color = TERRAIN_COLORS[tile.terrain][elevIdx];
        const pt = this.mapTileCenterToMinimap(tx, ty, mapW, mapH, rot);

        tctx.fillStyle = color;
        tctx.fillRect(
          Math.floor(pt.x - tileStep * 0.55),
          Math.floor(pt.y - tileStep * 0.55),
          Math.ceil(tileStep * 1.35),
          Math.ceil(tileStep * 1.35),
        );
      }
    }

    // Crisp bronze diamond rim around the map boundary
    tctx.beginPath();
    tctx.moveTo(top.x, top.y);
    tctx.lineTo(right.x, right.y);
    tctx.lineTo(bottom.x, bottom.y);
    tctx.lineTo(left.x, left.y);
    tctx.closePath();
    tctx.strokeStyle = 'rgba(184, 148, 79, 0.55)';
    tctx.lineWidth = 1;
    tctx.stroke();
  }

  private bindPointerEvents(): void {
    const panFromClient = (clientX: number, clientY: number): void => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const mx = ((clientX - rect.left) / rect.width) * this.size;
      const my = ((clientY - rect.top) / rect.height) * this.size;
      const tile = minimapToTileRotated(
        mx,
        my,
        this.map.width,
        this.map.height,
        this.size,
        this.camera.rotation,
      );
      this.panToTile(tile.x, tile.y);
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      this.isPointerDown = true;
      this.activePointerId = e.pointerId;
      if (typeof this.canvas.setPointerCapture === 'function') {
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if pointer capture is unavailable in synthetic tests
        }
      }
      panFromClient(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isPointerDown) return;
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      panFromClient(e.clientX, e.clientY);
    });

    const endPointer = (e: PointerEvent): void => {
      if (!this.isPointerDown) return;
      if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
      this.isPointerDown = false;
      if (
        this.activePointerId !== null &&
        typeof this.canvas.releasePointerCapture === 'function'
      ) {
        try {
          this.canvas.releasePointerCapture(this.activePointerId);
        } catch {
          // Ignore release mismatch
        }
      }
      this.activePointerId = null;
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
  }

  /**
   * Smoothly centers the main isometric camera on `(tx, ty)` using the tile's terrain elevation.
   */
  public panToTile(tx: number, ty: number): void {
    const cx = clamp(Math.round(tx), 0, this.map.width - 1);
    const cy = clamp(Math.round(ty), 0, this.map.height - 1);
    const tile = getTile(this.map, cx, cy);
    const elev = tile ? tile.elevation : 1;
    this.camera.centerOnTile(cx, cy, elev, this.map);
    this.camera.clampToMap(this.map);
    this.onPan?.({ x: cx, y: cy });
  }

  /**
   * Re-renders the cached static terrain backdrop when a new map/campaign is loaded.
   */
  public refreshTerrain(newMap: MapData): void {
    this.map = newMap;
    this.lastRenderedRotation = this.camera.rotation;
    this.prerenderTerrain();
  }

  /**
   * Renders the live tactical minimap: rotated static terrain, rubble, buildings, campfire,
   * peasants, military units (with pulsing siege engines), the white camera viewport rectangle,
   * and a crisp medieval gold North (`N`) compass badge at the canonical North corner.
   */
  public render(state: Readonly<SimState>): void {
    const ctx = this.ctx;
    const size = this.size;
    const mapW = state.map.width;
    const mapH = state.map.height;
    const rot = this.camera.rotation;
    const rotW = rot % 2 === 1 ? mapH : mapW;
    const rotH = rot % 2 === 1 ? mapW : mapH;

    // Rebuild rotated offscreen terrain backdrop whenever camera angle changes
    if (rot !== this.lastRenderedRotation) {
      this.lastRenderedRotation = rot;
      this.prerenderTerrain();
    }

    // 1. Blit pre-rendered static valley terrain
    ctx.drawImage(this.terrainCanvas, 0, 0);

    // 1b. Draw collapsed rubble patches as muted grey speckles
    if (state.rubble && state.rubble.length > 0) {
      for (let i = 0; i < state.rubble.length; i++) {
        const r = state.rubble[i];
        const rPt = this.mapTileCenterToMinimap(r.x, r.y, mapW, mapH, rot);
        ctx.fillStyle = r.variant % 2 === 0 ? '#8c877c' : '#6c6860';
        ctx.fillRect(Math.round(rPt.x - 1), Math.round(rPt.y - 1), 2, 2);
      }
    }

    // 2. Draw glowing campfire marker
    const cfPt = this.mapTileCenterToMinimap(state.campfire.x, state.campfire.y, mapW, mapH, rot);
    ctx.fillStyle = '#ff9d3b';
    ctx.fillRect(Math.round(cfPt.x - 1), Math.round(cfPt.y - 1), 3, 3);

    // 3. Overlay all placed buildings
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      const style = BUILDING_COLORS[b.type];
      const center = this.mapTileCenterToMinimap(
        b.x + (b.width - 1) * 0.5,
        b.y + (b.height - 1) * 0.5,
        mapW,
        mapH,
        rot,
      );
      const radius = b.type === 'keep' ? 4 : Math.max(2, Math.round(Math.max(b.width, b.height) * 1.25));
      const bx = Math.round(center.x - radius * 0.5);
      const by = Math.round(center.y - radius * 0.5);

      if (style.stroke) {
        ctx.fillStyle = style.stroke;
        ctx.fillRect(bx - 1, by - 1, radius + 2, radius + 2);
      }
      ctx.fillStyle = style.fill;
      ctx.fillRect(bx, by, radius, radius);
    }

    // 4. Draw peasants as bright 2x2 dots
    ctx.fillStyle = '#fff5cf';
    for (let i = 0; i < state.peasants.length; i++) {
      const p = state.peasants[i];
      const pt = this.mapTileCenterToMinimap(p.x, p.y, mapW, mapH, rot);
      ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2);
    }

    // 4b. Draw military units (player: gold/cyan 3x3; enemy: crimson 3x3; siege engines: pulsing 4x4)
    const pulseTime = typeof performance !== 'undefined' ? performance.now() * 0.008 : state.timeSeconds * 8;
    const siegePulse = 0.5 + 0.5 * Math.sin(pulseTime);

    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.state === 'dead' || u.hp <= 0) continue;
      const pt = this.mapTileCenterToMinimap(u.x, u.y, mapW, mapH, rot);

      if (u.faction === 'enemy' && (u.type === 'battering_ram' || u.type === 'catapult')) {
        const sx = Math.round(pt.x - 2);
        const sy = Math.round(pt.y - 2);
        // Pulsing warning ring so enemy siege engines stand out immediately
        ctx.fillStyle = `rgba(255, 118, 64, ${(0.45 + siegePulse * 0.5).toFixed(3)})`;
        ctx.fillRect(sx - 1, sy - 1, 6, 6);
        ctx.fillStyle = siegePulse > 0.5 ? '#ff2d20' : '#ff6a42';
        ctx.fillRect(sx, sy, 4, 4);
      } else {
        const ux = Math.round(pt.x - 1);
        const uy = Math.round(pt.y - 1);

        if (u.faction === 'enemy') {
          ctx.fillStyle = '#2e0806';
          ctx.fillRect(ux - 1, uy - 1, 5, 5);
          ctx.fillStyle = '#ff3b30';
          ctx.fillRect(ux, uy, 3, 3);
        } else if (u.type === 'lord') {
          ctx.fillStyle = '#2b2009';
          ctx.fillRect(ux - 1, uy - 1, 5, 5);
          ctx.fillStyle = '#ffd94a';
          ctx.fillRect(ux, uy, 3, 3);
        } else {
          ctx.fillStyle = '#0e2833';
          ctx.fillRect(ux - 1, uy - 1, 5, 5);
          ctx.fillStyle = '#5ce0ff';
          ctx.fillRect(ux, uy, 3, 3);
        }
      }
    }

    // 5. Draw live white camera viewport rectangle (world corners are already in rotated view space)
    const vw = this.camera.viewportWidth;
    const vh = this.camera.viewportHeight;
    const worldCorners = [
      this.camera.viewportToWorld(0, 0),
      this.camera.viewportToWorld(vw, 0),
      this.camera.viewportToWorld(vw, vh),
      this.camera.viewportToWorld(0, vh),
    ];

    const miniCorners = worldCorners.map((wc) => {
      const g = screenToGrid(wc.x, wc.y, 1);
      return tileToMinimap(g.gx, g.gy, rotW, rotH, size);
    });

    ctx.save();
    ctx.beginPath();
    ctx.rect(1, 1, size - 2, size - 2);
    ctx.clip();

    ctx.beginPath();
    ctx.moveTo(miniCorners[0].x, miniCorners[0].y);
    ctx.lineTo(miniCorners[1].x, miniCorners[1].y);
    ctx.lineTo(miniCorners[2].x, miniCorners[2].y);
    ctx.lineTo(miniCorners[3].x, miniCorners[3].y);
    ctx.closePath();

    ctx.strokeStyle = 'rgba(15, 11, 7, 0.78)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 232, 0.94)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();

    // 6. Crisp medieval gold 'N' North compass badge pinned to the canonical North (0, 0) diamond corner
    this.drawNorthCompassBadge(ctx, mapW, mapH, size, rot);
  }

  private drawNorthCompassBadge(
    ctx: CanvasRenderingContext2D,
    mapW: number,
    mapH: number,
    size: number,
    rotation: CameraRotation,
  ): void {
    const northCorner = tileToMinimapRotated(0, 0, mapW, mapH, size, rotation);
    const mid = size * 0.5;
    const dx = northCorner.x - mid;
    const dy = northCorner.y - mid;
    const len = Math.hypot(dx, dy) || 1;
    // Tuck cleanly inside canvas rim so the gold medallion is never clipped
    const bx = clamp(northCorner.x - (dx / len) * 6, 10, size - 10);
    const by = clamp(northCorner.y - (dy / len) * 6, 10, size - 10);

    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26, 20, 14, 0.92)';
    ctx.fill();
    ctx.strokeStyle = '#e5be54';
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = '#f8e084';
    ctx.font = '700 9px "Palatino Linotype", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', bx, by + 0.5);
    ctx.restore();
  }
}
