import { expect, it } from 'vitest';
import { GameEngine } from '../src/sim/engine';
import type { SimState } from '../src/sim/types';

it.each(['victory', 'defeat'] as const)('stops combat after %s', (status) => {
  const engine = new GameEngine();
  const state = engine.getState() as SimState;
  const lord = state.units.find((unit) => unit.type === 'lord')!;
  const enemy = engine.spawnEnemyUnit('spearman', lord.x + 0.5, lord.y);
  state.gameStatus = status;
  const initialHp = lord.hp;
  const initialPosition = { x: enemy.x, y: enemy.y };

  for (let i = 0; i < 40; i++) engine.step(0.25);

  expect(lord.hp).toBe(initialHp);
  expect({ x: enemy.x, y: enemy.y }).toEqual(initialPosition);
  expect(state.projectiles).toHaveLength(0);
});
