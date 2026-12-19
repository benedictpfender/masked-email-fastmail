import type { CSSProperties } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { commands, page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ignore } from '../testing/fixtures';
import { FailureBar } from './FailureBar';

const TEXT = 'Couldn’t disable github.x7p2q';
const TITLE = 'Couldn’t disable github.x7p2q@fastmail.com: network error';

type BarStyle = CSSProperties & { '--t-failure-bar'?: string };

function Bar({
  onShow = ignore,
  onClose = ignore,
  window: barWindow,
}: {
  onShow?: () => void;
  onClose?: (focusInside: boolean) => void;
  /** Overrides the 9 s `--t-failure-bar` token. */
  window?: string;
}) {
  const style: BarStyle = barWindow === undefined ? {} : { '--t-failure-bar': barWindow };
  return (
    <div style={style}>
      <FailureBar text={TEXT} title={TITLE} onShow={onShow} onClose={onClose} />
    </div>
  );
}

function bar(container: HTMLElement): HTMLElement {
  const element = container.querySelector<HTMLElement>('[role="alert"]');
  if (!element) throw new Error('No alert rendered');
  return element;
}

function fadeAnimation(element: HTMLElement): CSSAnimation {
  const found = element
    .getAnimations()
    .find(
      (animation): animation is CSSAnimation =>
        animation instanceof CSSAnimation && animation.animationName === 'failure-bar-fade',
    );
  if (found === undefined) throw new Error('No failure-bar-fade animation');
  return found;
}

describe('FailureBar (R123)', () => {
  it('shows the text, Show and the dismiss button', async () => {
    const { container } = await render(<Bar />);

    expect(bar(container).textContent).toContain(TEXT);
    expect(bar(container).textContent).toContain('Show');
    await expect.element(page.getByRole('button', { name: 'Dismiss message' })).toBeVisible();
    expect(page.getByRole('alert').element()).toBe(bar(container));
  });

  it('the whole line is one button named by its text and Show', async () => {
    await render(<Bar />);

    const line = page.getByRole('button', { name: `${TEXT} Show` });
    await expect.element(line).toBeVisible();
    expect(page.getByRole('button').elements()).toHaveLength(2);
  });

  it('the title is on the line button', async () => {
    await render(<Bar />);

    expect(
      page
        .getByRole('button', { name: `${TEXT} Show` })
        .element()
        .getAttribute('title'),
    ).toBe(TITLE);
    expect(
      page.getByRole('button', { name: 'Dismiss message' }).element().getAttribute('title'),
    ).toBe('Dismiss');
  });

  it('Show calls onShow, × calls onClose', async () => {
    const onShow = vi.fn<() => void>();
    const onClose = vi.fn<(focusInside: boolean) => void>();
    await render(<Bar onShow={onShow} onClose={onClose} />);

    await userEvent.click(page.getByRole('button', { name: `${TEXT} Show` }));
    expect(onShow).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(page.getByRole('button', { name: 'Dismiss message' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onShow).toHaveBeenCalledTimes(1);
  });

  it('runs the failure-bar-fade animation over the --t-failure-bar token', async () => {
    const { container } = await render(<Bar window="3s" />);

    const style = getComputedStyle(bar(container));
    expect(style.animationName).toBe('failure-bar-fade');
    expect(style.animationDuration).toBe('3s');
  });

  it('animationend calls onClose once', async () => {
    const onClose = vi.fn<(focusInside: boolean) => void>();
    await render(<Bar window="80ms" onClose={onClose} />);

    await expect.poll(() => onClose.mock.calls.length).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores animationend from a child and from another animation', async () => {
    const onClose = vi.fn<(focusInside: boolean) => void>();
    const { container } = await render(<Bar onClose={onClose} />);
    const element = bar(container);

    element
      .querySelector('button')
      ?.dispatchEvent(
        new AnimationEvent('animationend', { bubbles: true, animationName: 'failure-bar-fade' }),
      );
    element.dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true, animationName: 'other' }),
    );
    expect(onClose).not.toHaveBeenCalled();

    element.dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true, animationName: 'failure-bar-fade' }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a mousemove restarts the animation, a resting pointer does not', async () => {
    const { container } = await render(<Bar window="60s" />);
    const element = bar(container);
    const animation = fadeAnimation(element);

    animation.currentTime = 20_000;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(animation.currentTime).toBeGreaterThan(20_050);

    element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));

    expect(animation.currentTime).toBeLessThan(1000);
  });

  it('a key press anywhere in the popup restarts the fade (O76)', async () => {
    const { container } = await render(<Bar window="60s" />);
    const animation = fadeAnimation(bar(container));

    animation.currentTime = 20_000;
    document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }));

    expect(animation.currentTime).toBeLessThan(1000);
  });

  it('removes its keydown listener on unmount', async () => {
    const added = vi.spyOn(document, 'addEventListener');
    const removed = vi.spyOn(document, 'removeEventListener');
    try {
      const screen = await render(<Bar />);
      const listener = added.mock.calls.find(([type]) => type === 'keydown')?.[1];
      expect(listener).toBeDefined();

      await screen.unmount();

      expect(removed.mock.calls.some(([type, fn]) => type === 'keydown' && fn === listener)).toBe(
        true,
      );
    } finally {
      added.mockRestore();
      removed.mockRestore();
    }
  });

  it('× by keyboard reports focus inside, the fade’s end does not', async () => {
    const onClose = vi.fn<(focusInside: boolean) => void>();
    const { container } = await render(<Bar onClose={onClose} />);

    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement).toBe(
      page.getByRole('button', { name: 'Dismiss message' }).element(),
    );
    await userEvent.keyboard('{Enter}');
    expect(onClose).toHaveBeenLastCalledWith(true);

    bar(container).dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true, animationName: 'failure-bar-fade' }),
    );
    expect(onClose).toHaveBeenLastCalledWith(false);
  });

  it('a keyboard-focused bar does not expire', async () => {
    const onClose = vi.fn<(focusInside: boolean) => void>();
    const { container } = await render(<Bar window="1500ms" onClose={onClose} />);
    await userEvent.tab();
    expect(document.activeElement?.closest('[role="alert"]')).toBe(bar(container));
    expect(document.activeElement?.matches(':focus-visible')).toBe(true);

    await expect.poll(() => getComputedStyle(bar(container)).animationName).toBe('none');
    expect(getComputedStyle(bar(container)).opacity).toBe('1');
    // Longer than the whole window, which started before the bar had focus.
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(onClose).not.toHaveBeenCalled();
  });

  describe('under prefers-reduced-motion', () => {
    afterEach(async () => {
      await commands.setReducedMotion(false);
    });

    it('still runs the animation, as a blink after the full window (O39)', async () => {
      await commands.setReducedMotion(true);
      const { container } = await render(<Bar />);

      const style = getComputedStyle(bar(container));
      expect(style.animationName).toBe('failure-bar-fade');
      expect(style.animationDuration).toBe('0.01s');
      expect(style.animationDelay).toBe('9s');
    });
  });
});
