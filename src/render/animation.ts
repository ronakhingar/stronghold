import { rotateGrid } from '../sim/iso';
import { mulberry32 } from '../sim/map';
import type {
  Building,
  CameraRotation,
  CastleAnimal,
  Direction8,
  MapData,
  Peasant,
  Projectile,
  SimState,
  Unit,
} from '../sim/types';

export type { Direction8 };

export const DIRECTIONS_8: readonly Direction8[] = [
  'N',
  'NE',
  'E',
  'SE',
  'S',
  'SW',
  'W',
  'NW',
] as const;

const SECTOR_ANGLE = Math.PI / 4; // 45 degrees

/**
 * Converts a 2D screen or movement vector (dx, dy) into the nearest of 8 compass directions.
 * Uses standard screen orientation: +X is East (right), +Y is South (down), -Y is North (up).
 * Zero or non-finite vectors fall back to 'S' (front-facing).
 */
export function vectorToDirection8(dx: number, dy: number): Direction8 {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    return 'S';
  }

  // atan2(dy, dx): E = 0, S = +PI/2, W = +-PI, N = -PI/2.
  // Shift by +PI/2 so N maps to 0 and indices advance clockwise.
  const shiftedAngle = Math.atan2(dy, dx) + Math.PI / 2;
  const sector = Math.round(shiftedAngle / SECTOR_ANGLE);
  const index = ((sector % 8) + 8) % 8;
  return DIRECTIONS_8[index];
}

/**
 * Deterministic cyclic frame index in [0, frameCount - 1].
 * @param timeSeconds Elapsed animation time in seconds.
 * @param fps Playback speed in frames per second.
 * @param frameCount Total frames in the animation cycle.
 * @param phaseOffset Optional frame phase offset to desynchronize identical sprites.
 */
export function getAnimFrame(
  timeSeconds: number,
  fps: number,
  frameCount: number,
  phaseOffset = 0,
): number {
  if (
    !Number.isFinite(timeSeconds) ||
    !Number.isFinite(fps) ||
    !Number.isFinite(frameCount) ||
    !Number.isFinite(phaseOffset)
  ) {
    return 0;
  }

  const count = Math.floor(frameCount);
  if (count <= 1) {
    return 0;
  }

  const rawFrame = Math.floor(timeSeconds * fps + phaseOffset);
  return ((rawFrame % count) + count) % count;
}

export interface PeasantPose {
  frame: number;
  bobY: number;
  swingAngle: number;
  isFacingBack: boolean;
  flipX: boolean;
}

/**
 * Pure deterministic 8-directional animation pose calculation for peasants.
 * Safe in Node/Vitest (zero DOM dependencies).
 */
export function getPeasantPose(peasant: Readonly<Peasant>): PeasantPose {
  const t = Number.isFinite(peasant.animTimer) ? peasant.animTimer : 0;
  const dir = peasant.direction;
  const isFacingBack = dir === 'N' || dir === 'NE' || dir === 'NW';
  const flipX = dir === 'W' || dir === 'NW' || dir === 'SW';

  if (peasant.state === 'idle_campfire') {
    return {
      frame: getAnimFrame(t, 2.0, 4),
      bobY: Math.sin(t * 2.2) * 0.6,
      swingAngle: 0,
      isFacingBack,
      flipX,
    };
  }

  if (peasant.state === 'working') {
    const wave = Math.sin(t * 7.5 + 0.85);
    return {
      frame: getAnimFrame(t, 6.0, 4),
      bobY: -Math.abs(wave) * 1.4,
      swingAngle: wave * 0.95,
      isFacingBack,
      flipX,
    };
  }

  // Walking / hauling / fetching / returning states
  const carrying = peasant.carrying !== null;
  const strideFps = carrying ? 6.5 : 8.0;
  const stridePhase = t * strideFps * 0.5 * Math.PI;
  return {
    frame: getAnimFrame(t, strideFps, 4),
    bobY: -Math.abs(Math.sin(stridePhase)) * (carrying ? 1.5 : 2.1),
    swingAngle: Math.sin(stridePhase) * (carrying ? 0.14 : 0.42),
    isFacingBack,
    flipX,
  };
}

/**
 * Unified back-to-front painter's depth key for multi-tile buildings.
 * Centered on the building's isometric footprint diagonal so peasants in front of
 * SW/SE walls sort cleanly in front, and peasants behind NW/NE walls sort behind.
 */
export function getBuildingDepthKey(building: Readonly<Building>): number {
  const cx = building.x + (building.width - 1) * 0.5;
  const cy = building.y + (building.height - 1) * 0.5;
  return (cx + cy) * 100 + 10;
}

/**
 * Unified back-to-front painter's depth key for peasants.
 */
export function getPeasantDepthKey(peasant: Readonly<Peasant>): number {
  return (peasant.x + peasant.y) * 100 + 25;
}

export interface UnitPose {
  frame: number;
  bobY: number;
  attackProgress: number;
  isFacingBack: boolean;
  flipX: boolean;
}

/** Screen-space pixel scale per projectile Z elevation unit (matches wall/tower parapet heights). */
export const PROJECTILE_Z_SCALE = 28;

const ATTACK_ANIM_DURATION = 0.35;

/**
 * Pure deterministic 8-directional military animation pose calculation.
 * Computes walking stride bob, bow-draw / spear-thrust / sword-slash attack progress in [0, 1],
 * and directional facing flags (zero DOM dependencies).
 */
export function getUnitPose(unit: Readonly<Unit>): UnitPose {
  const t = Number.isFinite(unit.animTimer) ? unit.animTimer : 0;
  const dir = unit.direction;
  const isFacingBack = dir === 'N' || dir === 'NE' || dir === 'NW';
  const flipX = dir === 'W' || dir === 'NW' || dir === 'SW';

  if (unit.state === 'dead') {
    return {
      frame: 0,
      bobY: 0,
      attackProgress: 0,
      isFacingBack,
      flipX,
    };
  }

  if (unit.state === 'attacking') {
    const atkTimer = Number.isFinite(unit.attackAnimTimer) ? unit.attackAnimTimer : 0;
    let attackProgress: number;
    if (atkTimer > 0) {
      const normalized = 1 - Math.min(ATTACK_ANIM_DURATION, atkTimer) / ATTACK_ANIM_DURATION;
      attackProgress = Math.max(0.08, Math.min(1, normalized));
    } else {
      // Smooth ready/draw wind-up motion between volleys or strikes
      attackProgress = 0.2 + 0.65 * (0.5 + 0.5 * Math.sin(t * 7.2));
    }

    return {
      frame: getAnimFrame(t, 6.0, 4),
      bobY: -Math.sin(attackProgress * Math.PI) * 1.4,
      attackProgress,
      isFacingBack,
      flipX,
    };
  }

  if (unit.state === 'moving') {
    const strideFps = 8.0;
    const stridePhase = t * strideFps * 0.5 * Math.PI;
    return {
      frame: getAnimFrame(t, strideFps, 4),
      bobY: -Math.abs(Math.sin(stridePhase)) * 2.0,
      attackProgress: 0,
      isFacingBack,
      flipX,
    };
  }

  // Idle guard stance with gentle breathing bob
  return {
    frame: getAnimFrame(t, 2.0, 4),
    bobY: Math.sin(t * 2.4) * 0.5,
    attackProgress: 0,
    isFacingBack,
    flipX,
  };
}

/**
 * Unified back-to-front painter's depth key for military units.
 * Elevated garrison units (wallHeight > 0) receive a positive elevation bias so archers
 * standing on any tile of a 1x1 stone wall or 2x2 gatehouse/square tower always sort
 * cleanly in front of the fortification parapet they stand atop.
 */
export function getUnitDepthKey(unit: Readonly<Unit>): number {
  const height = Number.isFinite(unit.wallHeight) && unit.wallHeight > 0 ? unit.wallHeight : 0;
  return (unit.x + unit.y) * 100 + 28 + height * 120;
}

const STAIR_MIN_VISUAL_HEIGHT = 0.12;
const STAIR_MAX_VISUAL_HEIGHT = 0.92;
const EDGE_BLEND_START = 0.2;
const EDGE_BLEND_SPAN = 0.3;

function findBuildingAtTile(
  state: Readonly<SimState>,
  tx: number,
  ty: number,
): Readonly<Building> | null {
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (tx >= b.x && tx < b.x + b.width && ty >= b.y && ty < b.y + b.height) {
      return b;
    }
  }
  return null;
}

function getElevatedFortificationHeight(building: Readonly<Building>): number {
  if (building.type === 'stone_wall' || building.type === 'gatehouse') {
    return building.wallHeight ?? 1;
  }
  if (building.type === 'square_tower') {
    return building.wallHeight ?? 2;
  }
  return 0;
}

/**
 * Pure zero-DOM helper that computes continuous visual elevation height in `[0..2]` for a unit.
 * - Flat ground (or walking through an open gatehouse archway at ground level): `0`
 * - `stone_stairs`: smoothly interpolates in `[0.12, 0.92]` along the ascent vector toward the
 *   adjacent elevated fortification (`stone_wall`, `gatehouse`, `square_tower`) so soldiers
 *   visibly climb step-by-step instead of snapping abruptly.
 * - `stone_wall` / garrisoned `gatehouse`: `1` (with smooth border blending near stairs or towers)
 * - `square_tower`: `2` (with smooth border blending near walls/gatehouses)
 */
export function getUnitVisualWallHeight(
  unit: Readonly<Unit>,
  state: Readonly<SimState>,
): number {
  if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) {
    return Number.isFinite(unit.wallHeight) && unit.wallHeight > 0 ? unit.wallHeight : 0;
  }

  const tx = Math.round(unit.x);
  const ty = Math.round(unit.y);
  const building = findBuildingAtTile(state, tx, ty);
  if (!building) {
    return 0;
  }

  const dx = unit.x - tx;
  const dy = unit.y - ty;

  // 1. Stone Stairs: continuous ramp projection along the ascent vector toward the elevated edge.
  if (building.type === 'stone_stairs') {
    const orient = building.orientation ?? 'ew';
    const neighborDirs: ReadonlyArray<readonly [number, number]> =
      orient === 'ns'
        ? [
            [0, -1],
            [0, 1],
            [-1, 0],
            [1, 0],
          ]
        : [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ];

    let ascentX = orient === 'ns' ? 0 : -1;
    let ascentY = orient === 'ns' ? -1 : 0;
    for (let i = 0; i < neighborDirs.length; i++) {
      const [ox, oy] = neighborDirs[i];
      const nb = findBuildingAtTile(state, tx + ox, ty + oy);
      if (nb && getElevatedFortificationHeight(nb) >= 1) {
        ascentX = ox;
        ascentY = oy;
        break;
      }
    }

    // Tile centers lie at integer (tx, ty), so fractional (dx, dy) spans [-0.5, +0.5].
    // Project onto ascent vector: -0.5 at ground edge -> 0.0, +0.5 at elevated wall edge -> 1.0.
    const progress = Math.max(0, Math.min(1, dx * ascentX + dy * ascentY + 0.5));
    return (
      STAIR_MIN_VISUAL_HEIGHT +
      progress * (STAIR_MAX_VISUAL_HEIGHT - STAIR_MIN_VISUAL_HEIGHT)
    );
  }

  // 2. Elevated Fortifications: stone_wall (1), gatehouse (1), square_tower (2).
  const fortHeight = getElevatedFortificationHeight(building);
  if (fortHeight <= 0) {
    return 0;
  }

  // Units walking on the ground road THROUGH an open gatehouse stay at height 0.
  if (building.type === 'gatehouse' && building.gateOpen !== false && unit.wallHeight <= 0) {
    return 0;
  }

  const baseHeight =
    Number.isFinite(unit.wallHeight) && unit.wallHeight > 0 ? unit.wallHeight : fortHeight;

  // Smoothly blend height near tile borders transitioning between wall (1) <-> tower (2)
  // or stairs (0.92) <-> wall/gatehouse (1.0), while keeping exact baseHeight at tile centers.
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  const dominantDist = Math.max(absDx, absDy);
  if (dominantDist > EDGE_BLEND_START) {
    const ntx = absDx >= absDy ? tx + Math.sign(dx) : tx;
    const nty = absDx >= absDy ? ty : ty + Math.sign(dy);
    const nb = findBuildingAtTile(state, ntx, nty);
    if (nb) {
      const neighborHeight =
        nb.type === 'stone_stairs'
          ? STAIR_MAX_VISUAL_HEIGHT
          : getElevatedFortificationHeight(nb);
      if (neighborHeight > 0 && Math.abs(neighborHeight - baseHeight) > 0.01) {
        const boundaryHeight =
          nb.type === 'stone_stairs'
            ? STAIR_MAX_VISUAL_HEIGHT
            : (baseHeight + neighborHeight) * 0.5;
        const blend = Math.max(
          0,
          Math.min(1, (dominantDist - EDGE_BLEND_START) / EDGE_BLEND_SPAN),
        );
        return baseHeight + (boundaryHeight - baseHeight) * blend;
      }
    }
  }

  return baseHeight;
}

/**
 * Calculates the 2D screen-space flight tangent angle (in radians) of a parabolic projectile.
 * On screen (+X right, +Y down), upward launch pitch has sin(angle) < 0 (dy < 0) and
 * downward descent near impact has sin(angle) > 0 (dy > 0).
 */
export function getArrowAngle(p: Readonly<Projectile>): number {
  const rawProgress = Number.isFinite(p.progress) ? p.progress : 0.5;
  const t = Math.max(0, Math.min(1, rawProgress));

  const dxGrid = (Number.isFinite(p.targetX) ? p.targetX : 0) - (Number.isFinite(p.startX) ? p.startX : 0);
  const dyGrid = (Number.isFinite(p.targetY) ? p.targetY : 0) - (Number.isFinite(p.startY) ? p.startY : 0);
  const startZ = Number.isFinite(p.startZ) ? p.startZ : 0;
  const targetZ = Number.isFinite(p.targetZ) ? p.targetZ : 0;
  const arcHeight = Number.isFinite(p.arcHeight) ? p.arcHeight : 0;

  // Derivative of z(t) = startZ + (targetZ - startZ)*t + 4*arcHeight*t*(1 - t)
  const dzDt = targetZ - startZ + 4 * arcHeight * (1 - 2 * t);

  // Project tangent vector into 2:1 isometric screen space
  const vx = (dxGrid - dyGrid) * 32;
  const vy = (dxGrid + dyGrid) * 16 - dzDt * PROJECTILE_Z_SCALE;

  if (!Number.isFinite(vx) || !Number.isFinite(vy) || (vx === 0 && vy === 0)) {
    return 0;
  }

  return Math.atan2(vy, vx);
}

/**
 * Maps canonical cardinal fortification neighbors (`n: y-1, e: x+1, s: y+1, w: x-1`)
 * into visual rotated-view cardinal neighbors (`n: ry-1, e: rx+1, s: ry+1, w: rx-1`)
 * so stone wall connectors remain seamlessly joined at all 4 camera angles.
 */
export function rotateWallNeighbors(
  neighbors: Readonly<{ n: boolean; e: boolean; s: boolean; w: boolean }>,
  rotation: CameraRotation,
): { n: boolean; e: boolean; s: boolean; w: boolean } {
  switch (rotation) {
    case 0:
      return { n: neighbors.n, e: neighbors.e, s: neighbors.s, w: neighbors.w };
    case 1:
      // rx = gy, ry = W - 1 - gx => ry-1 is +gx (e), rx+1 is +gy (s), ry+1 is -gx (w), rx-1 is -gy (n)
      return { n: neighbors.e, e: neighbors.s, s: neighbors.w, w: neighbors.n };
    case 2:
      return { n: neighbors.s, e: neighbors.w, s: neighbors.n, w: neighbors.e };
    case 3:
      // rx = H - 1 - gy, ry = gx => ry-1 is -gx (w), rx+1 is -gy (n), ry+1 is +gx (e), rx-1 is +gy (s)
      return { n: neighbors.w, e: neighbors.n, s: neighbors.e, w: neighbors.s };
  }
}

/**
 * Unified back-to-front painter's depth key for multi-tile buildings in rotated camera space.
 */
export function getRotatedBuildingDepthKey(
  building: Readonly<Building>,
  rotation: CameraRotation,
  mapWidth: number,
  mapHeight: number,
): number {
  if (rotation === 0) {
    return getBuildingDepthKey(building);
  }
  const cx = building.x + (building.width - 1) * 0.5;
  const cy = building.y + (building.height - 1) * 0.5;
  const rot = rotateGrid(cx, cy, rotation, mapWidth, mapHeight);
  return (rot.gx + rot.gy) * 100 + 10;
}

/**
 * Unified back-to-front painter's depth key for peasants in rotated camera space.
 */
export function getRotatedPeasantDepthKey(
  peasant: Readonly<Peasant>,
  rotation: CameraRotation,
  mapWidth: number,
  mapHeight: number,
): number {
  if (rotation === 0) {
    return getPeasantDepthKey(peasant);
  }
  const rot = rotateGrid(peasant.x, peasant.y, rotation, mapWidth, mapHeight);
  return (rot.gx + rot.gy) * 100 + 25;
}

/**
 * Unified back-to-front painter's depth key for military units in rotated camera space.
 * Accepts an optional continuous `visualWallHeight` so soldiers climbing `stone_stairs`
 * sort cleanly in front of the stair steps at every camera angle.
 */
export function getRotatedUnitDepthKey(
  unit: Readonly<Unit>,
  rotation: CameraRotation,
  mapWidth: number,
  mapHeight: number,
  visualWallHeight?: number,
): number {
  const effectiveHeight =
    visualWallHeight !== undefined && Number.isFinite(visualWallHeight)
      ? Math.max(0, visualWallHeight)
      : Number.isFinite(unit.wallHeight) && unit.wallHeight > 0
        ? unit.wallHeight
        : 0;
  if (rotation === 0) {
    return (unit.x + unit.y) * 100 + 28 + effectiveHeight * 120;
  }
  const rot = rotateGrid(unit.x, unit.y, rotation, mapWidth, mapHeight);
  return (rot.gx + rot.gy) * 100 + 28 + effectiveHeight * 120;
}

/**
 * Unified back-to-front painter's depth key for castle pets & valley wildlife in rotated camera space.
 */
export function getAnimalDepthKey(
  animal: Readonly<CastleAnimal>,
  rotation: CameraRotation,
  width: number,
  height: number,
): number {
  if (rotation === 0) {
    return (animal.x + animal.y) * 100 + 24;
  }
  const rot = rotateGrid(animal.x, animal.y, rotation, width, height);
  return (rot.gx + rot.gy) * 100 + 24;
}

/**
 * Calculates the 2D screen-space flight tangent angle (in radians) of a parabolic projectile
 * under the active 4-angle isometric camera rotation.
 */
export function getRotatedArrowAngle(
  p: Readonly<Projectile>,
  rotation: CameraRotation,
  mapWidth: number,
  mapHeight: number,
): number {
  if (rotation === 0) {
    return getArrowAngle(p);
  }

  const rawProgress = Number.isFinite(p.progress) ? p.progress : 0.5;
  const t = Math.max(0, Math.min(1, rawProgress));

  const startX = Number.isFinite(p.startX) ? p.startX : 0;
  const startY = Number.isFinite(p.startY) ? p.startY : 0;
  const targetX = Number.isFinite(p.targetX) ? p.targetX : 0;
  const targetY = Number.isFinite(p.targetY) ? p.targetY : 0;

  const rotStart = rotateGrid(startX, startY, rotation, mapWidth, mapHeight);
  const rotTarget = rotateGrid(targetX, targetY, rotation, mapWidth, mapHeight);

  const dxGrid = rotTarget.gx - rotStart.gx;
  const dyGrid = rotTarget.gy - rotStart.gy;
  const startZ = Number.isFinite(p.startZ) ? p.startZ : 0;
  const targetZ = Number.isFinite(p.targetZ) ? p.targetZ : 0;
  const arcHeight = Number.isFinite(p.arcHeight) ? p.arcHeight : 0;

  const dzDt = targetZ - startZ + 4 * arcHeight * (1 - 2 * t);
  const vx = (dxGrid - dyGrid) * 32;
  const vy = (dxGrid + dyGrid) * 16 - dzDt * PROJECTILE_Z_SCALE;

  if (!Number.isFinite(vx) || !Number.isFinite(vy) || (vx === 0 && vy === 0)) {
    return 0;
  }

  return Math.atan2(vy, vx);
}

export interface AmbientBird {
  id: number;
  /** Fractional grid coordinates across the valley map */
  gx: number;
  gy: number;
  /** Altitude above valley floor in world pixels */
  altitude: number;
  /** Base altitude for gentle thermal bobbing */
  baseAltitude: number;
  /** Grid-space velocity (tiles/sec) */
  vx: number;
  vy: number;
  /** Wing flap frequency in Hz */
  wingFps: number;
  /** Animation phase offset */
  phase: number;
  /** Gentle soaring turn rate in radians/sec */
  turnRate: number;
  /** Visual scale multiplier */
  scale: number;
}

const BIRD_WRAP_MARGIN = 6;

/**
 * Deterministically spawns soaring ambient valley birds (hawks & swallows) over the map.
 */
export function createAmbientBirds(map: MapData, count = 7): AmbientBird[] {
  const safeCount = Math.max(0, Math.floor(count));
  const rng = mulberry32((map.seed ^ 0x51a7b3d9) >>> 0);
  const birds: AmbientBird[] = [];

  for (let i = 0; i < safeCount; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 1.15 + rng() * 0.95; // tiles per second
    const baseAltitude = 68 + rng() * 44;

    birds.push({
      id: i,
      gx: rng() * map.width,
      gy: rng() * map.height,
      altitude: baseAltitude,
      baseAltitude,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      wingFps: 3.4 + rng() * 1.8,
      phase: rng() * 10,
      turnRate: (rng() - 0.5) * 0.24,
      scale: 0.78 + rng() * 0.36,
    });
  }

  return birds;
}

/**
 * Advances ambient valley birds smoothly across the map with subtle banking and edge wrapping.
 */
export function updateAmbientBirds(birds: AmbientBird[], dt: number, map: MapData): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  const clampedDt = Math.min(dt, 0.25);
  const minX = -BIRD_WRAP_MARGIN;
  const maxX = map.width + BIRD_WRAP_MARGIN;
  const minY = -BIRD_WRAP_MARGIN;
  const maxY = map.height + BIRD_WRAP_MARGIN;
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  for (const bird of birds) {
    // Gentle soaring arc via velocity rotation.
    const dTheta = bird.turnRate * clampedDt;
    if (dTheta !== 0) {
      const cos = Math.cos(dTheta);
      const sin = Math.sin(dTheta);
      const nvx = bird.vx * cos - bird.vy * sin;
      const nvy = bird.vx * sin + bird.vy * cos;
      bird.vx = nvx;
      bird.vy = nvy;
    }

    bird.gx += bird.vx * clampedDt;
    bird.gy += bird.vy * clampedDt;
    bird.phase += clampedDt;
    bird.altitude = bird.baseAltitude + Math.sin(bird.phase * 0.9) * 6;

    // Seamless wrap outside visible map perimeter.
    if (bird.gx < minX) bird.gx += spanX;
    else if (bird.gx > maxX) bird.gx -= spanX;

    if (bird.gy < minY) bird.gy += spanY;
    else if (bird.gy > maxY) bird.gy -= spanY;
  }
}
