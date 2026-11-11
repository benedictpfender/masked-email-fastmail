import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { EditableLine } from './EditableLine';
import './CreateBar.css';

const TEXT_LABEL = 'Edit prefix';
const FIELD_LABEL = 'Prefix';
const CLEAR_LABEL = 'Clear prefix';

function makeSpies() {
  return {
    onStartEditing: vi.fn<() => void>(),
    onStopEditing: vi.fn<() => void>(),
    onCommit: vi.fn<() => void>(),
    onChange: vi.fn<(value: string) => void>(),
    onClear: vi.fn<() => void>(),
  };
}
type Spies = ReturnType<typeof makeSpies>;

interface HarnessProps {
  spies: Spies;
  initialEditing?: boolean;
  /** The parent ignores the stop request, so `editing` stays true (to observe repeated endings). */
  holdEditing?: boolean;
  disabled?: boolean;
  problem?: boolean;
  maxLength?: number;
  widthCh?: number;
  onParentKeyDown?: () => void;
}

/** Owns `editing` and `value` the way `CreateBar` does, and reports every callback to the spies. */
function Harness({
  spies,
  initialEditing = false,
  holdEditing = false,
  disabled = false,
  problem = false,
  maxLength,
  widthCh,
  onParentKeyDown,
}: HarnessProps) {
  const [editing, setEditing] = useState(initialEditing);
  const [value, setValue] = useState('hello');
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the test's stand-in for an ancestor that listens for keys
    <div
      onKeyDown={() => {
        onParentKeyDown?.();
      }}
    >
      <EditableLine
        icon={<span aria-hidden="true">@</span>}
        editing={editing}
        onStartEditing={() => {
          spies.onStartEditing();
          setEditing(true);
        }}
        onStopEditing={() => {
          spies.onStopEditing();
          if (!holdEditing) setEditing(false);
        }}
        onCommit={spies.onCommit}
        textLabel={TEXT_LABEL}
        text={<span className="create-line__label">{value}</span>}
        fieldLabel={FIELD_LABEL}
        value={value}
        onChange={(next) => {
          spies.onChange(next);
          setValue(next);
        }}
        placeholder="prefix"
        {...(maxLength === undefined ? {} : { maxLength })}
        {...(widthCh === undefined ? {} : { widthCh })}
        problem={problem}
        disabled={disabled}
        clear={{ label: CLEAR_LABEL, onClear: spies.onClear }}
      />
      <button type="button">Other</button>
    </div>
  );
}

function textButton() {
  return page.getByRole('button', { name: TEXT_LABEL, exact: true });
}
function field() {
  return page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
}
function clearButton() {
  return page.getByRole('button', { name: CLEAR_LABEL, exact: true });
}
function otherButton() {
  return page.getByRole('button', { name: 'Other', exact: true });
}

function inputElement(): HTMLInputElement {
  const element = field().element();
  if (!(element instanceof HTMLInputElement)) throw new Error('The field is not an input');
  return element;
}

function domClick(element: Element): void {
  if (!(element instanceof HTMLElement)) throw new Error('Not an HTML element');
  element.click();
}

function computed(element: Element): CSSStyleDeclaration {
  return getComputedStyle(element);
}

function labelElement(): Element {
  const label = textButton().element().querySelector('.create-line__label');
  if (!label) throw new Error('No .create-line__label rendered');
  return label;
}

function lineElement(container: HTMLElement): HTMLElement {
  const line = container.querySelector<HTMLElement>('.create-line');
  if (!line) throw new Error('No .create-line rendered');
  return line;
}

describe('EditableLine', () => {
  const documentKeys: string[] = [];
  const onDocumentKeyDown = (event: KeyboardEvent) => {
    documentKeys.push(event.key);
  };

  afterEach(() => {
    document.removeEventListener('keydown', onDocumentKeyDown);
    documentKeys.length = 0;
  });

  it('opens a focused field with the whole text selected when the text button is pressed', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await userEvent.click(textButton());

    await expect.element(field()).toHaveFocus();
    expect(spies.onStartEditing).toHaveBeenCalledTimes(1);
    const input = inputElement();
    expect(input.value).toBe('hello');
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('hello'.length);
  });

  it.each([
    ['Enter', '{Enter}'],
    ['Escape', '{Escape}'],
  ])('%s commits, ends the edit once and returns focus to the text button', async (_key, press) => {
    const spies = makeSpies();
    await render(<Harness spies={spies} initialEditing />);
    await expect.element(field()).toHaveFocus();

    await userEvent.keyboard(press);

    await expect.element(textButton()).toHaveFocus();
    expect(spies.onCommit).toHaveBeenCalledTimes(1);
    expect(spies.onStopEditing).toHaveBeenCalledTimes(1);
    expect(spies.onCommit.mock.invocationCallOrder[0]).toBeLessThan(
      spies.onStopEditing.mock.invocationCallOrder[0] ?? Number.NEGATIVE_INFINITY,
    );
  });

  it.each([
    ['Enter', '{Enter}'],
    ['Escape', '{Escape}'],
  ])('%s does not reach a keydown listener on a parent or the document', async (_key, press) => {
    const spies = makeSpies();
    const onParentKeyDown = vi.fn<() => void>();
    document.addEventListener('keydown', onDocumentKeyDown);
    await render(<Harness spies={spies} initialEditing onParentKeyDown={onParentKeyDown} />);
    await expect.element(field()).toHaveFocus();

    await userEvent.keyboard(press);

    await expect.element(textButton()).toBeVisible();
    expect(onParentKeyDown).not.toHaveBeenCalled();
    expect(documentKeys).toEqual([]);
  });

  it.each(['Enter', 'Escape'])(
    '%s has its default action prevented so that a spare-Esc handler ignores it',
    async (key) => {
      const spies = makeSpies();
      await render(<Harness spies={spies} initialEditing />);
      await expect.element(field()).toHaveFocus();

      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      inputElement().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
    },
  );

  it('passes the typed value to onChange', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} initialEditing />);
    await expect.element(field()).toHaveFocus();

    await userEvent.keyboard('!');

    expect(spies.onChange).toHaveBeenLastCalledWith('!');
    expect(inputElement().value).toBe('!');
  });

  it('can end a second edit after the first one ended', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await userEvent.click(textButton());
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(textButton()).toHaveFocus();

    await userEvent.click(textButton());
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect.element(textButton()).toHaveFocus();

    expect(spies.onStopEditing).toHaveBeenCalledTimes(2);
  });

  it('ends the edit only once when Enter is followed by a blur', async () => {
    const spies = makeSpies();
    // The parent keeps the field open, so the blur arrives on a field that has already finished.
    await render(<Harness spies={spies} initialEditing holdEditing />);
    await expect.element(field()).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    inputElement().blur();

    expect(spies.onStopEditing).toHaveBeenCalledTimes(1);
    expect(spies.onCommit).toHaveBeenCalledTimes(1);
  });

  it('ends the edit and leaves focus where it went when focus moves to another element', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} initialEditing />);
    await expect.element(field()).toHaveFocus();

    await userEvent.click(otherButton());

    await expect.element(textButton()).toBeVisible();
    await expect.element(otherButton()).toHaveFocus();
    await expect.element(textButton()).not.toHaveFocus();
    expect(spies.onCommit).toHaveBeenCalledTimes(1);
    expect(spies.onStopEditing).toHaveBeenCalledTimes(1);
  });

  it.each(['Enter', 'Escape'])(
    '%s that belongs to an IME composition does not end the edit',
    async (key) => {
      const spies = makeSpies();
      await render(<Harness spies={spies} initialEditing />);
      await expect.element(field()).toHaveFocus();

      const event = new KeyboardEvent('keydown', {
        key,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });
      inputElement().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(spies.onCommit).not.toHaveBeenCalled();
      expect(spies.onStopEditing).not.toHaveBeenCalled();
      await expect.element(field()).toHaveFocus();
    },
  );

  it('marks the text button and the clear button aria-disabled and ignores presses when disabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} disabled />);

    const text = textButton();
    const clear = clearButton();
    await expect.element(text).toHaveAttribute('aria-disabled', 'true');
    await expect.element(clear).toHaveAttribute('aria-disabled', 'true');
    await expect.element(text).not.toHaveAttribute('disabled');
    await expect.element(clear).not.toHaveAttribute('disabled');

    // A plain DOM click: Playwright's own click would wait for an aria-disabled button to become enabled.
    domClick(text.element());
    domClick(clear.element());

    expect(spies.onStartEditing).not.toHaveBeenCalled();
    expect(spies.onClear).not.toHaveBeenCalled();
    expect(page.getByRole('textbox').elements()).toEqual([]);
  });

  it('shows the default cursor on the text button and the clear button when disabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} disabled />);

    expect(computed(textButton().element()).cursor).toBe('default');
    expect(computed(clearButton().element()).cursor).toBe('default');
  });

  it('shows the pointer cursor on the text button and the clear button when enabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    expect(computed(textButton().element()).cursor).toBe('pointer');
    expect(computed(clearButton().element()).cursor).toBe('pointer');
  });

  it('changes the label underline and the clear button background on hover when enabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    const restingUnderline = computed(labelElement()).borderBottomColor;
    const restingBackground = computed(clearButton().element()).backgroundColor;

    await userEvent.hover(textButton());
    await expect.poll(() => computed(labelElement()).borderBottomColor).not.toBe(restingUnderline);

    await userEvent.hover(clearButton());
    await expect
      .poll(() => computed(clearButton().element()).backgroundColor)
      .not.toBe(restingBackground);
  });

  it('leaves the label underline and the clear button background alone on hover when disabled', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} disabled />);
    const restingUnderline = computed(labelElement()).borderBottomColor;
    const restingBackground = computed(clearButton().element()).backgroundColor;

    // A hover rule that applied would already show; give a late style recalculation a moment.
    await userEvent.hover(textButton());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(computed(labelElement()).borderBottomColor).toBe(restingUnderline);

    await userEvent.hover(clearButton());
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(computed(clearButton().element()).backgroundColor).toBe(restingBackground);
  });

  it('keeps focus in the field when the clear button is pressed while editing', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} initialEditing />);
    await expect.element(field()).toHaveFocus();

    await userEvent.click(clearButton());

    await expect.element(field()).toHaveFocus();
    expect(spies.onClear).toHaveBeenCalledTimes(1);
    expect(spies.onStopEditing).not.toHaveBeenCalled();
  });

  it('moves focus to the text button when the clear button is pressed in text mode', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await userEvent.click(clearButton());

    await expect.element(textButton()).toHaveFocus();
    expect(spies.onClear).toHaveBeenCalledTimes(1);
  });

  it('names the text button, the field and the clear button from their labels', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await expect.element(textButton()).toBeVisible();
    await expect.element(clearButton()).toBeVisible();

    await userEvent.click(textButton());

    await expect.element(field()).toBeVisible();
    await expect.element(clearButton()).toBeVisible();
  });

  it('puts maxLength and the ch width on the input', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} initialEditing maxLength={12} widthCh={7} />);

    await expect.element(field()).toBeVisible();
    const input = inputElement();
    expect(input.maxLength).toBe(12);
    expect(input.style.width).toBe('7ch');
  });

  it('adds the amber class in field mode only', async () => {
    const spies = makeSpies();
    const { container } = await render(<Harness spies={spies} problem />);

    expect(lineElement(container).classList.contains('create-line--problem')).toBe(false);

    await userEvent.click(textButton());

    await expect.element(field()).toBeVisible();
    expect(lineElement(container).classList.contains('create-line--problem')).toBe(true);
  });

  it('keeps the line the same height and position between text mode and field mode', async () => {
    const spies = makeSpies();
    const { container } = await render(<Harness spies={spies} />);
    const line = lineElement(container);
    const textBox = line.getBoundingClientRect();
    // The real stylesheet is loaded: `.create-line` is 34px high (--field-height).
    expect(textBox.height).toBe(34);

    await userEvent.click(textButton());
    await expect.element(field()).toBeVisible();

    const fieldBox = lineElement(container).getBoundingClientRect();
    expect(fieldBox.height).toBe(textBox.height);
    expect(fieldBox.top).toBe(textBox.top);
  });
});
