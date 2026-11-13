import { describe, expect, it } from 'vitest';
import type { MaskedEmail } from '../types';
import { failureNotices, SEEN_AFTER_MS } from './notice';
import type { ChangeKind, ChangeRecord, ChangeRecords } from './types';

function alias(id: string, email = `${id}@fastmail.com`): MaskedEmail {
  return {
    id,
    email,
    state: 'enabled',
    forDomain: '',
    description: 'note',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
  };
}

function failed(kind: ChangeKind = 'disable', at = 1, extra: Partial<ChangeRecord> = {}) {
  return { kind, patch: {}, status: 'failed', at, ...extra } satisfies ChangeRecord;
}

interface Input {
  records: ChangeRecords;
  aliases?: readonly MaskedEmail[];
  ignore?: ReadonlySet<string>;
  rendered?: ReadonlySet<string>;
  visible?: ReadonlyMap<string, boolean>;
}

function run({ records, aliases, ignore, rendered, visible }: Input) {
  return failureNotices({
    records,
    aliases: aliases ?? Object.keys(records).map((id) => alias(id)),
    ignore: ignore ?? new Set(),
    rendered: rendered ?? new Set(),
    visible: visible ?? new Map(),
  });
}

describe('SEEN_AFTER_MS', () => {
  it('is 9 seconds', () => {
    expect(SEEN_AFTER_MS).toBe(9_000);
  });
});

describe('failureNotices', () => {
  it('gives bar null and nothing on screen when no failure is owed', () => {
    expect(run({ records: {} })).toEqual({ bar: null, onScreen: [] });
  });

  it('a seen record is never owed', () => {
    const records = { a: failed('disable', 1, { seen: true }) };
    expect(run({ records, rendered: new Set(['a']), visible: new Map([['a', true]]) })).toEqual({
      bar: null,
      onScreen: [],
    });
    expect(run({ records }).bar).toBeNull();
  });

  it('a record without the seen field counts as unseen', () => {
    const records = { a: failed() };
    expect(run({ records }).bar?.ids).toEqual(['a']);
  });

  it('a pending record is ignored', () => {
    const records: ChangeRecords = { a: { kind: 'disable', patch: {}, status: 'pending', at: 1 } };
    expect(run({ records })).toEqual({ bar: null, onScreen: [] });
  });

  it('a record whose alias is not cached is dropped', () => {
    const records = { a: failed(), b: failed() };
    const result = run({ records, aliases: [alias('b')] });
    expect(result.bar?.ids).toEqual(['b']);
  });

  it('an ignored id is dropped', () => {
    const records = { a: failed(), b: failed() };
    const result = run({
      records,
      ignore: new Set(['a']),
      rendered: new Set(['a']),
      visible: new Map([['a', true]]),
    });
    expect(result.bar?.ids).toEqual(['b']);
    expect(result.onScreen).toEqual([]);
  });

  it('a rendered id with visibility true goes to onScreen and not to the bar', () => {
    const result = run({
      records: { a: failed() },
      rendered: new Set(['a']),
      visible: new Map([['a', true]]),
    });
    expect(result).toEqual({ bar: null, onScreen: ['a'] });
  });

  it('a rendered id with visibility false goes to the bar', () => {
    const result = run({
      records: { a: failed() },
      rendered: new Set(['a']),
      visible: new Map([['a', false]]),
    });
    expect(result.bar?.ids).toEqual(['a']);
    expect(result.onScreen).toEqual([]);
  });

  it('a rendered id with no answer yet goes to neither', () => {
    const result = run({ records: { a: failed() }, rendered: new Set(['a']) });
    expect(result).toEqual({ bar: null, onScreen: [] });
  });

  it('an id that is not rendered goes to the bar', () => {
    const result = run({ records: { a: failed() }, visible: new Map([['a', true]]) });
    expect(result.bar?.ids).toEqual(['a']);
    expect(result.onScreen).toEqual([]);
  });

  it('one owed failure reads "Couldn’t restore github.x7p2q"', () => {
    const result = run({
      records: { a: failed('restore') },
      aliases: [alias('a', 'github.x7p2q@fastmail.com')],
    });
    expect(result.bar?.text).toBe('Couldn’t restore github.x7p2q');
  });

  it('two read "2 changes didn’t save"', () => {
    const result = run({ records: { a: failed('disable'), b: failed('delete') } });
    expect(result.bar?.text).toBe('2 changes didn’t save');
  });

  it('ids are ordered by at, then id', () => {
    const records = { c: failed('note', 5), b: failed('note', 7), a: failed('note', 7) };
    expect(run({ records }).bar?.ids).toEqual(['c', 'a', 'b']);
  });

  it('orders the on-screen ids the same way', () => {
    const records = { b: failed('note', 2), a: failed('note', 2), c: failed('note', 1) };
    const result = run({
      records,
      rendered: new Set(['a', 'b', 'c']),
      visible: new Map([
        ['a', true],
        ['b', true],
        ['c', true],
      ]),
    });
    expect(result.onScreen).toEqual(['c', 'a', 'b']);
  });

  it('key changes when an id or its at changes', () => {
    const base = run({ records: { a: failed('note', 1), b: failed('note', 2) } }).bar?.key;
    expect(base).toBe('a@1|b@2');
    expect(run({ records: { a: failed('note', 3), b: failed('note', 2) } }).bar?.key).not.toBe(
      base,
    );
    expect(run({ records: { a: failed('note', 1), c: failed('note', 2) } }).bar?.key).not.toBe(
      base,
    );
    expect(run({ records: { a: failed('note', 1) } }).bar?.key).not.toBe(base);
  });

  it('no owed failure gives bar null', () => {
    const result = run({
      records: { a: failed() },
      rendered: new Set(['a']),
      visible: new Map([['a', true]]),
    });
    expect(result.bar).toBeNull();
  });
});
