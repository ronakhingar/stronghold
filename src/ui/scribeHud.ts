import type { BuildTool } from '../render/renderer';
import { BUILDING_DEFS, countDamagedOrBreached, getBuildingAt } from '../sim/buildings';
import { getCampaignChapter } from '../sim/campaign';
import { UNIT_DEFS, type RecruitableUnitType } from '../sim/combat';
import { getCompassLabel } from '../sim/iso';
import { getTile } from '../sim/map';
import { RATION_CONFIG, TAX_CONFIG } from '../sim/popularity';
import { getVillainPortraitHtml } from './campaignModal';
import type {
  Building,
  BuildingOrientation,
  BuildingType,
  CameraRotation,
  MapData,
  RationLevel,
  Resources,
  ResourceType,
  ScribeAlert,
  ScribeMood,
  SimSpeed,
  SimState,
  TaxLevel,
  TerrainType,
  TileCoord,
  Unit,
  UnitType,
} from '../sim/types';

export type BuildTab = 'industry' | 'food' | 'town' | 'castle' | 'military';

export interface ScribeHudCallbacks {
  onTogglePause: () => void;
  onSetSpeed: (speed: SimSpeed) => void;
  onCenterKeep: () => void;
  onSelectBuildTool: (tool: BuildTool) => void;
  onRotatePlacement?: () => void;
  onToggleRepairTool?: () => void;
  onRepairAll?: () => void;
  onRotateViewCW: () => void;
  onRotateViewCCW: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleEdgeScroll: () => void;
  onSetRationLevel: (level: RationLevel) => void;
  onSetTaxLevel: (level: TaxLevel) => void;
  onRecruitUnit: (type: RecruitableUnitType) => void;
  onToggleGatehouse: (buildingId: number) => void;
  onSpawnSkirmish: () => void;
  onSendWaveNow: () => void;
  onRestartGame: () => void;
  onOpenCampaign?: () => void;
  onStartSiegeDefense?: () => void;
  onNextChapter?: () => void;
  onToggleMute: () => boolean;
  onToggleMusic: () => void;
  onToggleVoice: () => void;
}

export const UNIT_LABELS: Record<UnitType, string> = {
  lord: 'The Lord',
  archer: 'Archer',
  crossbowman: 'Crossbowman',
  spearman: 'Spearman',
  pikeman: 'Pikeman',
  maceman: 'Maceman',
  swordsman: 'Swordsman',
  battering_ram: 'Battering Ram',
  catapult: 'Catapult',
};

export const TERRAIN_META: Record<TerrainType, { label: string; swatch: string; desc: string }> = {
  grass: { label: 'Meadow Grass', swatch: '#5e7a3d', desc: 'Open buildable valley ground' },
  fertile: { label: 'Fertile Loam', swatch: '#4a5d29', desc: 'Rich soil for orchards & farms' },
  forest: { label: 'Woodland', swatch: '#3d5627', desc: 'Harvestable oak & pine timber' },
  stone: { label: 'Stone Outcrop', swatch: '#868278', desc: 'Limestone & granite quarry deposit' },
  water: { label: 'River Water', swatch: '#35687a', desc: 'Natural river moat crossing' },
  sand: { label: 'Riverbank Sand', swatch: '#9b8964', desc: 'Sandy river shoreline' },
};

export const BUILD_BUTTON_META: Record<
  BuildingType,
  { shortLabel: string; tag: string; swatch: string }
> = {
  keep: { shortLabel: 'Keep', tag: 'Core', swatch: '#9c968a' },
  stockpile: { shortLabel: 'Stockpile', tag: 'Core', swatch: '#94744c' },
  granary: { shortLabel: 'Granary', tag: 'Core', swatch: '#b59149' },
  hovel: { shortLabel: 'Hovel', tag: '+8 Pop', swatch: '#c29d4c' },
  woodcutter: { shortLabel: 'Woodcutter', tag: '2×2 · Logs', swatch: '#6d4e2d' },
  quarry: { shortLabel: 'Quarry', tag: '3×3 · Stone', swatch: '#8e8a80' },
  apple_orchard: { shortLabel: 'Apple Orchard', tag: '3×3 · Apples', swatch: '#557431' },
  wheat_farm: { shortLabel: 'Wheat Farm', tag: '3×3 · Wheat', swatch: '#cfa23a' },
  mill: { shortLabel: 'Windmill', tag: '2×2 · Flour', swatch: '#cbbda0' },
  bakery: { shortLabel: 'Bakery', tag: '2×2 · Bread', swatch: '#a6573d' },
  hunter_post: { shortLabel: "Hunter's Post", tag: '2×2 · Meat+Bow', swatch: '#6f8c42' },
  flower_garden: { shortLabel: 'Flower Garden', tag: '+2 Good', swatch: '#d65b92' },
  gallows: { shortLabel: 'Gallows', tag: '+6% Fear', swatch: '#9e2f2b' },
  stone_wall: { shortLabel: 'Stone Wall', tag: 'Drag · H1', swatch: '#9f9b90' },
  stone_stairs: { shortLabel: 'Stone Stairs', tag: '1×1 · Climb', swatch: '#8b877d' },
  gatehouse: { shortLabel: 'Gatehouse', tag: '2×2 · Gate', swatch: '#b3aea1' },
  square_tower: { shortLabel: 'Square Tower', tag: '2×2 · H2', swatch: '#c9c4b6' },
  great_tower: { shortLabel: 'Great Tower', tag: '3×3 · H3 Deck', swatch: '#cec2a8' },
  armoury: { shortLabel: 'Armoury', tag: '2×2 · Store', swatch: '#6c8aa8' },
  fletcher: { shortLabel: 'Fletcher', tag: '2×2 · Bows', swatch: '#4a7a42' },
  poleturner: { shortLabel: 'Poleturner', tag: '2×2 · Spears', swatch: '#a68b52' },
  blacksmith: { shortLabel: 'Blacksmith', tag: '2×2 · Swords', swatch: '#c46c3b' },
  barracks: { shortLabel: 'Barracks', tag: '3×3 · Troops', swatch: '#4f7aa8' },
  kill_pit: { shortLabel: 'Spike Trap', tag: '1×1 · 45 Dmg', swatch: '#6b4e2b' },
  brazier: { shortLabel: 'Fire Brazier', tag: '1×1 · Fire Arrow', swatch: '#e67324' },
};

interface BuildTabConfig {
  id: BuildTab;
  label: string;
  buildings: readonly BuildingType[];
}

const BUILD_TABS: readonly BuildTabConfig[] = [
  {
    id: 'industry',
    label: 'Industry',
    buildings: ['woodcutter', 'quarry'],
  },
  {
    id: 'food',
    label: 'Food',
    buildings: ['apple_orchard', 'wheat_farm', 'mill', 'bakery', 'hunter_post'],
  },
  {
    id: 'town',
    label: 'Town',
    buildings: ['hovel', 'flower_garden', 'gallows'],
  },
  {
    id: 'castle',
    label: 'Castle',
    buildings: [
      'stone_wall',
      'stone_stairs',
      'gatehouse',
      'square_tower',
      'great_tower',
      'kill_pit',
      'brazier',
    ],
  },
  {
    id: 'military',
    label: 'Military',
    buildings: ['armoury', 'fletcher', 'poleturner', 'blacksmith', 'barracks'],
  },
];

const RECRUITABLE_UNITS: ReadonlyArray<{
  type: RecruitableUnitType;
  label: string;
  weaponLabel: string;
  weaponKey: 'bows' | 'crossbows' | 'spears' | 'pikes' | 'swords' | 'maces';
  weaponPlural: string;
}> = [
  { type: 'archer', label: 'Archer', weaponLabel: 'Bow', weaponKey: 'bows', weaponPlural: 'Bows' },
  {
    type: 'crossbowman',
    label: 'Crossbowman',
    weaponLabel: 'Xbow',
    weaponKey: 'crossbows',
    weaponPlural: 'Xbows',
  },
  { type: 'spearman', label: 'Spearman', weaponLabel: 'Spear', weaponKey: 'spears', weaponPlural: 'Spears' },
  { type: 'pikeman', label: 'Pikeman', weaponLabel: 'Pike', weaponKey: 'pikes', weaponPlural: 'Pikes' },
  { type: 'swordsman', label: 'Swordsman', weaponLabel: 'Sword', weaponKey: 'swords', weaponPlural: 'Swords' },
  { type: 'maceman', label: 'Maceman', weaponLabel: 'Mace', weaponKey: 'maces', weaponPlural: 'Maces' },
];

const RATION_BUTTONS: ReadonlyArray<{ level: RationLevel; short: string }> = [
  { level: 'none', short: 'None' },
  { level: 'half', short: 'Half' },
  { level: 'full', short: 'Full' },
  { level: 'double', short: 'Double' },
];

const TAX_BUTTONS: ReadonlyArray<{ level: TaxLevel; short: string }> = [
  { level: 'generous_bribe', short: 'Bribe' },
  { level: 'no_tax', short: 'None' },
  { level: 'low_tax', short: 'Low' },
  { level: 'average_tax', short: 'Avg' },
  { level: 'high_tax', short: 'High' },
  { level: 'cruel_tax', short: 'Cruel' },
];

/**
 * Pure formatting helper for signed popularity deltas (e.g. `+3`, `0`, `-4`).
 */
export function formatDelta(n: number): string {
  const clean = Object.is(n, -0) || n === 0 ? 0 : n;
  if (clean > 0) return `+${clean}`;
  return `${clean}`;
}

/**
 * Pure formatting helper for signed per-cycle gold deltas (e.g. `+8g`, `0g`, `-4g`).
 */
export function formatGoldDelta(n: number): string {
  const clean = Object.is(n, -0) || n === 0 ? 0 : n;
  if (clean > 0) return `+${clean}g`;
  return `${clean}g`;
}

/**
 * Pure formatting helper for wave countdown timer (`MM:SS`).
 */
export function formatCountdown(seconds: number): string {
  const clamped = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatBuildingCostLabel(cost: Partial<Resources>): string {
  const parts: string[] = [];
  if (cost.wood && cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.stone && cost.stone > 0) parts.push(`${cost.stone} Stone`);
  if (cost.gold && cost.gold > 0) parts.push(`${cost.gold} Gold`);
  return parts.length > 0 ? parts.join(' · ') : 'Free';
}

function canAffordCost(resources: Readonly<Resources>, cost: Partial<Resources>): boolean {
  const entries = Object.entries(cost) as Array<[ResourceType, number | undefined]>;
  for (const [res, amt] of entries) {
    const needed = amt ?? 0;
    if (needed > 0 && resources[res] < needed) {
      return false;
    }
  }
  return true;
}

function getBuildingStatusText(building: Readonly<Building>): string {
  const def = BUILDING_DEFS[building.type];
  if (building.type === 'keep') return 'Royal Seat · +8 Pop';
  if (building.type === 'stockpile') return 'Raw Goods Yard';
  if (building.type === 'granary') return 'Food Storehouse';
  if (building.type === 'hovel') return `Housing +${def.housingBonus}`;
  if (building.type === 'flower_garden') return 'Good Factor (+2 Pop)';
  if (building.type === 'gallows') return 'Fear Factor (+6% Spd)';
  if (building.type === 'stone_wall') return 'Battlement · H1';
  if (building.type === 'stone_stairs') {
    return `Wall Ascent · ${building.orientation === 'ns' ? 'N-S' : 'E-W'}`;
  }
  if (building.type === 'gatehouse') return building.gateOpen === false ? 'Gate Closed' : 'Gate Open';
  if (building.type === 'square_tower') return 'Watchtower · H2';
  if (building.type === 'great_tower') return 'Great Tower · H3';
  if (building.type === 'armoury') return 'Weapons Vault';
  if (building.type === 'barracks') return 'Recruit Troops';
  if (building.type === 'kill_pit') return `Charges: ${building.trapCharges ?? 3}/3`;
  if (building.type === 'brazier') return 'Ignites arrows within 3.5 tiles';
  if (building.workerIds.length === 0) return 'Awaiting Workers';
  if (building.active) {
    if (building.type === 'apple_orchard' || building.type === 'wheat_farm') {
      return `Growing (${Math.round(building.workProgress * 100)}%)`;
    }
    if (building.type === 'hunter_post') {
      return 'Hunting · Meat+Bow';
    }
    return 'Working';
  }
  return 'Staffed · Hauling';
}

function countIdleCampfirePeasants(state: Readonly<SimState>): number {
  let count = 0;
  for (let i = 0; i < state.peasants.length; i++) {
    const p = state.peasants[i];
    if (p.role === 'idle' && p.assignedBuildingId === null) {
      count++;
    }
  }
  return count;
}

function canRecruitUnitNow(state: Readonly<SimState>, type: RecruitableUnitType): boolean {
  const def = UNIT_DEFS[type];
  const hasBarracks = state.buildings.some((b) => b.type === 'barracks');
  if (!hasBarracks) return false;
  if (countIdleCampfirePeasants(state) < 1) return false;
  if (state.resources.gold < def.goldCost) return false;
  if (def.weaponCost && state.resources[def.weaponCost] < 1) return false;
  return true;
}

function formatSquadSummary(units: readonly Unit[]): { title: string; breakdown: string } {
  if (units.length === 1) {
    const u = units[0];
    return {
      title: `${UNIT_LABELS[u.type]} Selected`,
      breakdown: `${u.hp}/${u.maxHp} HP${u.wallHeight > 0 ? ` · Wall H${u.wallHeight}` : ''}`,
    };
  }

  const counts: Record<Unit['type'], number> = {
    lord: 0,
    archer: 0,
    crossbowman: 0,
    spearman: 0,
    pikeman: 0,
    maceman: 0,
    swordsman: 0,
    battering_ram: 0,
    catapult: 0,
  };
  let garrisoned = 0;
  for (let i = 0; i < units.length; i++) {
    counts[units[i].type]++;
    if (units[i].wallHeight > 0) garrisoned++;
  }

  const parts: string[] = [];
  if (counts.lord > 0) parts.push(UNIT_LABELS.lord);
  if (counts.archer > 0) parts.push(`${counts.archer} Archer${counts.archer === 1 ? '' : 's'}`);
  if (counts.crossbowman > 0) {
    parts.push(`${counts.crossbowman} Crossbowm${counts.crossbowman === 1 ? 'an' : 'en'}`);
  }
  if (counts.spearman > 0) parts.push(`${counts.spearman} Spearm${counts.spearman === 1 ? 'an' : 'en'}`);
  if (counts.pikeman > 0) parts.push(`${counts.pikeman} Pikem${counts.pikeman === 1 ? 'an' : 'en'}`);
  if (counts.maceman > 0) parts.push(`${counts.maceman} Macem${counts.maceman === 1 ? 'an' : 'en'}`);
  if (counts.swordsman > 0) parts.push(`${counts.swordsman} Swordsm${counts.swordsman === 1 ? 'an' : 'en'}`);
  if (counts.battering_ram > 0) {
    parts.push(`${counts.battering_ram} ${UNIT_LABELS.battering_ram}${counts.battering_ram === 1 ? '' : 's'}`);
  }
  if (counts.catapult > 0) {
    parts.push(`${counts.catapult} ${UNIT_LABELS.catapult}${counts.catapult === 1 ? '' : 's'}`);
  }

  const title =
    parts.length === 1 ? `${parts[0]} selected` : `${units.length} Troops selected`;
  const breakdown = `${parts.join(' · ')}${garrisoned > 0 ? ` · ${garrisoned} on Walls` : ''}`;
  return { title, breakdown };
}

/**
 * Renders a crisp 56x56 pixel-art medieval Scribe Advisor portrait (28x28 grid @ 2x)
 * with hooded crimson-brown scholar cowl, beard, quill collar, ~3.5s eye blinks,
 * and mood-reactive brows, cheeks, and expression.
 */
export function drawScribePortrait(
  ctx: CanvasRenderingContext2D,
  mood: ScribeMood,
  animTime: number,
): void {
  const scale = 2;
  const px = (x: number, y: number, w: number, h: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x * scale, y * scale, w * scale, h * scale);
  };

  ctx.imageSmoothingEnabled = false;

  // Mood-tinted medieval stone archway backdrop
  const bgMap: Record<ScribeMood, { outer: string; inner: string; halo: string }> = {
    happy: { outer: '#2a2016', inner: '#4a3925', halo: '#695232' },
    neutral: { outer: '#262019', inner: '#3e3326', halo: '#524432' },
    worried: { outer: '#271e17', inner: '#422f1f', halo: '#5c3f24' },
    angry: { outer: '#2c1614', inner: '#4f1f1b', halo: '#742922' },
  };
  const bg = bgMap[mood];

  px(0, 0, 28, 28, bg.outer);
  px(2, 2, 24, 24, bg.inner);
  px(4, 3, 20, 18, bg.halo);

  // Subtle candle flicker glow behind scribe
  const glow = Math.sin(animTime * 4.5) > 0 ? '#7f6239' : '#705531';
  if (mood === 'happy' || mood === 'neutral') {
    px(6, 5, 16, 12, glow);
  }

  // Hooded crimson-brown scholar cowl & draped shoulders
  px(3, 20, 22, 8, '#3b1713'); // outer shoulder outline
  px(4, 21, 20, 7, '#64261f'); // crimson-brown wool robe
  px(6, 21, 16, 7, '#7c3127'); // sunlit chest cloak fold
  px(4, 22, 3, 6, '#4d1c17'); // left shadow fold
  px(21, 22, 3, 6, '#4a1b16'); // right shadow fold

  // Gold embroidered scholar collar & parchment tabard trim
  px(10, 21, 8, 7, '#d9c7a0');
  px(11, 22, 6, 6, '#c4ae82');
  px(9, 21, 1, 7, '#c79e43');
  px(18, 21, 1, 7, '#c79e43');

  // Goose-feather scribe quill tucked over right shoulder
  px(21, 16, 2, 2, '#f2ecdc');
  px(22, 14, 3, 3, '#f7f2e4');
  px(23, 12, 2, 3, '#e2d8be');
  px(20, 18, 2, 3, '#7b5a36'); // quill shaft

  // Hood silhouette framing head
  px(6, 3, 16, 3, '#3b1713');
  px(5, 5, 18, 16, '#4d1d17');
  px(6, 4, 16, 4, '#6e2a22');
  px(7, 4, 14, 2, '#8b3a2e'); // sunlit crown highlight
  // Gold hood trim piping
  px(7, 7, 14, 1, '#c89f44');
  px(7, 8, 1, 11, '#b58d39');
  px(20, 8, 1, 11, '#8c6b29');

  // Face & forehead
  const skinBase = mood === 'angry' ? '#dfa288' : '#e7be96';
  const skinShade = mood === 'angry' ? '#c9826c' : '#cf9f76';
  const skinHi = mood === 'angry' ? '#ebb399' : '#f4d3b0';

  px(8, 8, 12, 12, skinBase);
  px(9, 8, 10, 2, skinHi);
  px(8, 9, 1, 9, skinShade);
  px(19, 9, 1, 9, skinShade);
  // Subtle nose bridge & tip
  px(13, 12, 2, 3, skinShade);
  px(13, 12, 1, 2, skinHi);

  // Rosy / flushed cheeks depending on mood
  if (mood === 'happy') {
    px(9, 14, 2, 2, '#e49686');
    px(17, 14, 2, 2, '#e49686');
  } else if (mood === 'angry') {
    px(9, 13, 3, 2, '#cf5e52');
    px(16, 13, 3, 2, '#cf5e52');
  }

  // Trimmed scholarly grey-brown beard & mustache
  px(8, 17, 12, 3, '#6d6055');
  px(9, 19, 10, 3, '#6d6055');
  px(11, 21, 6, 2, '#574c42');
  px(10, 19, 2, 2, '#8f8274'); // silver beard streak
  px(16, 19, 2, 2, '#8f8274');
  // Mustache
  px(10, 15, 8, 2, '#7d7063');
  px(11, 15, 6, 1, '#988b7d');

  // Blinking eyes every ~3.5 seconds
  const blinkPhase = ((animTime % 3.5) + 3.5) % 3.5;
  const isBlinking = blinkPhase > 3.33;

  if (isBlinking) {
    px(10, 12, 3, 1, '#2b1e16');
    px(15, 12, 3, 1, '#2b1e16');
  } else {
    // Eye whites + dark irises
    px(10, 11, 3, 2, '#f5efe2');
    px(15, 11, 3, 2, '#f5efe2');
    px(11, 11, 2, 2, '#241a13');
    px(16, 11, 2, 2, '#241a13');
    // Catchlight glint
    px(11, 11, 1, 1, '#ffffff');
    px(16, 11, 1, 1, '#ffffff');
  }

  // Mood-specific eyebrows, mouth, and detail accents
  const browColor = '#56493e';
  if (mood === 'happy') {
    // Cheerful raised brows
    px(10, 9, 3, 1, browColor);
    px(15, 9, 3, 1, browColor);
    // Warm smile peeking through beard
    px(11, 17, 6, 1, '#3b211a');
    px(12, 17, 4, 1, '#f0e7d5');
    px(10, 16, 1, 1, '#5e392d');
    px(17, 16, 1, 1, '#5e392d');
    // Tiny golden sparkle by quill
    if (Math.floor(animTime * 2.5) % 2 === 0) {
      px(24, 9, 1, 1, '#f4d975');
    }
  } else if (mood === 'neutral') {
    // Calm level brows
    px(10, 10, 3, 1, browColor);
    px(15, 10, 3, 1, browColor);
    // Composed closed mouth
    px(12, 17, 4, 1, '#4a3228');
  } else if (mood === 'worried') {
    // Furrowed worried inner brows raised
    px(9, 10, 2, 1, browColor);
    px(11, 9, 2, 1, browColor);
    px(15, 9, 2, 1, browColor);
    px(17, 10, 2, 1, browColor);
    // Worry forehead crease
    px(12, 8, 4, 1, '#b58762');
    // Slight downturned mouth
    px(12, 17, 4, 1, '#422720');
    px(11, 18, 1, 1, '#422720');
    px(16, 18, 1, 1, '#422720');
    // Subtle sweat bead on temple
    px(19, 10, 1, 2, '#9ecde0');
  } else {
    // Angry sharply angled downward scowling brows
    px(9, 9, 2, 1, '#3d281f');
    px(11, 10, 2, 1, '#3d281f');
    px(15, 10, 2, 1, '#3d281f');
    px(17, 9, 2, 1, '#3d281f');
    // Furrowed brow shadow
    px(13, 10, 2, 1, '#9e4d3f');
    // Open grimacing scowl
    px(11, 17, 6, 2, '#3a1613');
    px(12, 17, 4, 1, '#e8dcc8');
  }

  // Inner brass portrait bezel frame
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 54, 54);
}

/**
 * Stronghold (2001) Medieval Top Bar + Bottom Wood-and-Stone Control Bar HUD:
 * - Left Dock: Stone-framed Isometric Minimap + floating Tile/Building Inspector
 * - Center Dock: 5-Tab Build Bar (Industry, Food, Town, Castle [Phase 4], Military [Phase 4]) + Demolish
 * - Right Dock: Animated Scribe Book (Portrait, Popularity, Breakdown, Rations, Taxes, Alert Banner)
 */
export class ScribeHud {
  private readonly callbacks: ScribeHudCallbacks;
  private readonly map: MapData;

  private activeTab: BuildTab = 'industry';
  private toastTimeoutId: number | null = null;
  private tauntTimeoutId: number | null = null;
  private lastTauntKey = '';
  private tauntDismissedKey = '';
  private lastObjectiveSig = '';
  private lastInspectorKey = '';

  // Top bar elements
  private readonly btnPause: HTMLButtonElement;
  private readonly btn1x: HTMLButtonElement;
  private readonly btn2x: HTMLButtonElement;
  private readonly btnKeep: HTMLButtonElement;
  private readonly btnCampaign: HTMLButtonElement;
  private readonly btnSiege: HTMLButtonElement;
  private readonly btnZoomOut: HTMLButtonElement;
  private readonly btnZoomIn: HTMLButtonElement;
  private readonly btnEdgeScroll: HTMLButtonElement;
  private readonly btnMusic: HTMLButtonElement;
  private readonly btnVoice: HTMLButtonElement;
  private readonly btnMute: HTMLButtonElement;
  private readonly btnHelp: HTMLButtonElement;
  private readonly helpCardEl: HTMLDivElement;
  private readonly btnCloseHelp: HTMLButtonElement;
  private readonly statFpsEl: HTMLSpanElement;
  private readonly statTickEl: HTMLSpanElement;
  private readonly statZoomEl: HTMLSpanElement;
  private readonly resEls: Record<
    | 'wood'
    | 'stone'
    | 'gold'
    | 'apples'
    | 'bread'
    | 'meat'
    | 'wheat'
    | 'flour'
    | 'bows'
    | 'spears'
    | 'swords'
    | 'pop',
    HTMLSpanElement
  >;

  // Siege Wave Countdown Banner elements
  private readonly siegeBannerEl: HTMLDivElement;
  private readonly siegeBadgeEl: HTMLSpanElement;
  private readonly siegeTextEl: HTMLSpanElement;
  private readonly btnSendWave: HTMLButtonElement;
  private readonly objectivePillEl: HTMLDivElement;

  // Warlord Taunt Corner Popup elements
  private readonly villainTauntEl: HTMLDivElement;
  private readonly villainTauntPortraitEl: HTMLDivElement;
  private readonly villainTauntNameEl: HTMLSpanElement;
  private readonly villainTauntTextEl: HTMLDivElement;
  private readonly btnDismissTaunt: HTMLButtonElement;

  // Victory / Defeat Modal elements
  private readonly endgameModalEl: HTMLDivElement;
  private readonly endgameCardEl: HTMLDivElement;
  private readonly endgameCrestEl: HTMLDivElement;
  private readonly endgameTitleEl: HTMLHeadingElement;
  private readonly endgameSubtitleEl: HTMLParagraphElement;
  private readonly endgameWavesEl: HTMLSpanElement;
  private readonly endgameKillsEl: HTMLSpanElement;
  private readonly endgameBreachesEl: HTMLSpanElement;
  private readonly endgamePopEl: HTMLSpanElement;
  private readonly endgameGoldEl: HTMLSpanElement;
  private readonly btnNextChapter: HTMLButtonElement;
  private readonly btnRestartGame: HTMLButtonElement;
  private readonly btnOpenCampaignEnd: HTMLButtonElement;

  // Left dock elements (Compass Rose + Minimap + Inspector)
  private readonly btnRotateViewCCW: HTMLButtonElement;
  private readonly btnRotateViewCW: HTMLButtonElement;
  private readonly compassLabelEl: HTMLSpanElement;
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly inspectorEl: HTMLDivElement;
  private readonly inspSwatch: HTMLSpanElement;
  private readonly inspName: HTMLSpanElement;
  private readonly inspCoords: HTMLSpanElement;
  private readonly inspMeta: HTMLDivElement;
  private readonly inspDesc: HTMLDivElement;
  private readonly inspActions: HTMLDivElement;

  // Center dock elements (Tabs + Build tray + Barracks Recruit Strip + Toast)
  private readonly toastEl: HTMLDivElement;
  private readonly toolHintEl: HTMLSpanElement;
  private readonly tabButtons: HTMLButtonElement[];
  private readonly buildTrayEl: HTMLDivElement;
  private readonly recruitStripEl: HTMLDivElement;
  private readonly recruitIdleEl: HTMLSpanElement;
  private readonly recruitButtons: HTMLButtonElement[];
  private readonly recruitWeaponEls: Map<string, HTMLSpanElement>;
  private readonly skirmishBtn: HTMLButtonElement;
  private readonly rotateBtn: HTMLButtonElement;
  private readonly rotateOrientEl: HTMLSpanElement;
  private readonly repairBtn: HTMLButtonElement;
  private readonly repairAllBtn: HTMLButtonElement;
  private readonly repairAllBadgeEl: HTMLSpanElement;
  private readonly demolishBtn: HTMLButtonElement;
  private buildCardButtons: HTMLButtonElement[] = [];

  // Right dock elements (The Scribe Book)
  private readonly portraitCanvas: HTMLCanvasElement;
  private readonly portraitCtx: CanvasRenderingContext2D;
  private readonly popScoreEl: HTMLSpanElement;
  private readonly popBarFillEl: HTMLDivElement;
  private readonly popDeltaEl: HTMLSpanElement;
  private readonly workSpeedEl: HTMLSpanElement;
  private readonly chipFoodEl: HTMLSpanElement;
  private readonly chipVarietyEl: HTMLSpanElement;
  private readonly chipTaxEl: HTMLSpanElement;
  private readonly chipFearEl: HTMLSpanElement;
  private readonly rationButtons: HTMLButtonElement[];
  private readonly taxButtons: HTMLButtonElement[];
  private readonly taxGoldEl: HTMLSpanElement;
  private readonly alertBannerEl: HTMLDivElement;
  private readonly alertTextEl: HTMLSpanElement;

  constructor(hudRoot: HTMLElement, map: MapData, callbacks: ScribeHudCallbacks) {
    this.map = map;
    this.callbacks = callbacks;

    const tabsHtml = BUILD_TABS.map(
      (tab) => `
        <button
          class="ik-tab-btn${tab.id === this.activeTab ? ' active' : ''}"
          type="button"
          data-build-tab="${tab.id}"
        >
          <span>${tab.label}</span>
        </button>
      `,
    ).join('');

    const recruitStripButtonsHtml = RECRUITABLE_UNITS.map((u) => {
      const def = UNIT_DEFS[u.type];
      return `
        <button
          class="ik-recruit-btn"
          type="button"
          data-recruit-unit="${u.type}"
          title="Recruit ${def.name}: ${def.goldCost} Gold + 1 ${u.weaponLabel} + 1 Idle Peasant — ${def.description}"
        >
          <span class="ik-recruit-name">${u.label} (${def.goldCost}g+${u.weaponLabel})</span>
          <span class="ik-recruit-wpn" data-recruit-wpn="${u.weaponKey}">${u.weaponPlural}: 0</span>
        </button>
      `;
    }).join('');

    const rationButtonsHtml = RATION_BUTTONS.map(
      (r) => `
        <button
          class="ik-scribe-btn"
          type="button"
          data-ration-level="${r.level}"
          title="${RATION_CONFIG[r.level].label} (${formatDelta(RATION_CONFIG[r.level].popularityMod)} Pop)"
        >${r.short}</button>
      `,
    ).join('');

    const taxButtonsHtml = TAX_BUTTONS.map(
      (t) => `
        <button
          class="ik-scribe-btn"
          type="button"
          data-tax-level="${t.level}"
          title="${TAX_CONFIG[t.level].label} (${formatDelta(TAX_CONFIG[t.level].popularityMod)} Pop)"
        >${t.short}</button>
      `,
    ).join('');

    hudRoot.innerHTML = `
      <div class="ik-panel ik-topbar" role="toolbar" aria-label="Ironkeep Valley Controls">
        <div class="ik-topbar-left">
          <div class="ik-brand">
            <div class="ik-crest" aria-hidden="true">I</div>
            <div>
              <div class="ik-title">IRONKEEP</div>
              <div class="ik-subtitle">Seed ${map.seed}</div>
            </div>
          </div>
          <div class="ik-controls">
            <button id="ik-btn-pause" class="ik-btn" type="button" title="Toggle Pause (Space)">❚❚</button>
            <button id="ik-btn-1x" class="ik-btn" type="button" title="Normal Speed (1)">1×</button>
            <button id="ik-btn-2x" class="ik-btn" type="button" title="Fast Speed (2)">2×</button>
            <button id="ik-btn-keep" class="ik-btn" type="button" title="Re-center on Keep (H / Home)">⌖ Keep</button>
            <button id="ik-btn-campaign" class="ik-btn ik-campaign-btn" type="button" data-action="open-campaign" title="Open Story Campaign Map">📜 Campaign</button>
            <button id="ik-btn-siege" class="ik-btn ik-siege-btn" type="button" data-action="start-siege" title="Start Pre-Built Castle Siege Defense">🏰 Siege</button>
          </div>
        </div>

        <div class="ik-resources" aria-label="Castle Resources">
          <span class="ik-res-pill" title="Timber Logs (Stockpile)"><span class="ik-res-dot" style="background:#9c7544"></span>Wood <span id="ik-res-wood" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Cut Limestone (Stockpile)"><span class="ik-res-dot" style="background:#9b968b"></span>Stone <span id="ik-res-stone" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Royal Treasury Gold"><span class="ik-res-dot" style="background:#e4be46"></span>Gold <span id="ik-res-gold" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Fresh Apples (Granary)"><span class="ik-res-dot" style="background:#d13d34"></span>Apples <span id="ik-res-apples" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Baked Bread Loaves (Granary)"><span class="ik-res-dot" style="background:#dfa14c"></span>Bread <span id="ik-res-bread" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" data-res="meat" title="Salted Game Meat (Granary)"><span class="ik-res-dot" style="background:#b84c3e"></span>Meat <span id="ik-res-meat" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Harvested Wheat (Stockpile)"><span class="ik-res-dot" style="background:#d4b747"></span>Wheat <span id="ik-res-wheat" class="ik-res-val">0</span></span>
          <span class="ik-res-pill" title="Milled Flour Sacks (Stockpile)"><span class="ik-res-dot" style="background:#ece4d1"></span>Flour <span id="ik-res-flour" class="ik-res-val">0</span></span>
          <span class="ik-res-pill ik-weapon-pill" title="War Bows &amp; Crossbows (Armoury)"><span class="ik-res-dot" style="background:#629c52"></span>Bows <span id="ik-res-bows" class="ik-res-val">0</span></span>
          <span class="ik-res-pill ik-weapon-pill" title="Ash Spears &amp; Heavy Pikes (Armoury)"><span class="ik-res-dot" style="background:#c4a15e"></span>Spears <span id="ik-res-spears" class="ik-res-val">0</span></span>
          <span class="ik-res-pill ik-weapon-pill" title="Steel Swords &amp; Iron Maces (Armoury)"><span class="ik-res-dot" style="background:#8fb4d4"></span>Swords <span id="ik-res-swords" class="ik-res-val">0</span></span>
          <span class="ik-res-pill ik-pop-pill" title="Peasant Population / Housing Capacity"><span class="ik-res-dot" style="background:#74c77e"></span>Pop <span id="ik-res-pop" class="ik-res-val">8/8</span></span>
        </div>

        <div class="ik-topbar-right">
          <div class="ik-stats">
            <span>FPS<span id="ik-stat-fps" class="ik-stat-val">60</span></span>
            <span>T<span id="ik-stat-tick" class="ik-stat-val">0</span></span>
            <span class="ik-zoom-group" role="group" aria-label="Camera Zoom">
              <button id="ik-btn-zoom-out" class="ik-btn ik-zoom-btn" type="button" data-action="zoom-out" title="Zoom Out (Mouse Wheel Down)" aria-label="Zoom Out">-</button>
              <span id="ik-stat-zoom" class="ik-stat-val ik-zoom-val">110%</span>
              <button id="ik-btn-zoom-in" class="ik-btn ik-zoom-btn" type="button" data-action="zoom-in" title="Zoom In (Mouse Wheel Up)" aria-label="Zoom In">+</button>
            </span>
          </div>
          <div class="ik-util-btns">
            <button id="ik-btn-edge-scroll" class="ik-btn ik-edge-btn active" type="button" data-action="toggle-edge-scroll" title="Toggle Mouse Edge-Scrolling at Viewport Borders" aria-label="Toggle Edge Scrolling">Edge</button>
            <button id="ik-btn-music" class="ik-btn ik-icon-btn ik-music-btn active" type="button" data-action="toggle-music" title="Toggle Medieval Background Music" aria-label="Toggle Background Music">♪</button>
            <button id="ik-btn-voice" class="ik-btn ik-icon-btn ik-voice-btn active" type="button" data-action="toggle-voice" title="Toggle Medieval Voices" aria-label="Toggle Medieval Voices">🗣</button>
            <button id="ik-btn-mute" class="ik-btn ik-icon-btn" type="button" data-action="toggle-mute" title="Toggle Medieval Sound Effects (M)" aria-label="Toggle Sound Effects">🔊</button>
            <button id="ik-btn-help" class="ik-btn ik-icon-btn" type="button" data-action="toggle-help" title="Quick Campaign Guide" aria-label="Quick Campaign Guide">?</button>
          </div>
        </div>
      </div>

      <div id="ik-siege-banner" class="ik-siege-banner phase-prep" role="status" aria-live="polite">
        <span id="ik-siege-badge" class="ik-siege-badge">PREP</span>
        <span id="ik-siege-text" class="ik-siege-text">Wave 1/5 · Border Scouts — Arrives in 01:30</span>
        <button id="ik-btn-send-wave" class="ik-siege-call-btn" type="button" data-action="send-wave" title="Summon the next siege wave immediately">Call Wave</button>
      </div>

      <div id="ik-objective-pill" class="ik-objective-pill hidden" role="status" aria-live="polite"></div>

      <aside id="ik-villain-taunt" class="ik-villain-taunt hidden" role="status" aria-live="polite">
        <div id="ik-villain-taunt-portrait" class="ik-villain-taunt-portrait"></div>
        <div class="ik-villain-taunt-body">
          <div class="ik-villain-taunt-head">
            <span id="ik-villain-taunt-name" class="ik-villain-taunt-name">The Rat</span>
            <button id="ik-btn-dismiss-taunt" class="ik-villain-taunt-close" type="button" aria-label="Dismiss Warlord Taunt">✕</button>
          </div>
          <div id="ik-villain-taunt-text" class="ik-villain-taunt-text"></div>
        </div>
      </aside>

      <aside id="ik-help-card" class="ik-panel ik-help-card hidden" role="dialog" aria-label="Ironkeep Quick Guide">
        <div class="ik-help-head">
          <span class="ik-help-title">Royal Field Guide — Valley of Ironkeep</span>
          <button id="ik-btn-close-help" class="ik-help-close" type="button" data-action="close-help" aria-label="Close Guide">✕</button>
        </div>
        <ol class="ik-help-steps">
          <li><strong>Mouse Camera:</strong> Move cursor to screen borders (<em>Edge</em>) or Right/Middle-Drag to pan; Wheel or <strong>−/+</strong> to zoom; click <strong>↺ / ↻</strong> or <strong>Alt+Drag</strong> (or <strong>Ctrl/Shift+R-Drag</strong>, <strong>Q/E</strong>) to rotate the valley 90°.</li>
          <li><strong>Economy &amp; Popularity:</strong> Build Woodcutters, Quarries, Apple Orchards, and Wheat → Mill → Bakery chains; balance Rations, Taxes, and Hovels in the Scribe Book.</li>
          <li><strong>Stone Walls &amp; Rotatable Gates:</strong> Drag Stone Walls, link Gatehouses &amp; Towers, and attach <em>Stone Stairs</em>. Press <strong>Middle-Click</strong>, <strong>Shift+Wheel</strong>, or <strong>R</strong> to rotate Gatehouses &amp; Stairs.</li>
          <li><strong>Barracks &amp; Siege Waves:</strong> Craft Bows/Spears/Swords at the Armoury, recruit troops at the Stone Barracks, and defend the Lord through all 5 escalating siege waves!</li>
        </ol>
      </aside>

      <div id="ik-endgame-modal" class="ik-endgame-modal hidden" role="dialog" aria-modal="true" aria-labelledby="ik-endgame-title">
        <div id="ik-endgame-card" class="ik-endgame-card status-victory">
          <div id="ik-endgame-crest" class="ik-endgame-crest" aria-hidden="true">♛</div>
          <h2 id="ik-endgame-title" class="ik-endgame-title">VICTORY — Ironkeep Stands Unbroken!</h2>
          <p id="ik-endgame-subtitle" class="ik-endgame-subtitle">The enemy host has shattered against your stone walls, My Lord.</p>
          <div class="ik-chronicle-grid" aria-label="Battle Chronicle">
            <div class="ik-chronicle-stat"><span>Waves Survived</span><strong id="ik-end-waves">5/5</strong></div>
            <div class="ik-chronicle-stat"><span>Enemies Defeated</span><strong id="ik-end-kills">0</strong></div>
            <div class="ik-chronicle-stat"><span>Walls Breached</span><strong id="ik-end-breaches">0</strong></div>
            <div class="ik-chronicle-stat"><span>Final Popularity</span><strong id="ik-end-pop">65</strong></div>
            <div class="ik-chronicle-stat"><span>Treasury Gold</span><strong id="ik-end-gold">0</strong></div>
          </div>
          <div class="ik-endgame-actions">
            <button id="ik-btn-next-chapter" class="ik-next-chapter-btn hidden" type="button" data-action="next-chapter">Next Chapter →</button>
            <button id="ik-btn-restart-game" class="ik-restart-btn" type="button" data-action="restart-game">Play Again</button>
            <button id="ik-btn-open-campaign-end" class="ik-campaign-end-btn" type="button" data-action="open-campaign-from-end">Campaign Map</button>
          </div>
        </div>
      </div>

      <div class="ik-floating-over-hud">
        <div class="ik-panel ik-inspector-mini" id="ik-inspector" aria-live="polite">
          <div class="ik-insp-mini-head">
            <div class="ik-terrain-badge">
              <span class="ik-swatch" id="ik-insp-swatch"></span>
              <span id="ik-insp-name">Castle Overview</span>
            </div>
            <span class="ik-coords" id="ik-insp-coords">Keep (${map.keepSite.x}, ${map.keepSite.y})</span>
          </div>
          <div class="ik-insp-mini-meta" id="ik-insp-meta"></div>
          <div class="ik-insp-mini-desc" id="ik-insp-desc">Click or drag minimap to pan the valley.</div>
          <div class="ik-insp-actions" id="ik-insp-actions"></div>
        </div>

        <div id="ik-toast" class="ik-toast" role="status" aria-live="polite"></div>
      </div>

      <footer class="ik-bottom-bar" role="region" aria-label="Stronghold Command Bar">
        <section class="ik-dock-left" aria-label="Tactical Minimap and Compass Rose">
          <div class="ik-compass-strip" role="group" aria-label="Rotate Isometric Camera">
            <button
              id="ik-btn-rot-ccw"
              class="ik-compass-btn"
              type="button"
              data-action="rotate-view-ccw"
              title="Rotate View Left (Q / Alt+Drag)"
              aria-label="Rotate View Counter-Clockwise"
            >↺</button>
            <span class="ik-compass-badge" title="Active Isometric Camera Bearing">
              <span class="ik-compass-kicker">VIEW</span>
              <span id="ik-compass-label" class="ik-compass-label">N</span>
            </span>
            <button
              id="ik-btn-rot-cw"
              class="ik-compass-btn"
              type="button"
              data-action="rotate-view-cw"
              title="Rotate View Right (E / Alt+Drag)"
              aria-label="Rotate View Clockwise"
            >↻</button>
          </div>
          <div class="ik-minimap-frame">
            <canvas
              id="ik-minimap-canvas"
              class="ik-minimap-canvas"
              width="148"
              height="148"
              title="Click or drag to pan camera across the valley"
            ></canvas>
          </div>
        </section>

        <section class="ik-dock-center" aria-label="Medieval Build Bar">
          <div class="ik-tabs-row">
            <div class="ik-tab-strip" role="tablist" aria-label="Building Categories">
              ${tabsHtml}
            </div>
            <div class="ik-tabs-actions ik-build-toolbar">
              <button
                id="ik-btn-rotate"
                class="ik-rotate-pill"
                type="button"
                data-action="rotate-building"
                title="Rotate Gatehouse or Stone Stairs between E-W and N-S wall alignment (Key R)"
                disabled
              >
                <span class="ik-rotate-icon" aria-hidden="true">↻</span>
                <span>Rotate (R)</span>
                <span id="ik-rotate-orient" class="ik-rotate-orient">E-W</span>
              </button>
              <button
                id="ik-btn-repair"
                class="ik-repair-pill"
                type="button"
                data-action="repair-tool"
                title="Repair Hammer: click damaged structures or breached ruins to restore (Key T)"
              >
                <span>🔨 Repair (T)</span>
              </button>
              <button
                id="ik-btn-repair-all"
                class="ik-rebuild-all-pill"
                type="button"
                data-action="repair-all"
                title="Repair all damaged structures and rebuild breached fortifications"
                disabled
              >
                <span>🏗 Rebuild All</span>
                <span id="ik-repair-all-badge" class="ik-repair-badge hidden"></span>
              </button>
              <button
                id="ik-btn-demolish"
                class="ik-demolish-pill"
                type="button"
                data-build-tool="demolish"
                title="Demolish a player-built structure for 50% resource refund (Key X)"
              >
                <span class="ik-demolish-dot"></span>
                <span>Demolish (X)</span>
              </button>
            </div>
          </div>

          <div id="ik-build-tray" class="ik-build-tray" role="tabpanel"></div>

          <div id="ik-recruit-strip" class="ik-recruit-strip hidden" aria-label="Barracks Recruitment">
            <span class="ik-recruit-label">Barracks <strong id="ik-recruit-idle" class="ik-recruit-idle">Idle: 8</strong></span>
            <div class="ik-recruit-btns">
              ${recruitStripButtonsHtml}
            </div>
            <button
              id="ik-btn-skirmish"
              class="ik-skirmish-btn"
              type="button"
              data-action="spawn-skirmish"
              title="Spawn an enemy skirmish raid outside the valley to test your castle defenses"
            >⚔ Skirmish Raid</button>
          </div>

          <div class="ik-center-footer">
            <span>
              Edge/<kbd>R-Drag</kbd> Pan · <kbd>Wheel</kbd> Zoom · <kbd>↺↻</kbd> Map
            </span>
            <span id="ik-tool-hint"><kbd>T</kbd> Repair · <kbd>R</kbd> Rotate · <kbd>X</kbd> Demolish · <kbd>Esc</kbd> Cancel</span>
          </div>
        </section>

        <section class="ik-dock-right ik-scribe-book" aria-label="Scribe Book and Popularity Controls">
          <div class="ik-scribe-top">
            <div class="ik-scribe-portrait-wrap">
              <canvas
                id="ik-scribe-portrait"
                class="ik-scribe-portrait"
                width="56"
                height="56"
                aria-label="Scribe Advisor Portrait"
              ></canvas>
            </div>

            <div class="ik-scribe-metrics">
              <div class="ik-scribe-score-row">
                <div class="ik-scribe-score-group">
                  <span class="ik-scribe-kicker">Popularity</span>
                  <span id="ik-pop-score" class="ik-pop-score">65</span>
                </div>
                <span id="ik-pop-delta" class="ik-pop-delta pos">+3</span>
                <span id="ik-work-speed" class="ik-work-speed" title="Worker Speed from Fear/Good Factor">100% Spd</span>
              </div>

              <div class="ik-pop-bar-track" aria-hidden="true">
                <div id="ik-pop-bar-fill" class="ik-pop-bar-fill" style="width:65%"></div>
              </div>

              <div class="ik-breakdown-row" aria-label="Popularity Breakdown">
                <span class="ik-chip">Food <strong id="ik-chip-food">0</strong></span>
                <span class="ik-chip">Variety <strong id="ik-chip-variety">+2</strong></span>
                <span class="ik-chip">Tax <strong id="ik-chip-tax">+1</strong></span>
                <span class="ik-chip">Fear/Good <strong id="ik-chip-fear">0</strong></span>
              </div>
            </div>
          </div>

          <div class="ik-scribe-policies">
            <div class="ik-policy-row">
              <span class="ik-policy-label">Rations</span>
              <div class="ik-policy-btns" role="group" aria-label="Food Rations">
                ${rationButtonsHtml}
              </div>
            </div>

            <div class="ik-policy-row">
              <span class="ik-policy-label">Taxes</span>
              <div class="ik-policy-btns" role="group" aria-label="Tax Rate">
                ${taxButtonsHtml}
              </div>
              <span id="ik-tax-gold" class="ik-tax-gold" title="Projected Gold per Cycle">0g</span>
            </div>
          </div>

          <div id="ik-scribe-alert" class="ik-scribe-alert info" role="status" aria-live="polite">
            <span class="ik-alert-quill" aria-hidden="true">✒</span>
            <span id="ik-scribe-alert-text" class="ik-scribe-alert-text">Your people are content, My Lord.</span>
          </div>
        </section>
      </footer>
    `;

    // Bind top bar elements
    this.btnPause = hudRoot.querySelector('#ik-btn-pause') as HTMLButtonElement;
    this.btn1x = hudRoot.querySelector('#ik-btn-1x') as HTMLButtonElement;
    this.btn2x = hudRoot.querySelector('#ik-btn-2x') as HTMLButtonElement;
    this.btnKeep = hudRoot.querySelector('#ik-btn-keep') as HTMLButtonElement;
    this.btnCampaign = hudRoot.querySelector('#ik-btn-campaign') as HTMLButtonElement;
    this.btnSiege = hudRoot.querySelector('#ik-btn-siege') as HTMLButtonElement;
    this.btnZoomOut = hudRoot.querySelector('#ik-btn-zoom-out') as HTMLButtonElement;
    this.btnZoomIn = hudRoot.querySelector('#ik-btn-zoom-in') as HTMLButtonElement;
    this.btnEdgeScroll = hudRoot.querySelector('#ik-btn-edge-scroll') as HTMLButtonElement;
    this.btnMusic = hudRoot.querySelector('#ik-btn-music') as HTMLButtonElement;
    this.btnVoice = hudRoot.querySelector('#ik-btn-voice') as HTMLButtonElement;
    this.btnMute = hudRoot.querySelector('#ik-btn-mute') as HTMLButtonElement;
    this.btnHelp = hudRoot.querySelector('#ik-btn-help') as HTMLButtonElement;
    this.helpCardEl = hudRoot.querySelector('#ik-help-card') as HTMLDivElement;
    this.btnCloseHelp = hudRoot.querySelector('#ik-btn-close-help') as HTMLButtonElement;
    this.statFpsEl = hudRoot.querySelector('#ik-stat-fps') as HTMLSpanElement;
    this.statTickEl = hudRoot.querySelector('#ik-stat-tick') as HTMLSpanElement;
    this.statZoomEl = hudRoot.querySelector('#ik-stat-zoom') as HTMLSpanElement;

    // Siege Wave Countdown Banner elements
    this.siegeBannerEl = hudRoot.querySelector('#ik-siege-banner') as HTMLDivElement;
    this.siegeBadgeEl = hudRoot.querySelector('#ik-siege-badge') as HTMLSpanElement;
    this.siegeTextEl = hudRoot.querySelector('#ik-siege-text') as HTMLSpanElement;
    this.btnSendWave = hudRoot.querySelector('#ik-btn-send-wave') as HTMLButtonElement;
    this.objectivePillEl = hudRoot.querySelector('#ik-objective-pill') as HTMLDivElement;

    // Warlord Taunt Corner Popup elements
    this.villainTauntEl = hudRoot.querySelector('#ik-villain-taunt') as HTMLDivElement;
    this.villainTauntPortraitEl = hudRoot.querySelector('#ik-villain-taunt-portrait') as HTMLDivElement;
    this.villainTauntNameEl = hudRoot.querySelector('#ik-villain-taunt-name') as HTMLSpanElement;
    this.villainTauntTextEl = hudRoot.querySelector('#ik-villain-taunt-text') as HTMLDivElement;
    this.btnDismissTaunt = hudRoot.querySelector('#ik-btn-dismiss-taunt') as HTMLButtonElement;

    // Victory / Defeat Modal elements
    this.endgameModalEl = hudRoot.querySelector('#ik-endgame-modal') as HTMLDivElement;
    this.endgameCardEl = hudRoot.querySelector('#ik-endgame-card') as HTMLDivElement;
    this.endgameCrestEl = hudRoot.querySelector('#ik-endgame-crest') as HTMLDivElement;
    this.endgameTitleEl = hudRoot.querySelector('#ik-endgame-title') as HTMLHeadingElement;
    this.endgameSubtitleEl = hudRoot.querySelector('#ik-endgame-subtitle') as HTMLParagraphElement;
    this.endgameWavesEl = hudRoot.querySelector('#ik-end-waves') as HTMLSpanElement;
    this.endgameKillsEl = hudRoot.querySelector('#ik-end-kills') as HTMLSpanElement;
    this.endgameBreachesEl = hudRoot.querySelector('#ik-end-breaches') as HTMLSpanElement;
    this.endgamePopEl = hudRoot.querySelector('#ik-end-pop') as HTMLSpanElement;
    this.endgameGoldEl = hudRoot.querySelector('#ik-end-gold') as HTMLSpanElement;
    this.btnNextChapter = hudRoot.querySelector('#ik-btn-next-chapter') as HTMLButtonElement;
    this.btnRestartGame = hudRoot.querySelector('#ik-btn-restart-game') as HTMLButtonElement;
    this.btnOpenCampaignEnd = hudRoot.querySelector('#ik-btn-open-campaign-end') as HTMLButtonElement;

    this.resEls = {
      wood: hudRoot.querySelector('#ik-res-wood') as HTMLSpanElement,
      stone: hudRoot.querySelector('#ik-res-stone') as HTMLSpanElement,
      gold: hudRoot.querySelector('#ik-res-gold') as HTMLSpanElement,
      apples: hudRoot.querySelector('#ik-res-apples') as HTMLSpanElement,
      bread: hudRoot.querySelector('#ik-res-bread') as HTMLSpanElement,
      meat: hudRoot.querySelector('#ik-res-meat') as HTMLSpanElement,
      wheat: hudRoot.querySelector('#ik-res-wheat') as HTMLSpanElement,
      flour: hudRoot.querySelector('#ik-res-flour') as HTMLSpanElement,
      bows: hudRoot.querySelector('#ik-res-bows') as HTMLSpanElement,
      spears: hudRoot.querySelector('#ik-res-spears') as HTMLSpanElement,
      swords: hudRoot.querySelector('#ik-res-swords') as HTMLSpanElement,
      pop: hudRoot.querySelector('#ik-res-pop') as HTMLSpanElement,
    };

    // Left dock elements
    this.btnRotateViewCCW = hudRoot.querySelector('#ik-btn-rot-ccw') as HTMLButtonElement;
    this.btnRotateViewCW = hudRoot.querySelector('#ik-btn-rot-cw') as HTMLButtonElement;
    this.compassLabelEl = hudRoot.querySelector('#ik-compass-label') as HTMLSpanElement;
    this.minimapCanvas = hudRoot.querySelector('#ik-minimap-canvas') as HTMLCanvasElement;
    this.inspectorEl = hudRoot.querySelector('#ik-inspector') as HTMLDivElement;
    this.inspSwatch = hudRoot.querySelector('#ik-insp-swatch') as HTMLSpanElement;
    this.inspName = hudRoot.querySelector('#ik-insp-name') as HTMLSpanElement;
    this.inspCoords = hudRoot.querySelector('#ik-insp-coords') as HTMLSpanElement;
    this.inspMeta = hudRoot.querySelector('#ik-insp-meta') as HTMLDivElement;
    this.inspDesc = hudRoot.querySelector('#ik-insp-desc') as HTMLDivElement;
    this.inspActions = hudRoot.querySelector('#ik-insp-actions') as HTMLDivElement;

    // Center dock elements
    this.toastEl = hudRoot.querySelector('#ik-toast') as HTMLDivElement;
    this.toolHintEl = hudRoot.querySelector('#ik-tool-hint') as HTMLSpanElement;
    this.tabButtons = Array.from(hudRoot.querySelectorAll<HTMLButtonElement>('[data-build-tab]'));
    this.buildTrayEl = hudRoot.querySelector('#ik-build-tray') as HTMLDivElement;
    this.recruitStripEl = hudRoot.querySelector('#ik-recruit-strip') as HTMLDivElement;
    this.recruitIdleEl = hudRoot.querySelector('#ik-recruit-idle') as HTMLSpanElement;
    this.recruitButtons = Array.from(
      this.recruitStripEl.querySelectorAll<HTMLButtonElement>('[data-recruit-unit]'),
    );
    this.recruitWeaponEls = new Map<string, HTMLSpanElement>();
    for (const el of Array.from(
      this.recruitStripEl.querySelectorAll<HTMLSpanElement>('[data-recruit-wpn]'),
    )) {
      const key = el.dataset.recruitWpn;
      if (key) this.recruitWeaponEls.set(key, el);
    }
    this.skirmishBtn = hudRoot.querySelector('#ik-btn-skirmish') as HTMLButtonElement;
    this.rotateBtn = hudRoot.querySelector('#ik-btn-rotate') as HTMLButtonElement;
    this.rotateOrientEl = hudRoot.querySelector('#ik-rotate-orient') as HTMLSpanElement;
    this.repairBtn = hudRoot.querySelector('#ik-btn-repair') as HTMLButtonElement;
    this.repairAllBtn = hudRoot.querySelector('#ik-btn-repair-all') as HTMLButtonElement;
    this.repairAllBadgeEl = hudRoot.querySelector('#ik-repair-all-badge') as HTMLSpanElement;
    this.demolishBtn = hudRoot.querySelector('#ik-btn-demolish') as HTMLButtonElement;

    // Right dock Scribe Book elements
    this.portraitCanvas = hudRoot.querySelector('#ik-scribe-portrait') as HTMLCanvasElement;
    const pctx = this.portraitCanvas.getContext('2d');
    if (!pctx) {
      throw new Error('Failed to create 2D context for Scribe portrait');
    }
    this.portraitCtx = pctx;

    this.popScoreEl = hudRoot.querySelector('#ik-pop-score') as HTMLSpanElement;
    this.popBarFillEl = hudRoot.querySelector('#ik-pop-bar-fill') as HTMLDivElement;
    this.popDeltaEl = hudRoot.querySelector('#ik-pop-delta') as HTMLSpanElement;
    this.workSpeedEl = hudRoot.querySelector('#ik-work-speed') as HTMLSpanElement;
    this.chipFoodEl = hudRoot.querySelector('#ik-chip-food') as HTMLSpanElement;
    this.chipVarietyEl = hudRoot.querySelector('#ik-chip-variety') as HTMLSpanElement;
    this.chipTaxEl = hudRoot.querySelector('#ik-chip-tax') as HTMLSpanElement;
    this.chipFearEl = hudRoot.querySelector('#ik-chip-fear') as HTMLSpanElement;
    this.rationButtons = Array.from(
      hudRoot.querySelectorAll<HTMLButtonElement>('[data-ration-level]'),
    );
    this.taxButtons = Array.from(hudRoot.querySelectorAll<HTMLButtonElement>('[data-tax-level]'));
    this.taxGoldEl = hudRoot.querySelector('#ik-tax-gold') as HTMLSpanElement;
    this.alertBannerEl = hudRoot.querySelector('#ik-scribe-alert') as HTMLDivElement;
    this.alertTextEl = hudRoot.querySelector('#ik-scribe-alert-text') as HTMLSpanElement;

    this.bindEvents();
    this.renderBuildTray();
    this.renderScribePortrait('neutral', 0);
  }

  private bindEvents(): void {
    this.btnPause.addEventListener('click', () => this.callbacks.onTogglePause());
    this.btn1x.addEventListener('click', () => this.callbacks.onSetSpeed(1));
    this.btn2x.addEventListener('click', () => this.callbacks.onSetSpeed(2));
    this.btnKeep.addEventListener('click', () => this.callbacks.onCenterKeep());
    this.btnCampaign.addEventListener('click', () => this.callbacks.onOpenCampaign?.());
    this.btnSiege.addEventListener('click', () => this.callbacks.onStartSiegeDefense?.());

    this.btnZoomOut.addEventListener('click', () => this.callbacks.onZoomOut());
    this.btnZoomIn.addEventListener('click', () => this.callbacks.onZoomIn());
    this.btnEdgeScroll.addEventListener('click', () => this.callbacks.onToggleEdgeScroll());

    this.btnRotateViewCCW.addEventListener('click', () => this.callbacks.onRotateViewCCW());
    this.btnRotateViewCW.addEventListener('click', () => this.callbacks.onRotateViewCW());

    this.btnMusic.addEventListener('click', () => {
      this.callbacks.onToggleMusic();
    });

    this.btnVoice.addEventListener('click', () => {
      this.callbacks.onToggleVoice();
    });

    this.btnMute.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.syncMuteButton(muted);
    });

    this.btnHelp.addEventListener('click', () => {
      const nowHidden = this.helpCardEl.classList.toggle('hidden');
      this.btnHelp.classList.toggle('active', !nowHidden);
    });

    this.btnCloseHelp.addEventListener('click', () => {
      this.helpCardEl.classList.add('hidden');
      this.btnHelp.classList.remove('active');
    });

    this.btnSendWave.addEventListener('click', () => {
      this.callbacks.onSendWaveNow();
    });

    this.btnNextChapter.addEventListener('click', () => {
      this.callbacks.onNextChapter?.();
    });

    this.btnRestartGame.addEventListener('click', () => {
      this.callbacks.onRestartGame();
    });

    this.btnOpenCampaignEnd.addEventListener('click', () => {
      this.callbacks.onOpenCampaign?.();
    });

    const dismissTaunt = (): void => {
      if (this.lastTauntKey) {
        this.tauntDismissedKey = this.lastTauntKey;
      }
      if (this.tauntTimeoutId !== null) {
        window.clearTimeout(this.tauntTimeoutId);
        this.tauntTimeoutId = null;
      }
      this.villainTauntEl.classList.add('hidden');
    };
    this.btnDismissTaunt.addEventListener('click', (e) => {
      e.stopPropagation();
      dismissTaunt();
    });
    this.villainTauntEl.addEventListener('click', dismissTaunt);

    this.rotateBtn.addEventListener('click', () => {
      this.callbacks.onRotatePlacement?.();
    });

    this.repairBtn.addEventListener('click', () => {
      this.callbacks.onToggleRepairTool?.();
    });

    this.repairAllBtn.addEventListener('click', () => {
      this.callbacks.onRepairAll?.();
    });

    this.demolishBtn.addEventListener('click', () => {
      this.callbacks.onSelectBuildTool('demolish');
    });

    for (const tabBtn of this.tabButtons) {
      tabBtn.addEventListener('click', () => {
        const tab = tabBtn.dataset.buildTab as BuildTab;
        this.setActiveBuildTab(tab);
      });
    }

    for (const rBtn of this.rationButtons) {
      rBtn.addEventListener('click', () => {
        const level = rBtn.dataset.rationLevel as RationLevel;
        this.callbacks.onSetRationLevel(level);
      });
    }

    for (const tBtn of this.taxButtons) {
      tBtn.addEventListener('click', () => {
        const level = tBtn.dataset.taxLevel as TaxLevel;
        this.callbacks.onSetTaxLevel(level);
      });
    }

    for (const recBtn of this.recruitButtons) {
      recBtn.addEventListener('click', () => {
        const unitType = recBtn.dataset.recruitUnit as RecruitableUnitType;
        this.callbacks.onRecruitUnit(unitType);
      });
    }

    this.skirmishBtn.addEventListener('click', () => {
      this.callbacks.onSpawnSkirmish();
    });

    // Delegated click handler for interactive buttons inside the Inspector (Gatehouse toggle / Barracks recruit)
    this.inspectorEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest<HTMLButtonElement>('button');
      if (!btn) return;

      const action = btn.dataset.action;
      if (action === 'toggle-gate') {
        const bid = Number(btn.dataset.buildingId);
        if (Number.isFinite(bid)) {
          this.callbacks.onToggleGatehouse(bid);
        }
        return;
      }

      if (action === 'spawn-skirmish') {
        this.callbacks.onSpawnSkirmish();
        return;
      }

      const unitType = btn.dataset.recruitUnit as RecruitableUnitType | undefined;
      if (
        unitType === 'archer' ||
        unitType === 'crossbowman' ||
        unitType === 'spearman' ||
        unitType === 'pikeman' ||
        unitType === 'maceman' ||
        unitType === 'swordsman'
      ) {
        this.callbacks.onRecruitUnit(unitType);
      }
    });
  }

  public getMinimapCanvas(): HTMLCanvasElement {
    return this.minimapCanvas;
  }

  public getActiveBuildTab(): BuildTab {
    return this.activeTab;
  }

  public setActiveBuildTab(tab: BuildTab): void {
    const valid = BUILD_TABS.some((t) => t.id === tab);
    if (!valid) return;
    this.activeTab = tab;

    for (const btn of this.tabButtons) {
      btn.classList.toggle('active', btn.dataset.buildTab === tab);
    }

    this.renderBuildTray();
  }

  private renderBuildTray(): void {
    const config = BUILD_TABS.find((t) => t.id === this.activeTab) ?? BUILD_TABS[0];
    const isMilitary = this.activeTab === 'military';

    this.buildTrayEl.classList.toggle('compact', config.buildings.length >= 5);
    this.recruitStripEl.classList.toggle('hidden', !isMilitary);

    this.buildTrayEl.innerHTML = config.buildings
      .map((type) => {
        const def = BUILDING_DEFS[type];
        const meta = BUILD_BUTTON_META[type];
        const costText = formatBuildingCostLabel(def.cost);
        return `
          <button
            class="ik-build-card"
            type="button"
            data-build-tool="${type}"
            title="${def.name} (${def.width}×${def.height}) — ${def.description}"
          >
            <div class="ik-build-card-head">
              <span class="ik-build-swatch" style="background:${meta.swatch}"></span>
              <span class="ik-build-name">${meta.shortLabel}</span>
            </div>
            <div class="ik-build-card-meta">${meta.tag}</div>
            <div class="ik-build-cost">${costText}</div>
          </button>
        `;
      })
      .join('');

    this.buildCardButtons = Array.from(
      this.buildTrayEl.querySelectorAll<HTMLButtonElement>('[data-build-tool]'),
    );

    for (const btn of this.buildCardButtons) {
      btn.addEventListener('click', () => {
        const tool = btn.dataset.buildTool as BuildTool;
        this.callbacks.onSelectBuildTool(tool);
      });
    }
  }

  public showToast(message: string, tone: 'info' | 'success' | 'error' = 'info'): void {
    this.toastEl.textContent = message;
    this.toastEl.className = `ik-toast visible ${tone === 'info' ? '' : tone}`.trim();
    if (this.toastTimeoutId !== null) {
      window.clearTimeout(this.toastTimeoutId);
    }
    this.toastTimeoutId = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
      this.toastTimeoutId = null;
    }, 2300);
  }

  public syncSpeedButtons(speed: SimSpeed): void {
    this.btnPause.classList.toggle('paused-active', speed === 0);
    this.btnPause.textContent = speed === 0 ? '▶' : '❚❚';
    this.btnPause.title = speed === 0 ? 'Resume (Space)' : 'Pause (Space)';
    this.btn1x.classList.toggle('active', speed === 1);
    this.btn2x.classList.toggle('active', speed === 2);
  }

  public syncMuteButton(muted: boolean): void {
    this.btnMute.classList.toggle('muted-active', muted);
    this.btnMute.textContent = muted ? '🔇' : '🔊';
    this.btnMute.title = muted
      ? 'Unmute Medieval Sound Effects (M)'
      : 'Mute Medieval Sound Effects (M)';
  }

  public syncMusicButton(muted: boolean): void {
    this.btnMusic.classList.toggle('active', !muted);
    this.btnMusic.classList.toggle('muted-active', muted);
    this.btnMusic.textContent = muted ? '♪×' : '♪';
    this.btnMusic.title = muted
      ? 'Medieval Music: OFF — click to play'
      : 'Medieval Music: ON — click to mute';
    this.btnMusic.setAttribute('aria-pressed', String(!muted));
  }

  public syncVoiceButton(muted: boolean): void {
    this.btnVoice.classList.toggle('active', !muted);
    this.btnVoice.classList.toggle('muted-active', muted);
    this.btnVoice.textContent = muted ? '🗣×' : '🗣';
    this.btnVoice.title = muted
      ? 'Medieval Voices: OFF — click to enable'
      : 'Medieval Voices: ON — click to mute';
    this.btnVoice.setAttribute('aria-pressed', String(!muted));
  }

  public syncCompass(rotation: CameraRotation): void {
    this.compassLabelEl.textContent = getCompassLabel(rotation);
  }

  public syncEdgeScrollButton(enabled: boolean): void {
    this.btnEdgeScroll.classList.toggle('active', enabled);
    this.btnEdgeScroll.title = enabled
      ? 'Mouse Edge-Scrolling: ON — click to disable'
      : 'Mouse Edge-Scrolling: OFF — click to enable';
  }

  public syncToolSelection(
    selectedTool: BuildTool,
    state: Readonly<SimState>,
    placementOrientation: BuildingOrientation = 'ew',
    repairToolActive = false,
  ): void {
    this.repairBtn.classList.toggle('active', repairToolActive);
    this.demolishBtn.classList.toggle('active', selectedTool === 'demolish');

    const isRotatable = selectedTool === 'gatehouse' || selectedTool === 'stone_stairs';
    const orientShort = placementOrientation === 'ns' ? 'N-S' : 'E-W';
    this.rotateBtn.disabled = !isRotatable;
    this.rotateBtn.classList.toggle('active', isRotatable);
    this.rotateOrientEl.textContent = orientShort;
    this.rotateBtn.title = isRotatable
      ? `Rotate ${BUILDING_DEFS[selectedTool].name} — Current: ${orientShort} Wall (Key R)`
      : 'Select Gatehouse or Stone Stairs to rotate alignment (Key R)';

    for (const btn of this.buildCardButtons) {
      const toolAttr = btn.dataset.buildTool as BuildingType;
      btn.classList.toggle('active', toolAttr === selectedTool);
      const affordable = canAffordCost(state.resources, BUILDING_DEFS[toolAttr].cost);
      btn.classList.toggle('unaffordable', !affordable);
    }

    if (repairToolActive) {
      this.toolHintEl.innerHTML =
        '<span class="ik-cancel-inline">Repair Hammer Active</span> · Click damaged/rubble · <kbd>Esc</kbd>/<kbd>R-Click</kbd>';
    } else if (selectedTool === 'demolish') {
      this.toolHintEl.innerHTML =
        '<span class="ik-cancel-inline">Demolish Active</span> · <kbd>Esc</kbd>/<kbd>R-Click</kbd> Cancel';
    } else if (selectedTool === 'stone_wall') {
      this.toolHintEl.innerHTML =
        '<span class="ik-cancel-inline">Drag to Build Stone Wall</span> · <kbd>Esc</kbd>/<kbd>R-Click</kbd> Cancel';
    } else if (isRotatable) {
      const def = BUILDING_DEFS[selectedTool];
      this.toolHintEl.innerHTML = `<span class="ik-cancel-inline">${def.name} (${orientShort})</span> · <kbd>R</kbd>/<kbd>Mid</kbd> Rotate`;
    } else if (selectedTool) {
      const def = BUILDING_DEFS[selectedTool];
      this.toolHintEl.innerHTML = `<span class="ik-cancel-inline">Placing ${def.name}</span> · <kbd>Esc</kbd>/<kbd>R-Click</kbd> Cancel`;
    } else {
      this.toolHintEl.innerHTML = '<kbd>T</kbd> Repair · <kbd>R</kbd> Rotate · <kbd>X</kbd> Demolish · <kbd>Esc</kbd> Cancel';
    }
  }

  public sync(
    state: Readonly<SimState>,
    stats: { fps: number; zoom: number; rotation?: CameraRotation; edgeScrollEnabled?: boolean },
    selectedTool: BuildTool,
    placementOrientation: BuildingOrientation = 'ew',
    repairToolActive = false,
  ): void {
    // 1. Top bar stats, zoom, compass, edge-scroll & speed
    this.statFpsEl.textContent = String(stats.fps);
    this.statTickEl.textContent = String(state.tick);
    this.statZoomEl.textContent = `${Math.round(stats.zoom * 100)}%`;
    this.syncSpeedButtons(state.speed);
    if (stats.rotation !== undefined) {
      this.syncCompass(stats.rotation);
    }
    if (stats.edgeScrollEnabled !== undefined) {
      this.syncEdgeScrollButton(stats.edgeScrollEnabled);
    }

    // 2. Resource pills (Economy + Armoury Weapons + Population)
    this.resEls.wood.textContent = String(state.resources.wood);
    this.resEls.stone.textContent = String(state.resources.stone);
    this.resEls.gold.textContent = String(state.resources.gold);
    this.resEls.apples.textContent = String(state.resources.apples);
    this.resEls.bread.textContent = String(state.resources.bread);
    this.resEls.meat.textContent = String(state.resources.meat);
    this.resEls.wheat.textContent = String(state.resources.wheat);
    this.resEls.flour.textContent = String(state.resources.flour);
    this.resEls.bows.textContent = String(state.resources.bows);
    this.resEls.spears.textContent = String(state.resources.spears);
    this.resEls.swords.textContent = String(state.resources.swords);
    this.resEls.pop.textContent = `${state.population}/${state.housingCap}`;

    // 3. Build tray affordability, active tool highlight, Repair/Rebuild All & Barracks Recruit Strip availability
    this.syncToolSelection(selectedTool, state, placementOrientation, repairToolActive);
    const { damagedCount, breachedCount } = countDamagedOrBreached(state);
    const totalNeedsRestore = damagedCount + breachedCount;
    this.repairAllBtn.disabled = totalNeedsRestore === 0;
    this.repairAllBtn.classList.toggle('has-repairs', totalNeedsRestore > 0);
    if (totalNeedsRestore > 0) {
      this.repairAllBadgeEl.textContent = String(totalNeedsRestore);
      this.repairAllBadgeEl.classList.remove('hidden');
    } else {
      this.repairAllBadgeEl.textContent = '';
      this.repairAllBadgeEl.classList.add('hidden');
    }
    const idlePeasants = countIdleCampfirePeasants(state);
    this.recruitIdleEl.textContent = `Idle: ${idlePeasants}`;
    for (const u of RECRUITABLE_UNITS) {
      const wpnEl = this.recruitWeaponEls.get(u.weaponKey);
      if (wpnEl) {
        wpnEl.textContent = `${u.weaponPlural}: ${state.resources[u.weaponKey]}`;
      }
    }
    for (const btn of this.recruitButtons) {
      const unitType = btn.dataset.recruitUnit as RecruitableUnitType;
      const canRecruit = canRecruitUnitNow(state, unitType);
      btn.classList.toggle('unaffordable', !canRecruit);
    }

    // 4. Scribe Book popularity metrics
    const pop = state.popularity;
    const score = Math.round(pop.score);
    this.popScoreEl.textContent = String(score);
    this.popBarFillEl.style.width = `${Math.max(0, Math.min(100, score))}%`;
    this.popBarFillEl.className = `ik-pop-bar-fill mood-${pop.scribeMood}`;

    const delta = pop.breakdown.totalDelta;
    this.popDeltaEl.textContent = formatDelta(delta);
    this.popDeltaEl.className = `ik-pop-delta ${delta > 0 ? 'pos' : delta < 0 ? 'neg' : 'zero'}`;

    const speedPct = Math.round(pop.workSpeedMultiplier * 100);
    if (pop.fearFactor > 0) {
      this.workSpeedEl.textContent = `${speedPct}% Fear`;
      this.workSpeedEl.className = 'ik-work-speed fear';
    } else if (pop.fearFactor < 0) {
      this.workSpeedEl.textContent = `${speedPct}% Good`;
      this.workSpeedEl.className = 'ik-work-speed good';
    } else {
      this.workSpeedEl.textContent = `${speedPct}% Spd`;
      this.workSpeedEl.className = 'ik-work-speed neutral';
    }

    // 5. Breakdown chips
    this.setSignedChip(this.chipFoodEl, pop.breakdown.foodRations);
    this.setSignedChip(this.chipVarietyEl, pop.breakdown.foodVariety);
    this.setSignedChip(this.chipTaxEl, pop.breakdown.taxes);
    this.setSignedChip(this.chipFearEl, pop.breakdown.fearFactor);

    // 6. Rations & Taxes active button highlight
    for (const btn of this.rationButtons) {
      btn.classList.toggle('active', btn.dataset.rationLevel === pop.rationLevel);
    }
    for (const btn of this.taxButtons) {
      btn.classList.toggle('active', btn.dataset.taxLevel === pop.taxLevel);
    }

    // Live projected gold per cycle (instant feedback on tax click)
    const taxCfg = TAX_CONFIG[pop.taxLevel];
    let projectedGold = Math.round(state.population * taxCfg.goldPerPeasant);
    if (pop.taxLevel === 'generous_bribe' && state.resources.gold <= 0) {
      projectedGold = 0;
    }
    this.taxGoldEl.textContent = formatGoldDelta(projectedGold);
    this.taxGoldEl.className = `ik-tax-gold ${projectedGold > 0 ? 'pos' : projectedGold < 0 ? 'neg' : 'zero'}`;

    // 7. Scribe alert banner
    let severity: ScribeAlert['severity'] = 'info';
    for (let i = pop.alerts.length - 1; i >= 0; i--) {
      if (pop.alerts[i].message === pop.lastAlert) {
        severity = pop.alerts[i].severity;
        break;
      }
    }
    this.alertBannerEl.className = `ik-scribe-alert ${severity}`;
    this.alertTextEl.textContent = pop.lastAlert;

    // 8. Siege Wave Countdown Banner
    const siege = state.siege;
    if (state.gameStatus !== 'playing') {
      this.siegeBannerEl.classList.add('hidden');
    } else if (siege.phase === 'prep') {
      const nextWaveNum = Math.min(siege.totalWaves, siege.currentWave + 1);
      this.siegeBannerEl.className = 'ik-siege-banner phase-prep';
      this.siegeBadgeEl.textContent = 'PREP';
      this.siegeTextEl.textContent = `Wave ${nextWaveNum}/${siege.totalWaves} · ${siege.activeWaveTitle} — Arrives in ${formatCountdown(siege.countdownSeconds)}`;
      this.btnSendWave.classList.remove('hidden');
    } else if (siege.phase === 'active') {
      const enemyWord = siege.enemiesRemaining === 1 ? 'Enemy' : 'Enemies';
      this.siegeBannerEl.className = 'ik-siege-banner phase-active';
      this.siegeBadgeEl.textContent = 'SIEGE';
      this.siegeTextEl.textContent = `Wave ${siege.currentWave}/${siege.totalWaves} · ${siege.activeWaveTitle} — ${siege.enemiesRemaining} ${enemyWord} Remaining`;
      this.btnSendWave.classList.add('hidden');
    } else {
      this.siegeBannerEl.classList.add('hidden');
    }

    // 8b. Campaign Live Objective Tracker Pill
    const campaign = state.campaign;
    const activeChapter =
      campaign?.active && campaign.chapterId !== null
        ? getCampaignChapter(campaign.chapterId)
        : null;
    if (activeChapter && state.gameStatus === 'playing') {
      const prog = campaign.objectiveProgress;
      const goal = activeChapter.goal;
      const totalFood = state.resources.apples + state.resources.bread + state.resources.meat;
      const wavesCleared =
        siege.phase === 'victory'
          ? siege.totalWaves
          : siege.phase === 'active' && siege.enemiesRemaining === 0
            ? siege.currentWave
            : Math.max(0, siege.currentWave - (siege.phase === 'active' ? 1 : 0));

      const chips: string[] = [];
      if (goal.minWood !== undefined) {
        chips.push(
          `<span class="ik-obj-chip ${prog.woodMet ? 'met' : 'pending'}">${prog.woodMet ? '✓' : '⏳'} Wood ${Math.floor(state.resources.wood)}/${goal.minWood}</span>`,
        );
      }
      if (goal.minFood !== undefined) {
        chips.push(
          `<span class="ik-obj-chip ${prog.foodMet ? 'met' : 'pending'}">${prog.foodMet ? '✓' : '⏳'} Food ${Math.floor(totalFood)}/${goal.minFood}</span>`,
        );
      }
      if (goal.minPop !== undefined) {
        chips.push(
          `<span class="ik-obj-chip ${prog.popMet ? 'met' : 'pending'}">${prog.popMet ? '✓' : '⏳'} Pop ${state.population}/${goal.minPop}</span>`,
        );
      }
      if (goal.minPopularity !== undefined) {
        chips.push(
          `<span class="ik-obj-chip ${prog.popularityMet ? 'met' : 'pending'}">${prog.popularityMet ? '✓' : '⏳'} Pop. ${Math.round(state.popularity.score)}/${goal.minPopularity}</span>`,
        );
      }
      if (goal.surviveWaves) {
        chips.push(
          `<span class="ik-obj-chip ${prog.wavesMet ? 'met' : 'pending'}">${prog.wavesMet ? '✓' : '⏳'} Waves ${wavesCleared}/${siege.totalWaves}</span>`,
        );
      }

      const objSig = `${activeChapter.id}:${chips.join('|')}`;
      if (objSig !== this.lastObjectiveSig) {
        this.lastObjectiveSig = objSig;
        this.objectivePillEl.innerHTML = `<span class="ik-obj-ch">Ch ${activeChapter.id}</span>${chips.join('')}`;
      }
      this.objectivePillEl.classList.remove('hidden');
    } else {
      this.objectivePillEl.classList.add('hidden');
    }

    // 8c. Warlord Taunt Corner Popup
    if (
      activeChapter &&
      campaign.villainTauntVisible &&
      campaign.villainId &&
      state.gameStatus === 'playing'
    ) {
      const tauntKey = `${activeChapter.id}:${campaign.villainTauntText}`;
      if (tauntKey !== this.tauntDismissedKey && tauntKey !== this.lastTauntKey) {
        this.lastTauntKey = tauntKey;
        this.villainTauntPortraitEl.innerHTML = getVillainPortraitHtml(campaign.villainId);
        this.villainTauntNameEl.textContent = `${activeChapter.villainName} · ${activeChapter.villainTitle}`;
        this.villainTauntTextEl.textContent = `“${campaign.villainTauntText}”`;
        this.villainTauntEl.classList.remove('hidden');

        if (this.tauntTimeoutId !== null) {
          window.clearTimeout(this.tauntTimeoutId);
        }
        this.tauntTimeoutId = window.setTimeout(() => {
          this.tauntTimeoutId = null;
          this.tauntDismissedKey = tauntKey;
          this.villainTauntEl.classList.add('hidden');
        }, 6500);
      }
    } else {
      if (!campaign?.villainTauntVisible) {
        this.lastTauntKey = '';
      }
      this.villainTauntEl.classList.add('hidden');
    }

    // 9. Victory / Defeat Modal Overlay
    if (state.gameStatus === 'victory' || state.gameStatus === 'defeat') {
      const isVictory = state.gameStatus === 'victory';
      this.endgameModalEl.classList.remove('hidden');
      this.endgameCardEl.className = `ik-endgame-card ${isVictory ? 'status-victory' : 'status-defeat'}`;
      this.endgameCrestEl.textContent = isVictory ? '♛' : '☠';
      this.endgameTitleEl.textContent = isVictory
        ? activeChapter
          ? `VICTORY — Chapter ${activeChapter.id}: ${activeChapter.title}`
          : 'VICTORY — Ironkeep Stands Unbroken!'
        : 'DEFEAT — Our Lord Has Fallen!';
      this.endgameSubtitleEl.textContent = isVictory
        ? activeChapter
          ? activeChapter.victoryText
          : 'Every siege wave has shattered against your walls, My Lord. The valley is yours!'
        : 'The sovereign has fallen in battle and Ironkeep lies in ruins. Rally and rebuild!';

      const hasNextChapter = isVictory && activeChapter !== null && activeChapter.id < 5;
      this.btnNextChapter.classList.toggle('hidden', !hasNextChapter);

      const wavesSurvived = isVictory
        ? siege.totalWaves
        : Math.max(0, siege.currentWave - (siege.phase === 'active' || siege.phase === 'defeat' ? 1 : 0));
      this.endgameWavesEl.textContent = `${wavesSurvived}/${siege.totalWaves}`;
      this.endgameKillsEl.textContent = String(siege.totalEnemiesKilled);
      this.endgameBreachesEl.textContent = String(siege.wallsBreached);
      this.endgamePopEl.textContent = String(Math.round(state.popularity.score));
      this.endgameGoldEl.textContent = String(state.resources.gold);
    } else {
      this.endgameModalEl.classList.add('hidden');
    }
  }

  private setSignedChip(el: HTMLSpanElement, val: number): void {
    el.textContent = formatDelta(val);
    el.className = val > 0 ? 'val-pos' : val < 0 ? 'val-neg' : 'val-zero';
  }

  public renderScribePortrait(mood: ScribeMood, animTime: number): void {
    drawScribePortrait(this.portraitCtx, mood, animTime);
  }

  public updateInspector(
    state: Readonly<SimState>,
    hoveredTile: TileCoord | null,
    selectedBuildingId: number | null,
    selectedTool: BuildTool,
  ): void {
    // 1. Selected player military squad summary (takes priority when units are selected and no building is explicitly clicked)
    const selectedUnits = state.units.filter(
      (u) => u.selected && u.faction === 'player' && u.state !== 'dead' && u.hp > 0,
    );
    if (selectedUnits.length > 0 && selectedBuildingId === null) {
      const summary = formatSquadSummary(selectedUnits);
      const hpSig = selectedUnits.map((u) => `${u.id}:${u.hp}:${u.wallHeight}:${u.state}`).join(',');
      const key = `u:${hpSig}`;
      if (key === this.lastInspectorKey) return;
      this.lastInspectorKey = key;

      const enemyCount = state.units.filter(
        (u) => u.faction === 'enemy' && u.state !== 'dead' && u.hp > 0,
      ).length;
      this.inspSwatch.style.background = '#5ce0ff';
      this.inspName.textContent = summary.title;
      this.inspCoords.textContent = `${selectedUnits.length} Unit${selectedUnits.length === 1 ? '' : 's'}`;
      this.inspMeta.innerHTML = `
        <span><strong>${summary.breakdown}</strong></span>
        ${enemyCount > 0 ? `<span class="ik-mini-status">Enemies: ${enemyCount}</span>` : ''}
      `;
      this.inspDesc.textContent =
        'Right-click ground or walls/towers to march & garrison, or right-click an enemy to attack.';
      this.inspActions.innerHTML = '';
      return;
    }

    // 2. Selected or hovered building inspector
    let inspectedBuilding: Building | null = null;
    if (selectedBuildingId !== null) {
      inspectedBuilding = state.buildings.find((b) => b.id === selectedBuildingId) ?? null;
    }
    if (!inspectedBuilding && hoveredTile && selectedTool === null) {
      inspectedBuilding = getBuildingAt(state, hoveredTile.x, hoveredTile.y);
    }

    if (inspectedBuilding) {
      const def = BUILDING_DEFS[inspectedBuilding.type];
      const statusText = getBuildingStatusText(inspectedBuilding);
      const idlePeasants = countIdleCampfirePeasants(state);
      const extraKey =
        inspectedBuilding.type === 'gatehouse'
          ? `:g${inspectedBuilding.gateOpen === false ? 0 : 1}:${inspectedBuilding.orientation ?? 'ew'}`
          : inspectedBuilding.type === 'stone_stairs'
            ? `:s${inspectedBuilding.orientation ?? 'ew'}`
            : inspectedBuilding.type === 'barracks'
              ? `:r${idlePeasants}:${state.resources.gold}:${state.resources.bows}:${state.resources.crossbows}:${state.resources.spears}:${state.resources.pikes}:${state.resources.swords}:${state.resources.maces}`
              : inspectedBuilding.type === 'armoury'
                ? `:a${state.resources.bows}:${state.resources.crossbows}:${state.resources.spears}:${state.resources.pikes}:${state.resources.swords}:${state.resources.maces}`
                : inspectedBuilding.type === 'kill_pit'
                  ? `:k${inspectedBuilding.trapCharges ?? 3}`
                  : '';
      const key = `b:${inspectedBuilding.id}:${inspectedBuilding.hp}:${inspectedBuilding.workerIds.length}:${inspectedBuilding.active}:${Math.round(inspectedBuilding.workProgress * 20)}${extraKey}`;
      if (key === this.lastInspectorKey) return;
      this.lastInspectorKey = key;

      this.inspSwatch.style.background = BUILD_BUTTON_META[inspectedBuilding.type].swatch;
      this.inspName.textContent = def.name;
      this.inspCoords.textContent = `(${inspectedBuilding.x}, ${inspectedBuilding.y})`;

      const statusActive =
        inspectedBuilding.active ||
        (inspectedBuilding.type === 'gatehouse' && inspectedBuilding.gateOpen !== false);
      this.inspMeta.innerHTML = `
        <span>HP <strong>${inspectedBuilding.hp}/${inspectedBuilding.maxHp}</strong></span>
        ${def.maxWorkers > 0 ? `<span>Workers <strong>${inspectedBuilding.workerIds.length}/${def.maxWorkers}</strong></span>` : `<span>Size <strong>${def.width}×${def.height}</strong></span>`}
        <span class="ik-mini-status ${statusActive ? 'active' : ''}">${statusText}</span>
      `;
      this.inspDesc.textContent = def.description;

      if (inspectedBuilding.type === 'gatehouse') {
        const isOpen = inspectedBuilding.gateOpen !== false;
        const orientLabel = inspectedBuilding.orientation === 'ns' ? 'N-S Wall' : 'E-W Wall';
        this.inspActions.innerHTML = `
          <div class="ik-insp-action-row ik-gate-action-row">
            <button
              class="ik-insp-action-btn ${isOpen ? 'warn' : 'open'}"
              type="button"
              data-action="toggle-gate"
              data-building-id="${inspectedBuilding.id}"
            >${isOpen ? 'Close Gatehouse' : 'Open Gatehouse'}</button>
            <span class="ik-orient-badge" title="Gatehouse Wall Alignment">${orientLabel}</span>
          </div>
        `;
      } else if (inspectedBuilding.type === 'barracks') {
        const btns = RECRUITABLE_UNITS.map((u) => {
          const uDef = UNIT_DEFS[u.type];
          const ok = canRecruitUnitNow(state, u.type);
          return `
            <button
              class="ik-insp-action-btn${ok ? '' : ' unaffordable'}"
              type="button"
              data-recruit-unit="${u.type}"
              title="Recruit ${uDef.name} (${uDef.goldCost}g + 1 ${u.weaponLabel})"
            >${u.label} (${uDef.goldCost}g)</button>
          `;
        }).join('');
        this.inspActions.innerHTML = `
          <div class="ik-insp-recruit-meta">Idle Peasants: <strong>${idlePeasants}</strong></div>
          <div class="ik-insp-action-row">${btns}</div>
        `;
      } else if (inspectedBuilding.type === 'armoury') {
        this.inspActions.innerHTML = `
          <div class="ik-insp-recruit-meta">
            Bows <strong>${state.resources.bows}</strong> ·
            Xbows <strong>${state.resources.crossbows}</strong> ·
            Spears <strong>${state.resources.spears}</strong> ·
            Pikes <strong>${state.resources.pikes}</strong> ·
            Swords <strong>${state.resources.swords}</strong> ·
            Maces <strong>${state.resources.maces}</strong>
          </div>
        `;
      } else {
        this.inspActions.innerHTML = '';
      }
      return;
    }

    // 3. Castle overview (no hovered tile)
    if (!hoveredTile) {
      const playerUnits = state.units.filter(
        (u) => u.faction === 'player' && u.state !== 'dead' && u.hp > 0,
      ).length;
      const key = `ov:${state.buildings.length}:${state.population}:${state.housingCap}:${playerUnits}`;
      if (key === this.lastInspectorKey) return;
      this.lastInspectorKey = key;

      const idleCount = countIdleCampfirePeasants(state);
      this.inspSwatch.style.background = '#d4af37';
      this.inspName.textContent = 'Castle Overview';
      this.inspCoords.textContent = `Keep (${this.map.keepSite.x}, ${this.map.keepSite.y})`;
      this.inspMeta.innerHTML = `
        <span>Bldgs <strong>${state.buildings.length}</strong></span>
        <span>Idle <strong>${idleCount}</strong></span>
        <span>Troops <strong>${playerUnits}</strong></span>
      `;
      this.inspDesc.textContent = 'Drag-select troops with Left-Mouse, or open Castle/Military tabs to fortify.';
      this.inspActions.innerHTML = '';
      return;
    }

    // 4. Hovered terrain tile
    const tile = getTile(state.map, hoveredTile.x, hoveredTile.y);
    if (!tile) return;
    const key = `t:${tile.x},${tile.y}:${tile.terrain}:${tile.wood}:${tile.stone}`;
    if (key === this.lastInspectorKey) return;
    this.lastInspectorKey = key;

    const meta = TERRAIN_META[tile.terrain];
    const isCampfire = tile.x === state.campfire.x && tile.y === state.campfire.y;

    this.inspSwatch.style.background = meta.swatch;
    this.inspName.textContent = isCampfire ? 'Village Campfire' : meta.label;
    this.inspCoords.textContent = `(${tile.x}, ${tile.y})`;
    this.inspMeta.innerHTML = `
      <span>Elev <strong>Lv ${tile.elevation}</strong></span>
      <span>Build <strong>${tile.buildable ? 'Yes' : 'No'}</strong></span>
      <span>${tile.wood > 0 ? `Wood <strong>${tile.wood}</strong>` : tile.stone > 0 ? `Stone <strong>${tile.stone}</strong>` : 'Clear'}</span>
    `;
    this.inspDesc.textContent = isCampfire
      ? 'Peasants gather here until assigned to workshops, farms, or recruited at the Barracks.'
      : meta.desc;
    this.inspActions.innerHTML = '';
  }
}
