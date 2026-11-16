import type { CSSProperties } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ignore } from '../testing/fixtures';
import { UndoBar } from './UndoBar';

const ADDRESS = 'github.x7p2q@fastmail.com';

type UndoStyle = CSSProperties & { '--t-undo'?: string };

function Bar({
  onUndo = ignore,
  onExpired = ignore,
  window: undoWindow,
}: {
  onUndo?: () => void;
  onExpired?: () => void;
  /** Overrides the 6 s `--t-undo` token. */
  window?: string;
}) {
  const style: UndoStyle = undoWindow === undefined ? {} : { '--t-undo': undoWindow };
  return (
    <div style={style}>
      <UndoBar address={ADDRESS} onUndo={onUndo} onExpired={onExpired} />
      <button type="button">Elsewhere</button>
    </div>
  );
}

function line(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>('.undo-bar__line');
  if (!element) throw new Error('No .undo-bar__line rendered');
  return element;
}

function playState(container: HTMLElement): string {
  return getComputedStyle(line(container)).animationPlayState;
}

describe('UndoBar', () => {
  // The pointer stays where an earlier test left it, and a bar rendered under it would be paused.
  beforeEach(async () => {
    await userEvent.hover(document.body);
  });

  it('is announced as a status with the address and the Undo button', async () => {
    await render(<Bar />);

    expect(page.getByRole('status').element().textContent).toContain(`${ADDRESS} deleted`);
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  });

  it('calls onUndo when Undo is pressed', async () => {
    const onUndo = vi.fn<() => void>();
    await render(<Bar onUndo={onUndo} />);

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('runs the line over the --t-undo token, 2 px high along the bottom', async () => {
    const { container } = await render(<Bar window="3s" />);

    const style = getComputedStyle(line(container));
    expect(style.animationDuration).toBe('3s');
    expect(style.animationName).not.toBe('none');
    expect(style.height).toBe('2px');
    expect(playState(container)).toBe('running');
  });

  it('calls onExpired once when the line finishes', async () => {
    const onExpired = vi.fn<() => void>();
    await render(<Bar window="30ms" onExpired={onExpired} />);

    await expect.poll(() => onExpired.mock.calls.length).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('pauses while keyboard focus is inside and carries on when focus leaves', async () => {
    const onExpired = vi.fn<() => void>();
    const { container } = await render(<Bar window="300ms" onExpired={onExpired} />);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Undo' }).element());

    await expect.poll(() => playState(container)).toBe('paused');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(onExpired).not.toHaveBeenCalled();

    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Elsewhere' }).element());

    await expect.poll(() => playState(container)).toBe('running');
    await expect.poll(() => onExpired.mock.calls.length).toBe(1);
  });

  it('does not pause for a programmatic focus after a pointer click (not :focus-visible)', async () => {
    const onExpired = vi.fn<() => void>();
    const { container } = await render(<Bar window="300ms" onExpired={onExpired} />);
    await userEvent.click(page.getByRole('button', { name: 'Elsewhere' }));
    // What the row does after a pointer Delete (R109): focus moves to Undo from code.
    page.getByRole('button', { name: 'Undo' }).element().focus();
    expect(document.activeElement).toBe(page.getByRole('button', { name: 'Undo' }).element());
    expect(page.getByRole('button', { name: 'Undo' }).element().matches(':focus-visible')).toBe(
      false,
    );

    expect(playState(container)).toBe('running');
    await expect.poll(() => onExpired.mock.calls.length).toBe(1);
  });

  it('pauses while the pointer is over it', async () => {
    const { container } = await render(<Bar window="6s" />);

    await userEvent.hover(page.getByRole('status'));

    await expect.poll(() => playState(container)).toBe('paused');
  });

  describe('under prefers-reduced-motion', () => {
    afterEach(async () => {
      await commands.setReducedMotion(false);
    });

    it('hides the line but keeps the animation, so the bar still expires after the window (O39)', async () => {
      await commands.setReducedMotion(true);
      const onExpired = vi.fn<() => void>();
      const { container } = await render(<Bar window="300ms" onExpired={onExpired} />);

      const style = getComputedStyle(line(container));
      expect(window.matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(true);
      expect(style.visibility).toBe('hidden');
      expect(style.animationName).not.toBe('none');
      expect(style.animationDuration).toBe('0.3s');
      expect(onExpired).not.toHaveBeenCalled();
      await expect.poll(() => onExpired.mock.calls.length).toBe(1);
    });

    it('shows the line when the user has no motion preference', async () => {
      await commands.setReducedMotion(false);
      const { container } = await render(<Bar window="6s" />);

      expect(getComputedStyle(line(container)).visibility).toBe('visible');
    });
  });
});
