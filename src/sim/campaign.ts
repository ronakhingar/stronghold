import { pushScribeAlert } from './popularity';
import type {
  CampaignChapter,
  CampaignObjectiveProgress,
  CampaignState,
  SimState,
} from './types';
import { emitAudioEvent } from './waves';

/**
 * 5 escalating Story Campaign Chapters inspired by Stronghold (2001).
 */
export const CAMPAIGN_CHAPTERS: readonly CampaignChapter[] = [
  {
    id: 1,
    act: 'Act I',
    title: 'Gathering the Lost',
    subtitle: 'Rebuild the outpost and rally scattered villagers against The Rat.',
    villainId: 'rat',
    villainName: 'The Rat',
    villainTitle: 'Duc de Puce',
    mapSeed: 1066,
    startingResources: {
      wood: 100,
      stone: 30,
      gold: 180,
      apples: 16,
      bread: 8,
      meat: 0,
      bows: 4,
      spears: 4,
      swords: 2,
    },
    waves: [
      {
        waveNumber: 1,
        title: 'Rat Scouts',
        announceText: "Wave 1: The Rat's scouts prowl from the western woods, My Lord!",
        prepSeconds: 90,
        bountyGold: 40,
        enemies: [{ type: 'spearman', count: 2, spawnSide: 'west' }],
      },
      {
        waveNumber: 2,
        title: 'Puce Foragers',
        announceText: "Wave 2: More of Duc de Puce's spearmen and bowmen approach!",
        prepSeconds: 60,
        bountyGold: 60,
        enemies: [
          { type: 'spearman', count: 3, spawnSide: 'west' },
          { type: 'archer', count: 2, spawnSide: 'north' },
        ],
      },
    ],
    goal: {
      minWood: 120,
      minFood: 30,
      minPop: 10,
      surviveWaves: true,
    },
    briefing: {
      longarm:
        'My Lord, the northern shires lie in chaos. Gather timber, fill the granary, and rally ten souls to our banner before Duc de Puce’s scouts overwhelm this outpost.',
      woolsack:
        'Build woodcutters and apple orchards straightaway, Sire! A hovel will bring new peasants to the campfire once our popularity holds steady.',
      villainTaunt:
        'Hmph! Another upstart noble playing at castles? My scouts will scatter your peasants like chaff!',
      voiceKey: 'voice_taunt_rat',
    },
    victoryText:
      'The outpost stands firm! Word of your leadership spreads across the borderlands.',
  },
  {
    id: 2,
    act: 'Act I',
    title: "The Rat's Tantrum",
    subtitle: 'Hold the valley pass as Duc de Puce sends his garrison in earnest.',
    villainId: 'rat',
    villainName: 'The Rat',
    villainTitle: 'Duc de Puce',
    mapSeed: 1088,
    startingResources: {
      wood: 140,
      stone: 60,
      gold: 220,
      apples: 24,
      bread: 12,
      meat: 0,
      bows: 6,
      spears: 4,
      swords: 2,
    },
    waves: [
      {
        waveNumber: 1,
        title: 'Skirmish Line',
        announceText: 'Wave 1: Spearmen advance from the west flank!',
        prepSeconds: 75,
        bountyGold: 50,
        enemies: [
          { type: 'spearman', count: 4, spawnSide: 'west' },
          { type: 'archer', count: 2, spawnSide: 'north' },
        ],
      },
      {
        waveNumber: 2,
        title: 'Pincer Probe',
        announceText: 'Wave 2: Archers and spearmen strike from north and east!',
        prepSeconds: 75,
        bountyGold: 75,
        enemies: [
          { type: 'spearman', count: 4, spawnSide: 'north' },
          { type: 'archer', count: 4, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 3,
        title: "Duc de Puce's Fury",
        announceText: 'Wave 3: The Rat throws his entire border company at Ironkeep!',
        prepSeconds: 75,
        bountyGold: 110,
        enemies: [
          { type: 'spearman', count: 5, spawnSide: 'west' },
          { type: 'archer', count: 5, spawnSide: 'north' },
        ],
      },
    ],
    goal: {
      minPop: 12,
      surviveWaves: true,
    },
    briefing: {
      longarm:
        'The Rat is furious at his earlier defeat. He has mustered companies of spearmen and bowmen to crush us before our walls are raised.',
      woolsack:
        'Expand the settlement to twelve souls, My Lord, and keep our archers atop stone walls or towers for extra range!',
      villainTaunt:
        'You dare embarrass me?! I shall bury your little keep beneath a hail of arrows!',
      voiceKey: 'voice_taunt_rat',
    },
    victoryText:
      "The Rat's vanguard flees in disarray! The western marches are yours.",
  },
  {
    id: 3,
    act: 'Act II',
    title: "The Snake's Coffers",
    subtitle: 'Win the hearts of the people while fending off Duc Beauregard’s ambushes.',
    villainId: 'snake',
    villainName: 'The Snake',
    villainTitle: 'Duc Beauregard',
    mapSeed: 1120,
    startingResources: {
      wood: 140,
      stone: 70,
      gold: 260,
      apples: 24,
      bread: 16,
      meat: 6,
      bows: 6,
      spears: 6,
      swords: 3,
    },
    waves: [
      {
        waveNumber: 1,
        title: 'Shadow Raiders',
        announceText: "Wave 1: The Snake's raiders strike swiftly from the east!",
        prepSeconds: 75,
        bountyGold: 60,
        enemies: [
          { type: 'archer', count: 4, spawnSide: 'east' },
          { type: 'spearman', count: 3, spawnSide: 'north' },
        ],
      },
      {
        waveNumber: 2,
        title: 'Mercenary Flank',
        announceText: 'Wave 2: Hired blades and bowmen close in from the west!',
        prepSeconds: 75,
        bountyGold: 80,
        enemies: [
          { type: 'swordsman', count: 2, spawnSide: 'west' },
          { type: 'archer', count: 4, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 3,
        title: 'Serpent Coils',
        announceText: 'Wave 3: Beauregard sends flanking columns from three sides!',
        prepSeconds: 75,
        bountyGold: 100,
        enemies: [
          { type: 'spearman', count: 4, spawnSide: 'west' },
          { type: 'swordsman', count: 3, spawnSide: 'north' },
          { type: 'archer', count: 3, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 4,
        title: 'Gilded Fang',
        announceText: "Wave 4: The Snake's finest mercenaries march on the Keep!",
        prepSeconds: 75,
        bountyGold: 140,
        enemies: [
          { type: 'swordsman', count: 5, spawnSide: 'north' },
          { type: 'archer', count: 5, spawnSide: 'west' },
        ],
      },
    ],
    goal: {
      minPopularity: 65,
      surviveWaves: true,
    },
    briefing: {
      longarm:
        'Duc Beauregard—The Snake—buys loyalty with silver and strikes from every flank. Prove to the shire that a just Lord inspires truer devotion.',
      woolsack:
        'Keep taxes gentle, offer generous rations with varied food, and plant gardens if needed so Popularity stands at 65 or above!',
      villainTaunt:
        'Gold buys steel, and steel buys silence. Soon your own peasants will beg for my coin.',
      voiceKey: 'voice_taunt_snake',
    },
    victoryText:
      "The Snake's silver could not break the people's faith. The shire rallies behind you!",
  },
  {
    id: 4,
    act: 'Act III',
    title: 'Iron and Fire',
    subtitle: 'Withstand Duke Truffe’s brutal battering rams and heavy infantry.',
    villainId: 'pig',
    villainName: 'The Pig',
    villainTitle: 'Duke Truffe',
    mapSeed: 1154,
    startingResources: {
      wood: 160,
      stone: 100,
      gold: 320,
      apples: 28,
      bread: 20,
      meat: 10,
      bows: 8,
      spears: 6,
      swords: 4,
    },
    waves: [
      {
        waveNumber: 1,
        title: 'Iron Breakers',
        announceText: "Wave 1: The Pig's armored swordsmen march from the north!",
        prepSeconds: 80,
        bountyGold: 80,
        enemies: [
          { type: 'swordsman', count: 4, spawnSide: 'north' },
          { type: 'archer', count: 3, spawnSide: 'west' },
        ],
      },
      {
        waveNumber: 2,
        title: 'Timber and Steel',
        announceText: 'Wave 2: A Battering Ram rumbles toward our gates!',
        prepSeconds: 80,
        bountyGold: 110,
        enemies: [
          { type: 'battering_ram', count: 1, spawnSide: 'north' },
          { type: 'swordsman', count: 4, spawnSide: 'north' },
          { type: 'archer', count: 4, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 3,
        title: 'Twin Rams',
        announceText: 'Wave 3: Two Battering Rams and heavy infantry assault the walls!',
        prepSeconds: 80,
        bountyGold: 140,
        enemies: [
          { type: 'battering_ram', count: 2, spawnSide: 'west' },
          { type: 'swordsman', count: 5, spawnSide: 'north' },
          { type: 'archer', count: 4, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 4,
        title: "Truffe's Onslaught",
        announceText: 'Wave 4: Duke Truffe unleashes his full siege column!',
        prepSeconds: 80,
        bountyGold: 180,
        enemies: [
          { type: 'battering_ram', count: 2, spawnSide: 'north' },
          { type: 'swordsman', count: 6, spawnSide: 'west' },
          { type: 'archer', count: 5, spawnSide: 'east' },
        ],
      },
    ],
    goal: {
      surviveWaves: true,
    },
    briefing: {
      longarm:
        'Duke Truffe—The Pig—cares nothing for subtlety. Expect thick stone-cracking battering rams and ironclad swordsmen.',
      woolsack:
        'Fortify with thick walls, gatehouses, and blacksmiths, Sire! Swordsmen and archers on towers will bleed his rams dry.',
      villainTaunt:
        'Crunch, crunch, crunch! My rams will splinter your gates and roast your keep by nightfall!',
      voiceKey: 'voice_taunt_pig',
    },
    victoryText:
      'Duke Truffe’s siege engines lie in splinters! Only The Wolf remains.',
  },
  {
    id: 5,
    act: 'Act IV',
    title: "The Wolf's Citadel",
    subtitle: 'Survive Duc Volpe’s grand siege of catapults, rams, and elite steel.',
    villainId: 'wolf',
    villainName: 'The Wolf',
    villainTitle: 'Duc Volpe',
    mapSeed: 1215,
    startingResources: {
      wood: 180,
      stone: 130,
      gold: 400,
      apples: 32,
      bread: 24,
      meat: 12,
      bows: 10,
      spears: 8,
      swords: 6,
    },
    waves: [
      {
        waveNumber: 1,
        title: 'Pack Hunters',
        announceText: "Wave 1: The Wolf's vanguard probes our defenses from north and west!",
        prepSeconds: 85,
        bountyGold: 90,
        enemies: [
          { type: 'swordsman', count: 4, spawnSide: 'north' },
          { type: 'archer', count: 4, spawnSide: 'west' },
        ],
      },
      {
        waveNumber: 2,
        title: 'Siege Battery',
        announceText: 'Wave 2: A Catapult and heavy infantry take the field!',
        prepSeconds: 85,
        bountyGold: 120,
        enemies: [
          { type: 'catapult', count: 1, spawnSide: 'north' },
          { type: 'swordsman', count: 4, spawnSide: 'east' },
          { type: 'archer', count: 4, spawnSide: 'west' },
        ],
      },
      {
        waveNumber: 3,
        title: 'Iron Jaws',
        announceText: 'Wave 3: Battering Rams and Catapults pound the valley!',
        prepSeconds: 85,
        bountyGold: 150,
        enemies: [
          { type: 'battering_ram', count: 1, spawnSide: 'west' },
          { type: 'catapult', count: 1, spawnSide: 'north' },
          { type: 'swordsman', count: 5, spawnSide: 'north' },
          { type: 'archer', count: 5, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 4,
        title: 'Crimson Moon',
        announceText: 'Wave 4: Duc Volpe sends twin siege engines and elite blades!',
        prepSeconds: 85,
        bountyGold: 190,
        enemies: [
          { type: 'battering_ram', count: 2, spawnSide: 'north' },
          { type: 'catapult', count: 1, spawnSide: 'east' },
          { type: 'swordsman', count: 6, spawnSide: 'west' },
          { type: 'archer', count: 5, spawnSide: 'east' },
        ],
      },
      {
        waveNumber: 5,
        title: 'The Grand Siege',
        announceText:
          'Final Wave: The Wolf commits every catapult, ram, and swordsman to the final assault!',
        prepSeconds: 85,
        bountyGold: 300,
        enemies: [
          { type: 'catapult', count: 2, spawnSide: 'north' },
          { type: 'battering_ram', count: 2, spawnSide: 'west' },
          { type: 'swordsman', count: 7, spawnSide: 'north' },
          { type: 'archer', count: 6, spawnSide: 'east' },
        ],
      },
    ],
    goal: {
      surviveWaves: true,
    },
    briefing: {
      longarm:
        'This is the final reckoning, My Lord. Duc Volpe—The Wolf—commands catapults, battering rams, and seasoned blades. Hold Ironkeep and the realm is freed.',
      woolsack:
        'Raise Great Towers, stock the armoury, and keep repair stone ready. Every soul in Ironkeep stands behind you, Sire!',
      villainTaunt:
        'The sheep have grown bold. Let us see how long your stone walls last against my catapults.',
      voiceKey: 'voice_taunt_wolf',
    },
    victoryText:
      'Duc Volpe is broken! The realm is united once more beneath the banner of Ironkeep!',
  },
] as const;

export function getCampaignChapter(id: number): CampaignChapter | null {
  return CAMPAIGN_CHAPTERS.find((chapter) => chapter.id === id) ?? null;
}

export function createDefaultCampaignState(chapter?: CampaignChapter | null): CampaignState {
  if (!chapter) {
    return {
      active: false,
      chapterId: null,
      villainId: null,
      villainTauntVisible: false,
      villainTauntText: '',
      objectiveProgress: {
        woodMet: true,
        foodMet: true,
        popMet: true,
        popularityMet: true,
        wavesMet: false,
        allMet: false,
      },
    };
  }

  return {
    active: true,
    chapterId: chapter.id,
    villainId: chapter.villainId,
    villainTauntVisible: false,
    villainTauntText: chapter.briefing.villainTaunt,
    objectiveProgress: {
      woodMet: chapter.goal.minWood === undefined,
      foodMet: chapter.goal.minFood === undefined,
      popMet: chapter.goal.minPop === undefined,
      popularityMet: chapter.goal.minPopularity === undefined,
      wavesMet: !chapter.goal.surviveWaves,
      allMet: false,
    },
  };
}

export function evaluateCampaignObjectives(state: SimState): CampaignObjectiveProgress {
  const chapter =
    state.campaign.active && state.campaign.chapterId !== null
      ? getCampaignChapter(state.campaign.chapterId)
      : null;

  if (!chapter) {
    return {
      woodMet: true,
      foodMet: true,
      popMet: true,
      popularityMet: true,
      wavesMet: state.siege.phase === 'victory',
      allMet: state.siege.phase === 'victory',
    };
  }

  const { goal } = chapter;
  const totalFood = state.resources.apples + state.resources.bread + state.resources.meat;
  const woodMet = goal.minWood === undefined ? true : state.resources.wood >= goal.minWood;
  const foodMet = goal.minFood === undefined ? true : totalFood >= goal.minFood;
  const popMet = goal.minPop === undefined ? true : state.population >= goal.minPop;
  const popularityMet =
    goal.minPopularity === undefined ? true : state.popularity.score >= goal.minPopularity;

  const wavesCleared =
    state.siege.phase === 'victory' ||
    (state.siege.currentWave >= state.siege.totalWaves &&
      state.siege.enemiesRemaining === 0 &&
      state.siege.phase === 'active');

  const wavesMet = !goal.surviveWaves || wavesCleared;
  const allMet = woodMet && foodMet && popMet && popularityMet && wavesMet;

  return {
    woodMet,
    foodMet,
    popMet,
    popularityMet,
    wavesMet,
    allMet,
  };
}

export function tickCampaign(state: SimState): void {
  if (!state.campaign?.active) {
    return;
  }

  const progress = evaluateCampaignObjectives(state);
  state.campaign.objectiveProgress = progress;

  if (state.gameStatus !== 'playing') {
    return;
  }

  const allWavesCleared =
    state.siege.currentWave >= state.siege.totalWaves &&
    state.siege.enemiesRemaining === 0 &&
    state.siege.phase === 'active';

  if (allWavesCleared && progress.allMet) {
    const chapter =
      state.campaign.chapterId !== null ? getCampaignChapter(state.campaign.chapterId) : null;
    state.gameStatus = 'victory';
    state.siege.phase = 'victory';
    state.siege.countdownSeconds = 0;
    emitAudioEvent(state, 'victory_fanfare');
    emitAudioEvent(state, 'voice_victory');
    pushScribeAlert(
      state,
      'info',
      chapter ? chapter.victoryText : 'Victory! Ironkeep stands unbroken!',
    );
  }
}
