import { useState, type CSSProperties } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { CONFIRM_TEXT } from '../../core/changes/wording';
import type { MaskedEmail } from '../../core/types';
import { makePng } from '../testing/makePng';
import { AliasRow, type RowActions, type RowState } from './AliasRow';

const NOW = new Date('2026-11-12T12:00:00Z');
const IDLE: RowState = {
  undo: false,
  confirming: false,
  failure: null,
  outlined: false,
  showSeq: 0,
};

function makeAlias(overrides: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id: 'a1',
    email: 'github.x7p2q@fastmail.com',
    state: 'enabled',
    forDomain: 'https://github.com',
    description: 'Receipts',
    lastMessageAt: '2026-11-05T12:00:00Z',
    createdAt: '2026-01-02T09:00:00Z',
    createdBy: 'Masked Email',
    url: null,
    ...overrides,
  };
}

function makeActions() {
  return {
    onSwitch: vi.fn<RowActions['onSwitch']>(),
    onDelete: vi.fn<RowActions['onDelete']>(),
    onDeleteAnyway: vi.fn<RowActions['onDeleteAnyway']>(),
    onCancelDelete: vi.fn<RowActions['onCancelDelete']>(),
    onUndo: vi.fn<RowActions['onUndo']>(),
    onUndoExpired: vi.fn<RowActions['onUndoExpired']>(),
    onRestore: vi.fn<RowActions['onRestore']>(),
    onSaveNote: vi.fn<RowActions['onSaveNote']>(),
    onRetry: vi.fn<RowActions['onRetry']>(),
    onDismissFailure: vi.fn<RowActions['onDismissFailure']>(),
    onUse: vi.fn<RowActions['onUse']>(),
    onFadeEnd: vi.fn<RowActions['onFadeEnd']>(),
  } satisfies RowActions;
}
type Actions = ReturnType<typeof makeActions>;

const ignore = (): void => undefined;
const NO_ICONS: ReadonlyMap<string, string> = new Map();

interface RowProps {
  alias?: MaskedEmail;
  row?: RowState;
  leaving?: boolean;
  actions: RowActions;
  expanded?: boolean;
  onCopy?: (alias: MaskedEmail) => unknown;
  onToggleExpand?: (id: string) => void;
  icons?: ReadonlyMap<string, string>;
}

function Row({
  alias = makeAlias(),
  row = IDLE,
  leaving = false,
  actions,
  expanded = false,
  onCopy = ignore,
  onToggleExpand = ignore,
  icons = NO_ICONS,
}: RowProps) {
  return (
    <ul style={{ margin: 0, padding: 0 }}>
      <AliasRow
        alias={alias}
        now={NOW}
        query=""
        expanded={expanded}
        onToggleExpand={onToggleExpand}
        onCopy={onCopy}
        feedback={null}
        justCreated={false}
        leaving={leaving}
        row={row}
        actions={actions}
        icons={icons}
      />
    </ul>
  );
}

/** A row whose switch applies the change at once, like the optimistic overlay does. */
function SwitchingRow({ actions }: { actions: Actions }) {
  const [alias, setAlias] = useState(makeAlias());
  return (
    <Row
      alias={alias}
      actions={{
        ...actions,
        onSwitch: (target) => {
          actions.onSwitch(target);
          setAlias({ ...target, state: target.state === 'enabled' ? 'disabled' : 'enabled' });
        },
      }}
    />
  );
}

// The pointer stays where an earlier test left it, and an Undo bar rendered under it would be paused.
beforeEach(async () => {
  await userEvent.hover(document.body);
});

function switchButton() {
  return page.getByRole('switch');
}

function box(element: Element): DOMRect {
  return element.getBoundingClientRect();
}

function rowElement(container: HTMLElement): HTMLElement {
  const row = container.querySelector<HTMLElement>('.alias-row');
  if (!row) throw new Error('No .alias-row rendered');
  return row;
}

function headElement(container: HTMLElement): HTMLElement {
  const head = container.querySelector<HTMLElement>('.alias-row__head');
  if (!head) throw new Error('No .alias-row__head rendered');
  return head;
}

describe('AliasRow site icon', () => {
  const ICON = makePng(1, '#d32450');
  const icons = new Map([['github.com', ICON]]);

  function tileIn(container: HTMLElement): HTMLElement {
    const tile = container.querySelector<HTMLElement>('.site-tile');
    if (!tile) throw new Error('No .site-tile rendered');
    return tile;
  }

  it('shows the saved icon of its site', async () => {
    const { container } = await render(<Row actions={makeActions()} icons={icons} />);
    const img = (): HTMLImageElement | null => tileIn(container).querySelector('img');
    await expect.poll(() => img()?.complete).toBe(true);
    expect(img()?.getAttribute('src')).toBe(ICON);
    expect(img()?.naturalWidth).toBeGreaterThan(0);
  });

  it('shows the letter when its site has no saved icon', async () => {
    const { container } = await render(
      <Row
        alias={makeAlias({ forDomain: 'https://example.org' })}
        actions={makeActions()}
        icons={icons}
      />,
    );
    const tile = tileIn(container);
    expect(tile.querySelector('img')).toBeNull();
    expect(tile.textContent).toBe('E');
  });

  it('never shows an icon on a row with no site (R142)', async () => {
    const { container } = await render(
      <Row alias={makeAlias({ forDomain: '' })} actions={makeActions()} icons={icons} />,
    );
    const tile = tileIn(container);
    expect(tile.querySelector('img')).toBeNull();
    expect(tile.textContent).toBe('@');
  });
});

describe('AliasRow switch', () => {
  it('is a switch whose aria-checked and title follow the displayed state', async () => {
    const actions = makeActions();
    const { rerender } = await render(<Row actions={actions} />);

    await expect.element(switchButton()).toHaveAttribute('aria-checked', 'true');
    await expect.element(switchButton()).toHaveAttribute('title', 'Active · click to disable');
    await expect.element(switchButton()).toHaveAccessibleName('Disable alias');

    await rerender(<Row alias={makeAlias({ state: 'disabled' })} actions={actions} />);

    await expect.element(switchButton()).toHaveAttribute('aria-checked', 'false');
    await expect.element(switchButton()).toHaveAttribute('title', 'Disabled · click to enable');
    await expect.element(switchButton()).toHaveAccessibleName('Enable alias');
  });

  it('calls onSwitch once with the alias on a click', async () => {
    const actions = makeActions();
    const alias = makeAlias();
    await render(<Row alias={alias} actions={actions} />);

    await userEvent.click(switchButton());

    expect(actions.onSwitch).toHaveBeenCalledTimes(1);
    expect(actions.onSwitch).toHaveBeenCalledWith(alias);
  });

  it.each([
    ['Space', ' '],
    ['Enter', '{Enter}'],
  ])('calls onSwitch once for %s on the focused switch', async (_name, press) => {
    const actions = makeActions();
    await render(<Row actions={actions} />);
    switchButton().element().focus();
    await expect.element(switchButton()).toHaveFocus();

    await userEvent.keyboard(press);

    expect(actions.onSwitch).toHaveBeenCalledTimes(1);
  });

  it('has no switch on a deleted row, which shows the Deleted badge instead', async () => {
    const actions = makeActions();
    await render(<Row alias={makeAlias({ state: 'deleted' })} actions={actions} />);

    expect(page.getByRole('switch').elements()).toEqual([]);
    await expect.element(page.getByText('Deleted', { exact: true })).toBeVisible();
  });

  it('keeps the card the same height when the switch flips', async () => {
    const actions = makeActions();
    const { container } = await render(<SwitchingRow actions={actions} />);
    const before = box(rowElement(container)).height;
    await expect.element(switchButton()).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(switchButton());

    await expect.element(switchButton()).toHaveAttribute('aria-checked', 'false');
    expect(box(rowElement(container)).height).toBe(before);
  });
});

describe('AliasRow use of the row', () => {
  it('reports the row as used from the chevron and the copy target', async () => {
    const actions = makeActions();
    const onCopy = vi.fn<(alias: MaskedEmail) => void>();
    const onToggleExpand = vi.fn<(id: string) => void>();
    await render(<Row actions={actions} onCopy={onCopy} onToggleExpand={onToggleExpand} />);

    await userEvent.click(page.getByRole('button', { name: 'Show details' }));
    expect(onToggleExpand).toHaveBeenCalledWith('a1');
    expect(actions.onUse).toHaveBeenCalledTimes(1);
    expect(actions.onUse).toHaveBeenLastCalledWith('a1');

    await userEvent.click(page.getByRole('button', { name: 'Copy github.x7p2q@fastmail.com' }));
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(actions.onUse).toHaveBeenCalledTimes(2);
    expect(actions.onUse).toHaveBeenLastCalledWith('a1');
  });
});

describe('AliasRow Undo bar', () => {
  it('replaces the card with the announced bar', async () => {
    const actions = makeActions();
    await render(<Row row={{ ...IDLE, undo: true }} actions={actions} />);

    await expect.element(page.getByRole('status')).toBeVisible();
    expect(page.getByRole('status').element().textContent).toContain(
      'github.x7p2q@fastmail.com deleted',
    );
    expect(page.getByRole('switch').elements()).toEqual([]);
    expect(page.getByRole('button', { name: /^Copy / }).elements()).toEqual([]);
  });

  it('calls onUndo and onUndoExpired with the row id', async () => {
    const actions = makeActions();
    const style: CSSProperties & { '--t-undo': string } = { '--t-undo': '30ms' };
    await render(
      <div style={style}>
        <Row row={{ ...IDLE, undo: true }} actions={actions} />
      </div>,
    );

    await expect.poll(() => actions.onUndoExpired.mock.calls).toEqual([['a1']]);
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    expect(actions.onUndo).toHaveBeenCalledWith('a1');
  });
});

describe('AliasRow focus after the Undo bar goes (R127)', () => {
  it('a delete that fails while focus is on Undo moves focus to the row’s copy target', async () => {
    const actions = makeActions();
    const { rerender } = await render(<Row row={{ ...IDLE, undo: true }} actions={actions} />);
    const undo = page.getByRole('button', { name: 'Undo' }).element();
    undo.focus();
    expect(document.activeElement).toBe(undo);

    await rerender(<Row row={{ ...IDLE, failure: 'Couldn’t delete' }} actions={actions} />);

    await vi.waitFor(() => {
      expect(document.activeElement).toBe(
        page.getByRole('button', { name: 'Copy github.x7p2q@fastmail.com' }).element(),
      );
    });
  });

  it('leaves focus on another element alone when the bar goes', async () => {
    const actions = makeActions();
    const { rerender } = await render(
      <>
        <input aria-label="Other" />
        <Row row={{ ...IDLE, undo: true }} actions={actions} />
      </>,
    );
    const other = page.getByLabelText('Other').element();
    other.focus();

    await rerender(
      <>
        <input aria-label="Other" />
        <Row row={{ ...IDLE, failure: 'Couldn’t delete' }} actions={actions} />
      </>,
    );

    await expect.element(page.getByRole('switch')).toBeVisible();
    expect(document.activeElement).toBe(other);
  });
});

describe('AliasRow failure strip', () => {
  it('is an alert with the text, a Retry button and a Dismiss message button', async () => {
    const actions = makeActions();
    await render(<Row row={{ ...IDLE, failure: 'Couldn’t disable' }} actions={actions} />);

    await expect.element(page.getByRole('alert')).toBeVisible();
    expect(page.getByRole('alert').element().textContent).toContain('Couldn’t disable');
    await userEvent.click(page.getByRole('button', { name: 'Retry' }));
    expect(actions.onRetry).toHaveBeenCalledWith('a1');
    await userEvent.click(page.getByRole('button', { name: 'Dismiss message' }));
    expect(actions.onDismissFailure).toHaveBeenCalledWith('a1');
  });

  it('shows no strip without a failure', async () => {
    const actions = makeActions();
    await render(<Row actions={actions} />);

    expect(page.getByRole('alert').elements()).toEqual([]);
  });

  it('keeps the switch usable while the strip shows', async () => {
    const actions = makeActions();
    await render(<Row row={{ ...IDLE, failure: 'Couldn’t disable' }} actions={actions} />);

    await userEvent.click(switchButton());

    expect(actions.onSwitch).toHaveBeenCalledTimes(1);
  });

  it('does not move the head', async () => {
    const actions = makeActions();
    const { container, rerender } = await render(<Row actions={actions} />);
    const before = box(headElement(container));

    await rerender(<Row row={{ ...IDLE, failure: 'Couldn’t disable' }} actions={actions} />);

    await expect.element(page.getByRole('alert')).toBeVisible();
    const after = box(headElement(container));
    expect(after.top).toBe(before.top);
    expect(after.left).toBe(before.left);
    expect(after.height).toBe(before.height);
    expect(after.width).toBe(before.width);
  });

  it('sits below the head, inside the card', async () => {
    const actions = makeActions();
    const { container } = await render(
      <Row row={{ ...IDLE, failure: 'Couldn’t disable' }} actions={actions} />,
    );

    const strip = box(page.getByRole('alert').element());
    expect(strip.top).toBeGreaterThanOrEqual(box(headElement(container)).bottom);
    expect(strip.bottom).toBeLessThanOrEqual(box(rowElement(container)).bottom);
  });
});

/** The computed value a CSS declaration gives, resolved through a probe element. */
function resolved(property: 'backgroundColor' | 'color', token: string): string {
  const probe = document.createElement('span');
  probe.style[property] = `var(${token})`;
  document.body.append(probe);
  const value = getComputedStyle(probe)[property];
  probe.remove();
  return value;
}

function lastMailLine(): HTMLElement {
  const line = page
    .getByText(/^Last mail /)
    .element()
    .closest<HTMLElement>('.alias-row__line');
  if (!line) throw new Error('No Last mail line rendered');
  return line;
}

describe('AliasRow footer', () => {
  it('shows Created on the left and Delete on the right of the expanded row', async () => {
    const actions = makeActions();
    const alias = makeAlias();
    await render(<Row alias={alias} actions={actions} expanded />);

    const created = page.getByText(/^Created /);
    const remove = page.getByRole('button', { name: 'Delete alias' });
    await expect.element(created).toBeVisible();
    await expect.element(remove).toHaveAttribute('title', 'Delete alias (you can undo)');
    expect(remove.element().textContent).toBe('Delete');
    expect(box(created.element()).right).toBeLessThanOrEqual(box(remove.element()).left);

    await userEvent.click(remove);

    expect(actions.onDelete).toHaveBeenCalledTimes(1);
    expect(actions.onDelete).toHaveBeenCalledWith(alias);
  });

  it('is not reachable while the row is collapsed', async () => {
    const actions = makeActions();
    await render(<Row actions={actions} />);

    expect(page.getByRole('button', { name: 'Delete alias' }).elements()).toEqual([]);
  });

  it('offers Restore instead of Delete on a deleted row', async () => {
    const actions = makeActions();
    const alias = makeAlias({ state: 'deleted' });
    await render(<Row alias={alias} actions={actions} expanded />);

    expect(page.getByRole('button', { name: 'Delete alias' }).elements()).toEqual([]);
    await userEvent.click(page.getByRole('button', { name: 'Restore' }));

    expect(actions.onRestore).toHaveBeenCalledTimes(1);
    expect(actions.onRestore).toHaveBeenCalledWith(alias);
  });

  describe('confirming a delete', () => {
    const CONFIRMING: RowState = { ...IDLE, confirming: true };

    it('announces the question and offers Cancel and Delete anyway instead of Delete', async () => {
      const actions = makeActions();
      const alias = makeAlias();
      await render(<Row alias={alias} row={CONFIRMING} actions={actions} expanded />);

      expect(page.getByRole('alert').element().textContent).toBe(CONFIRM_TEXT);
      expect(page.getByRole('button', { name: 'Delete alias' }).elements()).toEqual([]);
      await userEvent.click(page.getByRole('button', { name: 'Cancel' }));
      expect(actions.onCancelDelete).toHaveBeenCalledTimes(1);
      await userEvent.click(page.getByRole('button', { name: 'Delete anyway' }));
      expect(actions.onDeleteAnyway).toHaveBeenCalledTimes(1);
      expect(actions.onDeleteAnyway).toHaveBeenCalledWith(alias);
      expect(actions.onDelete).not.toHaveBeenCalled();
    });

    it('keeps the question out of sight, as the handoff has no extra warning text', async () => {
      const actions = makeActions();
      await render(<Row row={CONFIRMING} actions={actions} expanded />);

      const alert = page.getByRole('alert').element();
      expect(alert.classList.contains('visually-hidden')).toBe(true);
      expect(box(alert).width).toBeLessThanOrEqual(1);
    });

    it('highlights the Last mail line in yellow and semibold, and only then', async () => {
      const actions = makeActions();
      const { rerender } = await render(<Row actions={actions} expanded />);
      const quiet = getComputedStyle(lastMailLine());
      expect(quiet.backgroundColor).not.toBe(resolved('backgroundColor', '--warning-highlight'));
      expect(quiet.fontWeight).toBe('400');

      await rerender(<Row row={CONFIRMING} actions={actions} expanded />);

      const warned = getComputedStyle(lastMailLine());
      expect(warned.backgroundColor).toBe(resolved('backgroundColor', '--warning-highlight'));
      expect(warned.color).toBe(resolved('color', '--warning-text'));
      expect(warned.fontWeight).toBe('600');
    });

    it('does not change the card height', async () => {
      const actions = makeActions();
      const { container, rerender } = await render(<Row actions={actions} expanded />);
      const before = box(rowElement(container)).height;

      await rerender(<Row row={CONFIRMING} actions={actions} expanded />);

      await expect.element(page.getByRole('button', { name: 'Delete anyway' })).toBeVisible();
      expect(box(rowElement(container)).height).toBe(before);
    });
  });
});

describe('AliasRow note', () => {
  it('edits the note in the expanded row, reports the use and saves with the alias', async () => {
    const actions = makeActions();
    const alias = makeAlias();
    await render(<Row alias={alias} actions={actions} expanded />);

    await userEvent.click(page.getByRole('button', { name: 'Edit note: Receipts' }));
    expect(actions.onUse).toHaveBeenCalledWith('a1');
    await userEvent.fill(page.getByRole('textbox', { name: 'Note' }), 'Newsletter');
    await userEvent.keyboard('{Enter}');

    expect(actions.onSaveNote).toHaveBeenCalledTimes(1);
    expect(actions.onSaveNote).toHaveBeenCalledWith(alias, 'Newsletter');
  });

  it('shows a deleted row note as plain text, without an editor', async () => {
    const actions = makeActions();
    await render(<Row alias={makeAlias({ state: 'deleted' })} actions={actions} expanded />);

    expect(page.getByRole('button', { name: /^Edit note/ }).elements()).toEqual([]);
    await expect.element(page.getByText('Receipts', { exact: true }).first()).toBeVisible();
  });
});

describe('AliasRow fade (R125)', () => {
  it('a leaving row has data-leaving and runs the row-fade animation', async () => {
    const actions = makeActions();
    const { container } = await render(<Row leaving actions={actions} />);

    const row = rowElement(container);
    expect(row.dataset.leaving).toBe('true');
    const style = getComputedStyle(row);
    expect(style.animationName).toBe('row-fade');
    expect(style.animationDuration).toBe('2.4s');
    expect(
      row
        .getAnimations()
        .map((animation) => (animation instanceof CSSAnimation ? animation.animationName : null)),
    ).toEqual(['row-fade']);
  });

  it('a row that is not leaving has no animation', async () => {
    const actions = makeActions();
    const { container } = await render(<Row actions={actions} />);

    const row = rowElement(container);
    expect(row.dataset.leaving).toBe('false');
    expect(getComputedStyle(row).animationName).toBe('none');
    expect(row.getAnimations()).toEqual([]);
  });

  it('animationend on the row calls onFadeEnd with its id', async () => {
    const actions = makeActions();
    const style: CSSProperties & { '--t-row-fade': string } = { '--t-row-fade': '30ms' };
    await render(
      <div style={style}>
        <Row leaving actions={actions} />
      </div>,
    );

    await expect.poll(() => actions.onFadeEnd.mock.calls).toEqual([['a1']]);
  });

  it('ignores animationend from a child and from another animation', async () => {
    const actions = makeActions();
    const { container } = await render(<Row actions={actions} />);
    const row = rowElement(container);

    row
      .querySelector('.site-tile')
      ?.dispatchEvent(
        new AnimationEvent('animationend', { bubbles: true, animationName: 'row-fade' }),
      );
    row.dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true, animationName: 'other' }),
    );
    expect(actions.onFadeEnd).not.toHaveBeenCalled();

    row.dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true, animationName: 'row-fade' }),
    );
    expect(actions.onFadeEnd).toHaveBeenCalledExactlyOnceWith('a1');
  });

  it('a focus-visible element inside a leaving row stops the animation', async () => {
    const actions = makeActions();
    const { container } = await render(<Row leaving actions={actions} />);
    const row = rowElement(container);
    expect(getComputedStyle(row).animationName).toBe('row-fade');

    await userEvent.keyboard('{Tab}');

    expect(document.activeElement?.closest('.alias-row')).toBe(row);
    await expect.poll(() => getComputedStyle(row).animationName).toBe('none');
    expect(getComputedStyle(row).opacity).toBe('1');
  });
});

describe('AliasRow outline (R124)', () => {
  const OUTLINED: RowState = { ...IDLE, outlined: true };

  it('has data-outlined while outlined', async () => {
    const actions = makeActions();
    const { container, rerender } = await render(<Row actions={actions} />);
    expect(rowElement(container).dataset.outlined).toBe('false');

    await rerender(<Row row={OUTLINED} actions={actions} />);

    expect(rowElement(container).dataset.outlined).toBe('true');
  });

  it('is the token’s ring', async () => {
    const actions = makeActions();
    const { container } = await render(<Row row={OUTLINED} actions={actions} />);
    const probe = document.createElement('div');
    probe.style.boxShadow = 'var(--row-outline)';
    document.body.append(probe);
    const ring = getComputedStyle(probe).boxShadow;
    probe.remove();

    expect(ring).not.toBe('none');
    expect(getComputedStyle(rowElement(container)).boxShadow).toBe(ring);
    expect(ring).toContain('0px 0px 0px 2px');
  });

  it('scrolls into view and focuses Retry when it mounts outlined with a strip', async () => {
    const actions = makeActions();
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    try {
      await render(<Row row={{ ...OUTLINED, failure: 'Couldn’t disable' }} actions={actions} />);

      await vi.waitFor(() => {
        expect(document.activeElement).toBe(page.getByRole('button', { name: 'Retry' }).element());
      });
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      expect(scroll.mock.contexts[0]).toBe(document.querySelector('li.alias-row'));
    } finally {
      scroll.mockRestore();
    }
  });

  it('scrolls and focuses again for a repeated Show of the outlined row', async () => {
    const actions = makeActions();
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    const outlined: RowState = { ...OUTLINED, failure: 'Couldn’t disable', showSeq: 1 };
    try {
      const { rerender } = await render(<Row row={outlined} actions={actions} />);
      await vi.waitFor(() => {
        expect(scroll).toHaveBeenCalledTimes(1);
      });
      const retry = page.getByRole('button', { name: 'Retry' }).element();
      if (!(retry instanceof HTMLElement)) throw new Error('No Retry');
      retry.blur();
      expect(document.activeElement).not.toBe(retry);

      await rerender(<Row row={{ ...outlined, showSeq: 2 }} actions={actions} />);

      await vi.waitFor(() => {
        expect(scroll).toHaveBeenCalledTimes(2);
      });
      expect(document.activeElement).toBe(retry);
    } finally {
      scroll.mockRestore();
    }
  });

  it('focuses the copy target when there is no strip, and acts once when it becomes outlined', async () => {
    const actions = makeActions();
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
    try {
      const { rerender } = await render(<Row actions={actions} />);
      expect(scroll).not.toHaveBeenCalled();

      await rerender(<Row row={OUTLINED} actions={actions} />);

      await vi.waitFor(() => {
        expect(document.activeElement).toBe(
          page.getByRole('button', { name: 'Copy github.x7p2q@fastmail.com' }).element(),
        );
      });
      expect(scroll).toHaveBeenCalledTimes(1);
      await rerender(<Row row={OUTLINED} actions={actions} expanded />);
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      scroll.mockRestore();
    }
  });
});
