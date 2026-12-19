import { afterEach, describe, expect, it, vi } from 'vitest';
import { rasteriseIcon } from './rasterise';
import { PNG_PREFIX } from '../../core/icons/types';

function pngSource(width: number, height: number, color = '#c33'): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No 2d context');
  context.fillStyle = color;
  context.fillRect(0, 0, width, height);
  return canvas.toDataURL('image/png');
}

function svgSource(svg: string): string {
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

async function decoded(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
}

async function pixels(
  source: string,
): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const image = await decoded(source);
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('No 2d context');
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data };
}

function alphaAt(image: { width: number; data: Uint8ClampedArray }, x: number, y: number): number {
  return image.data[(y * image.width + x) * 4 + 3] ?? -1;
}

function icoSource(png: string): string {
  const bytes = Uint8Array.from(atob(png.slice(png.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, 1, true); // one image
  header[6] = 16; // width
  header[7] = 16; // height
  view.setUint16(10, 1, true); // planes
  view.setUint16(12, 32, true); // bits per pixel
  view.setUint32(14, bytes.length, true);
  view.setUint32(18, 22, true); // offset of the image data
  const all = new Uint8Array(22 + bytes.length);
  all.set(header);
  all.set(bytes, 22);
  let binary = '';
  for (const byte of all) binary += String.fromCharCode(byte);
  return `data:image/x-icon;base64,${btoa(binary)}`;
}

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(globalThis, 'rasteriseScriptRan');
});

describe('rasteriseIcon', () => {
  it('a 16 × 16 PNG gives a 16 × 16 PNG', async () => {
    const out = await rasteriseIcon(pngSource(16, 16));
    expect(out).not.toBeNull();
    const image = await decoded(out ?? '');
    expect([image.naturalWidth, image.naturalHeight]).toEqual([16, 16]);
  });

  it('a 128 × 128 PNG gives 64 × 64', async () => {
    const out = await rasteriseIcon(pngSource(128, 128));
    const image = await decoded(out ?? '');
    expect([image.naturalWidth, image.naturalHeight]).toEqual([64, 64]);
  });

  it('a 32 × 16 PNG gives a 32 × 32 PNG with transparent bands', async () => {
    const out = await rasteriseIcon(pngSource(32, 16));
    const image = await pixels(out ?? '');
    expect([image.width, image.height]).toEqual([32, 32]);
    expect(alphaAt(image, 16, 2)).toBe(0);
    expect(alphaAt(image, 16, 29)).toBe(0);
    expect(alphaAt(image, 16, 16)).toBe(255);
  });

  it('an SVG with a viewBox and no size gives 64 × 64', async () => {
    const source = svgSource(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#369"/></svg>',
    );
    const out = await rasteriseIcon(source);
    const image = await decoded(out ?? '');
    expect([image.naturalWidth, image.naturalHeight]).toEqual([64, 64]);
  });

  it('an ICO holding a PNG frame gives a PNG', async () => {
    const out = await rasteriseIcon(icoSource(pngSource(16, 16)));
    expect(out?.startsWith(PNG_PREFIX)).toBe(true);
    const image = await decoded(out ?? '');
    expect([image.naturalWidth, image.naturalHeight]).toEqual([16, 16]);
  });

  it('an SVG with a <script> that sets a global rasterises and the global stays unset', async () => {
    const source = svgSource(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>globalThis.rasteriseScriptRan = true; window.parent.rasteriseScriptRan = true;</script><rect width="10" height="10" fill="#369"/></svg>',
    );
    // This test must be able to fail: it watches for any added node and checks the globals the script
    // would set, so a rasteriser that ran the script or attached the SVG to the page is caught.
    const added: Node[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) added.push(...record.addedNodes);
    });
    observer.observe(document, { subtree: true, childList: true });
    const out = await rasteriseIcon(source);
    for (const record of observer.takeRecords()) added.push(...record.addedNodes);
    observer.disconnect();
    expect(out).not.toBeNull();
    expect(added).toEqual([]);
    expect(Reflect.get(globalThis, 'rasteriseScriptRan')).toBeUndefined();
    expect(Reflect.get(window.parent, 'rasteriseScriptRan')).toBeUndefined();
  });

  it('a non-square SVG with no natural size gives 64 × 64', async () => {
    const source = svgSource(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="20" height="10" fill="#369"/></svg>',
    );
    const out = await rasteriseIcon(source);
    const image = await pixels(out ?? '');
    expect([image.width, image.height]).toEqual([64, 64]);
    expect(alphaAt(image, 32, 2)).toBe(0);
    expect(alphaAt(image, 32, 61)).toBe(0);
    expect(alphaAt(image, 32, 32)).toBe(255);
  });

  it('a source that is not a data: URL gives null and is never assigned to an image', async () => {
    const assigned: string[] = [];
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (original?.set === undefined) throw new Error('No src setter');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...original,
      set(value: string) {
        assigned.push(value);
      },
    });
    try {
      expect(await rasteriseIcon('https://example.invalid/x.png')).toBeNull();
    } finally {
      Object.defineProperty(HTMLImageElement.prototype, 'src', original);
    }
    expect(assigned).toEqual([]);
  });

  it('corrupt base64 gives null', async () => {
    expect(await rasteriseIcon('data:image/png;base64,@@@@not-base64@@@@')).toBeNull();
  });

  it('a fully transparent PNG gives null', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    expect(await rasteriseIcon(canvas.toDataURL('image/png'))).toBeNull();
  });

  it('a source that never decodes gives null after timeoutMs', async () => {
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(() => new Promise(() => {}));
    expect(await rasteriseIcon(pngSource(16, 16), { timeoutMs: 20 })).toBeNull();
  });

  it('the output starts with data:image/png;base64,', async () => {
    const out = await rasteriseIcon(pngSource(16, 16));
    expect(out?.startsWith(PNG_PREFIX)).toBe(true);
  });
});
