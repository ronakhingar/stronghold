export type TerrainType = 'grass' | 'fertile' | 'forest' | 'stone' | 'water' | 'sand';

export interface Tile {
  x: number;
  y: number;
  terrain: TerrainType;
  elevation: number;
  wood: number;
  stone: number;
  variant: number;
  passable: boolean;
  buildable: boolean;
}

export interface TileCoord {
  x: number;
  y: number;
}

export interface MapData {
  width: number;
  height: number;
  seed: number;
  tiles: Tile[];
  keepSite: TileCoord;
}

/** 0 = paused, 1 = normal (1x), 2 = fast (2x) */
export type SimSpeed = 0 | 1 | 2;

/** 4-angle isometric camera rotation: 0 = N (0°), 1 = E (90° CW), 2 = S (180°), 3 = W (270° CW). */
export type CameraRotation = 0 | 1 | 2 | 3;

/** Classic 8-way isometric compass directions (clockwise from North / screen-up). */
export type Direction8 = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';

export type ResourceType =
  | 'wood'
  | 'stone'
  | 'gold'
  | 'wheat'
  | 'flour'
  | 'apples'
  | 'bread'
  | 'meat'
  | 'bows'
  | 'spears'
  | 'swords'
  | 'crossbows'
  | 'pikes'
  | 'maces';

export type Resources = Record<ResourceType, number>;

export type BuildingType =
  | 'keep'
  | 'stockpile'
  | 'granary'
  | 'hovel'
  | 'woodcutter'
  | 'quarry'
  | 'apple_orchard'
  | 'wheat_farm'
  | 'mill'
  | 'bakery'
  | 'hunter_post'
  | 'flower_garden'
  | 'gallows'
  | 'stone_wall'
  | 'stone_stairs'
  | 'gatehouse'
  | 'square_tower'
  | 'great_tower'
  | 'armoury'
  | 'fletcher'
  | 'poleturner'
  | 'blacksmith'
  | 'barracks'
  | 'kill_pit'
  | 'brazier';

export type BuildingCategory = 'core' | 'town' | 'industry' | 'food' | 'castle' | 'military';

/**
 * Dual-axis orientation for rotatable fortifications (Gatehouses & Stone Stairs):
 * - `'ew'`: Gatehouse wall line runs East-West (X-axis), arched road & portcullis face North-South (Y-axis).
 * - `'ns'`: Gatehouse wall line runs North-South (Y-axis), arched road & portcullis face East-West (X-axis).
 */
export type BuildingOrientation = 'ew' | 'ns';

export interface BuildingDef {
  type: BuildingType;
  name: string;
  category: BuildingCategory;
  width: number;
  height: number;
  cost: Partial<Resources>;
  maxWorkers: number;
  housingBonus: number;
  buildableByPlayer: boolean;
  terrainRule: 'any_buildable' | 'fertile' | 'stone';
  wallHeight?: number;
  description: string;
}

export interface Building {
  id: number;
  type: BuildingType;
  x: number;
  y: number;
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  workerIds: number[];
  workProgress: number;
  active: boolean;
  growthStage: number;
  builtAtTick: number;
  gateOpen?: boolean;
  gateManualLock?: boolean;
  gateAutoClosed?: boolean;
  wallHeight?: number;
  orientation?: BuildingOrientation;
  trapCharges?: number;
}

export type PeasantRole =
  | 'idle'
  | 'woodcutter'
  | 'mason'
  | 'orchard_farmer'
  | 'wheat_farmer'
  | 'miller'
  | 'baker'
  | 'hunter'
  | 'fletcher'
  | 'poleturner'
  | 'blacksmith';

export type PeasantState =
  | 'idle_campfire'
  | 'walking_to_work'
  | 'working'
  | 'walking_to_resource'
  | 'fetching_input'
  | 'hauling_to_storage'
  | 'returning_to_campfire';

export interface Peasant {
  id: number;
  x: number;
  y: number;
  direction: Direction8;
  role: PeasantRole;
  state: PeasantState;
  assignedBuildingId: number | null;
  targetX: number;
  targetY: number;
  path: TileCoord[];
  pathIndex: number;
  carrying: ResourceType | null;
  carryAmount: number;
  workTimer: number;
  animTimer: number;
  attackTimer?: number;
  speed: number;
}

export interface VisualEffect {
  id: number;
  kind:
    | 'woodchips'
    | 'stonechips'
    | 'dust'
    | 'smoke'
    | 'resource_popup'
    | 'hit_spark'
    | 'arrow_stick'
    | 'blood_hit'
    | 'forge_spark'
    | 'rubble_collapse'
    | 'boulder_impact'
    | 'fire_flame'
    | 'gate_dust';
  x: number;
  y: number;
  text?: string;
  age: number;
  maxAge: number;
}

export type AudioEventKind =
  | 'bow_twang'
  | 'sword_clash'
  | 'wood_chop'
  | 'stone_mine'
  | 'gold_clink'
  | 'build_place'
  | 'gate_clang'
  | 'war_horn'
  | 'ram_thud'
  | 'catapult_launch'
  | 'wall_collapse'
  | 'victory_fanfare'
  | 'defeat_toll'
  | 'voice_granary_empty'
  | 'voice_people_leaving'
  | 'voice_gate_closing'
  | 'voice_wall_breached'
  | 'voice_wave_incoming'
  | 'voice_victory'
  | 'voice_defeat'
  | 'voice_repair_done'
  | 'voice_taunt_rat'
  | 'voice_taunt_snake'
  | 'voice_taunt_pig'
  | 'voice_taunt_wolf';

export interface AudioEvent {
  id: number;
  kind: AudioEventKind;
  tick: number;
}

export interface CollapsedBlueprint {
  type: BuildingType;
  originX: number;
  originY: number;
  width: number;
  height: number;
  orientation?: BuildingOrientation;
}

export interface RubblePatch {
  x: number;
  y: number;
  variant: number;
  collapsedBuilding?: CollapsedBlueprint;
}

export type GameStatus = 'playing' | 'victory' | 'defeat';

export type WaveSpawnSide = 'north' | 'east' | 'west';

export type UnitType =
  | 'lord'
  | 'archer'
  | 'crossbowman'
  | 'spearman'
  | 'pikeman'
  | 'maceman'
  | 'swordsman'
  | 'battering_ram'
  | 'catapult';

export interface WaveEnemyGroup {
  type: UnitType;
  count: number;
  spawnSide: WaveSpawnSide;
}

export interface WaveDef {
  waveNumber: number;
  title: string;
  announceText: string;
  prepSeconds: number;
  bountyGold: number;
  enemies: WaveEnemyGroup[];
}

export type SiegePhase = 'prep' | 'active' | 'victory' | 'defeat';

export interface SiegeState {
  currentWave: number;
  totalWaves: number;
  phase: SiegePhase;
  countdownSeconds: number;
  activeWaveTitle: string;
  enemiesRemaining: number;
  totalEnemiesKilled: number;
  wallsBreached: number;
  siegeDefenseMode?: boolean;
}

export type UnitFaction = 'player' | 'enemy';

export type UnitState = 'idle' | 'moving' | 'attacking' | 'dead';

export interface UnitDef {
  type: UnitType;
  name: string;
  maxHp: number;
  attackDamage: number;
  attackRange: number;
  attackCooldown: number;
  moveSpeed: number;
  isRanged: boolean;
  goldCost: number;
  weaponCost?: 'bows' | 'spears' | 'swords' | 'crossbows' | 'pikes' | 'maces';
  recruitable: boolean;
  description: string;
}

export interface Unit {
  id: number;
  type: UnitType;
  faction: UnitFaction;
  x: number;
  y: number;
  direction: Direction8;
  hp: number;
  maxHp: number;
  state: UnitState;
  wallHeight: number;
  path: TileCoord[];
  pathIndex: number;
  targetUnitId: number | null;
  targetBuildingId: number | null;
  moveTarget: TileCoord | null;
  preferElevated?: boolean;
  attackTimer: number;
  animTimer: number;
  attackAnimTimer: number;
  selected: boolean;
  trapCooldown?: number;
}

export interface Projectile {
  id: number;
  kind: 'arrow' | 'bolt' | 'boulder';
  faction: UnitFaction;
  sourceUnitId: number;
  targetUnitId: number | null;
  targetBuildingId: number | null;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  x: number;
  y: number;
  z: number;
  progress: number;
  duration: number;
  arcHeight: number;
  damage: number;
  isFlaming?: boolean;
}

export type RationLevel = 'none' | 'half' | 'full' | 'double';

export type TaxLevel =
  | 'generous_bribe'
  | 'no_tax'
  | 'low_tax'
  | 'average_tax'
  | 'high_tax'
  | 'cruel_tax';

export type ScribeMood = 'happy' | 'neutral' | 'worried' | 'angry';

export interface ScribeAlert {
  id: number;
  severity: 'info' | 'warn' | 'danger';
  message: string;
  tick: number;
}

export interface PopularityBreakdown {
  foodRations: number;
  foodVariety: number;
  taxes: number;
  fearFactor: number;
  totalDelta: number;
}

export interface PopularityState {
  score: number;
  rationLevel: RationLevel;
  taxLevel: TaxLevel;
  fearFactor: number;
  workSpeedMultiplier: number;
  foodTypesAvailable: number;
  breakdown: PopularityBreakdown;
  scribeMood: ScribeMood;
  lastAlert: string;
  alerts: ScribeAlert[];
  cycleTimer: number;
  immigrationTimer: number;
  lastGoldDelta: number;
}

export type VillainId = 'rat' | 'snake' | 'pig' | 'wolf';

export interface CampaignGoal {
  minWood?: number;
  minFood?: number;
  minPop?: number;
  minPopularity?: number;
  surviveWaves: boolean;
}

export interface CampaignChapter {
  id: number;
  act: string;
  title: string;
  subtitle: string;
  villainId: VillainId;
  villainName: string;
  villainTitle: string;
  mapSeed: number;
  startingResources: Partial<Resources>;
  waves: WaveDef[];
  goal: CampaignGoal;
  briefing: {
    longarm: string;
    woolsack: string;
    villainTaunt: string;
    voiceKey: string;
  };
  victoryText: string;
}

export interface CampaignObjectiveProgress {
  woodMet: boolean;
  foodMet: boolean;
  popMet: boolean;
  popularityMet: boolean;
  wavesMet: boolean;
  allMet: boolean;
}

export interface CampaignState {
  active: boolean;
  chapterId: number | null;
  villainId: VillainId | null;
  villainTauntVisible: boolean;
  villainTauntText: string;
  objectiveProgress: CampaignObjectiveProgress;
}

export interface CastleAnimal {
  id: number;
  kind: 'hound' | 'deer' | 'sheep';
  x: number;
  y: number;
  direction: Direction8;
  targetX: number;
  targetY: number;
  animTimer: number;
  pauseTimer: number;
}

export interface SimState {
  tick: number;
  timeSeconds: number;
  speed: SimSpeed;
  map: MapData;
  resources: Resources;
  buildings: Building[];
  peasants: Peasant[];
  units: Unit[];
  animals: CastleAnimal[];
  projectiles: Projectile[];
  effects: VisualEffect[];
  campfire: TileCoord;
  population: number;
  housingCap: number;
  nextEntityId: number;
  popularity: PopularityState;
  siege: SiegeState;
  gameStatus: GameStatus;
  rubble: RubblePatch[];
  audioEvents: AudioEvent[];
  campaign: CampaignState;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface GridPoint {
  gx: number;
  gy: number;
}

export interface StepResult {
  ticksRun: number;
  alpha: number;
}

export interface MapStats {
  totalTiles: number;
  counts: Record<TerrainType, number>;
  totalWood: number;
  totalStone: number;
}
