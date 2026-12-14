# Phase 12: The 5-Chapter *Stronghold* Story Campaign

Phase 12 transforms **Ironkeep** from a standalone siege sandbox into a 5-chapter **Story Campaign** inspired by *Stronghold* (2001) — complete with rival Warlords, escalating siege waves, economic and popularity victory gates, neural British voice briefings, and mid-battle taunts.

---

## 1. Overview: *The Fall & Reclamation of Ironkeep*

In the Story Campaign, you are a young Lord tasked with rebuilding the shattered northern shires and reclaiming the realm across **Acts I–IV**. Two trusted advisors guide every mission:

- **Sir Longarm** — Your seasoned military commander, who briefs you on enemy tactics, flanking routes, and siege threats.
- **Lord Woolsack** — Your castle steward, who advises on timber, Granary rations, housing, and keeping **Popularity** high enough to rally peasants to your banner.

Standing in your way are **4 rival Warlords**, each with a distinct personality, tactical signature, and escalating army composition:

1. **The Rat** (*Duc de Puce*, `rat`) — *Chapters 1 & 2 (Act I)*. Cowardly and shrill, he probes your fledgling outpost with Spearmen and Archers before throwing his border garrison at your walls.
2. **The Snake** (*Duc Beauregard*, `snake`) — *Chapter 3 (Act II)*. Cunning and silver-tongued, he strikes from multiple flanks with fast Archers and mercenary Swordsmen while testing your peasants' loyalty.
3. **The Pig** (*Duke Truffe*, `pig`) — *Chapter 4 (Act III)*. Brutal and relentless, he abandons subtlety in favor of ironclad Swordsmen and stone-cracking **Battering Rams**.
4. **The Wolf** (*Duc Volpe*, `wolf`) — *Chapter 5 (Act IV)*. Cold, calculating, and ruthless, he brings the full weight of **Catapults**, **Battering Rams**, and elite Swordsmen in a final grand siege.

---

## 2. 5-Chapter Campaign Table

Every chapter is defined declaratively in `CAMPAIGN_CHAPTERS` (`src/sim/campaign.ts`) with its own deterministic `mapSeed`, `startingResources`, custom `waves`, and `goal`:

| Ch | Act | Title | Villain | `mapSeed` | Waves | Goal (`surviveWaves: true` + extras) | Starting Resources (`W / S / G / Food`) |
| :-: | :--- | :--- | :--- | :---: | :---: | :--- | :--- |
| **1** | Act I | **Gathering the Lost** | **The Rat** (*Duc de Puce*) | `1066` | **2** (`90s`, `60s` prep) | Wood `>= 120`, Food `>= 30`, Pop `>= 10`, Survive waves | `100 W / 30 S / 180 G / 24 Food` (`16` Apples, `8` Bread) |
| **2** | Act I | **The Rat's Tantrum** | **The Rat** (*Duc de Puce*) | `1088` | **3** (`75s` prep) | Pop `>= 12`, Survive waves | `140 W / 60 S / 220 G / 36 Food` (`24` Apples, `12` Bread) |
| **3** | Act II | **The Snake's Coffers** | **The Snake** (*Duc Beauregard*) | `1120` | **4** (`75s` prep) | Popularity `>= 65`, Survive waves | `140 W / 70 S / 260 G / 46 Food` (`24` Apples, `16` Bread, `6` Meat) |
| **4** | Act III | **Iron and Fire** | **The Pig** (*Duke Truffe*) | `1154` | **4** (`80s` prep) | Survive waves (introduces **Battering Rams**) | `160 W / 100 S / 320 G / 58 Food` (`28` Apples, `20` Bread, `10` Meat) |
| **5** | Act IV | **The Wolf's Citadel** | **The Wolf** (*Duc Volpe*) | `1215` | **5** (`85s` prep) | Survive waves (introduces **Catapults** + twin Rams) | `180 W / 130 S / 400 G / 68 Food` (`32` Apples, `24` Bread, `12` Meat) |

> **Note:** Starting armories also scale per chapter — from `4 Bows / 4 Spears / 2 Swords` in Chapter 1 up to `10 Bows / 8 Spears / 6 Swords` in Chapter 5.

---

## 3. Data-Driven Mission Architecture & Objective Gating

### Why It Matters
In Skirmish mode, surviving the final wave immediately ends the match in victory. In a *Stronghold*-style campaign, however, holding off raiders is only half the job — you also have to build a thriving settlement (stockpiling timber, filling the Granary, growing population, or maintaining high Popularity).

### How It Works
- **Unified Wave Director (`getActiveWaveDefs`)**:
  - `src/sim/waves.ts` routes wave lookups through `getActiveWaveDefs(state)`. When `state.campaign.active` is `true`, it returns the current chapter's `waves`; otherwise, it falls back to the default 5-wave `SIEGE_WAVES` skirmish list.
- **Separating Wave Clearing from Victory (`tickWaves` → `tickCampaign`)**:
  - In `tickWaves(state, dt)`, when the final wave is cleared (`waveNumber >= state.siege.totalWaves && enemiesRemaining === 0`) during an active campaign, `tickWaves` awards the final wave's `bountyGold` (once, guarded by `!state.campaign.objectiveProgress.wavesMet`) and **returns early without declaring victory**.
  - Every simulation tick, `tickCampaign(state)` (`src/sim/campaign.ts`) calls `evaluateCampaignObjectives(state)` to compute live progress flags:
    - `woodMet`: `state.resources.wood >= goal.minWood`
    - `foodMet`: `apples + bread + meat >= goal.minFood`
    - `popMet`: `state.population >= goal.minPop`
    - `popularityMet`: `state.popularity.score >= goal.minPopularity`
    - `wavesMet`: `!goal.surviveWaves || wavesCleared`
    - `allMet`: logical AND of all five checks
  - Only when **both** `allWavesCleared` and `progress.allMet` are `true` does `tickCampaign` set `state.gameStatus = 'victory'`, transition `state.siege.phase = 'victory'`, emit `victory_fanfare` + `voice_victory`, and push `chapter.victoryText` to the Scribe alert feed.
- **Reusing the Core `GameEngine` (`startCampaignChapter` & `startSkirmish`)**:
  - `GameEngine.startCampaignChapter(chapterId)` (`src/sim/engine.ts`) looks up the chapter via `getCampaignChapter(chapterId)`, generates a fresh `48×48` valley map using `chapter.mapSeed`, initializes the castle core (`initializeCastleCore(map)`), applies `chapter.startingResources`, seeds `state.campaign` via `createDefaultCampaignState(chapter)`, and configures `state.siege` for `chapter.waves`.
  - `GameEngine.startSkirmish(seed = 1066)` cleanly resets the exact same `GameEngine` instance back to 5-wave Skirmish mode with `campaign.active === false`.

---

## 4. Warlord Portraits, Briefings & Taunts

To give each chapter unmistakable *Stronghold* personality, Phase 12 pairs the simulation engine with bespoke visual and neural audio assets:

- **Painted Warlord Portraits**: Character portraits live in `public/assets/portraits/` (`villain-rat.jpg`, `villain-pig.jpg`, `villain-wolf.jpg`) so each Warlord's likeness can be displayed in campaign briefings and taunt banners.
- **Spoken Neural British Briefings (`brief_ch1` – `brief_ch5`)**: Pre-generated British neural voiceovers (`public/audio/voices/brief_ch1.mp3` through `brief_ch5.mp3`) bring Sir Longarm and Lord Woolsack's `briefing.longarm` and `briefing.woolsack` scripts to life before battle begins.
- **Mid-Battle Warlord Taunts (`taunt_rat` – `taunt_wolf`)**:
  - Whenever `launchNextWave(state)` fires in an active campaign chapter, it sets `state.campaign.villainTauntVisible = true` (surfacing `chapter.briefing.villainTaunt`) and emits the matching `AudioEventKind` (`voice_taunt_rat`, `voice_taunt_snake`, `voice_taunt_pig`, or `voice_taunt_wolf`).
  - Those events map to the pre-generated taunt clips in `public/audio/voices/` (`taunt_rat.mp3`, `taunt_snake.mp3`, `taunt_pig.mp3`, `taunt_wolf.mp3`).
- **Campaign Progression (`localStorage`)**: Chapter unlock and completion state is structured to persist in browser `localStorage` so players can progress sequentially from *Act I* to *Act IV* and replay cleared chapters across sessions.

---

## 5. Verification

Phase 12's simulation layer is covered by `tests/phase12.test.ts`:
- Validates all 5 `CAMPAIGN_CHAPTERS` have unique `mapSeed` values, sequential IDs, matching `villainId` / `voiceKey` pairs, and `surviveWaves: true`.
- Verifies `startCampaignChapter(1)` initializes Chapter 1 (`seed: 1066`, `2` waves, `100` Wood, `30` Stone, `180` Gold).
- Verifies Chapter 1 objective gating keeps `gameStatus === 'playing'` after Wave 2 is cleared until `wood >= 120`, `food >= 30`, and `pop >= 10` are all satisfied, then triggers `victory` + `victory_fanfare` + `voice_victory`.
- Verifies `launchNextWave` in Chapter 3 sets `villainTauntVisible = true` and emits `voice_taunt_snake` alongside `war_horn`.
- Verifies `startSkirmish(1066)` cleanly resets back to 5-wave Skirmish mode (`campaign.active === false`).
