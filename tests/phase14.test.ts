import { describe, expect, it } from 'vitest';
import { spawnUnit, UNIT_DEFS } from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import {
  generateValleyMap,
  PLAYABLE_MAP_HEIGHT,
  PLAYABLE_MAP_WIDTH,
} from '../src/sim/map';
import { findUnitPath, isTileWalkable } from '../src/sim/pathfinding';
import type { SimState } from '../src/sim/types';
import {
  ADVANCED_SIEGE_WAVES,
  findWaveSpawnTile,
  getActiveWaveDefs,
} from '../src/sim/waves';

describe('Phase 14: 80x80 Grand Valley, Spike Traps, Fire Braziers & Concentric Fortress', () => {
  it('generates an 80x80 Grand Valley map with keepSite (40, 40) and outer-edge wave spawns', () => {
    expect(PLAYABLE_MAP_WIDTH).toBe(80);
    expect(PLAYABLE_MAP_HEIGHT).toBe(80);

    const map = generateValleyMap(PLAYABLE_MAP_WIDTH, PLAYABLE_MAP_HEIGHT, 1066);
    expect(map.width).toBe(80);
    expect(map.height).toBe(80);
    expect(map.tiles).toHaveLength(6400);
    expect(map.keepSite).toEqual({ x: 40, y: 40 });

    const engine = new GameEngine(map);
    const state = engine.getState();
    const northSpawn = findWaveSpawnTile(state, 'north', 0);
    const westSpawn = findWaveSpawnTile(state, 'west', 0);
    const eastSpawn = findWaveSpawnTile(state, 'east', 0);

    expect(northSpawn.y).toBeLessThanOrEqual(8);
    expect(westSpawn.x).toBeLessThanOrEqual(8);
    expect(eastSpawn.x).toBeGreaterThanOrEqual(70);
  });

  it('brazier ignites nearby Archers arrows with +5 damage (+10 vs siege engines) and fire_flame VFX', () => {
    const map = generateValleyMap(48, 48, 1066);
    const engine = new GameEngine(map);
    const state = engine.getState() as SimState;

    const placeBrazier = engine.placeBuilding('brazier', 20, 20);
    expect(placeBrazier.ok).toBe(true);

    // Archer within 3.5 tiles of brazier (center 20.5, 20.5)
    const archer = spawnUnit(state, 'archer', 'player', 21, 21);
    const spearman = engine.spawnEnemyUnit('spearman', 24, 21);
    const initialSpearmanHp = spearman.hp;

    // Step 1 tick to fire arrow
    engine.step(0.05);
    expect(state.projectiles.length).toBeGreaterThanOrEqual(1);
    const arrow = state.projectiles[0];
    expect(arrow.isFlaming).toBe(true);
    expect(arrow.damage).toBe(UNIT_DEFS.archer.attackDamage + 5);

    // Step until arrow impacts (duration ~0.22s, fire_flame maxAge 0.7s)
    for (let i = 0; i < 6; i++) {
      engine.step(0.05);
    }
    expect(spearman.hp).toBe(initialSpearmanHp - (UNIT_DEFS.archer.attackDamage + 5));
    expect(state.effects.some((e) => e.kind === 'fire_flame')).toBe(true);

    // Now test vs siege engine (+10 bonus damage)
    archer.attackTimer = 0;
    spearman.hp = 0;
    spearman.state = 'dead';
    const ram = engine.spawnEnemyUnit('battering_ram', 25, 21);
    const initialRamHp = ram.hp;

    engine.step(0.05);
    const siegeArrow = state.projectiles.find((p) => p.targetUnitId === ram.id);
    expect(siegeArrow).toBeDefined();
    expect(siegeArrow?.isFlaming).toBe(true);
    expect(siegeArrow?.damage).toBe(UNIT_DEFS.archer.attackDamage + 10);

    for (let i = 0; i < 20; i++) {
      engine.step(0.05);
    }
    expect(ram.hp).toBeLessThanOrEqual(initialRamHp - (UNIT_DEFS.archer.attackDamage + 10));
  });

  it('kill_pit allows friendly units safely, deals 45 damage to enemies, and cleans up after 3 charges', () => {
    const map = generateValleyMap(48, 48, 1066);
    const engine = new GameEngine(map);
    const state = engine.getState() as SimState;

    const placeTrap = engine.placeBuilding('kill_pit', 20, 20);
    expect(placeTrap.ok).toBe(true);
    const trap = placeTrap.building!;
    expect(trap.trapCharges).toBe(3);

    // Walkable for both friendly and enemy units
    expect(isTileWalkable(state, 20, 20)).toBe(true);

    // Friendly unit standing on kill_pit takes 0 damage and consumes 0 charges
    const friendly = spawnUnit(state, 'spearman', 'player', 20, 20);
    const path = findUnitPath(state, friendly, { x: 20, y: 20 });
    expect(path).toBeDefined();
    engine.step(0.1);
    expect(friendly.hp).toBe(UNIT_DEFS.spearman.maxHp);
    expect(trap.trapCharges).toBe(3);

    // Move friendly unit away so melee combat doesn't interfere with trap damage assertion
    friendly.x = 10;
    friendly.y = 10;

    // Enemy 1 steps on kill_pit -> takes 45 damage, trapCharges 3 -> 2
    const enemy1 = engine.spawnEnemyUnit('swordsman', 20, 20);
    const enemy1StartHp = enemy1.hp;
    engine.step(0.05);
    expect(enemy1.hp).toBe(enemy1StartHp - 45);
    expect(trap.trapCharges).toBe(2);

    // Enemy 2 steps on kill_pit -> trapCharges 2 -> 1
    const enemy2 = engine.spawnEnemyUnit('swordsman', 20, 20);
    engine.step(0.05);
    expect(enemy2.hp).toBe(UNIT_DEFS.swordsman.maxHp - 45);
    expect(trap.trapCharges).toBe(1);

    // Enemy 3 steps on kill_pit -> trapCharges 1 -> 0, trap removed cleanly
    const enemy3 = engine.spawnEnemyUnit('swordsman', 20, 20);
    engine.step(0.05);
    expect(enemy3.hp).toBe(UNIT_DEFS.swordsman.maxHp - 45);
    expect(state.buildings.some((b) => b.id === trap.id)).toBe(false);
  });

  it('startSiegeDefense builds an 80x80 double-ring concentric fortress with ADVANCED_SIEGE_WAVES', () => {
    const engine = new GameEngine();
    engine.startSiegeDefense(1066);
    const state = engine.getState();

    expect(state.map.width).toBe(80);
    expect(state.map.height).toBe(80);
    expect(state.map.keepSite).toEqual({ x: 40, y: 40 });
    expect(state.siege.siegeDefenseMode).toBe(true);
    expect(getActiveWaveDefs(state)).toBe(ADVANCED_SIEGE_WAVES);

    const countByType = (type: string) =>
      state.buildings.filter((b) => b.type === type).length;

    expect(countByType('great_tower')).toBeGreaterThanOrEqual(1);
    expect(countByType('square_tower')).toBeGreaterThanOrEqual(3);
    expect(countByType('gatehouse')).toBeGreaterThanOrEqual(2);
    expect(countByType('stone_wall')).toBeGreaterThanOrEqual(50);
    expect(countByType('brazier')).toBeGreaterThanOrEqual(3);
    expect(countByType('kill_pit')).toBeGreaterThanOrEqual(4);

    // 20 garrisoned troops + The Lord = 21 player units
    const playerUnits = state.units.filter((u) => u.faction === 'player');
    expect(playerUnits.length).toBeGreaterThanOrEqual(21);
    expect(playerUnits.some((u) => u.type === 'lord')).toBe(true);
  });
});
