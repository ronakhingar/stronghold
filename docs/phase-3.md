# Phase 3 — Popularity Engine, Taxes, Rations, Fear vs. Good & Classic Medieval HUD

> **Level 1: *The Valley of Ironkeep***  
> Turning a working medieval economy into a true *Stronghold* (2001) castle simulator: balancing Granary rations, tax gold, Flower Gardens vs. Gallows, dynamic campfire immigration/emigration, and the classic 3-dock medieval HUD with an interactive isometric minimap and Scribe Book.

---

## 1. Overview: The *Stronghold* Popularity Tug-of-War

In Phase 2, peasants happily worked forever as long as you built workshops and Hovels. Real *Stronghold* (2001) adds the genius twist that turns castle building into an unforgettable balancing act: **Popularity (`0 – 100`)**.

Think of Popularity as a **tug-of-war ledger** settled every **`5` simulated seconds** (`POPULARITY_CYCLE_SECONDS = 5`, or `100` simulation ticks at `20 Hz`). On every cycle, four forces pull your score up or down:

```text
totalDelta = foodRations + foodVariety + taxes + fearFactor
newScore   = clamp(score + totalDelta, 0, 100)
```

```mermaid
flowchart LR
    Food["Granary Rations\n(-8 to +4)"] --> Ledger["5-Second Popularity Cycle\ntotalDelta = sum of 4 modifiers"]
    Variety["Food Variety\n(Apples + Bread = +2)"] --> Ledger
    Taxes["Keep Tax Rate\n(-10 to +3)"] --> Ledger
    Fear["Fear vs. Good Factor\n(-10 to +10)"] --> Ledger

    Ledger --> Score["Popularity Score (0 - 100)"]
    Score -->|"> 50 & space available"| Immigrate["Campfire Immigration\n(4.0s -> 2.2s)"]
    Score -->|"= 50"| Stable["Steady Equilibrium"]
    Score -->|"< 50 & pop > 1"| Emigrate["Peasant Emigration\n(5.0s -> 2.5s)"]
```

### Why This Tug-of-War Creates Deep Strategy
Because every lever trades one resource for another, there is no single "always right" setting — you actively play the four sliders against each other:
- **Feast-Funded Taxation (Gold Engine):** Serve **Double Rations** (`+4`) while keeping both Apples and Bread stocked (**Food Variety** `+2`) for `+6` morale — then crank your Keep up to **High Taxes** (`-6`, **`+1.5 Gold / peasant`**). Your net Popularity delta is **`0`**, your people stay happy, and your treasury fills rapidly to pay for armies and monuments!
- **Iron-Fisted Industry (Fear Economy):** Build **5 Gallows** (`fearFactor = +5`) to drive every woodcutter, mason, farmer, miller, and baker at **`1.30x` speed** (both walking *and* working!). The morale price is **`-10`**, so you offset it with **Double Rations** (`+4`), **Food Variety** (`+2`), and **Generous Bribes** (`+3`) — or temporarily burn through surplus Popularity above `50` during a rush build.
- **Garden Paradise (Good Economy):** Surround your Keep with **Flower Gardens** (`fearFactor = -5`, **`+10` morale**) so you can levy **Cruel Taxes** (`-10`) at net `0` morale — trading away `-15%` worker speed (`0.85x`) for effortless royal income.

### Starting Popularity State (`createInitialPopularity`)
Inside [`src/sim/popularity.ts`](../src/sim/popularity.ts) and [`src/sim/engine.ts`](../src/sim/engine.ts), every new match begins in a welcoming, gently rising state:

| Field | Initial Value | Why It Starts Here |
| --- | :---: | --- |
| `score` | **`65`** | Comfortably above the `50` threshold so new Hovels immediately attract peasants |
| `rationLevel` | **`'full'`** | Neutral `0` morale modifier; consumes `0.5` food/peasant per cycle |
| `taxLevel` | **`'no_tax'`** | Gentle `+1` goodwill bonus while you set up your initial economy |
| `fearFactor` | **`0`** | Balanced castle (`workSpeedMultiplier = 1.00x`, `0` morale modifier) |
| `foodTypesAvailable` | **`2`** | Starting Granary holds `24 Apples` and `12 Bread`, activating `+2` Food Variety |
| `breakdown` | `{ foodRations: 0, foodVariety: 2, taxes: 1, fearFactor: 0, totalDelta: +3 }` | Net **`+3` per 5s cycle**, naturally climbing into `happy` (`>= 70`) on Cycle 2 |
| `scribeMood` | **`'neutral'`** | `65` sits in the `50 – 69` neutral band (`happy` unlocks at `70`) |
| `lastAlert` | `'Your people are content, My Lord.'` | Calm opening dispatch in the Scribe Book |

### Per-Tick Execution Order (`GameEngine.runTick`)
Inside [`src/sim/engine.ts`](../src/sim/engine.ts), every fixed `0.05 s` (`20 Hz`) tick runs:
1. `tickEconomy(this.state, FIXED_DT)` — moves workers (scaled by `workSpeedMultiplier`), advances harvest/craft timers, reconciles building worker links, and ages visual effects.
2. `tickPopularity(this.state, FIXED_DT)` — syncs live metrics via `refreshPopularityMetrics`, runs the 5-second ration/tax/score cycle whenever `cycleTimer >= 5`, and steps the dynamic immigration/emigration timer.

In addition, calling `engine.setRationLevel(level)`, `engine.setTaxLevel(level)`, `placeBuilding(...)`, or `demolishBuilding(...)` invokes `refreshPopularityMetrics(state)` **immediately**, so the Scribe Book's breakdown and speed multiplier update on the very same frame without waiting up to 5 seconds for the next cycle.

---

## 2. Rations, Food Variety & Starvation

In Phase 2, Apples and Bread piled up in the Granary forever. In Phase 3, your peasants actually **eat** every `5` seconds — and notice both *how much* and *how varied* their meals are.

### Exact `RationLevel` Tiers (`RATION_CONFIG`)
Defined in [`src/sim/popularity.ts`](../src/sim/popularity.ts):

| `RationLevel` | Label | `foodPerPeasant` (per 5s cycle) | `popularityMod` | Food Consumed at Pop `8` (`Math.ceil(pop * rate)`) | Food Consumed at Pop `16` |
| --- | --- | :---: | :---: | :---: | :---: |
| `'none'` | **No Rations** | `0` | **`-8`** | `0` | `0` |
| `'half'` | **Half Rations** | `0.25` | **`-4`** | `2` | `4` |
| `'full'` | **Full Rations** | `0.5` | **`0`** | `4` | `8` |
| `'double'` | **Double Rations** | `1.0` | **`+4`** | `8` | `16` |

Total food required on a cycle (whenever `rationLevel !== 'none'` and `population > 0`) is rounded **up** with `Math.ceil`:

```ts
const needed = Math.ceil(state.population * RATION_CONFIG[state.popularity.rationLevel].foodPerPeasant);
```

Using `Math.ceil` guarantees that even a tiny population on `half` rations (`0.25`) still consumes at least `1` unit of food per cycle rather than eating for free through rounding.

### Even Consumption & the `+2` Food Variety Bonus
A subtle game-design trap in naive implementations is consuming all Apples first and only touching Bread afterward — which would artificially wipe out one food type and rob the player of their variety bonus.

`consumeGranaryFood(state, needed)` in [`src/sim/popularity.ts`](../src/sim/popularity.ts) solves this cleanly:
1. When **both** `apples > 0` and `bread > 0`, it splits `needed` right down the middle:
   - `largerShare = Math.ceil(remaining / 2)`
   - `smallerShare = remaining - largerShare`
2. Whichever stock is currently larger (`apples >= bread` vs. `bread > apples`) pays `largerShare`, and the smaller stock pays `smallerShare`.
3. If either stock runs dry before fulfilling its share, any remaining `needed` falls back cleanly to whichever food type still has units left.

**Result:** At starting supplies (`24 Apples`, `12 Bread`) and `Full Rations` (`4` food/cycle for `8` peasants), your castle eats `2 Apples` and `2 Bread` — preserving both food types in the Granary for as long as possible!

Because `foodTypesAvailable = (apples > 0 ? 1 : 0) + (bread > 0 ? 1 : 0)`:
- **`2` food types stocked (Apples + Bread):** **`+2` Food Variety bonus** every cycle.
- **`1` or `0` food types stocked:** **`0` Food Variety bonus**.

> **Design Insight:** This rewards investing in Phase 2's 3-stage **Wheat → Flour → Bread** chain alongside simple **Apple Orchards** — not only does Bread deliver a `1 → 8` food multiplier, keeping both chains running grants a permanent `+2` morale boost worth an entire Low Tax tier!

### Empty-Granary Starvation Override (`-8`) & Scribe Alert
Setting `Double Rations` (`+4`) does nothing if your Granary shelves are bare:
- **Live Breakdown Preview (`evaluatePopularityBreakdown`):** Whenever `rationLevel !== 'none'` and `apples + bread <= 0`, `starving` is `true` and `foodRations` is forced to **`-8`** (and `foodVariety` drops to `0`).
- **Mid-Cycle Shortfall Override (`tickPopularity`):** Even if the Granary had `2` Apples left when `8` were needed, `consumeGranaryFood` returns `{ shortfall: true }`, overriding `effectiveFoodRations` to **`-8`** for that cycle.
- **Scribe Danger Alert:** Whenever food hits `0` during a rationed cycle (`apples + bread <= 0`), the engine fires:
  ```ts
  pushScribeAlert(state, 'danger', 'The Granary is empty, My Lord!');
  ```
- **Anti-Spam Deduplication:** `pushScribeAlert` ignores identical alert messages within **`ALERT_DEDUPE_TICKS = 100` ticks** (`5.0 s`) and caps the alert log at the **`8` most recent entries** (`MAX_SCRIBE_ALERTS = 8`), keeping the Scribe ticker readable instead of flooding it.

---

## 3. Taxation & Treasury Economics

Every `5` seconds, your Keep's tax collector makes rounds across the castle based on your current `population` and `taxLevel`.

### Exact `TaxLevel` Tiers (`TAX_CONFIG`)
Defined in [`src/sim/popularity.ts`](../src/sim/popularity.ts):

| `TaxLevel` | Label | `goldPerPeasant` (per 5s cycle) | `popularityMod` | Gold Delta at Pop `8` (`Math.round(pop * rate)`) | Gold Delta at Pop `16` |
| --- | --- | :---: | :---: | :---: | :---: |
| `'generous_bribe'` | **Generous Bribe** | **`-0.5`** | **`+3`** | `-4 Gold` | `-8 Gold` |
| `'no_tax'` | **No Taxes** | **`0`** | **`+1`** | `0 Gold` | `0 Gold` |
| `'low_tax'` | **Low Taxes** | **`+0.5`** | **`-2`** | `+4 Gold` | `+8 Gold` |
| `'average_tax'` | **Average Taxes** | **`+1.0`** | **`-4`** | `+8 Gold` | `+16 Gold` |
| `'high_tax'` | **High Taxes** | **`+1.5`** | **`-6`** | `+12 Gold` | `+24 Gold` |
| `'cruel_tax'` | **Cruel Taxes** | **`+2.2`** | **`-10`** | `+18 Gold` *(from `17.6`)* | `+35 Gold` *(from `35.2`)* |

### Gold Rounding & Floating Keep Popups
Gold flow per cycle is computed with standard nearest-integer rounding:

```ts
const rawGold = Math.round(state.population * TAX_CONFIG[state.popularity.taxLevel].goldPerPeasant);
```

- When `rawGold > 0`, the treasury increases (`state.resources.gold += rawGold`), `state.popularity.lastGoldDelta` records the exact intake for the HUD, and `emitTaxPopup` spawns a `1.4 s` floating `+<N> Gold` popup right over the center of the **Stone Keep** so you visually *see* taxes rolling in every cycle.
- Notice how tax revenue scales linearly with **Population**: expanding from `8` peasants (Keep only) to `24` peasants (Keep + 2 Hovels) triples your gold output at the exact same popularity penalty!

### Zero-Gold Generous Bribe Fallback
What happens if you leave taxes on **Generous Bribe** (`-0.5 Gold/peasant`, `+3` morale) and your treasury hits `0 Gold`?
1. **No Debt Exploit:** In `tickPopularity`, bribes only spend what is actually in the coffers:
   ```ts
   const payable = Math.min(state.resources.gold, -rawGold);
   state.resources.gold -= payable;
   state.popularity.lastGoldDelta = payable === 0 ? 0 : -payable;
   ```
   Treasury gold can **never** go negative.
2. **No Free Morale:** In `evaluatePopularityBreakdown`, if `taxLevel === 'generous_bribe' && state.resources.gold <= 0`, the `taxes` popularity modifier automatically falls back from `+3` to **`0`**. Empty promises don't buy peasant loyalty!

---

## 4. Fear vs. Good Factor (`Flower Garden` & `Gallows`)

One of *Stronghold*'s most memorable mechanics is choosing what kind of medieval ruler you want to be — beloved or feared. Phase 3 adds two `1 × 1` Town structures to `BUILDING_DEFS` ([`src/sim/buildings.ts`](../src/sim/buildings.ts)):

| Structure | Type ID | Category | Footprint | Resource Cost | Demolition Refund (`50%`) | Max HP | Terrain Rule | Effect per Structure |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- | --- |
| **Flower Garden** | `flower_garden` | `town` | `1 × 1` | **`20 Gold`** | `10 Gold` | `80` | `any_buildable` | `-1` Fear (`+1` Good) → **`+2` Pop**, relaxed pace |
| **Gallows** | `gallows` | `town` | `1 × 1` | **`10 Wood + 25 Gold`** | `5 Wood + 12 Gold` | `140` | `any_buildable` | `+1` Fear → **`-2` Pop**, **`+6%` worker speed** |

*(Both structures require `0` workers and add `0` housing cap, and immediately trigger `refreshPopularityMetrics(state)` when built or demolished.)*

### Clamping, Popularity Impact & Worker Speed Formula (`computeFearFactor`)
Inside [`src/sim/popularity.ts`](../src/sim/popularity.ts):

```ts
const rawFear = gallowsCount - flowerGardenCount;
const fearFactor = clamp(rawFear, -5, 5);
const popularityMod = fearFactor === 0 ? 0 : -fearFactor * 2;
const workSpeedMultiplier = clamp(Number((1 + fearFactor * 0.06).toFixed(2)), 0.85, 1.3);
```

Here is the complete lookup table across all 11 clamped Fear/Good levels:

| `fearFactor` | Alignment | Net Structures | Popularity Impact (`-fearFactor * 2`) | `workSpeedMultiplier` (`clamp(1 + 0.06f, 0.85, 1.30)`) | Effective Peasant Walk Speed (`2.6 × mult`) |
| :---: | --- | --- | :---: | :---: | :---: |
| **`-5`** | Max Good | `5+` net Flower Gardens | **`+10`** | **`0.85x`** *(clamped)* | `2.21 tiles/s` |
| **`-4`** | Strong Good | `4` net Flower Gardens | **`+8`** | **`0.85x`** *(clamped)* | `2.21 tiles/s` |
| **`-3`** | Good | `3` net Flower Gardens | **`+6`** | **`0.85x`** *(clamped)* | `2.21 tiles/s` |
| **`-2`** | Mild Good | `2` net Flower Gardens | **`+4`** | **`0.88x`** | `2.29 tiles/s` |
| **`-1`** | Slight Good | `1` net Flower Garden | **`+2`** | **`0.94x`** | `2.44 tiles/s` |
| **`0`** | Neutral | Balanced | **`0`** | **`1.00x`** | `2.60 tiles/s` |
| **`+1`** | Slight Fear | `1` net Gallows | **`-2`** | **`1.06x`** | `2.76 tiles/s` |
| **`+2`** | Mild Fear | `2` net Gallows | **`-4`** | **`1.12x`** | `2.91 tiles/s` |
| **`+3`** | Fear | `3` net Gallows | **`-6`** | **`1.18x`** | `3.07 tiles/s` |
| **`+4`** | Strong Fear | `4` net Gallows | **`-8`** | **`1.24x`** | `3.22 tiles/s` |
| **`+5`** | Max Fear | `5+` net Gallows | **`-10`** | **`1.30x`** *(max)* | `3.38 tiles/s` |

> **Hidden Strategic Sweet Spot:** Look at rows `-3`, `-4`, and `-5`: because `workSpeedMultiplier` floors at **`0.85x`**, Flower Gardens #4 and #5 award an extra **`+4` Popularity** (`+6 → +10`) with **zero additional speed slowdown**! Going all-in on `+5` Good (`100 Gold` total) is remarkably cost-effective.

### How `workSpeedMultiplier` Drives the Physical Economy
In [`src/sim/economy.ts`](../src/sim/economy.ts), `workSpeedMultiplier` does not just tweak a hidden spreadsheet number — it speeds up (or relaxes) every physical action in the castle:
- **Movement (`advancePeasantMovement`):** Scales walking speed (`effectiveSpeed = peasant.speed * speedMult`) and stride animation cadence (`peasant.animTimer += dt * speedMult`).
- **Harvesting & Crafting (`updateWoodcutter`, `updateMason`, `updateFarmWorker`, `updateProcessorWorker`):** Scales `workDt = dt * speedMult`, shortening tree chopping (`2.2 s`), stone quarrying (`2.6 s`), apple/wheat growing (`2.5 s` / `3.0 s`), windmill grinding (`2.0 s`), and bread baking (`2.2 s`).

Comparing `0.85x` (Good) against `1.30x` (Max Fear), a feared castle produces goods **`1.30 / 0.85 ≈ 53%` faster** across the entire walk + work loop!

---

## 5. Dynamic Immigration, Emigration & Scribe Moods

In Phase 2, peasants spawned at the campfire on a fixed `4.0 s` clock whenever `population < housingCap`. In Phase 3, **Popularity governs the heartbeat of your population** around the iconic **50-Popularity threshold**.

### The 50-Popularity Threshold & Dynamic Intervals
Inside `tickPopularity` ([`src/sim/popularity.ts`](../src/sim/popularity.ts)):

1. **Immigration (`score > 50` and `population < housingCap`):**
   - New idle peasants spawn around the campfire (`spawnCampfirePeasant`) at an interval interpolated linearly from **`4.0 s`** down to **`2.2 s`**:
     ```ts
     function getImmigrationInterval(score: number): number {
       if (score <= 65) return 4.0;
       if (score >= 85) return 2.2;
       const t = (score - 65) / 20;
       return 4.0 - t * (4.0 - 2.2);
     }
     ```
   - At `score = 51 .. 65`: **`4.0 s`** per newcomer.
   - At `score = 75`: **`3.1 s`** per newcomer.
   - At `score = 85 .. 100`: **`2.2 s`** per newcomer *(nearly 2x faster castle growth!)*.

2. **Equilibrium (`score === 50`, or at `housingCap` / floor `1`):**
   - `immigrationTimer` resets to `0`. Nobody arrives and nobody leaves.

3. **Emigration (`score < 50` and `population > 1`):**
   - Unhappy peasants pack up and leave the valley (`emigrateOnePeasant`) at an interval interpolated linearly from **`5.0 s`** down to **`2.5 s`**:
     ```ts
     function getEmigrationInterval(score: number): number {
       if (score >= 35) return 5.0;
       if (score <= 25) return 2.5;
       const t = (score - 25) / 10;
       return 2.5 + t * (5.0 - 2.5);
     }
     ```
   - At `score = 35 .. 49`: **`5.0 s`** per departure (warning phase).
   - At `score = 30`: **`3.75 s`** per departure.
   - At `score = 0 .. 25`: **`2.5 s`** per departure (mass exodus!).
   - **Soft-Lock Protection:** Emigration stops at **`population === 1`**, ensuring one last loyal subject remains so you can always recover from a crisis.

### Worker Cleanup Invariants (`emigrateOnePeasant`)
Removing a live peasant from an active economy could easily leave broken references ("dangling worker IDs") that permanently lock a Woodcutter's Hut or Windmill at full worker slots with nobody actually working. `emigrateOnePeasant` enforces strict invariants:
1. **Smart Selection Priority:**
   - First chooses an **idle campfire peasant** (`state === 'idle_campfire'`), so your working economy isn't disrupted if spare peasants exist.
   - Second chooses any **unassigned peasant** (`assignedBuildingId === null`).
   - Only if every peasant is actively employed does it remove the last peasant in `state.peasants`.
2. **Zero Dangling `workerIds` Guarantee:**
   - Unlinks `removed.id` from its `assignedBuildingId`'s `workerIds` array, and performs a **defensive full sweep** across all `state.buildings` to guarantee `removed.id` does not linger anywhere.
   - Syncs `state.population = state.peasants.length` and dispatches:
     ```ts
     pushScribeAlert(state, 'warn', 'People are leaving the castle, My Lord!');
     ```
   - As a second safety net, `tickEconomy` also reconciles every `building.workerIds` list against live `peasantIds` on every single tick (`src/sim/economy.ts`).

### Scribe Mood Brackets (`getScribeMood`)
Your royal Scribe reacts continuously to `state.popularity.score` across four distinct mood brackets:

| Score Bracket | `ScribeMood` | Emotional Expression & Castle Status |
| :---: | :---: | --- |
| **`>= 70`** | **`happy`** | Beaming Scribe — thriving morale, rapid campfire arrivals (`3.55 s → 2.2 s`) |
| **`50 – 69`** | **`neutral`** | Calm, attentive Scribe — content people (starting score `65`), steady growth above `50` |
| **`30 – 49`** | **`worried`** | Furrowed brow — popularity has dipped below `50` and peasants are starting to depart (`5.0 s → 3.75 s`) |
| **`< 30`** | **`angry`** | Alarmed / scowling Scribe — severe unrest, empty granary or cruel taxation, rapid exodus (`< 3.75 s → 2.5 s`) |

---

## 6. Classic Medieval HUD & Interactive Minimap

To capture the unmistakable feel of *Stronghold* (2001), Phase 3 replaces the Phase 2 prototype bottom bar with a **classic 3-dock medieval parchment-and-stone command deck** anchored along the bottom of the screen:

```text
+---------------------------------------------------------------------------------------------------+
|  TOP BAR: Ironkeep Crest | Speed (Pause / 1x / 2x) | Live Stockpile, Granary, Treasury & Pop HUD  |
+---------------------------------------------------------------------------------------------------+
|                                                                                                   |
|                           2.5D Isometric Valley Viewport (Canvas)                                 |
|                                                                                                   |
+------------------------+----------------------------------------+---------------------------------+
|   LEFT DOCK            |             CENTER DOCK                |           RIGHT DOCK            |
|   Isometric Minimap    |          Tabbed Build Bar              |          Scribe Book            |
|  - Diamond 48x48 map   |  - Tabs: Industry | Food | Town/Morale |  - Animated Scribe Portrait     |
|  - Terrain, buildings, |  - All 9 buildables w/ live costs      |  - 0-100 Score & +/- Delta      |
|    peasants & camera   |  - Demolish (50% refund) & Cancel      |  - 4-Row Popularity Breakdown   |
|  - Click/Drag-to-Pan   |  - Hover Tile / Building Inspector     |  - Ration & Tax Controls        |
|                        |                                        |  - Live Scribe Alert Ticker     |
+------------------------+----------------------------------------+---------------------------------+
```

### 1. Left Dock — Interactive Isometric Minimap
- **True Isometric Diamond Projection:** Renders the entire `48 × 48` valley rotated into a compact isometric diamond matching the main canvas orientation — coloring meadow grass, fertile valley loam, woodlands, stone outcrops, winding river water, and sandy riverbanks.
- **Live Entity Overlay:** Draws every placed structure footprint (Keep, Stockpile, Granary, Farms, Workshops, Gardens, Gallows) and active peasant dots in real time, framed by a bright **viewport rectangle** showing the exact area currently visible through `IsoCamera`.
- **Click-to-Pan & Drag-to-Pan:** Clicking or dragging anywhere on the minimap maps the pointer position back from minimap space to valley grid coordinates and smoothly centers `IsoCamera` on that location — making it effortless to jump between your central Keep, outer quarries, and valley orchards.

### 2. Center Dock — Tabbed Medieval Build Bar
Instead of crowding every structure into a single flat toolbar, the center dock mirrors *Stronghold*'s category tabs across all **9 player-buildable structures**:
- **Industry Tab:** Woodcutter's Hut (`5 Wood`), Stone Quarry (`20 Wood`)
- **Food Tab:** Apple Orchard (`8 Wood`), Wheat Farm (`15 Wood`), Windmill (`20 Wood`), Bakery (`12 Wood`)
- **Town & Morale Tab:** Hovel (`8 Wood`), Flower Garden (`20 Gold`), Gallows (`10 Wood, 25 Gold`)
- **Utility Controls:** Quick access to **Demolish** (50% resource refund, core structures protected) and clear-tool / inspector feedback, with live cost badges showing affordability against `state.resources`.

### 3. Right Dock — The Scribe Book (Animated Portrait, Ledger & Alert Ticker)
Inspired by *Stronghold*'s iconic open leather-bound ledger in the bottom-right corner:
- **Animated Scribe Portrait:** Dynamically reflects `state.popularity.scribeMood` (`happy`, `neutral`, `worried`, `angry`) with expressive medieval portrait artwork right next to the bold `0 – 100` Popularity readout and trend delta (`+3`, `0`, `-7`, etc.).
- **Live 4-Factor Breakdown & Fear Meter:** Displays exact per-cycle values for **Rations**, **Food Variety**, **Taxes**, and **Fear/Good**, along with the active `workSpeedMultiplier` (`0.85x – 1.30x`) and `lastGoldDelta`.
- **Direct Granary & Keep Policy Controls:** Interactive selectors bound straight to `engine.setRationLevel(...)` (`No / Half / Full / Double`) and `engine.setTaxLevel(...)` (`Bribe / No Tax / Low / Average / High / Cruel`) so you can steer the tug-of-war on the fly.
- **Live Scribe Alert Ticker:** Displays the latest dispatches from `state.popularity.alerts` (up to `8` recent deduplicated messages, styled by `info`, `warn`, and `danger`) — immediately warning you *"The Granary is empty, My Lord!"* or *"People are leaving the castle, My Lord!"*.

---

## 7. Phase 3 Tests & Next Steps

### Phase 3 Automated Verification (`tests/phase3.test.ts`)
All **10 / 10 headless simulation tests** across 6 test suites in [`tests/phase3.test.ts`](../tests/phase3.test.ts) pass in **~30 ms** (`193 ms` total Vitest run), validating every constant, formula, edge case, and worker invariant:

| Test Suite | Tests | Verified Behavior | Status |
| --- | :---: | --- | :---: |
| **Initial Popularity State** | `1` | Starts at `score = 65`, `full` rations, `no_tax`, `fearFactor = 0`, `workSpeedMultiplier = 1.0`, `foodTypesAvailable = 2`, `scribeMood = 'neutral'`, and exact breakdown `{ foodRations: 0, foodVariety: 2, taxes: 1, fearFactor: 0, totalDelta: 3 }` | PASS |
| **Food Rations, Consumption & Starvation Alerts** | `2` | Verifies all 4 `RationLevel` modifiers (`-8, -4, 0, +4`), `Math.ceil(pop * rate)` consumption, even Apple/Bread splitting (`|applesUsed - breadUsed| <= 1`), empty-Granary `-8` starvation override even on `double` rations, `'The Granary is empty'` `danger` alert emission, and 100-tick alert deduplication | PASS |
| **Food Variety Bonus** | `1` | Confirms `+2` bonus when both Apples and Bread are stocked (`foodTypesAvailable = 2`) and `0` when only Apples, only Bread, or neither remain | PASS |
| **Tax Tiers & Treasury Flow** | `2` | Verifies all 6 `TaxLevel` modifiers (`+3, +1, -2, -4, -6, -10`), `Math.round(pop * goldPerPeasant)` gold changes & `lastGoldDelta`, and zero-gold `generous_bribe` fallback (treasury stays `0`, `taxes` modifier falls back to `0`) | PASS |
| **Fear vs. Good Buildings & Work Speed Multiplier** | `2` | Enforces `Flower Garden` (`20 Gold`) and `Gallows` (`10 Wood + 25 Gold`) costs, verifies clamping at `[-5, +5]` (`+10` / `-10` morale) and `[0.85x, 1.30x]` speed, and proves end-to-end that an identical Apple Orchard yields strictly more apples over `25 s` under 5 Gallows (`1.30x`) than under 3 Flower Gardens (`0.85x`) | PASS |
| **Dynamic Immigration & Emigration** | `2` | Confirms campfire immigration fills a newly built Hovel from `8 → 16` peasants while climbing into `happy` (`>= 70`), and verifies `cruel_tax + none` rations crash popularity into `angry` (`< 30`), trigger emigration (`population < 8`, floored `>= 1`) with `'People are leaving the castle'` alert, and leave **zero dangling `building.workerIds`** even when all 8 peasants were employed | PASS |

---

### Preview of Phase 4 — Stone Walls, Gatehouses, Towers, Weapons, Barracks & Elevation Combat
With a thriving, self-sustaining economy and a full popularity-and-treasury loop powering your castle, **Phase 4** turns *Ironkeep* from a peaceful valley settlement into a true **medieval siege fortress**:
1. **Castle Fortifications:** Drag-and-build crenelated **Stone Walls**, operable **Gatehouses** (open/close to let peasants haul safely or seal out raiders), and elevated **Lookout & Square Towers** funded by your Phase 2 Stone Quarry!
2. **Weapons Industry & Barracks:** New physical crafting chains (**Armoury**, **Fletcher's Workshop**, **Poleturner**) turning Timber into **Bows** and **Spears**, plus a **Barracks** that equips idle campfire peasants (funded by your Phase 3 tax **Gold**) into **Archers** and **Spearmen**.
3. **Elevation Combat & Enemy Raiding Waves:** Classic *Stronghold* **high-ground combat math** — Archers stationed atop Stone Walls and Towers gain extended firing range and bonus arrow damage as enemy raiding parties ford the river and march on your Keep!
