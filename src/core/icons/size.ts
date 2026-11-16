import { MAX_ICON_PX } from './types';

/**
 * The side in px of the square canvas an icon is drawn on (R137): an SVG gets MAX_ICON_PX, a raster
 * its larger natural side capped at MAX_ICON_PX. Null when a raster has no usable size.
 */
export function rasterSize(input: { svg: boolean; width: number; height: number }): number | null {
  if (input.svg) return MAX_ICON_PX;
  const { width, height } = input;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;
  return Math.min(MAX_ICON_PX, Math.max(width, height));
}
