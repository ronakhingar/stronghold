import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadPaintedOaks, type SpriteEntry } from '../src/render/sprites';

afterEach(() => vi.unstubAllGlobals());

function makeTree() {
  const context = {
    clearRect: vi.fn(), beginPath: vi.fn(), ellipse: vi.fn(), fill: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(),
    fillStyle: '', imageSmoothingEnabled: false,
  };
  const tree = {
    canvas: { width: 64, height: 76, getContext: () => context }, anchorX: 32, anchorY: 64,
  } as unknown as SpriteEntry;
  return { tree, context };
}

describe('painted oak sprites', () => {
  it('keeps the fallback until load, then updates both oak canvases without changing their anchors', () => {
    let pending: FakeImage;
    class FakeImage {
      onload: (() => void) | null = null;
      src = '';
      constructor() { pending = this; }
    }
    vi.stubGlobal('Image', FakeImage);
    const a = makeTree();
    const b = makeTree();
    const pine = makeTree();
    loadPaintedOaks([a.tree, b.tree, pine.tree], '/game/oak.png');
    expect(pending!.src).toBe('/game/oak.png');
    expect(a.context.clearRect).not.toHaveBeenCalled();
    expect(b.context.clearRect).not.toHaveBeenCalled();
    pending!.onload!();
    expect(a.context.drawImage).toHaveBeenCalledWith(pending!, 2, 8, 60, 58);
    expect(b.context.scale).toHaveBeenCalledWith(-1, 1);
    expect(pine.context.clearRect).not.toHaveBeenCalled();
    expect([a.tree.anchorX, a.tree.anchorY, b.tree.anchorX, b.tree.anchorY]).toEqual([32, 64, 32, 64]);
  });

  it('preserves procedural canvases when image loading fails or Image is unavailable', () => {
    let pending: FakeImage;
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      constructor() { pending = this; }
    }
    vi.stubGlobal('Image', FakeImage);
    const a = makeTree();
    const b = makeTree();
    loadPaintedOaks([a.tree, b.tree], '/missing.png');
    pending!.onerror?.();
    expect(a.context.clearRect).not.toHaveBeenCalled();
    expect(b.context.clearRect).not.toHaveBeenCalled();
    vi.stubGlobal('Image', undefined);
    loadPaintedOaks([a.tree, b.tree]);
    expect(a.context.clearRect).not.toHaveBeenCalled();
  });
});
