import { describe, expect, it } from 'vitest';
import { clampPopoverPosition, formatResourceCost } from '../src/ui/contextPopover';

describe('Phase 9 UI — ContextPopover pure helpers', () => {
  it('formats partial resource costs cleanly in deterministic order or returns "Free"', () => {
    expect(formatResourceCost({})).toBe('Free');
    expect(formatResourceCost({ stone: 0, wood: 0, gold: 0 })).toBe('Free');
    expect(formatResourceCost({ wood: 2, stone: 4 })).toBe('4 Stone · 2 Wood');
    expect(formatResourceCost({ stone: 6 })).toBe('6 Stone');
    expect(formatResourceCost({ wood: 10, gold: 25 })).toBe('10 Wood · 25 Gold');
    expect(formatResourceCost({ stone: 2.2, wood: 1.1 })).toBe('3 Stone · 2 Wood');
  });

  it('anchors popover above clicked point and clamps strictly within viewport safe bounds', () => {
    // Centered comfortably in a 1280x720 viewport -> anchored above (640, 360)
    expect(clampPopoverPosition(640, 360, 240, 120, 1280, 720)).toEqual({
      left: 520,
      top: 222,
    });

    // Near top-left corner -> clamps to [12, 54]
    expect(clampPopoverPosition(20, 40, 240, 120, 1280, 720)).toEqual({
      left: 12,
      top: 54,
    });

    // Near bottom-right corner -> clamps to [viewportW - popW - 12, viewportH - 180 - popH]
    expect(clampPopoverPosition(1270, 710, 240, 120, 1280, 720)).toEqual({
      left: 1028,
      top: 420,
    });

    // Tiny viewport fallback stays safe without negative or inverted bounds
    expect(clampPopoverPosition(100, 100, 260, 140, 220, 260)).toEqual({
      left: 12,
      top: 54,
    });
  });
});
