# Phase 2 — Castle Core, 8-Way A* Pathfinding & Physical Logistics Economy

> **Level 1: *The Valley of Ironkeep***  
> Bringing *Stronghold* (2001)'s signature physical economy to life: real peasants, deterministic 8-directional A* navigation, multi-stage supply chains, and living medieval animations.

---

## 1. Overview: *Stronghold*'s Physical Logistics Economy

In most classic RTS games (*StarCraft*, *Age of Empires*, *Command & Conquer*), resources are either dropped off once at a nearby drop-site or tick upward passively like a global spreadsheet. *Stronghold* (2001) broke that mold with a deceptively brilliant rule: **nothing teleports**.

Every single log, stone block, sack of flour, and loaf of bread exists because a real peasant physically walked from the castle campfire to a workplace, spent time crafting or harvesting, hoisted the cargo onto their shoulders, and walked it all the way back to the **Stockpile** or **Granary**.

### Why Physical Logistics Turns Castle Layout Into Strategy
Because peasants walk at a fixed ground speed (`DEFAULT_PEASANT_SPEED = 2.6 tiles/sec`), **walking distance directly controls economic output**:
- Place a **Woodcutter's Hut** right on the edge of the forest near your **Stockpile**, and your woodcutter finishes round trips in seconds. Put it far across the valley, and most of their day is spent hiking.
- Place a **Windmill** and **Bakery** right next to the **Stockpile** and **Granary**, and you create a tight medieval industrial hub where Millers and Bakers spend their time grinding and baking instead of hauling sacks across open fields.
- Clear-cutting a forest tile (`tile.wood` dropping to `0`) literally transforms that tile into buildable `grass` — simultaneously pushing woodcutters deeper into the woods *and* opening fresh land for Hovels and workshops.

### Starting Castle Core (`initializeCastleCore`)
When a fresh match starts on *The Valley of Ironkeep* (`48 × 48`, `seed = 1066`, `keepSite = (24, 24)`), [`src/sim/buildings.ts`](../src/sim/buildings.ts) places the three core castle structures on the flat central grass plateau with zero overlap:

| Core Landmark | Footprint | Grid Position (`keepSite = (24, 24)`) | Role |
| --- | :---: | :---: | --- |
| **Stone Keep** (`keep`) | `3 × 3` | `(23, 23)` (`keepSite - 1, -1`) | Seat of your lordship; provides initial `+8` housing cap |
| **Stockpile** (`stockpile`) | `3 × 3` | `(19, 25)` (`keepSite - 5, +1`) | Open walkable timber pad for Wood, Stone, Wheat, and Flour |
| **Granary** (`granary`) | `2 × 2` | `(27, 21)` (`keepSite + 3, -3`) | Raised food storehouse for Apples and Bread |
| **Castle Campfire** | `1 × 1` | `(27, 25)` (`keepSite + 3, +1`) | Gathering hearth with 8 seated offsets (`CAMPFIRE_SEAT_OFFSETS`) for idle peasants |

Your lordship begins with **8 idle peasants** seated around the campfire (`population = 8`, `housingCap = 8`) and starter castle supplies:
- **Stockpile & Treasury:** `120 Wood`, `40 Stone`, `200 Gold`, `0 Wheat`, `0 Flour`
- **Granary:** `24 Apples`, `12 Bread`

Whenever you build a **Hovel** (`+8` housing cap), new peasants automatically arrive at the campfire every **4 simulated seconds** (`80 ticks` at `20 Hz`) until `population === housingCap`.

---

## 2. The Castle Core & Building Catalog

Phase 2 defines **10 medieval structures** in `BUILDING_DEFS` ([`src/sim/buildings.ts`](../src/sim/buildings.ts)): **3 core pre-placed structures** and **7 player-buildable structures**.

| Structure | Type ID | Category | Footprint | Wood Cost | Worker Slots | Max HP | Terrain Placement Rule | Output / Function |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- | --- |
| **Stone Keep** | `keep` | `core` | `3 × 3` | Core *(pre-placed)* | `0` | `1200` | `any_buildable` | Anchors the castle; `+8` housing cap; non-demolishable |
| **Stockpile** | `stockpile` | `core` | `3 × 3` | Core *(pre-placed)* | `0` | `400` | `any_buildable` | Walkable timber pad storing **Wood, Stone, Wheat, Flour**; non-demolishable |
| **Granary** | `granary` | `core` | `2 × 2` | Core *(pre-placed)* | `0` | `350` | `any_buildable` | Raised storehouse protecting **Apples & Bread**; non-demolishable |
| **Hovel** | `hovel` | `town` | `2 × 2` | `8` Wood | `0` | `180` | `any_buildable` *(all tiles buildable)* | Peasant cottage adding **`+8` housing capacity** |
| **Woodcutter's Hut** | `woodcutter` | `industry` | `2 × 2` | `5` Wood | `1` (`woodcutter`) | `160` | `any_buildable` *(all tiles buildable)* | Chops nearby reachable trees → **`+4` Wood / haul** (`2.2 s`) → Stockpile |
| **Stone Quarry** | `quarry` | `industry` | `3 × 3` | `20` Wood | `2` (`mason`) | `300` | `stone` *(`>= 2` stone tiles, no water)* | Mines outcrop tiles under footprint → **`+6` Stone / haul** (`2.6 s`) → Stockpile |
| **Apple Orchard** | `apple_orchard` | `food` | `3 × 3` | `8` Wood | `1` (`orchard_farmer`) | `160` | `fertile` *(`>= 5` fertile tiles, no water/stone)* | Grows & harvests apples (`2.5 s`) → **`+6` Apples / haul** → Granary |
| **Wheat Farm** | `wheat_farm` | `food` | `3 × 3` | `15` Wood | `1` (`wheat_farmer`) | `160` | `fertile` *(`>= 5` fertile tiles, no water/stone)* | Grows & harvests wheat (`3.0 s`) → **`+4` Wheat / haul** → Stockpile |
| **Windmill** | `mill` | `food` | `2 × 2` | `20` Wood | `2` (`miller`) | `260` | `any_buildable` *(all tiles buildable)* | Fetches `1` Wheat from Stockpile → grinds (`2.0 s`) → **`+2` Flour** → Stockpile |
| **Bakery** | `bakery` | `food` | `2 × 2` | `12` Wood | `1` (`baker`) | `220` | `any_buildable` *(all tiles buildable)* | Fetches `1` Flour from Stockpile → bakes (`2.2 s`) → **`+4` Bread** → Granary |

> **Design Note:** Notice that building all 7 structures once costs `8 + 5 + 20 + 8 + 15 + 20 + 12 = 88 Wood`, leaving `32 Wood` from your `120 Wood` starting Stockpile — enough to establish a complete medieval economy on Day 1 while still rewarding early Woodcutters.

### Placement Validation & Demolition Rules
Every placement attempt passes through a 5-stage validator (`canPlaceBuilding`):
1. **Buildable Check:** Coordinates must be integers and `def.buildableByPlayer` must be `true` (core structures cannot be manually placed).
2. **Map Bounds:** Entire `width × height` footprint must sit within `0 .. map.width` and `0 .. map.height`.
3. **Zero Overlap:** Footprint must not intersect any existing building or the castle `campfire` tile.
4. **Terrain Rules:**
   - No footprint tile may ever be `water`.
   - `any_buildable` structures require every tile to have `tile.buildable === true`.
   - `stone` (Quarry) requires at least **`2` stone outcrop tiles** inside its `3 × 3` footprint.
   - `fertile` (Apple Orchard, Wheat Farm) requires at least **`5` fertile valley tiles** inside its `3 × 3` footprint and rejects rocky `stone` tiles.
5. **Resource Cost:** Player must have enough resources in `state.resources`. On success, `placeBuilding` deducts the cost, recalculates `housingCap`, and spawns a `0.9 s` construction `dust` puff.

**Demolition (`demolishBuilding` / `demolishAt`):**
- Core buildings (`keep`, `stockpile`, `granary`) are permanently protected and refuse demolition.
- Demolishing any player structure refunds **`50%` of its wood cost** (`Math.floor(cost * 0.5)` — e.g., Hovel `8 → +4 Wood`, Woodcutter `5 → +2 Wood`), recomputes `housingCap`, emits a `dust` effect, and immediately releases assigned workers (`role = 'idle'`, `state = 'returning_to_campfire'`) so they walk back to the hearth and can be reassigned elsewhere.

---

## 3. How 8-Directional A* Pathfinding Works

If peasants walked in straight lines toward their targets, they would walk straight through rivers, clip through the Keep, and get permanently wedged behind walls. [`src/sim/pathfinding.ts`](../src/sim/pathfinding.ts) implements a **deterministic, zero-allocation-friendly 8-directional A\* grid pathfinder** (`findPath`).

### How A* Thinks (in Plain English)
A* searches the tile grid by scoring every candidate tile with:

```text
f(n) = g(n) + h(n)
```

- **`g(n)` (Cost Paid So Far):** Exact distance walked from the start tile to tile `n`. Cardinal steps (`N/S/E/W`) cost **`1.0`**, diagonal steps cost **`√2 ≈ 1.4142`**, and stepping up or down terrain elevation adds a gentle **`0.15 × |Δelevation|`** slope penalty (`ELEVATION_PENALTY`) so peasants prefer flatter ground when routes are otherwise equal.
- **`h(n)` (Octile Heuristic — Estimated Remaining Cost):** Because peasants can move in 8 directions, Manhattan distance (`|dx| + |dy|`) overestimates diagonal paths and Euclidean distance slightly underestimates grid paths. Instead, we use the **Octile Distance** — the exact shortest distance on an unobstructed 8-way grid:

```ts
// src/sim/pathfinding.ts
const OCTILE_DIAG_DELTA = Math.SQRT2 - 1; // ≈ 0.41421356

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(dx, dy) + OCTILE_DIAG_DELTA * Math.min(dx, dy);
}
```

Because `octileHeuristic` is both **admissible** (never overestimates) and **consistent**, A* is guaranteed to find the optimal shortest path while expanding far fewer tiles than Dijkstra's algorithm.

### Deterministic Binary Min-Heap (`DeterministicMinHeap`)
At every step, A* must pull the lowest-`f` tile from the open frontier. Scanning a plain JavaScript array takes `O(N)` per step; our custom **binary min-heap** performs `push` and `pop` in **`O(log N)`** time.

Even better, its comparator enforces strict **3-tier deterministic tie-breaking**:
1. Lower total score `f` (beyond `1e-9` floating-point epsilon)
2. Lower heuristic `h` (breaks ties in favor of tiles closer to the goal, producing straighter paths and fewer expansions)
3. Lower flat tile index `idx = y * width + x`

Combined with flat typed arrays (`Float64Array` for `gScore`, `Int32Array` for `cameFrom`, `Uint8Array` for `closed` and `solidMask`) and a `maxNodes = 2500` expansion budget, `findPath(state, start, goal)` is both blazing fast and **100% reproducible** across every browser and test run.

### Preventing Diagonal Corner-Cutting
A classic grid-pathfinding bug happens when a diagonal tile is walkable, even though the two orthogonal tiles beside it are blocked:

```text
  [ P ] [Water]       If peasant P steps diagonally SE to [ . ],
  [Keep][  .  ]       they visually slice right through the Keep corner and river!
```

Inside A*'s neighbor loop, every diagonal move `(cx, cy) → (cx + dx, cy + dy)` checks **both** adjacent cardinal tiles — `(cx + dx, cy)` and `(cx, cy + dy)`. If either orthogonal tile is impassable terrain (`water`, `stone`) or marked `1` in `solidMask`, the diagonal shortcut is rejected. Peasants cleanly step *around* castle corners, stone outcrops, and riverbanks without ever clipping.

### Stockpile Walkability, Building Access & Live Rerouting
- **Walkable Stockpile Pad (`isSolidBuilding`):** Every building except `stockpile` blocks movement (`solidMask[idx] = 1`). Just like in *Stronghold (2001)*, peasants can walk **directly onto the `3 × 3` Stockpile timber pad** to stack logs, stone blocks, wheat, and flour.
- **Perimeter Access Search (`findBuildingAccessTile`):** For solid buildings (Keep, Granary, Quarry, Mill, Bakery, Farms), workers can't step inside the walls. `findBuildingAccessTile` scans perimeter rings around the footprint (`ring 1..6`), preferring the closest walkable edge tile to the approaching peasant (applying a small `+0.05` tie-break penalty on outer corners so workers naturally walk up to the flat sides/doors).
- **Mid-Walk Rerouting (`advancePeasantMovement`):** If you drop a Hovel or Bakery right onto a peasant's active path, the movement loop detects `!isTileWalkable(state, nextWp.x, nextWp.y)` on the very next tick and re-runs A* around the new construction — and never falls back to walking over water.

---

## 4. Production Chains & Peasant State Machines

Every economic action in Phase 2 runs inside `tickEconomy(state, FIXED_DT)` ([`src/sim/economy.ts`](../src/sim/economy.ts)) at **`20 Hz`**.

### All 4 Physical Production Chains

```mermaid
flowchart LR
    Campfire["Castle Campfire (Idle Peasants)"] -->|"Auto-Assign"| WC["Woodcutter's Hut (1 Worker)"]
    Campfire -->|"Auto-Assign"| QR["Stone Quarry (2 Masons)"]
    Campfire -->|"Auto-Assign"| AO["Apple Orchard (1 Farmer)"]
    Campfire -->|"Auto-Assign"| WF["Wheat Farm (1 Farmer)"]
    Campfire -->|"Auto-Assign"| ML["Windmill (2 Millers)"]
    Campfire -->|"Auto-Assign"| BK["Bakery (1 Baker)"]

    subgraph Chain1 ["1. Timber Chain"]
        WC -->|"Walk to Forest & Chop 2.2s"| Tree["Reachable Forest Tile"]
        Tree -->|"Haul +4 Wood"| Stockpile["Stockpile (3x3 Walkable Pad)"]
    end

    subgraph Chain2 ["2. Stone Chain"]
        QR -->|"Mine Outcrop 2.6s -> Haul +6 Stone"| Stockpile
    end

    subgraph Chain3 ["3. Orchard Food Chain"]
        AO -->|"Grow 0..3 & Harvest 2.5s -> Haul +6 Apples"| Granary["Granary (2x2 Food Store)"]
    end

    subgraph Chain4 ["4. Three-Stage Bread Chain (1 Wheat -> 2 Flour -> 8 Bread)"]
        WF -->|"Grow 0..3 & Harvest 3.0s -> Haul +4 Wheat"| Stockpile
        Stockpile -->|"Fetch 1 Wheat"| ML
        ML -->|"Grind 2.0s -> Haul +2 Flour"| Stockpile
        Stockpile -->|"Fetch 1 Flour"| BK
        BK -->|"Bake 2.2s (Smoke) -> Haul +4 Bread"| Granary
    end
```

### Why the 3-Stage Bread Chain Is Worth the Investment
Compare the two food chains once your valley economy ramps up:
- **Apple Orchard** (`8 Wood`, `1` worker, `1` building): Instant, simple food — `1` harvest (`2.5 s`) delivers **`+6 Apples`** directly to the Granary.
- **Bread Chain** (`Wheat Farm 15 + Windmill 20 + Bakery 12 = 47 Wood`, `4` workers): Each `1` Wheat grinds into **`2` Flour**, and each `1` Flour bakes into **`4` Bread** — a **`1 → 8` food multiplier**! A single `+4 Wheat` farm harvest turns into **`8 Flour` → `32 Bread`**, feeding a huge medieval population from just a handful of fertile valley tiles.

### Peasant State Machine Transitions
Every peasant tracks one of **7 explicit states** (`PeasantState` in [`src/sim/types.ts`](../src/sim/types.ts)):

| State | What the Peasant Is Doing | Next State(s) |
| --- | --- | --- |
| `idle_campfire` | Seated at one of 8 offsets around the campfire, waiting for a job | `walking_to_work` (when `assignIdleWorkers` recruits them) |
| `walking_to_work` | Following an A* path to their assigned workplace (or bringing fetched Wheat/Flour back to the Mill/Bakery) | `working` (Quarry, Farms, or Processor holding input), `walking_to_resource` (Woodcutter), or `fetching_input` (Mill/Bakery needing raw stock) |
| `walking_to_resource` | Woodcutter walking from their hut to the nearest reachable forest tile (`findNearestReachableForest` validates A* reachability so trees across the river are never picked) | `working` (on arrival at living forest tile) or retargets if another woodcutter felled it first |
| `fetching_input` | Miller or Baker walking to the Stockpile to withdraw `1` Wheat or `1` Flour | `walking_to_work` (carrying `1` unit of input back to their workshop) |
| `working` | Executing the timed craft/harvest cycle (`2.0 s – 3.0 s`), advancing `building.workProgress`, setting `building.active = true`, updating `growthStage`, and emitting chips/smoke | `hauling_to_storage` (carrying newly harvested/crafted output) |
| `hauling_to_storage` | Carrying visible cargo along A* waypoints to the Stockpile (Wood, Stone, Wheat, Flour) or Granary (Apples, Bread) | Deposits cargo (`+<N>` popup) → `walking_to_work` *(or for Millers/Bakers when Stockpile has input ready, immediately grabs/fetches the next input sack without a wasted empty trip!)* |
| `returning_to_campfire` | Released after workplace demolition; walking back to their assigned campfire seat | `idle_campfire` (upon reaching campfire seat, facing the flames) |

> **Smart Miller Turnaround:** Look closely at `updateProcessorWorker` in [`src/sim/economy.ts`](../src/sim/economy.ts): when a **Miller** drops off `+2 Flour` on the Stockpile pad and notices `state.resources.wheat >= 1`, they immediately pick up `1 Wheat` right there on the Stockpile and walk straight back to the Windmill — cutting out an entire redundant round trip, just like a real medieval miller!

### Exact Per-Tick Economy Pipeline (`tickEconomy`)
Every `0.05 s` simulation tick runs five deterministic steps in order:
1. **Age & Prune Effects:** Advance `eff.age += dt` and remove expired particles/popups (hard-capped at `MAX_EFFECTS = 140`).
2. **Campfire Population Growth:** If `peasants.length < housingCap` and `tick % 80 === 0` (every `4 s`), spawn a fresh idle peasant at the campfire.
3. **Reconcile Building State:** Reset `building.active = false` and `building.workProgress = 0` for the tick, prune stale `workerIds`, and return orphaned workers to `returning_to_campfire`.
4. **Auto-Assign Idle Workers:** Each understaffed building recruits the nearest idle peasant (favoring seated `idle_campfire` workers over `returning_to_campfire` workers via a `+10` distance score penalty).
5. **Advance Worker State Machines:** Dispatch every peasant to their role updater (`updateWoodcutter`, `updateMason`, `updateFarmWorker`, `updateProcessorWorker`, or `updateIdleOrReturningPeasant`).

---

## 5. Authentic *Stronghold (2001)* Visual & Animation Systems

One of *Stronghold*'s greatest charms is that **you can read the health of your castle just by looking at the map — without even opening a menu**. Phase 2 exposes rich, tick-accurate simulation state specifically designed to drive authentic medieval visual feedback:

1. **Dynamic Stockpile & Granary Goods**
   - Because `state.resources` only increments at the exact moment a peasant reaches the Stockpile or Granary (`depositCarriedResource`), the open `3 × 3` Stockpile timber pad visually fills and empties in real time: neatly stacked timber logs (`wood`), cut stone blocks (`stone`), bound wheat sheaves (`wheat`), and plump white flour sacks (`flour`) grow as goods pile up and shrink as you construct buildings or mill grain. Likewise, the raised Granary reflects your stored `apples` and `bread`.

2. **Rotating Windmill Sails (`building.active`)**
   - `building.active` is cleared at the start of every tick and set to `true` only when a worker is actively in `state === 'working'`. For the **Windmill**, this means its wooden lattice sails spin vigorously while millers are grinding Wheat into Flour — and slow/halt when your Wheat bins run dry, giving instant visual notice of a supply bottleneck.

3. **Bakery Chimney Smoke & Crafting Particles (`VisualEffect`)**
   - The simulation emits five typed visual effects in `state.effects` (each carrying world `(x, y)`, `age`, and `maxAge`):
     - **`smoke` (`1.2 s`):** Puffs rising from the **Bakery** chimney every `0.55 s` while a baker is actively baking bread.
     - **`woodchips` (`0.55 s`):** Flying bark splinters emitted every `0.55 s` as a **Woodcutter** swings their axe at a forest tile.
     - **`stonechips` (`0.60 s`):** Granite sparks emitted every `0.65 s` as **Masons** chisel blocks out of the **Stone Quarry**.
     - **`dust` (`0.90 s`):** Ground dust clouds bursting at the footprint center when any structure is constructed or demolished.
     - **`resource_popup` (`1.4 s`):** Floating medieval delivery callouts (e.g., `+4 Wood`, `+6 Stone`, `+6 Apples`, `+4 Bread`) rising where a peasant unloads cargo.

4. **Orchard & Wheat Growth Stages (`building.growthStage`)**
   - Both **Apple Orchards** and **Wheat Farms** compute `growthStage = Math.min(3, Math.floor(progress * 4))` (`0 → 1 → 2 → 3`) continuously during their `2.5 s` / `3.0 s` harvest cycle:
     - **Stage `0`:** Freshly harvested / bare tilled soil
     - **Stage `1`:** Sprouting green shoots / early foliage
     - **Stage `2`:** Tall green stalks / budding orchard crowns
     - **Stage `3`:** Golden ripe wheat / red-flecked apple canopies ready to harvest (resetting to `0` once picked!)
   - Even woodland scenery evolves permanently: once a Woodcutter extracts the final logs from a forest tile (`tile.wood === 0`), the simulation flips `tile.terrain = 'grass'` and `tile.buildable = true`, visually clearing the forest back into buildable meadow.

5. **8-Directional Peasants Carrying Visible Cargo**
   - Rather than sliding generic dots across the map, every peasant updates `direction: Direction8` every step via `deltaToDirection8(dx, dy)` — projecting grid motion `(dx, dy)` into 2:1 isometric screen space `(dx - dy, (dx + dy) * 0.5)` and snapping cleanly to one of 8 compass bearings (`N, NE, E, SE, S, SW, W, NW`):

| Grid Step `(dx, dy)` | Isometric Facing | Grid Step `(dx, dy)` | Isometric Facing |
| :---: | :---: | :---: | :---: |
| `(-1, -1)` | **`N`** *(screen up)* | `(1, 1)` | **`S`** *(screen down)* |
| `(0, -1)` | **`NE`** *(up-right)* | `(0, 1)` | **`SW`** *(down-left)* |
| `(1, -1)` | **`E`** *(screen right)* | `(-1, 1)` | **`W`** *(screen left)* |
| `(1, 0)` | **`SE`** *(down-right)* | `(-1, 0)` | **`NW`** *(up-left)* |

   - Paired with `role` (`woodcutter`, `mason`, `orchard_farmer`, `wheat_farmer`, `miller`, `baker`), `state`, `animTimer`, and `carrying` (`wood`, `stone`, `apples`, `wheat`, `flour`, `bread`), the renderer draws distinct medieval role tunics, animated walk/work stances, and visible carried cargo (timber logs, dressed stone blocks, apple baskets, golden wheat sheaves, white flour sacks, and warm bread loaves).

---

## 6. Phase 2 Verification & Next Steps

### Phase 2 Automated Verification (`tests/phase2.test.ts`)
Because the entire Phase 2 economy, building system, and A\* pathfinder live inside the pure headless `src/sim/` core, we verify every single mechanic end-to-end in Vitest without needing a browser. All **10 / 10 tests** in [`tests/phase2.test.ts`](../tests/phase2.test.ts) pass in **~200 ms**:

| Test Group | Verified Behavior | Status |
| --- | --- | :---: |
| **Castle Core Initialization** *(1 test)* | Keep (`3×3`), Stockpile (`3×3`), and Granary (`2×2`) spawn on clear buildable grass with zero overlap against each other or the Campfire; starting resources match spec (`120 Wood, 40 Stone, 200 Gold, 24 Apples, 12 Bread`); 8 idle peasants gather around campfire with `housingCap = 8` | PASS |
| **Placement & Demolish Rules** *(2 tests)* | Rejects core structures, water, building/campfire overlaps, wrong terrain (`stone` / `fertile`), and insufficient wood; places all 7 buildables with exact wood deduction and `+8` Hovel housing bonus; demolition protects core buildings, refunds `50%` wood, lowers `housingCap`, and returns workers all the way to `idle_campfire` | PASS |
| **Deterministic 8-Way A\* Pathfinding** *(1 test)* | Keep is solid while Stockpile pad is walkable; routes cleanly around Keep with valid adjacent steps and zero diagonal corner-cutting; 100% deterministic repeatability; returns `[]` for same-tile or unreachable cross-river goals; access & nearest-walkable helpers return valid tiles | PASS |
| **8-Way Isometric Direction Mapping** *(1 test)* | `deltaToDirection8` bijectively maps all 8 grid movement deltas to `N, NE, E, SE, S, SW, W, NW` (and `(0, 0) → 'S'`) | PASS |
| **Woodcutter End-to-End** *(1 test)* | Recruits worker → walks to reachable north forest → chops with `woodchips` → hauls `wood` to Stockpile → increases wood stock while updating walking directions | PASS |
| **Stone Quarry End-to-End** *(1 test)* | Recruits 2 masons → mines stone outcrop with `stonechips` → hauls `stone` to Stockpile → increases stone stock | PASS |
| **Apple Orchard End-to-End** *(1 test)* | Farmer advances `growthStage` (`>= 2`) → harvests apples → hauls to Granary → increases apple stock | PASS |
| **3-Stage Bread Chain End-to-End** *(1 test)* | Full physical loop over simulated seconds: Wheat Farm (`1` worker) → Stockpile (`wheat > 0`) → Windmill (`2` workers, `mill.active`) → Stockpile (`flour > 0`) → Bakery (`1` worker, `bakery.active`, `smoke` puffs) → Granary (`bread > 12`) | PASS |
| **Water Safety Invariant** *(1 test)* | Across 200 simulation steps with active Woodcutters and Orchard Farmers, no peasant ever steps onto an impassable `water` tile | PASS |

---

### Preview of Phase 3 — Popularity Engine, Taxes, Rations & Classic Medieval HUD
With a bustling physical economy moving real goods into the Stockpile and Granary, **Phase 3** introduces the heart of *Stronghold*'s castle management loop — **keeping your peasants fed, happy, and loyal**:
1. **Popularity Engine (`0 – 100`):** Real-time popularity driven by Granary **Ration Levels** (No Rations → Half → Normal → Extra → Double), Keep **Tax Rates** (Bribes → No Taxes → Low → Average → High → Cruel), and **Food Variety** bonuses when both Apples and Bread are stocked.
2. **Dynamic Population Arrival & Emigration:** Campfire recruitment speed scales with Popularity (`> 50` attracts newcomers faster; `< 50` causes unhappy peasants to pack up and leave the valley!).
3. **Granary Food Consumption & Treasury Gold Income:** Citizens actively consume rations from the Granary every cycle while the Keep collects tax gold (or distributes royal bribes) based on your current population.
4. **Classic *Stronghold* Medieval HUD & Scribe Panel:** Full parchment-and-stone bottom command bar with live Popularity face/meter, Granary & Keep control popovers, Gold/Food/Population readouts, and an iconic Medieval Scribe book summarizing economic trends and alerts.
