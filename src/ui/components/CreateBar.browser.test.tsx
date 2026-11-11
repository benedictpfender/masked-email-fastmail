import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import type { ConnectionStatus } from '../../core/connection/state';
import { createView, initialOptions, type CreateOptions } from '../../core/create/options';
import {
  ADDRESS_SUFFIX,
  COPIED,
  CREATE_FAILED,
  CREATE_VERB,
  CREATED,
  CREATING,
  CREATING_ANNOUNCE,
  DOMAIN_PLACEHOLDER,
  DOMAIN_PROBLEM,
  LABEL_DOMAIN_FIELD,
  LABEL_EDIT_DOMAIN,
  LABEL_EDIT_NOTE,
  LABEL_EDIT_PREFIX,
  LABEL_NOTE_FIELD,
  LABEL_OPTIONS,
  LABEL_PREFIX_FIELD,
  lineButtonName,
  NEW_ALIAS,
  NOTE_PLACEHOLDER,
  PREFIX_EMPTY,
  PREFIX_PROBLEM,
  REASON_NOT_SET_UP,
  REASON_PREFIX,
  TRIMMED,
} from '../../core/create/wording';
import { CreateBar, type CreateField, type CreatePhase } from './CreateBar';

const ADDRESS_DOMAIN = 'fastmail.com';
const TAB_HOST = 'shop.example.com';

const DEFAULT_OPTIONS = initialOptions(`https://${TAB_HOST}`);
const FILLED_OPTIONS: CreateOptions = { ...DEFAULT_OPTIONS, note: 'Newsletter' };
const EMPTY_OPTIONS: CreateOptions = { domain: '', prefix: '', prefixEdited: false, note: '' };
const BAD_PREFIX_OPTIONS: CreateOptions = { ...DEFAULT_OPTIONS, prefix: 'bad prefix!' };
const BAD_DOMAIN_OPTIONS: CreateOptions = { ...DEFAULT_OPTIONS, domain: 'nodot' };

const IDLE_NAME = `${CREATE_VERB} ${DEFAULT_OPTIONS.prefix}${ADDRESS_SUFFIX}${ADDRESS_DOMAIN}`;

function makeSpies() {
  return {
    onCreate: vi.fn<() => void>(),
    onToggleOpen: vi.fn<() => void>(),
    onErrorEnd: vi.fn<() => void>(),
  };
}
type Spies = ReturnType<typeof makeSpies>;

const ignore = (): void => undefined;

interface HarnessProps {
  spies: Spies;
  options?: CreateOptions;
  status?: ConnectionStatus;
  phase?: CreatePhase;
  initialOpen?: boolean;
  initialEditing?: CreateField | null;
  error?: { seq: number } | null;
  trimmed?: boolean;
  domainFlagged?: boolean;
}

/** Owns `open` and `editing` the way the popup does; everything else comes from the props. */
function Harness({
  spies,
  options = DEFAULT_OPTIONS,
  status = 'connected',
  phase = 'idle',
  initialOpen = false,
  initialEditing = null,
  error = null,
  trimmed = false,
  domainFlagged = false,
}: HarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  const [editing, setEditing] = useState<CreateField | null>(initialEditing);
  return (
    <CreateBar
      options={options}
      view={createView(options, status, ADDRESS_DOMAIN, TAB_HOST)}
      addressDomain={ADDRESS_DOMAIN}
      open={open}
      onToggleOpen={() => {
        spies.onToggleOpen();
        setOpen((current) => !current);
      }}
      editing={editing}
      onEditing={setEditing}
      phase={phase}
      error={error}
      onErrorEnd={spies.onErrorEnd}
      trimmed={trimmed}
      domainFlagged={domainFlagged}
      onTypePrefix={ignore}
      onTypeNote={ignore}
      onTypeDomain={ignore}
      onCommitDomain={ignore}
      onClearDomain={ignore}
      onCreate={spies.onCreate}
    />
  );
}

function mainButton(name = IDLE_NAME) {
  return page.getByRole('button', { name, exact: true });
}
function chevron() {
  return page.getByRole('button', { name: LABEL_OPTIONS, exact: true });
}
function lineButton(action: string, visibleText: string) {
  return page.getByRole('button', { name: lineButtonName(action, visibleText), exact: true });
}
function prefixVisible(options: CreateOptions): string {
  return options.prefix === ''
    ? PREFIX_EMPTY
    : `${options.prefix}${ADDRESS_SUFFIX}${ADDRESS_DOMAIN}`;
}
function prefixButton(options: CreateOptions) {
  return lineButton(LABEL_EDIT_PREFIX, prefixVisible(options));
}
function noteButton(options: CreateOptions) {
  return lineButton(LABEL_EDIT_NOTE, options.note === '' ? NOTE_PLACEHOLDER : options.note);
}
function domainButton(options: CreateOptions) {
  return lineButton(LABEL_EDIT_DOMAIN, options.domain === '' ? DOMAIN_PLACEHOLDER : options.domain);
}

function domClick(element: Element): void {
  if (!(element instanceof HTMLElement)) throw new Error('Not an HTML element');
  element.click();
}

function find(container: HTMLElement, selector: string): HTMLElement | null {
  return container.querySelector<HTMLElement>(selector);
}
function need(container: HTMLElement, selector: string): HTMLElement {
  const element = find(container, selector);
  if (!element) throw new Error(`Nothing matches ${selector}`);
  return element;
}

describe('CreateBar main button', () => {
  it('is aria-disabled and titled with the reason when creating is not allowed', async () => {
    await render(<Harness spies={makeSpies()} status="not-set-up" />);

    const main = mainButton();
    await expect.element(main).toHaveAttribute('aria-disabled', 'true');
    await expect.element(main).toHaveAttribute('title', REASON_NOT_SET_UP);
  });

  it('is enabled and untitled when nothing forbids creating', async () => {
    await render(<Harness spies={makeSpies()} />);

    const main = mainButton();
    await expect.element(main).toHaveAttribute('aria-disabled', 'false');
    await expect.element(main).not.toHaveAttribute('title');
    await expect.element(main).not.toHaveAttribute('aria-describedby');
  });

  it('is described by the visually hidden reason element', async () => {
    const { container } = await render(<Harness spies={makeSpies()} status="not-set-up" />);

    const describedBy = mainButton().element().getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    const reason = document.getElementById(describedBy ?? '');
    expect(reason).not.toBeNull();
    expect(reason?.textContent).toBe(REASON_NOT_SET_UP);
    expect(reason?.classList.contains('visually-hidden')).toBe(true);
    expect(container.contains(reason)).toBe(true);
  });

  it('calls onCreate when pressed in idle', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await userEvent.click(mainButton());

    expect(spies.onCreate).toHaveBeenCalledTimes(1);
  });

  it('calls onCreate when pressed in idle even though it is aria-disabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} status="not-set-up" />);

    // A plain DOM click: Playwright's own click would wait for an aria-disabled button to become enabled.
    domClick(mainButton().element());

    expect(spies.onCreate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['creating', CREATING],
    ['copied', COPIED],
    ['created', CREATED],
  ] as const)('does not call onCreate when pressed in %s', async (phase, name) => {
    const spies = makeSpies();
    await render(<Harness spies={spies} phase={phase} />);

    await userEvent.click(mainButton(name));

    expect(spies.onCreate).not.toHaveBeenCalled();
  });
});

describe('CreateBar chevron', () => {
  it('toggles aria-expanded with the open state', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await expect.element(chevron()).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(chevron());

    expect(spies.onToggleOpen).toHaveBeenCalledTimes(1);
    await expect.element(chevron()).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(chevron());

    expect(spies.onToggleOpen).toHaveBeenCalledTimes(2);
    await expect.element(chevron()).toHaveAttribute('aria-expanded', 'false');
  });

  it('names the panel in aria-controls only while the panel is shown', async () => {
    const { container } = await render(<Harness spies={makeSpies()} />);
    await expect.element(chevron()).not.toHaveAttribute('aria-controls');
    expect(find(container, '.create__panel')).toBeNull();

    await userEvent.click(chevron());

    const panel = need(container, '.create__panel');
    expect(panel.id).not.toBe('');
    await expect.element(chevron()).toHaveAttribute('aria-controls', panel.id);

    await userEvent.click(chevron());

    await expect.element(chevron()).not.toHaveAttribute('aria-controls');
  });

  it('is aria-disabled and ignores presses when the connection forbids creating', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} status="not-set-up" />);

    const button = chevron();
    await expect.element(button).toHaveAttribute('aria-disabled', 'true');
    await expect.element(button).toHaveAttribute('title', REASON_NOT_SET_UP);
    const describedBy = button.element().getAttribute('aria-describedby');
    expect(document.getElementById(describedBy ?? '')?.textContent).toBe(REASON_NOT_SET_UP);

    domClick(button.element());

    expect(spies.onToggleOpen).not.toHaveBeenCalled();
  });

  it('leaves the chevron enabled when only the form is invalid', async () => {
    await render(<Harness spies={makeSpies()} options={BAD_PREFIX_OPTIONS} />);

    await expect
      .element(
        mainButton(`${CREATE_VERB} ${BAD_PREFIX_OPTIONS.prefix}${ADDRESS_SUFFIX}${ADDRESS_DOMAIN}`),
      )
      .toHaveAttribute('title', REASON_PREFIX);
    await expect.element(chevron()).toHaveAttribute('aria-disabled', 'false');
    await expect.element(chevron()).not.toHaveAttribute('title');
    await expect.element(chevron()).not.toHaveAttribute('aria-describedby');
  });

  it('keeps the panel hidden when the chevron is disabled even though open is true', async () => {
    const { container } = await render(
      <Harness spies={makeSpies()} status="not-set-up" initialOpen />,
    );

    await expect.element(chevron()).toHaveAttribute('aria-expanded', 'false');
    await expect.element(chevron()).not.toHaveAttribute('aria-controls');
    expect(find(container, '.create__panel')).toBeNull();
  });

  it('does nothing when pressed while creating', async () => {
    const spies = makeSpies();
    const { container } = await render(<Harness spies={spies} phase="creating" initialOpen />);

    await userEvent.click(chevron());

    expect(spies.onToggleOpen).not.toHaveBeenCalled();
    await expect.element(chevron()).toHaveAttribute('aria-expanded', 'true');
    expect(find(container, '.create__panel')).not.toBeNull();
  });
});

describe('CreateBar panel', () => {
  it('shows three lines, each button named by its action and its visible text', async () => {
    const { container } = await render(
      <Harness spies={makeSpies()} options={FILLED_OPTIONS} initialOpen />,
    );

    expect(container.querySelectorAll('.create__panel .create-line')).toHaveLength(3);
    const prefix = prefixButton(FILLED_OPTIONS);
    const note = noteButton(FILLED_OPTIONS);
    const domain = domainButton(FILLED_OPTIONS);
    await expect.element(prefix).toBeVisible();
    await expect.element(note).toBeVisible();
    await expect.element(domain).toBeVisible();
    expect(prefix.element().textContent).toBe(prefixVisible(FILLED_OPTIONS));
    expect(note.element().textContent).toBe(FILLED_OPTIONS.note);
    expect(domain.element().textContent).toBe(FILLED_OPTIONS.domain);
  });

  it('shows the placeholders as the visible text of empty lines', async () => {
    await render(<Harness spies={makeSpies()} options={EMPTY_OPTIONS} initialOpen />);

    const prefix = prefixButton(EMPTY_OPTIONS);
    const note = noteButton(EMPTY_OPTIONS);
    const domain = domainButton(EMPTY_OPTIONS);
    await expect.element(prefix).toBeVisible();
    await expect.element(note).toBeVisible();
    await expect.element(domain).toBeVisible();
    expect(prefix.element().textContent).toBe(PREFIX_EMPTY);
    expect(note.element().textContent).toBe(NOTE_PLACEHOLDER);
    expect(domain.element().textContent).toBe(DOMAIN_PLACEHOLDER);
  });

  it('shows no field while no line is being edited', async () => {
    await render(<Harness spies={makeSpies()} options={FILLED_OPTIONS} initialOpen />);

    await expect.element(prefixButton(FILLED_OPTIONS)).toBeVisible();
    expect(page.getByRole('textbox').elements()).toEqual([]);
  });

  it.each([
    ['prefix', LABEL_PREFIX_FIELD, [noteButton, domainButton], prefixButton],
    ['note', LABEL_NOTE_FIELD, [prefixButton, domainButton], noteButton],
    ['domain', LABEL_DOMAIN_FIELD, [prefixButton, noteButton], domainButton],
  ] as const)(
    'shows a field labelled for the %s line only, and keeps the other two as buttons',
    async (editing, fieldLabel, others, editedButton) => {
      await render(
        <Harness
          spies={makeSpies()}
          options={FILLED_OPTIONS}
          initialOpen
          initialEditing={editing}
        />,
      );

      await expect
        .element(page.getByRole('textbox', { name: fieldLabel, exact: true }))
        .toBeVisible();
      expect(page.getByRole('textbox').elements()).toHaveLength(1);
      const [first, second] = others;
      await expect.element(first(FILLED_OPTIONS)).toBeVisible();
      await expect.element(second(FILLED_OPTIONS)).toBeVisible();
      await expect.element(editedButton(FILLED_OPTIONS)).not.toBeInTheDocument();
    },
  );

  it('puts the main button, the chevron, then the three line buttons in the tab order', async () => {
    await render(<Harness spies={makeSpies()} options={FILLED_OPTIONS} initialOpen />);
    await expect.element(domainButton(FILLED_OPTIONS)).toBeVisible();

    await userEvent.tab();
    await expect.element(mainButton()).toHaveFocus();
    await userEvent.tab();
    await expect.element(chevron()).toHaveFocus();
    await userEvent.tab();
    await expect.element(prefixButton(FILLED_OPTIONS)).toHaveFocus();
    await userEvent.tab();
    await expect.element(noteButton(FILLED_OPTIONS)).toHaveFocus();
    await userEvent.tab();
    await expect.element(domainButton(FILLED_OPTIONS)).toHaveFocus();
  });

  it.each([
    ['prefix', LABEL_EDIT_PREFIX],
    ['note', LABEL_EDIT_NOTE],
    ['domain', LABEL_EDIT_DOMAIN],
  ] as const)(
    'blocks editing the %s line while a create runs by marking its button aria-disabled',
    async (_field, action) => {
      await render(
        <Harness spies={makeSpies()} options={FILLED_OPTIONS} phase="creating" initialOpen />,
      );

      const buttons = page
        .getByRole('button')
        .elements()
        .filter((element) => element.getAttribute('aria-label')?.startsWith(`${action}: `));
      expect(buttons).toHaveLength(1);
      expect(buttons[0]?.getAttribute('aria-disabled')).toBe('true');
    },
  );

  it('lets the line buttons be pressed when no create runs', async () => {
    await render(<Harness spies={makeSpies()} options={FILLED_OPTIONS} initialOpen />);

    await userEvent.click(noteButton(FILLED_OPTIONS));

    await expect
      .element(page.getByRole('textbox', { name: LABEL_NOTE_FIELD, exact: true }))
      .toHaveFocus();
  });
});

describe('CreateBar phase labels', () => {
  it('shows the spinner and the creating label while creating', async () => {
    const { container } = await render(<Harness spies={makeSpies()} phase="creating" />);

    await expect.element(mainButton(CREATING)).toBeVisible();
    expect(find(container, '.create__main .create__spin')).not.toBeNull();
  });

  it.each([
    ['copied', COPIED],
    ['created', CREATED],
  ] as const)('shows the %s label without a spinner', async (phase, label) => {
    const { container } = await render(<Harness spies={makeSpies()} phase={phase} />);

    await expect.element(mainButton(label)).toBeVisible();
    expect(find(container, '.create__spin')).toBeNull();
  });

  it.each([
    ['creating', CREATING],
    ['copied', COPIED],
    ['created', CREATED],
  ] as const)('marks the main button inert in %s', async (phase, name) => {
    await render(<Harness spies={makeSpies()} phase={phase} />);

    await expect.element(mainButton(name)).toHaveClass('create__button--inert');
  });

  it('does not mark the main button inert in idle', async () => {
    await render(<Harness spies={makeSpies()} />);

    await expect.element(mainButton()).not.toHaveClass('create__button--inert');
  });

  it('announces the create through the output element only while creating', async () => {
    const spies = makeSpies();
    const view = await render(<Harness spies={spies} phase="creating" />);

    await expect.element(page.getByRole('status')).toHaveTextContent(CREATING_ANNOUNCE);

    await view.rerender(<Harness spies={spies} phase="created" />);

    await expect.element(mainButton(CREATED)).toBeVisible();
    expect(page.getByRole('status').element().textContent).toBe('');
  });

  it('shows the plain New alias label when the prefix is empty', async () => {
    await render(<Harness spies={makeSpies()} options={EMPTY_OPTIONS} />);

    await expect.element(mainButton(NEW_ALIAS)).toBeVisible();
  });
});

describe('CreateBar messages', () => {
  it('shows the prefix problem when the view reports one', async () => {
    await render(<Harness spies={makeSpies()} options={BAD_PREFIX_OPTIONS} initialOpen />);

    await expect.element(page.getByText(PREFIX_PROBLEM, { exact: true })).toBeVisible();
  });

  it('shows no prefix problem for a valid prefix', async () => {
    await render(<Harness spies={makeSpies()} initialOpen />);

    await expect.element(prefixButton(DEFAULT_OPTIONS)).toBeVisible();
    await expect.element(page.getByText(PREFIX_PROBLEM, { exact: true })).not.toBeInTheDocument();
  });

  it('shows the domain problem only when domainFlagged is true', async () => {
    const spies = makeSpies();
    const view = await render(<Harness spies={spies} options={BAD_DOMAIN_OPTIONS} initialOpen />);
    await expect.element(domainButton(BAD_DOMAIN_OPTIONS)).toBeVisible();
    await expect.element(page.getByText(DOMAIN_PROBLEM, { exact: true })).not.toBeInTheDocument();

    await view.rerender(<Harness spies={spies} options={BAD_DOMAIN_OPTIONS} domainFlagged />);

    await expect.element(page.getByText(DOMAIN_PROBLEM, { exact: true })).toBeVisible();
  });

  it('shows the Trimmed line when trimmed is true and no domain problem shows', async () => {
    await render(<Harness spies={makeSpies()} initialOpen trimmed />);

    await expect.element(page.getByText(TRIMMED, { exact: true })).toBeVisible();
  });

  it('shows the Trimmed line when the domain is invalid but not flagged', async () => {
    await render(<Harness spies={makeSpies()} options={BAD_DOMAIN_OPTIONS} initialOpen trimmed />);

    await expect.element(page.getByText(TRIMMED, { exact: true })).toBeVisible();
    await expect.element(page.getByText(DOMAIN_PROBLEM, { exact: true })).not.toBeInTheDocument();
  });

  it('shows the domain problem instead of the Trimmed line when both apply', async () => {
    await render(
      <Harness
        spies={makeSpies()}
        options={BAD_DOMAIN_OPTIONS}
        initialOpen
        trimmed
        domainFlagged
      />,
    );

    await expect.element(page.getByText(DOMAIN_PROBLEM, { exact: true })).toBeVisible();
    await expect.element(page.getByText(TRIMMED, { exact: true })).not.toBeInTheDocument();
  });

  it('hides the Trimmed line when trimmed is false', async () => {
    await render(<Harness spies={makeSpies()} initialOpen />);

    await expect.element(domainButton(DEFAULT_OPTIONS)).toBeVisible();
    await expect.element(page.getByText(TRIMMED, { exact: true })).not.toBeInTheDocument();
  });
});

describe('CreateBar failure footer', () => {
  it('shows an alert when an error is set and no create runs', async () => {
    await render(<Harness spies={makeSpies()} error={{ seq: 1 }} />);

    await expect.element(page.getByRole('alert')).toHaveTextContent(CREATE_FAILED);
  });

  it('shows no alert without an error', async () => {
    await render(<Harness spies={makeSpies()} />);

    await expect.element(mainButton()).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no alert while creating, and shows it again once the create ends', async () => {
    const spies = makeSpies();
    const view = await render(<Harness spies={spies} phase="creating" error={{ seq: 1 }} />);
    await expect.element(mainButton(CREATING)).toBeVisible();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();

    await view.rerender(<Harness spies={spies} phase="idle" error={{ seq: 1 }} />);

    await expect.element(page.getByRole('alert')).toBeInTheDocument();
  });

  it('replaces the alert element when error.seq changes and keeps it when it does not', async () => {
    const spies = makeSpies();
    const view = await render(<Harness spies={spies} error={{ seq: 1 }} />);
    const first = page.getByRole('alert').element();

    await view.rerender(<Harness spies={spies} error={{ seq: 1 }} />);
    expect(page.getByRole('alert').element()).toBe(first);

    await view.rerender(<Harness spies={spies} error={{ seq: 2 }} />);

    const second = page.getByRole('alert').element();
    expect(second).not.toBe(first);
    expect(first.isConnected).toBe(false);
  });

  it('calls onErrorEnd when the footer itself finishes its animation', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} error={{ seq: 1 }} />);

    page
      .getByRole('alert')
      .element()
      .dispatchEvent(new AnimationEvent('animationend', { bubbles: true }));

    expect(spies.onErrorEnd).toHaveBeenCalledTimes(1);
  });

  it('ignores an animationend that bubbles up from a child of the footer', async () => {
    const spies = makeSpies();
    const { container } = await render(<Harness spies={spies} error={{ seq: 1 }} />);
    await expect.element(page.getByRole('alert')).toBeInTheDocument();

    need(container, '.create__failure-text').dispatchEvent(
      new AnimationEvent('animationend', { bubbles: true }),
    );

    expect(spies.onErrorEnd).not.toHaveBeenCalled();
  });
});

describe('CreateBar root classes', () => {
  it.each([
    {
      name: 'neither the panel nor the failure shows',
      open: false,
      error: false,
      attached: false,
      failing: false,
    },
    { name: 'only the panel shows', open: true, error: false, attached: true, failing: false },
    { name: 'only the failure shows', open: false, error: true, attached: true, failing: false },
    {
      name: 'the panel and the failure both show',
      open: true,
      error: true,
      attached: true,
      failing: true,
    },
  ])('has attached=$attached and failing=$failing when $name', async (c) => {
    const { container } = await render(
      <Harness spies={makeSpies()} initialOpen={c.open} error={c.error ? { seq: 1 } : null} />,
    );

    await expect.element(mainButton()).toBeVisible();
    const root = need(container, '.create');
    expect(root.classList.contains('create--attached')).toBe(c.attached);
    expect(root.classList.contains('create--failing')).toBe(c.failing);
  });

  it('is not attached when open is true but the chevron is disabled', async () => {
    const { container } = await render(
      <Harness spies={makeSpies()} status="not-set-up" initialOpen />,
    );

    await expect.element(chevron()).toBeVisible();
    const root = need(container, '.create');
    expect(root.classList.contains('create--attached')).toBe(false);
    expect(root.classList.contains('create--failing')).toBe(false);
  });
});
