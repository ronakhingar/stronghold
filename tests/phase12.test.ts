import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_CHAPTERS,
  evaluateCampaignObjectives,
  getCampaignChapter,
} from '../src/sim/campaign';
import { FIXED_DT, GameEngine } from '../src/sim/engine';
import type { SimState } from '../src/sim/types';
import { launchNextWave } from '../src/sim/waves';

describe('Phase 12: Story Campaign Simulation Engine', () => {
  it('defines all 5 CAMPAIGN_CHAPTERS with distinct mapSeed, villainId, briefing, waves, and goal', () => {
    expect(CAMPAIGN_CHAPTERS).toHaveLength(5);

    const seeds = new Set(CAMPAIGN_CHAPTERS.map((c) => c.mapSeed));
    expect(seeds.size).toBe(5);

    const expectedVillains = ['rat', 'rat', 'snake', 'pig', 'wolf'] as const;
    CAMPAIGN_CHAPTERS.forEach((chapter, idx) => {
      expect(chapter.id).toBe(idx + 1);
      expect(chapter.villainId).toBe(expectedVillains[idx]);
      expect(chapter.briefing.longarm.length).toBeGreaterThan(10);
      expect(chapter.briefing.woolsack.length).toBeGreaterThan(10);
      expect(chapter.briefing.villainTaunt.length).toBeGreaterThan(10);
      expect(chapter.briefing.voiceKey).toBe(`voice_taunt_${chapter.villainId}`);
      expect(chapter.waves.length).toBeGreaterThanOrEqual(2);
      expect(chapter.goal.surviveWaves).toBe(true);
    });

    expect(getCampaignChapter(1)?.title).toBe('Gathering the Lost');
    expect(getCampaignChapter(5)?.title).toBe("The Wolf's Citadel");
    expect(getCampaignChapter(99)).toBeNull();
  });

  it('startCampaignChapter(1) initializes Ch 1 (Gathering the Lost — The Rat) with 2 waves, Ch 1 resources, and campaign.active === true', () => {
    const engine = new GameEngine();
    const chapter = engine.startCampaignChapter(1);

    expect(chapter).not.toBeNull();
    expect(chapter?.id).toBe(1);

    const state = engine.getState();
    expect(state.campaign.active).toBe(true);
    expect(state.campaign.chapterId).toBe(1);
    expect(state.campaign.villainId).toBe('rat');
    expect(state.campaign.villainTauntVisible).toBe(false);
    expect(state.siege.totalWaves).toBe(2);
    expect(state.siege.currentWave).toBe(0);
    expect(state.siege.countdownSeconds).toBe(90);
    expect(state.siege.activeWaveTitle).toBe('Rat Scouts');
    expect(state.resources.wood).toBe(100);
    expect(state.resources.stone).toBe(30);
    expect(state.resources.gold).toBe(180);
    expect(state.resources.apples).toBe(16);
    expect(state.resources.bread).toBe(8);
    expect(state.map.seed).toBe(1066);
  });

  it('enforces Ch 1 economic objectives: waits in playing until wood >= 120, food >= 30, and pop >= 10 before declaring victory', () => {
    const engine = new GameEngine();
    engine.startCampaignChapter(1);
    const mutableState = engine.getState() as unknown as SimState;

    // Launch and clear Wave 1
    expect(launchNextWave(mutableState)).toBe(true);
    for (const u of mutableState.units) {
      if (u.faction === 'enemy') {
        u.hp = 0;
        u.state = 'dead';
      }
    }
    engine.step(FIXED_DT);
    expect(mutableState.siege.phase).toBe('prep');
    expect(mutableState.siege.countdownSeconds).toBe(60);

    // Launch and clear Wave 2 while economic goals are still unmet (wood=100 < 120, food=24 < 30, pop=8 < 10)
    expect(launchNextWave(mutableState)).toBe(true);
    for (const u of mutableState.units) {
      if (u.faction === 'enemy') {
        u.hp = 0;
        u.state = 'dead';
      }
    }
    engine.step(FIXED_DT);

    expect(mutableState.campaign.objectiveProgress.wavesMet).toBe(true);
    expect(mutableState.campaign.objectiveProgress.woodMet).toBe(false);
    expect(mutableState.campaign.objectiveProgress.foodMet).toBe(false);
    expect(mutableState.campaign.objectiveProgress.popMet).toBe(false);
    expect(mutableState.campaign.objectiveProgress.allMet).toBe(false);
    expect(mutableState.gameStatus).toBe('playing');

    // Satisfy food and pop, but keep wood < 120: should still remain playing
    mutableState.resources.apples = 30;
    const basePeasant = mutableState.peasants[0];
    mutableState.peasants.push(
      { ...basePeasant, id: mutableState.nextEntityId++ },
      { ...basePeasant, id: mutableState.nextEntityId++ },
    );
    mutableState.population = mutableState.peasants.length;
    mutableState.resources.wood = 119;
    engine.step(FIXED_DT);
    expect(mutableState.gameStatus).toBe('playing');
    expect(evaluateCampaignObjectives(mutableState).woodMet).toBe(false);

    // Now reach wood >= 120 -> immediate victory!
    mutableState.resources.wood = 120;
    engine.step(FIXED_DT);
    expect(mutableState.campaign.objectiveProgress.allMet).toBe(true);
    expect(mutableState.gameStatus).toBe('victory');
    expect(mutableState.siege.phase).toBe('victory');

    const audioKinds = engine.drainAudioEvents().map((e) => e.kind);
    expect(audioKinds).toContain('victory_fanfare');
    expect(audioKinds).toContain('voice_victory');
  });

  it('launchNextWave in a campaign chapter emits voice_taunt_<villainId> and sets villainTauntVisible', () => {
    const engine = new GameEngine();
    engine.startCampaignChapter(3); // The Snake
    engine.drainAudioEvents();

    const launched = engine.triggerNextWaveNow();
    expect(launched).toBe(true);

    const state = engine.getState();
    expect(state.campaign.villainTauntVisible).toBe(true);
    expect(state.campaign.villainTauntText).toBe(CAMPAIGN_CHAPTERS[2].briefing.villainTaunt);

    const audioKinds = engine.drainAudioEvents().map((e) => e.kind);
    expect(audioKinds).toContain('voice_taunt_snake');
    expect(audioKinds).toContain('war_horn');
  });

  it('startSkirmish cleanly switches back to 5-wave Skirmish mode with campaign.active === false', () => {
    const engine = new GameEngine();
    engine.startCampaignChapter(4);
    expect(engine.getState().campaign.active).toBe(true);
    expect(engine.getState().siege.totalWaves).toBe(4);

    engine.startSkirmish(1066);
    const state = engine.getState();
    expect(state.campaign.active).toBe(false);
    expect(state.campaign.chapterId).toBeNull();
    expect(state.campaign.villainId).toBeNull();
    expect(state.siege.totalWaves).toBe(5);
    expect(state.siege.currentWave).toBe(0);
    expect(state.gameStatus).toBe('playing');
  });
});
