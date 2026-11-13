import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { RowNote } from './RowNote';
import './AliasRow.css';

function makeSpies() {
  return {
    onStart: vi.fn<() => void>(),
    onSave: vi.fn<(text: string) => void>(),
  };
}
type Spies = ReturnType<typeof makeSpies>;

interface HarnessProps {
  spies: Spies;
  initial?: string;
  onParentKeyDown?: () => void;
}

/** Keeps the note the way the list does: a save changes the stored value. */
function Harness({ spies, initial = 'Receipts', onParentKeyDown }: HarnessProps) {
  const [value, setValue] = useState(initial);
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- the test's stand-in for an ancestor that listens for keys
    <div
      onKeyDown={() => {
        onParentKeyDown?.();
      }}
    >
      <RowNote
        value={value}
        onStart={spies.onStart}
        onSave={(text) => {
          spies.onSave(text);
          setValue(text);
        }}
      />
      <button type="button">Other</button>
    </div>
  );
}

function textButton(name = 'Edit note: Receipts') {
  return page.getByRole('button', { name, exact: true });
}
function field() {
  return page.getByRole('textbox', { name: 'Note', exact: true });
}
function otherButton() {
  return page.getByRole('button', { name: 'Other', exact: true });
}

function inputElement(): HTMLInputElement {
  const element = field().element();
  if (!(element instanceof HTMLInputElement)) throw new Error('The field is not an input');
  return element;
}

async function startEditing(): Promise<void> {
  await userEvent.click(textButton());
  await expect.element(field()).toHaveFocus();
}

describe('RowNote', () => {
  it('names the button with the action and the visible note', async () => {
    await render(<Harness spies={makeSpies()} />);

    await expect.element(textButton()).toBeVisible();
    expect(textButton().element().textContent).toBe('Receipts');
  });

  it('shows "Add a note" for an empty note, in the name too', async () => {
    await render(<Harness spies={makeSpies()} initial="" />);

    const button = textButton('Edit note: Add a note');
    await expect.element(button).toBeVisible();
    expect(button.element().textContent).toBe('Add a note');
  });

  it('opens a 30 px field, focused with the whole note selected, and reports the start', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);

    await startEditing();

    expect(spies.onStart).toHaveBeenCalledTimes(1);
    const input = inputElement();
    expect(input.value).toBe('Receipts');
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe('Receipts'.length);
    const box = input.closest('.row-note--field');
    expect(box?.getBoundingClientRect().height).toBe(30);
  });

  it('saves the trimmed text on Enter, once, and returns focus to the button', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.keyboard('  Newsletter  {Enter}');

    await expect.element(textButton('Edit note: Newsletter')).toHaveFocus();
    expect(spies.onSave).toHaveBeenCalledTimes(1);
    expect(spies.onSave).toHaveBeenCalledWith('Newsletter');
  });

  it('saves on blur and leaves focus where the user moved it', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.keyboard('Shop');
    await userEvent.click(otherButton());

    await expect.element(otherButton()).toHaveFocus();
    expect(spies.onSave).toHaveBeenCalledTimes(1);
    expect(spies.onSave).toHaveBeenCalledWith('Shop');
    await expect.element(textButton('Edit note: Shop')).toBeVisible();
  });

  it('cancels on Esc: nothing is saved, the note stays and focus returns to the button', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.keyboard('Something else{Escape}');

    await expect.element(textButton()).toHaveFocus();
    expect(spies.onSave).not.toHaveBeenCalled();
    expect(textButton().element().textContent).toBe('Receipts');
  });

  it.each(['Enter', 'Escape'])(
    '%s has its default prevented and does not reach a parent or the document',
    async (key) => {
      const onParentKeyDown = vi.fn<() => void>();
      const documentKeys: string[] = [];
      const onDocumentKeyDown = (event: KeyboardEvent) => {
        documentKeys.push(event.key);
      };
      document.addEventListener('keydown', onDocumentKeyDown);
      try {
        await render(<Harness spies={makeSpies()} onParentKeyDown={onParentKeyDown} />);
        await startEditing();
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });

        inputElement().dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
        await expect.element(textButton()).toBeVisible();
        expect(onParentKeyDown).not.toHaveBeenCalled();
        expect(documentKeys).toEqual([]);
      } finally {
        document.removeEventListener('keydown', onDocumentKeyDown);
      }
    },
  );

  it.each([
    ['nothing was typed', 'Receipts'],
    ['only whitespace was added', '  Receipts  '],
  ])('saves nothing for an unchanged note: %s', async (_name, typed) => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.fill(field(), typed);
    await userEvent.keyboard('{Enter}');

    await expect.element(textButton()).toHaveFocus();
    expect(spies.onSave).not.toHaveBeenCalled();
  });

  it('saves nothing on blur when the note is unchanged', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.click(otherButton());

    await expect.element(textButton()).toBeVisible();
    expect(spies.onSave).not.toHaveBeenCalled();
  });

  it('saves an empty note when the text is cleared', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();

    await userEvent.keyboard('{Backspace}{Enter}');

    expect(spies.onSave).toHaveBeenCalledTimes(1);
    expect(spies.onSave).toHaveBeenCalledWith('');
    await expect.element(textButton('Edit note: Add a note')).toBeVisible();
  });

  it('can be edited a second time', async () => {
    const spies = makeSpies();
    await render(<Harness spies={spies} />);
    await startEditing();
    await userEvent.keyboard('One{Enter}');
    await expect.element(textButton('Edit note: One')).toHaveFocus();

    await userEvent.click(textButton('Edit note: One'));
    await expect.element(field()).toHaveFocus();
    await userEvent.keyboard('Two{Enter}');

    expect(spies.onSave.mock.calls).toEqual([['One'], ['Two']]);
    expect(spies.onStart).toHaveBeenCalledTimes(2);
  });

  it.each(['Enter', 'Escape'])(
    '%s that belongs to an IME composition does not end the edit',
    async (key) => {
      const spies = makeSpies();
      await render(<Harness spies={spies} />);
      await startEditing();
      await userEvent.keyboard('x');
      const event = new KeyboardEvent('keydown', {
        key,
        isComposing: true,
        bubbles: true,
        cancelable: true,
      });

      inputElement().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(spies.onSave).not.toHaveBeenCalled();
      await expect.element(field()).toHaveFocus();
      expect(inputElement().value).toBe('x');
    },
  );

  describe('the counter', () => {
    it('is hidden below 180 characters and shows the count from 180', async () => {
      await render(<Harness spies={makeSpies()} initial="" />);
      await userEvent.click(textButton('Edit note: Add a note'));
      await expect.element(field()).toHaveFocus();

      await userEvent.fill(field(), 'a'.repeat(179));
      expect(page.getByText(/ \/ 200$/).elements()).toEqual([]);

      await userEvent.fill(field(), 'a'.repeat(180));
      await expect.element(page.getByText('180 / 200')).toBeVisible();
      expect(page.getByText('Notes can be up to 200 characters').elements()).toEqual([]);
    });

    it('stops at 200 characters and then says so', async () => {
      await render(<Harness spies={makeSpies()} initial="" />);
      await userEvent.click(textButton('Edit note: Add a note'));
      await expect.element(field()).toHaveFocus();
      expect(inputElement().maxLength).toBe(200);

      await userEvent.fill(field(), 'a'.repeat(199));
      await userEvent.keyboard('bc');

      expect(inputElement().value).toBe(`${'a'.repeat(199)}b`);
      await expect.element(page.getByText('200 / 200')).toBeVisible();
      await expect.element(page.getByText('Notes can be up to 200 characters')).toBeVisible();
    });

    it('is described by the field only while it shows', async () => {
      await render(<Harness spies={makeSpies()} initial="" />);
      await userEvent.click(textButton('Edit note: Add a note'));
      await expect.element(field()).toHaveFocus();
      expect(inputElement().hasAttribute('aria-describedby')).toBe(false);

      await userEvent.fill(field(), 'a'.repeat(180));

      const describedBy = inputElement().getAttribute('aria-describedby');
      expect(describedBy).not.toBeNull();
      expect(document.getElementById(describedBy ?? '')?.textContent).toContain('180 / 200');
    });
  });
});
