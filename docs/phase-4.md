# Phase 4 — Castle Fortifications, Weapon Chains, Barracks & Asymmetric Elevation Combat

> **Level 1: *The Valley of Ironkeep***  
> Transforming a thriving medieval village into a true *Stronghold* (2001) stone fortress: drag-built curtain walls, operable Gatehouses, high Square Towers, physical Bow/Spear/Sword crafting chains, Barracks troop recruitment, 2-layer state-space A* pathfinding, and classic high-ground elevation combat.

---

## 1. Overview: Castle Fortifications & Asymmetric Elevation Combat

Through Phases 1–3, Ironkeep grew from a bare riverside valley into a living medieval town with resource hauls, bread chains, taxes, rations, and a moody royal Scribe. Yet one iconic pillar of *Stronghold* (2001) was still missing: **turning stone, timber, and tax gold into an asymmetric castle defense**.

What makes a *Stronghold* castle feel so different from a generic RTS? **Asymmetry through architecture.** A small garrison of defenders should be able to repel a much larger invading army — *if* you design your walls, stairs, gatehouses, and towers smartly:

1. **Stone Walls & Square Towers** turn your Phase 2 **Stone Quarry** into vertical real estate. Archers standing on battlements shoot **`+25%` to `+40%` farther** while taking **`25%` to `35%` less damage** — and enemy melee soldiers stuck on the ground literally cannot reach up to swing at them.
2. **Stone Stairs** are the *only* bridge between ground and battlements. Defenders ascend and descend via stairs; invaders cannot climb them at all.
3. **Gatehouses** create a living choke point. Leave the portcullis raised during peacetime so woodcutters and farmers haul goods effortlessly; drop the iron grate the moment raiders appear to seal ground access while your archers still patrol right across the top of the gatehouse!
4. **Weapon Workshops & the Barracks** plug directly into your Phase 2–3 economy: Stockpile timber and iron-bearing stone flow through the **Fletcher**, **Poleturner**, and **Blacksmith** into the **Armoury**, where the **Barracks** equips idle campfire peasants (funded by Keep tax **Gold**) into **Archers**, **Spearmen**, and **Swordsmen** fighting alongside **The Lord**.

### Starting Phase 4 Castle Setup (`initializeCastleCore`)
In [`src/sim/buildings.ts`](../src/sim/buildings.ts), every new valley match now begins battle-ready with **The Lord** standing guard outside the Stone Keep and a small reserve of starter weapons:

| Starting Entity / Supply | Initial Value | Purpose |
| --- | :---: | --- |
| **The Lord** (`lord`, `player`) | `250 / 250 HP` at `(keepSite.x, keepSite.y + 2)` | Armored sovereign facing South (`'S'`), ready to lead Ironkeep immediately |
| **Starter Weapons** | **`4 Bows`**, **`4 Spears`**, **`2 Swords`** | Lets you recruit an emergency garrison as soon as you build a Stone Barracks |
| **Starter Treasury & Materials** | `120 Wood`, `40 Stone`, `200 Gold` | Enough stone to lay an opening curtain wall (`20` segments) or a Gatehouse + Tower |
| **Campfire Population** | `8` idle peasants (`housingCap = 8`) | Shared workforce pool between workshops and Barracks recruitment |

### Per-Tick Execution Order (`GameEngine.runTick`)
Inside [`src/sim/engine.ts`](../src/sim/engine.ts), each fixed `0.05 s` (`20 Hz`) simulation tick now runs three deterministic systems in sequence:
1. `tickEconomy(this.state, FIXED_DT)` — worker pathing, resource gathering, food processing, and Phase 4 weapon workshops (`fletcher`, `poleturner`, `blacksmith`).
2. `tickPopularity(this.state, FIXED_DT)` — 5-second ration/tax/morale ledger and campfire immigration/emigration.
3. `tickCombat(this.state, FIXED_DT)` — parabolic projectile flight, unit movement & wall-height transitions, elevation-aware targeting, melee/ranged attacks, and dead-unit cleanup.

---

## 2. Fortification & Military Building Catalog

Phase 4 adds **9 new player-buildable structures** to `BUILDING_DEFS` and `BUILDING_MAX_HP` ([`src/sim/buildings.ts`](../src/sim/buildings.ts)) across two new categories: **`castle`** (4 fortifications) and **`military`** (5 war-industry buildings). All 9 require `any_buildable` ground and grant `0` housing bonus.

| Structure | Type ID | Category | Footprint | Resource Cost | 50% Demolish Refund | Max HP | `wallHeight` | Workers | Strategic Role |
| --- | --- | :---: | :---: | --- | --- | :---: | :---: | :---: | --- |
| **Stone Wall** | `stone_wall` | `castle` | `1 × 1` | **`2 Stone`** | `1 Stone` | **`300`** | **`1`** | `0` | Drag-built crenelated curtain wall; blocks ground enemies and gives defenders `+25%` range / `0.75x` incoming damage |
| **Stone Stairs** | `stone_stairs` | `castle` | `1 × 1` | **`4 Stone`** | `2 Stone` | **`220`** | **`0`** | `0` | Ramp connecting ground (`onWall = 0`) to adjacent walls, gatehouses, and towers (`onWall = 1`) for friendly troops only |
| **Gatehouse** | `gatehouse` | `castle` | `2 × 2` | **`12 Stone, 4 Wood`** | `6 Stone, 2 Wood` | **`550`** | **`1`** | `0` | Operable castle entrance (`gateOpen` starts `true`). Open = passable underneath; Closed = blocks ground while keeping battlements walkable |
| **Square Tower** | `square_tower` | `castle` | `2 × 2` | **`16 Stone`** | `8 Stone` | **`650`** | **`2`** | `0` | High watchtower accessed via connected walls; grants **`+40%` archer range** and **`0.65x` incoming damage** |
| **Armoury** | `armoury` | `military` | `2 × 2` | **`10 Wood`** | `5 Wood` | **`220`** | `0` | `0` | Stores crafted Bows, Spears, and Swords. Must exist before weapon artisans begin fetching raw materials |
| **Fletcher's Workshop** | `fletcher` | `military` | `2 × 2` | **`16 Wood, 40 Gold`** | `8 Wood, 20 Gold` | **`180`** | `0` | `1` | Fetches `1 Wood` from Stockpile → crafts **`1 Bow`** in `3.0 s` (`woodchips`) → delivers to Armoury |
| **Poleturner's Workshop** | `poleturner` | `military` | `2 × 2` | **`14 Wood, 30 Gold`** | `7 Wood, 15 Gold` | **`180`** | `0` | `1` | Fetches `1 Wood` from Stockpile → shapes **`1 Spear`** in `2.6 s` (`woodchips`) → delivers to Armoury |
| **Blacksmith's Forge** | `blacksmith` | `military` | `2 × 2` | **`18 Wood, 6 Stone, 60 Gold`** | `9 Wood, 3 Stone, 30 Gold` | **`200`** | `0` | `1` | Fetches `1 Stone` from Stockpile → forges **`1 Sword`** in `3.4 s` (`forge_spark`) → delivers to Armoury |
| **Stone Barracks** | `barracks` | `military` | `3 × 3` | **`12 Stone, 10 Wood`** | `6 Stone, 5 Wood` | **`360`** | `0` | `0` | Converts `1` idle campfire peasant + Gold + `1` Armoury weapon into an Archer, Spearman, or Swordsman |

> **Safe Demolition Rule:** Calling `demolishBuilding` on any elevated fortification (`wallHeight > 0`) refunds `Math.floor(cost * 0.5)` **and** automatically grounds any unit standing atop that footprint (`wallHeight = 0`, clearing its path) so defenders never hover in midair after a wall is torn down.

### Drag-Line Wall Placement (`computeWallLineCoords` & `placeWallLine`)
Placing a castle curtain wall one tile at a time would be tedious, and drawing a diagonal Bresenham line would leave corner gaps between tiles. [`src/sim/buildings.ts`](../src/sim/buildings.ts) solves this with two composable helpers:

- **`computeWallLineCoords(x0, y0, x1, y1)`** computes a strictly **cardinal-connected** (`|dx| + |dy| === 1` between every consecutive pair) straight or **L-shaped** strip of tiles:
  - If the horizontal span is greater than or equal to the vertical span (`|ex - sx| >= |ey - sy|`), it marches along `X` first and then turns along `Y`.
  - Otherwise, it marches along `Y` first and turns along `X`.
  - Example: dragging from `(5, 5)` to `(9, 7)` produces **`7` contiguous tiles** (`5` horizontal + `2` vertical) with zero gaps.
- **`placeWallLine(state, x0, y0, x1, y1)`** (exposed on `GameEngine.placeWallLine`) attempts `placeBuilding(state, 'stone_wall', x, y)` on every tile in that line (`2 Stone` each) and returns `{ placed: Building[], skipped: number }`. If Stone runs dry mid-drag (for example, `5 Stone` across a `5`-tile drag places `2` segments for `4 Stone`, skips `3`, and leaves `1 Stone`) or a tile overlaps water or an existing building, the invalid tiles are cleanly skipped while all valid segments still go up.

### Gatehouse Portcullis Toggling (`toggleGatehouse`)
Every newly constructed `gatehouse` begins with `gateOpen = true` so your peasants can keep hauling timber, wheat, and stone unobstructed. Calling `engine.toggleGatehouse(buildingId)` flips `gateOpen` between `true` and `false`:
- **Open (`gateOpen = true`):** Ground tiles inside the `2 × 2` footprint are walkable for both peasants and enemy ground forces, while friendly troops coming off adjacent walls can still walk across the overhead battlements.
- **Closed (`gateOpen = false`):** The iron portcullis drops, sealing all 4 ground tiles (`isTileWalkable === false`). Enemy ground troops can no longer path through — and any invader already mid-march through the gateway is stopped on the very next tick by `isWaypointStillValidForUnit` (`src/sim/combat.ts`) instead of clipping through the closed gate.

---

## 3. 2-Layer State-Space A* Pathfinding (Ground vs. Battlements)

Why couldn't we just reuse Phase 2's flat 2D grid A* (`findPath`) for military units?

Consider two classic castle-defense bugs that break a naive 2D grid:
1. **Spider-Man Soldiers:** If stone walls are simply marked "walkable for player units", A* lets a swordsman step straight from grass onto a 30-foot wall anywhere along its length, making **Stone Stairs** pointless.
2. **The Open Gatehouse Paradox:** An open Gatehouse tile `(x, y)` is *both* a ground road (under the archway) *and* a wall walkway (atop the parapet). A 2D coordinate `(x, y)` alone cannot tell whether a soldier is standing **under** the gate or **on top** of it!

### How `(x, y, onWall: 0 | 1)` State-Space A* Solves Both Problems
In [`src/sim/pathfinding.ts`](../src/sim/pathfinding.ts), `findUnitPath` expands A* for player troops from `width * height` tile nodes into a **2-layer state space** of `2 * width * height` states indexed as `onWall * total + tileIdx`:

```text
Layer 1 (onWall = 1):  [ Stone Wall ] === [ Gatehouse Top ] === [ Square Tower ]
                             ^   |               (walkable even
                   ascend    |   | descend        when closed!)
                    ONLY     |   v
                       [ Stone Stairs ]  <-- ONLY bridge between layers!
                             ^   |
Layer 0 (onWall = 0):  [ Grass / Roads ] === [ Open Gatehouse Archway ] === [ Stockpile ]
                                             (blocked when gateOpen === false)
```

Before searching (`maxNodes = 3500`, deterministic min-heap, octile heuristic), `buildUnitNavMasks(state, isPlayer)` stamps three O(1) `Uint8Array` masks across the map:

| Mask | Marked `1` for Player Units | Marked `1` for Enemy Units |
| --- | --- | --- |
| `groundMask` | Passable terrain, `stockpile`, `stone_stairs`, and **open** `gatehouse` (`gateOpen !== false`) | Passable terrain, `stockpile`, and **open** `gatehouse` (`gateOpen !== false`) — **blocked** on `stone_stairs`, closed `gatehouse`, `stone_wall`, `square_tower`, and solid buildings |
| `elevMask` | `stone_wall`, **all** `gatehouse` tiles (open **or** closed), and `square_tower` | Always `0` (enemies cannot walk on castle battlements) |
| `stairsMask` | `stone_stairs` | Always `0` |

### Exact Transition Rules Inside `findUnitPath`
- **Moving on Ground (`onWall = 0 → 0`):** Standard 8-way movement across `groundMask` tiles with diagonal corner-cutting prevention (`groundMask[orthoA] === 1 && groundMask[orthoB] === 1`) and light terrain slope cost (`elevDiff * 0.15`).
- **Ascending to Battlements (`onWall = 0 → 1`):** Allowed **only** when the current tile is `stone_stairs` (`stairsMask[cTile] === 1`) and the neighbor is an elevated fortification (`elevMask[nTile] === 1`), with a `+0.1` climb cost. Without stairs, `findUnitPath` returns `[]` for any wall or tower goal.
- **Patrolling Battlements (`onWall = 1 → 1`):** Player troops move freely across connected `stone_wall`, `gatehouse` (even with the portcullis shut!), and `square_tower` tiles (`elevMask[nTile] === 1`), preventing diagonal corner-cutting across empty air.
- **Descending to Ground (`onWall = 1 → 0`):** Allowed **only** when stepping onto a `stone_stairs` tile (`stairsMask[nTile] === 1`), with a `+0.1` step cost.
- **Dual-Layer Open Gatehouse Tracking:** When a unit physically steps onto an open gatehouse tile (`updateUnitWallHeightOnTileChange` in [`src/sim/combat.ts`](../src/sim/combat.ts)), it stays on top (`wallHeight = 1`) if it entered from walls or stairs, and stays underneath (`wallHeight = 0`) if it walked in from ground!

---

## 4. Weapon Production Chains & Barracks Recruitment

Just like bread and apples in Phase 2, weapons never materialize out of thin air — peasants physically haul raw materials from the **Stockpile**, craft armaments at their workshops, and deliver finished gear to the **Armoury** before the **Stone Barracks** can turn campfire peasants into soldiers.

```mermaid
flowchart LR
    Stockpile["Stockpile\n(Wood & Stone)"] -->|"1 Wood"| Fletcher["Fletcher's Workshop\n(3.0s · woodchips)"]
    Stockpile -->|"1 Wood"| Poleturner["Poleturner's Workshop\n(2.6s · woodchips)"]
    Stockpile -->|"1 Stone"| Blacksmith["Blacksmith's Forge\n(3.4s · forge_spark)"]

    Fletcher -->|"1 Bow"| Armoury["Armoury\n(Bows, Spears, Swords)"]
    Poleturner -->|"1 Spear"| Armoury
    Blacksmith -->|"1 Sword"| Armoury

    Armoury -->|"1 Bow / 1 Spear / 1 Sword"| Barracks["Stone Barracks\n(3x3 Military Hub)"]
    Campfire["Idle Campfire Peasant\n(-1 Population)"] --> Barracks
    Treasury["Keep Treasury\n(12 / 8 / 20 Gold)"] --> Barracks

    Barracks -->|"12g + 1 Bow"| Archer["Archer\n(Ranged Longbow)"]
    Barracks -->|"8g + 1 Spear"| Spearman["Spearman\n(Swift Infantry)"]
    Barracks -->|"20g + 1 Sword"| Swordsman["Swordsman\n(Heavy Knight)"]
```

### Physical Workshop Rules (`updateWeaponWorkshopWorker` in [`src/sim/economy.ts`](../src/sim/economy.ts))
- **Armoury Prerequisite:** Weapon workshops refuse to waste Stockpile timber or stone if no `armoury` exists yet — assigned artisans walk to their shop and stand ready until you build an Armoury. (If your Armoury is demolished while an artisan is carrying a finished weapon, they hold onto it at their workshop and deliver it once a new Armoury is placed.)
- **Fear/Good Speed Scaling:** All three craft timers (`FLETCHER_CRAFT_TIME = 3.0 s`, `POLETURNER_CRAFT_TIME = 2.6 s`, `BLACKSMITH_FORGE_TIME = 3.4 s`) and artisan walk speeds scale with Phase 3's `workSpeedMultiplier` (`0.85x – 1.30x`). Running a feared castle (`+5` Fear) pumps out swords and bows **53% faster** than a Garden castle!
- **Smart Back-to-Back Hauling:** As soon as a weapon is deposited at the Armoury (`+1 Bows` / `+1 Spears` / `+1 Swords` floating popup), if raw Wood or Stone is still stocked, the artisan walks straight to the Stockpile for the next batch without detouring back to the workshop first.

### Barracks Recruitment Flow (`recruitUnit` in [`src/sim/combat.ts`](../src/sim/combat.ts))
Calling `engine.recruitUnit('archer' | 'spearman' | 'swordsman')` enforces five strict checks before spawning a soldier beside the Barracks:
1. A **Stone Barracks** (`barracks`) exists in `state.buildings`.
2. At least one **idle unassigned peasant** exists (prefers peasants seated in `idle_campfire`, then any other unassigned `idle` peasant).
3. Treasury holds enough **Gold** (`12`, `8`, or `20`).
4. Armoury holds at least **`1` matching weapon** (`bows`, `spears`, or `swords`).
5. A clear walkable perimeter tile exists next to the Barracks (`findBuildingAccessTile` / `findNearestWalkableTile`).

When all checks pass, the peasant leaves `state.peasants` (decrementing `state.population` and freeing a housing slot so new villagers immigrate around the campfire whenever Popularity `> 50`), Gold and `1` weapon are deducted, and the new soldier spawns in a puff of `dust`.

---

## 5. Military Units, The Lord & Elevation Bonuses

### Complete Military Roster (`UNIT_DEFS` in [`src/sim/combat.ts`](../src/sim/combat.ts))

| Unit | Type ID | Max HP | Attack Damage | Base Range | Cooldown | Base DPS | Move Speed | Combat Type | Recruitment Cost |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| **The Lord** | `lord` | **`250`** | **`24`** | `1.40` tiles | `0.90 s` | `26.7` | `2.4` tiles/s | Melee | Starts beside Keep *(not recruitable)* |
| **Archer** | `archer` | **`55`** | **`12`** | **`7.00` tiles** | `1.35 s` | `8.9` | `2.8` tiles/s | **Ranged (Arrow)** | **`12 Gold` + `1 Bow` + `1 Peasant`** |
| **Spearman** | `spearman` | **`80`** | **`11`** | `1.35` tiles | `1.00 s` | `11.0` | `2.9` tiles/s | Melee | **`8 Gold` + `1 Spear` + `1 Peasant`** |
| **Swordsman** | `swordsman` | **`130`** | **`19`** | `1.35` tiles | `0.95 s` | `20.0` | `2.3` tiles/s | Melee | **`20 Gold` + `1 Sword` + `1 Peasant`** |

### Exact Elevation Bonus Table (`getUnitElevationBonus` & `getEffectiveAttackRange`)
High ground is the beating heart of Ironkeep's defense. Every unit carries a live `wallHeight` (`0`, `1`, or `2`) that dynamically scales ranged reach and reduces incoming damage (`finalDamage = Math.max(1, Math.round(rawDamage * incomingDamageMultiplier))`):

| Position | `wallHeight` | Range Multiplier *(Ranged Only)* | Archer Effective Range (`7.0 × mult`) | Incoming Damage Multiplier | Cover Reduction | Example `20`-Dmg Hit Taken |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Ground** | **`0`** | **`1.00x`** | **`7.00` tiles** | **`1.00x`** | `0%` | **`20` dmg** |
| **Stone Wall / Gatehouse** | **`1`** | **`1.25x`** (`+25%`) | **`8.75` tiles** | **`0.75x`** | **`-25%`** | **`15` dmg** |
| **Square Tower** | **`2`** | **`1.40x`** (`+40%`) | **`9.80` tiles** | **`0.65x`** | **`-35%`** | **`13` dmg** |

### Garrison Discipline & Melee Elevation Protection
Two deliberate rules inside `tickCombat` keep castle defense intuitive and rock-solid:
- **Wall & Tower Garrisons Hold Position:** Units with `wallHeight > 0` only auto-engage enemies within their `effectiveRange` (`8.75` or `9.80` tiles for Archers) and return to `idle` if a target retreats out of reach — they **never** abandon their battlements to chase raiders onto open ground. (Ground units use `Math.max(effectiveRange, 9.0)` aggro radius and pursue reachable foes.)
- **Same-Elevation Melee Check:** Melee attacks require `unit.wallHeight === target.wallHeight`. Invading Spearmen and Swordsmen on the ground (`wallHeight = 0`) cannot strike defenders standing safely atop walls (`wallHeight = 1`) or towers (`wallHeight = 2`).

### Parabolic Arrow Flight (`updateProjectiles`)
When an Archer fires, `tickCombat` spawns a true 3D-arcing `Projectile` (`kind: 'arrow'`) instead of an instant hitscan beam:
- **Launch & Target Altitude:** `startZ = unit.wallHeight * 0.85 + 0.35`, `targetZ = target.wallHeight * 0.85 + 0.25` (tracks live target coordinates mid-flight so moving skirmishers are hit reliably).
- **Flight Duration & Arc Height:** `duration = Math.max(0.22, dist / 14)` seconds (`~14 tiles/sec`), with peak arc height `arcHeight = 1.4 + dist * 0.16`.
- **Parabolic Trajectory at progress `t ∈ [0, 1]`:**
  ```ts
  x = startX + (targetX - startX) * t;
  y = startY + (targetY - startY) * t;
  z = (startZ + (targetZ - startZ) * t) + 4 * arcHeight * t * (1 - t);
  ```
  The `4 * arcHeight * t * (1 - t)` arch smoothly lifts the arrow to its apex at `t = 0.5` and plunges down onto the target at `t = 1.0`, triggering `hit_spark` (`0.35 s`), `blood_hit` (`0.45 s`), and a lingering `arrow_stick` (`1.1 s`) visual marker.

---

## 6. RTS Controls & Visual Polish

Phase 4 connects the new headless military engine to responsive classic-RTS castle controls and visual feedback:

- **Click-and-Drag Wall Lines:** Selecting **Stone Wall** lets you drag across the valley to preview and lay continuous cardinal-connected L-shaped curtain walls in one smooth stroke (`computeWallLineCoords` + `placeWallLine`), showing per-tile validity and total stone cost before releasing.
- **Drag-Box & Click Unit Selection:** Click a friendly soldier (or The Lord) — or drag a selection marquee across a squad — to select player units (`engine.selectUnits`), displaying clear selection rings and health bars while keeping enemy units unselectable.
- **Right-Click Move, Attack & Garrison Orders:**
  - **Right-click ground:** Calls `commandSelectedMove`, spreading multi-unit squads into a clean 17-slot formation (`FORMATION_OFFSETS`) around the target tile.
  - **Right-click a Stone Wall, Gatehouse, or Square Tower:** Routes selected defenders automatically up the nearest **Stone Stairs** and stacks them cleanly atop the elevated battlement tile to garrison it (`wallHeight = 1` or `2`).
  - **Right-click an enemy unit:** Calls `commandSelectedAttack`, ordering Archers to open fire from range (or high ground) and melee units to close in and engage.
- **Sliding Gatehouse Portcullis:** Selecting a **Gatehouse** lets you toggle its portcullis open or closed (`engine.toggleGatehouse`), visibly raising or lowering the iron grate across the stone archway so you can tell at a glance whether the castle is sealed.
- **8-Directional Military Animations & Combat Effects:** Every soldier and **The Lord** projects movement and attack facing into exact 8-way isometric directions (`deltaToDirection8`: `N, NE, E, SE, S, SW, W, NW`), driven by `animTimer` and `attackAnimTimer` (`0.35 s` attack swing/draw), alongside elevation-offset battlement rendering, arcing arrow trails, `forge_spark` anvil showers, `hit_spark` impacts, `blood_hit` bursts, and `arrow_stick` embeds.

---

## 7. Phase 4 Tests & Next Steps

### Phase 4 Automated Verification (`tests/phase4.test.ts`)
All **8 / 8 headless simulation tests** across **6 test suites** in [`tests/phase4.test.ts`](../tests/phase4.test.ts) pass in **21 ms** (`200 ms` total Vitest run):

| Test Suite | Tests | Verified Behavior | Status |
| --- | :---: | --- | :---: |
| **Castle Core Lord & Drag-Build Stone Walls** | `2` | Spawns The Lord (`250 HP`, `wallHeight = 0`) beside Keep with starter weapon stock (`4 Bows`, `4 Spears`, `2 Swords`); verifies strictly cardinal L-shaped `computeWallLineCoords` (`Manhattan === 1`), `2 Stone`/tile `placeWallLine`, `50%` demolish refunds (`+1` Wall, `+8` Tower), and partial placement when Stone runs dry | PASS |
| **Gatehouse Open/Close & Elevation Pathfinding** | `1` | Seals a full map-wide wall + `2 × 2` Gatehouse + Stone Stairs; verifies enemy passes when open, is strictly blocked (`[]`) when closed, friendly Archer climbs Stairs and crosses **closed Gatehouse battlements**, and enemy pathing restores when reopened | PASS |
| **Weapon Production Chains (`Fletcher`, `Poleturner`, `Blacksmith` → `Armoury`)** | `1` | Confirms workshops staff up and wait without spending Wood/Stone when no Armoury exists; once an Armoury is built, all 3 chains complete end-to-end emitting `woodchips` and `forge_spark` and increasing `bows`, `spears`, and `swords` | PASS |
| **Barracks Recruitment Validation & Execution** | `1` | Enforces Barracks presence, Gold check, matching Armoury weapon check, and idle campfire peasant availability; recruits Archer, Spearman, and Swordsman consuming `3` peasants, `40 Gold` (`12 + 8 + 20`), and `1 Bow + 1 Spear + 1 Sword` | PASS |
| **Wall & Tower Elevation Bonuses (Range & Damage Reduction)** | `1` | Asserts exact `getUnitElevationBonus` table (`0 / 1 / 2`), confirms stairs-only access, marches an Archer onto Wall (`8.75` range, holds position) and Tower (`9.80` range), proves exact damage taken on identical `20`-dmg arrows (`20` / `15` / `13`), and marches safely back down to ground | PASS |
| **Live Headless Combat (Parabolic Arrows & Melee Skirmishes)** | `2` | Confirms parabolic mid-flight arrow arc (`z > 1.0`), `hit_spark` and `arrow_stick` effects, melee victory for The Lord + Swordsman + Spearman, and clean dead-unit removal from `state.units` | PASS |

---

### Preview of Phase 5 — 5-Wave Siege Director, Siege Engines, Wall Breaching & Medieval Audio
Now that Ironkeep has stone battlements, weapon industries, and a full garrison fighting from the high ground, **Phase 5** brings the full *Stronghold* siege climax:
1. **5-Wave Siege Director:** Escalating timed invasions marching from across the valley with clear wave countdowns, Scribe war horns, and progressively tougher mixed armies.
2. **Battering Rams & Catapults:** Dedicated siege engines rolling toward your gates and hurling arcing `boulder` projectiles (`Projectile.kind = 'boulder'`) at your walls and towers!
3. **Wall Breaching:** Structural HP damage that cracks and collapses Stone Walls, Gatehouses, and Towers (`hp → 0`), punching real breaches into your perimeter and forcing dynamic mid-siege defense.
4. **Web Audio Medieval SFX & Victory/Defeat:** Procedural Web Audio bow twangs, sword clashes, anvil rings, portcullis chains, and horn fanfares, capped off by full **Victory** (survive all 5 waves) and **Defeat** (The Lord falls or the Stone Keep is destroyed) screens.
