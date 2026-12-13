# Phase 6 — Original-*Stronghold* Rotatable Gatehouses & Stone Stairs

> **True Four-Sided Castle Architecture**  
> Bringing one of the most iconic building mechanics of *Stronghold* (2001) to *Ironkeep*: dual-axis isometric **Gatehouses** and **Stone Stairs** (`'ew'` and `'ns'`) that automatically snap to adjacent stone walls and towers while letting the player press **`R`** (or click **Rotate**) anytime to override manually — sealing multi-sided L-corner fortresses on every flank without breaking continuous 2-layer battlement patrols.

---

## 1. Overview: Why Dual-Axis Fortifications Matter in Isometric Castles

In Phases 4 and 5, players could drag Stone Walls along both axes of the isometric diamond grid and drop a `2 × 2` Gatehouse into the perimeter. There was just one classic limitation: every Gatehouse and Stone Stairs faced a single fixed axis.

If you have ever built a real castle in *Stronghold* (2001), you know that a fortress is rarely a single straight fence — you enclose a courtyard with **perpendicular walls** meeting at corners (a South wall facing the river, an East wall guarding the eastern woods, a North wall facing the siege valley). Putting a single-axis gate on the wrong flank leaves the archway running *into* the stone wall instead of *through* it.

**Phase 6** solves that completely with *Stronghold*'s exact dual-axis model:
1. **Two Isometric Axes (`BuildingOrientation = 'ew' | 'ns'`):** Every `Gatehouse` (`2 × 2`) and `Stone Stairs` (`1 × 1`) carries a first-class orientation in simulation state ([`src/sim/types.ts`](../src/sim/types.ts)).
2. **Smart Auto-Snap (`detectPreferredOrientation`):** Hovering or placing a Gatehouse in a gap between walls — or tucking Stone Stairs against the inner face of a wall — automatically inspects surrounding fortifications and snaps to the seamless axis with zero extra clicks ([`src/sim/buildings.ts`](../src/sim/buildings.ts)).
3. **Instant Manual Override (`R` Key / Rotate Button):** Want a custom sally port or building an entrance before laying curtain walls? Pressing **`R`** or clicking **Rotate** toggles between `'ew'` and `'ns'` manually, passing an explicit `orientation` directly into `engine.placeBuilding(type, x, y, orientation)`.
4. **Full 2-Layer A* Fortress Integration:** Both `'ew'` and `'ns'` Gatehouses independently seal enemy ground forces when closed while keeping their elevated battlements (`wallHeight = 1`) seamlessly connected across perpendicular L-corners for patrolling Archers.

---

## 2. How Isometric Dual-Axis Gatehouses (`'ew'` vs `'ns'`) Work

In Ironkeep's 2:1 isometric projection ([`src/sim/iso.ts`](../src/sim/iso.ts)):
- Increasing **`+X`** runs **down-right** on screen (the **East-West** grid axis).
- Increasing **`+Y`** runs **down-left** on screen (the **North-South** grid axis).

Because a castle wall always runs along one grid axis and the road/portcullis cuts *perpendicularly* through it, there are exactly two orientations needed to build any four-sided fortress — just like original *Stronghold* (2001)'s **North-South** vs **East-West** Gatehouse toggle:

```ts
// src/sim/types.ts
export type BuildingOrientation = 'ew' | 'ns';
```

| Orientation | Wall / Battlement Axis | Road & Portcullis Axis | Isometric Visual Alignment | Ideal Castle Flank |
| :---: | --- | --- | --- | --- |
| **`'ew'`** *(default)* | Runs **East–West** along the **X-axis** (`x - 1` ↔ `x + 2`) | Archway & iron portcullis face **North–South** along the **Y-axis** | Curtain walls plug into the upper-left (`-X`) and lower-right (`+X`) sides; troops march through top-right ↔ bottom-left | **North** & **South** curtain walls |
| **`'ns'`** | Runs **North–South** along the **Y-axis** (`y - 1` ↔ `y + 2`) | Archway & iron portcullis face **East–West** along the **X-axis** | Curtain walls plug into the upper-right (`-Y`) and lower-left (`+Y`) sides; troops march through top-left ↔ bottom-right | **East** & **West** curtain walls |

### Visual Comparison on the Tile Grid

```text
  'ew' Gatehouse (2x2 at [x..x+1, y..y+1])          'ns' Gatehouse (2x2 at [x..x+1, y..y+1])
  Wall line along X, road & portcullis along Y      Wall line along Y, road & portcullis along X

               ^ Road (North / -Y)                               | Stone Wall (North / -Y)
               |                                                 |
    === WALL ==+==[ GATE ]==+== WALL ===               <== Road ==[ GATE ]== Road ==>
               |  [ 2×2  ]  |                            (West)   [ 2×2  ]   (East)
               v Road (South / +Y)                               |
                                                                 | Stone Wall (South / +Y)
```

### Dual-Axis Stone Stairs (`1 × 1`)
Stone Stairs (`stone_stairs`, cost `4 Stone`, `220 HP`) follow the exact same `BuildingOrientation` union so their steps climb straight up into the wall face they lean against:
- **`'ns'` Stairs:** Runs along the **Y-axis** — snaps naturally against the North (`y - 1`) or South (`y + 1`) side of an **East–West** curtain wall.
- **`'ew'` Stairs:** Runs along the **X-axis** — snaps naturally against the West (`x - 1`) or East (`x + 1`) side of a **North–South** curtain wall.

### Rotatable Building Guard (`isRotatableBuilding`)
Only fortifications whose directional geometry matters opt into orientation metadata:
```ts
// src/sim/buildings.ts
export function isRotatableBuilding(type: BuildingType): boolean {
  return type === 'gatehouse' || type === 'stone_stairs';
}
```
All non-rotatable structures (`stone_wall`, `square_tower`, `hovel`, `barracks`, etc.) intentionally keep `building.orientation === undefined` so simulation state stays lean and unambiguous. *(Stone Walls already auto-connect dynamically in all 4 cardinal directions, and Square Towers are symmetrical `2 × 2` bastions.)*

---

## 3. Flank-Counting Auto-Snap (`detectPreferredOrientation`) & Manual `R` / Rotate Override

In plain English, **auto-snap** answers a simple question: *"Which sides of this placement footprint are already touching my castle walls?"*

Inside [`src/sim/buildings.ts`](../src/sim/buildings.ts), a small helper `isFortificationAt(state, tx, ty)` returns `true` whenever an in-bounds tile holds a **`stone_wall`**, **`square_tower`**, or **`gatehouse`**. Using that helper, `detectPreferredOrientation(state, type, x, y)` counts neighboring fortification flanks along each axis:

### 1. Gatehouse (`2 × 2` Footprint `[x..x+1, y..y+1]`)
A `2 × 2` Gatehouse has **4 West/East flank tiles** and **4 North/South flank tiles**:
- **`ewFlanks` (X-axis wall continuity):**
  `(x - 1, y)`, `(x - 1, y + 1)`, `(x + 2, y)`, `(x + 2, y + 1)`
- **`nsFlanks` (Y-axis wall continuity):**
  `(x, y - 1)`, `(x + 1, y - 1)`, `(x, y + 2)`, `(x + 1, y + 2)`

```ts
return nsFlanks > ewFlanks ? 'ns' : 'ew';
```

Notice how cleanly this handles every castle-building scenario:
- **Gap in an East–West wall** (e.g., walls at `(1..3, 4)` and `(6..8, 4)`, Gatehouse at `(4, 4)`): `ewFlanks = 2`, `nsFlanks = 0` → snaps to **`'ew'`**.
- **Gap in a North–South wall** (e.g., walls at `(24, 1..3)` and `(24, 6..8)`, Gatehouse at `(24, 4)`): `nsFlanks = 2`, `ewFlanks = 0` → snaps to **`'ns'`**.
- **Flanked by Square Towers** (e.g., `square_tower` at `(14, 1)` and `(14, 5)`, Gatehouse at `(14, 3)`): `nsFlanks = 4`, `ewFlanks = 0` → snaps to **`'ns'`** because towers count as fortifications too!
- **Open ground or exact tie (`nsFlanks === ewFlanks`):** deterministically defaults to **`'ew'`**.

### 2. Stone Stairs (`1 × 1` Footprint `(x, y)`)
A `1 × 1` Stair tile checks its 4 cardinal neighbors:
- **`ewAdjacent` (X-axis neighbors):** `(x - 1, y)` and `(x + 1, y)`
- **`nsAdjacent` (Y-axis neighbors):** `(x, y - 1)` and `(x, y + 1)`

```ts
return nsAdjacent > ewAdjacent ? 'ns' : 'ew';
```

- Tuck stairs just inside an East–West wall (e.g., stairs at `(2, 8)` north of wall `(2, 9)`): `nsAdjacent = 1`, `ewAdjacent = 0` → snaps to **`'ns'`** so the ramp ascends directly into the South wall.
- Tuck stairs just inside a North–South wall (e.g., stairs at `(8, 2)` west of wall `(9, 2)`): `ewAdjacent = 1`, `nsAdjacent = 0` → snaps to **`'ew'`** so the ramp ascends directly into the East wall.
- Open ground (`0 === 0`) or tie: defaults to **`'ew'`**.

### 3. Seamless Precedence: Manual Override (`R` / Rotate) Always Wins
When a player places a building via `engine.placeBuilding(type, x, y, orientation?)` → `placeBuilding(...)` ([`src/sim/buildings.ts`](../src/sim/buildings.ts) & [`src/sim/engine.ts`](../src/sim/engine.ts)):

```ts
if (isRotatableBuilding(type)) {
  building.orientation = orientation ?? detectPreferredOrientation(state, type, x, y);
}
```

That single nullish-coalescing line gives players the best of both worlds:
- **Zero-friction default (Auto-Snap):** Omit `orientation` (or leave placement in auto mode) and the Gatehouse or Stone Stairs snaps flush to existing walls and towers automatically as you build.
- **Full creative control (`R` key or Rotate button):** Pressing **`R`** or clicking **Rotate** locks an explicit `'ew'` or `'ns'` orientation — overriding `detectPreferredOrientation` even when neighboring walls run the opposite way (for example, when planning a corner barbican or double-gate killbox).

---

## 4. L-Corner Fortress Integration with 2-Layer `(x, y, onWall)` A* Pathfinding

What makes a *Stronghold* castle feel genuinely physical is that **ground traffic and elevated battlement patrols obey two different rules on the exact same Gatehouse tiles**.

In [`src/sim/pathfinding.ts`](../src/sim/pathfinding.ts), `buildUnitNavMasks(state, isPlayer)` stamps every building onto three fast `Uint8Array` navigation masks (`groundMask`, `elevMask`, `stairsMask`) regardless of whether a Gatehouse or Staircase is `'ew'` or `'ns'`:

| Structure | Enemy Ground (`onWall = 0`) | Player Ground (`onWall = 0`) | Player Battlements (`onWall = 1`) | Layer Transition (`0 ↔ 1`) |
| --- | :---: | :---: | :---: | :---: |
| **`stone_wall`** | Blocked | Blocked | Walkable (`wallHeight = 1`) | — |
| **`gatehouse` (Open, `'ew'` or `'ns'`)** | **Passable** | **Passable** | Walkable (`wallHeight = 1`) | — |
| **`gatehouse` (Closed, `'ew'` or `'ns'`)** | **Blocked** | **Blocked** | **Still Walkable** (`wallHeight = 1`) | — |
| **`square_tower`** | Blocked | Blocked | Walkable (`wallHeight = 2`) | — |
| **`stone_stairs` (`'ew'` or `'ns'`)** | Blocked | **Passable** | — | **Only valid ramp** (`0 ↔ 1`) |

### Anatomy of an Airtight L-Corner Fortress (Verified in `tests/phase6.test.ts`)
Consider a classic northwest corner castle enclosing courtyard `[0..8, 0..8]`:

```text
    x:  0  1  2  3  4  5  6  7  8  9  10
  y=0   .  .  .  .  .  .  .  .  . [W] .
  y=1   .  .  .  .  .  .  .  .  . [W] .   <-- North battlement patrol target (9, 1)
  y=2   .  .  .  .  .  .  . [d][S][W] .   <-- 'ew' East Stone Stairs at (8, 2)
  y=3   .  .  .  .  .  .  .  .  . [W] .
  y=4   .  .  .  . [C] .  .  .  . [G][G]  <-- East 'ns' Gatehouse at (9, 4) [9..10, 4..5]
  y=5   .  .  .  .  .  .  .  .  . [G][G]      (wall runs Y, road cuts X)
  y=6   .  .  .  .  .  .  .  .  . [W] .
  y=7   .  . [A] .  .  .  .  .  . [W] .   <-- Friendly Archer starts on ground at (2, 7)
  y=8   .  . [S] .  .  .  .  .  . [W] .   <-- 'ns' South Stone Stairs at (2, 8)
  y=9  [W][W][W][W][G][G][W][W][W][W] .   <-- South 'ew' Gatehouse at (4, 9) [4..5, 9..10]
  y=10  .  .  .  . [G][G] .  .  .  .  .       (wall runs X, road cuts Y)

  Legend: [W] Stone Wall | [G] 2x2 Gatehouse | [S] Stone Stairs | [C] Courtyard (4, 4) | [A] Archer
```

Watch how both layers interact seamlessly across the L-corner:
1. **Selective Gatehouse Choke Points:**
   - Leave **both** gates open → enemies at `(12, 12)` march straight into courtyard `(4, 4)`.
   - Close **only** the South `'ew'` Gatehouse → enemies dynamically reroute around the corner through the open East `'ns'` Gatehouse.
   - Re-open South `'ew'` and close East `'ns'` → enemies pivot back and funnel through the South `'ew'` Gatehouse.
   - Close **both** Gatehouses → `findUnitPath` returns `[]` for invaders approaching from the southeast `(12, 12)`, south `(5, 13)`, and east `(13, 5)`. The castle is 100% sealed!
2. **Unbroken Battlement Patrol Across Both Closed Perpendicular Gates:**
   - Even with **both** Gatehouses slammed shut, a friendly Archer on the ground at `(2, 7)` automatically paths up the `'ns'` South Stone Stairs `(2, 8)` onto `onWall = 1`, runs east across the **closed `'ew'` South Gatehouse battlements**, rounds the corner wall `(9, 9)`, runs north across the **closed `'ns'` East Gatehouse battlements**, and reaches `(9, 1)` at `wallHeight = 1`!
   - Placing perpendicular `'ew'` East Stone Stairs at `(8, 2)` lets the Archer descend back to courtyard ground `(7, 2)` (`wallHeight = 0`) — and even if the South stairs are demolished, troops can climb the East `'ew'` stairs and patrol in reverse across both closed Gatehouses all the way to `(1, 9)`.

```mermaid
flowchart LR
    Ground["Ground Courtyard (onWall = 0)\nArcher at (2, 7)"]
    StairsNS["'ns' South Stairs (2, 8)\nAscend 0 -> 1"]
    GateEW["Closed 'ew' South Gatehouse\n[4..5, 9..10] · Battlements Passable"]
    Corner["L-Corner Wall (9, 9)\nonWall = 1"]
    GateNS["Closed 'ns' East Gatehouse\n[9..10, 4..5] · Battlements Passable"]
    NorthWall["North Battlement (9, 1)\nwallHeight = 1"]
    StairsEW["'ew' East Stairs (8, 2)\nDescend 1 -> 0"]

    Ground --> StairsNS --> GateEW --> Corner --> GateNS --> NorthWall --> StairsEW
```

---

## 5. Phase 6 Verification Summary (`tests/phase6.test.ts`)

All **3 / 3 headless simulation tests** in [`tests/phase6.test.ts`](../tests/phase6.test.ts) pass cleanly (**`16 ms`**):

| # | Test Case (`tests/phase6.test.ts`) | Verified Behavior | Status |
| :-: | --- | --- | :---: |
| **1** | **Rotatable Type Identification & Explicit `'ew'` / `'ns'` Preservation** | Confirms `isRotatableBuilding` returns `true` for `gatehouse` and `stone_stairs` and `false` for `stone_wall`, `square_tower`, `hovel`, and `barracks`; verifies explicit `'ew'` and `'ns'` orientations persist via `engine.placeBuilding` and `placeBuilding`; confirms non-rotatable buildings keep `orientation === undefined` and default to `'ew'` in `detectPreferredOrientation` | **PASS** |
| **2** | **Flank-Counting Auto-Snap (`detectPreferredOrientation`) & Manual Override** | Verifies open ground defaults to `'ew'`; confirms `gatehouse` auto-snaps to `'ew'` between East–West walls and to `'ns'` between North–South walls or North–South Square Towers; confirms explicit `'ns'` override still wins even when flanked East–West; verifies `stone_stairs` auto-snaps to `'ns'` against Y-axis walls and `'ew'` against X-axis walls | **PASS** |
| **3** | **Airtight L-Corner Fortress & Continuous Dual-Gate Battlement Patrols** | Constructs a full L-shaped fortress with auto-snapped South `'ew'` and East `'ns'` Gatehouses plus `'ns'` South and `'ew'` East Stone Stairs; proves enemy routing switches cleanly when toggling either gate individually and blocks completely (`[]`) from south, east, and southeast when both are closed; steps live movement (`14 s`) to verify a friendly Archer climbs `'ns'` stairs, traverses **both** closed perpendicular Gatehouses to `(9, 1)` at `wallHeight = 1`, descends via `'ew'` East stairs (`5 s`) to `wallHeight = 0`, and reverse-patrols across both closed Gatehouses | **PASS** |

### Phase 6 Completion Checklist
- [x] **Dual-Axis Orientation Model (`BuildingOrientation = 'ew' | 'ns'`):** Stored cleanly on rotatable `gatehouse` and `stone_stairs` buildings in `src/sim/types.ts` and `src/sim/buildings.ts`.
- [x] **Smart Wall/Tower Auto-Snap (`detectPreferredOrientation`):** Counts adjacent `stone_wall`, `square_tower`, and `gatehouse` flanks along X vs. Y axes to align Gatehouses and Stone Stairs automatically.
- [x] **Manual Override Support (`orientation?` parameter / `R` / Rotate):** Explicit `'ew'` or `'ns'` choice cleanly overrides auto-detection in `placeBuilding` and `GameEngine.placeBuilding`.
- [x] **Full 2-Layer A* Fortress Compatibility:** Perpendicular closed Gatehouses seal enemy ground routes from all sides while maintaining uninterrupted elevated battlement patrols across corners.
- [x] **Headless Test Coverage:** `tests/phase6.test.ts` (`3 / 3` passing) verifies type detection, auto-snap, manual override, dual-gate sealing, and live multi-gate archer patrols.
