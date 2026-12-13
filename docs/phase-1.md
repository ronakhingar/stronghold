# Phase 1 — Isometric Engine, Deterministic Valley & 2.5D Pixel-Art Foundation

> **Level 1: *The Valley of Ironkeep***  
> A headless 20 Hz simulation core paired with a classic 2:1 isometric 2.5D canvas renderer inspired by *Stronghold* (2001).

---

## 1. Overview & *Stronghold* (2001) Visual Direction

Phase 1 lays the architectural bedrock of **Ironkeep**: before we place a single Keep, Granary, or stone battlement, the world itself must feel tactile, readable, and rock-solid under the hood.

### What Was Built in Phase 1
- **Level 1 — *The Valley of Ironkeep*:** A deterministic `48 × 48` (`2,304`-tile) medieval European valley anchored around a flat central keep plateau at `(24, 24)`, framed by northern/eastern/western wooded hills, rocky stone outcrops, a meandering southern river, and a rich fertile floodplain.
- **Classic 2.5D Pixel-Art Visual Direction:** Inspired by Firefly Studios' *Stronghold* (2001), we favor crisp, hand-crafted 2D diamond tiles, layered elevation cliffs, organic pine/oak canopies, and weathered granite boulders over blurry 3D polygons. Our UI chrome (`src/style.css`) pairs an obsidian canvas frame (`#1a1714`) with medieval parchment (`#ece2cc`), bronze (`#6e583b`), and gold (`#b8944f`) accents.
- **Offscreen Sprite Cache:** Instead of redrawing dozens of vector shapes, bevels, and shading pixels for 2,304 tiles every frame, terrain variants (`variant: 0..3`), cliff faces, trees, and stone outcrops are pre-rendered into an offscreen pixel-art sprite cache and blitted onto the main `<canvas>` at 60 FPS with crisp nearest-neighbor scaling.
- **8-Directional Animation Foundation:** Classic isometric RTS games represent characters and siege units facing the 8 compass bearings (`N, NE, E, SE, S, SW, W, NW`) rather than rotating a flat top-down sprite. [`src/render/animation.ts`](../src/render/animation.ts) implements `Direction8`, `vectorToDirection8(dx, dy)`, deterministic cyclic frame stepping via `getAnimFrame(timeSeconds, fps, frameCount, phaseOffset)`, and ambient soaring valley birds (`createAmbientBirds`, `updateAmbientBirds`) — laying the exact groundwork for Phase 2 peasants, woodcutters, and ox tethers.

---

## 2. How 2:1 Isometric Projection Works

In a top-down tile grid, each square sits neatly at `(gx, gy)`. To create the classic *Stronghold* / *Age of Empires II* 2.5D perspective, we rotate the grid 45° and squash the vertical axis by half — a **2:1 isometric projection**.

In [`src/sim/iso.ts`](../src/sim/iso.ts), three constants define the entire world geometry:

| Constant | Value (px) | Plain-English Meaning |
| --- | :---: | --- |
| `TILE_WIDTH` | `64` | Full horizontal width of one ground diamond (`HALF_TILE_WIDTH = 32`) |
| `TILE_HEIGHT` | `32` | Full vertical height of one ground diamond (`HALF_TILE_HEIGHT = 16`) |
| `ELEVATION_STEP` | `12` | Vertical pixel lift per terrain height level (`elevation ∈ {0, 1, 2}`) |

Because `TILE_WIDTH / TILE_HEIGHT === 2`, every diagonal tile edge marches cleanly **2 pixels horizontally for every 1 pixel vertically** — eliminating jagged "stair-step" pixel-art edges.

### Grid → Screen (`gridToScreen`)
Moving `+1` along `gx` steps down-right (`+32, +16`); moving `+1` along `gy` steps down-left (`-32, +16`). Adding elevation lifts the tile straight up on screen (subtracting from screen `y`, since canvas `y` grows downward):

```ts
// src/sim/iso.ts
x = (gx - gy) * (TILE_WIDTH / 2)                      // (gx - gy) * 32
y = (gx + gy) * (TILE_HEIGHT / 2) - elevation * 12    // (gx + gy) * 16 - elevation * 12
```

### Screen → Grid (`screenToGrid`)
For any known flat elevation plane, `screenToGrid(sx, sy, elevation)` is the exact algebraic inverse of `gridToScreen`:
1. Undo the vertical elevation lift: `adjustedY = sy + elevation * ELEVATION_STEP`.
2. Recover the difference and sum: `gxMinusGy = sx / 32` and `gxPlusGy = adjustedY / 16`.
3. Solve for `gx` and `gy`:
   - `gx = (gxPlusGy + gxMinusGy) * 0.5`
   - `gy = (gxPlusGy - gxMinusGy) * 0.5`

Round-tripping `gridToScreen → screenToGrid → gridToScreen` is verified in `tests/phase1.test.ts` to stay accurate within **`< 1e-6`** across corners, centers, fractional positions, and all elevations `0..2`.

### Why Clicking Elevated Tiles Needs `screenToTile`
Here is a classic isometric trap: when a user clicks pixel `(sx, sy)` on the canvas, **we do not know the tile's elevation yet**!

Think about a hilltop tile at elevation `2`: it is lifted **`24 px`** straight up on screen (`2 * 12 px`). That means its top diamond visually covers the screen space where flat (`elevation = 0`) tiles behind it would sit! If you only called `screenToGrid(sx, sy, 0)` and rounded the result, clicking a hilltop would mistakenly select the flat tile hidden *behind* the hill.

[`screenToTile(sx, sy, map)`](../src/sim/iso.ts) solves this cleanly in four steps:
1. **Estimate the flat neighborhood:** Call `screenToGrid(sx, sy, 0)` to find the ground-level region under the cursor.
2. **Gather candidate tiles:** Collect a small window around that point (`[floor(gx) - 2 .. ceil(gx) + 4]` by `[floor(gy) - 2 .. ceil(gy) + 4]`). Notice the `+4` bias toward larger `gx, gy`: elevated tiles shift *upward* on screen, so the elevated tile occupying pixel `(sx, sy)` often sits further down-right in grid coordinates than the flat projection suggests.
3. **Sort front-to-back:** Sort candidates in **reverse** draw order — descending `x + y`, with higher `elevation` winning ties. The tile closest to the camera is tested first so foreground hills naturally occlude tiles behind them.
4. **Two-pass hit testing:**
   - **Pass 1 (Top Diamond Face):** Test the normalized Manhattan distance inside each candidate's lifted rhombus:
     ```text
     |sx - center.x| / 32 + |sy - center.y| / 16 <= 1 + 1e-9
     ```
     The first matching candidate is the exact visible tile top under the mouse.
   - **Pass 2 (Elevated Cliff Skirts):** If the cursor falls on the vertical rock/earth side wall of an elevated tile (`elevation > 0`) rather than its top diamond, test the vertical band between the diamond's lower edges and `lowerEdgeY + elevation * 12`. This prevents frustrating "dead-zone" clicks along hillsides.

Our test suite proves this works by clicking the projected center of **all 2,304 tiles** on the generated map (across elevations `0`, `1`, and `2`) and asserting 100% exact hits.

---

## 3. Painter's Algorithm Depth Sorting

In 2D canvas rendering there is no hardware GPU Z-buffer — whichever sprite you draw **last** paints directly on top of what was drawn earlier. This technique is called the **Painter's Algorithm**: just like an oil painter painting the distant sky, then mountains, then trees, then foreground knights, we draw everything strictly **back-to-front**.

### Why `x + y` Is the Magic Sort Key
Look back at the vertical projection formula:
```text
screenY = (gx + gy) * 16 - elevation * 12
```
Along the ground plane, distance toward the camera increases strictly with **`gx + gy`**:
- Tile `(0, 0)` sits at the very top (north tip) of the isometric diamond (`x + y = 0`) → **drawn first**.
- Tiles `(1, 0)` and `(0, 1)` share diagonal row `x + y = 1` → **drawn next**, overlapping the front edges of `(0, 0)`.
- Tile `(47, 47)` sits at the very bottom (south tip) (`x + y = 94`) → **drawn last**.

In [`src/sim/iso.ts`](../src/sim/iso.ts), `getDepthKey(gx, gy, layer = 0)` formalizes this for both ground tiles and tall props/units:

```ts
export function getDepthKey(gx: number, gy: number, layer = 0): number {
  return (gx + gy) * 100 + layer;
}
```

Multiplying `gx + gy` by `100` creates a clean sub-layer slot (`0..99`) on every diagonal row:
- **`layer = 0`:** Ground tile diamond & cliff skirt.
- **Higher `layer` values (e.g., `1`, `10`, `20`):** Trees, stone outcrops, castle walls, peasants, and banners standing *on* that tile always draw **above** their own ground tile, yet still draw **behind** any ground tile or structure on the next diagonal row (`gx + gy + 1`).

That single formula guarantees that tall oak canopies, elevated ridges, and future 3-story Keep towers overlap cleanly without visual clipping bugs.

---

## 4. Deterministic Map Generation & Fixed-Timestep Engine

### Seeded Procedural Valley (`mulberry32`, Seed `1066`)
If you used JavaScript's `Math.random()` to generate the valley, every page reload would produce a different map — making replays, debugging, and automated unit tests impossible.

Instead, [`src/sim/map.ts`](../src/sim/map.ts) implements **Mulberry32**, a tiny, fast, 100% deterministic 32-bit pseudorandom number generator (`PRNG`). Give `generateValleyMap(48, 48, 1066)` the seed **`1066`** (a historical nod to the Battle of Hastings), and it produces the **exact same 2,304 tiles, elevations, trees, and stone outcrops** on every machine, every run.

To make the landscape look like a real medieval valley rather than TV static, the generator combines `mulberry32` with 2D smooth value noise (`valueNoise2D` with cubic `smoothstep`) and multi-octave **fractional Brownian motion (`fbm2D`)** across a 4-pass pipeline:

1. **Pass 1 — Base Elevation & Hydrology:** Carves a meandering southern river (`water`, elevation `0`) with sandy banks (`sand`), spreads a lush `fertile` floodplain along the riverbanks, flattens a clear buildable `grass` plateau around `keepSite = (24, 24)` (`keepRadius ≈ 7.44` tiles, elevation `1`), and raises scenic hills (`elevation = 2`) along the north, west, and east rims.
2. **Pass 2 — Elevation Smoothing:** Any elevation `2` tile touching an elevation `0` tile in its 8-neighbor ring is lowered to `1`. This guarantees gentle, walkable slopes where adjacent tiles never differ by more than **1 elevation step** (`|e(a) - e(b)| <= 1`).
3. **Pass 3 — Rocky Stone Outcrops:** Places 4 natural stone clusters near the northern, western, and eastern hills (`250–400` stone per tile; `passable: false`, `buildable: false`).
4. **Pass 4 — Harvestable Forest Clusters:** Grows dense pine/oak woodlands in the north, east, west, and southern-bank quadrants (`100–160` wood per tile; `passable: true`, `buildable: false`) while keeping the central Keep plateau open for castle building.

### Fixed-Timestep Simulation Engine (`20 Hz` Logic vs `60 FPS` Rendering)
A classic beginner mistake in browser games is tying game logic directly to `requestAnimationFrame`:
```text
❌ peasant.x += speed * frameDelta   // Runs differently on 60 Hz vs 144 Hz monitors!
```
Variable frame rates cause jittery physics, inconsistent resource rates, and bugs when a player switches browser tabs for 10 seconds and comes back to a giant `frameDelta`.

[`src/sim/engine.ts`](../src/sim/engine.ts) decouples **simulation time** from **render time** using a **fixed-timestep accumulator**:

| Parameter | Value | Role |
| --- | :---: | --- |
| `TICK_RATE` | `20 Hz` | Simulation advances in exact discrete logic ticks (`20 ticks / sim-second`) |
| `FIXED_DT` | `0.05 s` | Exact duration of one logic tick (`1 / 20`) |
| `MAX_FRAME_DELTA` | `0.25 s` | Spiral-of-death clamp (even a 10 s tab-switch lag spike processes at most `0.25 s` = 5 ticks at 1x) |
| `SimSpeed` | `0 \| 1 \| 2` | `0` = Paused, `1` = Normal (`20 ticks/s`), `2` = Fast (`40 ticks/s`) |

Every render frame (at 60 FPS, 120 FPS, or 144 FPS), `engine.step(realDeltaSeconds)`:
1. Ignores non-positive or `NaN` deltas and clamps spikes to `0.25 s`.
2. Returns immediately (`0` ticks) if paused (`speed === 0`), while `togglePause()` remembers `lastActiveSpeed` so unpausing from `2x` resumes at `2x`.
3. Adds `clampedDelta * speed` to an internal `accumulator` and consumes as many exact `0.05 s` ticks as fit.
4. Returns `{ ticksRun, alpha }`, where `alpha ∈ [0, 1]` is the leftover fraction of a tick — allowing the 60 FPS renderer to smoothly interpolate moving units between tick `N` and tick `N + 1`.

Because `GameEngine` has **zero DOM or `<canvas>` dependencies**, we can run hundreds of simulated seconds headlessly inside Vitest in milliseconds — making economy and siege logic trivially testable.

---

## 5. Controls & Architecture Map

### Camera & Simulation Controls
| Control | Action |
| --- | --- |
| **W / A / S / D** or **Arrow Keys** | Pan the isometric camera smoothly across the valley |
| **Mouse Drag** (Right-click or Middle-click / Click-drag) | Pan the camera freely |
| **Mouse Wheel** | Zoom in / out anchored to the cursor (`IsoCamera.zoomAt`, range `0.5×` – `2.2×`, default `1.1×`) |
| **Mouse Hover / Left-Click** | Elevation-aware tile picking (`screenToTile`) highlighting the hovered/selected tile and inspecting its coordinates, terrain, elevation, and resources |
| **Space** / Pause Button | Toggle simulation pause (`togglePause()`, restoring prior `1x`/`2x` speed) |
| **`1` / `2`** or HUD Speed Buttons | Switch simulation speed between `1x` (20 ticks/s) and `2x` (40 ticks/s) |

### Phase 1 Architecture Map
Phase 1 enforces a strict boundary between **pure headless simulation (`src/sim/`)** and **browser rendering/UI**:

| Path | Responsibility |
| --- | --- |
| [`src/sim/types.ts`](../src/sim/types.ts) | Core immutable-friendly TypeScript types (`TerrainType`, `Tile`, `MapData`, `SimSpeed`, `SimState`, `StepResult`, `MapStats`) |
| [`src/sim/iso.ts`](../src/sim/iso.ts) | 2:1 isometric math (`TILE_WIDTH`, `TILE_HEIGHT`, `ELEVATION_STEP`), `gridToScreen`, `screenToGrid`, `getDepthKey`, and elevation-aware `screenToTile` |
| [`src/sim/map.ts`](../src/sim/map.ts) | Seeded `mulberry32` PRNG, smooth 2D/fBm noise, 4-pass `generateValleyMap(48, 48, 1066)`, safe `getTile`, and `getMapStats` |
| [`src/sim/engine.ts`](../src/sim/engine.ts) | Pure headless `GameEngine` with `20 Hz` fixed-timestep accumulator, `MAX_FRAME_DELTA` clamp, and `0 / 1x / 2x` speed controls |
| [`src/render/camera.ts`](../src/render/camera.ts) | `IsoCamera` with zoom-to-cursor (`0.5×–2.2×`, default `1.1×`), smooth pan, map clamping (`clampToMap`), and elevation-aware frustum culling (`getVisibleTileBounds`) |
| [`src/render/animation.ts`](../src/render/animation.ts) | 8-directional facing (`Direction8`, `vectorToDirection8`), deterministic frame cycling (`getAnimFrame`), and ambient soaring valley birds (`createAmbientBirds`, `updateAmbientBirds`) |
| `src/render/` *(Sprite Cache & Canvas Renderer)* | Offscreen 2.5D pixel-art tile/prop sprite cache, Painter's Algorithm tile renderer, and hover/selection highlight |
| `src/main.ts` *(Entry Point)* | Wires `GameEngine`, `<canvas>` `requestAnimationFrame` loop, keyboard/mouse controls, and the medieval HUD overlay |
| [`src/style.css`](../src/style.css) | Stronghold-inspired obsidian, parchment, bronze, and gold visual styling |
| [`index.html`](../index.html) | Minimal viewport shell hosting `#game-canvas` and `#hud-root` |
| [`tests/phase1.test.ts`](../tests/phase1.test.ts) | 14 Vitest unit tests verifying projection precision, 2,304-tile picking, map determinism, terrain invariants, and fixed-timestep engine accuracy |

---

## 6. Phase 1 Metrics & Next Steps

### Level 1 (*The Valley of Ironkeep*) — Verified Metrics (`seed = 1066`)
All metrics below were computed directly from `generateValleyMap(48, 48, 1066)` and verified by the Phase 1 Vitest suite (**14 / 14 tests passing**):

| Metric | Value |
| --- | --- |
| **Map Dimensions** | `48 × 48` (`2,304` total tiles) |
| **PRNG Seed** | `1066` (100% deterministic) |
| **Central Keep Site** | `(24, 24)` on a clear, flat elevation-`1` buildable plateau (`> 140` clear grass tiles within radius `7`) |
| **Passable Tiles** | `2,065` (`89.6%`) |
| **Buildable Tiles** | `1,000` (`43.4%`) |
| **Total Harvestable Wood** | `126,862` (`100–160` wood per forest tile) |
| **Total Quarriable Stone** | `28,683` (`250–400` stone per stone tile) |
| **Max Neighbor Elevation Step** | `<= 1` across every 8-adjacent pair on the map |
| **Simulation Tick Rate** | `20 Hz` (`FIXED_DT = 0.05 s`, `MAX_FRAME_DELTA = 0.25 s`) |

#### Terrain Composition Breakdown
| Terrain | Tile Count | Share | Elevation(s) | Passable | Buildable | Resource |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Forest** (`forest`) | `978` | `42.4%` | `1, 2` | Yes | No | `126,862` wood |
| **Grass** (`grass`) | `680` | `29.5%` | `1, 2` | Yes | Yes | — |
| **Fertile** (`fertile`) | `320` | `13.9%` | `0, 1` | Yes | Yes | Prime farmland |
| **Water** (`water`) | `150` | `6.5%` | `0` | No | No | River barrier |
| **Stone** (`stone`) | `89` | `3.9%` | `1, 2` | No | No | `28,683` stone |
| **Sand** (`sand`) | `87` | `3.8%` | `0` | Yes | No | Riverbank |

#### Elevation Distribution
- **Elevation `0` (Riverbed & Low Floodplain):** `447` tiles (`19.4%`)
- **Elevation `1` (Central Plateau & Meadow):** `1,373` tiles (`59.6%`)
- **Elevation `2` (Scenic Ridges & Hills):** `484` tiles (`21.0%`)

---

### Preview of Phase 2 — Castle Core & Physical Logistics Economy
With a rock-solid isometric valley, depth-sorted pixel-art renderer, and deterministic `20 Hz` engine in place, **Phase 2** brings *Ironkeep* to life with *Stronghold*'s signature **physical logistics economy**:
1. **Castle Core Buildings:** Place the **Keep** on `(24, 24)` alongside the **Stockpile** (wood/stone storage), **Granary** (food storage), **Woodcutter's Hut**, **Stone Quarry** + **Ox Tether**, **Apple Orchard / Wheat Farm**, and **Hovels** (housing).
2. **A\* Pathfinding & Physical Workers:** Instead of magic teleporting resources, animated 8-directional peasants will physically walk from the Keep campfire to workplaces, chop real trees (`tile.wood`), quarry real outcrops (`tile.stone`), and haul visible loads back to the Stockpile and Granary.
3. **Popularity, Rations & Taxes:** Introduce the medieval Scribe HUD — balancing food rations, tax rates, and population growth so your stronghold thrives before enemy raiders arrive in later phases.
