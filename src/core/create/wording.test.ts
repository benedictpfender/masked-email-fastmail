import { describe, expect, it } from 'vitest';
import {
  ADDRESS_SUFFIX,
  CREATE_VERB,
  DOMAIN_PLACEHOLDER,
  LABEL_EDIT_DOMAIN,
  LABEL_EDIT_NOTE,
  LABEL_EDIT_PREFIX,
  lineButtonName,
  PREFIX_EMPTY,
} from './wording';

describe('lineButtonName', () => {
  it('puts the action first and the visible text verbatim after it', () => {
    expect(lineButtonName(LABEL_EDIT_NOTE, 'Receipts')).toBe('Edit note: Receipts');
    expect(lineButtonName(LABEL_EDIT_PREFIX, `github${ADDRESS_SUFFIX}fastmail.com`)).toBe(
      'Edit address prefix: github.xxxxx@fastmail.com',
    );
    expect(lineButtonName(LABEL_EDIT_PREFIX, PREFIX_EMPTY)).toBe(
      'Edit address prefix: Fastmail picks the address',
    );
    expect(lineButtonName(LABEL_EDIT_DOMAIN, DOMAIN_PLACEHOLDER)).toBe(
      'Edit linked domain: No site · type a domain',
    );
  });

  it('keeps the text unchanged even when it contains punctuation or spaces', () => {
    const visible = '  a: b  ';
    expect(lineButtonName('Edit note', visible).endsWith(visible)).toBe(true);
  });
});

describe('CREATE_VERB', () => {
  it('is the word on the Create button', () => {
    expect(CREATE_VERB).toBe('Create');
  });
});
