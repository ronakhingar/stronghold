import { drawStockpileDeckDetail, drawStockpileGoodsDetail } from './stockpileDetail';
import {
  BUILDING_DEFS,
  canPlaceBuilding,
  getBuildingAt,
  type PlacementCheck,
} from '../sim/buildings';
import {
  getRotatedDepthKey,
  getVisualOrientation,
  gridToScreen,
  gridToScreenRotated,
  rotateDirection8,
  rotateGrid,
  TILE_HEIGHT,
  TILE_WIDTH,
  unrotateGrid,
} from '../sim/iso';
import { getTile } from '../sim/map';
import type {
  Building,
  BuildingOrientation,
  BuildingType,
  CameraRotation,
  CastleAnimal,
  MapData,
  Projectile,
  RubblePatch,
  SimState,
  Tile,
  TileCoord,
  VisualEffect,
} from '../sim/types';
import {
  createAmbientBirds,
  getAnimFrame,
  getAnimalDepthKey,
  getRotatedArrowAngle,
  getRotatedBuildingDepthKey,
  getRotatedPeasantDepthKey,
  getRotatedUnitDepthKey,
  getUnitVisualWallHeight,
  PROJECTILE_Z_SCALE,
  rotateWallNeighbors,
  updateAmbientBirds,
  type AmbientBird,
} from './animation';
import {
  BuildingSpriteAtlas,
  drawArmouryWeapons,
  drawBakeryOvenGlow,
  drawBlacksmithForgeGlow,
  drawGatehousePortcullis,
  drawGranaryGoods,
  drawStockpileGoods,
  drawWallConnectors,
  drawWindmillSails,
  getGatehouseArchGeometry,
  GREAT_TOWER_BANNER_OFFSET,
  KEEP_BANNER_OFFSET,
  SQUARE_TOWER_BANNER_OFFSET,
  type WallNeighbors,
} from './buildingSprites';
import type { IsoCamera } from './camera';
import { preloadCharacterArtwork } from './characterArtwork';
import { drawPeasant } from './peasantRenderer';
import { SpriteAtlas } from './sprites';
import { drawUnit, UNIT_WALL_ELEVATION_PX } from './unitRenderer';

export type BuildTool = BuildingType | 'demolish' | null;

export interface SelectionBoxOverlay {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OrderMarkerOverlay {
  x: number;
  y: number;
  kind: 'move' | 'attack';
  age: number;
}

export interface RendererOverlayState {
  selectedBuildTool: BuildTool;
  placementCheck?: PlacementCheck | null;
  placementOrientation?: BuildingOrientation;
  selectedBuildingId?: number | null;
  wallDragCoords?: TileCoord[];
  selectionBox?: SelectionBoxOverlay | null;
  orderMarker?: OrderMarkerOverlay | null;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface CloudPatch {
  gx: number;
  gy: number;
  rx: number;
  ry: number;
  speedX: number;
  speedY: number;
  alpha: number;
}

interface DepthRenderItem {
  depthKey: number;
  tieKey: number;
  draw: () => void;
}

interface EntitySnapshot {
  x: number;
  y: number;
  animTimer: number;
}

const HALF_TILE_W = TILE_WIDTH / 2;
const HALF_TILE_H = TILE_HEIGHT / 2;

function tileHash(x: number, y: number, salt: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function getInterpolatedElevation(map: MapData, gx: number, gy: number): number {
  const x0 = Math.max(0, Math.min(map.width - 1, Math.floor(gx)));
  const y0 = Math.max(0, Math.min(map.height - 1, Math.floor(gy)));
  const x1 = Math.max(0, Math.min(map.width - 1, x0 + 1));
  const y1 = Math.max(0, Math.min(map.height - 1, y0 + 1));
  const fx = Math.max(0, Math.min(1, gx - x0));
  const fy = Math.max(0, Math.min(1, gy - y0));

  const e00 = map.tiles[y0 * map.width + x0].elevation;
  const e10 = map.tiles[y0 * map.width + x1].elevation;
  const e01 = map.tiles[y1 * map.width + x0].elevation;
  const e11 = map.tiles[y1 * map.width + x1].elevation;

  const top = e00 + (e10 - e00) * fx;
  const bot = e01 + (e11 - e01) * fx;
  return top + (bot - top) * fy;
}

function getFootprintElevation(map: MapData, x: number, y: number, w: number, h: number): number {
  let sum = 0;
  let count = 0;
  for (let ty = y; ty < y + h; ty++) {
    for (let tx = x; tx < x + w; tx++) {
      const tile = getTile(map, tx, ty);
      if (tile) {
        sum += tile.elevation;
        count++;
      }
    }
  }
  return count > 0 ? sum / count : 1;
}

function getRotatedFootprintMetrics(
  x: number,
  y: number,
  width: number,
  height: number,
  rotation: CameraRotation,
  mapWidth: number,
  mapHeight: number,
): { rxCenter: number; ryCenter: number; visualW: number; visualH: number } {
  if (rotation === 0) {
    return {
      rxCenter: x + (width - 1) * 0.5,
      ryCenter: y + (height - 1) * 0.5,
      visualW: width,
      visualH: height,
    };
  }
  const c0 = rotateGrid(x, y, rotation, mapWidth, mapHeight);
  const c1 = rotateGrid(x + width - 1, y, rotation, mapWidth, mapHeight);
  const c2 = rotateGrid(x, y + height - 1, rotation, mapWidth, mapHeight);
  const c3 = rotateGrid(x + width - 1, y + height - 1, rotation, mapWidth, mapHeight);
  const minRx = Math.min(c0.gx, c1.gx, c2.gx, c3.gx);
  const maxRx = Math.max(c0.gx, c1.gx, c2.gx, c3.gx);
  const minRy = Math.min(c0.gy, c1.gy, c2.gy, c3.gy);
  const maxRy = Math.max(c0.gy, c1.gy, c2.gy, c3.gy);
  return {
    rxCenter: (minRx + maxRx) * 0.5,
    ryCenter: (minRy + maxRy) * 0.5,
    visualW: Math.round(maxRx - minRx) + 1,
    visualH: Math.round(maxRy - minRy) + 1,
  };
}

/**
 * Stronghold (2001)-inspired 2.5D isometric Canvas2D renderer.
 * Uses pre-rendered pixel-art terrain/buildings, unified painter's depth sorting,
 * 8-directional peasants, live resource/effect particles, and placement ghosts.
 */
export class IsoRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly camera: IsoCamera;
  private readonly atlas: SpriteAtlas;
  private readonly buildingAtlas: BuildingSpriteAtlas;
  private readonly birds: AmbientBird[];
  private readonly embers: EmberParticle[] = [];
  private readonly clouds: CloudPatch[];
  private readonly windmillAngles = new Map<number, number>();
  private readonly gatehouseOpenProgress = new Map<number, number>();

  private cssWidth = 1280;
  private cssHeight = 720;
  private dpr = 1;
  private animTime = 0;
  private emberSpawnAccum = 0;
  private emberSeed = 1066;
  private lastRecordedTick = -1;
  private lastAlpha = 1;
  private prevEntityPos = new Map<number, EntitySnapshot>();
  private currEntityPos = new Map<number, EntitySnapshot>();

  constructor(canvas: HTMLCanvasElement, camera: IsoCamera, map: MapData) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D rendering context');
    }
    this.ctx = ctx;
    this.camera = camera;
    this.atlas = new SpriteAtlas();
    this.buildingAtlas = new BuildingSpriteAtlas();
    preloadCharacterArtwork();
    this.birds = createAmbientBirds(map, 7);
    this.clouds = [
      { gx: 8, gy: 12, rx: 190, ry: 95, speedX: 0.42, speedY: 0.14, alpha: 0.085 },
      { gx: 26, gy: 24, rx: 230, ry: 115, speedX: 0.36, speedY: 0.12, alpha: 0.075 },
      { gx: 40, gy: 8, rx: 170, ry: 85, speedX: 0.46, speedY: 0.16, alpha: 0.08 },
      { gx: 16, gy: 38, rx: 210, ry: 105, speedX: 0.39, speedY: 0.13, alpha: 0.07 },
    ];
  }

  public resize(cssWidth: number, cssHeight: number, dpr: number): void {
    this.cssWidth = Math.max(1, Math.floor(cssWidth));
    this.cssHeight = Math.max(1, Math.floor(cssHeight));
    this.dpr = Math.max(1, Math.min(2, dpr || 1));

    this.canvas.width = Math.round(this.cssWidth * this.dpr);
    this.canvas.height = Math.round(this.cssHeight * this.dpr);
    this.canvas.style.width = `${this.cssWidth}px`;
    this.canvas.style.height = `${this.cssHeight}px`;

    this.camera.setViewport(this.cssWidth, this.cssHeight);
  }

  public getInterpolatedEntityPosition(
    id: number,
    fallbackX: number,
    fallbackY: number,
  ): { x: number; y: number } {
    const prev = this.prevEntityPos.get(id);
    const curr = this.currEntityPos.get(id);
    if (!prev || !curr) {
      return { x: fallbackX, y: fallbackY };
    }
    return {
      x: prev.x + (curr.x - prev.x) * this.lastAlpha,
      y: prev.y + (curr.y - prev.y) * this.lastAlpha,
    };
  }

  private syncEntitySnapshots(state: Readonly<SimState>): void {
    if (state.tick === this.lastRecordedTick) {
      return;
    }

    const isSingleTickAdvance = state.tick === this.lastRecordedTick + 1;
    const nextPrev = new Map<number, EntitySnapshot>();
    const nextCurr = new Map<number, EntitySnapshot>();

    const recordEntity = (id: number, x: number, y: number, animTimer: number): void => {
      const snap: EntitySnapshot = { x, y, animTimer };
      nextCurr.set(id, snap);
      if (isSingleTickAdvance) {
        const prev = this.currEntityPos.get(id);
        if (prev && Math.hypot(x - prev.x, y - prev.y) <= 2.0) {
          nextPrev.set(id, prev);
          return;
        }
      }
      nextPrev.set(id, snap);
    };

    for (let i = 0; i < state.peasants.length; i++) {
      const p = state.peasants[i];
      recordEntity(p.id, p.x, p.y, p.animTimer);
    }

    for (let i = 0; i < state.units.length; i++) {
      const u = state.units[i];
      if (u.state === 'dead' || u.hp <= 0) continue;
      recordEntity(u.id, u.x, u.y, u.animTimer);
    }

    if (state.animals) {
      for (let i = 0; i < state.animals.length; i++) {
        const a = state.animals[i];
        recordEntity(1_000_000 + a.id, a.x, a.y, a.animTimer);
      }
    }

    this.prevEntityPos = nextPrev;
    this.currEntityPos = nextCurr;
    this.lastRecordedTick = state.tick;
  }

  private getInterpolatedSnapshot(
    id: number,
    x: number,
    y: number,
    animTimer: number,
    alpha: number,
  ): EntitySnapshot {
    const prev = this.prevEntityPos.get(id);
    if (!prev) {
      return { x, y, animTimer };
    }
    const ix = prev.x + (x - prev.x) * alpha;
    const iy = prev.y + (y - prev.y) * alpha;
    const animDelta = animTimer - prev.animTimer;
    const iAnimTimer =
      animDelta >= 0 ? prev.animTimer + animDelta * alpha : animTimer;
    return { x: ix, y: iy, animTimer: iAnimTimer };
  }

  public render(
    state: Readonly<SimState>,
    dtSeconds: number,
    hoveredTile: TileCoord | null,
    uiOverlayState?: RendererOverlayState,
    alpha = 1,
  ): void {
    const ctx = this.ctx;
    const map = state.map;
    const clampedAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 1;
    this.lastAlpha = clampedAlpha;
    this.syncEntitySnapshots(state);

    // Advance living-world ambient animation smoothly scaled by simulation speed.
    const safeDt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.1) : 0;
    const worldDt = safeDt * state.speed;
    if (worldDt > 0) {
      this.animTime += worldDt;
      updateAmbientBirds(this.birds, worldDt, map);
      this.updateEmbers(worldDt);
      this.updateClouds(worldDt, map);
      this.updateWindmills(state.buildings, worldDt);
    }
    this.updateGatehouses(state.buildings, safeDt);

    // Clear full backing buffer in deep medieval slate-obsidian.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#171512';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Apply camera transform (world -> CSS viewport -> HiDPI backing pixels).
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.translate(this.cssWidth * 0.5, this.cssHeight * 0.5);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    ctx.imageSmoothingEnabled = false;

    const rot = this.camera.rotation;
    const rotBounds = this.camera.getVisibleRotatedTileBounds(map, 4);
    const bounds = this.camera.getVisibleTileBounds(map, 4);
    const minSum = rotBounds.minRx + rotBounds.minRy;
    const maxSum = rotBounds.maxRx + rotBounds.maxRy;
    const selectedTool = uiOverlayState?.selectedBuildTool ?? null;
    const showSingleHoverFill = selectedTool === null;

    // Build fast occupancy mask of tiles covered by placed buildings AND fortification tiles
    // for seamless stone_wall N/S/E/W auto-connecting.
    const occupiedTiles = new Set<number>();
    const fortificationTiles = new Set<number>();
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      const isFortification =
        b.type === 'stone_wall' ||
        b.type === 'square_tower' ||
        b.type === 'great_tower' ||
        b.type === 'gatehouse' ||
        b.type === 'stone_stairs';
      for (let ty = b.y; ty < b.y + b.height; ty++) {
        for (let tx = b.x; tx < b.x + b.width; tx++) {
          if (tx >= 0 && ty >= 0 && tx < map.width && ty < map.height) {
            const idx = ty * map.width + tx;
            occupiedTiles.add(idx);
            if (isFortification) {
              fortificationTiles.add(idx);
            }
          }
        }
      }
    }

    // PASS 1: Terrain tiles, beveled cliff skirts, river foam & ground clearing (rotated painter's order).
    for (let sum = minSum; sum <= maxSum; sum++) {
      const startRx = Math.max(rotBounds.minRx, sum - rotBounds.maxRy);
      const endRx = Math.min(rotBounds.maxRx, sum - rotBounds.minRy);

      for (let rx = startRx; rx <= endRx; rx++) {
        const ry = sum - rx;
        const orig = unrotateGrid(rx, ry, rot, map.width, map.height);
        const tx = Math.round(orig.gx);
        const ty = Math.round(orig.gy);
        if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) {
          continue;
        }
        const tile = map.tiles[ty * map.width + tx];
        const isCampfireTile = tx === state.campfire.x && ty === state.campfire.y;
        const isHovered =
          showSingleHoverFill &&
          hoveredTile !== null &&
          hoveredTile.x === tx &&
          hoveredTile.y === ty;

        this.drawTerrainTile(ctx, map, tile, rx, ry, rot, isCampfireTile, isHovered);
      }
    }

    // PASS 1.25: Passable collapsed masonry rubble patches resting directly on terrain tiles.
    if (state.rubble.length > 0) {
      this.drawRubblePatches(ctx, map, state.rubble, bounds, rot);
    }

    // PASS 1.5: Ground RTS Move/Attack order pulse ring (underneath units).
    if (uiOverlayState?.orderMarker) {
      this.drawOrderMarker(ctx, map, uiOverlayState.orderMarker, rot);
    }

    // PASS 2: Unified depth-sorted world entities (trees, outcrops, buildings, campfire, peasants, units).
    const renderQueue: DepthRenderItem[] = [];

    // 2a. Visible forest trees & stone outcrops not covered by placed buildings
    for (let ty = bounds.minY; ty <= bounds.maxY; ty++) {
      const rowOffset = ty * map.width;
      for (let tx = bounds.minX; tx <= bounds.maxX; tx++) {
        const idx = rowOffset + tx;
        if (occupiedTiles.has(idx)) continue;
        const tile = map.tiles[idx];

        if (tile.terrain === 'forest' && tile.wood > 0) {
          const center = gridToScreenRotated(
            tile.x,
            tile.y,
            tile.elevation,
            rot,
            map.width,
            map.height,
          );
          const cx = Math.round(center.x);
          const cy = Math.round(center.y);
          renderQueue.push({
            depthKey: getRotatedDepthKey(tile.x, tile.y, rot, map.width, map.height, 15),
            tieKey: idx,
            draw: () => this.drawForestProps(ctx, tile, cx, cy),
          });
        } else if (tile.terrain === 'stone' && tile.stone > 0) {
          const center = gridToScreenRotated(
            tile.x,
            tile.y,
            tile.elevation,
            rot,
            map.width,
            map.height,
          );
          const cx = Math.round(center.x);
          const cy = Math.round(center.y);
          renderQueue.push({
            depthKey: getRotatedDepthKey(tile.x, tile.y, rot, map.width, map.height, 12),
            tieKey: idx,
            draw: () => this.drawStoneProp(ctx, tile, cx, cy),
          });
        }
      }
    }

    // 2b. All placed buildings (Core, Town, Industry, Food, Castle Fortifications, Military)
    const selectedBuildingId = uiOverlayState?.selectedBuildingId ?? null;
    for (let i = 0; i < state.buildings.length; i++) {
      const building = state.buildings[i];
      if (
        building.x + building.width < bounds.minX - 2 ||
        building.x > bounds.maxX + 2 ||
        building.y + building.height < bounds.minY - 2 ||
        building.y > bounds.maxY + 2
      ) {
        continue;
      }

      const depthKey = getRotatedBuildingDepthKey(building, rot, map.width, map.height);
      renderQueue.push({
        depthKey,
        tieKey: 100_000 + building.id,
        draw: () =>
          this.drawBuildingEntity(
            ctx,
            state,
            building,
            building.id === selectedBuildingId,
            fortificationTiles,
            rot,
          ),
      });
    }

    // 2c. Starter Campfire (anchored at state.campfire, separate from Keep!)
    if (
      state.campfire.x >= bounds.minX - 2 &&
      state.campfire.x <= bounds.maxX + 2 &&
      state.campfire.y >= bounds.minY - 2 &&
      state.campfire.y <= bounds.maxY + 2
    ) {
      const cfTile = getTile(map, state.campfire.x, state.campfire.y);
      const cfElev = cfTile ? cfTile.elevation : 1;
      const cfPos = gridToScreenRotated(
        state.campfire.x,
        state.campfire.y,
        cfElev,
        rot,
        map.width,
        map.height,
      );
      renderQueue.push({
        depthKey: getRotatedDepthKey(
          state.campfire.x,
          state.campfire.y,
          rot,
          map.width,
          map.height,
          20,
        ),
        tieKey: 200_000,
        draw: () => this.drawCampfireEntity(ctx, Math.round(cfPos.x), Math.round(cfPos.y)),
      });
    }

    // 2d. All peasants (8-directional animated workers & campfire villagers)
    for (let i = 0; i < state.peasants.length; i++) {
      const peasant = state.peasants[i];
      const interp = this.getInterpolatedSnapshot(
        peasant.id,
        peasant.x,
        peasant.y,
        peasant.animTimer,
        clampedAlpha,
      );
      if (
        interp.x < bounds.minX - 2 ||
        interp.x > bounds.maxX + 2 ||
        interp.y < bounds.minY - 2 ||
        interp.y > bounds.maxY + 2
      ) {
        continue;
      }
      const elev = getInterpolatedElevation(map, interp.x, interp.y);
      const pos = gridToScreenRotated(interp.x, interp.y, elev, rot, map.width, map.height);
      const viewPeasant = {
        ...peasant,
        x: interp.x,
        y: interp.y,
        animTimer: interp.animTimer,
        direction: rot === 0 ? peasant.direction : rotateDirection8(peasant.direction, rot),
      };
      renderQueue.push({
        depthKey: getRotatedPeasantDepthKey(viewPeasant, rot, map.width, map.height),
        tieKey: 300_000 + peasant.id,
        draw: () => drawPeasant(ctx, viewPeasant, pos.x, pos.y),
      });
    }

    // 2e. All military units (Lord, Archers, Spearmen, Swordsmen + Enemies), lifted onto walls/towers
    for (let i = 0; i < state.units.length; i++) {
      const unit = state.units[i];
      if (unit.state === 'dead' || unit.hp <= 0) continue;
      const interp = this.getInterpolatedSnapshot(
        unit.id,
        unit.x,
        unit.y,
        unit.animTimer,
        clampedAlpha,
      );
      if (
        interp.x < bounds.minX - 2 ||
        interp.x > bounds.maxX + 2 ||
        interp.y < bounds.minY - 2 ||
        interp.y > bounds.maxY + 2
      ) {
        continue;
      }
      const elev = getInterpolatedElevation(map, interp.x, interp.y);
      const pos = gridToScreenRotated(interp.x, interp.y, elev, rot, map.width, map.height);
      const interpUnit = {
        ...unit,
        x: interp.x,
        y: interp.y,
        animTimer: interp.animTimer,
      };
      const rawWallHeight = getUnitVisualWallHeight(interpUnit, state);
      const visualWallHeight = this.mapVisualWallHeightToSpriteDeck(
        interpUnit,
        rawWallHeight,
        state,
      );
      const viewUnit =
        rot === 0 ? interpUnit : { ...interpUnit, direction: rotateDirection8(unit.direction, rot) };
      renderQueue.push({
        depthKey: getRotatedUnitDepthKey(viewUnit, rot, map.width, map.height, visualWallHeight),
        tieKey: 400_000 + unit.id,
        draw: () => drawUnit(ctx, viewUnit, pos.x, pos.y, visualWallHeight),
      });
    }

    // 2f. Castle pets (hounds, sheep) & valley wildlife (deer)
    if (state.animals) {
      for (let i = 0; i < state.animals.length; i++) {
        const animal = state.animals[i];
        const interp = this.getInterpolatedSnapshot(
          1_000_000 + animal.id,
          animal.x,
          animal.y,
          animal.animTimer,
          clampedAlpha,
        );
        if (
          interp.x < bounds.minX - 2 ||
          interp.x > bounds.maxX + 2 ||
          interp.y < bounds.minY - 2 ||
          interp.y > bounds.maxY + 2
        ) {
          continue;
        }
        const elev = getInterpolatedElevation(map, interp.x, interp.y);
        const pos = gridToScreenRotated(interp.x, interp.y, elev, rot, map.width, map.height);
        const viewAnimal: CastleAnimal = {
          ...animal,
          x: interp.x,
          y: interp.y,
          animTimer: interp.animTimer,
          direction: rot === 0 ? animal.direction : rotateDirection8(animal.direction, rot),
        };
        renderQueue.push({
          depthKey: getAnimalDepthKey(viewAnimal, rot, map.width, map.height),
          tieKey: 500_000 + animal.id,
          draw: () => this.drawAnimal(ctx, viewAnimal, pos.x, pos.y),
        });
      }
    }

    // Sort back-to-front and render all entities in true painter's order
    renderQueue.sort((a, b) => {
      if (a.depthKey !== b.depthKey) return a.depthKey - b.depthKey;
      return a.tieKey - b.tieKey;
    });
    for (let i = 0; i < renderQueue.length; i++) {
      renderQueue[i].draw();
    }

    // PASS 2.5: Parabolic feathered arrows & airborne combat projectiles
    if (state.projectiles.length > 0) {
      this.drawProjectiles(ctx, state, rot);
    }

    // PASS 3: Live Visual Effects (woodchips, stonechips, dust, smoke, sparks, popups).
    this.drawVisualEffects(ctx, state, rot);

    // PASS 4: Wall-Drag Line Ghost, Placement Ghost, Demolish Highlight, or Single-Tile Hover Outline.
    const wallDragCoords = uiOverlayState?.wallDragCoords;
    if (selectedTool === 'stone_wall' && wallDragCoords && wallDragCoords.length > 0) {
      this.drawWallLineGhost(ctx, state, wallDragCoords, rot);
    } else if (hoveredTile) {
      if (selectedTool && selectedTool !== 'demolish') {
        const check =
          uiOverlayState?.placementCheck ??
          canPlaceBuilding(state, selectedTool, hoveredTile.x, hoveredTile.y);
        const orientation = uiOverlayState?.placementOrientation ?? 'ew';
        this.drawPlacementGhost(
          ctx,
          map,
          selectedTool,
          hoveredTile.x,
          hoveredTile.y,
          check,
          orientation,
          rot,
        );
      } else if (selectedTool === 'demolish') {
        this.drawDemolishOverlay(ctx, state, hoveredTile.x, hoveredTile.y, rot);
      } else {
        const hTile = getTile(map, hoveredTile.x, hoveredTile.y);
        if (hTile) {
          const center = gridToScreenRotated(
            hTile.x,
            hTile.y,
            hTile.elevation,
            rot,
            map.width,
            map.height,
          );
          const hoveredBuilding = getBuildingAt(state, hoveredTile.x, hoveredTile.y);
          if (
            hoveredBuilding &&
            (hoveredBuilding.type === 'stone_wall' ||
              hoveredBuilding.type === 'gatehouse' ||
              hoveredBuilding.type === 'square_tower' ||
              hoveredBuilding.type === 'great_tower' ||
              hoveredBuilding.type === 'stone_stairs')
          ) {
            const zPx =
              hoveredBuilding.type === 'stone_stairs'
                ? UNIT_WALL_ELEVATION_PX * 0.5
                : this.getBuildingDeckScale(hoveredBuilding.type) * UNIT_WALL_ELEVATION_PX;
            this.drawElevatedParapetHover(
              ctx,
              center.x,
              center.y - zPx,
              hoveredBuilding.type === 'stone_stairs',
            );
          } else {
            const rubblePatch = state.rubble.find(
              (r) => r.x === hoveredTile.x && r.y === hoveredTile.y && r.collapsedBuilding,
            );
            if (rubblePatch) {
              this.drawRubbleRebuildHover(ctx, center.x, center.y);
            } else {
              this.drawHoverOutline(ctx, center.x, center.y, hTile.buildable);
            }
          }
        }
      }
    }

    // PASS 5: Valley atmospheric overlays (drifting cloud shadows + soaring birds).
    this.drawCloudShadows(ctx, map, rot);
    this.drawBirds(ctx, map, rot);

    ctx.restore();

    // Subtle medieval atmospheric vignette around screen perimeter.
    this.drawVignette(ctx);

    // PASS 6: Crisp translucent emerald RTS Drag-Selection Box in viewport space.
    if (uiOverlayState?.selectionBox) {
      this.drawSelectionBox(ctx, uiOverlayState.selectionBox);
    }
  }

  private updateGatehouses(buildings: readonly Building[], dt: number): void {
    const activeIds = new Set<number>();
    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.type !== 'gatehouse') continue;
      activeIds.add(b.id);
      const target = b.gateOpen === false ? 0 : 1;
      const prev = this.gatehouseOpenProgress.get(b.id) ?? target;
      const diff = target - prev;
      if (diff === 0 || safeDt === 0) {
        this.gatehouseOpenProgress.set(b.id, prev);
        continue;
      }
      // Fast gravity-assisted slam downward when closing; steady mechanical winch cranking when opening.
      const rate = diff < 0 ? 4.8 + (1 - prev) * 4.6 : 2.15;
      const step = Math.min(1, safeDt * rate);
      if (Math.abs(diff) <= step) {
        this.gatehouseOpenProgress.set(b.id, target);
      } else {
        this.gatehouseOpenProgress.set(b.id, prev + Math.sign(diff) * step);
      }
    }
    for (const id of this.gatehouseOpenProgress.keys()) {
      if (!activeIds.has(id)) {
        this.gatehouseOpenProgress.delete(id);
      }
    }
  }

  private updateWindmills(buildings: readonly Building[], worldDt: number): void {
    const activeIds = new Set<number>();
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.type !== 'mill') continue;
      activeIds.add(b.id);
      const prev = this.windmillAngles.get(b.id) ?? (b.id * 0.9) % (Math.PI * 2);
      const angularSpeed = b.active ? 2.15 : 0.28;
      this.windmillAngles.set(b.id, (prev + angularSpeed * worldDt) % (Math.PI * 2));
    }
    for (const id of this.windmillAngles.keys()) {
      if (!activeIds.has(id)) {
        this.windmillAngles.delete(id);
      }
    }
  }

  private drawTerrainTile(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    tile: Tile,
    rx: number,
    ry: number,
    rotation: CameraRotation,
    isCampfireTile: boolean,
    isHovered: boolean,
  ): void {
    const center = gridToScreen(rx, ry, tile.elevation);
    const cx = Math.round(center.x);
    const cy = Math.round(center.y);

    // 1. Beveled 3D cliff skirts where this tile rises above its visual SW or SE neighbor.
    if (tile.elevation > 0) {
      const swOrig = unrotateGrid(rx, ry + 1, rotation, map.width, map.height);
      const seOrig = unrotateGrid(rx + 1, ry, rotation, map.width, map.height);
      const swNeighbor = getTile(map, Math.round(swOrig.gx), Math.round(swOrig.gy));
      const seNeighbor = getTile(map, Math.round(seOrig.gx), Math.round(seOrig.gy));
      const swElev = swNeighbor ? swNeighbor.elevation : 0;
      const seElev = seNeighbor ? seNeighbor.elevation : 0;
      const isRock = tile.terrain === 'stone';

      const dropSw = tile.elevation - swElev;
      if (dropSw > 0) {
        const skirtSw = this.atlas.getCliffSkirt('sw', dropSw, isRock);
        ctx.drawImage(skirtSw, cx - HALF_TILE_W, cy);
      }

      const dropSe = tile.elevation - seElev;
      if (dropSe > 0) {
        const skirtSe = this.atlas.getCliffSkirt('se', dropSe, isRock);
        ctx.drawImage(skirtSe, cx, cy);
      }
    }

    // 2. Pixel-textured terrain diamond surface.
    const waterFrame =
      tile.terrain === 'water'
        ? getAnimFrame(this.animTime, 3.2, 4, (tile.x * 0.35 + tile.y * 0.55) % 4)
        : 0;
    const terrainSprite = this.atlas.getTerrainSprite(tile.terrain, tile.variant, waterFrame);
    ctx.drawImage(terrainSprite, cx - HALF_TILE_W, cy - HALF_TILE_H);

    // 3. Animated river shoreline foam along water edges bordering land.
    if (tile.terrain === 'water') {
      this.drawShorelineFoam(ctx, map, tile, rx, ry, rotation, cx, cy);
    }

    // 4. Campfire packed-earth & cobblestone gathering ring.
    if (isCampfireTile) {
      ctx.drawImage(this.atlas.keepClearing, cx - HALF_TILE_W, cy - HALF_TILE_H);
    }

    // 5. Warm translucent ground fill under hovered tile (when no build tool active).
    if (isHovered) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy - HALF_TILE_H);
      ctx.lineTo(cx + HALF_TILE_W, cy);
      ctx.lineTo(cx, cy + HALF_TILE_H);
      ctx.lineTo(cx - HALF_TILE_W, cy);
      ctx.closePath();
      ctx.fillStyle = tile.buildable ? 'rgba(218, 180, 74, 0.22)' : 'rgba(205, 118, 72, 0.22)';
      ctx.fill();
      ctx.restore();
    }
  }

  private drawBuildingEntity(
    ctx: CanvasRenderingContext2D,
    state: Readonly<SimState>,
    building: Readonly<Building>,
    isSelected: boolean,
    fortificationTiles: ReadonlySet<number>,
    rotation: CameraRotation,
  ): void {
    const metrics = getRotatedFootprintMetrics(
      building.x,
      building.y,
      building.width,
      building.height,
      rotation,
      state.map.width,
      state.map.height,
    );
    const elev = getFootprintElevation(
      state.map,
      building.x,
      building.y,
      building.width,
      building.height,
    );
    const center = gridToScreen(metrics.rxCenter, metrics.ryCenter, elev);
    const bx = Math.round(center.x);
    const by = Math.round(center.y);

    // Subtle medieval gold footprint ring if the player selected this building
    if (isSelected) {
      this.drawFootprintDiamond(
        ctx,
        bx,
        by,
        metrics.visualW,
        metrics.visualH,
        'rgba(212, 175, 55, 0.16)',
        '#f2d36b',
        2,
      );
    }

    const visualOrientation = getVisualOrientation(building.orientation ?? 'ew', rotation);
    const sprite = this.buildingAtlas.getBuildingSprite(
      building.type,
      building.growthStage,
      visualOrientation,
    );
    ctx.drawImage(sprite.canvas, bx - sprite.anchorX, by - sprite.anchorY);

    // Live building-specific animations & dynamic resource overlays
    switch (building.type) {
      case 'keep': {
        const bannerFrame = getAnimFrame(this.animTime, 6.2, this.atlas.bannerFrames.length);
        const banner = this.atlas.bannerFrames[bannerFrame];
        const rx = bx + KEEP_BANNER_OFFSET.x;
        const ry = by + KEEP_BANNER_OFFSET.y;
        ctx.drawImage(banner.canvas, rx - banner.anchorX, ry - banner.anchorY);
        break;
      }

      case 'square_tower': {
        const bannerFrame = getAnimFrame(this.animTime, 6.2, this.atlas.bannerFrames.length);
        const banner = this.atlas.bannerFrames[bannerFrame];
        const rx = bx + SQUARE_TOWER_BANNER_OFFSET.x;
        const ry = by + SQUARE_TOWER_BANNER_OFFSET.y;
        ctx.drawImage(banner.canvas, rx - banner.anchorX, ry - banner.anchorY);
        break;
      }

      case 'great_tower': {
        const bannerFrame = getAnimFrame(this.animTime, 6.2, this.atlas.bannerFrames.length);
        const banner = this.atlas.bannerFrames[bannerFrame];
        const rx = bx + GREAT_TOWER_BANNER_OFFSET.x;
        const ry = by + GREAT_TOWER_BANNER_OFFSET.y;
        ctx.drawImage(banner.canvas, rx - banner.anchorX, ry - banner.anchorY);
        break;
      }

      case 'stockpile': {
        drawStockpileDeckDetail(ctx, bx, by);
        drawStockpileGoods(ctx, state.resources, bx, by);
        drawStockpileGoodsDetail(ctx, state.resources, bx, by);
        break;
      }

      case 'granary': {
        drawGranaryGoods(ctx, state.resources, bx, by);
        break;
      }

      case 'mill': {
        const angle = this.windmillAngles.get(building.id) ?? 0;
        drawWindmillSails(ctx, bx, by, angle);
        break;
      }

      case 'bakery': {
        if (building.active) {
          drawBakeryOvenGlow(ctx, bx, by, this.animTime);
        }
        break;
      }

      case 'stone_wall': {
        const mw = state.map.width;
        const mh = state.map.height;
        const hasFort = (tx: number, ty: number): boolean =>
          tx >= 0 && ty >= 0 && tx < mw && ty < mh && fortificationTiles.has(ty * mw + tx);
        const canonicalNeighbors: WallNeighbors = {
          n: hasFort(building.x, building.y - 1),
          s: hasFort(building.x, building.y + 1),
          e: hasFort(building.x + 1, building.y),
          w: hasFort(building.x - 1, building.y),
        };
        const visualNeighbors = rotateWallNeighbors(canonicalNeighbors, rotation);
        if (visualNeighbors.n || visualNeighbors.s || visualNeighbors.e || visualNeighbors.w) {
          drawWallConnectors(ctx, bx, by, visualNeighbors);
        }
        break;
      }

      case 'gatehouse': {
        const targetOpen = building.gateOpen === false ? 0 : 1;
        const openAmount = this.gatehouseOpenProgress.get(building.id) ?? targetOpen;
        drawGatehousePortcullis(ctx, bx, by, openAmount, visualOrientation);
        if (Math.abs(targetOpen - openAmount) > 0.02) {
          this.drawGatehouseChainGlints(
            ctx,
            bx,
            by,
            openAmount,
            targetOpen < openAmount,
            visualOrientation,
          );
        }
        break;
      }

      case 'armoury': {
        drawArmouryWeapons(ctx, state.resources, bx, by);
        break;
      }

      case 'blacksmith': {
        if (building.active) {
          drawBlacksmithForgeGlow(ctx, bx, by, this.animTime);
        }
        break;
      }

      case 'brazier': {
        this.drawBrazierFlames(ctx, bx, by, building.id);
        break;
      }
    }

    // Structural damage cracks, siege fire tongues, and compact HP bar when damaged
    if (building.hp < building.maxHp && building.maxHp > 0) {
      this.drawBuildingDamageOverlay(ctx, bx, by, building, sprite.anchorY);
    }
  }

  private drawBrazierFlames(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    buildingId: number,
  ): void {
    const t = this.animTime * 9.5 + buildingId * 1.73;
    const fx = bx;
    const fy = by - 16.5;

    ctx.save();

    // Warm radial glow pool around & above the wrought-iron cauldron
    const pulse = 0.88 + 0.12 * Math.sin(t * 1.3);
    const glowRadius = 28 * pulse;
    const grad = ctx.createRadialGradient(fx, fy - 4, 2, fx, fy - 4, glowRadius);
    grad.addColorStop(0, 'rgba(255, 200, 82, 0.42)');
    grad.addColorStop(0.45, 'rgba(255, 114, 26, 0.24)');
    grad.addColorStop(1, 'rgba(255, 72, 10, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy - 4, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Three flickering orange-gold fire tongues swaying from the coal bed
    const tongues = [
      { ox: -4.2, w: 4.5, h: 11 + Math.sin(t * 1.7) * 2.5, sway: Math.cos(t * 1.3) * 1.8 },
      { ox: 0.2, w: 5.5, h: 14.5 + Math.cos(t * 1.9) * 3.0, sway: Math.sin(t * 1.5) * 2.1 },
      { ox: 4.2, w: 4.2, h: 10.5 + Math.sin(t * 2.1 + 1.2) * 2.2, sway: Math.cos(t * 1.6 + 0.7) * 1.7 },
    ];

    for (const tg of tongues) {
      const baseX = fx + tg.ox;
      const tipX = baseX + tg.sway;
      const tipY = fy - tg.h;

      // Outer crimson-orange flame tongue
      ctx.fillStyle = 'rgba(235, 78, 18, 0.88)';
      ctx.beginPath();
      ctx.moveTo(baseX - tg.w * 0.55, fy);
      ctx.quadraticCurveTo(baseX - tg.w * 0.35, fy - tg.h * 0.55, tipX, tipY);
      ctx.quadraticCurveTo(baseX + tg.w * 0.35, fy - tg.h * 0.55, baseX + tg.w * 0.55, fy);
      ctx.closePath();
      ctx.fill();

      // Inner bright gold flame core
      ctx.fillStyle = 'rgba(255, 204, 68, 0.94)';
      ctx.beginPath();
      ctx.moveTo(baseX - tg.w * 0.28, fy - 0.5);
      ctx.quadraticCurveTo(baseX - tg.w * 0.14, fy - tg.h * 0.45, tipX * 0.92 + baseX * 0.08, tipY + tg.h * 0.28);
      ctx.quadraticCurveTo(baseX + tg.w * 0.14, fy - tg.h * 0.45, baseX + tg.w * 0.28, fy - 0.5);
      ctx.closePath();
      ctx.fill();
    }

    // Rising incandescent ember sparks
    for (let i = 0; i < 3; i++) {
      const sparkPhase = (this.animTime * 1.4 + buildingId * 0.37 + i * 0.33) % 1;
      const sx = fx + Math.sin(t * 0.8 + i * 2.4) * 5.5;
      const sy = fy - 8 - sparkPhase * 15;
      const alpha = (1 - sparkPhase) * 0.9;
      ctx.fillStyle = `rgba(255, 224, 118, ${alpha.toFixed(2)})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), 1.6, 1.6);
    }

    ctx.restore();
  }

  private drawGatehouseChainGlints(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    openAmount: number,
    isClosing: boolean,
    orientation: BuildingOrientation,
  ): void {
    const geom = getGatehouseArchGeometry(orientation);
    const baseX = bx + geom.offsetX;
    const baseY = by + geom.offsetY;
    const archTop = 19.5;
    const bottomZ = 1 + Math.max(0, Math.min(1, openAmount)) * 15.5;
    const chainSpans: readonly number[] = [-0.24, 0.24];

    const archPt = (span: number, z: number): { x: number; y: number } => {
      const dx = span * 32;
      return {
        x: baseX + dx,
        y: baseY - geom.slantDir * dx * 0.5 - z,
      };
    };

    ctx.save();
    for (let c = 0; c < chainSpans.length; c++) {
      const span = chainSpans[c];
      const topPt = archPt(span, archTop);
      const gratePt = archPt(span, Math.min(archTop - 1, bottomZ + 2));

      // Subtle iron hoist chain strand inside the archway grooves
      ctx.strokeStyle = 'rgba(46, 48, 52, 0.78)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(topPt.x, topPt.y);
      ctx.lineTo(gratePt.x, gratePt.y);
      ctx.stroke();

      // Animated steel chain link specular glints sliding with portcullis direction
      const phaseSpeed = isClosing ? -3.4 : 1.9;
      for (let g = 0; g < 3; g++) {
        const rawT = (this.animTime * phaseSpeed + openAmount * 2.2 + g * 0.34 + c * 0.17) % 1;
        const frac = rawT < 0 ? rawT + 1 : rawT;
        const z = bottomZ + 1.5 + frac * Math.max(1.5, archTop - bottomZ - 2);
        if (z > archTop - 0.5) continue;
        const pt = archPt(span, z);
        const glintAlpha = 0.5 + 0.45 * Math.sin(frac * Math.PI);
        ctx.fillStyle = isClosing
          ? `rgba(255, 228, 168, ${glintAlpha.toFixed(3)})`
          : `rgba(222, 234, 246, ${glintAlpha.toFixed(3)})`;
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2);
      }
    }
    ctx.restore();
  }

  private drawRubblePatches(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    rubble: readonly RubblePatch[],
    bounds: { minX: number; maxX: number; minY: number; maxY: number },
    rotation: CameraRotation,
  ): void {
    ctx.save();
    for (let i = 0; i < rubble.length; i++) {
      const patch = rubble[i];
      if (
        patch.x < bounds.minX - 1 ||
        patch.x > bounds.maxX + 1 ||
        patch.y < bounds.minY - 1 ||
        patch.y > bounds.maxY + 1
      ) {
        continue;
      }
      const tile = getTile(map, patch.x, patch.y);
      const elev = tile ? tile.elevation : 1;
      const center = gridToScreenRotated(patch.x, patch.y, elev, rotation, map.width, map.height);
      const cx = Math.round(center.x);
      const cy = Math.round(center.y);
      const v = patch.variant;

      // Dusty masonry debris shadow base
      ctx.fillStyle = 'rgba(42, 37, 30, 0.36)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 1, 21, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dusty powdered limestone scatter
      ctx.fillStyle = 'rgba(164, 156, 140, 0.45)';
      ctx.beginPath();
      ctx.ellipse(cx + (v - 1.5) * 2, cy, 16, 7, 0.1, 0, Math.PI * 2);
      ctx.fill();

      // Charred oak beam splinters
      ctx.strokeStyle = '#3c2a1b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 11 + v * 2, cy - 2);
      ctx.lineTo(cx + 6 - v, cy + 4);
      ctx.moveTo(cx - 4, cy + 5);
      ctx.lineTo(cx + 12 - v * 2, cy - 3);
      ctx.stroke();

      ctx.strokeStyle = '#6c4d2f';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - 10 + v * 2, cy - 2);
      ctx.lineTo(cx + 5 - v, cy + 3);
      ctx.stroke();

      // Jagged grey ashlar stone chunks (varied deterministically by variant & coords)
      const chunks: ReadonlyArray<readonly [number, number, number, number]> = [
        [-11 + (v % 3) * 2, -4, 7, 5],
        [-2 + ((v + 1) % 3) * 2, -6, 8, 5],
        [7 - (v % 2) * 3, -2, 6, 4],
        [-7 + ((v + 2) % 3) * 2, 2, 7, 4],
        [2 - (v % 3), 3, 8, 5],
        [10 - (v % 3) * 2, 2, 5, 3],
      ];

      for (let c = 0; c < chunks.length; c++) {
        const [ox, oy, w, h] = chunks[c];
        const sx = cx + ox;
        const sy = cy + oy;
        ctx.fillStyle = '#26231e';
        ctx.fillRect(sx - 1, sy - 1, w + 2, h + 2);
        ctx.fillStyle = c % 2 === 0 ? '#8c877c' : '#746f65';
        ctx.fillRect(sx, sy, w, h);
        ctx.fillStyle = '#b6b0a3';
        ctx.fillRect(sx, sy, Math.max(2, w - 2), 1.5);
      }

      // Fine scattered stone pebbles
      ctx.fillStyle = '#9c9689';
      ctx.fillRect(cx - 15 + v * 2, cy + 1, 2, 2);
      ctx.fillRect(cx + 14 - v, cy - 4, 2, 2);
      ctx.fillRect(cx + 1, cy - 8, 2, 1.5);
      ctx.fillRect(cx - 1, cy + 7, 2, 1.5);
    }
    ctx.restore();
  }

  private drawBuildingDamageOverlay(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    building: Readonly<Building>,
    spriteAnchorY: number,
  ): void {
    const ratio = Math.max(0, Math.min(1, building.hp / Math.max(1, building.maxHp)));
    const span = Math.max(1, Math.max(building.width, building.height));
    const spreadX = 8 + span * 7;
    const baseY = by - Math.min(28, 12 + span * 5);

    ctx.save();

    // 1. Progressive dark masonry cracks when HP < 75%
    if (ratio < 0.75) {
      const heavy = ratio < 0.45;
      const crackCount = heavy ? 3 : 2;
      for (let c = 0; c < crackCount; c++) {
        const ox = (c - (crackCount - 1) * 0.5) * (spreadX * 0.65);
        const oy = baseY + (c % 2) * 6;
        const dir = c % 2 === 0 ? 1 : -1;

        // Pale chipped mortar edge
        ctx.strokeStyle = 'rgba(204, 198, 184, 0.45)';
        ctx.lineWidth = heavy ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(bx + ox + 1, oy - 7);
        ctx.lineTo(bx + ox + dir * 4 + 1, oy - 1);
        ctx.lineTo(bx + ox - dir * 2 + 1, oy + 4);
        ctx.lineTo(bx + ox + dir * 5 + 1, oy + 10);
        ctx.stroke();

        // Deep charcoal masonry fissure
        ctx.strokeStyle = 'rgba(18, 14, 11, 0.88)';
        ctx.lineWidth = heavy ? 1.8 : 1.2;
        ctx.beginPath();
        ctx.moveTo(bx + ox, oy - 7);
        ctx.lineTo(bx + ox + dir * 4, oy - 1);
        ctx.lineTo(bx + ox - dir * 2, oy + 4);
        ctx.lineTo(bx + ox + dir * 5, oy + 10);
        ctx.stroke();
      }
    }

    // 2. Heavy scorching + flickering animated orange/gold fire tongues when HP < 45%
    if (ratio < 0.45) {
      const flameCount = Math.min(4, 1 + span);
      for (let f = 0; f < flameCount; f++) {
        const fx = bx + (f - (flameCount - 1) * 0.5) * (spreadX * 0.58);
        const fy = baseY + 4 + ((f * 7 + building.id) % 6) - 3;
        const phase = this.animTime * 11 + building.id * 1.7 + f * 2.1;
        const sway = Math.sin(phase) * 2.6;
        const height = 11 + Math.sin(phase * 1.45) * 3.5;

        // Soft warm fire glow halo
        const glow = ctx.createRadialGradient(fx, fy - height * 0.3, 1, fx, fy - height * 0.3, 14);
        glow.addColorStop(0, 'rgba(255, 166, 48, 0.34)');
        glow.addColorStop(1, 'rgba(220, 62, 18, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(fx, fy - height * 0.3, 14, 0, Math.PI * 2);
        ctx.fill();

        // Outer crimson-orange flame tongue
        ctx.fillStyle = 'rgba(232, 74, 24, 0.92)';
        ctx.beginPath();
        ctx.moveTo(fx - 4.5, fy);
        ctx.quadraticCurveTo(fx - 4, fy - height * 0.55, fx + sway, fy - height);
        ctx.quadraticCurveTo(fx + 4.5, fy - height * 0.55, fx + 4.5, fy);
        ctx.closePath();
        ctx.fill();

        // Inner bright gold-yellow core tongue
        ctx.fillStyle = 'rgba(255, 214, 78, 0.95)';
        ctx.beginPath();
        ctx.moveTo(fx - 2.3, fy - 0.5);
        ctx.quadraticCurveTo(fx - 1.8, fy - height * 0.4, fx + sway * 0.7, fy - height * 0.68);
        ctx.quadraticCurveTo(fx + 2.2, fy - height * 0.4, fx + 2.3, fy - 0.5);
        ctx.closePath();
        ctx.fill();

        // Rising ember spark
        const sparkLift = ((this.animTime * 18 + f * 7 + building.id * 3) % 14);
        ctx.fillStyle = 'rgba(255, 232, 130, 0.85)';
        ctx.fillRect(Math.round(fx + sway * 0.9), Math.round(fy - height - sparkLift * 0.5), 1.5, 1.5);
      }
    }

    // 3. Clean compact building HP bar above damaged structure
    const barW = Math.min(44, 18 + span * 8);
    const barH = 4;
    const barX = Math.round(bx - barW * 0.5);
    const barY = Math.round(by - Math.max(28, spriteAnchorY * 0.82));

    ctx.fillStyle = '#14100c';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    ctx.fillStyle = '#362b24';
    ctx.fillRect(barX, barY, barW, barH);

    let fill = '#58cf68';
    if (ratio <= 0.35) {
      fill = '#e0423a';
    } else if (ratio <= 0.65) {
      fill = '#e8b23a';
    }
    ctx.fillStyle = fill;
    ctx.fillRect(barX, barY, Math.max(1, Math.round(barW * ratio)), barH);

    ctx.restore();
  }

  private drawCampfireEntity(ctx: CanvasRenderingContext2D, fx: number, fy: number): void {
    // Flickering warm firelight glow cast across the campfire circle
    const flicker = 0.88 + 0.12 * Math.sin(this.animTime * 11.5) * Math.cos(this.animTime * 6.3);
    const glowRadius = 38 * flicker;
    const grad = ctx.createRadialGradient(fx, fy - 2, 2, fx, fy - 2, glowRadius);
    grad.addColorStop(0, 'rgba(255, 168, 52, 0.36)');
    grad.addColorStop(0.55, 'rgba(228, 102, 28, 0.15)');
    grad.addColorStop(1, 'rgba(228, 102, 28, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(fx, fy - 2, glowRadius, 0, Math.PI * 2);
    ctx.fill();

    // Animated dancing campfire flames
    const fireFrame = getAnimFrame(this.animTime, 8.5, this.atlas.campfireFrames.length);
    const fire = this.atlas.campfireFrames[fireFrame];
    ctx.drawImage(fire.canvas, fx - fire.anchorX, fy - fire.anchorY);

    // Rising glowing ember sparks above the campfire
    for (const e of this.embers) {
      const alpha = Math.max(0, 1 - e.life / e.maxLife);
      ctx.fillStyle =
        alpha > 0.5
          ? `rgba(255, 224, 120, ${(alpha * 0.95).toFixed(3)})`
          : `rgba(235, 106, 36, ${(alpha * 0.85).toFixed(3)})`;
      ctx.fillRect(Math.round(fx + e.x), Math.round(fy - 12 + e.y), e.size, e.size);
    }
  }

  private drawVisualEffects(
    ctx: CanvasRenderingContext2D,
    state: Readonly<SimState>,
    rotation: CameraRotation,
  ): void {
    const effects = state.effects;
    if (effects.length === 0) return;

    ctx.save();
    for (let i = 0; i < effects.length; i++) {
      const fx = effects[i];
      if (fx.maxAge <= 0) continue;
      const t = Math.max(0, Math.min(1, fx.age / fx.maxAge));
      const elev = getInterpolatedElevation(state.map, fx.x, fx.y);
      const pos = gridToScreenRotated(
        fx.x,
        fx.y,
        elev,
        rotation,
        state.map.width,
        state.map.height,
      );
      this.drawSingleEffect(ctx, fx, pos.x, pos.y, t);
    }
    ctx.restore();
  }

  private drawSingleEffect(
    ctx: CanvasRenderingContext2D,
    fx: Readonly<VisualEffect>,
    sx: number,
    sy: number,
    t: number,
  ): void {
    const alpha = Math.max(0, 1 - t);

    switch (fx.kind) {
      case 'woodchips': {
        // Flying brown/tan timber splinters arcing outward & falling
        for (let p = 0; p < 5; p++) {
          const seed = fx.id * 17 + p * 31;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 10 + (seed % 12);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 10 - (14 + (p % 3) * 4) * t + 26 * t * t;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(189, 146, 92, ${alpha.toFixed(3)})`
              : `rgba(122, 82, 44, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), 3, 2);
        }
        break;
      }

      case 'stonechips': {
        // Pale grey limestone sparks bursting outward
        for (let p = 0; p < 6; p++) {
          const seed = fx.id * 23 + p * 43;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 12 + (seed % 14);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 12 - (16 + (p % 3) * 4) * t + 28 * t * t;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(222, 218, 208, ${alpha.toFixed(3)})`
              : `rgba(148, 143, 134, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
        }
        break;
      }

      case 'dust': {
        // Expanding warm construction / demolition dust clouds
        for (let p = 0; p < 6; p++) {
          const a = (p / 6) * Math.PI * 2 + (fx.id % 5) * 0.4;
          const dist = (8 + t * 24) * (0.75 + (p % 2) * 0.35);
          const r = 5 + t * 11;
          const px = sx + Math.cos(a) * dist;
          const py = sy - 4 + Math.sin(a) * dist * 0.5 - t * 10;
          ctx.fillStyle = `rgba(196, 178, 144, ${(alpha * 0.55).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, r, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'smoke': {
        // Soft billowing smoke puffs rising from active bakery chimney
        const driftX = sx - 16 + Math.sin(t * 4 + fx.id) * 5 + t * 10;
        const riseY = sy - 46 - t * 34;
        const radius = 3.5 + t * 7.5;
        ctx.fillStyle = `rgba(206, 200, 190, ${(alpha * 0.52).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(driftX, riseY, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(128, 122, 114, ${(alpha * 0.36).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(driftX - 2, riseY + 2, radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'resource_popup': {
        if (!fx.text) break;
        const fadeAlpha = t < 0.65 ? 1 : Math.max(0, (1 - t) / 0.35);
        const riseY = sy - 24 - t * 26;
        ctx.font = '700 12px "Palatino Linotype", Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 3;
        ctx.strokeStyle = `rgba(20, 15, 10, ${(fadeAlpha * 0.92).toFixed(3)})`;
        ctx.strokeText(fx.text, sx, riseY);
        ctx.fillStyle = `rgba(246, 222, 134, ${fadeAlpha.toFixed(3)})`;
        ctx.fillText(fx.text, sx, riseY);
        break;
      }

      case 'hit_spark': {
        // Bright steel-and-gold combat clash sparks bursting radially
        for (let p = 0; p < 6; p++) {
          const seed = fx.id * 37 + p * 53;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 12 + (seed % 14);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 14 + Math.sin(angle) * speed * 0.65 * t + 14 * t * t;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(255, 244, 180, ${alpha.toFixed(3)})`
              : `rgba(255, 178, 72, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
        }
        break;
      }

      case 'arrow_stick': {
        // Brief embedded feathered arrow sticking out of impact point
        const fade = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3);
        const angle = -1.15 + ((fx.id % 5) - 2) * 0.12;
        ctx.save();
        ctx.translate(sx, sy - 2);
        ctx.rotate(angle);
        ctx.strokeStyle = `rgba(168, 128, 72, ${fade.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(10, 0);
        ctx.stroke();
        ctx.fillStyle = `rgba(238, 232, 218, ${fade.toFixed(3)})`;
        ctx.fillRect(8, -2, 3, 4);
        ctx.restore();
        break;
      }

      case 'blood_hit': {
        // Subtle crimson combat droplets arcing briefly
        for (let p = 0; p < 5; p++) {
          const seed = fx.id * 41 + p * 29;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 7 + (seed % 9);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 11 - 6 * t + 18 * t * t;
          ctx.fillStyle = `rgba(182, 36, 32, ${(alpha * 0.85).toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
        }
        break;
      }

      case 'forge_spark': {
        // Bright orange-gold smithy anvil embers drifting upward
        for (let p = 0; p < 5; p++) {
          const seed = fx.id * 19 + p * 47;
          const driftX = (((seed % 20) - 10) * 1.4) * t + Math.sin(t * 9 + p) * 2.5;
          const riseY = -10 - (14 + (seed % 12)) * t;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(255, 214, 96, ${alpha.toFixed(3)})`
              : `rgba(245, 118, 32, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(sx + driftX), Math.round(sy + riseY), 2, 2);
        }
        break;
      }

      case 'rubble_collapse': {
        // Expanding dusty masonry cloud + tumbling limestone blocks & timber splinters
        for (let c = 0; c < 7; c++) {
          const a = (c / 7) * Math.PI * 2 + (fx.id % 5) * 0.35;
          const dist = (6 + t * 28) * (0.7 + (c % 2) * 0.35);
          const radius = 6 + t * 14;
          const px = sx + Math.cos(a) * dist;
          const py = sy - 6 + Math.sin(a) * dist * 0.48 - t * 12;
          ctx.fillStyle = `rgba(176, 166, 148, ${(alpha * 0.56).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        for (let s = 0; s < 8; s++) {
          const seed = fx.id * 29 + s * 61;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 16 + (seed % 18);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 14 - (20 + (s % 4) * 5) * t + 38 * t * t;
          const sz = s % 3 === 0 ? 4 : 3;
          ctx.fillStyle =
            s % 3 === 0
              ? `rgba(120, 88, 52, ${alpha.toFixed(3)})`
              : s % 2 === 0
                ? `rgba(182, 176, 165, ${alpha.toFixed(3)})`
                : `rgba(116, 112, 104, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), sz, sz - 1);
        }
        break;
      }

      case 'boulder_impact': {
        // Shockwave dust ellipse ring + flying limestone chips + brief crush flash
        const rx = 6 + t * 28;
        const ry = 3 + t * 14;
        ctx.strokeStyle = `rgba(218, 206, 178, ${(alpha * 0.8).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 3.2 * alpha);
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (t < 0.25) {
          const flashAlpha = (1 - t / 0.25) * 0.55;
          ctx.fillStyle = `rgba(255, 232, 176, ${flashAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.ellipse(sx, sy - 2, 10 + t * 18, 5 + t * 9, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        for (let p = 0; p < 8; p++) {
          const seed = fx.id * 31 + p * 57;
          const angle = ((seed % 100) / 100) * Math.PI * 2;
          const speed = 14 + (seed % 20);
          const px = sx + Math.cos(angle) * speed * t;
          const py = sy - 8 - (18 + (p % 3) * 6) * t + 34 * t * t;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(202, 196, 184, ${alpha.toFixed(3)})`
              : `rgba(118, 112, 102, ${alpha.toFixed(3)})`;
          ctx.fillRect(Math.round(px), Math.round(py), 3, 2.5);
        }
        break;
      }

      case 'fire_flame': {
        // Rising flickering orange-yellow flame ember tongue
        const sway = Math.sin(t * 14 + fx.id) * 3.5;
        const riseY = sy - 10 - t * 20;
        const flameH = 10 * (1 - t * 0.55);
        const flameW = 4.2 * (1 - t * 0.5);

        ctx.fillStyle = `rgba(236, 84, 24, ${(alpha * 0.9).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx - flameW, riseY);
        ctx.quadraticCurveTo(sx - flameW * 0.8, riseY - flameH * 0.6, sx + sway, riseY - flameH);
        ctx.quadraticCurveTo(sx + flameW * 0.8, riseY - flameH * 0.6, sx + flameW, riseY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = `rgba(255, 218, 86, ${(alpha * 0.95).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(sx - flameW * 0.5, riseY);
        ctx.quadraticCurveTo(sx, riseY - flameH * 0.45, sx + sway * 0.6, riseY - flameH * 0.65);
        ctx.quadraticCurveTo(sx + flameW * 0.4, riseY - flameH * 0.4, sx + flameW * 0.5, riseY);
        ctx.closePath();
        ctx.fill();
        break;
      }

      case 'gate_dust': {
        // Warm billowing stone-dust cloud + subtle metallic iron sparks around gatehouse archway threshold
        const thresholdY = sy + 8;

        // Low expanding limestone threshold dust ring
        const ringRx = 10 + t * 24;
        const ringRy = 4.5 + t * 11;
        ctx.strokeStyle = `rgba(214, 198, 166, ${(alpha * 0.52).toFixed(3)})`;
        ctx.lineWidth = Math.max(1, 2.4 * alpha);
        ctx.beginPath();
        ctx.ellipse(sx, thresholdY, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Warm billowing stone-dust puffs spreading outward along the cobblestone threshold
        for (let p = 0; p < 8; p++) {
          const angle = (p / 8) * Math.PI * 2 + (fx.id % 7) * 0.31;
          const dist = (7 + t * 22) * (0.72 + (p % 3) * 0.18);
          const radius = 4.5 + t * 9.5;
          const px = sx + Math.cos(angle) * dist * 1.15;
          const py = thresholdY + Math.sin(angle) * dist * 0.44 - t * 9;
          ctx.fillStyle =
            p % 2 === 0
              ? `rgba(218, 202, 170, ${(alpha * 0.56).toFixed(3)})`
              : `rgba(178, 162, 134, ${(alpha * 0.48).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
        }

        // Subtle metallic portcullis chain/threshold sparks bursting off the iron grate
        if (t < 0.72) {
          const sparkAlpha = Math.max(0, 1 - t / 0.72);
          for (let s = 0; s < 6; s++) {
            const seed = fx.id * 43 + s * 67;
            const angle = ((seed % 100) / 100) * Math.PI * 2;
            const speed = 11 + (seed % 13);
            const px = sx + Math.cos(angle) * speed * t * 1.1;
            const py = thresholdY - 4 - (12 + (s % 3) * 4) * t + 26 * t * t;
            ctx.fillStyle =
              s % 2 === 0
                ? `rgba(255, 232, 162, ${(sparkAlpha * 0.95).toFixed(3)})`
                : `rgba(220, 232, 244, ${(sparkAlpha * 0.9).toFixed(3)})`;
            ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
          }
        }
        break;
      }
    }
  }

  private drawProjectiles(
    ctx: CanvasRenderingContext2D,
    state: Readonly<SimState>,
    rotation: CameraRotation,
  ): void {
    const projectiles = state.projectiles;
    ctx.save();

    for (let i = 0; i < projectiles.length; i++) {
      const p: Readonly<Projectile> = projectiles[i];
      const elev = getInterpolatedElevation(state.map, p.x, p.y);
      const ground = gridToScreenRotated(
        p.x,
        p.y,
        elev,
        rotation,
        state.map.width,
        state.map.height,
      );
      const heightPx = Math.max(0, p.z) * PROJECTILE_Z_SCALE;
      const sx = ground.x;
      const sy = ground.y - heightPx;

      const angle = getRotatedArrowAngle(p, rotation, state.map.width, state.map.height);

      if (p.kind === 'boulder') {
        // Heavier dark ground shadow beneath high-arc catapult boulder
        const shadowScale = Math.max(0.55, 1.15 - p.z * 0.08);
        const shadowAlpha = Math.max(0.18, 0.52 - p.z * 0.055);
        ctx.fillStyle = `rgba(12, 10, 8, ${shadowAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(ground.x, ground.y, 7.5 * shadowScale, 3.3 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();

        // Subtle trailing dust puffs along flight tangent behind the hurled boulder
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);
        ctx.fillStyle = 'rgba(190, 182, 166, 0.34)';
        ctx.beginPath();
        ctx.arc(-9, 0, 2.8, 0, Math.PI * 2);
        ctx.arc(-15, 0.8, 2.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Chunky shaded rotating medieval stone boulder
        const spin = p.progress * 11 + p.id * 1.3;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(spin);

        // Dark charcoal stone outline polygon
        ctx.fillStyle = '#1e1b17';
        ctx.beginPath();
        ctx.moveTo(-6.5, -2.5);
        ctx.lineTo(-2.5, -6.5);
        ctx.lineTo(4.0, -5.8);
        ctx.lineTo(6.8, -1.0);
        ctx.lineTo(5.2, 5.2);
        ctx.lineTo(-1.8, 6.4);
        ctx.lineTo(-6.2, 3.2);
        ctx.closePath();
        ctx.fill();

        // Mid-grey limestone core
        ctx.fillStyle = '#7e7970';
        ctx.beginPath();
        ctx.moveTo(-5.2, -2.0);
        ctx.lineTo(-2.0, -5.2);
        ctx.lineTo(3.2, -4.6);
        ctx.lineTo(5.4, -0.8);
        ctx.lineTo(4.0, 4.0);
        ctx.lineTo(-1.4, 5.0);
        ctx.lineTo(-5.0, 2.4);
        ctx.closePath();
        ctx.fill();

        // Shaded bottom-right facet
        ctx.fillStyle = '#534f48';
        ctx.beginPath();
        ctx.moveTo(-1.0, 0.5);
        ctx.lineTo(5.0, -0.5);
        ctx.lineTo(3.8, 3.8);
        ctx.lineTo(-1.4, 4.8);
        ctx.closePath();
        ctx.fill();

        // Sunlit top-left stone highlight facet
        ctx.fillStyle = '#bab4a7';
        ctx.beginPath();
        ctx.moveTo(-4.4, -1.6);
        ctx.lineTo(-1.8, -4.5);
        ctx.lineTo(2.0, -3.8);
        ctx.lineTo(0.2, -0.6);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      } else if (p.kind === 'bolt') {
        // Gleaming fast iron crossbow bolt with short dark fletching
        const shadowAlpha = Math.max(0.12, 0.34 - p.z * 0.045);
        ctx.fillStyle = `rgba(16, 14, 10, ${shadowAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(ground.x, ground.y, 3.6, 1.5, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);

        // Crisp silver-blue speed streak behind iron bolt
        ctx.strokeStyle =
          p.faction === 'player' ? 'rgba(204, 224, 245, 0.42)' : 'rgba(235, 96, 86, 0.38)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-16, 0);
        ctx.lineTo(-5, 0);
        ctx.stroke();

        // Heavy dark iron casing + gleaming steel quarrel shaft
        ctx.strokeStyle = '#181c22';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(5.5, 0);
        ctx.stroke();

        ctx.strokeStyle = '#aebbc7';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(4.5, 0);
        ctx.stroke();

        // Broad diamond steel bodkin tip
        ctx.fillStyle = '#edf4fa';
        ctx.beginPath();
        ctx.moveTo(3.8, -2.0);
        ctx.lineTo(8.2, 0);
        ctx.lineTo(3.8, 2.0);
        ctx.lineTo(4.8, 0);
        ctx.closePath();
        ctx.fill();

        // Short dark leather/iron-trimmed fletching
        ctx.fillStyle = p.faction === 'player' ? '#2c323a' : '#7a1c18';
        ctx.beginPath();
        ctx.moveTo(-6.2, -1.9);
        ctx.lineTo(-3.2, -0.5);
        ctx.lineTo(-4.4, 0);
        ctx.lineTo(-3.2, 0.5);
        ctx.lineTo(-6.2, 1.9);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      } else {
        // Ground shadow softens as arrow arcs higher
        const shadowAlpha = Math.max(0.12, 0.36 - p.z * 0.045);
        ctx.fillStyle = `rgba(16, 14, 10, ${shadowAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(ground.x, ground.y, 4.2, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(angle);

        // Subtle wind trail streak behind arrow (fiery orange-gold when flaming)
        if (p.isFlaming) {
          const trailGrad = ctx.createLinearGradient(-20, 0, 4, 0);
          trailGrad.addColorStop(0, 'rgba(255, 92, 18, 0)');
          trailGrad.addColorStop(0.5, 'rgba(255, 138, 32, 0.55)');
          trailGrad.addColorStop(1, 'rgba(255, 214, 96, 0.85)');
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(-20, 0);
          ctx.lineTo(4, 0);
          ctx.stroke();

          // Trailing ember sparks along flight vector
          const flicker = Math.sin(this.animTime * 28 + p.id * 1.9);
          ctx.fillStyle = 'rgba(255, 168, 48, 0.9)';
          ctx.fillRect(-11, flicker * 1.6 - 0.8, 2.2, 1.6);
          ctx.fillStyle = 'rgba(255, 224, 118, 0.85)';
          ctx.fillRect(-16, -flicker * 1.8 - 0.7, 1.8, 1.4);
          ctx.fillStyle = 'rgba(255, 96, 24, 0.75)';
          ctx.fillRect(-21, flicker * 1.2 - 0.6, 1.5, 1.2);
        } else {
          ctx.strokeStyle =
            p.faction === 'player' ? 'rgba(246, 238, 212, 0.28)' : 'rgba(235, 104, 92, 0.28)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-14, 0);
          ctx.lineTo(-6, 0);
          ctx.stroke();
        }

        // Dark contrast casing + wooden arrow shaft
        ctx.strokeStyle = '#24180d';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();

        ctx.strokeStyle = p.isFlaming ? '#e39a48' : '#c8a265';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(5, 0);
        ctx.stroke();

        // Gleaming steel arrowhead (or glowing fiery orange-gold flame head)
        if (p.isFlaming) {
          const glow = ctx.createRadialGradient(7.2, 0, 1, 7.2, 0, 8.5);
          glow.addColorStop(0, 'rgba(255, 242, 168, 0.95)');
          glow.addColorStop(0.45, 'rgba(255, 140, 28, 0.75)');
          glow.addColorStop(1, 'rgba(255, 72, 12, 0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(7.2, 0, 8.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ff6a18';
          ctx.beginPath();
          ctx.moveTo(2.5, -2.6);
          ctx.lineTo(10.5, 0);
          ctx.lineTo(2.5, 2.6);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ffdf73';
          ctx.beginPath();
          ctx.moveTo(4.2, -1.4);
          ctx.lineTo(8.8, 0);
          ctx.lineTo(4.2, 1.4);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#e5edf4';
          ctx.beginPath();
          ctx.moveTo(4.5, -1.8);
          ctx.lineTo(8.5, 0);
          ctx.lineTo(4.5, 1.8);
          ctx.closePath();
          ctx.fill();
        }

        // Feathered fletching (crisp white for player, blood crimson for enemy)
        ctx.fillStyle = p.faction === 'player' ? '#f7f2e4' : '#e0423a';
        ctx.beginPath();
        ctx.moveTo(-7.5, -2.5);
        ctx.lineTo(-3.5, -0.5);
        ctx.lineTo(-5.5, 0);
        ctx.lineTo(-3.5, 0.5);
        ctx.lineTo(-7.5, 2.5);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawOrderMarker(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    marker: Readonly<OrderMarkerOverlay>,
    rotation: CameraRotation,
  ): void {
    const duration = 0.7;
    if (marker.age >= duration) return;
    const t = Math.max(0, Math.min(1, marker.age / duration));
    const alpha = 1 - t;
    const elev = getInterpolatedElevation(map, marker.x, marker.y);
    const pos = gridToScreenRotated(marker.x, marker.y, elev, rotation, map.width, map.height);

    const rx = 8 + t * 18;
    const ry = 4 + t * 9;
    const strokeColor =
      marker.kind === 'attack'
        ? `rgba(242, 82, 74, ${alpha.toFixed(3)})`
        : `rgba(108, 240, 140, ${alpha.toFixed(3)})`;
    const fillColor =
      marker.kind === 'attack'
        ? `rgba(220, 48, 42, ${(alpha * 0.24).toFixed(3)})`
        : `rgba(74, 214, 118, ${(alpha * 0.22).toFixed(3)})`;

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Inner converging ring
    const irx = Math.max(2, 14 * (1 - t));
    const iry = Math.max(1, 7 * (1 - t));
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y, irx, iry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawWallLineGhost(
    ctx: CanvasRenderingContext2D,
    state: Readonly<SimState>,
    coords: readonly TileCoord[],
    rotation: CameraRotation,
  ): void {
    const map = state.map;
    const wallSprite = this.buildingAtlas.getBuildingSprite('stone_wall', 0);
    const stonePerWall = BUILDING_DEFS.stone_wall.cost.stone ?? 2;
    let remainingStone = state.resources.stone;
    let validCount = 0;

    ctx.save();
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const check = canPlaceBuilding(state, 'stone_wall', c.x, c.y);
      const canAffordThis = check.valid && remainingStone >= stonePerWall;
      if (canAffordThis) {
        remainingStone -= stonePerWall;
        validCount++;
      }

      const tile = getTile(map, c.x, c.y);
      const elev = tile ? tile.elevation : 1;
      const pos = gridToScreenRotated(c.x, c.y, elev, rotation, map.width, map.height);
      const cx = Math.round(pos.x);
      const cy = Math.round(pos.y);

      ctx.beginPath();
      ctx.moveTo(cx, cy - HALF_TILE_H);
      ctx.lineTo(cx + HALF_TILE_W, cy);
      ctx.lineTo(cx, cy + HALF_TILE_H);
      ctx.lineTo(cx - HALF_TILE_W, cy);
      ctx.closePath();
      ctx.fillStyle = canAffordThis ? 'rgba(68, 178, 86, 0.38)' : 'rgba(208, 56, 48, 0.42)';
      ctx.fill();
      ctx.strokeStyle = canAffordThis ? '#74e386' : '#f26a62';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.globalAlpha = canAffordThis ? 0.72 : 0.36;
      ctx.drawImage(wallSprite.canvas, cx - wallSprite.anchorX, cy - wallSprite.anchorY);
      ctx.globalAlpha = 1;
    }

    // Total Stone cost badge floating above the drag end tile
    const last = coords[coords.length - 1];
    const lastTile = getTile(map, last.x, last.y);
    const lastPos = gridToScreenRotated(
      last.x,
      last.y,
      lastTile ? lastTile.elevation : 1,
      rotation,
      map.width,
      map.height,
    );
    const totalStone = validCount * stonePerWall;
    const label =
      validCount > 0
        ? `${validCount} Wall${validCount === 1 ? '' : 's'} · ${totalStone} Stone`
        : 'Cannot build walls here';
    this.drawWorldBadge(
      ctx,
      Math.round(lastPos.x),
      Math.round(lastPos.y) - 44,
      label,
      validCount > 0 ? '#74e386' : '#f26a62',
      validCount > 0 ? '#e6fae9' : '#ffd9d6',
    );
    ctx.restore();
  }

  private drawSelectionBox(
    ctx: CanvasRenderingContext2D,
    box: Readonly<SelectionBoxOverlay>,
  ): void {
    const x = Math.min(box.x0, box.x1);
    const y = Math.min(box.y0, box.y1);
    const w = Math.abs(box.x1 - box.x0);
    const h = Math.abs(box.y1 - box.y0);
    if (w < 2 && h < 2) return;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = 'rgba(72, 212, 114, 0.16)';
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = 'rgba(14, 24, 16, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);

    ctx.strokeStyle = '#7bf296';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
  }

  private drawPlacementGhost(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    type: BuildingType,
    tx: number,
    ty: number,
    check: PlacementCheck,
    orientation: BuildingOrientation = 'ew',
    rotation: CameraRotation = 0,
  ): void {
    const def = BUILDING_DEFS[type];
    const fillCol = check.valid ? 'rgba(68, 178, 86, 0.34)' : 'rgba(208, 56, 48, 0.38)';
    const strokeCol = check.valid ? '#74e386' : '#f26a62';

    // 1. Highlight every individual tile in the building's footprint
    ctx.save();
    for (let dy = 0; dy < def.height; dy++) {
      for (let dx = 0; dx < def.width; dx++) {
        const gx = tx + dx;
        const gy = ty + dy;
        const tile = getTile(map, gx, gy);
        const elev = tile ? tile.elevation : 1;
        const pos = gridToScreenRotated(gx, gy, elev, rotation, map.width, map.height);
        const cx = Math.round(pos.x);
        const cy = Math.round(pos.y);

        ctx.beginPath();
        ctx.moveTo(cx, cy - HALF_TILE_H);
        ctx.lineTo(cx + HALF_TILE_W, cy);
        ctx.lineTo(cx, cy + HALF_TILE_H);
        ctx.lineTo(cx - HALF_TILE_W, cy);
        ctx.closePath();
        ctx.fillStyle = fillCol;
        ctx.fill();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // 2. Render semi-transparent building preview sprite anchored cleanly to rotated footprint center
    const metrics = getRotatedFootprintMetrics(
      tx,
      ty,
      def.width,
      def.height,
      rotation,
      map.width,
      map.height,
    );
    const elev = getFootprintElevation(map, tx, ty, def.width, def.height);
    const center = gridToScreen(metrics.rxCenter, metrics.ryCenter, elev);
    const bx = Math.round(center.x);
    const by = Math.round(center.y);

    const visualOrientation = getVisualOrientation(orientation, rotation);
    const sprite = this.buildingAtlas.getBuildingSprite(
      type,
      type === 'apple_orchard' || type === 'wheat_farm' ? 3 : 0,
      visualOrientation,
    );
    ctx.globalAlpha = check.valid ? 0.74 : 0.45;
    ctx.drawImage(sprite.canvas, bx - sprite.anchorX, by - sprite.anchorY);
    if (type === 'mill') {
      drawWindmillSails(ctx, bx, by, this.animTime * 0.5);
    } else if (type === 'gatehouse') {
      drawGatehousePortcullis(ctx, bx, by, 0.25, visualOrientation);
    }
    ctx.globalAlpha = 1;

    // 3. Invalid reason badge floating above placement cursor when blocked
    if (!check.valid && check.reason) {
      this.drawWorldBadge(ctx, bx, by - 58, check.reason, '#9e2f2b', '#f8d7d4');
    }

    // 4. Crisp parchment rotation tooltip badge below rotatable fortification ghosts
    if (type === 'gatehouse' || type === 'stone_stairs') {
      const orientText = orientation === 'ns' ? 'N-S Wall' : 'E-W Wall';
      const badgeY = by + (def.width + def.height) * 8 + 16;
      this.drawParchmentBadge(ctx, bx, badgeY, `R / Mid-Click to Rotate · ${orientText}`);
    }

    ctx.restore();
  }

  private drawDemolishOverlay(
    ctx: CanvasRenderingContext2D,
    state: Readonly<SimState>,
    tx: number,
    ty: number,
    rotation: CameraRotation,
  ): void {
    const building = getBuildingAt(state, tx, ty);
    ctx.save();

    if (building) {
      const def = BUILDING_DEFS[building.type];
      const canDemolish = def.buildableByPlayer;
      const fillCol = canDemolish ? 'rgba(214, 52, 46, 0.38)' : 'rgba(160, 128, 72, 0.28)';
      const strokeCol = canDemolish ? '#ff6b63' : '#d8b468';

      for (let dy = 0; dy < building.height; dy++) {
        for (let dx = 0; dx < building.width; dx++) {
          const tile = getTile(state.map, building.x + dx, building.y + dy);
          const elev = tile ? tile.elevation : 1;
          const pos = gridToScreenRotated(
            building.x + dx,
            building.y + dy,
            elev,
            rotation,
            state.map.width,
            state.map.height,
          );
          const cx = Math.round(pos.x);
          const cy = Math.round(pos.y);

          ctx.beginPath();
          ctx.moveTo(cx, cy - HALF_TILE_H);
          ctx.lineTo(cx + HALF_TILE_W, cy);
          ctx.lineTo(cx, cy + HALF_TILE_H);
          ctx.lineTo(cx - HALF_TILE_W, cy);
          ctx.closePath();
          ctx.fillStyle = fillCol;
          ctx.fill();
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }

      const metrics = getRotatedFootprintMetrics(
        building.x,
        building.y,
        building.width,
        building.height,
        rotation,
        state.map.width,
        state.map.height,
      );
      const elev = getFootprintElevation(
        state.map,
        building.x,
        building.y,
        building.width,
        building.height,
      );
      const center = gridToScreen(metrics.rxCenter, metrics.ryCenter, elev);
      const refundParts: string[] = [];
      if (def.cost.wood && def.cost.wood >= 2) refundParts.push(`+${Math.floor(def.cost.wood * 0.5)} Wood`);
      if (def.cost.stone && def.cost.stone >= 2) refundParts.push(`+${Math.floor(def.cost.stone * 0.5)} Stone`);
      if (def.cost.gold && def.cost.gold >= 2) refundParts.push(`+${Math.floor(def.cost.gold * 0.5)} Gold`);
      const refundText = refundParts.length > 0 ? ` (${refundParts.join(', ')})` : '';
      const label = canDemolish
        ? `Demolish ${def.name}${refundText}`
        : `${def.name} cannot be demolished`;
      this.drawWorldBadge(
        ctx,
        Math.round(center.x),
        Math.round(center.y) - 52,
        label,
        canDemolish ? '#9e2f2b' : '#5e4c2e',
        '#fff2df',
      );
    } else {
      const tile = getTile(state.map, tx, ty);
      if (tile) {
        const pos = gridToScreenRotated(
          tile.x,
          tile.y,
          tile.elevation,
          rotation,
          state.map.width,
          state.map.height,
        );
        this.drawFootprintDiamond(
          ctx,
          Math.round(pos.x),
          Math.round(pos.y),
          1,
          1,
          'rgba(214, 52, 46, 0.16)',
          '#e86e68',
          1.5,
        );
      }
    }

    ctx.restore();
  }

  private drawFootprintDiamond(
    ctx: CanvasRenderingContext2D,
    bx: number,
    by: number,
    w: number,
    h: number,
    fill: string,
    stroke: string,
    lineWidth: number,
  ): void {
    const nX = bx + (h - w) * 16;
    const nY = by - (w + h) * 8;
    const eX = bx + (w + h) * 16;
    const eY = by + (w - h) * 8;
    const sX = bx + (w - h) * 16;
    const sY = by + (w + h) * 8;
    const wX = bx - (w + h) * 16;
    const wY = by + (h - w) * 8;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(nX, nY);
    ctx.lineTo(eX, eY);
    ctx.lineTo(sX, sY);
    ctx.lineTo(wX, wY);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.restore();
  }

  private drawWorldBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
    borderColor: string,
    textColor: string,
  ): void {
    ctx.save();
    ctx.font = '600 11px Inter, -apple-system, sans-serif';
    const metrics = ctx.measureText(text);
    const padX = 8;
    const boxW = Math.ceil(metrics.width + padX * 2);
    const boxH = 22;
    const rx = Math.round(x - boxW * 0.5);
    const ry = Math.round(y - boxH * 0.5);

    ctx.fillStyle = 'rgba(24, 19, 15, 0.92)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.5;
    ctx.fillRect(rx, ry, boxW, boxH);
    ctx.strokeRect(rx, ry, boxW, boxH);

    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private drawParchmentBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    text: string,
  ): void {
    ctx.save();
    ctx.font = '700 10.5px "Palatino Linotype", Georgia, serif';
    const metrics = ctx.measureText(text);
    const padX = 8;
    const boxW = Math.ceil(metrics.width + padX * 2);
    const boxH = 20;
    const rx = Math.round(x - boxW * 0.5);
    const ry = Math.round(y - boxH * 0.5);

    ctx.fillStyle = 'rgba(20, 14, 9, 0.55)';
    ctx.fillRect(rx + 1, ry + 2, boxW, boxH);

    ctx.fillStyle = 'rgba(236, 222, 192, 0.95)';
    ctx.strokeStyle = '#6c4f27';
    ctx.lineWidth = 1.5;
    ctx.fillRect(rx, ry, boxW, boxH);
    ctx.strokeRect(rx, ry, boxW, boxH);

    ctx.strokeStyle = 'rgba(255, 248, 228, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx + 1.5, ry + 1.5, boxW - 3, boxH - 3);

    ctx.fillStyle = '#26190e';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private drawShorelineFoam(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    tile: Tile,
    rx: number,
    ry: number,
    rotation: CameraRotation,
    cx: number,
    cy: number,
  ): void {
    const nwOrig = unrotateGrid(rx, ry - 1, rotation, map.width, map.height);
    const neOrig = unrotateGrid(rx - 1, ry, rotation, map.width, map.height);
    const swOrig = unrotateGrid(rx, ry + 1, rotation, map.width, map.height);
    const seOrig = unrotateGrid(rx + 1, ry, rotation, map.width, map.height);
    const nw = getTile(map, Math.round(nwOrig.gx), Math.round(nwOrig.gy));
    const ne = getTile(map, Math.round(neOrig.gx), Math.round(neOrig.gy));
    const sw = getTile(map, Math.round(swOrig.gx), Math.round(swOrig.gy));
    const se = getTile(map, Math.round(seOrig.gx), Math.round(seOrig.gy));

    const pulse = 0.26 + 0.16 * Math.sin(this.animTime * 2.4 + tile.x * 0.7 + tile.y * 0.5);
    ctx.save();
    ctx.strokeStyle = `rgba(186, 219, 224, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 1.5;

    if (ne && ne.terrain !== 'water') {
      ctx.beginPath();
      ctx.moveTo(cx - HALF_TILE_W + 3, cy - 1);
      ctx.lineTo(cx - 2, cy - HALF_TILE_H + 2);
      ctx.stroke();
    }
    if (nw && nw.terrain !== 'water') {
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy - HALF_TILE_H + 2);
      ctx.lineTo(cx + HALF_TILE_W - 3, cy - 1);
      ctx.stroke();
    }
    if (sw && sw.terrain !== 'water') {
      ctx.beginPath();
      ctx.moveTo(cx - HALF_TILE_W + 4, cy + 1);
      ctx.lineTo(cx - 2, cy + HALF_TILE_H - 2);
      ctx.stroke();
    }
    if (se && se.terrain !== 'water') {
      ctx.beginPath();
      ctx.moveTo(cx + 2, cy + HALF_TILE_H - 2);
      ctx.lineTo(cx + HALF_TILE_W - 4, cy + 1);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawForestProps(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    cx: number,
    cy: number,
  ): void {
    const h1 = tileHash(tile.x, tile.y, 11);
    const h2 = tileHash(tile.x, tile.y, 29);
    const denseDouble = tile.wood >= 122 || h1 > 0.42;

    const sway = Math.sin(this.animTime * 1.45 + tile.x * 0.42 + tile.y * 0.31) * 0.028;

    if (denseDouble) {
      const backIdx = (tile.variant + (h2 > 0.5 ? 2 : 0)) % this.atlas.trees.length;
      const frontIdx = (tile.variant + 1 + (h1 > 0.5 ? 2 : 0)) % this.atlas.trees.length;
      const ox1 = Math.round((h1 - 0.5) * 10 - 7);
      const oy1 = Math.round((h2 - 0.5) * 4 - 4);
      const ox2 = Math.round((h2 - 0.5) * 10 + 7);
      const oy2 = Math.round((h1 - 0.5) * 4 + 3);

      this.drawSingleTree(ctx, backIdx, cx + ox1, cy + oy1, sway * 0.9, 0.80 + h2 * 0.18);
      this.drawSingleTree(ctx, frontIdx, cx + ox2, cy + oy2, sway * 1.1, 0.88 + h1 * 0.18);
    } else {
      const idx = tile.variant % this.atlas.trees.length;
      const ox = Math.round((h1 - 0.5) * 8);
      const oy = Math.round((h2 - 0.5) * 4);
      this.drawSingleTree(ctx, idx, cx + ox, cy + oy, sway, 0.86 + h2 * 0.20);
    }
  }

  private drawSingleTree(
    ctx: CanvasRenderingContext2D,
    variantIdx: number,
    baseX: number,
    baseY: number,
    swayShear: number,
    scale: number,
  ): void {
    const entry = this.atlas.trees[variantIdx];

    ctx.fillStyle = 'rgba(20, 26, 14, 0.34)';
    ctx.beginPath();
    ctx.ellipse(baseX + 6 * scale, baseY + 2 * scale, 13 * scale, 6 * scale, 0.12, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.transform(scale, 0, swayShear, scale, 0, 0);
    ctx.drawImage(entry.canvas, -entry.anchorX, -entry.anchorY);
    ctx.restore();
  }

  private drawStoneProp(
    ctx: CanvasRenderingContext2D,
    tile: Tile,
    cx: number,
    cy: number,
  ): void {
    const idx = (tile.variant + (tile.x + tile.y)) % this.atlas.stoneOutcrops.length;
    const entry = this.atlas.stoneOutcrops[idx];
    const ox = Math.round((tileHash(tile.x, tile.y, 73) - 0.5) * 6);
    const oy = Math.round((tileHash(tile.x, tile.y, 97) - 0.5) * 3);

    ctx.fillStyle = 'rgba(22, 20, 17, 0.36)';
    ctx.beginPath();
    ctx.ellipse(cx + ox + 5, cy + oy + 2, 18, 8, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.drawImage(entry.canvas, cx + ox - entry.anchorX, cy + oy - entry.anchorY);
  }

  private drawAnimal(
    ctx: CanvasRenderingContext2D,
    animal: Readonly<CastleAnimal>,
    screenX: number,
    screenY: number,
  ): void {
    const ax = Math.round(screenX);
    const ay = Math.round(screenY);
    const t = Number.isFinite(animal.animTimer) ? animal.animTimer : 0;
    const isMoving = animal.pauseTimer <= 0;
    const flipX =
      animal.direction === 'W' || animal.direction === 'NW' || animal.direction === 'SW';
    const stride = isMoving ? Math.sin(t * (animal.kind === 'deer' ? 11.5 : 9.0)) : 0;
    const bob = isMoving ? -Math.abs(stride) * (animal.kind === 'deer' ? 2.2 : 1.1) : Math.sin(t * 2.4) * 0.4;

    ctx.save();
    // Soft ground shadow
    ctx.fillStyle = 'rgba(14, 12, 9, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      ax,
      ay + 1,
      animal.kind === 'deer' ? 6.5 : 5.5,
      animal.kind === 'deer' ? 2.6 : 2.3,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    ctx.translate(ax, ay + bob);
    if (flipX) {
      ctx.scale(-1, 1);
    }

    if (animal.kind === 'hound') {
      // Castle Hound: warm tan-brown coat, perked ears, crimson collar, trotting legs & wagging tail
      const wag = Math.sin(t * 14) * 1.8;
      // Wagging tail
      ctx.strokeStyle = '#8f5c2e';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4.5, -4.5);
      ctx.quadraticCurveTo(-7.5, -7 + wag * 0.4, -8, -8.5 + wag);
      ctx.stroke();

      // Trotting legs
      ctx.strokeStyle = '#754822';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-3, -3);
      ctx.lineTo(-3.5 + stride * 1.8, 0.5);
      ctx.moveTo(2.5, -3);
      ctx.lineTo(3 - stride * 1.8, 0.5);
      ctx.stroke();

      // Body
      ctx.fillStyle = '#b87c44';
      ctx.beginPath();
      ctx.ellipse(0, -4.5, 5.2, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d1985e';
      ctx.beginPath();
      ctx.ellipse(0.5, -5.2, 3.6, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Collar
      ctx.strokeStyle = '#b82a24';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(3.2, -6.2);
      ctx.lineTo(4.6, -4.2);
      ctx.stroke();

      // Head & snout
      ctx.fillStyle = '#b87c44';
      ctx.beginPath();
      ctx.ellipse(5.0, -6.8, 2.6, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(6.2, -6.6, 2.2, 1.6);
      // Perked ears
      ctx.fillStyle = '#754822';
      ctx.beginPath();
      ctx.moveTo(3.8, -8.2);
      ctx.lineTo(4.4, -10.5);
      ctx.lineTo(5.6, -8.3);
      ctx.closePath();
      ctx.fill();
      // Nose
      ctx.fillStyle = '#1c1816';
      ctx.fillRect(8.0, -6.6, 1, 1);
    } else if (animal.kind === 'sheep') {
      // Sheep: fluffy cream wool body, dark face/ears/hooves, grazing bob
      const grazeY = !isMoving ? Math.max(0, Math.sin(t * 2.2)) * 2.2 : 0;

      // Dark hooves
      ctx.strokeStyle = '#2d2724';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-2.8, -2.5);
      ctx.lineTo(-3.0 + stride * 1.3, 0.5);
      ctx.moveTo(2.4, -2.5);
      ctx.lineTo(2.6 - stride * 1.3, 0.5);
      ctx.stroke();

      // Fluffy wool clouds
      ctx.fillStyle = '#ded4be';
      ctx.beginPath();
      ctx.ellipse(0, -4.5, 5.4, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f5efe0';
      ctx.beginPath();
      ctx.arc(-2.2, -5.2, 2.5, 0, Math.PI * 2);
      ctx.arc(0.4, -5.8, 2.8, 0, Math.PI * 2);
      ctx.arc(2.6, -5.0, 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Dark face & floppy ears
      ctx.fillStyle = '#362f2b';
      ctx.beginPath();
      ctx.ellipse(5.2, -5.2 + grazeY, 2.3, 1.9, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(3.4, -6.2 + grazeY, 1.6, 2.4);
    } else {
      // Valley Deer: graceful russet coat, white tail tuft, branching antlers, nimble bounding step
      // White tail tuft
      ctx.fillStyle = '#f5f0e6';
      ctx.beginPath();
      ctx.ellipse(-5.8, -6.6, 1.6, 1.2, -0.4, 0, Math.PI * 2);
      ctx.fill();

      // Slender legs
      ctx.strokeStyle = '#6b3b1c';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-3.5, -4.5);
      ctx.lineTo(-4.2 + stride * 2.4, 0.5);
      ctx.moveTo(3.2, -4.5);
      ctx.lineTo(3.8 - stride * 2.4, 0.5);
      ctx.stroke();

      // Graceful russet body & cream underbelly
      ctx.fillStyle = '#a86434';
      ctx.beginPath();
      ctx.ellipse(0, -6.0, 5.8, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d9bea0';
      ctx.beginPath();
      ctx.ellipse(0.4, -4.8, 3.8, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();

      // Upright neck & head
      ctx.fillStyle = '#a86434';
      ctx.beginPath();
      ctx.moveTo(3.2, -6.5);
      ctx.lineTo(4.8, -11.2);
      ctx.lineTo(6.6, -10.8);
      ctx.lineTo(5.2, -5.4);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(6.4, -11.0, 2.3, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Branching antlers
      ctx.strokeStyle = '#cbb896';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(5.2, -12.2);
      ctx.lineTo(4.2, -15.6);
      ctx.moveTo(4.7, -14.0);
      ctx.lineTo(6.2, -15.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private getBuildingDeckScale(type: Building['type']): number {
    switch (type) {
      case 'great_tower':
        return 4.13; // ~124px rooftop deck on great-tower-art.png
      case 'square_tower':
        return 2.8; // ~84px rooftop deck on square-tower-art.png
      case 'gatehouse':
        return 1.87; // ~56px parapet bridge deck on gatehouse-ew/ns-art.png
      case 'stone_wall':
      default:
        return 1.0; // 30px curtain wall parapet
    }
  }

  private mapVisualWallHeightToSpriteDeck(
    unit: Readonly<SimState['units'][number]>,
    rawWallHeight: number,
    state: Readonly<SimState>,
  ): number {
    if (rawWallHeight <= 0) return 0;
    const tx = Math.round(unit.x);
    const ty = Math.round(unit.y);
    const b = state.buildings.find(
      (bld) => tx >= bld.x && tx < bld.x + bld.width && ty >= bld.y && ty < bld.y + bld.height,
    );
    if (!b || b.type === 'stone_stairs') {
      return rawWallHeight;
    }
    const baseLogical = b.wallHeight ?? (b.type === 'great_tower' ? 3 : b.type === 'square_tower' ? 2 : 1);
    if (baseLogical <= 0) return rawWallHeight;
    return rawWallHeight * (this.getBuildingDeckScale(b.type) / baseLogical);
  }

  private drawElevatedParapetHover(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    isStairs: boolean,
  ): void {
    const x = Math.round(cx);
    const y = Math.round(cy);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y - HALF_TILE_H);
    ctx.lineTo(x + HALF_TILE_W, y);
    ctx.lineTo(x, y + HALF_TILE_H);
    ctx.lineTo(x - HALF_TILE_W, y);
    ctx.closePath();

    ctx.fillStyle = isStairs ? 'rgba(245, 215, 110, 0.16)' : 'rgba(123, 242, 150, 0.18)';
    ctx.fill();

    ctx.strokeStyle = 'rgba(20, 16, 10, 0.85)';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.strokeStyle = '#7bf296';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.strokeStyle = '#f5d76e';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y - HALF_TILE_H + 3);
    ctx.lineTo(x + HALF_TILE_W - 6, y);
    ctx.lineTo(x, y + HALF_TILE_H - 3);
    ctx.lineTo(x - HALF_TILE_W + 6, y);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  private drawRubbleRebuildHover(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
  ): void {
    const x = Math.round(cx);
    const y = Math.round(cy);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y - HALF_TILE_H);
    ctx.lineTo(x + HALF_TILE_W, y);
    ctx.lineTo(x, y + HALF_TILE_H);
    ctx.lineTo(x - HALF_TILE_W, y);
    ctx.closePath();

    ctx.fillStyle = 'rgba(242, 176, 70, 0.16)';
    ctx.fill();

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(24, 16, 8, 0.85)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = '#f2b046';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  private drawHoverOutline(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    buildable: boolean,
  ): void {
    const x = Math.round(cx);
    const y = Math.round(cy);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, y - HALF_TILE_H);
    ctx.lineTo(x + HALF_TILE_W, y);
    ctx.lineTo(x, y + HALF_TILE_H);
    ctx.lineTo(x - HALF_TILE_W, y);
    ctx.closePath();

    ctx.strokeStyle = 'rgba(26, 20, 14, 0.78)';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = buildable ? '#e5c158' : '#d6824b';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  private drawCloudShadows(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    rotation: CameraRotation,
  ): void {
    ctx.save();
    for (const cloud of this.clouds) {
      const pos = gridToScreenRotated(cloud.gx, cloud.gy, 1, rotation, map.width, map.height);
      const grad = ctx.createRadialGradient(pos.x, pos.y, cloud.ry * 0.15, pos.x, pos.y, cloud.rx);
      grad.addColorStop(0, `rgba(18, 22, 16, ${cloud.alpha.toFixed(3)})`);
      grad.addColorStop(0.65, `rgba(18, 22, 16, ${(cloud.alpha * 0.45).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(18, 22, 16, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, cloud.rx, cloud.ry, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBirds(
    ctx: CanvasRenderingContext2D,
    map: MapData,
    rotation: CameraRotation,
  ): void {
    const frameCount = this.atlas.birdFrames.length;
    for (const bird of this.birds) {
      if (bird.gx < -5 || bird.gx > map.width + 5 || bird.gy < -5 || bird.gy > map.height + 5) {
        continue;
      }

      const groundPos = gridToScreenRotated(bird.gx, bird.gy, 1, rotation, map.width, map.height);
      const nextPos = gridToScreenRotated(
        bird.gx + bird.vx * 0.2,
        bird.gy + bird.vy * 0.2,
        1,
        rotation,
        map.width,
        map.height,
      );
      const screenAngle = Math.atan2(nextPos.y - groundPos.y, nextPos.x - groundPos.x);

      ctx.fillStyle = 'rgba(16, 18, 12, 0.22)';
      ctx.beginPath();
      ctx.ellipse(
        groundPos.x + 12,
        groundPos.y + 8,
        5.5 * bird.scale,
        2.5 * bird.scale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      const wingFrame = getAnimFrame(this.animTime, bird.wingFps, frameCount, bird.phase);
      const sprite = this.atlas.birdFrames[wingFrame];

      ctx.save();
      ctx.translate(groundPos.x, groundPos.y - bird.altitude);
      ctx.rotate(screenAngle * 0.25);
      ctx.scale(bird.scale, bird.scale);
      ctx.drawImage(sprite.canvas, -sprite.anchorX, -sprite.anchorY);
      ctx.restore();
    }
  }

  private drawVignette(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const radius = Math.hypot(this.cssWidth, this.cssHeight) * 0.56;
    const grad = ctx.createRadialGradient(
      this.cssWidth * 0.5,
      this.cssHeight * 0.5,
      radius * 0.55,
      this.cssWidth * 0.5,
      this.cssHeight * 0.5,
      radius,
    );
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(1, 'rgba(12, 10, 8, 0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);
    ctx.restore();
  }

  private updateEmbers(dt: number): void {
    this.emberSpawnAccum += dt;
    while (this.emberSpawnAccum >= 0.16) {
      this.emberSpawnAccum -= 0.16;
      if (this.embers.length < 12) {
        this.emberSeed = (Math.imul(this.emberSeed, 1664525) + 1013904223) >>> 0;
        const r1 = (this.emberSeed & 0xffff) / 65536;
        const r2 = ((this.emberSeed >>> 16) & 0xffff) / 65536;
        this.embers.push({
          x: (r1 - 0.5) * 7,
          y: 0,
          vx: (r2 - 0.35) * 6,
          vy: -(11 + r1 * 10),
          life: 0,
          maxLife: 0.9 + r2 * 0.7,
          size: r1 > 0.65 ? 2 : 1,
        });
      }
    }

    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life += dt;
      if (e.life >= e.maxLife) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += (e.vx + Math.sin(this.animTime * 4 + i) * 2.5) * dt;
      e.y += e.vy * dt;
    }
  }

  private updateClouds(dt: number, map: MapData): void {
    const margin = 12;
    for (const cloud of this.clouds) {
      cloud.gx += cloud.speedX * dt;
      cloud.gy += cloud.speedY * dt;
      if (cloud.gx > map.width + margin) {
        cloud.gx = -margin;
      }
      if (cloud.gy > map.height + margin) {
        cloud.gy = -margin;
      }
    }
  }
}
