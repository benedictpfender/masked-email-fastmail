import { rasterSize } from '../../core/icons/size';
import { DECODE_TIMEOUT_MS } from '../../core/icons/types';
import { iconMime, isIconSource, isStoredIcon } from '../../core/icons/validate';

/** The source decodes as an `Image` only; it is never parsed or inserted as markup (R137). */
async function decode(image: HTMLImageElement, timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });
    const decoding = image.decode().then(
      () => true,
      () => false,
    );
    return await Promise.race([decoding, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function hasVisiblePixel(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return true;
  }
  return false;
}

/**
 * Re-encodes a tab icon (a `data:` URL, untrusted) as a PNG of at most 64 × 64 px (R137). Gives null
 * for anything that fails to decode in time, has no usable size, is fully transparent or does not
 * fit the stored-icon rules. Never throws.
 */
export async function rasteriseIcon(
  source: string,
  options: { timeoutMs?: number } = {},
): Promise<string | null> {
  if (!isIconSource(source)) return null;
  try {
    const image = new Image();
    image.src = source;
    if (!(await decode(image, options.timeoutMs ?? DECODE_TIMEOUT_MS))) return null;

    const svg = iconMime(source) === 'image/svg+xml';
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const size = rasterSize({ svg, width, height });
    if (size === null) return null;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context === null) return null;

    if (width > 0 && height > 0) {
      const scale = size / Math.max(width, height);
      const drawWidth = width * scale;
      const drawHeight = height * scale;
      context.drawImage(
        image,
        (size - drawWidth) / 2,
        (size - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
    } else {
      context.drawImage(image, 0, 0, size, size);
    }

    if (!hasVisiblePixel(context.getImageData(0, 0, size, size).data)) return null;
    const png = canvas.toDataURL('image/png');
    return isStoredIcon(png) ? png : null;
  } catch {
    return null;
  }
}
