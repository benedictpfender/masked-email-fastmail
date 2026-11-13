import { describe, expect, it } from 'vitest';
import type { ChangeKind } from './types';
import { CONFIRM_TEXT, failureText, undoText } from './wording';

describe('failureText (R113)', () => {
  it.each<[ChangeKind, string]>([
    ['enable', 'Couldn’t enable'],
    ['disable', 'Couldn’t disable'],
    ['delete', 'Couldn’t delete'],
    ['note', 'Couldn’t save note'],
    ['restore', 'Couldn’t restore'],
    ['undo', 'Couldn’t undo'],
  ])('%s reads "%s"', (kind, text) => {
    expect(failureText(kind)).toBe(text);
  });
});

describe('undoText', () => {
  it('names the deleted address', () => {
    expect(undoText('a.b@fastmail.com')).toBe('a.b@fastmail.com deleted');
  });
});

describe('CONFIRM_TEXT', () => {
  it('asks once more for an alias that still gets mail', () => {
    expect(CONFIRM_TEXT).toBe('Still getting mail. Delete anyway?');
  });
});
