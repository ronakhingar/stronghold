import { getTile } from './map';
import type { Building, SimState, TileCoord, Unit } from './types';

const SQRT2 = Math.SQRT2;
const OCTILE_DIAG_DELTA = SQRT2 - 1;
const ELEVATION_PENALTY = 0.15;

/** 8-directional neighbor offsets (cardinals first, then diagonals). */
const NEIGHBORS: ReadonlyArray<readonly [number, number, number, boolean]> = [
  [0, -1, 1, false],
  [1, 0, 1, false],
  [0, 1, 1, false],
  [-1, 0, 1, false],
  [1, -1, SQRT2, true],
  [1, 1, SQRT2, true],
  [-1, 1, SQRT2, true],
  [-1, -1, SQRT2, true],
];

function isSolidBuilding(building: Building): boolean {
  // Peasants and ground units can walk onto the Stockpile pad, across concealed Spike Traps, and through open Gatehouses.
  if (building.type === 'stockpile' || building.type === 'kill_pit') return false;
  if (building.type === 'gatehouse' && building.gateOpen !== false) return false;
  return true;
}

/**
 * Returns the fortification wall height at tile (x, y):
 * 0 = ground / normal building, 1 = stone_wall or gatehouse battlement, 2 = square_tower, 3 = great_tower.
 */
export function getTileWallHeight(state: SimState, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= state.map.width || y >= state.map.height) {
    return 0;
  }

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) {
      if (b.type === 'stone_wall' || b.type === 'gatehouse') {
        return b.wallHeight ?? 1;
      }
      if (b.type === 'square_tower') {
        return b.wallHeight ?? 2;
      }
      if (b.type === 'great_tower') {
        return b.wallHeight ?? 3;
      }
      return 0;
    }
  }

  return 0;
}

/**
 * Returns true if tile (x, y) is an elevated walkable fortification
 * (`stone_wall`, `gatehouse` battlement, `square_tower`, or `great_tower`).
 */
export function isTileElevatedWalkable(state: SimState, x: number, y: number): boolean {
  return getTileWallHeight(state, x, y) >= 1;
}

/**
 * Returns true if tile (x, y) holds a `stone_stairs` ramp connecting ground and battlements.
 */
export function isTileStairs(state: SimState, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= state.map.width || y >= state.map.height) {
    return false;
  }

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (b.type !== 'stone_stairs') continue;
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether a tile coordinate is in bounds, passable terrain, and not occupied
 * by a solid building footprint.
 */
export function isTileWalkable(state: SimState, x: number, y: number): boolean {
  const tile = getTile(state.map, x, y);
  if (!tile || !tile.passable) {
    return false;
  }

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (!isSolidBuilding(b)) continue;
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) {
      return false;
    }
  }

  return true;
}

/**
 * Builds a flat byte mask where 1 indicates a tile blocked by a solid building.
 * Enables O(1) obstacle lookups inside A*.
 */
function buildSolidBuildingMask(state: SimState): Uint8Array {
  const { width, height } = state.map;
  const mask = new Uint8Array(width * height);

  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    if (!isSolidBuilding(b)) continue;
    const minX = Math.max(0, b.x);
    const maxX = Math.min(width - 1, b.x + b.width - 1);
    const minY = Math.max(0, b.y);
    const maxY = Math.min(height - 1, b.y + b.height - 1);

    for (let ty = minY; ty <= maxY; ty++) {
      const row = ty * width;
      for (let tx = minX; tx <= maxX; tx++) {
        mask[row + tx] = 1;
      }
    }
  }

  return mask;
}

/**
 * Finds the nearest walkable tile to (targetX, targetY) within maxRadius.
 */
export function findNearestWalkableTile(
  state: SimState,
  targetX: number,
  targetY: number,
  maxRadius = 12,
): TileCoord | null {
  const { width, height } = state.map;
  const cx = Math.max(0, Math.min(width - 1, Math.round(targetX)));
  const cy = Math.max(0, Math.min(height - 1, Math.round(targetY)));

  if (isTileWalkable(state, cx, cy)) {
    return { x: cx, y: cy };
  }

  for (let r = 1; r <= maxRadius; r++) {
    let best: TileCoord | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    const minX = Math.max(0, cx - r);
    const maxX = Math.min(width - 1, cx + r);
    const minY = Math.max(0, cy - r);
    const maxY = Math.min(height - 1, cy + r);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== r) {
          continue;
        }
        if (!isTileWalkable(state, tx, ty)) {
          continue;
        }
        const dx = tx - targetX;
        const dy = ty - targetY;
        const distSq = dx * dx + dy * dy;
        if (
          distSq < bestDistSq - 1e-9 ||
          (Math.abs(distSq - bestDistSq) <= 1e-9 &&
            best !== null &&
            (ty < best.y || (ty === best.y && tx < best.x)))
        ) {
          bestDistSq = distSq;
          best = { x: tx, y: ty };
        }
      }
    }

    if (best !== null) {
      return best;
    }
  }

  return null;
}

/**
 * Finds the closest walkable access tile for a building from (fromX, fromY).
 * For Stockpile, prefers walkable tiles directly on its pad.
 * For solid buildings, checks perimeter tiles around the footprint (expanding outward if needed).
 */
export function findBuildingAccessTile(
  state: SimState,
  building: Building,
  fromX: number,
  fromY: number,
): TileCoord | null {
  const { width, height } = state.map;

  if (!isSolidBuilding(building)) {
    let best: TileCoord | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (let ty = building.y; ty < building.y + building.height; ty++) {
      for (let tx = building.x; tx < building.x + building.width; tx++) {
        if (!isTileWalkable(state, tx, ty)) continue;
        const dx = tx - fromX;
        const dy = ty - fromY;
        const distSq = dx * dx + dy * dy;
        if (
          distSq < bestDistSq - 1e-9 ||
          (Math.abs(distSq - bestDistSq) <= 1e-9 &&
            best !== null &&
            (ty < best.y || (ty === best.y && tx < best.x)))
        ) {
          bestDistSq = distSq;
          best = { x: tx, y: ty };
        }
      }
    }

    if (best !== null) {
      return best;
    }
  }

  // Search perimeter rings around the building footprint (ring 1 first, expanding if boxed in).
  const maxRing = 6;
  for (let ring = 1; ring <= maxRing; ring++) {
    let best: TileCoord | null = null;
    let bestScore = Number.POSITIVE_INFINITY;

    const minX = Math.max(0, building.x - ring);
    const maxX = Math.min(width - 1, building.x + building.width - 1 + ring);
    const minY = Math.max(0, building.y - ring);
    const maxY = Math.min(height - 1, building.y + building.height - 1 + ring);

    for (let ty = minY; ty <= maxY; ty++) {
      for (let tx = minX; tx <= maxX; tx++) {
        const insideInner =
          tx > building.x - ring &&
          tx < building.x + building.width - 1 + ring &&
          ty > building.y - ring &&
          ty < building.y + building.height - 1 + ring;
        if (insideInner) continue;

        if (!isTileWalkable(state, tx, ty)) continue;

        const isCorner =
          (tx < building.x || tx >= building.x + building.width) &&
          (ty < building.y || ty >= building.y + building.height);
        const dist = Math.hypot(tx - fromX, ty - fromY);
        const score = dist + (isCorner ? 0.05 : 0);

        if (
          score < bestScore - 1e-9 ||
          (Math.abs(score - bestScore) <= 1e-9 &&
            best !== null &&
            (ty < best.y || (ty === best.y && tx < best.x)))
        ) {
          bestScore = score;
          best = { x: tx, y: ty };
        }
      }
    }

    if (best !== null) {
      return best;
    }
  }

  return findNearestWalkableTile(
    state,
    building.x + (building.width - 1) * 0.5,
    building.y + (building.height - 1) * 0.5,
  );
}

interface HeapNode {
  idx: number;
  f: number;
  h: number;
}

class DeterministicMinHeap {
  private readonly items: HeapNode[] = [];

  public get size(): number {
    return this.items.length;
  }

  public push(node: HeapNode): void {
    this.items.push(node);
    this.bubbleUp(this.items.length - 1);
  }

  public pop(): HeapNode | undefined {
    const count = this.items.length;
    if (count === 0) return undefined;
    const top = this.items[0];
    const last = this.items.pop()!;
    if (count > 1) {
      this.items[0] = last;
      this.sinkDown(0);
    }
    return top;
  }

  private lessThan(a: HeapNode, b: HeapNode): boolean {
    if (Math.abs(a.f - b.f) > 1e-9) return a.f < b.f;
    if (Math.abs(a.h - b.h) > 1e-9) return a.h < b.h;
    return a.idx < b.idx;
  }

  private bubbleUp(i: number): void {
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.lessThan(this.items[i], this.items[parent])) {
        const tmp = this.items[i];
        this.items[i] = this.items[parent];
        this.items[parent] = tmp;
        i = parent;
      } else {
        break;
      }
    }
  }

  private sinkDown(i: number): void {
    const n = this.items.length;
    while (true) {
      let smallest = i;
      const left = (i << 1) + 1;
      const right = left + 1;

      if (left < n && this.lessThan(this.items[left], this.items[smallest])) {
        smallest = left;
      }
      if (right < n && this.lessThan(this.items[right], this.items[smallest])) {
        smallest = right;
      }
      if (smallest === i) break;

      const tmp = this.items[i];
      this.items[i] = this.items[smallest];
      this.items[smallest] = tmp;
      i = smallest;
    }
  }
}

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + OCTILE_DIAG_DELTA * Math.min(dx, dy);
}

/**
 * Deterministic 8-directional A* grid pathfinder.
 * Prevents diagonal corner-cutting across water, stone, or solid buildings,
 * applies a light elevation transition cost, and returns ordered waypoints `[...goal]`
 * (empty if unreachable or already at goal).
 */
export function findPath(
  state: SimState,
  start: TileCoord,
  goal: TileCoord,
  maxNodes = 2500,
): TileCoord[] {
  const { width, height, tiles } = state.map;
  const sx = Math.round(start.x);
  const sy = Math.round(start.y);
  const gx = Math.round(goal.x);
  const gy = Math.round(goal.y);

  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return [];
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) return [];
  if (sx === gx && sy === gy) return [];

  const solidMask = buildSolidBuildingMask(state);
  const total = width * height;
  const startIdx = sy * width + sx;
  const goalIdx = gy * width + gx;

  // Goal itself must be walkable.
  if (!tiles[goalIdx].passable || solidMask[goalIdx] !== 0) {
    return [];
  }

  const gScore = new Float64Array(total);
  gScore.fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(total);
  cameFrom.fill(-1);
  const closed = new Uint8Array(total);

  const open = new DeterministicMinHeap();
  const h0 = octileHeuristic(sx, sy, gx, gy);
  gScore[startIdx] = 0;
  open.push({ idx: startIdx, f: h0, h: h0 });

  let expanded = 0;

  while (open.size > 0 && expanded < maxNodes) {
    const current = open.pop()!;
    const cIdx = current.idx;

    if (closed[cIdx]) continue;
    closed[cIdx] = 1;
    expanded++;

    if (cIdx === goalIdx) {
      // Reconstruct path from goal back to start (excluding start, including goal).
      const path: TileCoord[] = [];
      let trace = goalIdx;
      while (trace !== startIdx && trace !== -1) {
        const tx = trace % width;
        const ty = (trace - tx) / width;
        path.push({ x: tx, y: ty });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    const cx = cIdx % width;
    const cy = (cIdx - cx) / width;
    const currentElev = tiles[cIdx].elevation;
    const currentG = gScore[cIdx];

    for (let i = 0; i < NEIGHBORS.length; i++) {
      const [dx, dy, baseCost, isDiag] = NEIGHBORS[i];
      const nx = cx + dx;
      const ny = cy + dy;

      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

      const nIdx = ny * width + nx;
      if (closed[nIdx]) continue;
      if (!tiles[nIdx].passable || solidMask[nIdx] !== 0) continue;

      // Prevent diagonal corner-cutting around water, stone, or solid buildings.
      if (isDiag) {
        const orthoA = cy * width + nx;
        const orthoB = ny * width + cx;
        if (
          !tiles[orthoA].passable ||
          solidMask[orthoA] !== 0 ||
          !tiles[orthoB].passable ||
          solidMask[orthoB] !== 0
        ) {
          continue;
        }
      }

      const elevDiff = Math.abs(tiles[nIdx].elevation - currentElev);
      const tentativeG = currentG + baseCost + elevDiff * ELEVATION_PENALTY;

      if (tentativeG < gScore[nIdx] - 1e-9) {
        cameFrom[nIdx] = cIdx;
        gScore[nIdx] = tentativeG;
        const h = octileHeuristic(nx, ny, gx, gy);
        open.push({ idx: nIdx, f: tentativeG + h, h });
      }
    }
  }

  return [];
}

interface UnitNavMasks {
  groundMask: Uint8Array;
  elevMask: Uint8Array;
  stairsMask: Uint8Array;
  gatehouseMask: Uint8Array;
  hasStairs: boolean;
}

function buildUnitNavMasks(state: SimState, isPlayer: boolean): UnitNavMasks {
  const { width, height, tiles } = state.map;
  const total = width * height;
  const groundMask = new Uint8Array(total);
  const elevMask = new Uint8Array(total);
  const stairsMask = new Uint8Array(total);
  const gatehouseMask = new Uint8Array(total);
  let hasStairs = false;

  // Start with terrain passability
  for (let i = 0; i < total; i++) {
    groundMask[i] = tiles[i].passable ? 1 : 0;
  }

  // Stamp buildings onto ground, elevated, stairs, and gatehouse masks
  for (let i = 0; i < state.buildings.length; i++) {
    const b = state.buildings[i];
    const minX = Math.max(0, b.x);
    const maxX = Math.min(width - 1, b.x + b.width - 1);
    const minY = Math.max(0, b.y);
    const maxY = Math.min(height - 1, b.y + b.height - 1);

    const blocksGround =
      b.type === 'stockpile'
        ? false
        : b.type === 'gatehouse'
          ? b.gateOpen === false
          : b.type === 'stone_stairs'
            ? !isPlayer
            : true;

    const isElevated =
      isPlayer &&
      (b.type === 'stone_wall' ||
        b.type === 'gatehouse' ||
        b.type === 'square_tower' ||
        b.type === 'great_tower');
    const isStairs = isPlayer && b.type === 'stone_stairs';
    const isGatehouse = isPlayer && b.type === 'gatehouse';
    if (isStairs) {
      hasStairs = true;
    }

    for (let ty = minY; ty <= maxY; ty++) {
      const row = ty * width;
      for (let tx = minX; tx <= maxX; tx++) {
        const idx = row + tx;
        if (blocksGround) {
          groundMask[idx] = 0;
        }
        if (isElevated) {
          elevMask[idx] = 1;
        }
        if (isStairs) {
          stairsMask[idx] = 1;
        }
        if (isGatehouse) {
          gatehouseMask[idx] = 1;
        }
      }
    }
  }

  return { groundMask, elevMask, stairsMask, gatehouseMask, hasStairs };
}

/**
 * Elevation-aware deterministic 8-way A* pathfinder for military units.
 *
 * - Player units navigate a 2-layer state space `(x, y, onWall: 0 | 1)`:
 *   - Ground (`onWall = 0`): passable ground, open gatehouses, stockpile, and `stone_stairs`.
 *   - Elevated (`onWall = 1`): `stone_wall`, `gatehouse` battlements (even when closed), `square_tower`, and `great_tower`.
 *   - Transitions between `onWall = 0` and `onWall = 1` are ONLY permitted via `stone_stairs`.
 * - Enemy units navigate ground only: passable through open gatehouses (`gateOpen !== false`),
 *   strictly blocked by closed gatehouses, stone walls, stairs, towers, and other solid buildings.
 */
export function findUnitPath(
  state: SimState,
  unit: Unit,
  goal: TileCoord,
  maxNodes = 3500,
  preferElevated = false,
): TileCoord[] {
  const { width, height, tiles } = state.map;
  const sx = Math.round(unit.x);
  const sy = Math.round(unit.y);
  const gx = Math.round(goal.x);
  const gy = Math.round(goal.y);

  if (sx < 0 || sy < 0 || sx >= width || sy >= height) return [];
  if (gx < 0 || gy < 0 || gx >= width || gy >= height) return [];
  if (sx === gx && sy === gy) return [];

  const isPlayer = unit.faction === 'player';
  const { groundMask, elevMask, stairsMask, gatehouseMask, hasStairs } = buildUnitNavMasks(
    state,
    isPlayer,
  );

  const total = width * height;
  const startTileIdx = sy * width + sx;
  const goalTileIdx = gy * width + gx;

  const startOnWall = isPlayer && unit.wallHeight > 0 && elevMask[startTileIdx] === 1 ? 1 : 0;

  // Validate goal reachability layer(s)
  let acceptGroundGoal = false;
  let acceptWallGoal = false;

  if (!isPlayer) {
    if (groundMask[goalTileIdx] === 0) return [];
    acceptGroundGoal = true;
  } else {
    const goalHasGround = groundMask[goalTileIdx] === 1;
    const goalHasWall = elevMask[goalTileIdx] === 1;
    if (!goalHasGround && !goalHasWall) return [];

    if (goalHasWall && !goalHasGround) {
      acceptWallGoal = true;
    } else if (goalHasGround && !goalHasWall) {
      acceptGroundGoal = true;
    } else {
      // Open gatehouse tile supports both ground passage and battlements:
      // if already on walls or explicitly garrisoning (`preferElevated`), stay/ascend onto battlements;
      // otherwise accept shortest valid layer.
      if (startOnWall === 1 || preferElevated) {
        acceptWallGoal = true;
      } else {
        acceptGroundGoal = true;
        acceptWallGoal = true;
      }
    }
  }

  const stateCount = isPlayer ? total * 2 : total;
  const startStateIdx = startOnWall * total + startTileIdx;

  const gScore = new Float64Array(stateCount);
  gScore.fill(Number.POSITIVE_INFINITY);
  const cameFrom = new Int32Array(stateCount);
  cameFrom.fill(-1);
  const closed = new Uint8Array(stateCount);

  const open = new DeterministicMinHeap();
  const h0 = octileHeuristic(sx, sy, gx, gy);
  gScore[startStateIdx] = 0;
  open.push({ idx: startStateIdx, f: h0, h: h0 });

  let expanded = 0;

  while (open.size > 0 && expanded < maxNodes) {
    const current = open.pop()!;
    const cState = current.idx;

    if (closed[cState]) continue;
    closed[cState] = 1;
    expanded++;

    const cOnWall = cState >= total ? 1 : 0;
    const cTile = cOnWall === 1 ? cState - total : cState;

    if (
      cTile === goalTileIdx &&
      ((cOnWall === 0 && acceptGroundGoal) || (cOnWall === 1 && acceptWallGoal))
    ) {
      const path: TileCoord[] = [];
      let trace = cState;
      while (trace !== startStateIdx && trace !== -1) {
        const tIdx = trace >= total ? trace - total : trace;
        const tx = tIdx % width;
        const ty = (tIdx - tx) / width;
        path.push({ x: tx, y: ty });
        trace = cameFrom[trace];
      }
      path.reverse();
      return path;
    }

    const cx = cTile % width;
    const cy = (cTile - cx) / width;
    const currentElev = tiles[cTile].elevation;
    const currentG = gScore[cState];

    for (let i = 0; i < NEIGHBORS.length; i++) {
      const [dx, dy, baseCost, isDiag] = NEIGHBORS[i];
      const nx = cx + dx;
      const ny = cy + dy;

      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;

      const nTile = ny * width + nx;
      const orthoA = cy * width + nx;
      const orthoB = ny * width + cx;

      if (cOnWall === 0) {
        // 1. Ground-to-ground step
        if (groundMask[nTile] === 1) {
          const canDiagGround =
            !isDiag || (groundMask[orthoA] === 1 && groundMask[orthoB] === 1);
          if (canDiagGround) {
            const nState = nTile;
            if (!closed[nState]) {
              const elevDiff = Math.abs(tiles[nTile].elevation - currentElev);
              const tentativeG = currentG + baseCost + elevDiff * ELEVATION_PENALTY;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }

        // 2. Ascend onto elevated wall/gatehouse/tower from stone_stairs
        if (isPlayer && stairsMask[cTile] === 1 && elevMask[nTile] === 1) {
          const canAscend =
            !isDiag || elevMask[orthoA] === 1 || elevMask[orthoB] === 1;
          if (canAscend) {
            const nState = total + nTile;
            if (!closed[nState]) {
              const tentativeG = currentG + baseCost + 0.1;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }

        // 3. Ascend onto Gatehouse battlements directly via internal turret stairs
        if (
          isPlayer &&
          gatehouseMask[nTile] === 1 &&
          elevMask[nTile] === 1 &&
          stairsMask[cTile] === 0
        ) {
          const canAscend =
            !isDiag ||
            (groundMask[orthoA] === 1 && groundMask[orthoB] === 1) ||
            elevMask[orthoA] === 1 ||
            elevMask[orthoB] === 1;
          if (canAscend) {
            const nState = total + nTile;
            if (!closed[nState]) {
              const stairCost = cTile === startTileIdx || !hasStairs ? 0.35 : 10.0;
              const tentativeG = currentG + baseCost + stairCost;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }
      } else {
        // Currently on elevated wall/gatehouse/tower (isPlayer guaranteed)
        // 1. Elevated-to-elevated movement along walls, gatehouse battlements, and towers
        if (elevMask[nTile] === 1) {
          const canDiagWall =
            !isDiag || (elevMask[orthoA] === 1 && elevMask[orthoB] === 1);
          if (canDiagWall) {
            const nState = total + nTile;
            if (!closed[nState]) {
              const tentativeG = currentG + baseCost;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }

        // 2. Descend off walls onto stone_stairs
        if (stairsMask[nTile] === 1) {
          const canDescend =
            !isDiag || elevMask[orthoA] === 1 || elevMask[orthoB] === 1;
          if (canDescend) {
            const nState = nTile;
            if (!closed[nState]) {
              const tentativeG = currentG + baseCost + 0.1;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }

        // 3. Descend from Gatehouse battlements directly onto adjacent ground via internal turret stairs
        //    (only when unit started on battlements, so ground units don't hop over closed gatehouses)
        if (
          startOnWall === 1 &&
          gatehouseMask[cTile] === 1 &&
          groundMask[nTile] === 1 &&
          stairsMask[nTile] === 0
        ) {
          const canDescend =
            !isDiag ||
            (groundMask[orthoA] === 1 && groundMask[orthoB] === 1) ||
            elevMask[orthoA] === 1 ||
            elevMask[orthoB] === 1;
          if (canDescend) {
            const nState = nTile;
            if (!closed[nState]) {
              const stairCost = nTile === goalTileIdx || !hasStairs ? 0.35 : 10.0;
              const tentativeG = currentG + baseCost + stairCost;
              if (tentativeG < gScore[nState] - 1e-9) {
                cameFrom[nState] = cState;
                gScore[nState] = tentativeG;
                const h = octileHeuristic(nx, ny, gx, gy);
                open.push({ idx: nState, f: tentativeG + h, h });
              }
            }
          }
        }
      }
    }
  }

  return [];
}
