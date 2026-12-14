# Phase 13: Castle Siege Warfare, Expanded Arsenal & Living Keep

Phase 13 elevates **Ironkeep** into full **Castle Siege Warfare** — introducing taller `30px` stone curtain walls, walkable Gatehouse interior turret stairs, three specialized unit classes (`Crossbowman`, `Maceman`, `Pikeman`), living castle pets & valley wildlife, and a 1-click **Castle Siege Defense** mode (`startSiegeDefense`) where you command a pre-built stone fortress from second one.

---

## 1. Taller `30px` Stone Walls & Gatehouse Interior Turret Stairs

### Why It Matters
In *Stronghold* (2001), stone walls and gatehouses aren't just static obstacles — they are **elevated fighting platforms** that shield defenders and extend archer range. Raising wall height to `30px` gives the fortress unmistakable silhouette depth, while Gatehouse turret stairs let infantry and marksmen climb directly onto the parapet without needing external stairs on every flank.

### How It Works
- **Elevation Combat Bonuses (`getUnitElevationBonus`)**:
  - **Stone Wall / Gatehouse (`wallHeight: 1`)**: `+25%` ranged attack range, `-25%` incoming damage.
  - **Square Tower (`wallHeight: 2`)**: `+40%` ranged attack range, `-35%` incoming damage.
  - **Great Lookout Tower (`wallHeight: 3`)**: `+55%` ranged attack range, `-45%` incoming damage.
- **Gatehouse Turret Stairs**: Friendly units can enter a Gatehouse from the courtyard and ascend its interior turret stairs straight onto the `wallHeight = 1` battlement deck and adjacent curtain walls.

---

## 2. Expanded Barracks & Arsenal (`Crossbowman`, `Maceman`, `Pikeman`)

Every medieval siege needs specialized counters. Phase 13 expands the Armoury and Stone Barracks from 3 to **6 recruitable classes**:

| Unit | Cost | Weapon | HP | Damage | Range | Speed | Role |
| :--- | :---: | :--- | :---: | :---: | :---: | :---: | :--- |
| **Archer** | `12g` | `1 Bow` | `55` | `12` | `7.0` | `2.8` | Fast longbowman; excels in volleys from curtain walls |
| **Crossbowman** | `20g` | `1 Crossbow` | `75` | `19` | `7.5` | `2.3` | Armored marksman firing high-velocity piercing bolts |
| **Spearman** | `8g` | `1 Spear` | `80` | `11` | `1.35` | `2.9` | Cheap, swift skirmisher for holding gates |
| **Heavy Pikeman** | `22g` | `1 Pike` | `175` | `16` | `1.7` | `2.0` | Heavy plate-armored bulwark built to plug wall breaches |
| **Maceman** | `18g` | `1 Mace` | `115` | `22` | `1.35` | `3.3` | Fast shock infantry with devastating melee DPS |
| **Swordsman** | `20g` | `1 Sword` | `130` | `19` | `1.35` | `2.3` | Balanced heavy steel-armored knight |

- **HUD & Popover Integration**:
  - The Military tab's `#ik-recruit-strip` now displays a compact 3×2 grid of all 6 unit buttons with live Armoury counts (`Bows`, `Xbows`, `Spears`, `Pikes`, `Swords`, `Maces`).
  - Clicking a **Stone Barracks** opens the floating Context Popover with a matching 2×3 recruitment grid.

---

## 3. Castle Pets & Valley Wildlife

To make Ironkeep feel alive between waves, `initializeCastleCore` and the valley simulation populate the grounds with ambient **castle pets & wildlife** (courtyard dogs, livestock, and woodland creatures) that roam passable tiles around the Keep and forests without obstructing pathfinding or building placement.

---

## 4. Pre-Built "Castle Siege Defense" Mode (`startSiegeDefense`)

### Why It Matters
Sometimes you want to skip the early woodcutting buildup and jump straight into defending a **fully fortified medieval castle** against battering rams, catapults, and siege waves.

### How It Works
Calling `engine.startSiegeDefense(seed = 1066)` (or clicking **🏰 Siege** in the Top Bar / **🏰 Castle Siege** in the Campaign Modal):
1. **Generates the Valley & Core**: Initializes the `48×48` map, Keep, Stockpile, Granary, Campfire, and The Lord.
2. **Constructs a Complete Stone Fortress**:
   - **Inner Courtyard**: `Armoury`, `Stone Barracks`, and `2 Hovels`.
   - **Perimeter Fortifications**: `Great Lookout Tower` (3×3, H3), two corner `Square Towers` (2×2, H2), South (`ew`) & East (`ns`) `Gatehouses`, `Stone Stairs`, and continuous `Stone Walls` sealing the perimeter.
3. **Deploys a Ready Garrison**:
   - `4 Archers` & `3 Crossbowmen` stationed directly atop the `Great Tower`, `Square Towers`, and `Gatehouses` (`wallHeight >= 1`).
   - `2 Pikemen`, `2 Macemen`, and `2 Swordsmen` guarding the courtyard.
4. **Stocks the Treasury & Starts the Clock**:
   - Grants `260 Wood`, `240 Stone`, `450 Gold`, `40 Apples`, `30 Bread`, `20 Meat`, and a full Armoury (`10 Bows`, `8 Crossbows`, `8 Spears`, `6 Pikes`, `6 Swords`, `6 Maces`).
   - Sets a **25-second prep countdown** (`siege.countdownSeconds = 25`) so you can inspect your battlements or click **Call Wave** immediately.
