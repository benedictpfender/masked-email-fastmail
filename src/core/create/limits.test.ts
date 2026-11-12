import { describe, expect, it } from 'vitest';
import { MAX_NOTE, MAX_PREFIX, PREFIX_PATTERN, stripToPrefix } from './limits';
import { PREFIX_PROBLEM } from './wording';

describe('limits', () => {
  it('has the note and prefix limits', () => {
    expect(MAX_NOTE).toBe(200);
    expect(MAX_PREFIX).toBe(64);
  });
});

describe('PREFIX_PATTERN', () => {
  it.each([
    ['one character', 'a'],
    ['the longest prefix', 'a'.repeat(64)],
    ['digits and underscores', '0_9_z'],
  ])('accepts %s', (_name, prefix) => {
    expect(PREFIX_PATTERN.test(prefix)).toBe(true);
  });

  it.each([
    ['nothing', ''],
    ['one character too many', 'a'.repeat(65)],
    ['upper case', 'Github'],
    ['a hyphen', 'my-site'],
    ['a dot', 'my.site'],
    ['a space', 'my site'],
    ['a trailing newline', 'github\n'],
    ['non-ASCII letters', 'café'],
  ])('rejects %s', (_name, prefix) => {
    expect(PREFIX_PATTERN.test(prefix)).toBe(false);
  });
});

describe('stripToPrefix', () => {
  it('keeps only a-z, 0-9 and _', () => {
    expect(stripToPrefix('my-site.example!_1')).toBe('mysiteexample_1');
  });

  it('drops upper case and non-ASCII characters rather than converting them', () => {
    expect(stripToPrefix('GitHub café')).toBe('itubcaf');
  });

  it('gives an empty string when nothing is left', () => {
    expect(stripToPrefix('---')).toBe('');
    expect(stripToPrefix('')).toBe('');
  });

  it('cuts to the longest prefix after stripping', () => {
    expect(stripToPrefix('a'.repeat(100))).toBe('a'.repeat(64));
    expect(stripToPrefix(`${'-'.repeat(10)}${'b'.repeat(70)}`)).toBe('b'.repeat(64));
  });

  it('gives something PREFIX_PATTERN accepts whenever it is not empty', () => {
    expect(PREFIX_PATTERN.test(stripToPrefix('x'.repeat(80) + '-.'))).toBe(true);
  });
});

describe('PREFIX_PROBLEM', () => {
  it('names the longest prefix', () => {
    expect(PREFIX_PROBLEM).toBe('Letters, numbers and _ only (max 64)');
  });
});
