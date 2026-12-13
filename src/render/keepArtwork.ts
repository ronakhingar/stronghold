import type { SpriteEntry } from './sprites';

/** Replace the procedural keep once the optional, bundled artwork is ready. */
export function loadKeepArtwork(sprite: SpriteEntry, url: string): void {
  loadArtwork(sprite, url, [420, 0, 934, 887, 19.5, 0, 185, 176]);
}

/** Use the same sprite footprint for the optional barracks artwork. */
export function loadBarracksArtwork(sprite: SpriteEntry, url: string): void {
  loadArtwork(sprite, url, [340, 0, 1090, 887, 16, 20, 192, 156]);
}

/** Mirror the granary so its loading porch faces the live goods overlay. */
export function loadGranaryArtwork(sprite: SpriteEntry, url: string): void {
  if (typeof Image === 'undefined') return;
  const image = new Image();
  image.onload = () => {
    const ctx = sprite.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, sprite.canvas.width, sprite.canvas.height);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.translate(sprite.canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(image, 330, 0, 1060, 887, 18, 21, 124, 112);
    ctx.restore();
  };
  image.src = url;
}

/**
 * Replace a procedural building sprite once its optional bundled 3D artwork PNG loads.
 * Scales proportionally inside `(destX, destY, destW, destH)` and anchors bottom-center
 * so the structure sits flush on its isometric tile footprint.
 */
export function loadSpriteArtwork(
  sprite: SpriteEntry,
  url: string,
  destW: number,
  destH: number,
  destX?: number,
  destY?: number,
): void {
  if (typeof Image === 'undefined') return;
  const image = new Image();
  image.onload = () => {
    const ctx = sprite.canvas.getContext('2d');
    if (!ctx) return;
    const natW = image.naturalWidth || image.width || destW;
    const natH = image.naturalHeight || image.height || destH;
    const scale = Math.min(destW / natW, destH / natH);
    const drawW = natW * scale;
    const drawH = natH * scale;
    const boxX = destX ?? sprite.anchorX - destW / 2;
    const boxY = destY ?? 0;
    const drawX = boxX + (destW - drawW) / 2;
    const drawY = boxY + (destH - drawH);

    ctx.clearRect(0, 0, sprite.canvas.width, sprite.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, drawX, drawY, drawW, drawH);
    ctx.imageSmoothingEnabled = false;
  };
  // On error the already-drawn procedural sprite remains available.
  image.src = url;
}

function loadArtwork(sprite: SpriteEntry, url: string, bounds: [number, number, number, number, number, number, number, number]): void {
  if (typeof Image === 'undefined') return;
  const image = new Image();
  image.onload = () => {
    const ctx = sprite.canvas.getContext('2d');
    if (!ctx) return;
    // Crop the transparent side margins. The destination's bottom diamond
    // remains aligned with the existing 3×3 footprint and sprite anchor.
    ctx.clearRect(0, 0, sprite.canvas.width, sprite.canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(image, ...bounds);
    ctx.imageSmoothingEnabled = false;
  };
  // On error the already-drawn procedural sprite remains available.
  image.src = url;
}
