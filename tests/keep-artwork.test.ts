import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBarracksArtwork, loadGranaryArtwork, loadKeepArtwork } from '../src/render/keepArtwork';
import type { SpriteEntry } from '../src/render/sprites';

afterEach(() => vi.unstubAllGlobals());

describe('optional keep artwork', () => {
  it('mirrors the granary on load while preserving its anchor and fallback', () => {
    const ctx = { clearRect: vi.fn(), drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), imageSmoothingEnabled: false };
    const sprite = { canvas: { width: 160, height: 150, getContext: () => ctx }, anchorX: 80, anchorY: 108 } as unknown as SpriteEntry;
    let pending: FakeImage;
    class FakeImage { onload: (() => void) | null = null; src = ''; constructor() { pending = this; } }
    vi.stubGlobal('Image', FakeImage);
    loadGranaryArtwork(sprite, '/granary.png');
    expect(ctx.clearRect).not.toHaveBeenCalled();
    pending!.onload!();
    expect(ctx.translate).toHaveBeenCalledWith(160, 0);
    expect(ctx.scale).toHaveBeenCalledWith(-1, 1);
    expect(ctx.drawImage).toHaveBeenCalledWith(pending!, 330, 0, 1060, 887, 18, 21, 124, 112);
    expect([sprite.anchorX, sprite.anchorY]).toEqual([80, 108]);
  });
  it('retains the fallback until an image has loaded, then updates the same anchored sprite', () => {
    const ctx = { clearRect: vi.fn(), drawImage: vi.fn(), imageSmoothingEnabled: false };
    const sprite = {
      canvas: { width: 224, height: 186, getContext: () => ctx },
      anchorX: 112,
      anchorY: 128,
    } as unknown as SpriteEntry;
    let pending: FakeImage;
    class FakeImage {
      onload: (() => void) | null = null;
      src = '';
      constructor() { pending = this; }
    }
    vi.stubGlobal('Image', FakeImage);
    loadKeepArtwork(sprite, '/assets/keep.png');
    expect(pending!.src).toBe('/assets/keep.png');
    expect(ctx.clearRect).not.toHaveBeenCalled();
    pending!.onload!();
    expect(ctx.clearRect).toHaveBeenCalledOnce();
    expect(ctx.drawImage).toHaveBeenCalledWith(pending!, 420, 0, 934, 887, 19.5, 0, 185, 176);
    expect(sprite.anchorX).toBe(112);
    expect(sprite.anchorY).toBe(128);
  });

  it('keeps the procedural sprite when no browser Image API exists', () => {
    vi.stubGlobal('Image', undefined);
    const getContext = vi.fn();
    loadKeepArtwork({ canvas: { getContext }, anchorX: 112, anchorY: 128 } as unknown as SpriteEntry, 'missing.png');
    expect(getContext).not.toHaveBeenCalled();
  });

  it('uses the existing barracks canvas and leaves the fallback untouched when loading fails', () => {
    const ctx = { clearRect: vi.fn(), drawImage: vi.fn(), imageSmoothingEnabled: false };
    const sprite = { canvas: { width: 224, height: 186, getContext: () => ctx }, anchorX: 112, anchorY: 128 } as unknown as SpriteEntry;
    let pending: FakeImage;
    class FakeImage {
      onload: (() => void) | null = null;
      src = '';
      constructor() { pending = this; }
    }
    vi.stubGlobal('Image', FakeImage);
    loadBarracksArtwork(sprite, '/assets/barracks.png');
    expect(pending!.src).toBe('/assets/barracks.png');
    expect(ctx.clearRect).not.toHaveBeenCalled();
    pending!.onload!();
    expect(ctx.drawImage).toHaveBeenCalledWith(pending!, 340, 0, 1090, 887, 16, 20, 192, 156);
    expect(sprite.anchorX).toBe(112);
    expect(sprite.anchorY).toBe(128);
  });
});
