import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { makePng } from '../testing/makePng';
import { SiteTile } from './SiteTile';

const PNG = makePng(1, '#d32450');
/** The same MIME and prefix with bytes that are not a PNG: the img fires `error`. */
const BROKEN = 'data:image/png;base64,AAAA';
/** A second icon that decodes, to tell a retry from the first attempt. */
const OTHER_PNG = makePng(2, '#2450d3');

const TILE_COLOUR = '#2450d3';

function tileOf(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>('.site-tile');
  if (!element) throw new Error('No .site-tile rendered');
  return element;
}

function maybeImg(container: HTMLElement): HTMLImageElement | null {
  return container.querySelector('img');
}

function imgOf(container: HTMLElement): HTMLImageElement {
  const element = maybeImg(container);
  if (!element) throw new Error('No img rendered');
  return element;
}

describe('SiteTile', () => {
  it('with no icon it shows the letter on the colour', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={null} muted={false} />,
    );
    const tile = tileOf(container);
    expect(tile.textContent).toBe('G');
    expect(maybeImg(container)).toBeNull();
    expect(tile.dataset.coloured).toBe('true');
    expect(getComputedStyle(tile).backgroundColor).toBe('rgb(36, 80, 211)');
  });

  it('with no colour it shows the letter on the muted surface', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="@" colour={null} icon={null} muted={false} />,
    );
    const tile = tileOf(container);
    expect(tile.dataset.coloured).toBe('false');
    expect(getComputedStyle(tile).backgroundColor).toBe('rgb(233, 236, 239)');
  });

  it('with an icon it shows an img filling a 28 px row tile', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={PNG} muted={false} />,
    );
    const tile = tileOf(container);
    const img = imgOf(container);
    expect(img.getAttribute('src')).toBe(PNG);
    expect(tile.dataset.icon).toBe('true');
    expect(tile.textContent).toBe('');
    const tileBox = tile.getBoundingClientRect();
    expect([tileBox.width, tileBox.height]).toEqual([28, 28]);
    const imgBox = img.getBoundingClientRect();
    expect([imgBox.width, imgBox.height]).toEqual([28, 28]);
    expect(getComputedStyle(tile).backgroundColor).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(tile).borderRadius).toBe('7px');
    expect(getComputedStyle(img).objectFit).toBe('cover');
  });

  it('only an icon tile clips its content; a letter tile does not (R155)', async () => {
    const letter = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={null} muted={false} />,
    );
    expect(getComputedStyle(tileOf(letter.container)).overflow).toBe('visible');
    const icon = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={PNG} muted={false} />,
    );
    expect(getComputedStyle(tileOf(icon.container)).overflow).toBe('hidden');
  });

  it('the header tile is 18 px', async () => {
    const { container } = await render(
      <SiteTile size="header" letter="G" colour={TILE_COLOUR} icon={PNG} muted={false} />,
    );
    const tile = tileOf(container);
    const box = tile.getBoundingClientRect();
    expect([box.width, box.height]).toEqual([18, 18]);
    const imgBox = imgOf(container).getBoundingClientRect();
    expect([imgBox.width, imgBox.height]).toEqual([18, 18]);
    expect(getComputedStyle(tile).borderRadius).toBe('5px');
  });

  it('the letter header tile is 18 px too', async () => {
    const { container } = await render(
      <SiteTile size="header" letter="G" colour={TILE_COLOUR} icon={null} muted={false} />,
    );
    const box = tileOf(container).getBoundingClientRect();
    expect([box.width, box.height]).toEqual([18, 18]);
  });

  it('the img has an empty alt and the tile is aria-hidden', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={PNG} muted={false} />,
    );
    expect(tileOf(container).getAttribute('aria-hidden')).toBe('true');
    const img = imgOf(container);
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('draggable')).toBe('false');
  });

  it('a muted icon is grayscale at 0.45 opacity on the muted surface', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={null} icon={PNG} muted />,
    );
    const tile = tileOf(container);
    const img = imgOf(container);
    expect(getComputedStyle(tile).backgroundColor).toBe('rgb(233, 236, 239)');
    expect(getComputedStyle(img).filter).toBe('grayscale(1)');
    expect(getComputedStyle(img).opacity).toBe('0.45');
  });

  it('an unmuted icon is in full colour', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={PNG} muted={false} />,
    );
    const img = imgOf(container);
    expect(getComputedStyle(img).filter).toBe('none');
    expect(getComputedStyle(img).opacity).toBe('1');
  });

  // Guarantee: decode races
  it('an img that fails to load falls back to the letter tile', async () => {
    const { container } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={BROKEN} muted={false} />,
    );
    await expect.poll(() => maybeImg(container)).toBeNull();
    const tile = tileOf(container);
    expect(tile.textContent).toBe('G');
    expect(tile.dataset.icon).toBeUndefined();
    expect(tile.dataset.coloured).toBe('true');
  });

  // Guarantee: decode races
  it('a new icon after an error tries the img again', async () => {
    const { container, rerender } = await render(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={BROKEN} muted={false} />,
    );
    await expect.poll(() => maybeImg(container)).toBeNull();
    await rerender(
      <SiteTile size="row" letter="G" colour={TILE_COLOUR} icon={OTHER_PNG} muted={false} />,
    );
    await expect.poll(() => maybeImg(container)?.complete).toBe(true);
    const img = imgOf(container);
    expect(img.getAttribute('src')).toBe(OTHER_PNG);
    expect(img.naturalWidth).toBeGreaterThan(0);
    // Still the icon, not the letter: the second icon decoded and no `error` fired.
    expect(tileOf(container).dataset.icon).toBe('true');
    expect(tileOf(container).textContent).toBe('');
  });
});
