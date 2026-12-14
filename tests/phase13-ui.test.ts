import { describe, expect, it } from 'vitest';
import { GameEngine } from '../src/sim/engine';
import { UNIT_LABELS } from '../src/ui/scribeHud';

describe('Phase 13 Castle Siege Warfare & Expanded Barracks UI', () => {
  it('engine.startSiegeDefense() builds a complete fortified castle with garrisoned walls and courtyard troops', () => {
    const engine = new GameEngine();
    engine.startSiegeDefense(1066);
    const state = engine.getState();

    const countByType = (type: string): number =>
      state.buildings.filter((b) => b.type === type).length;

    expect(countByType('great_tower')).toBeGreaterThanOrEqual(1);
    expect(countByType('square_tower')).toBeGreaterThanOrEqual(1);
    expect(countByType('gatehouse')).toBeGreaterThanOrEqual(2);
    expect(countByType('stone_wall')).toBeGreaterThanOrEqual(10);
    expect(countByType('stone_stairs')).toBeGreaterThanOrEqual(1);
    expect(countByType('barracks')).toBeGreaterThanOrEqual(1);
    expect(countByType('armoury')).toBeGreaterThanOrEqual(1);

    expect(state.resources.wood).toBe(260);
    expect(state.resources.stone).toBe(240);
    expect(state.resources.gold).toBe(450);
    expect(state.resources.bows).toBe(10);
    expect(state.resources.crossbows).toBe(8);
    expect(state.resources.spears).toBe(8);
    expect(state.resources.pikes).toBe(6);
    expect(state.resources.swords).toBe(6);
    expect(state.resources.maces).toBe(6);

    const playerTroops = state.units.filter(
      (u) => u.faction === 'player' && u.type !== 'lord',
    );
    expect(playerTroops.length).toBeGreaterThanOrEqual(12);

    const elevatedTroops = playerTroops.filter((u) => u.wallHeight >= 1);
    expect(elevatedTroops.length).toBeGreaterThanOrEqual(7);

    expect(playerTroops.some((u) => u.type === 'archer')).toBe(true);
    expect(playerTroops.some((u) => u.type === 'crossbowman')).toBe(true);
    expect(playerTroops.some((u) => u.type === 'pikeman')).toBe(true);
    expect(playerTroops.some((u) => u.type === 'maceman')).toBe(true);
    expect(playerTroops.some((u) => u.type === 'swordsman')).toBe(true);

    expect(state.siege.countdownSeconds).toBe(25);
    expect(state.popularity.lastAlert).toBe(
      'Castle Siege Defense! Man the walls and repel all 5 siege waves!',
    );
  });

  it('recruits Crossbowman, Maceman, and Pikeman cleanly from the Siege Defense Barracks', () => {
    const engine = new GameEngine();
    engine.startSiegeDefense(1066);

    const xbowRes = engine.recruitUnit('crossbowman');
    expect(xbowRes.ok).toBe(true);
    expect(xbowRes.unit?.type).toBe('crossbowman');

    const maceRes = engine.recruitUnit('maceman');
    expect(maceRes.ok).toBe(true);
    expect(maceRes.unit?.type).toBe('maceman');

    const pikeRes = engine.recruitUnit('pikeman');
    expect(pikeRes.ok).toBe(true);
    expect(pikeRes.unit?.type).toBe('pikeman');
  });

  it('exports UNIT_LABELS for all unit types including Crossbowman, Maceman, and Pikeman', () => {
    expect(UNIT_LABELS.crossbowman).toBe('Crossbowman');
    expect(UNIT_LABELS.maceman).toBe('Maceman');
    expect(UNIT_LABELS.pikeman).toBe('Pikeman');
    expect(UNIT_LABELS.archer).toBe('Archer');
    expect(UNIT_LABELS.spearman).toBe('Spearman');
    expect(UNIT_LABELS.swordsman).toBe('Swordsman');
  });
});
