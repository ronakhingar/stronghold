# Phase 8 — *Stronghold: Definitive Edition* Art Overhaul & World Harmonization

> **From Procedural Primitives to a Cohesive Medieval Masterpiece**  
> Upgrading every citizen, soldier, siege engine, castle fortification, village workshop, pine forest, cliff face, stone outcrop, and meadow tile in *Ironkeep* so the entire valley visually harmonizes with the high-detail pre-rendered artwork (`keep-art.png`, `granary-art.png`, `barracks-art.png`, and `oak-tree.png`).

---

## 1. Overview: Solving the "Mixed-Art Style Gap"

When a 2.5D isometric strategy game introduces high-detail painted hero assets — like *Ironkeep*'s **Stone Keep** (`keep-art.png`), **Granary** (`granary-art.png`), **Barracks** (`barracks-art.png`), and **European Oak** (`oak-tree.png`) — a classic visual seam appears immediately:

1. **Characters & Siege Engines** rendered purely from simple geometric shapes look flat and underscaled beside detailed stone masonry and woven thatch.
2. **Procedural Stone Fortifications** (`stone_wall`, `gatehouse`, `square_tower`, `stone_stairs`) painted in cold slate grey (`#92948e`) clash against the Keep's warm, moss-weathered medieval limestone (`#c4b595` / `#9d8f74` / `#706550`).
3. **Village Buildings & Terrain** with flat shading, harsh tile-border gradients, and cool grey boulders feel "pasted on" rather than grounded in a sunlit medieval English valley.

**Phase 8** closes that gap across the entire visual stack in two coordinated pillars while preserving **100% of existing simulation determinism, sprite dimensions, canvas anchors, and fallback safety**:

1. **14 Transparent RGBA Character & Siege Engine Sprites** ([`src/render/characterArtwork.ts`](../src/render/characterArtwork.ts), [`src/render/peasantRenderer.ts`](../src/render/peasantRenderer.ts), [`src/render/unitRenderer.ts`](../src/render/unitRenderer.ts)): Tightly cropped, alpha-matted medieval artwork for peasants, player troops, crimson-iron enemy invaders, and wooden siege engines — driven by pure motion physics (`computeSpriteMotion`), directional horizontal mirroring, back-facing shading cues, and live cargo rendering.
2. **Full Castle, Village & Valley Terrain Harmonization** ([`src/render/buildingSprites.ts`](../src/render/buildingSprites.ts), [`src/render/sprites.ts`](../src/render/sprites.ts)): Re-paletting and enriching every remaining fortification, workshop, farm, cliff skirt, pine tree, stone outcrop, meadow tile, and woodland river to share the exact material DNA of `keep-art.png`, `granary-art.png`, `barracks-art.png`, and `oak-tree.png`.

---

## 2. Pillar 1: 14 Pre-Rendered Transparent RGBA Character & Siege Sprites

### Asset Roster & Role/Faction Mapping (`src/render/characterArtwork.ts`)

All 14 character and siege PNGs live in `src/assets/` as tightly cropped, alpha-matted transparent RGBA sprites bundled by Vite via static ES imports so they work seamlessly in dev, production builds, and subpath deployments:

| Category | Asset Key | PNG File | Mapped Sim Entities | Target Height (`px`) |
| :--- | :--- | :--- | :--- | :---: |
| **Peasants (5)** | `peasant-idle` | `peasant-idle.png` | `idle` | `33` |
| | `peasant-woodcutter` | `peasant-woodcutter.png` | `woodcutter`, `fletcher`, `poleturner` | `33` |
| | `peasant-farmer` | `peasant-farmer.png` | `orchard_farmer`, `wheat_farmer` | `33` |
| | `peasant-baker` | `peasant-baker.png` | `baker`, `miller` | `34` |
| | `peasant-mason` | `peasant-mason.png` | `mason`, `blacksmith` | `33` |
| **Player Military (4)** | `unit-lord` | `unit-lord.png` | `lord` (`player`) | `41` |
| | `unit-archer` | `unit-archer.png` | `archer` (`player`) | `35` |
| | `unit-spearman` | `unit-spearman.png` | `spearman` (`player`) | `36` |
| | `unit-swordsman` | `unit-swordsman.png` | `swordsman` (`player`) | `36` |
| **Crimson-Iron Enemies (3)** | `unit-enemy-archer` | `unit-enemy-archer.png` | `archer` (`enemy`) | `35` |
| | `unit-enemy-spearman` | `unit-enemy-spearman.png` | `spearman` (`enemy`) | `36` |
| | `unit-enemy-swordsman` | `unit-enemy-swordsman.png` | `swordsman` (`enemy`) | `36` |
| **Siege Engines (2)** | `unit-battering-ram` | `unit-battering-ram.png` | `battering_ram` (both factions) | `58` |
| | `unit-catapult` | `unit-catapult.png` | `catapult` (both factions) | `58` |

> **Why Height-Proportioned Scaling?**  
> Each sprite is scaled dynamically by `drawW = drawH * (img.naturalWidth / img.naturalHeight)` rather than stretched to a fixed rectangle. Peasants (`33–34px`), infantry (`35–36px`), the Royal Lord (`41px`), and heavy siege engines (`58px`) sit in crisp visual proportion beside the `176px`-tall Stone Keep (`keep-art.png`) and `24px`/`48px`-high battlements.

### Asynchronous Loading, Alpha-Matting & Zero-Crash Fallback Pipeline

```mermaid
flowchart LR
    Sim["Sim Entity\nPeasant / Unit + Direction8 + State"]
    Lookup["getPeasantImage / getUnitImage\n(Lazy cache + preloadCharacterArtwork)"]
    Ready{"img.complete &&\nnaturalWidth > 0?"}
    Sprite["drawPeasantSprite / drawUnitSprite\n1. Ground AO shadow + faction/selection rings\n2. computeSpriteMotion (bob, tilt, lunge, scaleY)\n3. pose.flipX mirror + back-facing filter\n4. High-quality RGBA drawImage + cargo/HP bar"]
    Fallback["Procedural Canvas Renderer\n(Node / Vitest / pre-load frames)"]

    Sim --> Lookup --> Ready
    Ready -- "Yes" --> Sprite
    Ready -- "No / Headless Node" --> Fallback
```

Key implementation details across [`src/render/characterArtwork.ts`](../src/render/characterArtwork.ts), [`src/render/peasantRenderer.ts`](../src/render/peasantRenderer.ts), and [`src/render/unitRenderer.ts`](../src/render/unitRenderer.ts):

- **Zero-DOM Headless Safety:** When `typeof Image === 'undefined'` (such as inside Vitest / Node unit tests), `getPeasantImage` and `getUnitImage` cleanly return `null`, falling back transparently to the procedural renderers.
- **High-Quality Alpha Scaling:** Sprite draw calls temporarily enable `ctx.imageSmoothingEnabled = true` and `ctx.imageSmoothingQuality = 'high'` inside a `ctx.save()` / `ctx.restore()` block so transparent RGBA edges downscale smoothly without crunchy jagged halos.
- **8-Way Directional Flipping & Depth Cue:**
  - `pose.flipX` mirrors sprites horizontally (`ctx.scale(-1, 1)`) when moving/facing West (`W`, `NW`, `SW`), matching all 4 isometric camera rotations automatically.
  - When walking away from the camera (`N`, `NE`, `NW` → `pose.isFacingBack`), a subtle canvas filter (`brightness(0.84) saturate(0.88)` for peasants; `brightness(0.86) saturate(0.9)` for units) visually distinguishes rear-facing depth without needing separate back-view sheets.
  - Carried peasant cargo (`drawSpriteCargo`) swaps depth order automatically — drawn *behind* the peasant sprite when walking North, and tucked *in front* when walking South.
- **Living Procedural Motion (`computeSpriteMotion`):** Pure, deterministic animation offsets bring static pre-rendered RGBA sprites to life without frame-sheet bloat:
  - **Walking / Hauling:** Smooth vertical stride bounce (`bobY = -|sin(11t)| * 2.0`), forward torso lean (`tiltRad`), subtle footstep squash-and-stretch (`scaleY`).
  - **Campfire Idle:** Gentle breathing crouch (`scaleY ≈ 0.88`) seated near the starter campfire.
  - **Working:** Rhythmic tool-swing lunge (`lungeX` up to `+2.8px`, `tiltRad` lean) for woodcutters, masons, farmers, and artisans.
  - **Combat & Siege Physics:**
    - *Melee Infantry & Lord:* Punchy forward strike lunge (`lungeX` up to `+3.7px`) and torso lean synced to `pose.attackProgress`.
    - *Archers:* Smooth bow-draw pull-back lean (`tiltRad < 0`, `lungeX < 0`) with crisp release recovery.
    - *Catapult:* Two-phase wind-down crouch (`p < 0.45`) followed by violent snap and backward recoil kick (`p >= 0.45`).
    - *Battering Ram:* Heavy draw-back and forward slam lunge (`lungeX` up to `+5.8px`) plus wheel-rumble bob while rolling.
- **Tactical Battlefield Readability:**
  - Player **Lord** receives a subtle royal gold halo (`drawRoyalLordHalo`).
  - **Enemy** troops & siege engines display a crisp crimson menace ring (`drawEnemyMenaceRing`) beneath their grounded AO shadow so dark crimson-iron invaders pop instantly against forests and castle courtyards.
  - Selected units show the emerald-and-gold selection ring and elevated HP bar cleanly positioned above the scaled sprite (`baseY - drawH - 5`).

---

## 3. Pillar 2: Fortification & Village Building Harmonization (`src/render/buildingSprites.ts`)

Every procedural building sprite in [`src/render/buildingSprites.ts`](../src/render/buildingSprites.ts) was re-paletted and structurally enriched to match the exact lighting, warmth, and material richness of the four painted anchor assets — while keeping every canvas dimension, `(anchorX, anchorY)`, and exported helper signature (`getGatehouseArchGeometry`, `drawGatehousePortcullis`, `drawWallConnectors`, `drawStockpileGoods`, `drawGranaryGoods`, `drawWindmillSails`, `drawBakeryOvenGlow`, `drawArmouryWeapons`, `drawBlacksmithForgeGlow`) 100% preserved.

### Shared Medieval Material Palette Alignment

| Material Surface | Reference Artwork | Sunlit / Top Tones | Mid / SW Face Tones | Shaded / SE Face & Mortar | Weathering Accent |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Limestone / Sandstone Masonry** | `keep-art.png` | `#c4b595`, `#b3a382`, `#a39373` | `#9d8f74`, `#8e8067`, `#7f725a` | `#706550`, `#615745`, `#524939`, `#383126` | Olive base moss `#636c3e`, `#505932` |
| **Golden-Ochre Thatch** | `granary-art.png` | `#dec17c`, `#c7a45e` | `#a6823f` | `#7d5d28`, `#61461c` | Pegged timber ridge pole `#543b24` |
| **Weathered Dark-Oak Timber** | `barracks-art.png`, `granary-art.png` | `#846240` | `#6e5034` | `#543b24`, `#3b2817` | Horizontal plank seams & grain highlights |
| **Warm Stucco Plaster** | `barracks-art.png` | `#cfc1a5` | `#cfc1a5` | `#b5a587` | Aged lime-wash mottling + Tudor half-timbering |
| **Weathered Terracotta Clay Tiles** | `barracks-art.png` | `#b36247`, `#964b34` | `#7a3926` | `#5d2819`, `#3b1910` | Per-tile tonal jitter & curved course shadows |
| **Dappled Orchard / Crop Foliage** | `oak-tree.png` | `#b1b54a`, `#9da640` | `#7b8d35`, `#5c732c` | `#4a6024`, `#34471b`, `#283914` | Sunlit golden-olive leaf flecks |

### Key Structural & Textural Upgrades

1. **Soft Feathered Ground Ambient-Occlusion Shadows (`drawFootprintBase`):**
   - Replaced single sharp footprint shadows with a 3-ring soft feathered ambient-occlusion halo (`rgba(22, 18, 12, 0.08)` → `0.14` → `0.18`), a 2-stage directional SE cast shadow, and subtle organic pebble/moss ground speckling so every structure sits naturally on the grass.
2. **Dressed Ashlar Stonework & Mossy Base Plinths (`drawIsoBox`, `detail === 'stone'`):**
   - Upgraded stone courses to `5.5px` staggered ashlar blocks with deterministic per-brick warm sandstone luminance jitter, chiseled sunlit top-edge bevels (`rgba(246, 234, 202, 0.22)`), deep `#383126` mortar joints, and automatic olive moss weathering (`#636c3e`, `#505932`) creeping up ground-contact base courses (`z0 <= 2`) — directly echoing the sloped mossy base of `keep-art.png`.
3. **Corbel Brackets, Machicolations & Chiseled Merlons (`drawMachicolations`, `drawCrenellations`, `drawChiseledMerlon`):**
   - Added sculpted stone corbel teeth and deep machicolation underside shadow pockets (`rgba(32, 26, 18, 0.55)`) directly underneath the overhanging battlements of `square_tower`, `gatehouse` (`'ew'` & `'ns'`), and the fallback `keep`.
   - Upgraded every crenellation merlon cap on `stone_wall`, `gatehouse`, and `square_tower` with chiseled sunlit top-edge bevels (`rgba(248, 238, 212, 0.48)`).
   - Upgraded `drawWallConnectors` and both orientations of `stone_stairs` (`'ew'` & `'ns'`) to the exact same warm limestone palette and mossy base trim so dragged curtain walls, stairs, towers, and gatehouses fuse seamlessly with the Keep.
4. **Specialized Roof Geometry (`drawIsoGableRoof` `roofStyle: 'thatch' | 'tile' | 'shingle'`):**
   - **`'thatch'` (`hovel`, `woodcutter`, `poleturner`, `wheat_farm` shed, `granary` fallback):** Layered golden-ochre straw strokes, bundled horizontal tier shadows, thick overhanging straw eaves, and highlighted pegged ridge poles matching `granary-art.png`.
   - **`'tile'` (`bakery`, `fletcher`, `blacksmith`):** Per-tile weathered terracotta clay shading (`#964b34`, `#7a3926`, `#5d2819`), overlapping course shadow lines, sunlit tile rims, and capped terracotta ridges matching `barracks-art.png`.
   - **`'shingle'` (`armoury`):** Weathered dark slate-iron courses over a warm limestone vault and dark-oak weapon porch.
5. **Industry & Farm Polish:**
   - **Quarry (`buildQuarrySprite`) & Stockpile Stone (`drawStockpileGoods`):** Carved pit walls, ledges, stacked ashlar blocks, and hoisted crane blocks now match `keep-art.png`'s warm limestone rather than cool grey concrete.
   - **Apple Orchard (`drawOrchardTree`, stages `0..3`) & Wheat Farm (stages `0..3`):** Upgraded to soft double-feathered tree shadows, furrowed dark-oak trunks, golden-olive dappled sunlit crowns matching `oak-tree.png`, and sunlit patch waves across ripening wheat stalks.
   - **Windmill, Flower Garden, Gallows, Stockpile:** Re-harmonized with warm limestone bases, rich dark-oak framing, and olive boxwood hedges.

---

## 4. Pillar 3: Valley Terrain, Cliffs, Pines & Stone Outcrops (`src/render/sprites.ts`)

[`src/render/sprites.ts`](../src/render/sprites.ts) generates all pre-rendered offscreen terrain tiles, cliff skirts, woodland pines, stone outcrops, and keep clearing sprites while preserving `loadPaintedOaks` and every `SpriteAtlas` API and anchor untouched.

### Terrain & Environment Harmonization Summary

| World Element | Before Phase 8 | After Phase 8 Harmonization |
| :--- | :--- | :--- |
| **Meadow Grass & Fertile Loam** | Per-tile directional `sunBias` created subtle repeating diamond seams across flat plains | Soft diamond-border convergence (`edgeBlend`) eliminates grid/checkerboard seams; rich multi-scale olive-meadow hues (`#5f783b`, `#566f35`, `#688241`, `#4d642e`) with warm grass-blade dither & sparse sunlit clover/buttercup highlights |
| **Cliff Skirts (`buildCliffSkirt`)** | Uniform earth/grey strata with straight `2.6px` top band | Natural jagged overhanging olive-grass turf lip (`2.4–5.0px`) casting a tiny shadow onto rich dark-brown earthy topsoil (`#634d35`), transitioning into mossy stratified warm sandstone rock (`#92836a`, `#786b55`, `#636c3e`) matching `keep-art.png` |
| **Pine Trees (Variants 2 & 3)** | Cool blue-green 5-tier cones with simple trunks | 6 richly sculpted scalloped bough tiers with warm golden-olive top-left sunlit needle tips (`#879944`), deep olive-pine midtones (`#47602a`), deep woodland shadow cores (`#192710`), and furrowed reddish-brown mossy trunks — sitting naturally beside `oak-tree.png` |
| **Stone Outcrops (`buildStoneOutcrop`)** | Cold flat grey boulders (`#aba79c` / `#747068`) with no base shadow | Soft ground AO contact shadow + sculpted warm weathered limestone planes (`#c4b595`, `#a6987e`, `#877a64`, `#665c4a`) with stratified fracture crevices (`#383126`) and damp olive moss (`#636c3e`, `#505932`) matching `keep-art.png` |
| **River Water & Sandy Banks** | Narrow teal band (`#2e5a6b`–`#3f7689`) | Deeper woodland river teal-blue gradient (`#244c5c` → `#326375` → `#477e8f`) with softer flowing current ripples (`#6198a8`, `#9ac9d6`) and mossy damp riverbank transitions on adjacent `sand` tiles |
| **Stone Ground & Keep Clearing** | Cool grey stone bedrock & flagstones | Warm weathered limestone bedrock (`#9d8f74`, `#847760`, `#b3a382`) with olive lichen & warm flagstone courtyard ring around the Keep campfire |

---

## 5. Compatibility & Verification Summary

- **Zero Breaking API Changes:** All existing exports (`KEEP_BANNER_OFFSET`, `getGatehouseArchGeometry`, `drawGatehousePortcullis`, `drawWallConnectors`, `drawStockpileGoods`, `drawGranaryGoods`, `drawWindmillSails`, `drawBakeryOvenGlow`, `drawArmouryWeapons`, `drawBlacksmithForgeGlow`, `BuildingSpriteAtlas`, `loadKeepArtwork`, `loadBarracksArtwork`, `loadGranaryArtwork`, `loadPaintedOaks`, `SpriteAtlas`) and all sprite canvas dimensions & anchors remain 100% intact.
- **Full Automated Validation:**
  - `npx tsc --noEmit` — clean strict TypeScript check (0 errors).
  - `npm test` — all unit & render regression suites pass (including `keep-artwork.test.ts`, `tree-artwork.test.ts`, `phase6-render.test.ts`, and Phase 8 character artwork tests).
  - `npm run build` — clean Vite production bundle with all 14 character/siege PNGs and building/oak artwork assets packaged cleanly.
