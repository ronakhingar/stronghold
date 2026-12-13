import { spawnCampfirePeasant } from './buildings';
import type {
  PopularityBreakdown,
  PopularityState,
  RationLevel,
  ScribeAlert,
  ScribeMood,
  SimState,
  TaxLevel,
} from './types';
import { emitAudioEvent } from './waves';

/** Every 5 simulated seconds, a Stronghold "month" cycle runs rations, taxes, and popularity drift. */
export const POPULARITY_CYCLE_SECONDS = 5;

export interface RationConfig {
  label: string;
  foodPerPeasant: number;
  popularityMod: number;
}

export interface TaxConfig {
  label: string;
  goldPerPeasant: number;
  popularityMod: number;
}

export const RATION_CONFIG: Record<RationLevel, RationConfig> = {
  none: { label: 'No Rations', foodPerPeasant: 0, popularityMod: -8 },
  half: { label: 'Half Rations', foodPerPeasant: 0.25, popularityMod: -4 },
  full: { label: 'Full Rations', foodPerPeasant: 0.5, popularityMod: 0 },
  double: { label: 'Double Rations', foodPerPeasant: 1.0, popularityMod: 4 },
};

export const TAX_CONFIG: Record<TaxLevel, TaxConfig> = {
  generous_bribe: { label: 'Generous Bribe', goldPerPeasant: -0.5, popularityMod: 3 },
  no_tax: { label: 'No Taxes', goldPerPeasant: 0, popularityMod: 1 },
  low_tax: { label: 'Low Taxes', goldPerPeasant: 0.5, popularityMod: -2 },
  average_tax: { label: 'Average Taxes', goldPerPeasant: 1.0, popularityMod: -4 },
  high_tax: { label: 'High Taxes', goldPerPeasant: 1.5, popularityMod: -6 },
  cruel_tax: { label: 'Cruel Taxes', goldPerPeasant: 2.2, popularityMod: -10 },
};

const MAX_SCRIBE_ALERTS = 8;
const ALERT_DEDUPE_TICKS = 100;
const CYCLE_EPSILON = 1e-9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createInitialPopularity(): PopularityState {
  return {
    score: 65,
    rationLevel: 'full',
    taxLevel: 'no_tax',
    fearFactor: 0,
    workSpeedMultiplier: 1.0,
    foodTypesAvailable: 2,
    breakdown: {
      foodRations: 0,
      foodVariety: 2,
      taxes: 1,
      fearFactor: 0,
      totalDelta: 3,
    },
    scribeMood: 'neutral',
    lastAlert: 'Your people are content, My Lord.',
    alerts: [],
    cycleTimer: 0,
    immigrationTimer: 0,
    lastGoldDelta: 0,
  };
}

/**
 * Counts Gallows (+1 Fear each) minus Flower Gardens (-1 Fear / +1 Good each),
 * clamped to [-5, +5].
 * Positive Fear boosts worker speed up to 1.30x at the cost of -2..10 popularity;
 * Positive Good (negative Fear) grants +2..+10 popularity with a gentle pace down to 0.85x.
 */
export function computeFearFactor(state: SimState): {
  fearFactor: number;
  workSpeedMultiplier: number;
  popularityMod: number;
} {
  let rawFear = 0;
  for (let i = 0; i < state.buildings.length; i++) {
    const type = state.buildings[i].type;
    if (type === 'gallows') {
      rawFear += 1;
    } else if (type === 'flower_garden') {
      rawFear -= 1;
    }
  }

  const fearFactor = clamp(rawFear, -5, 5);
  const popularityMod = fearFactor === 0 ? 0 : -fearFactor * 2;
  const workSpeedMultiplier = clamp(Number((1 + fearFactor * 0.06).toFixed(2)), 0.85, 1.3);

  return {
    fearFactor,
    workSpeedMultiplier,
    popularityMod,
  };
}

/**
 * Computes the live per-cycle popularity modifier breakdown from current food stock,
 * ration policy, tax rate, treasury, and Fear/Good structures.
 */
export function evaluatePopularityBreakdown(state: SimState): {
  breakdown: PopularityBreakdown;
  foodTypesAvailable: number;
  starving: boolean;
} {
  const hasApples = state.resources.apples > 0;
  const hasBread = state.resources.bread > 0;
  const hasMeat = state.resources.meat > 0;
  const foodTypesAvailable = (hasApples ? 1 : 0) + (hasBread ? 1 : 0) + (hasMeat ? 1 : 0);
  const foodVariety = foodTypesAvailable >= 3 ? 4 : foodTypesAvailable >= 2 ? 2 : 0;

  const rationLevel = state.popularity.rationLevel;
  const totalFood = state.resources.apples + state.resources.bread + state.resources.meat;
  const starving = rationLevel !== 'none' && totalFood <= 0;
  const foodRations = starving ? -8 : RATION_CONFIG[rationLevel].popularityMod;

  const taxLevel = state.popularity.taxLevel;
  const taxes =
    taxLevel === 'generous_bribe' && state.resources.gold <= 0
      ? 0
      : TAX_CONFIG[taxLevel].popularityMod;

  const { popularityMod: fearFactor } = computeFearFactor(state);
  const totalDelta = foodRations + foodVariety + taxes + fearFactor;

  return {
    breakdown: {
      foodRations,
      foodVariety,
      taxes,
      fearFactor,
      totalDelta,
    },
    foodTypesAvailable,
    starving,
  };
}

export function getScribeMood(score: number): ScribeMood {
  if (score >= 70) return 'happy';
  if (score >= 50) return 'neutral';
  if (score >= 30) return 'worried';
  return 'angry';
}

/**
 * Records a Scribe alert while preventing duplicate spam within 100 ticks
 * and retaining the 8 most recent entries.
 */
export function pushScribeAlert(
  state: SimState,
  severity: ScribeAlert['severity'],
  message: string,
): void {
  const alerts = state.popularity.alerts;
  for (let i = alerts.length - 1; i >= 0; i--) {
    const existing = alerts[i];
    if (existing.message === message && state.tick - existing.tick < ALERT_DEDUPE_TICKS) {
      return;
    }
  }

  alerts.push({
    id: state.nextEntityId++,
    severity,
    message,
    tick: state.tick,
  });

  if (alerts.length > MAX_SCRIBE_ALERTS) {
    alerts.splice(0, alerts.length - MAX_SCRIBE_ALERTS);
  }

  state.popularity.lastAlert = message;
}

/**
 * Recomputes live popularity metrics (Fear/Good, speed multiplier, food variety,
 * breakdown, and Scribe mood) without advancing timers.
 */
export function refreshPopularityMetrics(state: SimState): void {
  const fear = computeFearFactor(state);
  state.popularity.fearFactor = fear.fearFactor;
  state.popularity.workSpeedMultiplier = fear.workSpeedMultiplier;

  const evalResult = evaluatePopularityBreakdown(state);
  state.popularity.foodTypesAvailable = evalResult.foodTypesAvailable;
  state.popularity.breakdown = evalResult.breakdown;
  state.popularity.scribeMood = getScribeMood(state.popularity.score);
}

function getImmigrationInterval(score: number): number {
  if (score <= 65) return 4.0;
  if (score >= 85) return 2.2;
  const t = (score - 65) / 20;
  return 4.0 - t * (4.0 - 2.2);
}

function getEmigrationInterval(score: number): number {
  if (score >= 35) return 5.0;
  if (score <= 25) return 2.5;
  const t = (score - 25) / 10;
  return 2.5 + t * (5.0 - 2.5);
}

function consumeGranaryFood(state: SimState, needed: number): { shortfall: boolean } {
  if (needed <= 0) {
    return { shortfall: false };
  }

  let remaining = needed;
  const foodKeys: Array<'apples' | 'bread' | 'meat'> = ['apples', 'bread', 'meat'];
  const available = foodKeys.filter((k) => state.resources[k] > 0);
  if (available.length === 0) {
    return { shortfall: true };
  }

  // Split evenly across all available food types (largest stock first) so variety is preserved.
  available.sort((a, b) => state.resources[b] - state.resources[a]);
  for (let i = 0; i < available.length && remaining > 0; i++) {
    const key = available[i];
    const remainingTypes = available.length - i;
    const share = Math.ceil(remaining / remainingTypes);
    const take = Math.min(state.resources[key], share);
    state.resources[key] -= take;
    remaining -= take;
  }

  // Second pass if any type had less than its even share.
  for (let i = 0; i < available.length && remaining > 0; i++) {
    const key = available[i];
    if (state.resources[key] > 0) {
      const take = Math.min(state.resources[key], remaining);
      state.resources[key] -= take;
      remaining -= take;
    }
  }

  return { shortfall: remaining > 0 };
}

function emitTaxPopup(state: SimState, goldDelta: number): void {
  if (goldDelta <= 0) return;

  const keep = state.buildings.find((b) => b.type === 'keep');
  const x = keep ? keep.x + (keep.width - 1) * 0.5 : state.map.keepSite.x;
  const y = keep ? keep.y + (keep.height - 1) * 0.5 : state.map.keepSite.y;

  state.effects.push({
    id: state.nextEntityId++,
    kind: 'resource_popup',
    x,
    y,
    text: `+${goldDelta} Gold`,
    age: 0,
    maxAge: 1.4,
  });

  if (state.effects.length > 140) {
    state.effects.splice(0, state.effects.length - 140);
  }
}

function emigrateOnePeasant(state: SimState): boolean {
  if (state.peasants.length <= 1) {
    return false;
  }

  // Prefer idle campfire peasants first; then unassigned; otherwise unassign the last peasant cleanly.
  let removeIndex = -1;
  for (let i = state.peasants.length - 1; i >= 0; i--) {
    if (state.peasants[i].state === 'idle_campfire') {
      removeIndex = i;
      break;
    }
  }

  if (removeIndex === -1) {
    for (let i = state.peasants.length - 1; i >= 0; i--) {
      if (state.peasants[i].assignedBuildingId === null) {
        removeIndex = i;
        break;
      }
    }
  }

  if (removeIndex === -1) {
    removeIndex = state.peasants.length - 1;
  }

  const [removed] = state.peasants.splice(removeIndex, 1);
  if (removed) {
    if (removed.assignedBuildingId !== null) {
      const building = state.buildings.find((b) => b.id === removed.assignedBuildingId);
      if (building) {
        building.workerIds = building.workerIds.filter((wid) => wid !== removed.id);
      }
    }
    // Defensive sweep to guarantee zero dangling workerIds across all buildings.
    for (let i = 0; i < state.buildings.length; i++) {
      const b = state.buildings[i];
      if (b.workerIds.includes(removed.id)) {
        b.workerIds = b.workerIds.filter((wid) => wid !== removed.id);
      }
    }
  }

  state.population = state.peasants.length;
  pushScribeAlert(state, 'warn', 'People are leaving the castle, My Lord!');
  emitAudioEvent(state, 'voice_people_leaving');
  return true;
}

/**
 * Advances the Stronghold Popularity Engine by one fixed simulation step `dt`.
 */
export function tickPopularity(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  // Keep live breakdown, fear factor, and speed multiplier synced every tick.
  refreshPopularityMetrics(state);

  // 1. Periodic 5-second Stronghold popularity, ration consumption, and tax cycle.
  state.popularity.cycleTimer += dt;
  while (state.popularity.cycleTimer + CYCLE_EPSILON >= POPULARITY_CYCLE_SECONDS) {
    state.popularity.cycleTimer = Math.max(
      0,
      state.popularity.cycleTimer - POPULARITY_CYCLE_SECONDS,
    );

    const preEval = evaluatePopularityBreakdown(state);

    // Consume Granary rations
    let foodShortfall = false;
    if (state.popularity.rationLevel !== 'none' && state.population > 0) {
      const needed = Math.ceil(
        state.population * RATION_CONFIG[state.popularity.rationLevel].foodPerPeasant,
      );
      const consumed = consumeGranaryFood(state, needed);
      foodShortfall = consumed.shortfall;

      if (state.resources.apples + state.resources.bread + state.resources.meat <= 0) {
        pushScribeAlert(state, 'danger', 'The Granary is empty, My Lord!');
        emitAudioEvent(state, 'voice_granary_empty');
      }
    }

    // Collect taxes or pay bribes
    const taxCfg = TAX_CONFIG[state.popularity.taxLevel];
    const rawGold = Math.round(state.population * taxCfg.goldPerPeasant);
    if (rawGold < 0) {
      const payable = Math.min(state.resources.gold, -rawGold);
      state.resources.gold -= payable;
      state.popularity.lastGoldDelta = payable === 0 ? 0 : -payable;
    } else if (rawGold > 0) {
      state.resources.gold += rawGold;
      state.popularity.lastGoldDelta = rawGold;
      emitTaxPopup(state, rawGold);
      emitAudioEvent(state, 'gold_clink');
    } else {
      state.popularity.lastGoldDelta = 0;
    }

    // Apply cycle popularity delta (if food ran short during this cycle, apply -8 starvation penalty).
    const effectiveFoodRations =
      foodShortfall && state.popularity.rationLevel !== 'none'
        ? -8
        : preEval.breakdown.foodRations;
    const cycleDelta =
      effectiveFoodRations +
      preEval.breakdown.foodVariety +
      preEval.breakdown.taxes +
      preEval.breakdown.fearFactor;

    state.popularity.score = clamp(state.popularity.score + cycleDelta, 0, 100);

    // Refresh post-cycle breakdown & Scribe mood immediately for UI clarity.
    refreshPopularityMetrics(state);
  }

  // 2. Dynamic campfire immigration & emigration governed by popularity score.
  state.population = state.peasants.length;
  const { score } = state.popularity;

  if (score > 50 && state.population < state.housingCap) {
    state.popularity.immigrationTimer += dt;
    const interval = getImmigrationInterval(score);
    if (state.popularity.immigrationTimer + CYCLE_EPSILON >= interval) {
      state.popularity.immigrationTimer = Math.max(0, state.popularity.immigrationTimer - interval);
      spawnCampfirePeasant(state);
    }
  } else if (score < 50 && state.population > 1) {
    state.popularity.immigrationTimer += dt;
    const interval = getEmigrationInterval(score);
    if (state.popularity.immigrationTimer + CYCLE_EPSILON >= interval) {
      state.popularity.immigrationTimer = Math.max(0, state.popularity.immigrationTimer - interval);
      emigrateOnePeasant(state);
    }
  } else {
    state.popularity.immigrationTimer = 0;
  }

  state.popularity.scribeMood = getScribeMood(state.popularity.score);
}
