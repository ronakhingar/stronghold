import { describe, expect, it } from 'vitest';
import { setGatehouseAutoMode, toggleGatehouse } from '../src/sim/buildings';
import {
  GATE_AUTO_CLOSE_RADIUS,
  GATE_AUTO_OPEN_RADIUS,
  tickGatehouseProximity,
} from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import { findUnitPath, isTileWalkable } from '../src/sim/pathfinding';
import type { Building, SimState } from '../src/sim/types';

function makeFlatGrassMap(width = 36, height = 36) {
  const map = generateValleyMap(width, height, 1066);
  for (const tile of map.tiles) {
    tile.terrain = 'grass';
    tile.elevation = 1;
    tile.wood = 0;
    tile.stone = 0;
    tile.passable = true;
    tile.buildable = true;
  }
  map.keepSite = { x: 18, y: 24 };
  return map;
}

/**
 * Builds a full map-spanning horizontal wall at y = 14 with an open 2x2 Gatehouse
 * at (16..17, 14..15) sealed airtight on both flanks by cheek walls.
 * Gatehouse proximity center is (16 + 2/2, 14 + 2/2) = (17, 15).
 */
function buildWalledGatehouseArena(): {
  engine: GameEngine;
  state: SimState;
  gate: Building;
  gateCenter: { x: number; y: number };
} {
  const engine = new GameEngine(makeFlatGrassMap(36, 36));
  const state = engine.getState() as SimState;
  state.resources.stone = 300;
  state.resources.wood = 200;

  // Move The Lord well behind the wall so combat aggro never interferes with proximity geometry
  const lord = state.units.find((u) => u.type === 'lord')!;
  lord.x = 18;
  lord.y = 30;

  expect(engine.placeWallLine(0, 14, 15, 14).placed).toHaveLength(16);
  expect(engine.placeWallLine(18, 14, 35, 14).placed).toHaveLength(18);
  expect(engine.placeBuilding('stone_wall', 15, 15).ok).toBe(true);
  expect(engine.placeBuilding('stone_wall', 18, 15).ok).toBe(true);

  const gateRes = engine.placeBuilding('gatehouse', 16, 14, 'ew');
  expect(gateRes.ok).toBe(true);
  const gate = gateRes.building!;
  expect(gate.gateOpen).toBe(true);
  expect(gate.gateManualLock).toBeFalsy();
  expect(gate.gateAutoClosed).toBeFalsy();

  // Clear placement audio & dust effects so assertions inspect only gatehouse transitions
  engine.drainAudioEvents();
  state.effects.length = 0;

  return {
    engine,
    state,
    gate,
    gateCenter: { x: gate.x + gate.width / 2, y: gate.y + gate.height / 2 },
  };
}

describe('Phase 8 — Authentic Stronghold Automatic Gatehouse Proximity Control', () => {
  it('exports authentic Stronghold proximity radii with hysteresis band (7.5 close, 9.5 open)', () => {
    expect(GATE_AUTO_CLOSE_RADIUS).toBe(7.5);
    expect(GATE_AUTO_OPEN_RADIUS).toBe(9.5);
    expect(GATE_AUTO_OPEN_RADIUS).toBeGreaterThan(GATE_AUTO_CLOSE_RADIUS);
  });

  it('automatically slams an open Gatehouse shut when an enemy approaches within <= 7.5 tiles, emitting audio, VFX, Scribe alert, and blocking ground pathing', () => {
    const { engine, state, gate, gateCenter } = buildWalledGatehouseArena();

    // Place an enemy at distance 7.0 tiles north of gateCenter (17, 15) -> (17, 8)
    const enemy = engine.spawnEnemyUnit('spearman', gateCenter.x, gateCenter.y - 7.0);

    // Before stepping, the open gatehouse allows enemy ground pathing right through it
    const pathBefore = findUnitPath(state, enemy, { x: 17, y: 20 });
    expect(pathBefore.length).toBeGreaterThan(0);
    enemy.path = pathBefore;
    enemy.pathIndex = 0;

    // Step one simulation tick -> tickCombat invokes tickGatehouseProximity
    engine.step(0.05);

    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);
    expect(gate.gateManualLock).toBeFalsy();

    // Emitted gate_clang audio & gate_dust visual effect & Scribe warn alert
    const audioKinds = engine.drainAudioEvents().map((e) => e.kind);
    expect(audioKinds).toContain('gate_clang');
    expect(state.effects.some((fx) => fx.kind === 'gate_dust')).toBe(true);
    expect(
      state.popularity.alerts.some(
        (a) =>
          a.severity === 'warn' &&
          a.message === 'Closing the gatehouse — enemies are near, My Lord!',
      ),
    ).toBe(true);

    // Enemy ground pathing across the sealed wall & gatehouse is now strictly blocked
    expect(isTileWalkable(state, 16, 14)).toBe(false);
    expect(isTileWalkable(state, 17, 15)).toBe(false);
    expect(findUnitPath(state, enemy, { x: 17, y: 20 })).toEqual([]);
  });

  it('smoothly raises an auto-closed Gatehouse back open once the enemy retreats beyond 9.5 tiles or is defeated', () => {
    const { engine, state, gate, gateCenter } = buildWalledGatehouseArena();

    // 1. Enemy enters close radius (distance 6.0 <= 7.5) -> slams shut
    const enemy = engine.spawnEnemyUnit('swordsman', gateCenter.x, gateCenter.y - 6.0);
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);

    engine.drainAudioEvents();
    state.effects.length = 0;

    // 2. Enemy retreats beyond 9.5 tiles (distance 10.5 > 9.5) -> gate raises back open!
    enemy.x = gateCenter.x;
    enemy.y = gateCenter.y - 10.5;
    tickGatehouseProximity(state);

    expect(gate.gateOpen).toBe(true);
    expect(gate.gateAutoClosed).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);
    expect(state.effects.some((fx) => fx.kind === 'gate_dust')).toBe(true);
    expect(findUnitPath(state, enemy, { x: 17, y: 20 }).length).toBeGreaterThan(0);

    // 3. Enemy closes in again (distance 5.0 <= 7.5) -> slams shut again
    enemy.x = gateCenter.x;
    enemy.y = gateCenter.y - 5.0;
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);

    engine.drainAudioEvents();
    state.effects.length = 0;

    // 4. Enemy is defeated (hp = 0 / removed) -> gate raises back open automatically!
    enemy.hp = 0;
    enemy.state = 'dead';
    engine.step(0.05);

    expect(gate.gateOpen).toBe(true);
    expect(gate.gateAutoClosed).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);
    expect(state.effects.some((fx) => fx.kind === 'gate_dust')).toBe(true);
  });

  it('enforces hysteresis so an enemy sitting at 8.5 tiles (between 7.5 and 9.5) does not cause chattering', () => {
    const { engine, state, gate, gateCenter } = buildWalledGatehouseArena();

    // Enemy starts at 8.5 tiles (outside 7.5 close radius) -> open gate stays open
    const enemy = engine.spawnEnemyUnit('spearman', gateCenter.x, gateCenter.y - 8.5);
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(true);
    expect(gate.gateAutoClosed).toBeFalsy();
    expect(engine.drainAudioEvents()).toEqual([]);

    // Enemy steps inside 7.5 tiles (7.5 exact boundary) -> gate slams closed
    enemy.y = gateCenter.y - 7.5;
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);

    // Enemy steps back into the 8.5-tile hysteresis band (between 7.5 and 9.5) -> gate MUST stay closed!
    enemy.y = gateCenter.y - 8.5;
    for (let i = 0; i < 10; i++) {
      tickGatehouseProximity(state);
    }
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);
    expect(engine.drainAudioEvents()).toEqual([]);

    // Even at exactly 9.5 tiles (boundary of > 9.5), gate remains closed without chattering
    enemy.y = gateCenter.y - 9.5;
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);
    expect(engine.drainAudioEvents()).toEqual([]);

    // Stepping just past 9.5 tiles (9.6) cleanly opens the gate once
    enemy.y = gateCenter.y - 9.6;
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(true);
    expect(gate.gateAutoClosed).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);
  });

  it('strictly respects manual toggleGatehouse override and re-enables proximity automation via setGatehouseAutoMode', () => {
    const { engine, state, gate, gateCenter } = buildWalledGatehouseArena();

    // 1. Manual close via toggleGatehouse sets gateManualLock = true and emits gate_clang + gate_dust
    expect(toggleGatehouse(state, gate.id)).toBe(false);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateManualLock).toBe(true);
    expect(gate.gateAutoClosed).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);
    expect(state.effects.some((fx) => fx.kind === 'gate_dust')).toBe(true);

    // With zero enemies on the map, manually closed gate MUST remain closed across ticks
    engine.step(0.25);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateManualLock).toBe(true);

    // 2. Manual open via toggleGatehouse keeps gate open even when an enemy is right next to it
    state.effects.length = 0;
    expect(toggleGatehouse(state, gate.id)).toBe(true);
    expect(gate.gateOpen).toBe(true);
    expect(gate.gateManualLock).toBe(true);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);
    expect(state.effects.some((fx) => fx.kind === 'gate_dust')).toBe(true);

    const enemy = engine.spawnEnemyUnit('spearman', gateCenter.x, gateCenter.y - 4.0);
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(true);
    expect(gate.gateManualLock).toBe(true);
    expect(engine.drainAudioEvents()).toEqual([]);

    // 3. Re-enable automatic proximity mode via setGatehouseAutoMode -> enemy at 4.0 tiles immediately slams gate!
    expect(setGatehouseAutoMode(state, gate.id)).toBe(true);
    expect(gate.gateManualLock).toBe(false);

    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(false);
    expect(gate.gateAutoClosed).toBe(true);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);

    // 4. Once enemy retreats beyond 9.5 tiles, re-automated gate raises open again
    enemy.y = gateCenter.y - 12.0;
    tickGatehouseProximity(state);
    expect(gate.gateOpen).toBe(true);
    expect(gate.gateAutoClosed).toBe(false);
    expect(engine.drainAudioEvents().some((e) => e.kind === 'gate_clang')).toBe(true);

    // 5. setGatehouseAutoMode returns false for non-existent or non-gatehouse IDs
    const keep = state.buildings.find((b) => b.type === 'keep')!;
    expect(setGatehouseAutoMode(state, keep.id)).toBe(false);
    expect(setGatehouseAutoMode(state, 999999)).toBe(false);
  });
});
