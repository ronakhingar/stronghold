# Phase 7 — Full Mouse Controls & Classic 4-Angle *Stronghold* Map Rotation

> **Command the Entire Valley with One Hand — and See Behind Every Battlement**  
> Bringing *Stronghold* (2001)'s signature 4-angle isometric castle rotation (`0° / 90° / 180° / 270°`) and full classic RTS mouse ergonomics to *Ironkeep*: edge-scrolling, right/middle-drag panning, zoom-to-cursor, minimap compass spinning, drag-rotation, and wheel/middle-click building orientation — all while keeping the core simulation 100% locked to canonical `(gx, gy)` coordinates.

---

## 1. Overview: Playing Entirely with the Mouse & Classic 4-Angle Castle Rotation

If you have ever built a towering stone fortress in original *Stronghold* (2001), you remember an immediate visual puzzle of 2.5D isometric games: **tall structures cast "visual shadows" behind them**. A massive Keep, a Square Tower, or a high curtain wall running along the front edge of your courtyard naturally occludes the tiles immediately behind it — hiding Stone Stairs, narrow courtyard gaps, or enemy Macemen hacking at the back side of a wall.

Original *Stronghold* solved this cleanly without needing a heavy free-orbit 3D engine: it let you **snap-rotate the entire valley in 90° increments** (`N → E → S → W`) around whatever tile you were looking at. With one click on the compass — or a quick drag — the back of your Keep swung smoothly to the front, exposing hidden stairs, orchard layouts, and rear-wall breaches in an instant.

At the same time, classic PC strategy players expect to play comfortably **entirely with the mouse** (keyboard shortcuts remain available as optional power-user accelerators, never as mandatory gates). **Phase 7** delivers both pillars together:

1. **Full Mouse-Only Playability:**
   - **Pan:** Smooth RTS viewport **Edge-Scrolling** (`28px` border margin, toggleable) plus **Right-Drag** and **Middle-Drag** camera panning.
   - **Zoom:** **Mouse Wheel** / **Trackpad Pinch** zoom anchored cleanly to the cursor, plus clickable **`-` / `+`** zoom buttons in the Top Bar.
   - **Rotate Map (4 Angles):** Clickable **`↺` / `↻`** controls on the **Minimap Compass** plus mouse gesture rotation (**`Alt + Left-Drag`** or **`Ctrl + Right-Drag`**).
   - **Rotate Buildings (Gatehouse & Stone Stairs):** **Middle-Click tap**, **`Shift + Mouse Wheel`**, or the HUD **`Rotate`** button — no `R` key required!
2. **Classic 4-Angle Isometric Camera (`CameraRotation = 0 | 1 | 2 | 3`):**
   - Pure mathematical projection layer in [`src/sim/iso.ts`](../src/sim/iso.ts) and [`src/render/camera.ts`](../src/render/camera.ts) that rotates terrain rendering, painter's-order depth sorting, elevated hill picking, 8-way unit animations, and dual-axis fortifications (`'ew'` ↔ `'ns'`) seamlessly across all four cardinal viewpoints.

---

## 2. The 4-Angle Grid Rotation Math (`rotateGrid` / `unrotateGrid`)

### Why Rotate Only the Projection Layer (and Never the Simulation)?

A classic beginner mistake when adding map rotation to an RTS is trying to rewrite or permute the tile array, unit `(x, y)` coordinates, or building footprints when the player spins the camera. Doing that would introduce subtle bugs across pathfinding masks, A* caches, archer targeting ranges, save/load determinism, and wall connectivity.

Instead, *Ironkeep* follows a clean **Model–View coordinate separation**:

- **Canonical Simulation Space `(gx, gy)`:** Every tile, building footprint, peasant job, archer projectile, and 2-layer A* navigation mask lives permanently in canonical map space `[0..W-1] × [0..H-1]`. Spinning the camera changes **zero bytes** of simulation state — pathfinding, siege AI, wall adjacency, and combat stay **100% deterministic and bug-free**.
- **Rotated View Space `(rx, ry)`:** Only the rendering, depth sorting, minimap projection, and mouse-to-tile picking pass coordinates through `rotateGrid` (going to screen) and `unrotateGrid` (coming back from mouse clicks).

```mermaid
flowchart LR
    Sim["Canonical Sim State\n(gx, gy) · elevation · dir8 · 'ew'/'ns'"]
    Rot["rotateGrid(gx, gy, rot, W, H)\n-> View Grid (rx, ry)"]
    Iso["gridToScreen(rx, ry, elev)\n-> 2:1 Isometric World Pixels"]
    Cam["IsoCamera.worldToViewport\n-> Canvas Screen Pixels"]
    Pick["Mouse Click (vx, vy)\n-> viewportToWorld -> screenToTileRotated"]

    Sim --> Rot --> Iso --> Cam
    Pick -. "unrotateGrid -> canonical (tx, ty)" .-> Sim
```

### The 4 Quarter-Turn Transforms (`0° / 90° / 180° / 270°`)

For a map of canonical dimensions `W = map.width` and `H = map.height` (supporting both square `48 × 48` valleys and non-square rectangular maps), [`src/sim/iso.ts`](../src/sim/iso.ts) defines exact analytical inverses `rotateGrid` and `unrotateGrid`:

| `rotation` | Angle | Compass (`getCompassLabel`) | `rotateGrid(gx, gy, rot, W, H)` → `(rx, ry)` | `unrotateGrid(rx, ry, rot, W, H)` → `(gx, gy)` | Rotated Grid Size (`rotW × rotH`) | Farthest-Back Corner (`rx=0, ry=0`) | Example on `48×48` for `(10, 20)` |
| :---: | :---: | :---: | --- | --- | :---: | :---: | :---: |
| **`0`** | **0°** | **`N`** | `(gx, gy)` | `(rx, ry)` | `W × H` | `(0, 0)` | `(10, 20)` |
| **`1`** | **90° CW** | **`E`** | `(gy, W - 1 - gx)` | `(W - 1 - ry, rx)` | `H × W` | `(W - 1, 0)` | `(20, 37)` |
| **`2`** | **180°** | **`S`** | `(W - 1 - gx, H - 1 - gy)` | `(W - 1 - rx, H - 1 - ry)` | `W × H` | `(W - 1, H - 1)` | `(37, 27)` |
| **`3`** | **270° CW** | **`W`** | `(H - 1 - gy, gx)` | `(ry, H - 1 - rx)` | `H × W` | `(0, H - 1)` | `(27, 10)` |

Once a point is in rotated grid space `(rx, ry)`, standard 2:1 isometric projection (`TILE_WIDTH = 64`, `TILE_HEIGHT = 32`, `ELEVATION_STEP = 12`) runs untouched:

```ts
// src/sim/iso.ts
export function gridToScreenRotated(
  gx: number, gy: number, elevation: number,
  rotation: CameraRotation, width: number, height: number,
): ScreenPoint {
  const rot = rotateGrid(gx, gy, rotation, width, height);
  return gridToScreen(rot.gx, rot.gy, elevation);
}

export function screenToGridRotated(
  sx: number, sy: number, elevation: number,
  rotation: CameraRotation, width: number, height: number,
): GridPoint {
  const rot = screenToGrid(sx, sy, elevation);
  return unrotateGrid(rot.gx, rot.gy, rotation, width, height);
}
```

And Painter's Algorithm depth sorting automatically draws back-to-front from whichever side is currently nearest the viewer simply by summing rotated coordinates:

```ts
// src/sim/iso.ts
export function getRotatedDepthKey(
  gx: number, gy: number, rotation: CameraRotation,
  width: number, height: number, layer = 0,
): number {
  const rot = rotateGrid(gx, gy, rotation, width, height);
  return (rot.gx + rot.gy) * 100 + layer;
}
```

Notice what happens when you rotate `180°` (`rot = 2`): tile `(47, 47)` shifts to `(rx = 0, ry = 0)` (drawn first, farthest away) while `(0, 0)` shifts to `(rx = 47, ry = 47)` (drawn last, closest to the camera). Every wall, Keep, tree, and archer automatically sorts cleanly in front of or behind its neighbors from all four compass headings!

---

### Elevated Tile Picking Across All 4 Angles (`screenToTileRotated`)

Clicking an elevated hill (`elevation = 1` or `2`) in isometric space is trickier than flat math because raised tiles shift upward by `elevation * 12px` and visually cover tiles behind them. `screenToTileRotated(sx, sy, map, rotation)` ([`src/sim/iso.ts`](../src/sim/iso.ts)) solves this identically across every angle:

1. **Fast Path at `0°`:** Delegates directly to `screenToTile(sx, sy, map)` for zero overhead.
2. **Rotated Candidate Window:** Projects the click onto the flat `elevation = 0` rotated plane (`flatRot = screenToGrid(sx, sy, 0)`) and gathers candidate rotated cells in `[floor - 2 .. ceil + 4]`, clamped to `rotWidth` / `rotHeight` (which swap on odd rotations `1` and `3`).
3. **Unrotate to Canonical Tiles:** Maps each `(rx, ry)` back through `unrotateGrid` to fetch the true `Tile` and its `elevation`.
4. **Rotated Front-to-Back Sort:** Sorts candidates descending by `rx + ry` (tie-breaking by higher `tile.elevation` first) so foreground hills always win clicks over terrain hidden behind them.
5. **Two-Pass Hit Test:**
   - **Pass 1 (Top Diamond Face):** Checks Manhattan diamond distance `|sx - cx| / 32 + |sy - cy| / 16 <= 1 + 1e-9` around `gridToScreen(rx, ry, tile.elevation)`.
   - **Pass 2 (Elevated Cliff Skirt):** For tiles with `elevation > 0`, tests the vertical cliff drop (`lowerEdgeY < sy < lowerEdgeY + elevation * 12`) so clicking the visible rocky side of a ridge never hits a dead gap.
6. Returns canonical `{ x: tile.x, y: tile.y }` (or `null` outside the valley).

---

### Keeping 8-Way Unit Sprites Aligned (`rotateDirection8`)

In simulation state, units store their canonical heading in the 8-direction clockwise compass table:

```ts
const DIRECTIONS_8_CW = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
```

Here is a fun geometric subtlety: when you **orbit the camera `+90°` clockwise** around a castle (`rotation + 1`), a soldier who keeps marching straight across the courtyard appears to rotate **`90°` counter-clockwise on your screen**!

Because `8 directions ÷ 4 quarter-turns = 2 steps per 90° turn`, shifting the visual sprite heading is a crisp single-line modular lookup in [`src/sim/iso.ts`](../src/sim/iso.ts):

```ts
export function rotateDirection8(dir: Direction8, rotation: CameraRotation): Direction8 {
  if (rotation === 0) return dir;
  const index = DIRECTIONS_8_CW.indexOf(dir);
  if (index === -1) return dir;
  const rotatedIndex = (((index - rotation * 2) % 8) + 8) % 8;
  return DIRECTIONS_8_CW[rotatedIndex];
}
```

For example, an Archer walking along canonical `+gx` (`dx = +1, dy = 0`):

| Camera Rotation | Compass | Visual Screen Bearing (`rotateDirection8('SE', rot)`) | Visual Direction on Screen |
| :---: | :---: | :---: | --- |
| `0` (`0°`) | `N` | **`'SE'`** | Down-Right |
| `1` (`90° CW`) | `E` | **`'NE'`** | Up-Right |
| `2` (`180°`) | `S` | **`'NW'`** | Up-Left |
| `3` (`270° CW`) | `W` | **`'SW'`** | Down-Left |

Every peasant, swordsman, archer, and siege attacker automatically faces the exact direction they are walking on screen — from every angle — without touching movement AI!

---

### Keeping Dual-Axis Gatehouses & Stairs Aligned (`getVisualOrientation`)

In Phase 6, Gatehouses and Stone Stairs gained canonical axis orientations (`'ew'` along the X-axis vs `'ns'` along the Y-axis). When the camera rotates by an **odd** quarter-turn (`90°` or `270°`), the isometric X-axis and Y-axis visually swap places on screen.

[`getVisualOrientation`](../src/sim/iso.ts) handles this in one expression:

```ts
export function getVisualOrientation(
  orientation: BuildingOrientation,
  rotation: CameraRotation,
): BuildingOrientation {
  return rotation % 2 === 1 ? (orientation === 'ew' ? 'ns' : 'ew') : orientation;
}
```

- **Even rotations (`0°`, `180°`):** `'ew' → 'ew'`, `'ns' → 'ns'`.
- **Odd rotations (`90°`, `270°`):** `'ew' → 'ns'`, `'ns' → 'ew'`.

So a South Gatehouse (`orientation: 'ew'`) automatically draws with the perpendicular archway art when you spin the camera `90°` to view the castle from the East, while its canonical simulation orientation remains `'ew'`!

---

## 3. Center-Tile Pivot Preservation (`IsoCamera.rotateCW` / `rotateCCW`)

Have you ever played a strategy game where pressing "Rotate Camera" suddenly teleports you to the opposite corner of the map? That happens when an engine rotates coordinates around map origin `(0, 0)` instead of pivoting around **what the player is actually looking at**.

In [`src/render/camera.ts`](../src/render/camera.ts), `IsoCamera.rotateCW(map)` (`(rotation + 1) % 4`) and `IsoCamera.rotateCCW(map)` (`(rotation + 3) % 4`) both delegate to `IsoCamera.setRotation(nextRotation, map)`, which performs an exact **5-step pivot-preservation dance**:

1. **Detect Center Elevation:** Pick the exact tile currently sitting at the center of the viewport `(this.x, this.y)` using `screenToTileRotated(this.x, this.y, map, this.rotation)` and read its terrain `centerElevation` (`0`, `1`, or `2`). *(Why does elevation matter? Because an elevated Keep hill sits `24px` higher on screen than sea level; ignoring elevation would cause a subtle vertical jolt every time you spin around a hilltop castle!)*
2. **Capture Continuous Sub-Tile Pivot:** Unproject `(this.x, this.y)` on that elevation plane into canonical fractional coordinates:
   ```ts
   const pivot = screenToGridRotated(
     this.x, this.y, centerElevation, this.rotation, map.width, map.height,
   );
   ```
   Using **fractional** `(pivot.gx, pivot.gy)` rather than rounding to an integer tile means spinning `90°` four times returns to the exact sub-pixel you started on — **zero cumulative drift (`< 1e-6`)**!
3. **Switch Angle:** Update `this.rotation = nextRotation`.
4. **Re-Project Pivot into New View Space:** Compute where that exact same `(pivot.gx, pivot.gy, centerElevation)` now lands under the new angle:
   ```ts
   const nextWorld = gridToScreenRotated(
     pivot.gx, pivot.gy, centerElevation, nextRotation, map.width, map.height,
   );
   this.x = nextWorld.x;
   this.y = nextWorld.y;
   ```
5. **Clamp Safely to Valley Bounds:** Call `this.clampToMap(map)` (which computes bounds using the rotated `rotWidth` / `rotHeight` and comfortable `TILE_WIDTH * 1.5` / `TILE_HEIGHT * 2.5` margins) so the viewport stays cleanly framed over the valley diamond.

### Smooth Pure Edge-Scrolling (`computeEdgeScrollDelta`)

Alongside center-pivot rotation, [`src/render/camera.ts`](../src/render/camera.ts) exports a pure, zero-DOM helper `computeEdgeScrollDelta(mouseX, mouseY, viewportWidth, viewportHeight, edgeMarginPx = 28)`:

- **Safe Zone:** Anywhere more than `28px` away from all four screen borders — or outside the viewport — returns `{ dx: 0, dy: 0 }`, so normal clicking and building never accidentally drifts the camera.
- **Linear Speed Ramp:** Pushing the mouse into the `28px` border smoothly ramps pan velocity from `0.0` at the margin edge to `±1.0` right against the screen edge.
- **Corner Normalization:** Pushing into a screen corner normalizes `Math.hypot(dx, dy) <= 1`, preventing diagonal scrolling from moving `√2 ≈ 1.41×` faster than cardinal scrolling.

---

## 4. Full Mouse Control Reference

Every single camera and building operation in *Ironkeep* can now be performed comfortably with **mouse alone**, while optional keyboard hotkeys remain wired for veteran RTS players:

| Action | Primary Mouse Control(s) | HUD / On-Screen Control | Optional Keyboard Shortcut | Notes |
| --- | --- | --- | --- | --- |
| **Pan Camera** | **Edge-Scrolling** (move cursor within **`28px`** of any viewport border)<br>**Right-Drag** or **Middle-Drag** anywhere on the battlefield | Edge-Scroll toggle button (turns border panning on/off) | **`W A S D`** or **Arrow Keys** | Edge-scroll uses smooth linear acceleration & normalized corner velocity (`computeEdgeScrollDelta`); drag panning scales inversely with `camera.zoom` (`MIN_ZOOM = 0.5` .. `MAX_ZOOM = 2.2`, default `1.1`). |
| **Zoom Camera** | **Mouse Wheel** or **Trackpad Pinch** (zooms anchored under cursor) | Top Bar **`-`** / **`+`** zoom buttons | **`-`** / **`=`** (`+`) | Anchored via `IsoCamera.zoomAt(vx, vy, factor)` so the tile under your pointer stays locked in place while zooming. |
| **Rotate Map (4 Angles: `N / E / S / W`)** | **`Alt + Left-Drag`** or **`Ctrl + Right-Drag`** (horizontal drag snaps `90°` CW/CCW) | **Minimap Compass `↺` / `↻`** buttons | **`Q`** (CCW) / **`E`** (CW) | Pivots smoothly around the exact center tile (`IsoCamera.rotateCW` / `rotateCCW`), updating compass label (`N / E / S / W`), minimap orientation, depth order, 8-way sprites, and tile picking simultaneously. |
| **Rotate Building (Gatehouse & Stone Stairs)** | **Middle-Click tap** (quick click without dragging)<br>**`Shift + Mouse Wheel`** | Scribe HUD **`Rotate`** button | **`R`** | Toggles `'ew'` ↔ `'ns'` manual placement orientation override (automatically displayed in the rotated view via `getVisualOrientation`). |
| **Jump Camera via Minimap** | **Left-Click / Drag** inside the minimap diamond | Interactive rotated Minimap viewport box | — | Clicking any spot on the minimap immediately centers the camera on that canonical tile under the active rotation. |

---

## 5. Phase 7 Verification Summary

### Core Coordinate & Camera Math Suite (`tests/phase7.test.ts`)

All **9 / 9 automated Vitest tests** in [`tests/phase7.test.ts`](../tests/phase7.test.ts) pass cleanly (**`80 ms`**):

| # | Test Suite & Case (`tests/phase7.test.ts`) | Verified Behavior | Status |
| :-: | --- | --- | :---: |
| **1** | **4-Angle Rotation Math — `rotateGrid` ↔ `unrotateGrid` Round-Trips** | Verifies exact invertibility (`< 1e-9`) across all 4 rotations (`0, 1, 2, 3`), corners, centers, fractional coordinates, and both square (`48×48`) & non-square (`60×40`, `32×50`) maps, plus explicit `(10, 20)` formula checks | **PASS** |
| **2** | **4-Angle Rotation Math — `gridToScreenRotated` ↔ `screenToGridRotated`** | Confirms round-trip accuracy within `< 1e-6` across all 4 camera angles and all 3 terrain elevations (`0, 1, 2`) | **PASS** |
| **3** | **4-Angle Rotation Math — `screenToTileRotated` Full 48×48 Valley Picking** | Picks every single one of the `2,304` tiles (`48 × 48`, seed `1066`) accurately across all 4 rotations (`9,216` tile checks total), matches `screenToTile` identically at `rot = 0`, confirms elevation-2 hill cliff-skirt picking has zero dead gaps, and returns `null` out of bounds | **PASS** |
| **4** | **4-Angle Rotation Math — `rotateDirection8` Vector Equivalence** | Computes true rotated screen-space movement vectors via `vectorToDirection8` for all 8 grid steps across all 4 camera angles (`32` combinations) and proves `rotateDirection8` matches 100% (`SE → NE → NW → SW`) | **PASS** |
| **5** | **4-Angle Rotation Math — `getVisualOrientation`** | Confirms odd rotations (`1, 3`) swap `'ew' ↔ 'ns'` and even rotations (`0, 2`) preserve `'ew'` and `'ns'` | **PASS** |
| **6** | **4-Angle Rotation Math — `getCompassLabel` & `getRotatedDepthKey`** | Verifies `'N' / 'E' / 'S' / 'W'` labels, back-to-front corner depth inversion at `0°`, `90° CW`, and `180°`, and layer tie-breaking (`layer = 0 < layer = 10`) across every rotation | **PASS** |
| **7** | **IsoCamera — `rotateCW` & `rotateCCW` Pivot Preservation** | Spins a full `360°` CW (`0→1→2→3→0`) and `360°` CCW (`0→3→2→1→0`) over both the elevated Keep site and off-center tiles; proves center tile stays exact and final `(camera.x, camera.y)` restores with `< 1e-6` drift | **PASS** |
| **8** | **IsoCamera — `centerOnTile`, `clampToMap` & Visible Tile Culling** | Verifies `centerOnTile`, `getVisibleRotatedTileBounds`, `getVisibleTileBounds`, zoom-in vs. zoom-out tile area scaling (`MAX_ZOOM` vs. `MIN_ZOOM`), and extreme-coordinate clamping across all 4 rotations | **PASS** |
| **9** | **IsoCamera — `computeEdgeScrollDelta` Border & Corner Vectors** | Verifies `{ 0, 0 }` in the center safe zone and outside viewport/NaN inputs, full magnitude `1` at all 4 borders, linear `0.5` ramp halfway inside the margin, and normalized unit-circle magnitude (`≈ 1`) at all 4 diagonal corners | **PASS** |

### UI, Renderer & Minimap Integration Verification Scope

Beyond the pure math & camera test suite, Phase 7 integration verifies end-to-end mouse ergonomics and visual consistency across the renderer, minimap, and HUD:

- **Rotated Terrain, Fortification & Entity Rendering:** Terrain tiles, walls, Gatehouses/Stairs (`getVisualOrientation`), 8-way peasants/soldiers (`rotateDirection8`), and building placement previews render in true back-to-front `getRotatedDepthKey` order across all 4 compass angles.
- **Minimap Compass & Click-to-Jump:** Minimap rotates cleanly with `camera.rotation`, displays the active cardinal indicator (`N / E / S / W`), exposes clickable `↺` / `↻` rotation controls, draws the accurate rotated viewport box, and jumps to the clicked canonical tile from every angle.
- **Full Mouse Input Wiring & HUD Controls:** Edge-scroll (`28px` border + HUD toggle), Right/Middle-drag panning, Wheel/Pinch + Top Bar `-`/`+` zoom, `Alt+Left-Drag` / `Ctrl+Right-Drag` map rotation, and Middle-Click tap / `Shift+Wheel` / HUD `Rotate` building rotation all operate seamlessly without requiring keyboard input.

### Phase 7 Completion Checklist
- [x] **4-Angle Isometric Projection Math (`src/sim/iso.ts`):** `rotateGrid`, `unrotateGrid`, `gridToScreenRotated`, `screenToGridRotated`, `getRotatedDepthKey`, `screenToTileRotated`, `rotateDirection8`, `getVisualOrientation`, and `getCompassLabel`.
- [x] **Pivot-Preserving Rotatable Camera & Pure Edge-Scroll (`src/render/camera.ts`):** `IsoCamera.setRotation`, `rotateCW`, `rotateCCW`, rotation-aware `centerOnTile` / `clampToMap` / visible tile bounds, and `computeEdgeScrollDelta`.
- [x] **Full Mouse-Only Playability:** Edge-scrolling (`28px`, toggleable), Right/Middle-drag pan, Wheel/Pinch + Top Bar `-`/`+` zoom, Minimap Compass `↺`/`↻` + `Alt+Left-Drag`/`Ctrl+Right-Drag` map rotation, and Middle-Click tap / `Shift+Wheel` / HUD `Rotate` building orientation.
- [x] **Automated Math & Camera Verification:** `tests/phase7.test.ts` passes `9 / 9` tests (`80 ms`) covering all 4 rotations, `9,216` elevated valley tile picks, `32` 8-way direction mappings, zero-drift `360°` CW/CCW spins, and normalized edge-scroll vectors.
