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
import { generateValleyMap } from './map';
import { refreshPopularityMetrics, tickPopularity } from './popularity';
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
import { launchNextWave, tickWaves } from './waves';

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

    const map = generateValleyMap(48, 48, chapter.mapSeed);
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
    const freshMap = generateValleyMap(48, 48, seed);
    this.state = initializeCastleCore(freshMap);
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
