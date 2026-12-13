# Phase 9 — Castle Restoration, Context Popover, 3D Stair Climbing & Natural Gait

Phase 9 brings battlefield recovery and tactile structure management to **Ironkeep**, turning siege damage from permanent loss into an engaging loop of **repairing fortifications**, **rebuilding breached walls**, and **commanding structures directly on the canvas**.

---

## 1. Proportional Repair & Rubble Blueprint Reconstruction

When enemy Battering Rams or Catapults damage or shatter your defenses, you no longer have to manually hunt down every missing tile or guess which orientation a collapsed Gatehouse had.

- **Proportional Repair (`getRepairCost`, `canRepairBuilding`, `repairBuilding`):**
  - Damaged structures (`hp < maxHp`) repair back to full `maxHp` for **50% of their construction cost scaled by missing HP fraction** (rounded up, minimum `1` per resource).
  - Core castle buildings with empty build costs (`Keep`, `Stockpile`, `Granary`) use proportional `stone` (Keep) or `wood` (Stockpile/Granary).
- **Rubble Blueprint Memory (`RubblePatch.collapsedBuilding`, `reconstructFromRubble`):**
  - When a structure collapses into rubble, the engine remembers its exact `type`, `originX`, `originY`, `width`, `height`, and `orientation` (`'ew'` or `'ns'`).
  - Reconstructing from any rubble tile in the footprint restores the exact building, clears all footprint rubble, and emits a `"Rebuilt!"` floating popup.
- **One-Click Restoration (`repairAndRebuildAll`, `countDamagedOrBreached`):**
  - Prioritizes fortifications (`gatehouse` → `square_tower` → `stone_wall` → `stone_stairs`) before civilian buildings, repairing damaged structures first and reconstructing breached ruins second while resources allow.

---

## 2. Floating On-Canvas Context Action Menu (`ContextPopover`) & Repair HUD

Left-clicking any building or breached rubble patch opens `#ik-context-popover` (`src/ui/contextPopover.ts`) anchored cleanly above the structure:

- **Viewport-Safe Anchoring:** Projects the structure's rotated isometric center via `gridToScreenRotated` + `camera.worldToViewport` and clamps within `[12, viewportW - popW - 12]` horizontally and `[54, viewportH - 180 - popH]` vertically so it never overlaps the top resource bar or bottom command dock.
- **Context-Sensitive Actions:**
  - **Damaged Buildings:** `🔨 Repair (<cost>)` button with live resource check.
  - **Breached Rubble:** `"Breached <Name>"` header + `🏗 Reconstruct (<cost>)` button.
  - **Gatehouse:** `🔒 Close Gate` / `🔓 Open Gate`, `Auto Proximity` restore button (when manually locked) or `Auto Proximity ON` / `Auto-Sealed` status chip, orientation tag (`E-W Wall` / `N-S Wall`), and `🛡 Garrison Gate`.
  - **Walls, Towers & Stairs:** `🛡 Garrison Wall`, `🛡 Garrison Tower`, or `🛡 Climb Stairs`.
  - **Stone Barracks:** Inline `Archer`, `Spearman`, `Swordsman` recruitment buttons.
  - **Non-Core Buildings:** `✕ Demolish` (50% resource refund).
- **HUD Repair Hammer (`T`) & Rebuild All:**
  - `.ik-build-toolbar` includes `🔨 Repair (T)` (`#ik-btn-repair`) and `🏗 Rebuild All` (`#ik-btn-repair-all`) with a live damaged/breached count badge (`#ik-repair-all-badge`).

---

## 3. Continuous 3D Stair Climbing (`computeContinuousUnitWallHeight`)

Instead of snapping instantaneously from ground level (`0`) to wall height (`1`), soldiers climbing `stone_stairs` smoothly interpolate their vertical elevation:

- **Directional Ascent Vector:** Using the stair's `orientation` (`'ew'` or `'ns'`) and adjacent `stone_wall` / `gatehouse` / `square_tower` neighbors, `computeContinuousUnitWallHeight` (`src/render/animation.ts`) interpolates `visualWallHeight` across `[0.12, 0.92]` as the unit walks up or down the steps.
- **Border Blending & Depth Sorting:** Crossing between stairs and walls blends smoothly at tile edges, while `getUnitDepthKey` uses `visualWallHeight` so climbing soldiers sort cleanly in front of stair steps at all 4 camera rotations.

---

## 4. Natural Articulated Walking Gait (`computeUnitAnimPose`, `computePeasantPose`)

Soldiers and peasants now move with realistic, desynchronized bipedal motion:

- **Opposite-Phase Arm & Leg Swing:** `swingAngle` drives forward/back stride offsets so left and right limbs alternate naturally rather than sliding stiffly.
- **Role-Aware Motion:** Carrying peasants dampen arm swing (`0.14` vs `0.42`) while holding timber, stone, flour, or bread; working villagers swing axes, pickaxes, hammers, and scythes; idle units settle into a gentle breathing bob.
