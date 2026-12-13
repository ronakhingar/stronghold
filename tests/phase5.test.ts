import { describe, expect, it } from 'vitest';
import { UNIT_DEFS, damageBuilding, spawnUnit } from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap, getTile } from '../src/sim/map';
import { findUnitPath, isTileWalkable } from '../src/sim/pathfinding';
import type { AudioEventKind, SimState, WaveSpawnSide } from '../src/sim/types';
import { SIEGE_WAVES, findWaveSpawnTile } from '../src/sim/waves';

function stepSeconds(engine: GameEngine, seconds: number, chunk = 0.1): void {
  const fullSteps = Math.floor(seconds / chunk);
  const remainder = seconds - fullSteps * chunk;
  for (let i = 0; i < fullSteps; i++) {
    engine.step(chunk);
  }
  if (remainder > 1e-6) {
    engine.step(remainder);
  }
}

function makeFlatGrassMap(width = 32, height = 32) {
  const map = generateValleyMap(width, height, 1066);
  for (const tile of map.tiles) {
    tile.terrain = 'grass';
    tile.elevation = 1;
    tile.wood = 0;
    tile.stone = 0;
    tile.passable = true;
    tile.buildable = true;
  }
  map.keepSite = { x: 16, y: 16 };
  return map;
}

describe('Phase 5 — Siege Wave Definitions & Edge Spawn Safety', () => {
  it('defines 5 escalating waves from Border Scouts through Battering Ram to Grand Siege Catapult', () => {
    expect(SIEGE_WAVES).toHaveLength(5);
    expect(SIEGE_WAVES.map((w) => w.waveNumber)).toEqual([1, 2, 3, 4, 5]);
    expect(SIEGE_WAVES.map((w) => w.bountyGold)).toEqual([40, 60, 90, 120, 200]);

    // Wave 1: Border Scouts (3 spearmen)
    expect(SIEGE_WAVES[0].title).toBe('Border Scouts');
    expect(SIEGE_WAVES[0].enemies).toEqual([{ type: 'spearman', count: 3, spawnSide: 'west' }]);

    // Wave 4 includes Battering Ram
    expect(SIEGE_WAVES[3].enemies.some((g) => g.type === 'battering_ram' && g.count >= 1)).toBe(
      true,
    );

    // Wave 5 includes Catapult + Battering Ram
    expect(SIEGE_WAVES[4].enemies.some((g) => g.type === 'catapult' && g.count >= 1)).toBe(true);
    expect(SIEGE_WAVES[4].enemies.some((g) => g.type === 'battering_ram' && g.count >= 1)).toBe(
      true,
    );

    // Total headcount strictly escalates from Wave 1 to Wave 5
    const totals = SIEGE_WAVES.map((w) => w.enemies.reduce((sum, g) => sum + g.count, 0));
    expect(totals[0]).toBe(3);
    expect(totals[4]).toBeGreaterThan(totals[0]);
    expect(totals[4]).toBe(10);

    // Siege engine unit defs exist with expected durability & range
    expect(UNIT_DEFS.battering_ram.maxHp).toBe(320);
    expect(UNIT_DEFS.battering_ram.attackDamage).toBe(60);
    expect(UNIT_DEFS.catapult.maxHp).toBe(180);
    expect(UNIT_DEFS.catapult.attackRange).toBe(11.0);
  });

  it('finds clean walkable edge spawn tiles on north, east, and west sides (never on water or buildings)', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();
    const sides: WaveSpawnSide[] = ['north', 'east', 'west'];

    for (const side of sides) {
      for (let offset = 0; offset < 6; offset++) {
        const coord = findWaveSpawnTile(state, side, offset);
        expect(coord.x).toBeGreaterThanOrEqual(2);
        expect(coord.x).toBeLessThanOrEqual(45);
        expect(coord.y).toBeGreaterThanOrEqual(2);
        expect(coord.y).toBeLessThanOrEqual(45);

        const tile = getTile(state.map, coord.x, coord.y);
        expect(tile).not.toBeNull();
        expect(tile?.terrain).not.toBe('water');
        expect(tile?.passable).toBe(true);
        expect(isTileWalkable(state, coord.x, coord.y)).toBe(true);
      }
    }
  });
});

describe('Phase 5 — Wave Prep Countdown & Manual Early Launch', () => {
  it('automatically launches Wave 1 when prep countdown reaches 0 with war_horn audio and Scribe alert', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    expect(state.gameStatus).toBe('playing');
    expect(state.siege.currentWave).toBe(0);
    expect(state.siege.totalWaves).toBe(5);
    expect(state.siege.phase).toBe('prep');
    expect(state.siege.countdownSeconds).toBe(90);
    expect(state.siege.countdownSeconds).toBe(SIEGE_WAVES[0].prepSeconds);

    // Step just past Wave 1 prep countdown (90s)
    const seenAudio = new Set<AudioEventKind>();
    for (let i = 0; i < 905; i++) {
      engine.step(0.1);
      for (const ev of engine.drainAudioEvents()) {
        seenAudio.add(ev.kind);
      }
      if (state.siege.phase === 'active') {
        break;
      }
    }

    expect(state.siege.currentWave).toBe(1);
    expect(state.siege.phase).toBe('active');
    expect(state.siege.activeWaveTitle).toBe('Border Scouts');
    expect(state.siege.enemiesRemaining).toBe(3);
    expect(state.units.filter((u) => u.faction === 'enemy')).toHaveLength(3);
    expect(seenAudio.has('war_horn')).toBe(true);
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'danger' && a.message === SIEGE_WAVES[0].announceText,
      ),
    ).toBe(true);
  });

  it('supports immediate triggerNextWaveNow() launch and refuses duplicate launch while active', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    expect(engine.triggerNextWaveNow()).toBe(true);
    expect(state.siege.currentWave).toBe(1);
    expect(state.siege.phase).toBe('active');
    expect(state.siege.enemiesRemaining).toBe(3);

    const events = engine.drainAudioEvents();
    expect(events.some((e) => e.kind === 'war_horn')).toBe(true);
    // Draining again returns empty array
    expect(engine.drainAudioEvents()).toEqual([]);

    // Cannot launch wave 2 while wave 1 is still active
    expect(engine.triggerNextWaveNow()).toBe(false);
    expect(state.siege.currentWave).toBe(1);
  });
});

describe('Phase 5 — Structural Damage, Wall Breaching & Dynamic Breach Re-Pathfinding', () => {
  it('breaches a sealed stone wall + closed Gatehouse via Battering Ram & Catapult, leaves passable rubble, and immediately re-paths enemies inside to attack The Lord', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 600;
    state.resources.wood = 400;

    // Position The Lord safely inside the castle courtyard at (16, 18)
    const lord = state.units.find((u) => u.type === 'lord')!;
    lord.x = 16;
    lord.y = 18;
    const lordStartHp = lord.hp;

    // Build an airtight stone wall + closed Gatehouse perimeter box enclosing Keep/Stockpile/Granary/Lord:
    // Perimeter spans x = 10..21, y = 11..21.
    // North face: wall (10..14, 11), 2x2 Gatehouse (15..16, 11..12), cheek walls (14, 12) & (17, 12), wall (17..21, 11).
    expect(engine.placeWallLine(10, 11, 14, 11).placed).toHaveLength(5);
    expect(engine.placeWallLine(17, 11, 21, 11).placed).toHaveLength(5);
    expect(engine.placeBuilding('stone_wall', 14, 12).ok).toBe(true);
    expect(engine.placeBuilding('stone_wall', 17, 12).ok).toBe(true);
    const gateRes = engine.placeBuilding('gatehouse', 15, 11);
    expect(gateRes.ok).toBe(true);
    const gate = gateRes.building!;

    // West, East, and South walls to seal the fortress completely
    expect(engine.placeWallLine(10, 12, 10, 21).placed).toHaveLength(10);
    expect(engine.placeWallLine(21, 12, 21, 21).placed).toHaveLength(10);
    expect(engine.placeWallLine(11, 21, 20, 21).placed).toHaveLength(10);

    // Close the Gatehouse (emits 'gate_clang')
    expect(engine.toggleGatehouse(gate.id)).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);

    // Spawn an enemy Swordsman, Battering Ram, and Catapult outside the sealed north wall
    const swordsman = engine.spawnEnemyUnit('swordsman', 15, 7);
    const ram = engine.spawnEnemyUnit('battering_ram', 16, 7);
    const catapult = engine.spawnEnemyUnit('catapult', 18, 4);

    // Confirm airtight seal BEFORE siege: Swordsman has ZERO open ground path to The Lord!
    expect(
      findUnitPath(state, swordsman, { x: Math.round(lord.x), y: Math.round(lord.y) }),
    ).toEqual([]);

    const seenAudio = new Set<AudioEventKind>();
    let sawBoulderImpact = false;
    let sawRubbleCollapse = false;
    let sawFireFlame = false;
    let sawBreach = false;
    let sawEnemyInsideCourtyard = false;

    // Step simulation up to 45 simulated seconds
    for (let i = 0; i < 450; i++) {
      engine.step(0.1);

      for (const ev of engine.drainAudioEvents()) {
        seenAudio.add(ev.kind);
      }
      if (state.effects.some((e) => e.kind === 'boulder_impact')) sawBoulderImpact = true;
      if (state.effects.some((e) => e.kind === 'rubble_collapse')) sawRubbleCollapse = true;
      if (state.effects.some((e) => e.kind === 'fire_flame')) sawFireFlame = true;

      if (state.siege.wallsBreached >= 1) {
        sawBreach = true;
      }

      // Check if any enemy has marched INSIDE the northern wall line (y > 12) toward The Lord
      for (const u of state.units) {
        if (u.faction === 'enemy' && u.x >= 11 && u.x <= 20 && u.y > 12.5 && u.y < 21) {
          sawEnemyInsideCourtyard = true;
        }
      }

      if (sawBreach && sawEnemyInsideCourtyard && lord.hp < lordStartHp) {
        break;
      }
    }

    // Verify Siege Engines fired and structurally breached the fortress
    expect(ram.type).toBe('battering_ram');
    expect(catapult.type).toBe('catapult');
    expect(seenAudio.has('ram_thud')).toBe(true);
    expect(seenAudio.has('catapult_launch')).toBe(true);
    expect(seenAudio.has('wall_collapse')).toBe(true);
    expect(sawBoulderImpact).toBe(true);
    expect(sawRubbleCollapse).toBe(true);
    expect(sawFireFlame).toBe(true);
    expect(state.siege.wallsBreached).toBeGreaterThanOrEqual(1);
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'danger' && a.message.includes('fortification has been breached'),
      ),
    ).toBe(true);

    // Verify passable rubble was left behind where fortification collapsed
    expect(state.rubble.length).toBeGreaterThanOrEqual(1);
    for (const r of state.rubble) {
      expect(isTileWalkable(state, r.x, r.y)).toBe(true);
    }

    // Verify Dynamic Breach Re-Pathfinding: enemies swarmed INSIDE through the breach and struck The Lord!
    expect(sawEnemyInsideCourtyard).toBe(true);
    expect(lord.hp).toBeLessThan(lordStartHp);
  });

  it('applies catapult boulder splash damage to nearby defenders, grounds collapsed wall defenders, and protects the Keep from collapsing', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 200;

    // Keep cannot collapse below 50 HP
    const keep = state.buildings.find((b) => b.type === 'keep')!;
    expect(damageBuilding(state, keep, 5000)).toBe(false);
    expect(keep.hp).toBe(50);
    expect(state.buildings.some((b) => b.id === keep.id)).toBe(true);

    // Wall with a garrisoned archer collapses -> archer is grounded and takes 15 fall damage
    const wall = engine.placeBuilding('stone_wall', 10, 10).building!;
    const garrison = spawnUnit(state, 'swordsman', 'player', 10, 10);
    expect(garrison.wallHeight).toBe(1);
    const hpBeforeCollapse = garrison.hp;

    expect(damageBuilding(state, wall, 500)).toBe(true);
    expect(garrison.wallHeight).toBe(0);
    expect(garrison.hp).toBe(hpBeforeCollapse - 15);
    expect(state.rubble.some((r) => r.x === 10 && r.y === 10)).toBe(true);

    // Rebuilding over rubble clears the rubble patch cleanly
    expect(engine.placeBuilding('stone_wall', 10, 10).ok).toBe(true);
    expect(state.rubble.some((r) => r.x === 10 && r.y === 10)).toBe(false);

    // Catapult boulder splash hits nearby unit within 1.5 tiles
    const defenderNear = spawnUnit(state, 'swordsman', 'player', 10, 11);
    const defenderFar = spawnUnit(state, 'swordsman', 'player', 10, 15);
    const nearStartHp = defenderNear.hp;
    const farStartHp = defenderFar.hp;

    const cata = engine.spawnEnemyUnit('catapult', 10, 3);
    expect(cata.type).toBe('catapult');
    stepSeconds(engine, 2.5);

    expect(defenderNear.hp).toBeLessThan(nearStartHp);
    expect(defenderFar.hp).toBe(farStartHp);
  });
});

describe('Phase 5 — Full 5-Wave Victory Progression & Wave Bounties', () => {
  it('awards gold bounties across Waves 1–5 and declares Victory with victory_fanfare after repelling Wave 5', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    // Disable taxes so gold deltas reflect pure wave bounties
    engine.setTaxLevel('no_tax');
    const startGold = state.resources.gold; // 200
    let expectedTotalKilled = 0;
    let expectedBountyTotal = 0;
    const allAudio = new Set<AudioEventKind>();

    for (let waveIdx = 0; waveIdx < SIEGE_WAVES.length; waveIdx++) {
      const def = SIEGE_WAVES[waveIdx];
      expect(state.siege.phase).toBe('prep');
      expect(engine.triggerNextWaveNow()).toBe(true);
      expect(state.siege.currentWave).toBe(def.waveNumber);
      expect(state.siege.phase).toBe('active');

      const waveEnemyCount = def.enemies.reduce((sum, g) => sum + g.count, 0);
      expect(state.siege.enemiesRemaining).toBe(waveEnemyCount);

      // Slay all enemies of this wave cleanly
      for (const u of state.units) {
        if (u.faction === 'enemy') {
          u.hp = 0;
        }
      }
      expectedTotalKilled += waveEnemyCount;
      expectedBountyTotal += def.bountyGold;

      // Step 1 fixed tick (0.05s) so tickCombat cleans up dead enemies and tickWaves resolves wave completion
      engine.step(0.05);
      for (const ev of engine.drainAudioEvents()) {
        allAudio.add(ev.kind);
      }

      if (waveIdx < SIEGE_WAVES.length - 1) {
        expect(state.gameStatus).toBe('playing');
        expect(state.siege.phase).toBe('prep');
        expect(state.siege.countdownSeconds).toBe(SIEGE_WAVES[waveIdx + 1].prepSeconds);
        expect(state.resources.gold).toBe(startGold + expectedBountyTotal);
      }
    }

    expect(state.gameStatus).toBe('victory');
    expect(state.siege.phase).toBe('victory');
    expect(state.siege.enemiesRemaining).toBe(0);
    expect(state.siege.totalEnemiesKilled).toBe(expectedTotalKilled);
    expect(state.resources.gold).toBe(startGold + expectedBountyTotal);
    expect(allAudio.has('war_horn')).toBe(true);
    expect(allAudio.has('gold_clink')).toBe(true);
    expect(allAudio.has('victory_fanfare')).toBe(true);
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'info' && a.message.includes('Victory! Ironkeep stands unbroken!'),
      ),
    ).toBe(true);

    // Simulation clock and victory state remain locked after victory
    const victoryTick = state.tick;
    stepSeconds(engine, 2.0);
    expect(state.tick).toBe(victoryTick);
    expect(state.gameStatus).toBe('victory');
    expect(engine.triggerNextWaveNow()).toBe(false);
  });
});

describe('Phase 5 — Defeat Condition & Clean Reset Loop', () => {
  it('triggers defeat with defeat_toll when The Lord falls in combat and cleanly restores everything via resetGame()', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;

    const lord = state.units.find((u) => u.type === 'lord')!;
    expect(lord.hp).toBe(500);

    // Surround the 2x-buffed Lord with 8 enemy swordsmen so The Lord falls in genuine melee combat
    engine.spawnEnemyUnit('swordsman', lord.x + 1, lord.y);
    engine.spawnEnemyUnit('swordsman', lord.x - 1, lord.y);
    engine.spawnEnemyUnit('swordsman', lord.x, lord.y + 1);
    engine.spawnEnemyUnit('swordsman', lord.x, lord.y - 1);
    engine.spawnEnemyUnit('swordsman', lord.x + 1, lord.y + 1);
    engine.spawnEnemyUnit('swordsman', lord.x - 1, lord.y + 1);
    engine.spawnEnemyUnit('swordsman', lord.x + 1, lord.y - 1);
    engine.spawnEnemyUnit('swordsman', lord.x - 1, lord.y - 1);

    // Also create some rubble and spend gold so we verify resetGame() wipes everything cleanly
    const wall = engine.placeBuilding('stone_wall', 6, 6).building!;
    damageBuilding(state, wall, 500);
    expect(state.rubble.length).toBeGreaterThan(0);

    const seenAudio = new Set<AudioEventKind>();
    for (let i = 0; i < 200; i++) {
      engine.step(0.1);
      for (const ev of engine.drainAudioEvents()) {
        seenAudio.add(ev.kind);
      }
      if (state.gameStatus === 'defeat') {
        break;
      }
    }

    expect(state.gameStatus).toBe('defeat');
    expect(state.siege.phase).toBe('defeat');
    expect(seenAudio.has('sword_clash')).toBe(true);
    expect(seenAudio.has('defeat_toll')).toBe(true);
    expect(
      state.popularity.alerts.some(
        (a) => a.severity === 'danger' && a.message.includes('Our Lord has fallen'),
      ),
    ).toBe(true);
    expect(engine.triggerNextWaveNow()).toBe(false);

    // Clean Reset!
    engine.resetGame(1066);
    const fresh = engine.getState();

    expect(fresh.gameStatus).toBe('playing');
    expect(fresh.tick).toBe(0);
    expect(fresh.timeSeconds).toBe(0);
    expect(fresh.speed).toBe(1);
    expect(fresh.siege.currentWave).toBe(0);
    expect(fresh.siege.totalWaves).toBe(5);
    expect(fresh.siege.phase).toBe('prep');
    expect(fresh.siege.countdownSeconds).toBe(SIEGE_WAVES[0].prepSeconds);
    expect(fresh.siege.wallsBreached).toBe(0);
    expect(fresh.siege.totalEnemiesKilled).toBe(0);
    expect(fresh.rubble).toEqual([]);
    expect(fresh.audioEvents).toEqual([]);
    expect(fresh.resources).toMatchObject({
      wood: 120,
      stone: 40,
      gold: 200,
    });

    const freshLord = fresh.units.find((u) => u.faction === 'player' && u.type === 'lord');
    expect(freshLord).toBeDefined();
    expect(freshLord?.hp).toBe(500);

    // Confirm engine steps cleanly again after reset
    engine.step(0.25);
    expect(fresh.tick).toBe(5);
  });
});

describe('Phase 5 — Simulation Audio Event Bus', () => {
  it('emits build_place, gate_clang, gold_clink, and caps queue length cleanly', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState();

    const gate = engine.placeBuilding('gatehouse', 6, 6).building!;
    expect(gate).toBeDefined();
    engine.toggleGatehouse(gate.id);

    const events1 = engine.drainAudioEvents().map((e) => e.kind);
    expect(events1).toContain('build_place');
    expect(events1).toContain('gate_clang');
    expect(engine.drainAudioEvents()).toEqual([]);

    // Tax collection emits gold_clink
    engine.setTaxLevel('low_tax');
    stepSeconds(engine, 5.1);
    const events2 = engine.drainAudioEvents().map((e) => e.kind);
    expect(events2).toContain('gold_clink');

    // Queue never exceeds 32 events even without draining
    for (let i = 0; i < 45; i++) {
      engine.toggleGatehouse(gate.id);
    }
    expect(state.audioEvents.length).toBeLessThanOrEqual(32);
  });
});
