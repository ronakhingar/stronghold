import peasantBakerUrl from '../assets/peasant-baker.png';
import peasantFarmerUrl from '../assets/peasant-farmer.png';
import peasantIdleUrl from '../assets/peasant-idle.png';
import peasantMasonUrl from '../assets/peasant-mason.png';
import peasantWoodcutterUrl from '../assets/peasant-woodcutter.png';
import unitArcherUrl from '../assets/unit-archer.png';
import unitBatteringRamUrl from '../assets/unit-battering-ram.png';
import unitCatapultUrl from '../assets/unit-catapult.png';
import unitCrossbowmanUrl from '../assets/unit-crossbowman.png';
import unitEnemyArcherUrl from '../assets/unit-enemy-archer.png';
import unitEnemyCrossbowmanUrl from '../assets/unit-enemy-crossbowman.png';
import unitEnemyPikemanUrl from '../assets/unit-enemy-pikeman.png';
import unitEnemySpearmanUrl from '../assets/unit-enemy-spearman.png';
import unitEnemySwordsmanUrl from '../assets/unit-enemy-swordsman.png';
import unitLordUrl from '../assets/unit-lord.png';
import unitPikemanUrl from '../assets/unit-pikeman.png';
import unitSpearmanUrl from '../assets/unit-spearman.png';
import unitSwordsmanUrl from '../assets/unit-swordsman.png';
import type { PeasantRole, UnitFaction, UnitType } from '../sim/types';

export type PeasantArtKey =
  | 'peasant-idle'
  | 'peasant-woodcutter'
  | 'peasant-farmer'
  | 'peasant-baker'
  | 'peasant-mason'
  | 'unit-archer';

export type UnitArtKey =
  | 'unit-lord'
  | 'unit-archer'
  | 'unit-crossbowman'
  | 'unit-spearman'
  | 'unit-pikeman'
  | 'unit-maceman'
  | 'unit-swordsman'
  | 'unit-battering-ram'
  | 'unit-catapult'
  | 'unit-enemy-archer'
  | 'unit-enemy-crossbowman'
  | 'unit-enemy-spearman'
  | 'unit-enemy-pikeman'
  | 'unit-enemy-swordsman';

export type CharacterArtKey = PeasantArtKey | UnitArtKey;

export interface SpriteMotion {
  bobY: number;
  tiltRad: number;
  lungeX: number;
  scaleY: number;
}

const PEASANT_ROLE_TO_KEY: Record<PeasantRole, PeasantArtKey> = {
  idle: 'peasant-idle',
  woodcutter: 'peasant-woodcutter',
  fletcher: 'peasant-woodcutter',
  poleturner: 'peasant-woodcutter',
  orchard_farmer: 'peasant-farmer',
  wheat_farmer: 'peasant-farmer',
  baker: 'peasant-baker',
  miller: 'peasant-baker',
  mason: 'peasant-mason',
  blacksmith: 'peasant-mason',
  hunter: 'unit-archer',
};

const PEASANT_SPRITE_HEIGHTS: Record<PeasantRole, number> = {
  idle: 33,
  woodcutter: 33,
  fletcher: 33,
  poleturner: 33,
  orchard_farmer: 33,
  wheat_farmer: 33,
  baker: 34,
  miller: 34,
  mason: 33,
  blacksmith: 33,
  hunter: 34,
};

const UNIT_SPRITE_HEIGHTS: Record<UnitType, number> = {
  lord: 41,
  archer: 35,
  crossbowman: 35,
  spearman: 36,
  pikeman: 39,
  maceman: 36,
  swordsman: 36,
  battering_ram: 58,
  catapult: 58,
};

const ARTWORK_URLS: Record<CharacterArtKey, string> = {
  'peasant-idle': peasantIdleUrl,
  'peasant-woodcutter': peasantWoodcutterUrl,
  'peasant-farmer': peasantFarmerUrl,
  'peasant-baker': peasantBakerUrl,
  'peasant-mason': peasantMasonUrl,
  'unit-lord': unitLordUrl,
  'unit-archer': unitArcherUrl,
  'unit-crossbowman': unitCrossbowmanUrl,
  'unit-spearman': unitSpearmanUrl,
  'unit-pikeman': unitPikemanUrl,
  'unit-maceman': unitSwordsmanUrl,
  'unit-swordsman': unitSwordsmanUrl,
  'unit-battering-ram': unitBatteringRamUrl,
  'unit-catapult': unitCatapultUrl,
  'unit-enemy-archer': unitEnemyArcherUrl,
  'unit-enemy-crossbowman': unitEnemyCrossbowmanUrl,
  'unit-enemy-spearman': unitEnemySpearmanUrl,
  'unit-enemy-pikeman': unitEnemyPikemanUrl,
  'unit-enemy-swordsman': unitEnemySwordsmanUrl,
};

const imageCache = new Map<CharacterArtKey, HTMLImageElement>();

/** Pure mapping from PeasantRole to its tightly cropped RGBA sprite key. */
export function getPeasantArtKey(role: PeasantRole): PeasantArtKey {
  return PEASANT_ROLE_TO_KEY[role];
}

/** Pure mapping from (UnitType, UnitFaction) to its tightly cropped RGBA sprite key. */
export function getUnitArtKey(type: UnitType, faction: UnitFaction): UnitArtKey {
  switch (type) {
    case 'lord':
      return 'unit-lord';
    case 'archer':
      return faction === 'enemy' ? 'unit-enemy-archer' : 'unit-archer';
    case 'crossbowman':
      return faction === 'enemy' ? 'unit-enemy-crossbowman' : 'unit-crossbowman';
    case 'spearman':
      return faction === 'enemy' ? 'unit-enemy-spearman' : 'unit-spearman';
    case 'pikeman':
      return faction === 'enemy' ? 'unit-enemy-pikeman' : 'unit-pikeman';
    case 'maceman':
      return faction === 'enemy' ? 'unit-enemy-swordsman' : 'unit-maceman';
    case 'swordsman':
      return faction === 'enemy' ? 'unit-enemy-swordsman' : 'unit-swordsman';
    case 'battering_ram':
      return 'unit-battering-ram';
    case 'catapult':
      return 'unit-catapult';
  }
}

/** Returns target screen height in pixels for a peasant sprite (proportioned to the 176px Keep). */
export function getPeasantSpriteHeight(role: PeasantRole): number {
  return PEASANT_SPRITE_HEIGHTS[role];
}

/** Returns target screen height in pixels for a military unit or siege engine sprite. */
export function getUnitSpriteHeight(type: UnitType): number {
  return UNIT_SPRITE_HEIGHTS[type];
}

/**
 * Pure Stronghold-style living sprite animation offsets (zero DOM dependencies).
 * Produces smooth stride bob/lean when moving, gentle campfire crouch when idle at fire,
 * punchy strike lunge/recoil when working or attacking, and heavy siege momentum.
 */
export function computeSpriteMotion(
  state: string,
  animTimer: number,
  attackProgress: number,
  isSiege: boolean,
  unitType?: UnitType,
): SpriteMotion {
  const t = Number.isFinite(animTimer) ? animTimer : 0;
  const p = Number.isFinite(attackProgress) ? Math.max(0, Math.min(1, attackProgress)) : 0;

  if (state === 'dead') {
    return { bobY: 0, tiltRad: 0, lungeX: 0, scaleY: 1 };
  }

  if (state === 'idle_campfire') {
    const breath = Math.sin(t * 2.2);
    return {
      bobY: 1.5 + breath * 0.45,
      tiltRad: Math.sin(t * 1.4) * 0.025,
      lungeX: 0,
      scaleY: 0.88 + breath * 0.015,
    };
  }

  if (state === 'working') {
    const wave = Math.sin(t * 7.2);
    const strike = Math.max(0, wave);
    return {
      bobY: -Math.abs(wave) * 1.35,
      tiltRad: wave * 0.14,
      lungeX: strike * 2.8 - (1 - strike) * 0.7,
      scaleY: 1 - strike * 0.045,
    };
  }

  if (state === 'attacking') {
    if (isSiege) {
      if (unitType === 'catapult') {
        // Tension wind-down crouch (p < 0.45), violent snap & backward recoil kick (p >= 0.45)
        if (p < 0.45) {
          const wind = p / 0.45;
          return {
            bobY: wind * 1.1,
            tiltRad: -wind * 0.04,
            lungeX: -wind * 1.2,
            scaleY: 1 - wind * 0.04,
          };
        }
        const snap = Math.sin(((p - 0.45) / 0.55) * Math.PI);
        return {
          bobY: -snap * 1.8,
          tiltRad: -snap * 0.085,
          lungeX: -snap * 4.5,
          scaleY: 1 + snap * 0.035,
        };
      }

      // Battering ram (or generic siege): draw back then heavy forward slam lunge
      const slam = Math.sin(p * Math.PI);
      return {
        bobY: -slam * 1.1,
        tiltRad: -0.045 + slam * 0.11,
        lungeX: -2.8 + slam * 8.6,
        scaleY: 1 - slam * 0.035,
      };
    }

    if (unitType === 'archer' || unitType === 'crossbowman') {
      // Smooth bow-draw pull-back lean with crisp release recovery
      const draw = Math.sin(p * Math.PI);
      return {
        bobY: -draw * 0.8,
        tiltRad: -draw * 0.09,
        lungeX: -draw * 1.8,
        scaleY: 1 - draw * 0.025,
      };
    }

    // Melee infantry & Lord: punchy forward strike lunge & torso lean
    const strike = Math.sin(p * Math.PI);
    return {
      bobY: -strike * 1.6,
      tiltRad: -0.055 + strike * 0.2,
      lungeX: -1.1 + strike * 4.8,
      scaleY: 1 - strike * 0.04,
    };
  }

  const isMoving =
    state === 'moving' ||
    state === 'walking_to_work' ||
    state === 'walking_to_resource' ||
    state === 'fetching_input' ||
    state === 'hauling_to_storage' ||
    state === 'returning_to_campfire';

  if (isMoving) {
    if (isSiege) {
      const rumble = Math.sin(t * 11.0);
      return {
        bobY: -Math.abs(rumble) * 0.85,
        tiltRad: rumble * 0.025,
        lungeX: 0,
        scaleY: 1 + rumble * 0.012,
      };
    }

    const phase = t * 11.0;
    const stride = Math.sin(phase);
    const lift = Math.abs(stride);
    return {
      bobY: -lift * 2.0,
      tiltRad: 0.045 + stride * 0.055,
      lungeX: stride * 0.65,
      scaleY: 1 + lift * 0.028,
    };
  }

  // Idle guard stance: subtle breathing for living units, still for siege engines
  if (isSiege) {
    return { bobY: 0, tiltRad: 0, lungeX: 0, scaleY: 1 };
  }

  const breath = Math.sin(t * 2.4);
  return {
    bobY: breath * 0.35,
    tiltRad: breath * 0.015,
    lungeX: 0,
    scaleY: 1 + breath * 0.014,
  };
}

function getOrLoadImage(key: CharacterArtKey): HTMLImageElement | null {
  if (typeof Image === 'undefined') {
    return null;
  }

  let img = imageCache.get(key);
  if (!img) {
    img = new Image();
    img.decoding = 'async';
    img.src = ARTWORK_URLS[key];
    imageCache.set(key, img);
  }

  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Lazily loads and returns the loaded peasant sprite image, or null if not yet ready / in Node. */
export function getPeasantImage(role: PeasantRole): HTMLImageElement | null {
  return getOrLoadImage(getPeasantArtKey(role));
}

/** Lazily loads and returns the loaded unit sprite image, or null if not yet ready / in Node. */
export function getUnitImage(type: UnitType, faction: UnitFaction): HTMLImageElement | null {
  return getOrLoadImage(getUnitArtKey(type, faction));
}

/** Eagerly initiates browser image loading for all 14 character and siege engine sprites. */
export function preloadCharacterArtwork(): void {
  if (typeof Image === 'undefined') {
    return;
  }
  const keys = Object.keys(ARTWORK_URLS) as CharacterArtKey[];
  for (const key of keys) {
    getOrLoadImage(key);
  }
}

/** Clears cached image handles (primarily for deterministic test isolation). */
export function clearCharacterArtworkCache(): void {
  imageCache.clear();
}
