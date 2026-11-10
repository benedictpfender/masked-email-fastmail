import { describe, expect, it } from 'vitest';
import { TILE_PALETTE, tileColour } from './tile';

/** WCAG relative luminance of a #RRGGBB colour. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

describe('TILE_PALETTE', () => {
  it.each(TILE_PALETTE.map((colour) => [colour]))(
    '%s has at least 4.5:1 contrast with white',
    (colour) => {
      expect(contrastWithWhite(colour)).toBeGreaterThanOrEqual(4.5);
    },
  );
});

describe('tileColour', () => {
  it('is null for no site', () => {
    expect(tileColour(null)).toBeNull();
  });

  it('gives the same colour for the same key', () => {
    expect(tileColour('github.com')).toBe(tileColour('github.com'));
  });

  it('spreads keys across the palette', () => {
    const colours = new Set<string | null>();
    for (let i = 0; i < 40; i++) colours.add(tileColour(`site${i}.com`));
    expect(colours.size).toBeGreaterThanOrEqual(6);
  });

  it('only returns palette entries', () => {
    for (let i = 0; i < 40; i++) {
      expect(TILE_PALETTE).toContain(tileColour(`site${i}.com`));
    }
  });
});
