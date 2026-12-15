import { getBuildingAt } from './buildings';
import { getCampaignChapter } from './campaign';
import { spawnUnit } from './combat';
import { getTile } from './map';
import { findNearestWalkableTile, isTileWalkable } from './pathfinding';
import { pushScribeAlert } from './popularity';
import type {
  AudioEventKind,
  SiegeState,
  SimState,
  TileCoord,
  VillainId,
  WaveDef,
  WaveSpawnSide,
} from './types';

const VILLAIN_TAUNT_AUDIO: Record<VillainId, AudioEventKind> = {
  rat: 'voice_taunt_rat',
  snake: 'voice_taunt_snake',
  pig: 'voice_taunt_pig',
  wolf: 'voice_taunt_wolf',
};

/**
 * Returns the active wave definitions for the current simulation (advanced siege defense, campaign chapter, or default skirmish).
 */
export function getActiveWaveDefs(state: SimState): readonly WaveDef[] {
  if (state.siege?.siegeDefenseMode) {
    return ADVANCED_SIEGE_WAVES;
  }
  if (state.campaign?.active && state.campaign.chapterId !== null) {
    return getCampaignChapter(state.campaign.chapterId)?.waves ?? SIEGE_WAVES;
  }
  return SIEGE_WAVES;
}

const MAX_AUDIO_EVENTS = 32;
const COUNTDOWN_EPSILON = 1e-9;

/**
 * 5 escalating medieval siege waves for Level 1: The Valley of Ironkeep.
 */
export const SIEGE_WAVES: readonly WaveDef[] = [
  {
    waveNumber: 1,
    title: 'Border Scouts',
    announceText: 'Wave 1: Border Scouts approach from the western woods, My Lord!',
    prepSeconds: 90,
    bountyGold: 40,
    enemies: [{ type: 'spearman', count: 3, spawnSide: 'west' }],
  },
  {
    waveNumber: 2,
    title: 'Raider Skirmish',
    announceText: 'Wave 2: Raider Skirmish! Spearmen and archers march from the west and north!',
    prepSeconds: 90,
    bountyGold: 60,
    enemies: [
      { type: 'spearman', count: 3, spawnSide: 'west' },
      { type: 'archer', count: 2, spawnSide: 'north' },
    ],
  },
  {
    waveNumber: 3,
    title: 'Iron Vanguard',
    announceText: 'Wave 3: The Iron Vanguard advances with steel swordsmen and eastern archers!',
    prepSeconds: 90,
    bountyGold: 90,
    enemies: [
      { type: 'swordsman', count: 3, spawnSide: 'north' },
      { type: 'archer', count: 3, spawnSide: 'east' },
    ],
  },
  {
    waveNumber: 4,
    title: 'The Battering Ram',
    announceText: 'Wave 4: A Battering Ram rolls from the north! Man the battlements, My Lord!',
    prepSeconds: 90,
    bountyGold: 120,
    enemies: [
      { type: 'battering_ram', count: 1, spawnSide: 'north' },
      { type: 'swordsman', count: 3, spawnSide: 'north' },
      { type: 'archer', count: 3, spawnSide: 'west' },
    ],
  },
  {
    waveNumber: 5,
    title: 'The Grand Siege',
    announceText:
      'Final Wave: The Grand Siege! Catapults and Battering Rams descend upon Ironkeep!',
    prepSeconds: 90,
    bountyGold: 200,
    enemies: [
      { type: 'catapult', count: 1, spawnSide: 'north' },
      { type: 'battering_ram', count: 1, spawnSide: 'west' },
      { type: 'swordsman', count: 4, spawnSide: 'north' },
      { type: 'archer', count: 4, spawnSide: 'east' },
    ],
  },
] as const;

/**
 * 5 escalating multi-flank waves for Advanced Castle Siege Defense (80×80 Grand Valley).
 */
export const ADVANCED_SIEGE_WAVES: readonly WaveDef[] = [
  {
    waveNumber: 1,
    title: 'Vanguard Raiders',
    announceText: 'Wave 1: Vanguard Raiders probe the outer walls from the west and north!',
    prepSeconds: 25,
    bountyGold: 60,
    enemies: [
      { type: 'spearman', count: 4, spawnSide: 'west' },
      { type: 'crossbowman', count: 2, spawnSide: 'north' },
    ],
  },
  {
    waveNumber: 2,
    title: 'Ram Assault',
    announceText: 'Wave 2: A Battering Ram and Macemen charge from the north while archers flank west!',
    prepSeconds: 40,
    bountyGold: 90,
    enemies: [
      { type: 'battering_ram', count: 1, spawnSide: 'north' },
      { type: 'maceman', count: 3, spawnSide: 'north' },
      { type: 'archer', count: 3, spawnSide: 'west' },
    ],
  },
  {
    waveNumber: 3,
    title: 'Twin Battering Rams',
    announceText: 'Wave 3: Twin Battering Rams strike both flanks! Hold the outer bailey, My Lord!',
    prepSeconds: 45,
    bountyGold: 130,
    enemies: [
      { type: 'battering_ram', count: 1, spawnSide: 'west' },
      { type: 'battering_ram', count: 1, spawnSide: 'east' },
      { type: 'pikeman', count: 3, spawnSide: 'north' },
      { type: 'crossbowman', count: 3, spawnSide: 'east' },
    ],
  },
  {
    waveNumber: 4,
    title: 'Siege Bombardment',
    announceText: 'Wave 4: Catapults open fire from the north as heavy knights storm the gates!',
    prepSeconds: 45,
    bountyGold: 180,
    enemies: [
      { type: 'catapult', count: 2, spawnSide: 'north' },
      { type: 'swordsman', count: 4, spawnSide: 'north' },
      { type: 'maceman', count: 4, spawnSide: 'west' },
      { type: 'crossbowman', count: 3, spawnSide: 'east' },
    ],
  },
  {
    waveNumber: 5,
    title: 'The Grand Assault',
    announceText:
      'Final Wave: The Grand Assault! Catapults, twin rams, and an army converge on the Citadel!',
    prepSeconds: 50,
    bountyGold: 300,
    enemies: [
      { type: 'catapult', count: 3, spawnSide: 'north' },
      { type: 'battering_ram', count: 2, spawnSide: 'west' },
      { type: 'swordsman', count: 5, spawnSide: 'north' },
      { type: 'maceman', count: 4, spawnSide: 'east' },
      { type: 'crossbowman', count: 5, spawnSide: 'west' },
    ],
  },
] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Appends an audio event to the simulation's audio event bus (capped at 32 recent events).
 */
export function emitAudioEvent(state: SimState, kind: AudioEventKind): void {
  if (!state.audioEvents) {
    return;
  }

  state.audioEvents.push({
    id: state.nextEntityId++,
    kind,
    tick: state.tick,
  });

  if (state.audioEvents.length > MAX_AUDIO_EVENTS) {
    state.audioEvents.splice(0, state.audioEvents.length - MAX_AUDIO_EVENTS);
  }
}

/**
 * Creates the initial Siege Wave Director state for Level 1.
 */
export function createInitialSiegeState(): SiegeState {
  const firstWave = SIEGE_WAVES[0];
  return {
    currentWave: 0,
    totalWaves: SIEGE_WAVES.length,
    phase: 'prep',
    countdownSeconds: firstWave.prepSeconds,
    activeWaveTitle: firstWave.title,
    enemiesRemaining: 0,
    totalEnemiesKilled: 0,
    wallsBreached: 0,
  };
}

function isValidWaveSpawnTile(state: SimState, x: number, y: number): boolean {
  const tile = getTile(state.map, x, y);
  if (!tile || tile.terrain === 'water' || !tile.passable) {
    return false;
  }
  if (getBuildingAt(state, x, y) !== null) {
    return false;
  }
  return isTileWalkable(state, x, y);
}

/**
 * Picks a clean, walkable edge tile along the north, west, or east flank of the valley
 * (always within safe map bounds, north of the southern river, and never on water or buildings).
 */
export function findWaveSpawnTile(
  state: SimState,
  side: WaveSpawnSide,
  offsetIndex: number,
): TileCoord {
  const { width, height, keepSite } = state.map;
  const minBound = Math.min(2, Math.max(0, width - 1));
  const maxX = Math.max(minBound, width - 3);
  const maxY = Math.max(minBound, height - 3);
  // Keep east/west flank spawns north of the meandering southern river so enemies can march to the Keep.
  const maxNorthBankY = Math.max(minBound, Math.min(maxY, Math.floor(height * 0.62)));

  const idx = Math.max(0, Math.floor(offsetIndex));
  const spread = (idx % 2 === 0 ? 1 : -1) * Math.ceil(idx / 2);
  const depthRow = Math.floor(idx / 5);

  let baseX: number;
  let baseY: number;
  let localMaxY = maxY;

  if (side === 'north') {
    baseX = clamp(keepSite.x + spread * 2, minBound, maxX);
    baseY = clamp(minBound + depthRow, minBound, maxNorthBankY);
    localMaxY = maxNorthBankY;
  } else if (side === 'west') {
    baseX = clamp(minBound + depthRow, minBound, maxX);
    baseY = clamp(Math.floor(height * 0.42) + spread * 2, minBound, maxNorthBankY);
    localMaxY = maxNorthBankY;
  } else {
    baseX = clamp(maxX - depthRow, minBound, maxX);
    baseY = clamp(Math.floor(height * 0.42) + spread * 2, minBound, maxNorthBankY);
    localMaxY = maxNorthBankY;
  }

  if (isValidWaveSpawnTile(state, baseX, baseY)) {
    return { x: baseX, y: baseY };
  }

  // Search concentric rings staying within the valid spawn corridor.
  const maxRadius = 14;
  for (let r = 1; r <= maxRadius; r++) {
    const rMinX = Math.max(minBound, baseX - r);
    const rMaxX = Math.min(maxX, baseX + r);
    const rMinY = Math.max(minBound, baseY - r);
    const rMaxY = Math.min(localMaxY, baseY + r);

    for (let ty = rMinY; ty <= rMaxY; ty++) {
      for (let tx = rMinX; tx <= rMaxX; tx++) {
        if (Math.max(Math.abs(tx - baseX), Math.abs(ty - baseY)) !== r) {
          continue;
        }
        if (isValidWaveSpawnTile(state, tx, ty)) {
          return { x: tx, y: ty };
        }
      }
    }
  }

  const fallback = findNearestWalkableTile(state, baseX, baseY, 18);
  if (fallback && isValidWaveSpawnTile(state, fallback.x, fallback.y)) {
    return fallback;
  }

  return {
    x: clamp(keepSite.x, minBound, maxX),
    y: clamp(Math.max(minBound, keepSite.y - 6), minBound, localMaxY),
  };
}

function countLiveEnemies(state: SimState): number {
  let count = 0;
  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.faction === 'enemy' && u.hp > 0 && u.state !== 'dead') {
      count++;
    }
  }
  return count;
}

/**
 * Launches the next scheduled siege wave immediately if currently in `'prep'` and game is active.
 * Spawns all enemy groups, emits `'war_horn'`, and announces via Scribe alert.
 */
export function launchNextWave(state: SimState): boolean {
  if (state.gameStatus !== 'playing') {
    return false;
  }
  if (state.siege.phase !== 'prep') {
    return false;
  }
  const activeWaves = getActiveWaveDefs(state);
  if (state.siege.currentWave >= activeWaves.length) {
    return false;
  }

  const def = activeWaves[state.siege.currentWave];
  state.siege.currentWave += 1;
  state.siege.phase = 'active';
  state.siege.countdownSeconds = 0;
  state.siege.activeWaveTitle = def.title;

  const sideOffsets: Record<WaveSpawnSide, number> = {
    north: 0,
    east: 0,
    west: 0,
  };

  for (let g = 0; g < def.enemies.length; g++) {
    const group = def.enemies[g];
    for (let c = 0; c < group.count; c++) {
      const tile = findWaveSpawnTile(state, group.spawnSide, sideOffsets[group.spawnSide]);
      sideOffsets[group.spawnSide] += 1;
      spawnUnit(state, group.type, 'enemy', tile.x, tile.y);
    }
  }

  state.siege.enemiesRemaining = countLiveEnemies(state);
  emitAudioEvent(state, 'war_horn');
  emitAudioEvent(state, 'voice_wave_incoming');
  if (state.campaign?.active) {
    const chapter =
      state.campaign.chapterId !== null ? getCampaignChapter(state.campaign.chapterId) : null;
    const villainId = state.campaign.villainId ?? chapter?.villainId ?? null;
    state.campaign.villainTauntVisible = true;
    if (villainId) {
      emitAudioEvent(state, VILLAIN_TAUNT_AUDIO[villainId]);
    }
  }
  pushScribeAlert(state, 'danger', def.announceText);

  return true;
}

/**
 * Advances the Siege Wave Director: checks Lord defeat condition, counts live enemies,
 * drives prep countdowns, awards wave bounties, and resolves final victory.
 */
export function tickWaves(state: SimState, dt: number): void {
  if (!Number.isFinite(dt) || dt <= 0) {
    return;
  }

  // 1. Check Defeat Condition (The Lord must survive!)
  if (state.gameStatus === 'playing') {
    const lordAlive = state.units.some(
      (u) => u.faction === 'player' && u.type === 'lord' && u.hp > 0 && u.state !== 'dead',
    );
    if (!lordAlive) {
      state.gameStatus = 'defeat';
      state.siege.phase = 'defeat';
      emitAudioEvent(state, 'defeat_toll');
      emitAudioEvent(state, 'voice_defeat');
      pushScribeAlert(state, 'danger', 'Our Lord has fallen! Ironkeep is lost!');
      return;
    }
  }

  if (state.gameStatus !== 'playing') {
    return;
  }

  // 2. Track live enemies remaining
  const enemiesRemaining = countLiveEnemies(state);
  state.siege.enemiesRemaining = enemiesRemaining;

  // 3. Advance wave state machine
  if (state.siege.phase === 'prep') {
    state.siege.countdownSeconds = Math.max(0, state.siege.countdownSeconds - dt);
    if (state.siege.countdownSeconds <= COUNTDOWN_EPSILON) {
      launchNextWave(state);
    }
    return;
  }

  if (state.siege.phase === 'active' && enemiesRemaining === 0) {
    const activeWaves = getActiveWaveDefs(state);
    const waveNumber = state.siege.currentWave;
    const def = activeWaves[waveNumber - 1];
    const bountyGold = def ? def.bountyGold : 0;

    if (waveNumber >= state.siege.totalWaves) {
      if (state.campaign?.active) {
        if (!state.campaign.objectiveProgress.wavesMet && bountyGold > 0) {
          state.resources.gold += bountyGold;
        }
        // Final victory check is deferred to tickCampaign(state) so economic/popularity goals are enforced.
        return;
      }

      if (bountyGold > 0) {
        state.resources.gold += bountyGold;
      }
      state.gameStatus = 'victory';
      state.siege.phase = 'victory';
      state.siege.countdownSeconds = 0;
      emitAudioEvent(state, 'victory_fanfare');
      emitAudioEvent(state, 'voice_victory');
      pushScribeAlert(state, 'info', 'Victory! Ironkeep stands unbroken!');
    } else {
      if (bountyGold > 0) {
        state.resources.gold += bountyGold;
      }
      emitAudioEvent(state, 'gold_clink');
      pushScribeAlert(
        state,
        'info',
        `Wave ${waveNumber} repelled! +${bountyGold} Gold bounty.`,
      );

      const nextDef = activeWaves[waveNumber];
      state.siege.phase = 'prep';
      state.siege.countdownSeconds = nextDef.prepSeconds;
      state.siege.activeWaveTitle = nextDef.title;
    }
  }
}
