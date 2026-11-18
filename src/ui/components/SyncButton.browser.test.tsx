import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { FooterStatus } from '../../core/connection/presentation';
import { ignore } from '../testing/fixtures';
import { SyncButton } from './SyncButton';

const SYNCING: FooterStatus = { kind: 'syncing', text: 'Syncing…', tooltip: 'Refresh' };
const OK: FooterStatus = { kind: 'ok', text: 'Synced 3 min ago', tooltip: 'Refresh' };
const ERROR: FooterStatus = { kind: 'sync-error', text: 'Sync error', tooltip: 'Retry' };

function button(): HTMLButtonElement {
  const element = document.querySelector<HTMLButtonElement>('.sync-button');
  if (!element) throw new Error('No .sync-button rendered');
  return element;
}

function icon(): SVGSVGElement {
  const element = button().querySelector('svg');
  if (!element) throw new Error('No icon rendered');
  return element;
}

const spinning = (): boolean => icon().classList.contains('sync-button__spin');

/** The end of one turn of the spin, as the browser reports it. */
function endTurn(): void {
  icon().dispatchEvent(new AnimationEvent('animationiteration', { bubbles: true }));
}

describe('SyncButton (O68)', () => {
  it('spins while syncing, and keeps spinning after the sync ends until the turn is over', async () => {
    const screen = await render(<SyncButton status={SYNCING} successes={0} onClick={ignore} />);
    expect(spinning()).toBe(true);

    await screen.rerender(<SyncButton status={OK} successes={0} onClick={ignore} />);

    expect(spinning()).toBe(true);
    expect(button().textContent).toBe('Syncing…');
    expect(button().getAttribute('aria-disabled')).toBe('true');

    endTurn();

    await expect.poll(spinning).toBe(false);
    expect(button().textContent).toBe('Synced 3 min ago');
    expect(button().getAttribute('aria-disabled')).toBeNull();
  });

  it('a turn that ends while the sync still runs does not stop the spin', async () => {
    await render(<SyncButton status={SYNCING} successes={0} onClick={ignore} />);

    endTurn();

    expect(spinning()).toBe(true);
  });

  it('a user sync that succeeded turns the icon green only once the spin has stopped', async () => {
    const screen = await render(<SyncButton status={SYNCING} successes={0} onClick={ignore} />);
    await screen.rerender(<SyncButton status={OK} successes={1} onClick={ignore} />);

    expect(button().classList.contains('sync-button--just-synced')).toBe(false);

    endTurn();

    await expect.poll(() => button().classList.contains('sync-button--just-synced')).toBe(true);
    expect(button().textContent).toBe('Synced just now');
  });

  it('a failed sync finishes the turn, then shows the error', async () => {
    const screen = await render(<SyncButton status={SYNCING} successes={0} onClick={ignore} />);
    await screen.rerender(<SyncButton status={ERROR} successes={0} onClick={ignore} />);
    expect(button().textContent).toBe('Syncing…');

    endTurn();

    await expect.poll(() => button().textContent).toBe('Sync error');
    expect(button().classList.contains('sync-button--sync-error')).toBe(true);
  });

  it('stops at once when the spin does not run, as under reduced motion', async () => {
    const screen = await render(
      <>
        <style>{'.sync-button__spin { animation: none !important; }'}</style>
        <SyncButton status={SYNCING} successes={0} onClick={ignore} />
      </>,
    );

    await screen.rerender(
      <>
        <style>{'.sync-button__spin { animation: none !important; }'}</style>
        <SyncButton status={OK} successes={0} onClick={ignore} />
      </>,
    );

    await expect.poll(spinning).toBe(false);
    expect(button().textContent).toBe('Synced 3 min ago');
  });

  it('calls onClick, and is inert without one', async () => {
    const onClick = vi.fn<() => void>();
    const screen = await render(<SyncButton status={OK} successes={0} onClick={onClick} />);

    await userEvent.click(page.getByRole('button', { name: 'Synced 3 min ago' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    await screen.rerender(<SyncButton status={OK} successes={0} onClick={undefined} />);
    expect(button().getAttribute('aria-disabled')).toBe('true');
  });

  it('shows only the icon, named by iconLabel, unless it is spinning', async () => {
    const screen = await render(
      <SyncButton status={OK} successes={0} onClick={ignore} iconLabel="Retry sync" />,
    );
    await expect.element(page.getByRole('button', { name: 'Retry sync' })).toBeVisible();
    expect(button().textContent).toBe('');

    await screen.rerender(
      <SyncButton status={SYNCING} successes={0} onClick={ignore} iconLabel="Retry sync" />,
    );
    expect(button().textContent).toBe('Syncing…');
  });
});
