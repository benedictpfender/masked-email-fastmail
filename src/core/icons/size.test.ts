import { describe, expect, it } from 'vitest';
import { rasterSize } from './size';

describe('rasterSize', () => {
  it('gives 64 for an SVG of any size', () => {
    expect(rasterSize({ svg: true, width: 0, height: 0 })).toBe(64);
    expect(rasterSize({ svg: true, width: 16, height: 16 })).toBe(64);
    expect(rasterSize({ svg: true, width: 500, height: 20 })).toBe(64);
  });

  it('uses the larger side of a raster, up to 64', () => {
    expect(rasterSize({ svg: false, width: 16, height: 16 })).toBe(16);
    expect(rasterSize({ svg: false, width: 32, height: 16 })).toBe(32);
    expect(rasterSize({ svg: false, width: 16, height: 32 })).toBe(32);
    expect(rasterSize({ svg: false, width: 64, height: 64 })).toBe(64);
    expect(rasterSize({ svg: false, width: 128, height: 128 })).toBe(64);
  });

  it('gives null for a raster with a zero or invalid side', () => {
    expect(rasterSize({ svg: false, width: 0, height: 16 })).toBeNull();
    expect(rasterSize({ svg: false, width: 16, height: 0 })).toBeNull();
    expect(rasterSize({ svg: false, width: Number.NaN, height: 16 })).toBeNull();
    expect(rasterSize({ svg: false, width: 16, height: Number.NaN })).toBeNull();
    expect(rasterSize({ svg: false, width: -4, height: 16 })).toBeNull();
    expect(rasterSize({ svg: false, width: Infinity, height: 16 })).toBeNull();
  });
});
