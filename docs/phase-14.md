# Phase 14: 80×80 Grand Valley Map & Advanced Castle Siege Warfare

Phase 14 scales **Ironkeep** up from a `48×48` skirmish valley to an expansive **80×80 Grand Valley (`6,400` tiles)** — introducing a **Concentric Double-Ring Fortress** in `startSiegeDefense`, tactical **Spike Traps (`kill_pit`)**, **Fire Braziers (`brazier`)** that ignite nearby Archers' arrows, and **5 multi-flank `ADVANCED_SIEGE_WAVES`** culminating in *The Grand Assault*.

---

## 1. 80×80 Grand Valley (`6,400` Tiles) & Dynamic Wave Spawning

### Scaling Playable Maps While Preserving Test Compatibility
- **`PLAYABLE_MAP_WIDTH = 80`** and **`PLAYABLE_MAP_HEIGHT = 80`** (`6,400` total tiles) in [`src/sim/map.ts`](../src/sim/map.ts) set the playable Grand Valley dimensions with the central **`keepSite` at `(40, 40)`**.
- **`generateValleyMap(width = 48, height = 48, seed = 1066)`** retains `48×48` defaults and proportional terrain formulas (`keepRadius`, river meandering bounds, hill rim bias, and stone outcrop clusters) so existing `48×48` unit tests remain 100% compatible without modification.

### Dynamic Outer-Border Wave Spawning (`findWaveSpawnTile`)
In [`src/sim/waves.ts`](../src/sim/waves.ts), `findWaveSpawnTile(state, side, offsetIndex)` dynamically adapts to `state.map.width` and `state.map.height`:
- **Safe Perimeter Corridor**: Clamps spawns inside `minBound = 2` to `maxX = width - 3` / `maxY = height - 3`.
- **North-of-River Guarantee**: Restricts `north`, `west`, and `east` flank spawns to `y <= maxNorthBankY` (`Math.floor(height * 0.62)`) so attackers never spawn south of the meandering river.
- **Flank Anchors**:
  - `north`: centered on `keepSite.x` along `y = minBound + depthRow` (`y <= 8` on 80×80).
  - `west`: along `x = minBound + depthRow` (`x <= 8` on 80×80) around `y = Math.floor(height * 0.42)`.
  - `east`: along `x = maxX - depthRow` (`x >= 70` on 80×80) around `y = Math.floor(height * 0.42)`.
- **Walkability Fallback**: Searches concentric rings (up to radius `14`) and `findNearestWalkableTile` (radius `18`) to guarantee spawns never land on water, impassable stone, or buildings.

---

## 2. Concentric Double-Ring Fortress (`startSiegeDefense`)

Calling `engine.startSiegeDefense(seed = 1066)` in [`src/sim/engine.ts`](../src/sim/engine.ts) generates the `80×80` Grand Valley (`keepSite: (40, 40)`), activates `state.siege.siegeDefenseMode = true` (`ADVANCED_SIEGE_WAVES`), and constructs a **double-ring concentric castle**:

### Inner Citadel (Around Keep at `(40, 40)`)
- **Core & Military**: `Keep`, `Stockpile`, `Granary`, `Campfire`, `Armoury`, `Stone Barracks`, and `2 Hovels`.
- **Weapon Workshops**: `Fletcher`, `Poleturner`, and `Blacksmith`.
- **Inner Defenses**: `Great Lookout Tower` (`great_tower`, `3×3`, `wallHeight: 3`), inner South `Gatehouse` (`ew`) + `Stone Stairs`, and an inner `stone_wall` curtain ring.

### Outer Bailey (`x: 28..52, y: 29..50`)
- **Perimeter Towers & Gates**: `4× Square Towers` (`nwTower`, `neTower`, `swTower`, `seTower`, `wallHeight: 2`), South (`ew`) & East (`ns`) `Gatehouses` + `Stone Stairs`, and a continuous outer `stone_wall` ring.
- **Tactical Defenses**:
  - **`4× Fire Braziers`** flanking the outer corners (`(30, 31)`, `(49, 31)`, `(30, 48)`, `(49, 48)`).
  - **`6× Spike Traps`** guarding the North, West, and East approaches (`(39, 27)`, `(40, 27)`, `(26, 39)`, `(26, 40)`, `(53, 39)`, `(53, 40)`).

### Ready Garrison & Starting Treasury
- **20 Ready Defenders (+ The Lord = `21` total player units)**:
  - **10 Elevated Ranged**: `6 Archers` + `4 Crossbowmen` stationed atop the `Great Tower`, `4× Square Towers`, and `Gatehouses` (`preferElevated = true`).
  - **10 Bailey Melee**: `3 Pikemen`, `4 Macemen`, and `3 Swordsmen` guarding the courtyard approaches.
- **Treasury**: `260 Wood`, `240 Stone`, `450 Gold`, `40 Apples`, `30 Bread`, `20 Meat`, `10 Bows`, `8 Crossbows`, `8 Spears`, `6 Pikes`, `6 Swords`, `6 Maces`, with a `25s` initial prep countdown.

---

## 3. Spike Traps (`kill_pit`) & Fire Braziers (`brazier`)

### Spike Traps (`kill_pit`)
- **Cost & Durability**: `5 Wood`, `1×1` footprint, `120` max HP, `3` trap charges (`trapCharges: 3`).
- **Pathfinding**: Walkable (`isTileWalkable === true`) for both friendly and enemy units.
- **Trigger Mechanic (`tickSpikeTraps` in [`src/sim/combat.ts`](../src/sim/combat.ts))**:
  - Friendly units cross safely with `0` damage and `0` charges consumed.
  - When a live enemy steps onto the trap tile, it deals **`45` piercing damage** (`SPIKE_TRAP_DAMAGE = 45`), sets a `1.5s` per-unit `SPIKE_TRAP_COOLDOWN`, and consumes `1` charge.
  - Once `trapCharges` reaches `0`, the trap is cleanly removed from `state.buildings`.

### Fire Braziers (`brazier` → Flaming Arrows)
- **Cost & Durability**: `6 Wood, 10 Gold`, `1×1` footprint, `140` max HP.
- **Ignition Radius (`isNearBrazier`)**: Any `archer` within **`3.5` tiles** (`BRAZIER_FLAME_RADIUS = 3.5`) of a live brazier's center `(b.x + 0.5, b.y + 0.5)` fires **Flaming Arrows** (`isFlaming: true`).
- **Damage Bonus & VFX**:
  - **`+5` fire damage** (`FLAMING_ARROW_BONUS = 5`) against standard infantry/ranged units and buildings.
  - **`+10` fire damage** (`FLAMING_ARROW_SIEGE_BONUS = 10`) against siege engines (`battering_ram` and `catapult`).
  - Emits a **`fire_flame`** visual effect (`maxAge: 0.7s`) alongside `arrow_stick` on impact.

---

## 4. 5 Multi-Flank `ADVANCED_SIEGE_WAVES`

When `siegeDefenseMode` is active, `getActiveWaveDefs(state)` selects `ADVANCED_SIEGE_WAVES`:

| Wave | Title | Prep | Bounty | Enemy Composition & Flanks |
| :---: | :--- | :---: | :---: | :--- |
| **1** | *Vanguard Raiders* | `25s` | `60g` | `4 Spearmen` (West), `2 Crossbowmen` (North) |
| **2** | *Ram Assault* | `40s` | `90g` | `1 Battering Ram` + `3 Macemen` (North), `3 Archers` (West) |
| **3** | *Twin Battering Rams* | `45s` | `130g` | `1 Battering Ram` (West), `1 Battering Ram` + `3 Crossbowmen` (East), `3 Pikemen` (North) |
| **4** | *Siege Bombardment* | `45s` | `180g` | `2 Catapults` + `4 Swordsmen` (North), `4 Macemen` (West), `3 Crossbowmen` (East) |
| **5** | *The Grand Assault* | `50s` | `300g` | `3 Catapults` + `5 Swordsmen` (North), `2 Battering Rams` + `5 Crossbowmen` (West), `4 Macemen` (East) |
