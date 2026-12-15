import {
  canPlaceBuilding as canPlaceBuildingOnState,
  canReconstructFromRubble as canReconstructFromRubbleOnState,
  canRepairBuilding as canRepairBuildingOnState,
  countDamagedOrBreached as countDamagedOrBreachedOnState,
  demolishBuilding as demolishBuildingOnState,
  getBuildingAt,
  getRepairCost as getRepairCostForBuilding,
  getRubbleAt as getRubbleAtOnState,
  initializeCastleCore,
  placeBuilding as placeBuildingOnState,
  placeWallLine as placeWallLineOnState,
  reconstructFromRubble as reconstructFromRubbleOnState,
  repairAndRebuildAll as repairAndRebuildAllOnState,
  repairBuilding as repairBuildingOnState,
  setGatehouseAutoMode as setGatehouseAutoModeOnState,
  toggleGatehouse as toggleGatehouseOnState,
  type DamagedOrBreachedSummary,
  type PlaceBuildingResult,
  type PlacementCheck,
  type ReconstructCheckResult,
  type RepairAndRebuildAllResult,
  type RepairBuildingResult,
} from './buildings';
import {
  createDefaultCampaignState,
  evaluateCampaignObjectives,
  getCampaignChapter,
  tickCampaign,
} from './campaign';
import {
  commandUnitsAttack,
  commandUnitsMove,
  recruitUnit as recruitUnitOnState,
  spawnUnit,
  tickCombat,
  type RecruitUnitResult,
  type RecruitableUnitType,
} from './combat';
import { ageVisualEffects, tickEconomy } from './economy';
import { generateValleyMap, PLAYABLE_MAP_HEIGHT, PLAYABLE_MAP_WIDTH } from './map';
import { isTileWalkable } from './pathfinding';
import { pushScribeAlert, refreshPopularityMetrics, tickPopularity } from './popularity';
import type {
  AudioEvent,
  Building,
  BuildingOrientation,
  BuildingType,
  CampaignChapter,
  MapData,
  RationLevel,
  Resources,
  RubblePatch,
  SimSpeed,
  SimState,
  StepResult,
  TaxLevel,
  TileCoord,
  Unit,
  UnitType,
} from './types';
import { ADVANCED_SIEGE_WAVES, launchNextWave, tickWaves } from './waves';

export const TICK_RATE = 20;
export const FIXED_DT = 1 / TICK_RATE;
export const MAX_FRAME_DELTA = 0.25;

const ACCUMULATOR_EPSILON = 1e-9;

/**
 * Pure headless fixed-timestep simulation engine (20 ticks/sec).
 */
export class GameEngine {
  private state: SimState;
  private accumulator = 0;
  private lastActiveSpeed: Exclude<SimSpeed, 0> = 1;

  constructor(map: MapData = generateValleyMap(), initialSpeed: SimSpeed = 1) {
    this.state = initializeCastleCore(map);
    this.state.speed = initialSpeed;
    if (initialSpeed !== 0) {
      this.lastActiveSpeed = initialSpeed;
    }
  }

  public setSpeed(speed: SimSpeed): void {
    this.state.speed = speed;
    if (speed !== 0) {
      this.lastActiveSpeed = speed;
    }
  }

  public togglePause(): SimSpeed {
    if (this.state.speed === 0) {
      this.state.speed = this.lastActiveSpeed;
    } else {
      this.state.speed = 0;
    }
    return this.state.speed;
  }

  public canPlaceBuilding(type: BuildingType, x: number, y: number): PlacementCheck {
    return canPlaceBuildingOnState(this.state, type, x, y);
  }

  public placeBuilding(
    type: BuildingType,
    x: number,
    y: number,
    orientation?: BuildingOrientation,
  ): PlaceBuildingResult {
    return placeBuildingOnState(this.state, type, x, y, orientation);
  }

  public demolishBuilding(buildingId: number): boolean {
    return demolishBuildingOnState(this.state, buildingId);
  }

  public demolishAt(tx: number, ty: number): boolean {
    const building = getBuildingAt(this.state, tx, ty);
    if (!building) {
      return false;
    }
    return demolishBuildingOnState(this.state, building.id);
  }

  public setRationLevel(level: RationLevel): void {
    this.state.popularity.rationLevel = level;
    refreshPopularityMetrics(this.state);
  }

  public setTaxLevel(level: TaxLevel): void {
    this.state.popularity.taxLevel = level;
    refreshPopularityMetrics(this.state);
  }

  public placeWallLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): { placed: Building[]; skipped: number } {
    return placeWallLineOnState(this.state, x0, y0, x1, y1);
  }

  public toggleGatehouse(buildingId: number): boolean {
    return toggleGatehouseOnState(this.state, buildingId);
  }

  public setGatehouseAutoMode(buildingId: number): boolean {
    return setGatehouseAutoModeOnState(this.state, buildingId);
  }

  public getRepairCost(buildingId: number): Partial<Resources> {
    const building = this.state.buildings.find((b) => b.id === buildingId);
    if (!building) {
      return {};
    }
    return getRepairCostForBuilding(building);
  }

  public canRepairBuilding(buildingId: number): RepairBuildingResult {
    return canRepairBuildingOnState(this.state, buildingId);
  }

  public repairBuilding(buildingId: number): RepairBuildingResult {
    return repairBuildingOnState(this.state, buildingId);
  }

  public getRubbleAt(tx: number, ty: number): RubblePatch | null {
    return getRubbleAtOnState(this.state, tx, ty);
  }

  public canReconstructFromRubble(tx: number, ty: number): ReconstructCheckResult {
    return canReconstructFromRubbleOnState(this.state, tx, ty);
  }

  public reconstructFromRubble(tx: number, ty: number): PlaceBuildingResult {
    return reconstructFromRubbleOnState(this.state, tx, ty);
  }

  public repairAndRebuildAll(): RepairAndRebuildAllResult {
    return repairAndRebuildAllOnState(this.state);
  }

  public countDamagedOrBreached(): DamagedOrBreachedSummary {
    return countDamagedOrBreachedOnState(this.state);
  }

  public recruitUnit(type: RecruitableUnitType): RecruitUnitResult {
    return recruitUnitOnState(this.state, type);
  }

  public selectUnits(unitIds: number[]): void {
    const idSet = new Set(unitIds);
    for (let i = 0; i < this.state.units.length; i++) {
      const unit = this.state.units[i];
      unit.selected = unit.faction === 'player' && idSet.has(unit.id);
    }
  }

  public commandSelectedMove(goal: TileCoord, preferElevated = false): number {
    const selectedIds = this.state.units
      .filter((u) => u.selected && u.faction === 'player')
      .map((u) => u.id);
    return commandUnitsMove(this.state, selectedIds, goal, preferElevated);
  }

  public commandSelectedAttack(targetUnitId: number): number {
    const selectedIds = this.state.units
      .filter((u) => u.selected && u.faction === 'player')
      .map((u) => u.id);
    return commandUnitsAttack(this.state, selectedIds, targetUnitId);
  }

  public spawnEnemyUnit(type: UnitType, x: number, y: number): Unit {
    return spawnUnit(this.state, type, 'enemy', x, y);
  }

  /**
   * Returns all pending simulation audio events since the last drain and clears the queue.
   */
  public drainAudioEvents(): AudioEvent[] {
    if (this.state.audioEvents.length === 0) {
      return [];
    }
    const events = this.state.audioEvents.slice();
    this.state.audioEvents.length = 0;
    return events;
  }

  /**
   * Immediately launches the next scheduled siege wave if in prep phase.
   */
  public triggerNextWaveNow(): boolean {
    return launchNextWave(this.state);
  }

  /**
   * Regenerates the valley map and cleanly resets the entire castle simulation to tick 0.
   */
  public resetGame(seed?: number): void {
    const nextSeed = seed ?? this.state.map.seed;
    const freshMap = generateValleyMap(this.state.map.width, this.state.map.height, nextSeed);
    this.state = initializeCastleCore(freshMap);
    this.state.speed = 1;
    this.lastActiveSpeed = 1;
    this.accumulator = 0;
  }

  /**
   * Initializes a Story Campaign chapter with its map seed, starting resources, waves, and objectives.
   */
  public startCampaignChapter(chapterId: number): CampaignChapter | null {
    const chapter = getCampaignChapter(chapterId);
    if (!chapter) {
      return null;
    }

    const map = generateValleyMap(PLAYABLE_MAP_WIDTH, PLAYABLE_MAP_HEIGHT, chapter.mapSeed);
    this.state = initializeCastleCore(map);
    this.state.resources = {
      ...this.state.resources,
      ...chapter.startingResources,
    };
    this.state.campaign = createDefaultCampaignState(chapter);
    this.state.campaign.objectiveProgress = evaluateCampaignObjectives(this.state);

    const firstWave = chapter.waves[0];
    this.state.siege = {
      currentWave: 0,
      totalWaves: chapter.waves.length,
      phase: 'prep',
      countdownSeconds: firstWave ? firstWave.prepSeconds : 90,
      activeWaveTitle: firstWave ? firstWave.title : '',
      enemiesRemaining: 0,
      totalEnemiesKilled: 0,
      wallsBreached: 0,
    };

    this.state.tick = 0;
    this.state.timeSeconds = 0;
    this.state.speed = 1;
    this.lastActiveSpeed = 1;
    this.accumulator = 0;

    return chapter;
  }

  /**
   * Resets the simulation to default 5-wave Skirmish mode.
   */
  public startSkirmish(seed = 1066): void {
    const freshMap = generateValleyMap(PLAYABLE_MAP_WIDTH, PLAYABLE_MAP_HEIGHT, seed);
    this.state = initializeCastleCore(freshMap);
    this.state.speed = 1;
    this.lastActiveSpeed = 1;
    this.accumulator = 0;
  }

  /**
   * Starts "Castle Siege Warfare" mode on an 80×80 Grand Valley: a double-ring concentric
   * medieval fortress with Great Lookout Tower, 4 Corner Square Towers, Inner & Outer Gatehouses,
   * Fire Braziers, concealed Spike Traps, 20 garrisoned troops + The Lord, and ADVANCED_SIEGE_WAVES.
   */
  public startSiegeDefense(seed = 1066): void {
    const freshMap = generateValleyMap(PLAYABLE_MAP_WIDTH, PLAYABLE_MAP_HEIGHT, seed);
    this.state = initializeCastleCore(freshMap);

    // Grant temporary construction budget so pre-built castle placement never fails
    this.state.resources = {
      ...this.state.resources,
      wood: 8000,
      stone: 8000,
      gold: 8000,
    };

    const kx = freshMap.keepSite.x;
    const ky = freshMap.keepSite.y;

    const tryPlace = (
      type: BuildingType,
      x: number,
      y: number,
      orientation?: BuildingOrientation,
    ): Building | undefined => {
      if (canPlaceBuildingOnState(this.state, type, x, y).valid) {
        const res = placeBuildingOnState(this.state, type, x, y, orientation);
        return res.building;
      }
      for (let r = 1; r <= 4; r++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (canPlaceBuildingOnState(this.state, type, x + dx, y + dy).valid) {
              const res = placeBuildingOnState(this.state, type, x + dx, y + dy, orientation);
              return res.building;
            }
          }
        }
      }
      return undefined;
    };

    // --- 1. Inner Citadel around Keep (40, 40) ---
    tryPlace('armoury', kx - 5, ky - 3);
    tryPlace('barracks', kx - 6, ky - 6);
    tryPlace('hovel', kx - 2, ky - 5);
    tryPlace('hovel', kx + 2, ky + 3);
    tryPlace('fletcher', kx - 5, ky + 4);
    tryPlace('poleturner', kx + 4, ky - 1);
    tryPlace('blacksmith', kx + 4, ky + 2);

    const greatTower = tryPlace('great_tower', kx - 1, ky - 8);
    const innerGate = tryPlace('gatehouse', kx - 1, ky + 5, 'ew');
    tryPlace('stone_stairs', kx - 2, ky + 5, 'ew');

    // Inner stone curtain walls
    placeWallLineOnState(this.state, kx - 7, ky - 6, kx - 7, ky + 5);
    placeWallLineOnState(this.state, kx + 6, ky - 6, kx + 6, ky + 5);
    placeWallLineOnState(this.state, kx - 7, ky - 7, kx - 2, ky - 7);
    placeWallLineOnState(this.state, kx + 2, ky - 7, kx + 6, ky - 7);
    placeWallLineOnState(this.state, kx - 7, ky + 6, kx - 3, ky + 6);
    placeWallLineOnState(this.state, kx + 1, ky + 6, kx + 6, ky + 6);

    // --- 2. Outer Bailey Perimeter (x: 28..52, y: 29..50) ---
    const nwTower = tryPlace('square_tower', 28, 29);
    const neTower = tryPlace('square_tower', 50, 29);
    const swTower = tryPlace('square_tower', 28, 49);
    const seTower = tryPlace('square_tower', 50, 49);
    const southOuterGate = tryPlace('gatehouse', 39, 49, 'ew');
    const eastOuterGate = tryPlace('gatehouse', 50, 39, 'ns');
    tryPlace('stone_stairs', 38, 49, 'ew');
    tryPlace('stone_stairs', 49, 41, 'ns');

    // Continuous outer stone wall ring
    placeWallLineOnState(this.state, 30, 29, 49, 29);
    placeWallLineOnState(this.state, 28, 31, 28, 48);
    placeWallLineOnState(this.state, 30, 50, 37, 50);
    placeWallLineOnState(this.state, 41, 50, 49, 50);
    placeWallLineOnState(this.state, 51, 31, 51, 38);
    placeWallLineOnState(this.state, 51, 41, 51, 48);

    // 4 Fire Braziers flanking towers & gatehouses to grant Flaming Arrows
    tryPlace('brazier', 30, 31);
    tryPlace('brazier', 49, 31);
    tryPlace('brazier', 30, 48);
    tryPlace('brazier', 49, 48);

    // 6 Spike Traps guarding the outer approaches
    tryPlace('kill_pit', 39, 27);
    tryPlace('kill_pit', 40, 27);
    tryPlace('kill_pit', 26, 39);
    tryPlace('kill_pit', 26, 40);
    tryPlace('kill_pit', 53, 39);
    tryPlace('kill_pit', 53, 40);

    // Apply generous Siege Defense treasury after castle construction
    this.state.resources = {
      ...this.state.resources,
      wood: 260,
      stone: 240,
      gold: 450,
      apples: 40,
      bread: 30,
      meat: 20,
      bows: 10,
      crossbows: 8,
      spears: 8,
      pikes: 6,
      swords: 6,
      maces: 6,
    };

    // --- 3. Ready Garrison: 6 Archers + 4 Crossbowmen atop elevated fortifications ---
    const elevatedPosts: Array<{
      building: Building | undefined;
      dx: number;
      dy: number;
      type: 'archer' | 'crossbowman';
    }> = [
      { building: greatTower, dx: 0, dy: 0, type: 'crossbowman' },
      { building: greatTower, dx: 2, dy: 0, type: 'archer' },
      { building: greatTower, dx: 1, dy: 2, type: 'archer' },
      { building: nwTower, dx: 0, dy: 0, type: 'archer' },
      { building: nwTower, dx: 1, dy: 1, type: 'crossbowman' },
      { building: neTower, dx: 0, dy: 0, type: 'archer' },
      { building: swTower, dx: 0, dy: 0, type: 'crossbowman' },
      { building: seTower, dx: 1, dy: 1, type: 'archer' },
      { building: southOuterGate ?? innerGate, dx: 0, dy: 0, type: 'crossbowman' },
      { building: eastOuterGate ?? innerGate, dx: 0, dy: 1, type: 'archer' },
    ];

    for (const post of elevatedPosts) {
      const b = post.building;
      if (!b) continue;
      const sx = b.x + Math.min(post.dx, b.width - 1);
      const sy = b.y + Math.min(post.dy, b.height - 1);
      const unit = spawnUnit(this.state, post.type, 'player', sx, sy);
      const height =
        b.wallHeight ?? (b.type === 'great_tower' ? 3 : b.type === 'square_tower' ? 2 : 1);
      unit.wallHeight = Math.max(unit.wallHeight, height);
      unit.preferElevated = true;
    }

    // --- 4. Baileys Melee Garrison: 3 Pikemen, 4 Macemen, 3 Swordsmen ---
    const baileyQueue: Array<'pikeman' | 'maceman' | 'swordsman'> = [
      'pikeman',
      'pikeman',
      'pikeman',
      'maceman',
      'maceman',
      'maceman',
      'maceman',
      'swordsman',
      'swordsman',
      'swordsman',
    ];
    const baileyCandidates: ReadonlyArray<readonly [number, number]> = [
      [kx - 1, ky + 3],
      [kx + 1, ky + 3],
      [kx - 2, ky + 4],
      [kx + 2, ky + 4],
      [kx, ky + 4],
      [kx - 4, ky + 7],
      [kx + 4, ky + 7],
      [kx - 8, ky],
      [kx + 8, ky],
      [kx, ky + 8],
      [kx - 2, ky + 8],
      [kx + 2, ky + 8],
    ];
    let candidateIdx = 0;
    for (const uType of baileyQueue) {
      let sx = kx;
      let sy = ky + 3;
      while (candidateIdx < baileyCandidates.length) {
        const [cx, cy] = baileyCandidates[candidateIdx++];
        if (isTileWalkable(this.state, cx, cy)) {
          sx = cx;
          sy = cy;
          break;
        }
      }
      spawnUnit(this.state, uType, 'player', sx, sy);
    }

    // Configure ADVANCED_SIEGE_WAVES with 25-second prep countdown
    const firstWave = ADVANCED_SIEGE_WAVES[0];
    this.state.siege = {
      currentWave: 0,
      totalWaves: ADVANCED_SIEGE_WAVES.length,
      phase: 'prep',
      countdownSeconds: firstWave.prepSeconds,
      activeWaveTitle: firstWave.title,
      enemiesRemaining: 0,
      totalEnemiesKilled: 0,
      wallsBreached: 0,
      siegeDefenseMode: true,
    };

    pushScribeAlert(
      this.state,
      'info',
      'Castle Siege Defense! Man the walls and repel all 5 siege waves!',
    );
    refreshPopularityMetrics(this.state);

    this.state.tick = 0;
    this.state.timeSeconds = 0;
    this.state.speed = 1;
    this.lastActiveSpeed = 1;
    this.accumulator = 0;
  }

  /**
   * Advances simulation using a fixed-timestep accumulator.
   * Clamps huge frame deltas to MAX_FRAME_DELTA (0.25s) to prevent spiral of death.
   */
  public step(realDeltaSeconds: number): StepResult {
    if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds <= 0) {
      return {
        ticksRun: 0,
        alpha: this.getAlpha(),
      };
    }

    const clampedDelta = Math.min(realDeltaSeconds, MAX_FRAME_DELTA);

    if (this.state.speed === 0) {
      return {
        ticksRun: 0,
        alpha: this.getAlpha(),
      };
    }

    this.accumulator += clampedDelta * this.state.speed;

    let ticksRun = 0;
    while (this.accumulator + ACCUMULATOR_EPSILON >= FIXED_DT) {
      this.accumulator = Math.max(0, this.accumulator - FIXED_DT);
      this.runTick();
      ticksRun++;
    }

    return {
      ticksRun,
      alpha: this.getAlpha(),
    };
  }

  public getState(): Readonly<SimState> {
    return this.state;
  }

  private runTick(): void {
    if (this.state.gameStatus !== 'playing') {
      ageVisualEffects(this.state, FIXED_DT);
      return;
    }

    this.state.tick++;
    this.state.timeSeconds = this.state.tick * FIXED_DT;
    tickEconomy(this.state, FIXED_DT);
    tickPopularity(this.state, FIXED_DT);
    tickCombat(this.state, FIXED_DT);
    tickWaves(this.state, FIXED_DT);
    tickCampaign(this.state);
  }

  private getAlpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / FIXED_DT));
  }
}
