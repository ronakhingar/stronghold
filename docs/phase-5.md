# Phase 5 — 5-Wave Siege Director, Siege Engines, Wall Breaching & Medieval Audio

> **Level 1: *The Valley of Ironkeep* — Complete Vertical Slice**  
> Bringing every pillar of *Stronghold* (2001) together into a full winnable-and-losable medieval castle siege: a 5-wave Siege Director with escalating invasions and gold bounties, Battering Rams and Catapults that structurally breach your stone walls into passable rubble, dynamic breach-flooding enemy AI, a headless Audio Event Bus driving procedural Web Audio medieval SFX, and clean Victory, Defeat, and Play-Again reset loops.

---

## 1. Overview: Completing Level 1 (*The Valley of Ironkeep*)

Across Phases 1–4, we built each system of a classic *Stronghold* castle simulator one layer at a time:
- **Phase 1** gave us the deterministic `48 × 48` riverside valley, isometric projection, and fixed `20 Hz` headless simulation engine.
- **Phase 2** brought the castle to life with visible peasants hauling wood, stone, apples, wheat, flour, and bread between real physical buildings.
- **Phase 3** added the beating heart of medieval rule: **Popularity**, food rations, food variety, tax rates, Fear vs. Good structures, campfire immigration/emigration, and the royal Scribe.
- **Phase 4** transformed the town into a stone fortress with drag-built walls, operable Gatehouses, elevated Square Towers, weapon workshops (`Bows`, `Spears`, `Swords`), Barracks recruitment, 2-layer `(x, y, onWall)` A* pathfinding, and high-ground elevation combat.

**Phase 5** is the capstone that locks all four layers into a true game loop with rising stakes, dramatic mid-siege emergencies, and a decisive finish:
1. **Economy meets urgency:** Your **55-second** opening prep timer forces real *Stronghold* trade-offs right from Tick `0` — do you rush a Quarry and curtain wall first, expand food and taxes to fund Swordsmen, or gamble on an early Garrison?
2. **Architecture gets stress-tested:** Closed Gatehouses and thick Stone Walls no longer hold forever. By Wave 4 and Wave 5, **Battering Rams** and **Catapults** pound your masonry until cracks burst into flame, fortifications collapse into passable **rubble**, and waiting invaders flood through the gap toward **The Lord**.
3. **Audio & feedback close the loop:** Every bow twang, sword clash, ram thud, catapult launch, collapsing wall, gold bounty clink, and war horn travels over a pure headless `AudioEvent` bus straight into offline procedural Web Audio synthesis (`src/audio/sfx.ts`) — without breaking a single deterministic headless Vitest test.
4. **Winnable, losable, replayable:** Survive all 5 waves to hear the victory fanfare and claim **Victory**; let **The Lord** fall in combat and the iron bell tolls **Defeat** — then click **Play Again** (`engine.resetGame()`) to reset the entire valley cleanly to Tick `0`.

### Complete Fixed-Timestep Simulation Pipeline (`GameEngine.runTick`)
Inside [`src/sim/engine.ts`](../src/sim/engine.ts), every fixed `0.05 s` (`FIXED_DT = 1 / 20`) tick executes four deterministic simulation systems in strict order while `gameStatus === 'playing'`:

1. **`tickEconomy(this.state, FIXED_DT)`** — Peasant job assignment, physical timber/stone gathering, orchard/wheat/mill/bakery food chains, and Fletcher/Poleturner/Blacksmith weapon crafting (emitting `wood_chop` and `stone_mine` audio).
2. **`tickPopularity(this.state, FIXED_DT)`** — 5-second ration, variety, tax (`gold_clink`), Fear/Good morale calculation, and campfire immigration/emigration.
3. **`tickCombat(this.state, FIXED_DT)`** — Parabolic arrow & catapult boulder flight, unit movement & elevation transitions, siege engine targeting, structural wall damage & collapse (`damageBuilding`), damaged-building fire/smoke plumes, and dead-unit cleanup.
4. **`tickWaves(this.state, FIXED_DT)`** — Lord survival check (`defeat` gate), live enemy headcount tracking, prep-phase countdowns, automatic wave launches (`war_horn`), wave clear gold bounties (`gold_clink`), and final Wave 5 **Victory** (`victory_fanfare`).

> **Post-Game Freeze:** Once `state.gameStatus !== 'playing'` (flips to `'victory'` or `'defeat'`), `runTick()` calls only `ageVisualEffects(this.state, FIXED_DT)` and returns immediately — freezing `state.tick` and `state.timeSeconds` and halting `tickEconomy`, `tickPopularity`, `tickCombat`, and `tickWaves` so no post-game combat, movement, or damage occurs while lingering sparks and smoke fade out cleanly.

---

## 2. The 5-Wave Siege Director (`SIEGE_WAVES`)

In plain English, the **Siege Director** ([`src/sim/waves.ts`](../src/sim/waves.ts)) is the pacing brain of Level 1. Instead of dumping random enemies onto the map, it runs a tightly authored 5-wave escalation curve that teaches the player one tactical lesson per wave: first melee skirmishers, then mixed ranged pressure, then heavy steel armor, then a Gatehouse-smashing **Battering Ram**, and finally a multi-flank **Grand Siege** led by a long-range **Catapult** and Ram together.

### Complete Level 1 Wave Table (`SIEGE_WAVES`)

| Wave # | Title | Prep Time | Bounty Gold | Enemy Composition & Spawn Sides | Total Enemies | Scribe Announcement (`danger`) |
| :---: | --- | :---: | :---: | --- | :---: | --- |
| **1** | **Border Scouts** | **`55 s`** | **`+40 Gold`** | `3 × Spearman` (`west`) | **`3`** | *"Wave 1: Border Scouts approach from the western woods, My Lord!"* |
| **2** | **Raider Skirmish** | **`45 s`** | **`+60 Gold`** | `3 × Spearman` (`west`), `2 × Archer` (`north`) | **`5`** | *"Wave 2: Raider Skirmish! Spearmen and archers march from the west and north!"* |
| **3** | **Iron Vanguard** | **`45 s`** | **`+90 Gold`** | `3 × Swordsman` (`north`), `3 × Archer` (`east`) | **`6`** | *"Wave 3: The Iron Vanguard advances with steel swordsmen and eastern archers!"* |
| **4** | **The Battering Ram** | **`50 s`** | **`+120 Gold`** | `1 × Battering Ram` (`north`), `3 × Swordsman` (`north`), `3 × Archer` (`west`) | **`7`** | *"Wave 4: A Battering Ram rolls from the north! Man the battlements, My Lord!"* |
| **5** | **The Grand Siege** | **`55 s`** | **`+200 Gold`** | `1 × Catapult` (`north`), `1 × Battering Ram` (`west`), `4 × Swordsman` (`north`), `4 × Archer` (`east`) | **`10`** | *"Final Wave: The Grand Siege! Catapults and Battering Rams descend upon Ironkeep!"* |

- **Total Invaders Across Level 1:** **`31` enemies** (`6` Spearmen, `12` Archers, `10` Swordsmen, `2` Battering Rams, `1` Catapult).
- **Total Wave Bounty Pool:** **`+510 Gold`** (`40 + 60 + 90 + 120 + 200`), rewarding players who hold off each assault with fresh treasury funds to repair walls or train reinforcements before the next horn sounds.

### Siege State Machine (`prep → active → bounty → victory / defeat`)

`state.siege` (`SiegeState` in [`src/sim/types.ts`](../src/sim/types.ts)) tracks `currentWave`, `totalWaves` (`5`), `phase` (`'prep' | 'active' | 'victory' | 'defeat'`), `countdownSeconds`, `activeWaveTitle`, `enemiesRemaining`, `totalEnemiesKilled`, and `wallsBreached`.

```mermaid
stateDiagram-v2
    [*] --> prep : initializeCastleCore() (Wave 0 -> Wave 1, 55s countdown)

    prep --> active : countdownSeconds <= 0 OR triggerNextWaveNow()
    note right of active
        launchNextWave():
        - currentWave += 1
        - Spawn enemy groups on north/west/east edges
        - Emit 'war_horn' & Scribe danger alert
    end note

    active --> prep : enemiesRemaining === 0 AND currentWave < 5
    note left of prep
        Wave Cleared Bounty:
        - resources.gold += def.bountyGold
        - Emit 'gold_clink' & Scribe info alert
        - Load next wave's prepSeconds & title
    end note

    active --> victory : enemiesRemaining === 0 AND currentWave === 5
    note right of victory
        +200 Gold bounty
        gameStatus = 'victory'
        Emit 'victory_fanfare'
    end note

    prep --> defeat : The Lord dies (hp <= 0)
    active --> defeat : The Lord dies (hp <= 0)
    note right of defeat
        gameStatus = 'defeat'
        Emit 'defeat_toll'
    end note
```

### Key Director Mechanics
- **Manual Early Launch (`engine.triggerNextWaveNow()` / `launchNextWave`):** Confident players who finish building early do not have to sit idle waiting out a 50-second timer. Calling `triggerNextWaveNow()` immediately fires the next wave and returns `true` — and safely refuses duplicate launches (`false`) if a wave is already `'active'`, all 5 waves have launched, or `gameStatus !== 'playing'`.
- **Safe Edge Spawning (`findWaveSpawnTile`):** Invaders spawn along the **`north`**, **`west`**, or **`east`** flanks, never across the impassable southern river. `findWaveSpawnTile` clamps coordinates to safe border margins (`[2 .. width - 3]`, max `45` on a `48 × 48` valley) and caps `y <= Math.floor(height * 0.62)` so east and west flank squads always land on the north bank with a clear march route to the Keep. Each group spreads out cleanly in alternating rows (`spread` & `depthRow`), and if a tile is blocked by water or a player-built structure, concentric ring search (up to radius `14`) plus `findNearestWalkableTile` guarantees no enemy ever spawns stuck in water or inside a building.

---

## 3. Siege Engines & Structural Wall Breaching

In Phase 4, sealing your castle perimeter with Stone Walls and closing your Gatehouse made enemy infantry completely harmless. **Phase 5 shatters that comfort** with two iconic medieval siege engines and full structural destruction inside [`src/sim/combat.ts`](../src/sim/combat.ts).

### Siege Engine Exact Stats (`UNIT_DEFS`)

| Siege Engine | Type ID | Max HP | Structural Dmg | Anti-Unit Dmg | Attack Range | Cooldown | Move Speed | Combat Style & Special Rule |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| **Battering Ram** | `battering_ram` | **`320`** | **`60`** / hit | **`14`** (`RAM_UNIT_DAMAGE`) | **`1.6` tiles** | **`2.0 s`** | **`1.25` tiles/s** | Heavy melee ram (`ram_thud`); rolls straight to closed **Gatehouses** and **Stone Walls** to smash them open |
| **Catapult** | `catapult` | **`180`** | **`65`** / boulder | **`65`** direct / **`29`** splash (`45%`) | **`11.0` tiles** | **`3.6 s`** | **`1.0` tiles/s** | Long-range parabolic `boulder` launcher (`catapult_launch`); outranges even a Tower Archer (`9.80` tiles) and deals **`1.5`-tile** splash damage on impact |

> **Why `11.0` tiles on the Catapult?** In Phase 4, an Archer perched atop a `Square Tower` (`wallHeight = 2`) reaches **`9.80` tiles** (`7.0 × 1.40`). Giving the Catapult an `11.0`-tile bombardment range means you cannot passively snipe it from behind your walls — you must either sally out with melee troops to smash it or brace for incoming boulders!

### Parabolic Boulder Physics & Splash Damage (`fireBoulderProjectile` & `updateProjectiles`)
When a Catapult fires, it launches a heavy `Projectile` with `kind: 'boulder'`:
- **Trajectory:** Launches from `startZ = 0.65`, flies for `duration = Math.max(0.55, dist / 9)` seconds (slower, heavier arc than an arrow's `dist / 14`), with a towering apex of `arcHeight = 2.2 + dist * 0.22`. Unlike arrows, boulders do **not** home in on moving soldiers — they crash where aimed.
- **Impact & Splash:** Upon landing (`progress >= 1`), the boulder triggers `boulder_impact` (`0.85 s`) and `stonechips` (`0.7 s`) effects, deals full `65` structural damage to `targetBuildingId` via `damageBuilding`, **and** blasts every opposing unit within **`CATAPULT_SPLASH_RADIUS = 1.5` tiles** for `Math.max(1, Math.round(65 * 0.45)) = 29` raw damage (still reduced by wall/tower cover if defenders are garrisoned up high).

### Siege Target Priority Scoring (`getFortificationPriorityPenalty`)
Siege engines (and blocked enemy infantry) pick which fortification to attack using `score = distanceToBuilding + penalty`, lowest score wins:

| Attacker Role | `gatehouse` Penalty | `stone_wall` Penalty | `square_tower` Penalty | `stone_stairs` Penalty | Resulting Tactical Behavior |
| --- | :---: | :---: | :---: | :---: | --- |
| **Battering Ram** | **`+0.0`** | `+2.5` | `+4.5` | `+7.5` | Bee-lines for **Gatehouses** first, then nearby curtain walls |
| **Catapult** | `+2.0` | `+4.0` | **`+0.0`** | `+7.5` | Shells high **Square Towers** first to silence elevated archers, then Gatehouses & walls |
| **Blocked Infantry** | **`+0.0`** | `+1.5` | `+4.0` | `+6.5` | When sealed out of the castle, bashes the nearest Gatehouse or Stone Wall |

*(Note: Battering Rams and infantry require a walkable access tile to walk up and swing, whereas Catapults evaluate targets globally without requiring melee access so they can bombard walls and towers from standoff range.)*

### Structural Damage, Cracks/Fire, Keep Protection & Collapse (`damageBuilding`)
Every structural hit flows through a single authoritative function: `damageBuilding(state, building, damage)` in [`src/sim/combat.ts`](../src/sim/combat.ts). Here is the exact sequence of rules it enforces:

1. **Keep Protection (`KEEP_MIN_HP = 50`):**
   - If `building.type === 'keep'`, its HP is clamped via `Math.max(50, building.hp - damage)`. The central Stone Keep can take visible siege scarring, **never collapses**, and never turns into rubble — because defeat in Ironkeep is strictly tied to **The Lord** falling in combat.
   - All other structures drop down to `0 HP` (`Math.max(0, building.hp - damage)`).
2. **Impact Feedback & Heavy Damage Fire (`< 45% HP`):**
   - Every strike emits `hit_spark` (`0.35 s`) and `stonechips` (`0.6 s`).
   - Once a standing building drops to **`hp <= maxHp * 0.45`** (e.g., a `300 HP` Stone Wall at `<= 135 HP`, or a `550 HP` Gatehouse at `<= 247.5 HP`), it immediately bursts with `fire_flame` (`0.75 s`) and `smoke` (`1.0 s`) — and `emitDamagedBuildingFires()` keeps spawning jittered `fire_flame` plumes every `12` ticks (`0.6 s`) and `smoke` every `24` ticks (`1.2 s`) while `hp < maxHp * 0.45`, visually signaling structural cracks and imminent failure.
3. **Collapse & Passable `RubblePatch` Tiles (`hp === 0`):**
   - The destroyed structure is removed from `state.buildings`.
   - Any assigned peasants are cleanly released back to `role = 'idle'` and sent `returning_to_campfire` (dropping carried cargo).
   - `state.housingCap` and `refreshPopularityMetrics(state)` are immediately recalculated (e.g., if a Hovel or Flower Garden is smashed).
   - Every tile in the collapsed footprint `(building.x .. x + width - 1, building.y .. y + height - 1)` receives a **`RubblePatch`** (`{ x, y, variant }` where `variant = ((tx * 7 + ty * 13 + building.id) >>> 0) % 4`). Because the building is gone and rubble is purely visual ground debris, **every rubble tile instantly becomes walkable** (`isTileWalkable === true`) — and if the player later rebuilds over those tiles during prep time, `placeBuilding()` automatically clears the underlying rubble patches!
4. **Garrison Grounding & Fall Damage (`COLLAPSE_FALL_DAMAGE = 15`):**
   - Any live unit standing on the collapsed building's footprint is immediately dropped to ground level (`u.wallHeight = 0`, `u.path = []`, `u.pathIndex = 0`) and takes **`15 HP` fall damage** via `applyDamageToUnit(state, u, 15, true)`. Because `wallHeight` is zeroed *before* damage is applied, the defender takes the full unmitigated `15` HP drop (with `hit_spark` + `blood_hit`), and if that kills them they are cleanly marked `dead`.
5. **Breach Audio, Particles & Scribe Alarm:**
   - Emits `rubble_collapse` (`1.2 s`), `dust` (`0.95 s`), and the `'wall_collapse'` audio event.
   - If the collapsed building is a fortification (`stone_wall`, `gatehouse`, `square_tower`, or `stone_stairs`), `state.siege.wallsBreached` increments by `1` and the Scribe shouts a `danger` alert: *"A fortification has been breached, My Lord!"*

### Why Clearing Enemy Paths on Collapse Creates Authentic *Stronghold* Breach-Flooding AI
Think about what happens in a naive RTS when a Battering Ram knocks down one tile of a 15-tile curtain wall:
- The three Swordsmen bashing the neighboring wall segment stay tunnel-visioned on their own `300 HP` wall tile for another 15 seconds while a gaping hole sits two feet to their left!

`damageBuilding` prevents that dead-eyed AI in **6 lines of code**:
```ts
for (let i = 0; i < state.units.length; i++) {
  const u = state.units[i];
  if (u.faction === 'enemy' && u.hp > 0 && u.state !== 'dead') {
    u.path = [];
    u.pathIndex = 0;
    u.targetBuildingId = null;
  }
}
```
The very next tick (`0.05 s` later), every enemy invader outside the walls has no stale `targetBuildingId` and no stale `path`. They immediately re-run `findUnitPath` toward **The Lord** — and because the collapsed wall's tiles are now passable rubble, A* instantaneously routes the entire besieging force through that single narrow breach! *(Similarly, every `20` ticks = `1.0 s`, infantry hammering a closed Gatehouse re-check if the player accidentally left a gate open so they exploit openings right away.)* That single rule produces the unmistakable *Stronghold* rush-the-breach moment where your reserve Swordsmen have to plug the rubble gap before raiders reach The Lord.

---

## 4. Headless Audio Event Bus & Procedural Web Audio SFX

Games feel twice as alive with crisp sound effects — the wooden *twang* of longbows, metallic *clangs* of dropping portcullises, booming siege *thuds*, and the brass *war horn* announcing Wave 5. Yet hooking browser `AudioContext` calls directly inside `src/sim/` would be an architectural trap:
1. **Headless Vitest tests run in Node** with no browser `window.AudioContext`. Direct audio calls would crash tests or require brittle global mocks.
2. **Simulation determinism matters.** Sound playback is a *presentation side-effect*, not simulation state.

### The Decoupled Event Bus Pattern
Phase 5 solves this cleanly with a classic one-way event queue:

```text
  src/sim/* (Pure Headless Simulation)                  Browser Frame Loop (src/main.ts -> src/audio/sfx.ts)
  ------------------------------------                  ----------------------------------------------------
  emitAudioEvent(state, 'war_horn')                     engine.drainAudioEvents()
        |                                                     |
        v                                                     v
  state.audioEvents.push({ id, kind, tick })    =====>  Procedural Web Audio Synthesizer (src/audio/sfx.ts)
  (FIFO queue, capped at MAX_AUDIO_EVENTS = 32)         Oscillators + Filtered Noise + Envelopes (100% offline!)
```

- **Inside `src/sim/`:** `emitAudioEvent(state, kind)` ([`src/sim/waves.ts`](../src/sim/waves.ts)) appends a tiny plain-data `AudioEvent` (`{ id, kind, tick }`) to `state.audioEvents`, trimming oldest entries if the array ever exceeds **`32`** (`MAX_AUDIO_EVENTS`) so an unattended headless simulation never leaks memory.
- **At the Engine Boundary:** `engine.drainAudioEvents()` ([`src/sim/engine.ts`](../src/sim/engine.ts)) returns a copy of all pending events since the previous frame and empties `state.audioEvents` in one atomic operation.
- **Inside `src/audio/sfx.ts`:** The browser audio module drains the queue each render frame and synthesizes every sound **100% offline** using the Web Audio API (oscillators, pitch sweeps, bandpass/lowpass filtered noise bursts, and chord envelopes) — zero external `.mp3`/`.wav` assets to download, zero CORS errors, and instant unlock on first user interaction.

### Complete Catalog of All 13 Medieval Audio Events (`AudioEventKind`)

| # | `AudioEventKind` | Emitted By (`src/sim/`) | Exact Simulation Trigger | Sound Character (Procedural Web Audio) |
| :-: | --- | --- | --- | --- |
| 1 | `bow_twang` | `combat.ts` | Archer looses an arrow at a unit or building | Plucked taut string transient with snappy high-mid decay |
| 2 | `sword_clash` | `combat.ts` | Lord, Spearman, or Swordsman lands a melee strike | Bright metallic clang / steel-on-steel ring |
| 3 | `wood_chop` | `economy.ts` | Woodcutter finishes chopping a tree for timber | Crisp hollow wooden axe impact |
| 4 | `stone_mine` | `economy.ts` | Mason finishes quarrying a stone block | Sharp pickaxe-on-granite clink |
| 5 | `gold_clink` | `popularity.ts`, `waves.ts` | Tax gold collected at Keep **or** Wave bounty awarded | Bright jingling coin chime |
| 6 | `build_place` | `buildings.ts` | Player places any structure or stone wall segment | Solid timber/masonry thump |
| 7 | `gate_clang` | `buildings.ts` | Player opens or closes a Gatehouse portcullis | Heavy iron grate & chain clank |
| 8 | `war_horn` | `waves.ts` | Any of Waves 1–5 launches (auto or early) | Deep resonant medieval brass horn blast |
| 9 | `ram_thud` | `combat.ts` | Battering Ram slams a Gatehouse, Wall, or defender | Low sub-bass timber slam against stone |
| 10 | `catapult_launch` | `combat.ts` | Catapult fires an arcing boulder projectile | Heavy counterweight creak & rushing whoosh |
| 11 | `wall_collapse` | `combat.ts` | Any building/fortification hits `0 HP` and collapses | Rumbling masonry crash & cascading stone rubble |
| 12 | `victory_fanfare` | `waves.ts` | Wave 5 (*The Grand Siege*) completely repelled | Triumphant brass fanfare chord progression |
| 13 | `defeat_toll` | `waves.ts` | The Lord falls in battle (`hp <= 0`) | Somber deep iron funeral bell toll |

---

## 5. Victory, Defeat, Reset & Full Vertical Slice Architecture

### Exact Win & Loss Conditions (`tickWaves` in [`src/sim/waves.ts`](../src/sim/waves.ts))
- **Defeat Condition (Checked First Every Tick):** `tickWaves` scans `state.units` for a live player `lord` (`hp > 0 && state.state !== 'dead'`). The instant **The Lord** falls:
  - `state.gameStatus = 'defeat'` and `state.siege.phase = 'defeat'`
  - Emits `'defeat_toll'` and Scribe `danger` alert: *"Our Lord has fallen! Ironkeep is lost!"*
  - Locks `triggerNextWaveNow()` (`false`) and freezes the simulation clock in `GameEngine.runTick()`.
- **Victory Condition:** During `'active'` wave play, when `enemiesRemaining === 0` and `state.siege.currentWave >= state.siege.totalWaves` (`5`):
  - Awards Wave 5's **`+200 Gold`** bounty
  - Sets `state.gameStatus = 'victory'`, `state.siege.phase = 'victory'`, `countdownSeconds = 0`
  - Emits `'victory_fanfare'` and Scribe `info` alert: *"Victory! Ironkeep stands unbroken!"*
  - Freezes `state.tick` and locks further wave launches while displaying final campaign stats (waves survived, enemies slain, walls breached, remaining gold & population).

### Clean Play-Again Reset Loop (`engine.resetGame(seed?)`)
One of the hardest bugs to avoid in strategy games is "ghost state" leaking from a finished match into the next match (leftover rubble, old enemy IDs, half-tick accumulators, or stuck pause states). `GameEngine.resetGame(seed?)` in [`src/sim/engine.ts`](../src/sim/engine.ts) eliminates ghost state completely by rebuilding the entire simulation root from scratch:
1. Resolves `nextSeed = seed ?? this.state.map.seed` and calls `generateValleyMap(width, height, nextSeed)`.
2. Replaces `this.state` via `initializeCastleCore(freshMap)` — restoring `tick = 0`, `timeSeconds = 0`, `gameStatus = 'playing'`, fresh `Keep`/`Stockpile`/`Granary`, **The Lord** at `250 / 250 HP`, `8` campfire peasants, starter resources (`120 Wood`, `40 Stone`, `200 Gold`, `4 Bows`, `4 Spears`, `2 Swords`), fresh `PopularityState`, empty `rubble = []`, empty `audioEvents = []`, and fresh `SiegeState` (`currentWave = 0`, `phase = 'prep'`, `countdownSeconds = 55`).
3. Resets `this.state.speed = 1`, `this.lastActiveSpeed = 1`, and `this.accumulator = 0`, ready to step cleanly on the very next frame.

### Full 5-Phase Vertical Slice Architecture of *Ironkeep*

```mermaid
flowchart TB
    subgraph Sim["Headless Fixed-Timestep Simulation (src/sim/ · 20 Hz · Zero DOM)"]
        direction LR
        Map["Phase 1: map.ts & iso.ts\n48x48 Valley · Iso Math"]
        Econ["Phase 2: buildings.ts & economy.ts\n21 Buildings · Hauling · Bread & Weapons"]
        Pop["Phase 3: popularity.ts\nRations · Variety · Taxes · Fear/Good"]
        Combat["Phase 4–5: pathfinding.ts & combat.ts\n2-Layer A* · Elevation · Rams · Catapults · Breaching"]
        Waves["Phase 5: waves.ts\n5-Wave Director · Bounties · Win/Loss · Audio Bus"]
        Engine["engine.ts (GameEngine)\nFixed Accumulator · Commands · drainAudioEvents · resetGame"]

        Map --> Engine
        Econ --> Engine
        Pop --> Engine
        Combat --> Engine
        Waves --> Engine
    end

    subgraph Presentation["Browser Presentation Layer (Canvas 2D · HUD · Offline Audio)"]
        direction LR
        Render["src/render/*\nIsometric Terrain · Buildings · Rubble · Fire · Units · Projectiles"]
        UI["src/ui/*\nScribe HUD · Build Bar · Wave Banner · Victory/Defeat · Minimap"]
        Audio["src/audio/sfx.ts\nProcedural Web Audio Synthesizer (13 SFX)"]
    end

    Engine -->|"Readonly<SimState>"| Render
    Engine -->|"Readonly<SimState>"| UI
    Engine -->|"drainAudioEvents()"| Audio
    UI -->|"placeBuilding / placeWallLine / toggleGatehouse\nrecruitUnit / move / attack / triggerNextWaveNow / resetGame"| Engine
```

| Phase | Milestone | Core Headless Modules | Player-Facing Capabilities |
| :---: | --- | --- | --- |
| **Phase 1** | Valley Foundation & Engine | `types.ts`, `iso.ts`, `map.ts`, `engine.ts` | Deterministic `48 × 48` valley, pan/zoom isometric camera, `0x / 1x / 2x` fixed-timestep engine |
| **Phase 2** | Medieval Economy & Workers | `buildings.ts`, `pathfinding.ts`, `economy.ts` | Keep/Stockpile/Granary core, Woodcutter, Quarry, Orchard, Wheat → Mill → Bakery bread chain, visible hauling peasants |
| **Phase 3** | Popularity, Taxes & Scribe | `popularity.ts`, `scribeHud.ts` | `0–100` Popularity, Rations, Food Variety, Taxes, Flower Gardens vs. Gallows, campfire immigration/emigration, Scribe advisor |
| **Phase 4** | Fortifications & Elevation Combat | `pathfinding.ts` (2-layer), `combat.ts` | Drag-built Stone Walls, Stairs, operable Gatehouses, Square Towers, Bow/Spear/Sword crafting, Barracks, The Lord, high-ground bonuses, parabolic arrows |
| **Phase 5** | 5-Wave Siege, Breaching & Audio | `waves.ts`, `combat.ts` (siege/breach), `engine.ts`, `audio/sfx.ts` | 5 escalating waves, Battering Rams & Catapults, structural cracks/fire/collapse into passable rubble, breach-flooding AI, 13 procedural Web Audio SFX, Victory/Defeat & clean Reset |

---

## 6. Phase 5 Verification Summary

### Automated Headless Test Results (`tests/phase5.test.ts`, `tests/phase5-polish.test.ts`, `tests/endgame-freeze.test.ts`)
All **9 / 9 core siege simulation tests** across **6 test suites** in [`tests/phase5.test.ts`](../tests/phase5.test.ts) — plus **4 / 4 polish & audio/animation tests** in [`tests/phase5-polish.test.ts`](../tests/phase5-polish.test.ts) and **2 / 2 post-game combat-freeze tests** in [`tests/endgame-freeze.test.ts`](../tests/endgame-freeze.test.ts) (**15 / 15 total**) — pass cleanly:

| Test File / Suite | Tests | Verified Behavior | Status |
| --- | :---: | --- | :---: |
| **Siege Wave Definitions & Edge Spawn Safety** (`phase5.test.ts`) | `2` | Confirms all 5 `SIEGE_WAVES` (`1..5`), exact gold bounties (`40 / 60 / 90 / 120 / 200`), escalating headcount (`3 → 10`), Battering Ram (`320 HP`, `60 dmg`) & Catapult (`180 HP`, `11.0` range) stats, and safe walkable `north`/`east`/`west` spawn tiles (`[2..45]`, never on water or buildings) | **PASS** |
| **Wave Prep Countdown & Manual Early Launch** (`phase5.test.ts`) | `2` | Steps past the `55 s` Wave 1 countdown to confirm automatic Wave 1 spawn (`3` Spearmen, `war_horn`, Scribe `danger` alert); verifies `triggerNextWaveNow()` immediate launch, queue drain behavior, and duplicate-launch rejection while `'active'` | **PASS** |
| **Structural Damage, Wall Breaching & Dynamic Breach Re-Pathfinding** (`phase5.test.ts`) | `2` | Seals an airtight wall + closed Gatehouse box around The Lord (`findUnitPath === []` initially), lets a Battering Ram + Catapult + Swordsman assault it, verifies `ram_thud`, `catapult_launch`, `wall_collapse`, `boulder_impact`, `rubble_collapse`, `fire_flame`, passable `rubble`, `wallsBreached >= 1`, and proves enemies immediately flood inside to strike The Lord; separately verifies Keep `50 HP` floor, `15 HP` collapse fall damage + grounding, rubble removal on rebuild, and `1.5`-tile Catapult boulder splash | **PASS** |
| **Full 5-Wave Victory Progression & Wave Bounties** (`phase5.test.ts`) | `1` | Plays all 5 waves end-to-end with `no_tax`, asserting exact cumulative bounty gold (`+510 Gold`), `totalEnemiesKilled === 31`, `war_horn`, `gold_clink`, `victory_fanfare`, `'Victory! Ironkeep stands unbroken!'` alert, and frozen post-victory clock | **PASS** |
| **Defeat Condition & Clean Reset Loop** (`phase5.test.ts`) | `1` | Surrounds The Lord (`250 HP`) with 4 enemy Swordsmen until defeat triggers (`defeat_toll`, `'Our Lord has fallen!'`, locked waves), then runs `engine.resetGame(1066)` and confirms full restoration to Tick `0`, `1x` speed, starter supplies (`120 Wood`, `40 Stone`, `200 Gold`), `250 HP` Lord, empty `rubble` & `audioEvents`, and fresh stepping | **PASS** |
| **Simulation Audio Event Bus** (`phase5.test.ts`) | `1` | Verifies `build_place`, `gate_clang`, and tax `gold_clink` emission, atomic `drainAudioEvents()` clearing, and the `<= 32` cap (`MAX_AUDIO_EVENTS`) under burst load | **PASS** |
| **Siege Poses, Boulder Arcs, Procedural Audio & HUD Helpers** (`phase5-polish.test.ts`) | `4` | Verifies deterministic 8-way `getUnitPose` frames/flips for `battering_ram` & `catapult` plus all `UNIT_LABELS`, valid launch/apex/impact tangent angles for parabolic boulders (`getArrowAngle`), headless Node safety & mute/batch behavior across all 13 `ALL_AUDIO_EVENT_KINDS` in `MedievalAudio`, and `formatCountdown` `MM:SS` formatting | **PASS** |
| **Post-Game Combat Freeze** (`endgame-freeze.test.ts`) | `2` | Confirms `runTick()` halts `tickCombat` immediately after both `'victory'` and `'defeat'` — preserving Lord HP, freezing enemy positions, and keeping `state.projectiles` empty across 40 stepped frames | **PASS** |

### Level 1 (*The Valley of Ironkeep*) Completion Checklist
- [x] **5-Wave Siege Director (`SIEGE_WAVES`):** Authored Waves 1–5 with timed prep countdowns, manual early launch, safe multi-flank spawning, and `+510 Gold` total bounties.
- [x] **Siege Engines (`Battering Ram` & `Catapult`):** Distinct targeting priorities, parabolic `boulder` projectiles, and `1.5`-tile splash damage.
- [x] **Structural Destruction & Breach-Flooding AI:** `< 45% HP` fire/smoke warnings, Keep `>= 50 HP` protection, collapse into rebuildable passable `RubblePatch` tiles, `15 HP` garrison fall damage, and instant enemy path clearing on collapse.
- [x] **Decoupled Audio Event Bus & Procedural SFX:** All `13` medieval `AudioEventKind` triggers wired cleanly across simulation modules and capped at `32` events for deterministic testing and offline Web Audio synthesis.
- [x] **Complete Winnable & Losable Loop:** Victory after Wave 5, Defeat if The Lord falls, frozen post-game state, and a leak-free `resetGame()` Play-Again loop.
