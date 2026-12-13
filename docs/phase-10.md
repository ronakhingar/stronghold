# Phase 10: Great Lookout Tower, Hunter's Post, & Civilian Self-Defense

Phase 10 expands **Ironkeep**'s castle fortifications, food economy, and peasant resilience — giving defenders towering 3×3 battlements, a third Granary food source with ranged militia support, and workers who stand their ground when raiders breach the valley.

---

## 1. 3×3 Great Lookout Tower & Elevated Battlement Routing

### Why It Matters
Earlier towers (`2×2` Square Tower at `wallHeight: 2`) gave archers a solid perch, but large volleys quickly crowded a 4-tile deck. Furthermore, clicking **Garrison Gate** on an open Gatehouse could route troops onto the ground-level road underneath the arch instead of up the Stone Stairs onto the battlements.

### What Was Built
- **Great Lookout Tower (`great_tower`)**:
  - **Footprint & Cost**: `3×3` (`9` battlement deck tiles), `28 Stone`, **`950 HP`**.
  - **Elevation (`wallHeight: 3`)**: Archers stationed on a Great Tower gain **`+55%` range** (`1.55×` multiplier) and take only **`0.55×` incoming damage** (`-45%`).
  - **UI & Minimap**: Added to the **Castle** build tab (`3×3 · H3 Deck`), rendered in bright limestone (`#cec2a8`) on the minimap, and equipped with a **`🛡 Garrison Great Tower`** action in the context popover.
- **Enlarged Gatehouse & Square Tower Decks + `preferElevated` Routing**:
  - Both `ContextPopover` **Garrison** actions and right-click move orders onto `stone_wall`, `gatehouse`, `square_tower`, or `great_tower` pass `preferElevated = true` into `engine.commandSelectedMove(goal, true)`.
  - Pathfinding prioritizes elevated wall/tower/gatehouse deck tiles over ground-level pass-through tiles, ensuring archers climb adjacent **Stone Stairs** onto the battlements rather than standing under an open gate arch.

---

## 2. Hunter's Post (`hunter_post`), Meat Economy & Bow Defense

### Why It Matters
Relying solely on Apples and Bread capped Granary food variety at 2 types. Adding **Meat** unlocks a 3-food variety bonus (`+4` Popularity) while turning your frontier woodsman into a light ranged defender.

### What Was Built
- **Hunter's Post (`hunter_post`)**:
  - **Footprint & Cost**: `2×2` in the **Food** build tab (`2×2 · Meat+Bow`), `8 Wood`, `160 HP`.
  - **Production**: Dispatches a bow-armed **Hunter** into the valley to harvest **`+5 Meat`** per trip back to the Granary.
  - **3-Food Variety**: The top bar now tracks **Meat** (`data-res="meat"`) right beside **Apples** and **Bread**. Maintaining all 3 food types in the Granary awards the **`+4` Popularity** variety bonus.
- **Hunter Bow Defense**:
  - Unlike unarmed gatherers, active Hunters carry a hunting bow and automatically loose arrows at nearby enemies within **`6.5` tiles** for **`8` damage** per shot.

---

## 3. NPC Worker Self-Defense

### Why It Matters
In earlier phases, civilian workers were helpless if a stray raider slipped past the outer wall.

### What Was Built
- **Armed Tradesmen**: **Woodcutters**, **Masons** (Quarry workers), and **Blacksmiths** now defend themselves in melee with their tools/hammers for **`7` damage** when enemies close within `1.65` tiles.
- **Peasants & Other Workers**: Idle peasants and other civilian roles strike back for **`4` damage** in close-quarters self-defense rather than standing passively under attack.
