import type { Unit, UnitFaction, UnitType } from '../sim/types';
import { getUnitPose, type UnitPose } from './animation';
import {
  computeSpriteMotion,
  getUnitImage,
  getUnitSpriteHeight,
} from './characterArtwork';

/** Vertical pixel lift per unit of fortification wallHeight (matches stone_wall z=30, square_tower z=60, great_tower z=90). */
export const UNIT_WALL_ELEVATION_PX = 30;

interface UnitPalette {
  armorLight: string;
  armorDark: string;
  tunicLight: string;
  tunicDark: string;
  accent: string;
  trim: string;
  shieldBg: string;
  shieldStripe: string;
  cape: string;
  capeShade: string;
  boots: string;
}

const PALETTES: Record<UnitFaction, Record<UnitType, UnitPalette>> = {
  player: {
    lord: {
      armorLight: '#d8e0e6',
      armorDark: '#8f9aa4',
      tunicLight: '#b32d27',
      tunicDark: '#7a1c18',
      accent: '#f2cc52',
      trim: '#e4be48',
      shieldBg: '#9e2a25',
      shieldStripe: '#f2cc52',
      cape: '#b52a24',
      capeShade: '#7a1915',
      boots: '#3d3a36',
    },
    archer: {
      armorLight: '#4e7c44',
      armorDark: '#31542b',
      tunicLight: '#3f6d38',
      tunicDark: '#294825',
      accent: '#c8a35a',
      trim: '#8c6538',
      shieldBg: '#3c5f34',
      shieldStripe: '#c8a35a',
      cape: '#355c30',
      capeShade: '#243f20',
      boots: '#3a2b1c',
    },
    crossbowman: {
      armorLight: '#8e9aa6',
      armorDark: '#55606b',
      tunicLight: '#355a85',
      tunicDark: '#233d5c',
      accent: '#d9b54e',
      trim: '#7d8790',
      shieldBg: '#2e4e73',
      shieldStripe: '#d9b54e',
      cape: '#284566',
      capeShade: '#192d45',
      boots: '#30251a',
    },
    spearman: {
      armorLight: '#adb7c0',
      armorDark: '#6e7882',
      tunicLight: '#3a628d',
      tunicDark: '#264466',
      accent: '#d9b54e',
      trim: '#7d8790',
      shieldBg: '#31547a',
      shieldStripe: '#d9b54e',
      cape: '#2d4d70',
      capeShade: '#1d344d',
      boots: '#35291e',
    },
    pikeman: {
      armorLight: '#c4cdd6',
      armorDark: '#747f8a',
      tunicLight: '#2f5382',
      tunicDark: '#1d3759',
      accent: '#e8c454',
      trim: '#9aa4ae',
      shieldBg: '#2c4c75',
      shieldStripe: '#e8c454',
      cape: '#244166',
      capeShade: '#162942',
      boots: '#2b2d32',
    },
    maceman: {
      armorLight: '#7a756f',
      armorDark: '#47433f',
      tunicLight: '#6b472c',
      tunicDark: '#472d1b',
      accent: '#d4a34a',
      trim: '#8f8880',
      shieldBg: '#5c3c24',
      shieldStripe: '#d4a34a',
      cape: '#4d321e',
      capeShade: '#301e11',
      boots: '#2b221a',
    },
    swordsman: {
      armorLight: '#ced7df',
      armorDark: '#7f8a95',
      tunicLight: '#2f5382',
      tunicDark: '#1f395c',
      accent: '#e8c454',
      trim: '#a4afb9',
      shieldBg: '#9c2c27',
      shieldStripe: '#e8c454',
      cape: '#8c231f',
      capeShade: '#5d1512',
      boots: '#2d3136',
    },
    battering_ram: {
      armorLight: '#9e774a',
      armorDark: '#634626',
      tunicLight: '#2f5382',
      tunicDark: '#1e3759',
      accent: '#e8c454',
      trim: '#6d757e',
      shieldBg: '#2f5382',
      shieldStripe: '#e8c454',
      cape: '#2f5382',
      capeShade: '#1d3554',
      boots: '#3d2a18',
    },
    catapult: {
      armorLight: '#a67f50',
      armorDark: '#6b4c29',
      tunicLight: '#2f5382',
      tunicDark: '#1e3759',
      accent: '#e8c454',
      trim: '#77808a',
      shieldBg: '#2f5382',
      shieldStripe: '#e8c454',
      cape: '#2f5382',
      capeShade: '#1d3554',
      boots: '#3d2a18',
    },
  },
  enemy: {
    lord: {
      armorLight: '#5a565a',
      armorDark: '#2e2b2e',
      tunicLight: '#8e1b1b',
      tunicDark: '#520f0f',
      accent: '#d6473a',
      trim: '#7d757a',
      shieldBg: '#262225',
      shieldStripe: '#b82520',
      cape: '#6b1212',
      capeShade: '#3d0808',
      boots: '#1c181a',
    },
    archer: {
      armorLight: '#5c2826',
      armorDark: '#381716',
      tunicLight: '#732320',
      tunicDark: '#4a1412',
      accent: '#c24a3e',
      trim: '#423a38',
      shieldBg: '#3b1c1a',
      shieldStripe: '#b82a24',
      cape: '#4d1715',
      capeShade: '#2e0d0c',
      boots: '#241b17',
    },
    crossbowman: {
      armorLight: '#5c585e',
      armorDark: '#302d33',
      tunicLight: '#7d1e1c',
      tunicDark: '#4c1110',
      accent: '#cf4238',
      trim: '#4c484e',
      shieldBg: '#2b2528',
      shieldStripe: '#b8231e',
      cape: '#541212',
      capeShade: '#300909',
      boots: '#1e1918',
    },
    spearman: {
      armorLight: '#666266',
      armorDark: '#3b383b',
      tunicLight: '#8a1e1c',
      tunicDark: '#541110',
      accent: '#c43e36',
      trim: '#524e52',
      shieldBg: '#2b272a',
      shieldStripe: '#a8221e',
      cape: '#591412',
      capeShade: '#380b0a',
      boots: '#211c1b',
    },
    pikeman: {
      armorLight: '#6e6a72',
      armorDark: '#3a373d',
      tunicLight: '#8f1b1b',
      tunicDark: '#560f0f',
      accent: '#d6473a',
      trim: '#56525a',
      shieldBg: '#242024',
      shieldStripe: '#c42922',
      cape: '#5e1111',
      capeShade: '#380909',
      boots: '#1c181a',
    },
    maceman: {
      armorLight: '#544e52',
      armorDark: '#2b272a',
      tunicLight: '#781d18',
      tunicDark: '#47100d',
      accent: '#c94336',
      trim: '#474245',
      shieldBg: '#291f1d',
      shieldStripe: '#b0241e',
      cape: '#4f1210',
      capeShade: '#2e0908',
      boots: '#1c1614',
    },
    swordsman: {
      armorLight: '#605c62',
      armorDark: '#322f34',
      tunicLight: '#8c1919',
      tunicDark: '#520d0d',
      accent: '#cf3c34',
      trim: '#4a464c',
      shieldBg: '#221e21',
      shieldStripe: '#b8231e',
      cape: '#611010',
      capeShade: '#380808',
      boots: '#1a181b',
    },
    battering_ram: {
      armorLight: '#8c663d',
      armorDark: '#52381d',
      tunicLight: '#9c1e1b',
      tunicDark: '#5c100e',
      accent: '#d94438',
      trim: '#5b5f66',
      shieldBg: '#262225',
      shieldStripe: '#c42922',
      cape: '#7d1614',
      capeShade: '#4a0b0a',
      boots: '#2e1f12',
    },
    catapult: {
      armorLight: '#946d42',
      armorDark: '#5a3d20',
      tunicLight: '#9c1e1b',
      tunicDark: '#5c100e',
      accent: '#d94438',
      trim: '#626770',
      shieldBg: '#262225',
      shieldStripe: '#c42922',
      cape: '#7d1614',
      capeShade: '#4a0b0a',
      boots: '#2e1f12',
    },
  },
};

function drawSelectionRing(
  ctx: CanvasRenderingContext2D,
  ux: number,
  uy: number,
  rx: number,
  ry: number,
): void {
  ctx.save();
  // Soft emerald-gold ground fill
  ctx.fillStyle = 'rgba(110, 232, 134, 0.22)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer contrast stroke
  ctx.strokeStyle = 'rgba(20, 16, 10, 0.85)';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.ellipse(ux, uy + 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp glowing medieval gold/emerald ring
  ctx.strokeStyle = '#7bf296';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.ellipse(ux, uy + 1, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Inner gold glint corners
  ctx.strokeStyle = '#f5d76e';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(ux, uy + 1, Math.max(2, rx - 2), Math.max(1, ry - 1), 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawHealthBar(
  ctx: CanvasRenderingContext2D,
  ux: number,
  topY: number,
  hp: number,
  maxHp: number,
  barW: number,
): void {
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  const barH = 3;
  const x0 = Math.round(ux - barW * 0.5);
  const y0 = Math.round(topY);

  ctx.fillStyle = '#14100c';
  ctx.fillRect(x0 - 1, y0 - 1, barW + 2, barH + 2);
  ctx.fillStyle = '#362b24';
  ctx.fillRect(x0, y0, barW, barH);

  let fill = '#58cf68';
  if (ratio <= 0.3) {
    fill = '#e0423a';
  } else if (ratio <= 0.6) {
    fill = '#e8b23a';
  }
  ctx.fillStyle = fill;
  ctx.fillRect(x0, y0, Math.max(1, Math.round(barW * ratio)), barH);
}

function drawSpokeWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  angle: number,
  isDark = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Dark iron outer rim + oak felloe
  ctx.fillStyle = '#191410';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 1, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isDark ? '#4a321a' : '#6c4b27';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Inner wheel hollow
  ctx.fillStyle = '#1d1610';
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.5, radius - 1.6), 0, Math.PI * 2);
  ctx.fill();

  // 4 rotating wooden spokes
  ctx.strokeStyle = isDark ? '#70502c' : '#9c7240';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-radius + 1, 0);
  ctx.lineTo(radius - 1, 0);
  ctx.moveTo(0, -radius + 1);
  ctx.lineTo(0, radius - 1);
  ctx.stroke();

  // Iron hub bolt
  ctx.fillStyle = '#8b929c';
  ctx.fillRect(-1, -1, 2, 2);

  ctx.restore();
}

/**
 * Renders a Stronghold (2001)-style 8-directional animated Battering Ram:
 * heavy slanted timber A-frame siege shed with iron straps, 4 rotating spoke wheels,
 * crimson/iron heraldry, and a suspended iron-capped oak ramming log that draws back
 * and lunges forward during attacks.
 */
function drawBatteringRam(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  ux: number,
  uy: number,
  palette: UnitPalette,
  pose: ReturnType<typeof getUnitPose>,
): void {
  if (unit.selected) {
    drawSelectionRing(ctx, ux, uy, 19, 9);
  }

  // Grounded heavy siege shadow
  ctx.fillStyle = 'rgba(12, 10, 8, 0.48)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, 18, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();

  const wheelAngle = unit.state === 'moving' ? unit.animTimer * 4.5 : 0;
  const rattleY = unit.state === 'moving' ? Math.round(Math.sin(unit.animTimer * 12) * 0.7) : 0;
  const isAttacking = unit.state === 'attacking';
  // Draws back (-4px) and violently lunges forward (+8px) into masonry during attacking
  const ramLunge = isAttacking ? -4 + Math.sin(pose.attackProgress * Math.PI) * 12 : 0;
  const isNorthSouth = unit.direction === 'N' || unit.direction === 'S';
  const bodyScaleX = isNorthSouth ? 0.84 : 1.0;

  ctx.save();
  ctx.translate(ux, uy + rattleY);
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }
  ctx.scale(bodyScaleX, 1);

  // 1. Back wheel pair
  drawSpokeWheel(ctx, -10, -4, 4.2, wheelAngle, true);
  drawSpokeWheel(ctx, 8, -4, 4.2, wheelAngle, true);

  // 2. Heavy timber chassis beam & dark interior under-shed
  ctx.fillStyle = '#1b140e';
  ctx.fillRect(-15, -14, 30, 10);
  ctx.fillStyle = '#332213';
  ctx.fillRect(-14, -12, 28, 7);

  // 3. Suspended iron-capped oak ramming log + hanging iron chains
  const ramX = Math.round(ramLunge);
  // Suspension chains
  ctx.strokeStyle = '#5c626b';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-6, -18);
  ctx.lineTo(-6 + ramX * 0.65, -9);
  ctx.moveTo(6, -18);
  ctx.lineTo(6 + ramX * 0.65, -9);
  ctx.stroke();

  // Oak ramming log body
  ctx.fillStyle = '#1a130c';
  ctx.fillRect(-14 + ramX, -11, 29, 6);
  ctx.fillStyle = '#7c5832';
  ctx.fillRect(-13 + ramX, -10, 24, 4);
  ctx.fillStyle = '#a37848';
  ctx.fillRect(-13 + ramX, -10, 24, 1.5);

  // Gleaming iron battering head & rivets at leading (+X) end
  ctx.fillStyle = '#383d45';
  ctx.fillRect(10 + ramX, -11.5, 7, 7);
  ctx.fillStyle = '#7e8692';
  ctx.fillRect(11 + ramX, -10.5, 5, 3);
  ctx.fillStyle = '#c5ced9';
  ctx.fillRect(14 + ramX, -10, 2.5, 2);
  // Iron ramming band ring
  ctx.fillStyle = '#4e545e';
  ctx.fillRect(4 + ramX, -11, 2, 6);

  // 4. Heavy slanted A-frame siege shed roof (timber planks + iron straps)
  ctx.fillStyle = '#19130d';
  ctx.beginPath();
  ctx.moveTo(-17, -11);
  ctx.lineTo(-10, -25);
  ctx.lineTo(11, -25);
  ctx.lineTo(16, -11);
  ctx.closePath();
  ctx.fill();

  // Slanted wood plank roof face
  ctx.fillStyle = pose.isFacingBack ? palette.armorDark : palette.armorLight;
  ctx.beginPath();
  ctx.moveTo(-15.5, -12);
  ctx.lineTo(-9.5, -24);
  ctx.lineTo(10, -24);
  ctx.lineTo(14.5, -12);
  ctx.closePath();
  ctx.fill();

  // Shaded lower eaves & sunlit ridge beam
  ctx.fillStyle = palette.armorDark;
  ctx.fillRect(-14, -15, 27, 3);
  ctx.fillStyle = '#b9905c';
  ctx.fillRect(-10, -24, 20, 2.5);

  // Horizontal wooden plank seam lines
  ctx.fillStyle = 'rgba(26, 17, 10, 0.5)';
  ctx.fillRect(-13, -20, 25, 1);
  ctx.fillRect(-14, -16.5, 27, 1);

  // 3 Heavy bolted iron roof straps
  ctx.fillStyle = '#3d424a';
  ctx.fillRect(-9, -24, 2.5, 12);
  ctx.fillRect(-1, -24, 2.5, 12);
  ctx.fillRect(7, -24, 2.5, 12);
  ctx.fillStyle = '#8b94a0';
  ctx.fillRect(-8.5, -22, 1.5, 1.5);
  ctx.fillRect(-0.5, -22, 1.5, 1.5);
  ctx.fillRect(7.5, -22, 1.5, 1.5);

  // Crimson / faction heraldic side banner strip & iron shield plate
  ctx.fillStyle = palette.tunicDark;
  ctx.fillRect(-5, -20, 10, 7);
  ctx.fillStyle = palette.tunicLight;
  ctx.fillRect(-4, -19, 8, 5);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-1, -19, 2, 5);

  // 5. Front wheel pair (lower & slightly offset for 2.5D depth)
  drawSpokeWheel(ctx, -11, -1, 4.6, wheelAngle, false);
  drawSpokeWheel(ctx, 10, -1, 4.6, wheelAngle, false);

  ctx.restore();

  // 6. Wider HP bar above siege shed (always shown when damaged, selected, or siege engine in combat)
  if (unit.hp < unit.maxHp || unit.selected) {
    drawHealthBar(ctx, ux, uy - 34, unit.hp, unit.maxHp, 30);
  }
}

/**
 * Renders a Stronghold (2001)-style 8-directional animated Catapult (Mangonel):
 * heavy oak wheeled siege frame, hemp rope torsion bundle, vertical stop crossbar,
 * iron-banded throwing arm + stone sling cup that visibly winds back and snaps forward
 * during attacks, plus enemy crimson heraldry pennant.
 */
function drawCatapult(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  ux: number,
  uy: number,
  palette: UnitPalette,
  pose: ReturnType<typeof getUnitPose>,
): void {
  if (unit.selected) {
    drawSelectionRing(ctx, ux, uy, 19, 9);
  }

  // Grounded siege shadow
  ctx.fillStyle = 'rgba(12, 10, 8, 0.46)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, 17, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  const wheelAngle = unit.state === 'moving' ? unit.animTimer * 4.0 : 0;
  const rattleY = unit.state === 'moving' ? Math.round(Math.sin(unit.animTimer * 10) * 0.6) : 0;
  const isNorthSouth = unit.direction === 'N' || unit.direction === 'S';
  const bodyScaleX = isNorthSouth ? 0.86 : 1.0;

  // Throwing arm angle: cocked back (-2.25 rad) -> snaps swiftly forward (-0.35 rad) on launch!
  let armAngle = -1.65;
  let hasLoadedBoulder = true;
  if (unit.state === 'attacking') {
    const p = pose.attackProgress;
    if (p < 0.45) {
      // Wind-down tension pull
      const w = p / 0.45;
      armAngle = -1.65 - w * 0.68;
      hasLoadedBoulder = true;
    } else if (p < 0.72) {
      // Violent forward snap release!
      const snap = (p - 0.45) / 0.27;
      armAngle = -2.33 + snap * 2.02;
      hasLoadedBoulder = snap < 0.45;
    } else {
      // Slight recoil settling back from crossbar
      const recoil = (p - 0.72) / 0.28;
      armAngle = -0.31 - recoil * 1.15;
      hasLoadedBoulder = false;
    }
  }

  ctx.save();
  ctx.translate(ux, uy + rattleY);
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }
  ctx.scale(bodyScaleX, 1);

  // 1. Back oak wheels
  drawSpokeWheel(ctx, -10, -4, 4.2, wheelAngle, true);
  drawSpokeWheel(ctx, 9, -4, 4.2, wheelAngle, true);

  // 2. Heavy timber siege chassis frame
  ctx.fillStyle = '#1b140d';
  ctx.fillRect(-15, -10, 30, 6);
  ctx.fillStyle = palette.armorDark;
  ctx.fillRect(-14, -9, 28, 4.5);
  ctx.fillStyle = palette.armorLight;
  ctx.fillRect(-14, -9, 28, 1.8);

  // Iron chassis corner brackets
  ctx.fillStyle = '#4e545e';
  ctx.fillRect(-14, -9.5, 3, 5);
  ctx.fillRect(11, -9.5, 3, 5);

  // 3. Rear vertical stop-post & leather-padded crossbar (A-frame upright)
  ctx.fillStyle = '#1a130c';
  ctx.fillRect(2, -23, 5, 16);
  ctx.fillStyle = palette.armorLight;
  ctx.fillRect(3, -22, 3, 14);
  // Diagonal timber brace
  ctx.strokeStyle = '#1c140d';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.lineTo(4, -20);
  ctx.stroke();
  ctx.strokeStyle = palette.armorDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.lineTo(4, -20);
  ctx.stroke();

  // Padded crossbar stop-beam
  ctx.fillStyle = '#5c3c22';
  ctx.fillRect(1, -23, 7, 3);
  ctx.fillStyle = '#8b939f';
  ctx.fillRect(2, -22.5, 1.5, 2);

  // 4. Iron-banded throwing arm + sling cup pivoting from torsion bundle
  ctx.save();
  ctx.translate(4, -9);
  ctx.rotate(armAngle);

  // Dark outline + oak throwing beam
  ctx.fillStyle = '#18120c';
  ctx.fillRect(-1.5, -2.5, 19, 5);
  ctx.fillStyle = '#a87d4c';
  ctx.fillRect(0, -1.5, 17, 3);
  // Iron reinforcement bands along throwing arm
  ctx.fillStyle = '#5a6069';
  ctx.fillRect(5, -2, 2, 4);
  ctx.fillRect(11, -2, 2, 4);

  // Iron-rimmed throwing spoon / stone cup at tip
  ctx.fillStyle = '#3b3f47';
  ctx.beginPath();
  ctx.arc(17, -1.5, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6c5234';
  ctx.beginPath();
  ctx.arc(17, -1.5, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Seated grey limestone boulder inside sling cup before release
  if (hasLoadedBoulder) {
    ctx.fillStyle = '#8c887f';
    ctx.beginPath();
    ctx.arc(17, -2.8, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c4bfb4';
    ctx.fillRect(15.5, -4.5, 2, 1.5);
  }
  ctx.restore();

  // 5. Twisted hemp rope torsion bundle across pivot axle
  ctx.fillStyle = '#b99b62';
  ctx.fillRect(1, -11, 6, 4);
  ctx.fillStyle = '#876d3e';
  ctx.fillRect(2, -11, 1, 4);
  ctx.fillRect(4, -11, 1, 4);

  // 6. Enemy/Faction crimson heraldic pennant fluttering from rear frame
  const flutter = Math.sin(unit.animTimer * 6.5) * 1.4;
  ctx.fillStyle = '#3a2c1e';
  ctx.fillRect(-12, -23, 1.5, 15);
  ctx.fillStyle = palette.tunicLight;
  ctx.beginPath();
  ctx.moveTo(-11, -23);
  ctx.lineTo(-19 + flutter, -20.5);
  ctx.lineTo(-11, -17.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-13, -21, 2, 2);

  // 7. Front oak wheels
  drawSpokeWheel(ctx, -11, -1, 4.6, wheelAngle, false);
  drawSpokeWheel(ctx, 10, -1, 4.6, wheelAngle, false);

  ctx.restore();

  // 8. Wider HP bar above catapult frame
  if (unit.hp < unit.maxHp || unit.selected) {
    drawHealthBar(ctx, ux, uy - 36, unit.hp, unit.maxHp, 30);
  }
}

function drawArcherEquipment(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  attackProgress: number,
  isFacingBack: boolean,
): void {
  const isAttacking = unit.state === 'attacking';
  const drawPull = isAttacking ? Math.sin(attackProgress * Math.PI) : 0;

  // Back arrow quiver
  if (!isFacingBack) {
    ctx.fillStyle = '#6c4926';
    ctx.fillRect(-6, -15, 3, 7);
    ctx.fillStyle = unit.faction === 'player' ? '#f2eee2' : '#d6453a';
    ctx.fillRect(-6, -17, 1, 2);
    ctx.fillRect(-4, -17, 1, 2);
  }

  // Curved yew longbow held forward (+X)
  ctx.save();
  ctx.translate(4, -11);

  const bowX = 2;
  // Bowstring pulled back smoothly during attacking
  const pullBackX = -drawPull * 4.5;
  ctx.strokeStyle = '#ece4ce';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(bowX - 1, -7);
  ctx.lineTo(bowX - 1 + pullBackX, 0);
  ctx.lineTo(bowX - 1, 7);
  ctx.stroke();

  // Dark outline + wooden stave
  ctx.strokeStyle = '#24160a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(bowX - 3, 0, 7.5, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.stroke();

  ctx.strokeStyle = '#b97e3d';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(bowX - 3, 0, 7.5, -Math.PI * 0.44, Math.PI * 0.44);
  ctx.stroke();

  // Knocked feathered arrow visible when drawing bow
  if (isAttacking) {
    ctx.strokeStyle = '#d4b47c';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bowX - 1 + pullBackX, 0);
    ctx.lineTo(bowX + 6 + pullBackX * 0.4, 0);
    ctx.stroke();
    // Steel arrow tip
    ctx.fillStyle = '#e5edf2';
    ctx.fillRect(Math.round(bowX + 5 + pullBackX * 0.4), -1, 2, 2);
  }

  ctx.restore();
}

function drawSpearmanEquipment(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  attackProgress: number,
): void {
  const isAttacking = unit.state === 'attacking';
  const thrust = isAttacking ? Math.sin(attackProgress * Math.PI) : 0;

  ctx.save();
  ctx.translate(3 + thrust * 5.5, -10);
  // Idle/marching holds spear high & angled; attacking levels and thrusts forward
  const angle = isAttacking ? -0.18 + thrust * 0.22 : -0.78;
  ctx.rotate(angle);

  // Dark outline + ash wood spear shaft
  ctx.strokeStyle = '#24180d';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(13, 0);
  ctx.stroke();

  ctx.strokeStyle = '#a8814d';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(-10, 0);
  ctx.lineTo(13, 0);
  ctx.stroke();

  // Leaf-shaped steel spearhead
  ctx.fillStyle = '#20252b';
  ctx.beginPath();
  ctx.moveTo(12, -2.2);
  ctx.lineTo(18, 0);
  ctx.lineTo(12, 2.2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#dde6ed';
  ctx.beginPath();
  ctx.moveTo(12.5, -1.3);
  ctx.lineTo(17, 0);
  ctx.lineTo(12.5, 1.3);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawSwordsmanEquipment(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  palette: UnitPalette,
  attackProgress: number,
  isLord: boolean,
): void {
  const isAttacking = unit.state === 'attacking';
  // Overhead slash arc from raised (-1.35 rad) down through strike (+0.65 rad)
  const slashAngle = isAttacking
    ? -1.35 + Math.sin(attackProgress * Math.PI) * 2.0
    : -0.45;

  // 1. Gleaming steel broadsword in right/forward hand
  ctx.save();
  ctx.translate(4, -12);
  ctx.rotate(slashAngle);

  const bladeLen = isLord ? 13 : 11;
  ctx.strokeStyle = '#1b1f24';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(0, 2);
  ctx.lineTo(0, -bladeLen);
  ctx.stroke();

  ctx.strokeStyle = isLord ? '#f2f7fb' : '#dce5ec';
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(0, 1);
  ctx.lineTo(0, -bladeLen);
  ctx.stroke();

  // Golden/iron crossguard & grip
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-3, 0, 6, 2);
  ctx.fillStyle = '#4a2f18';
  ctx.fillRect(-1, 2, 2, 3);
  ctx.restore();

  // 2. Heraldic kite shield on off-hand (Swordsman)
  if (!isLord) {
    ctx.save();
    ctx.translate(-3, -10);
    ctx.fillStyle = palette.shieldBg;
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-3.5, -4.5);
    ctx.lineTo(3.5, -4.5);
    ctx.lineTo(3.5, 0.5);
    ctx.lineTo(0, 5.5);
    ctx.lineTo(-3.5, 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Central heraldic vertical stripe
    ctx.fillStyle = palette.shieldStripe;
    ctx.fillRect(-0.8, -3.5, 1.6, 7.2);
    ctx.restore();
  }
}

function drawUnitHeadgear(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  palette: UnitPalette,
  headY: number,
  isFacingBack: boolean,
): void {
  switch (unit.type) {
    case 'lord': {
      // Polished royal brow & gleaming 3-point gold sovereign crown
      ctx.fillStyle = '#4e3924';
      ctx.fillRect(-3, headY - 3, 6, isFacingBack ? 5 : 2);
      ctx.fillStyle = '#241a0d';
      ctx.fillRect(-4, headY - 6, 8, 4);
      ctx.fillStyle = '#f5d04c';
      ctx.fillRect(-3, headY - 4, 6, 2);
      // 3 crown points
      ctx.fillRect(-3, headY - 6, 1.5, 2);
      ctx.fillRect(-0.8, headY - 7, 1.6, 3);
      ctx.fillRect(1.5, headY - 6, 1.5, 2);
      // Crimson crown jewel
      ctx.fillStyle = unit.faction === 'player' ? '#d42e28' : '#26181c';
      ctx.fillRect(-0.5, headY - 4, 1, 1);
      break;
    }

    case 'archer':
    case 'crossbowman': {
      // Pointed medieval archer hood (or iron skullcap for crossbowman)
      ctx.fillStyle = unit.type === 'crossbowman' ? palette.armorDark : palette.tunicDark;
      ctx.fillRect(-4, headY - 4, 8, isFacingBack ? 6 : 3);
      ctx.fillStyle = unit.type === 'crossbowman' ? palette.armorLight : palette.tunicLight;
      ctx.fillRect(-3, headY - 5, 6, 2);
      ctx.fillRect(-4, headY - 3, 2, 4);
      break;
    }

    case 'spearman':
    case 'pikeman': {
      // Wide-brimmed iron kettle helmet
      ctx.fillStyle = '#202428';
      ctx.fillRect(-6, headY - 2, 12, 2);
      ctx.fillStyle = palette.armorDark;
      ctx.fillRect(-5, headY - 2, 10, 1.5);
      ctx.fillStyle = palette.armorLight;
      ctx.fillRect(-3, headY - 5, 6, 3);
      ctx.fillStyle = '#e4ecf2';
      ctx.fillRect(-2, headY - 4, 2, 1);
      break;
    }

    case 'maceman':
    case 'swordsman': {
      // Enclosed knight steel great-helm with visor slit & crest ridge
      ctx.fillStyle = '#1b1e22';
      ctx.fillRect(-4, headY - 5, 8, 8);
      ctx.fillStyle = palette.armorLight;
      ctx.fillRect(-3, headY - 4, 6, 6);
      ctx.fillStyle = palette.armorDark;
      ctx.fillRect(0, headY - 4, 3, 6);
      if (!isFacingBack) {
        // Dark horizontal eye visor slit
        ctx.fillStyle = '#14171a';
        ctx.fillRect(-2, headY - 2, 5, 1.5);
      }
      // Subtle crest plume
      ctx.fillStyle = palette.accent;
      ctx.fillRect(-1, headY - 6, 2, 2);
      break;
    }
  }
}

function drawRoyalLordHalo(
  ctx: CanvasRenderingContext2D,
  ux: number,
  uy: number,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(245, 210, 78, 0.22)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, 12.5, 5.8, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(245, 215, 110, 0.78)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, 11.5, 5.2, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawEnemyMenaceRing(
  ctx: CanvasRenderingContext2D,
  ux: number,
  uy: number,
  rx: number,
  ry: number,
): void {
  ctx.save();
  ctx.fillStyle = 'rgba(196, 36, 32, 0.18)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(226, 62, 54, 0.72)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(ux, uy + 2, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

let unitWalkCanvas: HTMLCanvasElement | null = null;

function composeUnitWalkCanvas(
  img: HTMLImageElement,
  drawW: number,
  drawH: number,
  t: number,
): { canvas: HTMLCanvasElement; padY: number } | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!unitWalkCanvas) {
    unitWalkCanvas = document.createElement('canvas');
  }
  const padX = 10;
  const padY = 8;
  const cw = Math.ceil(drawW + padX * 2);
  const ch = Math.ceil(drawH + padY * 2);
  if (unitWalkCanvas.width !== cw) unitWalkCanvas.width = cw;
  if (unitWalkCanvas.height !== ch) unitWalkCanvas.height = ch;

  const sctx = unitWalkCanvas.getContext('2d');
  if (!sctx) return null;

  sctx.clearRect(0, 0, cw, ch);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';

  const natW = img.naturalWidth > 0 ? img.naturalWidth : 48;
  const natH = img.naturalHeight > 0 ? img.naturalHeight : 64;
  const stride = Math.sin(t * 10);
  const footX = cw * 0.5;
  const footY = ch - padY;

  // Lower body (legs/boots) in bottom ~34% clip band with alternating scissor-stride & knee lift
  const lowerSrcY = natH * 0.66;
  const lowerSrcH = natH * 0.34;
  const lowerDestY = footY - drawH * 0.34;
  const lowerDestH = drawH * 0.34;
  const halfSrcW = natW * 0.54;
  const halfDestW = drawW * 0.54;
  const leftLift = -Math.max(0, stride) * 1.15;
  const rightLift = -Math.max(0, -stride) * 1.15;

  sctx.drawImage(
    img,
    0,
    lowerSrcY,
    halfSrcW,
    lowerSrcH,
    footX - drawW * 0.5 + stride * 1.55,
    lowerDestY + leftLift,
    halfDestW,
    lowerDestH,
  );
  sctx.drawImage(
    img,
    natW * 0.46,
    lowerSrcY,
    halfSrcW,
    lowerSrcH,
    footX - drawW * 0.04 - stride * 1.55,
    lowerDestY + rightLift,
    halfDestW,
    lowerDestH,
  );

  // Upper body (torso/head/weapon) in upper ~70% clip band (beltline overlap)
  // with double-beat walk bob, shoulder counter-sway & slight forward lean
  const doubleBobY = -Math.abs(stride) * 1.7;
  const upperTilt = 0.055 + stride * 0.045;
  sctx.save();
  sctx.translate(footX, footY + doubleBobY - drawH * 0.32);
  sctx.rotate(upperTilt);
  sctx.translate(0, drawH * 0.32);
  sctx.drawImage(img, 0, 0, natW, natH * 0.7, -drawW * 0.5, -drawH, drawW, drawH * 0.7);
  sctx.restore();

  return { canvas: unitWalkCanvas, padY };
}

function drawUnitSprite(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  img: HTMLImageElement,
  ux: number,
  uy: number,
  pose: UnitPose,
): void {
  const isSiege = unit.type === 'battering_ram' || unit.type === 'catapult';
  const isLord = unit.type === 'lord';
  const isMoving = unit.state === 'moving';
  const isIdle = unit.state === 'idle';
  const t = Number.isFinite(unit.animTimer) ? unit.animTimer : 0;
  const drawH = getUnitSpriteHeight(unit.type);
  const natW = img.naturalWidth > 0 ? img.naturalWidth : 48;
  const natH = img.naturalHeight > 0 ? img.naturalHeight : 64;
  const aspect = natH > 0 ? natW / natH : 0.75;
  const drawW = drawH * aspect;

  const motion = computeSpriteMotion(
    unit.state,
    t,
    pose.attackProgress,
    isSiege,
    unit.type,
  );
  const stride = !isSiege && isMoving ? Math.sin(t * 10) : 0;

  // 1. Subtle faction presence rings & crisp royal gold/emerald selection ring
  if (isLord && unit.faction === 'player') {
    drawRoyalLordHalo(ctx, ux, uy);
  }
  if (unit.faction === 'enemy') {
    drawEnemyMenaceRing(
      ctx,
      ux,
      uy,
      isSiege ? 21 : isLord ? 12 : 9.5,
      isSiege ? 9.5 : isLord ? 5.6 : 4.6,
    );
  }
  if (unit.selected) {
    drawSelectionRing(
      ctx,
      ux,
      uy + 1,
      isSiege ? 22 : isLord ? 13 : 10.5,
      isSiege ? 10 : isLord ? 6.2 : 5.2,
    );
  }

  // 2. Grounded ambient-occlusion shadow ellipse beneath feet or siege wheels
  ctx.fillStyle = isSiege ? 'rgba(12, 10, 8, 0.48)' : 'rgba(14, 12, 9, 0.44)';
  ctx.beginPath();
  ctx.ellipse(
    ux + stride * 0.9,
    uy + (isSiege ? 3 : 2),
    isSiege ? 20 : isLord ? 9.5 : 8,
    isSiege ? 8 : isLord ? 4 : 3.4,
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // 3. Smooth high-quality medieval sprite with articulated gait or whole-chassis siege motion
  const baseY = uy + (isSiege ? 3 : 2);
  const walkFrame = !isSiege && isMoving ? composeUnitWalkCanvas(img, drawW, drawH, t) : null;
  const tiltRad = isSiege && isMoving ? Math.sin(t * 8) * 0.018 : motion.tiltRad;
  const scaleY = !isSiege && isIdle ? 1 + Math.sin(t * 2.2) * 0.015 : motion.scaleY;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.translate(ux, baseY + (walkFrame ? 0 : motion.bobY));
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }
  if (!walkFrame) {
    if (motion.lungeX !== 0) {
      ctx.translate(motion.lungeX, 0);
    }
    if (tiltRad !== 0) {
      ctx.rotate(tiltRad);
    }
    if (scaleY !== 1) {
      ctx.scale(1, scaleY);
    }
  }

  const drawTarget: CanvasImageSource = walkFrame ? walkFrame.canvas : img;
  const destX = walkFrame ? -walkFrame.canvas.width * 0.5 : -drawW * 0.5;
  const destY = walkFrame ? -walkFrame.canvas.height + walkFrame.padY : -drawH;
  const destW = walkFrame ? walkFrame.canvas.width : drawW;
  const destH = walkFrame ? walkFrame.canvas.height : drawH;

  if (pose.isFacingBack && 'filter' in ctx) {
    ctx.save();
    ctx.filter = 'brightness(0.86) saturate(0.9)';
    ctx.drawImage(drawTarget, destX, destY, destW, destH);
    ctx.restore();
  } else {
    ctx.drawImage(drawTarget, destX, destY, destW, destH);
  }

  // Gleaming spiked steel morningstar mace overlay for maceman
  if (unit.type === 'maceman') {
    const swing =
      unit.state === 'attacking'
        ? Math.sin(pose.attackProgress * Math.PI) * 0.95 - 0.35
        : Math.sin(t * 2.6) * 0.08 - 0.18;
    ctx.save();
    ctx.translate(drawW * 0.26, -drawH * 0.44);
    ctx.rotate(swing);
    // Dark oak haft
    ctx.strokeStyle = '#3b2615';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, -10);
    ctx.stroke();
    // Spiked steel morningstar head
    ctx.fillStyle = '#24282e';
    ctx.beginPath();
    ctx.arc(0, -11.5, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#bcc6d0';
    ctx.beginPath();
    ctx.arc(-0.4, -12, 2.5, 0, Math.PI * 2);
    ctx.fill();
    // Sharp steel spikes
    ctx.strokeStyle = '#e8f0f8';
    ctx.lineWidth = 1.1;
    for (let a = 0; a < 6; a++) {
      const ang = (a * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * 2.5, -11.5 + Math.sin(ang) * 2.5);
      ctx.lineTo(Math.cos(ang) * 5.2, -11.5 + Math.sin(ang) * 5.2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // 4. Crisp miniature HP bar above damaged or selected units
  if (unit.hp < unit.maxHp || unit.selected) {
    const barW = isSiege ? 32 : isLord ? 24 : 20;
    const barY = baseY - drawH - 5;
    drawHealthBar(ctx, ux, barY, unit.hp, unit.maxHp, barW);
  }
}

/**
 * Renders a crisp Stronghold (2001)-style 8-directional animated military unit
 * (Lord, Archer, Spearman, Swordsman, Battering Ram, Catapult — Player or Enemy)
 * with elevation lift onto wall/tower battlements, selection ring, animated combat, and HP bar.
 * Uses transparent RGBA medieval artwork when loaded, falling back to procedural rendering.
 */
export function drawUnit(
  ctx: CanvasRenderingContext2D,
  unit: Readonly<Unit>,
  screenX: number,
  screenY: number,
  visualWallHeight?: number,
): void {
  if (unit.state === 'dead' || unit.hp <= 0) {
    return;
  }

  const pose = getUnitPose(unit);
  const effectiveHeight =
    visualWallHeight !== undefined && Number.isFinite(visualWallHeight)
      ? Math.max(0, visualWallHeight)
      : Math.max(0, unit.wallHeight);
  const wallLift = effectiveHeight * UNIT_WALL_ELEVATION_PX;
  const ux = Math.round(screenX);
  const uy = Math.round(screenY - wallLift);

  const spriteImg = getUnitImage(unit.type, unit.faction);
  if (spriteImg) {
    drawUnitSprite(ctx, unit, spriteImg, ux, uy, pose);
    return;
  }

  const palette = PALETTES[unit.faction][unit.type];

  // Dedicated 8-directional siege engine sprite renderers
  if (unit.type === 'battering_ram') {
    drawBatteringRam(ctx, unit, ux, uy, palette, pose);
    return;
  }
  if (unit.type === 'catapult') {
    drawCatapult(ctx, unit, ux, uy, palette, pose);
    return;
  }

  const isLord = unit.type === 'lord';
  const isSide = unit.direction === 'E' || unit.direction === 'W';

  // 1. Crisp selection ring underneath feet when selected
  if (unit.selected) {
    drawSelectionRing(ctx, ux, uy, isLord ? 12 : 10, isLord ? 6 : 5);
  }

  // 2. Grounded oval drop shadow (on grass or directly on top of stone parapet)
  ctx.fillStyle = 'rgba(14, 12, 9, 0.42)';
  ctx.beginPath();
  ctx.ellipse(ux, uy + 1, isLord ? 6.5 : 5.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(ux, uy + Math.round(pose.bobY));
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }

  // Slight combat lunge when striking in melee
  const lungeX =
    unit.state === 'attacking' && unit.type !== 'archer'
      ? Math.round(Math.sin(pose.attackProgress * Math.PI) * 2)
      : 0;

  // Flowing royal cape behind the Lord (drawn behind body when facing front)
  if (isLord && !pose.isFacingBack) {
    const flutter = Math.sin(unit.animTimer * 5.2) * 1.5;
    ctx.fillStyle = palette.capeShade;
    ctx.beginPath();
    ctx.moveTo(-4 + lungeX, -17);
    ctx.lineTo(-9 + flutter, -3);
    ctx.lineTo(1 + flutter * 0.5, -2);
    ctx.lineTo(3 + lungeX, -17);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = palette.cape;
    ctx.beginPath();
    ctx.moveTo(-3 + lungeX, -16);
    ctx.lineTo(-7 + flutter, -4);
    ctx.lineTo(-1 + flutter * 0.5, -3);
    ctx.lineTo(2 + lungeX, -16);
    ctx.closePath();
    ctx.fill();
  }

  // 3. Legs & armored greaves/boots
  const stride =
    unit.state === 'moving' ? Math.sin((pose.frame / 4) * Math.PI * 2) * 2.8 : 0;
  const legA = Math.round(stride);
  const legB = Math.round(-stride);

  // Articulated legs retain the stride phase, but taper into boots instead
  // of reading as rectangular columns at the default camera scale.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#302a23'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-1.5, -8); ctx.lineTo(-1.7 + legB * .4, -4.4);
  ctx.lineTo(-2 + legB, -1.5); ctx.stroke();
  ctx.strokeStyle = unit.type === 'swordsman' || isLord ? palette.armorDark : '#514231';
  ctx.beginPath(); ctx.moveTo(1.3, -8); ctx.lineTo(1.8 + legA * .4, -4.5);
  ctx.lineTo(2 + legA, -1.5); ctx.stroke();
  ctx.strokeStyle = palette.boots; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-2 + legB, -1.3); ctx.lineTo(-.4 + legB, -.6);
  ctx.moveTo(2 + legA, -1.3); ctx.lineTo(3.8 + legA, -.6); ctx.stroke();
  if (unit.type === 'swordsman' || isLord) {
    ctx.strokeStyle = palette.armorLight; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(1.7 + legA * .4, -6); ctx.lineTo(2 + legA * .8, -3); ctx.stroke();
  }

  // 4. Armored torso & heraldic surcoat
  const bodyW = isLord ? (isSide ? 8 : 10) : isSide ? 7 : 9;
  const bodyH = isLord ? 11 : 9;
  const bodyX = -Math.floor(bodyW / 2) + lungeX;
  const bodyTop = isLord ? -18 : -16;

  // Taper the chest and shoulders instead of drawing a rectangular block.
  ctx.fillStyle = '#29231c';
  ctx.beginPath();
  ctx.moveTo(bodyX + 1, bodyTop - 1);
  ctx.lineTo(bodyX + bodyW - 1, bodyTop - 1);
  ctx.lineTo(bodyX + bodyW + 1, bodyTop + 2);
  ctx.lineTo(bodyX + bodyW, bodyTop + bodyH + 1);
  ctx.lineTo(bodyX, bodyTop + bodyH + 1);
  ctx.lineTo(bodyX - 1, bodyTop + 2);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = unit.type === 'swordsman' || isLord ? palette.armorLight : palette.tunicLight;
  ctx.beginPath();
  ctx.moveTo(bodyX + 1, bodyTop);
  ctx.lineTo(bodyX + bodyW - 1, bodyTop);
  ctx.lineTo(bodyX + bodyW, bodyTop + 2);
  ctx.lineTo(bodyX + bodyW - 1, bodyTop + bodyH);
  ctx.lineTo(bodyX + 1, bodyTop + bodyH);
  ctx.lineTo(bodyX, bodyTop + 2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = unit.type === 'swordsman' || isLord ? palette.armorDark : palette.tunicDark;
  ctx.beginPath();
  ctx.moveTo(bodyX + bodyW / 2, bodyTop);
  ctx.lineTo(bodyX + bodyW - 1, bodyTop);
  ctx.lineTo(bodyX + bodyW, bodyTop + 2);
  ctx.lineTo(bodyX + bodyW - 1, bodyTop + bodyH);
  ctx.lineTo(bodyX + bodyW / 2, bodyTop + bodyH);
  ctx.closePath();
  ctx.fill();

  // Directional light and tiny plate/cloth seams establish form at RTS scale.
  ctx.fillStyle = 'rgba(255, 241, 202, 0.28)';
  ctx.fillRect(bodyX + 1, bodyTop + 1, Math.max(1, bodyW - 3), 1);
  ctx.fillRect(bodyX + 1, bodyTop + 2, 1, Math.max(1, bodyH - 4));
  ctx.fillStyle = 'rgba(14, 15, 17, 0.24)';
  ctx.fillRect(bodyX + bodyW - 2, bodyTop + 2, 1, bodyH - 3);

  // Heraldic surcoat chest tabard stripe
  if (!pose.isFacingBack) {
    ctx.fillStyle = palette.tunicLight;
    ctx.fillRect(bodyX + 2, bodyTop + 1, bodyW - 4, bodyH - 2);
    // Gold/crimson belt & trim
    ctx.fillStyle = palette.accent;
    ctx.fillRect(bodyX, bodyTop + bodyH - 3, bodyW, 1.5);
    ctx.fillStyle = 'rgba(22, 15, 10, 0.3)';
    ctx.fillRect(bodyX + 2, bodyTop + bodyH - 2, bodyW - 4, 1);
    ctx.fillStyle = '#e5cb83';
    ctx.fillRect(bodyX + Math.floor(bodyW / 2), bodyTop + bodyH - 3, 1, 1);
  } else if (isLord) {
    // Full crimson royal cape draped across the Lord's back when facing away
    const flutter = Math.sin(unit.animTimer * 5.2) * 1.4;
    ctx.fillStyle = palette.cape;
    ctx.fillRect(bodyX - 1, bodyTop, bodyW + 2, bodyH + 4);
    ctx.fillStyle = palette.accent;
    ctx.fillRect(bodyX, bodyTop + bodyH + 2 + Math.round(flutter * 0.3), bodyW, 1.5);
  }

  // Shoulder pauldrons on heavy melee troops
  if (isLord || unit.type === 'swordsman') {
    ctx.fillStyle = palette.armorLight;
    ctx.fillRect(bodyX - 2, bodyTop, 3, 3);
    ctx.fillRect(bodyX + bodyW - 1, bodyTop, 3, 3);
    ctx.fillStyle = 'rgba(255, 255, 235, 0.48)';
    ctx.fillRect(bodyX - 2, bodyTop, 2, 1);
    ctx.fillRect(bodyX + bodyW - 1, bodyTop, 2, 1);
    ctx.fillStyle = palette.armorDark;
    ctx.fillRect(bodyX - 2, bodyTop + 2, 3, 1);
    ctx.fillRect(bodyX + bodyW - 1, bodyTop + 2, 3, 1);
  }

  // Sleeves/arms angle out from the shoulders towards weapon grips.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = unit.type === 'swordsman' || isLord ? palette.armorDark : palette.tunicDark;
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(bodyX + .7, bodyTop + 2); ctx.lineTo(bodyX - 1.7, bodyTop + 5.3);
  ctx.lineTo(bodyX - 1.2, bodyTop + 7.2); ctx.stroke();
  ctx.strokeStyle = unit.type === 'swordsman' || isLord ? palette.armorLight : palette.tunicLight;
  ctx.beginPath(); ctx.moveTo(bodyX + bodyW - .5, bodyTop + 2); ctx.lineTo(bodyX + bodyW + 1.4, bodyTop + 4.6);
  ctx.lineTo(bodyX + bodyW + 2.5, bodyTop + 5.7); ctx.stroke();
  ctx.fillStyle = '#c9a37f'; ctx.beginPath();
  ctx.ellipse(bodyX + bodyW + 2.5, bodyTop + 5.7, .9, 1, 0, 0, Math.PI * 2); ctx.fill();

  // 5. Head, face & military headgear
  const headY = bodyTop - 3;
  const headX = lungeX;

  ctx.fillStyle = '#29231c';
  ctx.beginPath();
  ctx.ellipse(headX, headY - 1, 3.0, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = pose.isFacingBack ? '#3d2c1e' : '#dcb18c';
  ctx.beginPath();
  ctx.ellipse(headX, headY - 1, 2.4, 2.9, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!pose.isFacingBack && unit.type !== 'swordsman') {
    ctx.fillStyle = '#241b13';
    if (isSide) {
      ctx.fillRect(headX + 1, headY - 1, 1, 1);
    } else {
      ctx.fillRect(headX - 1, headY - 1, 1, 1);
      ctx.fillRect(headX + 1, headY - 1, 1, 1);
    }
  }

  ctx.save();
  ctx.translate(headX, 0);
  drawUnitHeadgear(ctx, unit, palette, headY, pose.isFacingBack);
  ctx.restore();

  // 6. Weapons & shields with attack animations
  if (unit.type === 'archer' || unit.type === 'crossbowman') {
    drawArcherEquipment(ctx, unit, pose.attackProgress, pose.isFacingBack);
  } else if (unit.type === 'spearman' || unit.type === 'pikeman') {
    drawSpearmanEquipment(ctx, unit, pose.attackProgress);
  } else {
    drawSwordsmanEquipment(ctx, unit, palette, pose.attackProgress, isLord);
  }

  ctx.restore();

  // 7. Miniature HP bar above damaged or selected units
  if (unit.hp < unit.maxHp || unit.selected) {
    const barY = uy - (isLord ? 31 : 27);
    drawHealthBar(ctx, ux, barY, unit.hp, unit.maxHp, isLord ? 22 : 18);
  }
}
