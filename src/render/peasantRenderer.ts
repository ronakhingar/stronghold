import type { Peasant, PeasantRole, ResourceType } from '../sim/types';
import { getPeasantPose, type PeasantPose } from './animation';
import {
  computeSpriteMotion,
  getPeasantImage,
  getPeasantSpriteHeight,
} from './characterArtwork';

interface RoleStyle {
  tunicLight: string;
  tunicDark: string;
  trousers: string;
  apron?: string;
  hatKind: 'none' | 'cap' | 'headband' | 'straw' | 'miller_cap' | 'toque';
  hatColor: string;
  hairColor: string;
}

const ROLE_STYLES: Record<PeasantRole, RoleStyle> = {
  idle: {
    tunicLight: '#8e7c63',
    tunicDark: '#6b5c47',
    trousers: '#4b3d2d',
    hatKind: 'none',
    hatColor: '#5c4b37',
    hairColor: '#4c3824',
  },
  woodcutter: {
    tunicLight: '#496b38',
    tunicDark: '#334d27',
    trousers: '#423526',
    hatKind: 'cap',
    hatColor: '#3a4a2b',
    hairColor: '#543c24',
  },
  mason: {
    tunicLight: '#657280',
    tunicDark: '#47525e',
    trousers: '#3a3936',
    apron: '#7a6348',
    hatKind: 'headband',
    hatColor: '#8d7a5f',
    hairColor: '#3b2e22',
  },
  orchard_farmer: {
    tunicLight: '#6f8038',
    tunicDark: '#515e27',
    trousers: '#4a3d2a',
    hatKind: 'straw',
    hatColor: '#cfa957',
    hairColor: '#5e4326',
  },
  wheat_farmer: {
    tunicLight: '#a6823a',
    tunicDark: '#7c5e27',
    trousers: '#4f3e29',
    hatKind: 'straw',
    hatColor: '#d9b55c',
    hairColor: '#664a28',
  },
  miller: {
    tunicLight: '#ddd7c7',
    tunicDark: '#b8b09d',
    trousers: '#5b5245',
    apron: '#8a6c49',
    hatKind: 'miller_cap',
    hatColor: '#e9e4d7',
    hairColor: '#6b5a46',
  },
  baker: {
    tunicLight: '#9c4334',
    tunicDark: '#722e23',
    trousers: '#423328',
    apron: '#ebe4d5',
    hatKind: 'toque',
    hatColor: '#f5f0e4',
    hairColor: '#4a3525',
  },
  fletcher: {
    tunicLight: '#3f703c',
    tunicDark: '#2b4f29',
    trousers: '#443626',
    hatKind: 'cap',
    hatColor: '#5a4326',
    hairColor: '#4e3822',
  },
  poleturner: {
    tunicLight: '#7b6b3b',
    tunicDark: '#594d29',
    trousers: '#423526',
    apron: '#a88454',
    hatKind: 'headband',
    hatColor: '#96764b',
    hairColor: '#523b24',
  },
  blacksmith: {
    tunicLight: '#54514e',
    tunicDark: '#383634',
    trousers: '#2b2826',
    apron: '#2d2622',
    hatKind: 'headband',
    hatColor: '#8d362a',
    hairColor: '#2d2219',
  },
  hunter: {
    tunicLight: '#365e33',
    tunicDark: '#234021',
    trousers: '#3d3022',
    hatKind: 'cap',
    hatColor: '#2d4d2a',
    hairColor: '#48331e',
  },
};

function drawCargo(
  ctx: CanvasRenderingContext2D,
  resource: ResourceType,
  isFacingBack: boolean,
): void {
  // Drawn in local peasant coordinate space (already horizontally oriented via flipX,
  // +X = facing forward/right, origin = ground feet).
  const fx = isFacingBack ? 1 : 4;
  const fy = -11;

  switch (resource) {
    case 'wood': {
      // Cut timber log carried diagonally across the shoulder
      ctx.save();
      ctx.translate(1, -13);
      ctx.rotate(-0.32);
      ctx.fillStyle = '#6c4b2a';
      ctx.strokeStyle = '#24180d';
      ctx.lineWidth = 1;
      ctx.fillRect(-7, -2, 14, 4);
      ctx.strokeRect(-7, -2, 14, 4);
      // Pale cut end-grain
      ctx.fillStyle = '#d3b280';
      ctx.fillRect(5, -1, 2, 2);
      ctx.restore();
      break;
    }

    case 'stone': {
      // Heavy cut grey limestone block carried in front arms
      ctx.fillStyle = '#a39e93';
      ctx.strokeStyle = '#2c2924';
      ctx.lineWidth = 1;
      ctx.fillRect(fx - 3, fy - 2, 7, 6);
      ctx.strokeRect(fx - 3, fy - 2, 7, 6);
      ctx.fillStyle = '#c1bcb1';
      ctx.fillRect(fx - 2, fy - 1, 4, 2);
      break;
    }

    case 'apples': {
      // Wooden basket brimming with crimson apples
      ctx.fillStyle = '#8b6438';
      ctx.strokeStyle = '#2b1e10';
      ctx.lineWidth = 1;
      ctx.fillRect(fx - 3, fy, 7, 5);
      ctx.strokeRect(fx - 3, fy, 7, 5);
      // Bright red apples piled on top
      ctx.fillStyle = '#d12f27';
      ctx.fillRect(fx - 2, fy - 2, 3, 3);
      ctx.fillRect(fx + 1, fy - 2, 3, 3);
      ctx.fillRect(fx - 1, fy - 3, 3, 2);
      ctx.fillStyle = '#f57161';
      ctx.fillRect(fx - 1, fy - 2, 1, 1);
      ctx.fillRect(fx + 2, fy - 2, 1, 1);
      break;
    }

    case 'wheat': {
      // Tied golden wheat sheaf cradled in arms / shoulder
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(-0.22);
      ctx.fillStyle = '#d8b042';
      ctx.strokeStyle = '#4e3b14';
      ctx.lineWidth = 1;
      ctx.fillRect(-5, -2, 11, 5);
      ctx.strokeRect(-5, -2, 11, 5);
      ctx.fillStyle = '#f2d36b';
      ctx.fillRect(-4, -1, 3, 3);
      // Center twine band
      ctx.fillStyle = '#6c4926';
      ctx.fillRect(0, -2, 2, 5);
      ctx.restore();
      break;
    }

    case 'flour': {
      // Plump off-white flour sack slung over shoulder/arms
      ctx.fillStyle = '#e7e0cf';
      ctx.strokeStyle = '#4b4336';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(fx, fy - 1, 4.5, 4, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#7b5835';
      ctx.fillRect(fx - 1, fy - 5, 3, 1);
      break;
    }

    case 'bread': {
      // Wooden baker's tray piled with golden loaves of bread
      ctx.fillStyle = '#6e4e2d';
      ctx.fillRect(fx - 4, fy + 2, 9, 2);
      ctx.fillStyle = '#d8963e';
      ctx.strokeStyle = '#452b12';
      ctx.lineWidth = 0.8;
      ctx.fillRect(fx - 3, fy - 1, 4, 3);
      ctx.strokeRect(fx - 3, fy - 1, 4, 3);
      ctx.fillRect(fx + 1, fy - 1, 4, 3);
      ctx.strokeRect(fx + 1, fy - 1, 4, 3);
      ctx.fillStyle = '#f4c56e';
      ctx.fillRect(fx - 2, fy - 1, 2, 1);
      ctx.fillRect(fx + 2, fy - 1, 2, 1);
      break;
    }

    case 'meat': {
      // Rich smoked venison / meat haunch wrapped in twine
      ctx.save();
      ctx.translate(fx, fy - 1);
      ctx.rotate(-0.25);
      ctx.fillStyle = '#8b2e24';
      ctx.strokeStyle = '#2d1410';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(-0.5, 0, 5, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#b84a39';
      ctx.fillRect(-3, -2, 4, 1.5);
      // Exposed pale bone shank
      ctx.fillStyle = '#e8dec8';
      ctx.fillRect(4, -1, 3, 2);
      // Twine tie
      ctx.fillStyle = '#c8aa74';
      ctx.fillRect(-1, -3, 1.2, 6);
      ctx.restore();
      break;
    }

    case 'bows': {
      // Curved yew war bow with taut bowstring carried upright
      ctx.save();
      ctx.translate(fx + 1, fy - 2);
      ctx.strokeStyle = '#2a1a0d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(-2, 0, 6.5, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#be8240';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-2, 0, 6.5, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.strokeStyle = '#ece3cc';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-1, -6.5);
      ctx.lineTo(-1, 6.5);
      ctx.stroke();
      ctx.restore();
      break;
    }

    case 'spears': {
      // Long ash spear shaft with gleaming steel point carried angled across shoulder
      ctx.save();
      ctx.translate(fx, fy - 1);
      ctx.rotate(-0.42);
      ctx.strokeStyle = '#2c1e10';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-9, 3);
      ctx.lineTo(8, -5);
      ctx.stroke();
      ctx.strokeStyle = '#b18850';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-9, 3);
      ctx.lineTo(8, -5);
      ctx.stroke();
      // Gleaming steel spearhead
      ctx.fillStyle = '#d8e1e8';
      ctx.fillRect(7, -7, 4, 3);
      ctx.restore();
      break;
    }

    case 'swords': {
      // Forged steel broadsword with golden crossguard carried in front
      ctx.save();
      ctx.translate(fx + 1, fy);
      ctx.rotate(-0.3);
      ctx.strokeStyle = '#202429';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, -8);
      ctx.stroke();
      ctx.strokeStyle = '#dde5ec';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.lineTo(0, -8);
      ctx.stroke();
      // Brass crossguard & pommel
      ctx.fillStyle = '#e0bc48';
      ctx.fillRect(-3, 1, 6, 2);
      ctx.fillStyle = '#5a3a1e';
      ctx.fillRect(-1, 3, 2, 3);
      ctx.restore();
      break;
    }

    default: {
      // Gold pouch fallback
      ctx.fillStyle = '#e0b93f';
      ctx.beginPath();
      ctx.arc(fx, fy, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }
}

function drawWorkingTool(
  ctx: CanvasRenderingContext2D,
  role: PeasantRole,
  swingAngle: number,
): void {
  ctx.save();
  // Pivot from peasant's forward shoulder/hand
  ctx.translate(3, -12);
  ctx.rotate(swingAngle - 0.35);

  if (role === 'woodcutter') {
    // Timber handle + steel felling axe head
    ctx.strokeStyle = '#73512e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -10);
    ctx.stroke();

    ctx.fillStyle = '#b4bcc2';
    ctx.strokeStyle = '#25282b';
    ctx.lineWidth = 0.8;
    ctx.fillRect(0, -11, 5, 4);
    ctx.strokeRect(0, -11, 5, 4);
  } else if (role === 'mason') {
    // Pickaxe handle + curved steel pick head
    ctx.strokeStyle = '#73512e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -10);
    ctx.stroke();

    ctx.strokeStyle = '#aeb6bd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-4, -9);
    ctx.lineTo(0, -10.5);
    ctx.lineTo(5, -8.5);
    ctx.stroke();
  } else if (role === 'wheat_farmer') {
    // Curved iron harvest scythe / sickle
    ctx.strokeStyle = '#7d5a34';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 3);
    ctx.lineTo(1, -10);
    ctx.stroke();

    ctx.strokeStyle = '#c5ccd1';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(4, -8, 4.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else if (role === 'baker') {
    // Wooden baker's peel paddle
    ctx.strokeStyle = '#8b653c';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -9);
    ctx.stroke();
    ctx.fillStyle = '#a87d4e';
    ctx.fillRect(-2.5, -12, 5, 4);
  } else if (role === 'blacksmith') {
    // Heavy blacksmith iron forging hammer
    ctx.strokeStyle = '#6c4b2a';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.lineTo(0, -9);
    ctx.stroke();
    ctx.fillStyle = '#5d6369';
    ctx.strokeStyle = '#1e2022';
    ctx.lineWidth = 0.8;
    ctx.fillRect(-3, -12, 7, 4);
    ctx.strokeRect(-3, -12, 7, 4);
  } else if (role === 'fletcher' || role === 'poleturner') {
    // Woodcarver's drawknife / plane blade
    ctx.strokeStyle = '#75532f';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(1, -6);
    ctx.stroke();
    ctx.fillStyle = '#cfd7de';
    ctx.fillRect(0, -10, 3, 5);
  } else {
    // Pruning / grinding hand stick
    ctx.strokeStyle = '#7a5934';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 1);
    ctx.lineTo(3, -8);
    ctx.stroke();
  }

  ctx.restore();
}

function drawHeadgear(
  ctx: CanvasRenderingContext2D,
  style: RoleStyle,
  headY: number,
  isFacingBack: boolean,
): void {
  switch (style.hatKind) {
    case 'none': {
      // Hair crown
      ctx.fillStyle = style.hairColor;
      ctx.fillRect(-3, headY - 3, 6, isFacingBack ? 5 : 2);
      break;
    }
    case 'cap': {
      ctx.fillStyle = style.hatColor;
      ctx.fillRect(-3, headY - 4, 6, 3);
      ctx.fillRect(-4, headY - 2, 8, 1);
      break;
    }
    case 'headband': {
      ctx.fillStyle = style.hairColor;
      ctx.fillRect(-3, headY - 3, 6, isFacingBack ? 4 : 2);
      ctx.fillStyle = style.hatColor;
      ctx.fillRect(-3, headY - 2, 6, 1.5);
      break;
    }
    case 'straw': {
      // Wide woven medieval straw farm hat
      ctx.fillStyle = '#a88336';
      ctx.fillRect(-6, headY - 2, 12, 2);
      ctx.fillStyle = style.hatColor;
      ctx.fillRect(-5, headY - 3, 10, 2);
      ctx.fillRect(-3, headY - 5, 6, 2);
      break;
    }
    case 'miller_cap': {
      ctx.fillStyle = style.hatColor;
      ctx.fillRect(-3, headY - 4, 6, 3);
      ctx.fillStyle = '#c4bba7';
      ctx.fillRect(-3, headY - 2, 6, 1);
      break;
    }
    case 'toque': {
      // Tall puffy white medieval baker's hat
      ctx.fillStyle = style.hatColor;
      ctx.fillRect(-3, headY - 5, 6, 3);
      ctx.fillRect(-4, headY - 7, 8, 3);
      ctx.fillStyle = '#d8d0be';
      ctx.fillRect(-3, headY - 3, 6, 1);
      break;
    }
  }
}

function drawSpriteCargo(
  ctx: CanvasRenderingContext2D,
  resource: ResourceType,
  isFacingBack: boolean,
): void {
  ctx.save();
  // Tucked cleanly beside chest/shoulder of the 33px medieval sprite
  ctx.translate(isFacingBack ? 1 : 3.5, -5.5);
  ctx.scale(1.15, 1.15);
  drawCargo(ctx, resource, isFacingBack);
  ctx.restore();
}

let peasantWalkCanvas: HTMLCanvasElement | null = null;

function composePeasantWalkCanvas(
  img: HTMLImageElement,
  drawW: number,
  drawH: number,
  t: number,
): { canvas: HTMLCanvasElement; padX: number; padY: number } | null {
  if (typeof document === 'undefined') {
    return null;
  }
  if (!peasantWalkCanvas) {
    peasantWalkCanvas = document.createElement('canvas');
  }
  const padX = 10;
  const padY = 8;
  const cw = Math.ceil(drawW + padX * 2);
  const ch = Math.ceil(drawH + padY * 2);
  if (peasantWalkCanvas.width !== cw) peasantWalkCanvas.width = cw;
  if (peasantWalkCanvas.height !== ch) peasantWalkCanvas.height = ch;

  const sctx = peasantWalkCanvas.getContext('2d');
  if (!sctx) return null;

  sctx.clearRect(0, 0, cw, ch);
  sctx.imageSmoothingEnabled = true;
  sctx.imageSmoothingQuality = 'high';

  const natW = img.naturalWidth > 0 ? img.naturalWidth : 32;
  const natH = img.naturalHeight > 0 ? img.naturalHeight : 64;
  const stride = Math.sin(t * 10);
  const footX = cw * 0.5;
  const footY = ch - padY;

  // 1. Lower body (legs/boots) in bottom ~34% clip band with alternating scissor-stride & knee lift
  const lowerSrcY = natH * 0.66;
  const lowerSrcH = natH * 0.34;
  const lowerDestY = footY - drawH * 0.34;
  const lowerDestH = drawH * 0.34;
  const halfSrcW = natW * 0.54;
  const halfDestW = drawW * 0.54;
  const leftLift = -Math.max(0, stride) * 1.1;
  const rightLift = -Math.max(0, -stride) * 1.1;

  sctx.drawImage(
    img,
    0,
    lowerSrcY,
    halfSrcW,
    lowerSrcH,
    footX - drawW * 0.5 + stride * 1.45,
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
    footX - drawW * 0.04 - stride * 1.45,
    lowerDestY + rightLift,
    halfDestW,
    lowerDestH,
  );

  // 2. Upper body (torso/head) in upper ~70% clip band (beltline overlap)
  // with double-beat walk bob, subtle shoulder counter-sway & forward lean
  const doubleBobY = -Math.abs(stride) * 1.65;
  const upperTilt = 0.055 + stride * 0.045;
  sctx.save();
  sctx.translate(footX, footY + doubleBobY - drawH * 0.32);
  sctx.rotate(upperTilt);
  sctx.translate(0, drawH * 0.32);
  sctx.drawImage(img, 0, 0, natW, natH * 0.7, -drawW * 0.5, -drawH, drawW, drawH * 0.7);
  sctx.restore();

  return { canvas: peasantWalkCanvas, padX, padY };
}

function drawPeasantSprite(
  ctx: CanvasRenderingContext2D,
  peasant: Readonly<Peasant>,
  img: HTMLImageElement,
  px: number,
  py: number,
  pose: PeasantPose,
): void {
  const isIdle = peasant.state === 'idle_campfire';
  const isMoving =
    peasant.state === 'walking_to_work' ||
    peasant.state === 'walking_to_resource' ||
    peasant.state === 'fetching_input' ||
    peasant.state === 'hauling_to_storage' ||
    peasant.state === 'returning_to_campfire';
  const t = Number.isFinite(peasant.animTimer) ? peasant.animTimer : 0;
  const motion = computeSpriteMotion(peasant.state, t, 0, false);
  const stride = isMoving ? Math.sin(t * 10) : 0;

  // Soft grounded ambient-occlusion drop shadow beneath feet (subtle stride shift when walking)
  ctx.fillStyle = 'rgba(15, 12, 8, 0.42)';
  ctx.beginPath();
  ctx.ellipse(px + stride * 0.85, py + 2, isIdle ? 8.5 : 7.5, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawH = getPeasantSpriteHeight(peasant.role);
  const natW = img.naturalWidth > 0 ? img.naturalWidth : 32;
  const natH = img.naturalHeight > 0 ? img.naturalHeight : 64;
  const aspect = natH > 0 ? natW / natH : 0.5;
  const drawW = drawH * aspect;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const walkFrame = isMoving ? composePeasantWalkCanvas(img, drawW, drawH, t) : null;
  const idleBreathScaleY = isIdle ? 1 + Math.sin(t * 2.2) * 0.015 : motion.scaleY;

  if (walkFrame) {
    ctx.translate(px, py + 2);
  } else {
    ctx.translate(px, py + 2 + motion.bobY);
  }
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }
  if (!walkFrame) {
    if (motion.lungeX !== 0) {
      ctx.translate(motion.lungeX, 0);
    }
    if (motion.tiltRad !== 0) {
      ctx.rotate(motion.tiltRad);
    }
    if (idleBreathScaleY !== 1) {
      ctx.scale(1, idleBreathScaleY);
    }
  }

  // Back-mounted cargo rendered behind sprite when walking North
  if (peasant.carrying && pose.isFacingBack) {
    drawSpriteCargo(ctx, peasant.carrying, true);
  }

  const drawTarget: CanvasImageSource = walkFrame ? walkFrame.canvas : img;
  const destX = walkFrame ? -walkFrame.canvas.width * 0.5 : -drawW * 0.5;
  const destY = walkFrame ? -walkFrame.canvas.height + walkFrame.padY : -drawH;
  const destW = walkFrame ? walkFrame.canvas.width : drawW;
  const destH = walkFrame ? walkFrame.canvas.height : drawH;

  // Subtle back-facing cooling/dimming cue when walking away from camera (N/NE/NW)
  if (pose.isFacingBack && 'filter' in ctx) {
    ctx.save();
    ctx.filter = 'brightness(0.84) saturate(0.88)';
    ctx.drawImage(drawTarget, destX, destY, destW, destH);
    ctx.restore();
  } else {
    ctx.drawImage(drawTarget, destX, destY, destW, destH);
  }

  // Front-carried medieval cargo parcel tucked neatly beside character
  if (peasant.carrying && !pose.isFacingBack) {
    drawSpriteCargo(ctx, peasant.carrying, false);
  }

  ctx.restore();
}

/**
 * Renders a crisp Stronghold (2001)-style 8-directional animated medieval peasant
 * with role-specific outfits, headgear, tool swings, campfire pose, and visible cargo.
 * Uses transparent RGBA medieval artwork when loaded, falling back to procedural rendering.
 */
export function drawPeasant(
  ctx: CanvasRenderingContext2D,
  peasant: Readonly<Peasant>,
  screenX: number,
  screenY: number,
): void {
  const pose = getPeasantPose(peasant);
  const px = Math.round(screenX);
  const py = Math.round(screenY);

  const spriteImg = getPeasantImage(peasant.role);
  if (spriteImg) {
    drawPeasantSprite(ctx, peasant, spriteImg, px, py, pose);
    return;
  }

  const style = ROLE_STYLES[peasant.role];
  const isIdle = peasant.state === 'idle_campfire';
  const isWorking = peasant.state === 'working';
  const isSide = peasant.direction === 'E' || peasant.direction === 'W';

  // Soft grounded oval drop shadow
  ctx.fillStyle = 'rgba(16, 14, 10, 0.38)';
  ctx.beginPath();
  ctx.ellipse(px, py + 1, isIdle ? 5.5 : 5, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(px, py + Math.round(pose.bobY) + (isIdle ? 2 : 0));
  if (pose.flipX) {
    ctx.scale(-1, 1);
  }

  // Slight torso lean when swinging a tool or walking briskly
  const leanX = isWorking ? Math.round(pose.swingAngle * 1.4) : 0;

  // Back-mounted cargo drawn behind body when facing away from camera
  if (peasant.carrying && pose.isFacingBack) {
    drawCargo(ctx, peasant.carrying, true);
  }

  // Draw articulated, tapered limbs behind the tunic.  Their neutral ground
  // point stays fixed so walking and tools remain aligned with the sim.
  const stride = isIdle || isWorking ? 0 : Math.sin((pose.frame / 4) * Math.PI * 2) * 2.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#352a1e';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  if (isIdle) {
    ctx.moveTo(-1.5, -8); ctx.lineTo(-3.5, -4); ctx.lineTo(-1.5, -1.8);
  } else {
    ctx.moveTo(-1.4, -8); ctx.lineTo(-1.6 - stride * .35, -4.7); ctx.lineTo(-2 - stride, -1.5);
  }
  ctx.stroke();
  ctx.strokeStyle = style.trousers;
  ctx.beginPath();
  if (isIdle) {
    ctx.moveTo(1.3, -8); ctx.lineTo(3.5, -4.3); ctx.lineTo(4.5, -1.5);
  } else {
    ctx.moveTo(1.3, -8); ctx.lineTo(1.8 + stride * .35, -4.6); ctx.lineTo(2 + stride, -1.4);
  }
  ctx.stroke();
  ctx.strokeStyle = '#282016';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-2 - (isIdle ? 0 : stride), -1.4); ctx.lineTo(-.4 - (isIdle ? 0 : stride), -.6);
  ctx.moveTo(isIdle ? 3.4 : 1.7 + stride, -1.4); ctx.lineTo(isIdle ? 5.5 : 3.6 + stride, -.6);
  ctx.stroke();

  const bodyW = isSide ? 5.2 : 6.8;
  const bodyX = -bodyW / 2 + leanX;
  const bodyTop = isIdle ? -14 : -15;

  // Tapered shoulders, waist and hem replace the rectangular silhouette.
  ctx.fillStyle = '#30271c';
  ctx.beginPath();
  ctx.moveTo(bodyX + 1, bodyTop - .5); ctx.lineTo(bodyX + bodyW - 1, bodyTop - .5);
  ctx.lineTo(bodyX + bodyW + 1, bodyTop + 2); ctx.lineTo(bodyX + bodyW + .7, bodyTop + 8.5);
  ctx.lineTo(bodyX - .7, bodyTop + 8.5); ctx.lineTo(bodyX - 1, bodyTop + 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = style.tunicLight;
  ctx.beginPath();
  ctx.moveTo(bodyX + 1, bodyTop); ctx.lineTo(bodyX + bodyW - 1, bodyTop);
  ctx.lineTo(bodyX + bodyW, bodyTop + 2); ctx.lineTo(bodyX + bodyW - .3, bodyTop + 7.6);
  ctx.lineTo(bodyX + .3, bodyTop + 7.6); ctx.lineTo(bodyX, bodyTop + 2);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = style.tunicDark;
  ctx.beginPath();
  ctx.moveTo(bodyX + bodyW * .6, bodyTop); ctx.lineTo(bodyX + bodyW - 1, bodyTop);
  ctx.lineTo(bodyX + bodyW, bodyTop + 2); ctx.lineTo(bodyX + bodyW - .3, bodyTop + 7.6);
  ctx.lineTo(bodyX + bodyW * .6, bodyTop + 7.6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(232, 205, 161, .28)'; ctx.lineWidth = .7;
  ctx.beginPath(); ctx.moveTo(bodyX + 1.3, bodyTop + 1.4); ctx.lineTo(bodyX + 1.1, bodyTop + 6);
  ctx.moveTo(bodyX + bodyW * .45, bodyTop + 5); ctx.lineTo(bodyX + bodyW * .36, bodyTop + 7.3); ctx.stroke();
  if (style.apron && !pose.isFacingBack) {
    ctx.fillStyle = style.apron;
    ctx.beginPath(); ctx.moveTo(bodyX + 1.4, bodyTop + 3); ctx.lineTo(bodyX + bodyW - 1.2, bodyTop + 3);
    ctx.lineTo(bodyX + bodyW - .8, bodyTop + 7.7); ctx.lineTo(bodyX + 1, bodyTop + 7.7); ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(bodyX + .4, bodyTop + 5.1); ctx.lineTo(bodyX + bodyW - .4, bodyTop + 5.1); ctx.stroke();
  ctx.fillStyle = '#ba9b65'; ctx.fillRect(bodyX + bodyW / 2, bodyTop + 4.7, .8, .8);

  // Arms consist of a sleeve and a small bare hand instead of square blocks.
  const swing = isIdle ? 0 : pose.swingAngle * 2.2;
  ctx.strokeStyle = style.tunicDark; ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(bodyX + .3, bodyTop + 1.7); ctx.lineTo(bodyX - 1, bodyTop + 5 - swing);
  ctx.stroke();
  ctx.strokeStyle = style.tunicLight;
  ctx.beginPath();
  ctx.moveTo(bodyX + bodyW - .2, bodyTop + 1.7);
  if (isIdle || peasant.carrying) ctx.lineTo(bodyX + bodyW + 2.6, bodyTop + 3.8);
  else ctx.lineTo(bodyX + bodyW + 1, bodyTop + 5 + swing);
  ctx.stroke();
  ctx.fillStyle = '#d6ab87'; ctx.beginPath();
  ctx.ellipse(bodyX + bodyW + (isIdle || peasant.carrying ? 2.7 : 1), bodyTop + (isIdle || peasant.carrying ? 3.8 : 5 + swing), 1, 1, 0, 0, Math.PI * 2); ctx.fill();

  // Heads are smaller and oval, with subdued facial shading rather than a
  // large outlined square. Headgear remains role- and direction-specific.
  const headY = bodyTop - 2.7;
  const headX = leanX;
  ctx.fillStyle = '#4b3626'; ctx.beginPath();
  ctx.ellipse(headX, headY - .5, 2.8, 3.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pose.isFacingBack ? style.hairColor : '#d8ac88'; ctx.beginPath();
  ctx.ellipse(headX, headY - .4, 2.3, 2.8, 0, 0, Math.PI * 2); ctx.fill();
  if (!pose.isFacingBack) {
    ctx.fillStyle = 'rgba(98, 61, 43, .45)';
    ctx.fillRect(headX + .8, headY - .4, .7, .7);
    if (!isSide) ctx.fillRect(headX - 1.1, headY - .4, .7, .7);
  }
  ctx.save(); ctx.translate(headX, 0); drawHeadgear(ctx, style, headY, pose.isFacingBack); ctx.restore();

  // 5. Working tool animation (axe / pickaxe / scythe / peel)
  if (isWorking) {
    drawWorkingTool(ctx, peasant.role, pose.swingAngle);
  }

  // 6. Front-carried visible cargo
  if (peasant.carrying && !pose.isFacingBack) {
    drawCargo(ctx, peasant.carrying, false);
  }

  ctx.restore();
}
