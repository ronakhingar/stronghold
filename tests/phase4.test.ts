import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, computeWallLineCoords } from '../src/sim/buildings';
import {
  UNIT_DEFS,
  getEffectiveAttackRange,
  getUnitElevationBonus,
  spawnUnit,
} from '../src/sim/combat';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import {
  findUnitPath,
  getTileWallHeight,
  isTileElevatedWalkable,
  isTileStairs,
  isTileWalkable,
} from '../src/sim/pathfinding';
import type { BuildingType, SimState, TileCoord } from '../src/sim/types';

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

function findValidSpot(
  engine: GameEngine,
  type: BuildingType,
  near?: TileCoord,
): TileCoord | null {
  const state = engine.getState();
  const { width, height } = state.map;
  const ref = near ?? state.map.keepSite;

  let best: TileCoord | null = null;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (let y = 0; y < height; y++) {
    if (y > 33) continue;
    for (let x = 0; x < width; x++) {
      if (engine.canPlaceBuilding(type, x, y).valid) {
        const dx = x - ref.x;
        const dy = y - ref.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          best = { x, y };
        }
      }
    }
  }

  return best;
}

/**
 * Helper to create a clean flat buildable grass arena for isolated fortification & combat tests.
 */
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

describe('Phase 4 — Castle Core Lord & Drag-Build Stone Walls', () => {
  it('spawns The Lord beside the Keep and starts with Phase 4 weapon supplies', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();

    expect(state.resources.bows).toBe(4);
    expect(state.resources.spears).toBe(4);
    expect(state.resources.swords).toBe(2);

    expect(state.units).toHaveLength(1);
    const lord = state.units[0];
    expect(lord.type).toBe('lord');
    expect(lord.faction).toBe('player');
    expect(lord.hp).toBe(UNIT_DEFS.lord.maxHp);
    expect(lord.wallHeight).toBe(0);
    expect(isTileWalkable(state, Math.round(lord.x), Math.round(lord.y))).toBe(true);
    expect(state.projectiles).toEqual([]);
  });

  it('drag-builds connected L-shaped stone walls with 2 stone/segment and refunds 50% stone on demolish', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;

    // Verify L-shaped line coords are strictly cardinal-connected with zero gaps
    const lCoords = computeWallLineCoords(5, 5, 9, 7);
    expect(lCoords).toHaveLength(7); // 5 horizontal + 2 vertical
    expect(lCoords[0]).toEqual({ x: 5, y: 5 });
    expect(lCoords[lCoords.length - 1]).toEqual({ x: 9, y: 7 });
    for (let i = 1; i < lCoords.length; i++) {
      const manhattan =
        Math.abs(lCoords[i].x - lCoords[i - 1].x) + Math.abs(lCoords[i].y - lCoords[i - 1].y);
      expect(manhattan).toBe(1);
    }

    // Place L-shaped wall line (7 tiles * 2 stone = 14 stone)
    const stoneBefore = state.resources.stone; // 40
    const result = engine.placeWallLine(5, 5, 9, 7);
    expect(result.placed).toHaveLength(7);
    expect(result.skipped).toBe(0);
    expect(state.resources.stone).toBe(stoneBefore - 14);

    for (const wall of result.placed) {
      expect(wall.type).toBe('stone_wall');
      expect(wall.wallHeight).toBe(1);
      expect(getTileWallHeight(state, wall.x, wall.y)).toBe(1);
      expect(isTileElevatedWalkable(state, wall.x, wall.y)).toBe(true);
    }

    // Demolish one wall segment -> refunds 50% of 2 stone (+1 stone)
    const stoneBeforeDemolish = state.resources.stone;
    expect(engine.demolishBuilding(result.placed[0].id)).toBe(true);
    expect(state.resources.stone).toBe(stoneBeforeDemolish + 1);

    // Demolish a Square Tower (cost 16 stone -> refunds 8 stone)
    state.resources.stone = 20;
    const towerRes = engine.placeBuilding('square_tower', 2, 2);
    expect(towerRes.ok).toBe(true);
    expect(state.resources.stone).toBe(4);
    expect(engine.demolishBuilding(towerRes.building!.id)).toBe(true);
    expect(state.resources.stone).toBe(12);

    // Exhaust stone mid-line -> remaining segments are cleanly skipped
    state.resources.stone = 5; // enough for 2 wall segments (4 stone), 1 stone left
    const partial = engine.placeWallLine(2, 10, 6, 10);
    expect(partial.placed).toHaveLength(2);
    expect(partial.skipped).toBe(3);
    expect(state.resources.stone).toBe(1);
  });
});

describe('Phase 4 — Gatehouse Open/Close & Elevation Pathfinding', () => {
  it('dynamically toggles enemy ground passability on Gatehouse while letting friendly troops cross closed battlements via Stone Stairs', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 200;
    state.resources.wood = 200;

    // Build a full map-spanning horizontal wall at y = 8..9 with a 2x2 Gatehouse at x = 10..11, y = 8..9.
    // Left wall spans x = 0..9 at y = 8, right wall spans x = 12..31 at y = 8,
    // plus side cheek walls at (9, 9) and (12, 9) so the Gatehouse is sealed airtight on both rows.
    const leftWall = engine.placeWallLine(0, 8, 9, 8);
    const rightWall = engine.placeWallLine(12, 8, 31, 8);
    expect(leftWall.placed).toHaveLength(10);
    expect(rightWall.placed).toHaveLength(20);
    expect(engine.placeBuilding('stone_wall', 9, 9).ok).toBe(true);
    expect(engine.placeBuilding('stone_wall', 12, 9).ok).toBe(true);

    const gateRes = engine.placeBuilding('gatehouse', 10, 8);
    expect(gateRes.ok).toBe(true);
    const gate = gateRes.building!;
    expect(gate.gateOpen).toBe(true);
    expect(gate.wallHeight).toBe(1);

    // Place Stone Stairs on south side of left wall at (8, 9) so friendly troops can mount the wall
    const stairsRes = engine.placeBuilding('stone_stairs', 8, 9);
    expect(stairsRes.ok).toBe(true);
    expect(isTileStairs(state, 8, 9)).toBe(true);

    // Spawn an enemy north of the wall at (10, 5) trying to reach south of the wall at (10, 12)
    const enemy = engine.spawnEnemyUnit('spearman', 10, 5);

    // 1. Gatehouse OPEN -> peasants and enemy can path right through the open gateway
    expect(isTileWalkable(state, 10, 8)).toBe(true);
    expect(isTileWalkable(state, 11, 9)).toBe(true);
    const openPath = findUnitPath(state, enemy, { x: 10, y: 12 });
    expect(openPath.length).toBeGreaterThan(0);
    expect(openPath[openPath.length - 1]).toEqual({ x: 10, y: 12 });

    // 2. Close the Gatehouse -> enemy and ground peasants are strictly blocked!
    expect(engine.toggleGatehouse(gate.id)).toBe(false);
    expect(gate.gateOpen).toBe(false);
    expect(isTileWalkable(state, 10, 8)).toBe(false);
    expect(isTileWalkable(state, 11, 9)).toBe(false);
    const closedPath = findUnitPath(state, enemy, { x: 10, y: 12 });
    expect(closedPath).toEqual([]);

    // 3. Friendly player archer on ground at (8, 11) climbs stone_stairs (8, 9) -> wall (8, 8)
    //    and crosses right over the CLOSED gatehouse battlements to reach wall (14, 8)!
    const archer = spawnUnit(state, 'archer', 'player', 8, 11);
    const battlementPath = findUnitPath(state, archer, { x: 14, y: 8 });
    expect(battlementPath.length).toBeGreaterThan(0);
    expect(battlementPath[battlementPath.length - 1]).toEqual({ x: 14, y: 8 });
    // Must pass through the stone_stairs at (8, 9) and across the closed gatehouse (x = 10 or 11)
    expect(battlementPath.some((p) => p.x === 8 && p.y === 9)).toBe(true);
    expect(battlementPath.some((p) => (p.x === 10 || p.x === 11) && (p.y === 8 || p.y === 9))).toBe(
      true,
    );

    // 4. Re-open the Gatehouse -> enemy can path through again!
    expect(engine.toggleGatehouse(gate.id)).toBe(true);
    expect(gate.gateOpen).toBe(true);
    const reopenedPath = findUnitPath(state, enemy, { x: 10, y: 12 });
    expect(reopenedPath.length).toBeGreaterThan(0);
  });
});

describe('Phase 4 — Weapon Production Chains (Fletcher, Poleturner, Blacksmith -> Armoury)', () => {
  it('waits when no Armoury exists, then produces bows, spears, and swords end-to-end once Armoury is built', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;
    state.resources.wood = 200;
    state.resources.stone = 100;
    state.resources.gold = 400;
    // Keep rations off so population & food stay stable while workshops run
    engine.setRationLevel('none');
    state.popularity.score = 80;

    const stockpile = state.buildings.find((b) => b.type === 'stockpile')!;
    const fletcherSpot = findValidSpot(engine, 'fletcher', stockpile)!;
    expect(fletcherSpot).not.toBeNull();
    const fletcher = engine.placeBuilding('fletcher', fletcherSpot.x, fletcherSpot.y).building!;
    expect(fletcher).toBeDefined();

    const poleturnerSpot = findValidSpot(engine, 'poleturner', stockpile)!;
    expect(poleturnerSpot).not.toBeNull();
    const poleturner = engine.placeBuilding('poleturner', poleturnerSpot.x, poleturnerSpot.y)
      .building!;
    expect(poleturner).toBeDefined();

    const blacksmithSpot = findValidSpot(engine, 'blacksmith', stockpile)!;
    expect(blacksmithSpot).not.toBeNull();
    const blacksmith = engine.placeBuilding('blacksmith', blacksmithSpot.x, blacksmithSpot.y)
      .building!;
    expect(blacksmith).toBeDefined();

    const bowsBefore = state.resources.bows;
    const spearsBefore = state.resources.spears;
    const swordsBefore = state.resources.swords;
    const woodBeforeNoArmoury = state.resources.wood;
    const stoneBeforeNoArmoury = state.resources.stone;

    // Without an Armoury, workers walk to workshops and wait without consuming wood/stone or producing weapons
    stepSeconds(engine, 8);
    expect(fletcher.workerIds).toHaveLength(1);
    expect(poleturner.workerIds).toHaveLength(1);
    expect(blacksmith.workerIds).toHaveLength(1);
    expect(state.resources.bows).toBe(bowsBefore);
    expect(state.resources.spears).toBe(spearsBefore);
    expect(state.resources.swords).toBe(swordsBefore);
    expect(state.resources.wood).toBe(woodBeforeNoArmoury);
    expect(state.resources.stone).toBe(stoneBeforeNoArmoury);

    // Now build an Armoury near Stockpile -> all 3 weapon chains run to completion!
    const armourySpot = findValidSpot(engine, 'armoury', stockpile)!;
    expect(armourySpot).not.toBeNull();
    expect(engine.placeBuilding('armoury', armourySpot.x, armourySpot.y).ok).toBe(true);

    let sawWoodchips = false;
    let sawForgeSpark = false;
    let sawBlacksmithActive = false;

    for (let i = 0; i < 600; i++) {
      engine.step(0.1);
      if (state.effects.some((e) => e.kind === 'woodchips')) sawWoodchips = true;
      if (state.effects.some((e) => e.kind === 'forge_spark')) sawForgeSpark = true;
      if (blacksmith.active) sawBlacksmithActive = true;

      if (
        state.resources.bows > bowsBefore &&
        state.resources.spears > spearsBefore &&
        state.resources.swords > swordsBefore &&
        sawWoodchips &&
        sawForgeSpark &&
        sawBlacksmithActive
      ) {
        break;
      }
    }

    expect(sawWoodchips).toBe(true);
    expect(sawForgeSpark).toBe(true);
    expect(sawBlacksmithActive).toBe(true);
    expect(state.resources.bows).toBeGreaterThan(bowsBefore);
    expect(state.resources.spears).toBeGreaterThan(spearsBefore);
    expect(state.resources.swords).toBeGreaterThan(swordsBefore);
  });
});

describe('Phase 4 — Barracks Recruitment Validation & Execution', () => {
  it('enforces Barracks presence, idle campfire peasant, gold, and weapon stock, then recruits soldiers cleanly', () => {
    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState() as SimState;

    // 1. Rejects without Barracks
    const noBarracks = engine.recruitUnit('archer');
    expect(noBarracks.ok).toBe(false);
    expect(noBarracks.reason?.toLowerCase()).toContain('barracks');

    // Place Barracks
    const barracksSpot = findValidSpot(engine, 'barracks')!;
    expect(barracksSpot).not.toBeNull();
    expect(engine.placeBuilding('barracks', barracksSpot.x, barracksSpot.y).ok).toBe(true);
    expect(BUILDING_DEFS.barracks.width).toBe(3);

    // 2. Rejects when gold is insufficient
    const savedGold = state.resources.gold;
    state.resources.gold = 5;
    const noGold = engine.recruitUnit('archer');
    expect(noGold.ok).toBe(false);
    expect(noGold.reason?.toLowerCase()).toContain('gold');
    state.resources.gold = savedGold;

    // 3. Rejects when matching weapon is missing
    const savedBows = state.resources.bows;
    state.resources.bows = 0;
    const noBows = engine.recruitUnit('archer');
    expect(noBows.ok).toBe(false);
    expect(noBows.reason?.toLowerCase()).toContain('bows');
    state.resources.bows = savedBows;

    // 4. Rejects when no idle campfire peasant exists
    const savedPeasants = [...state.peasants];
    state.peasants.length = 0;
    state.population = 0;
    const noPeasant = engine.recruitUnit('spearman');
    expect(noPeasant.ok).toBe(false);
    expect(noPeasant.reason?.toLowerCase()).toContain('peasant');
    state.peasants.push(...savedPeasants);
    state.population = state.peasants.length;

    // 5. Succeeds for Archer, Spearman, and Swordsman, consuming 1 idle peasant + gold + weapon each
    const startPop = state.population; // 8
    const startGold = state.resources.gold;
    const startBows = state.resources.bows;
    const startSpears = state.resources.spears;
    const startSwords = state.resources.swords;

    const archerRes = engine.recruitUnit('archer');
    const spearmanRes = engine.recruitUnit('spearman');
    const swordsmanRes = engine.recruitUnit('swordsman');

    expect(archerRes.ok).toBe(true);
    expect(spearmanRes.ok).toBe(true);
    expect(swordsmanRes.ok).toBe(true);

    expect(archerRes.unit?.type).toBe('archer');
    expect(spearmanRes.unit?.type).toBe('spearman');
    expect(swordsmanRes.unit?.type).toBe('swordsman');

    expect(state.population).toBe(startPop - 3);
    expect(state.peasants).toHaveLength(startPop - 3);
    expect(state.resources.gold).toBe(
      startGold -
        UNIT_DEFS.archer.goldCost -
        UNIT_DEFS.spearman.goldCost -
        UNIT_DEFS.swordsman.goldCost,
    );
    expect(state.resources.bows).toBe(startBows - 1);
    expect(state.resources.spears).toBe(startSpears - 1);
    expect(state.resources.swords).toBe(startSwords - 1);

    // 1 Lord + 3 newly recruited soldiers = 4 units total
    expect(state.units).toHaveLength(4);
  });
});

describe('Phase 4 — Wall & Tower Elevation Bonuses (Range & Damage Reduction)', () => {
  it('routes Archer up Stone Stairs onto Stone Wall (+25% range, 0.75x dmg) and Square Tower (+40% range, 0.65x dmg) with real combat verification', () => {
    // Check exact bonus table values
    expect(getUnitElevationBonus(0)).toEqual({ rangeMultiplier: 1.0, incomingDamageMultiplier: 1.0 });
    expect(getUnitElevationBonus(1)).toEqual({
      rangeMultiplier: 1.25,
      incomingDamageMultiplier: 0.75,
    });
    expect(getUnitElevationBonus(2)).toEqual({
      rangeMultiplier: 1.4,
      incomingDamageMultiplier: 0.65,
    });

    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    state.resources.stone = 200;

    // Move The Lord far out of the way so only our test archer fights
    state.units[0].x = 29;
    state.units[0].y = 29;

    // Build wall (6, 10) -> (9, 10) connected directly to a 2x2 Square Tower at (10, 9)..(11, 10)
    expect(engine.placeWallLine(6, 10, 9, 10).placed).toHaveLength(4);
    expect(engine.placeBuilding('square_tower', 10, 9).ok).toBe(true);

    // Spawn player archer on ground at (6, 13)
    const archer = spawnUnit(state, 'archer', 'player', 6, 13);
    expect(archer.wallHeight).toBe(0);
    expect(getEffectiveAttackRange(archer)).toBeCloseTo(7.0, 5);

    // Without stone_stairs, archer CANNOT climb onto the wall or tower
    expect(findUnitPath(state, archer, { x: 7, y: 10 })).toEqual([]);
    expect(findUnitPath(state, archer, { x: 10, y: 10 })).toEqual([]);

    // Place Stone Stairs at (6, 11) adjacent to wall (6, 10)
    expect(engine.placeBuilding('stone_stairs', 6, 11).ok).toBe(true);

    // Command archer onto the Stone Wall at (8, 10)
    engine.selectUnits([archer.id]);
    expect(engine.commandSelectedMove({ x: 8, y: 10 })).toBe(1);
    stepSeconds(engine, 5.0);

    expect(Math.round(archer.x)).toBe(8);
    expect(Math.round(archer.y)).toBe(10);
    expect(archer.wallHeight).toBe(1);
    expect(getEffectiveAttackRange(archer)).toBeCloseTo(8.75, 5);

    // Verify wall range bonus in live combat: spawn enemy archer 8.0 tiles away (beyond ground 7.0, within wall 8.75!)
    const enemyWallTest = engine.spawnEnemyUnit('archer', 8, 2);
    // Prevent enemy from chasing immediately by checking first shot from our wall archer
    const enemyStartHp = enemyWallTest.hp;
    stepSeconds(engine, 2.0);
    expect(enemyWallTest.hp).toBeLessThan(enemyStartHp);
    // Wall archer held position on the wall (did not abandon wall!)
    expect(archer.wallHeight).toBe(1);
    expect(Math.round(archer.x)).toBe(8);
    expect(Math.round(archer.y)).toBe(10);

    // Remove first enemy, then march archer from Stone Wall directly onto Square Tower at (10, 10)
    state.units = state.units.filter((u) => u.id !== enemyWallTest.id);
    state.projectiles.length = 0;

    engine.selectUnits([archer.id]);
    expect(engine.commandSelectedMove({ x: 10, y: 10 })).toBe(1);
    stepSeconds(engine, 3.0);

    expect(Math.round(archer.x)).toBe(10);
    expect(Math.round(archer.y)).toBe(10);
    expect(archer.wallHeight).toBe(2);
    expect(getEffectiveAttackRange(archer)).toBeCloseTo(9.8, 5);

    // Verify tower range bonus in live combat: enemy at 9.0 tiles away (beyond wall 8.75, within tower 9.8!)
    const enemyTowerTest = engine.spawnEnemyUnit('spearman', 10, 1);
    const spearStartHp = enemyTowerTest.hp;
    stepSeconds(engine, 2.0);
    expect(enemyTowerTest.hp).toBeLessThan(spearStartHp);
    expect(archer.wallHeight).toBe(2);

    // Verify exact incoming damage multipliers in actual combat (ground 1.0x vs wall 0.75x vs tower 0.65x)
    const dmgEngine = new GameEngine(makeFlatGrassMap(32, 32));
    const dmgState = dmgEngine.getState() as SimState;
    dmgState.resources.stone = 200;
    // Keep the Lord alive: the siege director ends the game when he is absent.
    dmgState.units = dmgState.units.filter((unit) => unit.type === 'lord');

    expect(dmgEngine.placeBuilding('stone_wall', 10, 10).ok).toBe(true);
    expect(dmgEngine.placeBuilding('square_tower', 18, 10).ok).toBe(true);

    const groundTarget = spawnUnit(dmgState, 'swordsman', 'player', 4, 10);
    const wallTarget = spawnUnit(dmgState, 'swordsman', 'player', 10, 10);
    const towerTarget = spawnUnit(dmgState, 'swordsman', 'player', 18, 10);
    expect(groundTarget.wallHeight).toBe(0);
    expect(wallTarget.wallHeight).toBe(1);
    expect(towerTarget.wallHeight).toBe(2);

    // Launch identical 20-damage arrows at all 3 targets to compare exact damage taken
    const targets = [groundTarget, wallTarget, towerTarget];
    for (const t of targets) {
      dmgState.projectiles.push({
        id: dmgState.nextEntityId++,
        kind: 'arrow',
        faction: 'enemy',
        sourceUnitId: 999,
        targetUnitId: t.id,
        targetBuildingId: null,
        startX: t.x,
        startY: t.y - 5,
        startZ: 0.35,
        targetX: t.x,
        targetY: t.y,
        targetZ: t.wallHeight * 0.85 + 0.25,
        x: t.x,
        y: t.y - 5,
        z: 0.35,
        progress: 0,
        duration: 0.25,
        arcHeight: 1.8,
        damage: 20,
      });
    }

    stepSeconds(dmgEngine, 0.5);

    expect(groundTarget.maxHp - groundTarget.hp).toBe(20); // 1.00x
    expect(wallTarget.maxHp - wallTarget.hp).toBe(15); // 0.75x
    expect(towerTarget.maxHp - towerTarget.hp).toBe(13); // 0.65x

    // Walk archer back down from Square Tower -> Wall -> Stone Stairs -> Ground
    state.units = state.units.filter((u) => u.faction === 'player');
    engine.selectUnits([archer.id]);
    expect(engine.commandSelectedMove({ x: 6, y: 13 })).toBe(1);
    stepSeconds(engine, 6.0);
    expect(Math.round(archer.x)).toBe(6);
    expect(Math.round(archer.y)).toBe(13);
    expect(archer.wallHeight).toBe(0);
  });
});

describe('Phase 4 — Live Headless Combat (Ranged Parabolic Arrows & Melee Skirmishes)', () => {
  it('fires parabolic arrow projectiles that arc cleanly and defeat enemy units with cleanup', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;
    // Keep the Lord alive while exercising the separate archer skirmish.
    state.units = state.units.filter((unit) => unit.type === 'lord');

    const archer1 = spawnUnit(state, 'archer', 'player', 10, 10);
    const archer2 = spawnUnit(state, 'archer', 'player', 10, 11);
    const enemy = engine.spawnEnemyUnit('spearman', 16, 10);

    engine.selectUnits([archer1.id, archer2.id]);
    expect(engine.commandSelectedAttack(enemy.id)).toBe(2);

    let sawParabolicArc = false;
    let sawHitSpark = false;
    let sawArrowStick = false;

    for (let i = 0; i < 160; i++) {
      engine.step(0.05);
      for (const proj of state.projectiles) {
        if (proj.kind === 'arrow' && proj.progress > 0.1 && proj.progress < 0.9 && proj.z > 1.0) {
          sawParabolicArc = true;
        }
      }
      if (state.effects.some((e) => e.kind === 'hit_spark')) sawHitSpark = true;
      if (state.effects.some((e) => e.kind === 'arrow_stick')) sawArrowStick = true;

      if (!state.units.some((u) => u.id === enemy.id)) {
        break;
      }
    }

    expect(sawParabolicArc).toBe(true);
    expect(sawHitSpark).toBe(true);
    expect(sawArrowStick).toBe(true);
    // Dead enemy unit was cleanly removed from state.units
    expect(state.units.some((u) => u.id === enemy.id)).toBe(false);
    expect(state.units.filter((u) => u.faction === 'player').length).toBeGreaterThanOrEqual(1);
  });

  it('resolves melee combat for Spearmen, Swordsmen, and The Lord and cleans up fallen units', () => {
    const engine = new GameEngine(makeFlatGrassMap(32, 32));
    const state = engine.getState() as SimState;

    const lord = state.units.find((u) => u.type === 'lord')!;
    lord.x = 12;
    lord.y = 12;
    const swordsman = spawnUnit(state, 'swordsman', 'player', 12, 13);
    const spearman = spawnUnit(state, 'spearman', 'player', 12, 11);

    const enemy1 = engine.spawnEnemyUnit('spearman', 15, 12);
    const enemy2 = engine.spawnEnemyUnit('swordsman', 15, 13);

    stepSeconds(engine, 12);

    // Player's Lord + Swordsman + Spearman defeat both enemy melee units
    expect(state.units.some((u) => u.id === enemy1.id)).toBe(false);
    expect(state.units.some((u) => u.id === enemy2.id)).toBe(false);
    expect(state.units.some((u) => u.id === lord.id)).toBe(true);
    expect(swordsman.hp + spearman.hp + lord.hp).toBeGreaterThan(0);

    // Verify no dead units linger in state.units
    for (const u of state.units) {
      expect(u.hp).toBeGreaterThan(0);
      expect(u.state).not.toBe('dead');
    }
  });
});
