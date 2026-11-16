import { describe, expect, it } from 'vitest';
import { tileColour } from '../tile';
import type { MaskedEmail, MaskedEmailState } from '../types';
import { FILTERS, type Filter } from './filter';
import { DEFAULT_SORT, type SortPrefs } from './sort';
import { buildListView, type ListGroup, type ListViewInput } from './view';

function alias(id: string, extra: Partial<MaskedEmail> = {}): MaskedEmail {
  return {
    id,
    email: `${id}@fastmail.com`,
    state: 'enabled',
    forDomain: '',
    description: '',
    lastMessageAt: null,
    createdAt: '2025-01-01T00:00:00Z',
    createdBy: 'test',
    url: null,
    ...extra,
  };
}

function input(extra: Partial<ListViewInput> = {}): ListViewInput {
  return {
    aliases: [],
    currentSite: null,
    filter: 'all',
    sort: DEFAULT_SORT,
    query: '',
    justCreatedId: null,
    ...extra,
  };
}

function group(view: ReturnType<typeof buildListView>, id: ListGroup['id']): ListGroup {
  const found = view.groups.find((g) => g.id === id);
  if (found === undefined) throw new Error(`no group ${id}`);
  return found;
}

const ids = (g: ListGroup): string[] => g.rows.map((r) => r.id);
const GH = 'https://github.com';

describe('buildListView: pool and counts', () => {
  it('never shows or counts pending aliases', () => {
    const aliases = [alias('a'), alias('p', { state: 'pending' })];
    const view = buildListView(input({ aliases }));
    expect(ids(group(view, 'other'))).toEqual(['a']);
    expect(view.counts).toEqual({ all: 1, active: 1, disabled: 0, deleted: 0 });
    const results = buildListView(input({ aliases, query: 'p@' }));
    expect(ids(group(results, 'results'))).toEqual([]);
  });

  it('counts over every alias regardless of filter', () => {
    const aliases = [
      alias('a'),
      alias('b', { state: 'disabled' }),
      alias('c', { state: 'deleted' }),
    ];
    const view = buildListView(input({ aliases, filter: 'deleted' }));
    expect(view.counts).toEqual({ all: 2, active: 1, disabled: 1, deleted: 1 });
  });

  it('sorts rows in every group with the sort prefs', () => {
    const aliases = [
      alias('a', { forDomain: GH, email: 'a@x.com' }),
      alias('c', { forDomain: GH, email: 'c@x.com' }),
      alias('b', { forDomain: GH, email: 'b@x.com' }),
      alias('z', { email: 'z@x.com' }),
      alias('y', { email: 'y@x.com' }),
    ];
    const sort: SortPrefs = { key: 'address', reversed: true };
    const view = buildListView(input({ aliases, currentSite: GH, sort }));
    expect(ids(group(view, 'site'))).toEqual(['c', 'b', 'a']);
    expect(ids(group(view, 'other'))).toEqual(['z', 'y']);
    const results = buildListView(input({ aliases, query: '@x.com', sort }));
    expect(ids(group(results, 'results'))).toEqual(['z', 'y', 'c', 'b', 'a']);
  });
});

describe('buildListView: groups mode', () => {
  it('returns Other aliases only, labelled All aliases, without a site', () => {
    const view = buildListView(input({ aliases: [alias('a')] }));
    expect(view.mode).toBe('groups');
    expect(view.groups.map((g) => g.id)).toEqual(['other']);
    const other = group(view, 'other');
    expect(other.label).toBe('All aliases');
    expect(other.tile).toBeNull();
    expect(other.collapsible).toBe(true);
    expect(other.countText).toBe('1 alias');
  });

  it("the site group's tile carries the site key", () => {
    const aliases = [alias('a', { forDomain: GH })];
    const view = buildListView(input({ aliases, currentSite: 'https://www.github.com' }));
    expect(group(view, 'site').tile?.key).toBe('github.com');
  });

  it('builds the site group with label, tile and count', () => {
    const aliases = [
      alias('a', { forDomain: GH }),
      alias('b', { forDomain: 'https://login.github.com' }),
      alias('c', { forDomain: 'https://example.org' }),
    ];
    const view = buildListView(input({ aliases, currentSite: 'https://www.github.com' }));
    expect(view.groups.map((g) => g.id)).toEqual(['site', 'other']);
    const site = group(view, 'site');
    expect(site.label).toBe('github.com');
    expect(site.tile).toEqual({
      key: 'github.com',
      letter: 'G',
      colour: tileColour('github.com'),
    });
    expect(site.collapsible).toBe(true);
    expect(site.countText).toBe('2 aliases');
    expect(site.emptyText).toBeNull();
    const other = group(view, 'other');
    expect(other.label).toBe('Other aliases');
    expect(ids(other)).toEqual(['c']);
  });

  it('puts subdomain aliases in the site group', () => {
    const aliases = [alias('sub', { forDomain: 'https://accounts.google.com' })];
    const view = buildListView(input({ aliases, currentSite: 'https://mail.google.com' }));
    expect(ids(group(view, 'site'))).toEqual(['sub']);
    expect(ids(group(view, 'other'))).toEqual([]);
  });

  it('always puts a no-site alias in Other', () => {
    const aliases = [alias('none', { forDomain: '' })];
    const view = buildListView(input({ aliases, currentSite: GH }));
    expect(ids(group(view, 'site'))).toEqual([]);
    expect(ids(group(view, 'other'))).toEqual(['none']);
  });

  it('has no site group when the current site has no key', () => {
    const aliases = [alias('a', { forDomain: GH })];
    expect(buildListView(input({ aliases, currentSite: null })).groups.map((g) => g.id)).toEqual([
      'other',
    ]);
    expect(buildListView(input({ aliases, currentSite: '' })).groups.map((g) => g.id)).toEqual([
      'other',
    ]);
  });

  it('applies the filter to the site and Other groups', () => {
    const aliases = [
      alias('a', { forDomain: GH }),
      alias('b', { forDomain: GH, state: 'disabled' }),
      alias('c', { state: 'disabled' }),
      alias('d', { state: 'deleted' }),
    ];
    const view = buildListView(input({ aliases, currentSite: GH, filter: 'disabled' }));
    expect(ids(group(view, 'site'))).toEqual(['b']);
    expect(ids(group(view, 'other'))).toEqual(['c']);
    const all = buildListView(input({ aliases, currentSite: GH }));
    expect(ids(group(all, 'site')).toSorted()).toEqual(['a', 'b']);
    expect(ids(group(all, 'other'))).toEqual(['c']);
  });

  it('counts "0 aliases" for an empty group', () => {
    const view = buildListView(input({ currentSite: GH }));
    expect(group(view, 'site').countText).toBe('0 aliases');
    expect(group(view, 'other').countText).toBe('0 aliases');
  });
});

describe('buildListView: Just created', () => {
  const aliases = [
    alias('j', { forDomain: GH }),
    alias('s', { forDomain: GH }),
    alias('o'),
    alias('p', { state: 'pending' }),
    alias('gone', { state: 'deleted' }),
  ];

  it('comes first and is excluded from the site and Other groups', () => {
    const view = buildListView(input({ aliases, currentSite: GH, justCreatedId: 'j' }));
    expect(view.groups.map((g) => g.id)).toEqual(['just-created', 'site', 'other']);
    const jc = group(view, 'just-created');
    expect(jc.label).toBe('Just created');
    expect(ids(jc)).toEqual(['j']);
    expect(jc.countText).toBe('');
    expect(jc.collapsible).toBe(false);
    expect(jc.tile).toBeNull();
    expect(jc.emptyText).toBeNull();
    expect(ids(group(view, 'site'))).toEqual(['s']);
    expect(ids(group(view, 'other'))).toEqual(['o']);
  });

  it('shows regardless of the filter', () => {
    const view = buildListView(
      input({ aliases, currentSite: GH, justCreatedId: 'j', filter: 'deleted' }),
    );
    expect(ids(group(view, 'just-created'))).toEqual(['j']);
    expect(ids(group(view, 'site'))).toEqual([]);
    expect(ids(group(view, 'other'))).toEqual(['gone']);
  });

  it('is counted by the current site group, without empty text, when it is the only one (R69)', () => {
    const only = [alias('j', { forDomain: GH }), alias('o')];
    const view = buildListView(input({ aliases: only, currentSite: GH, justCreatedId: 'j' }));
    const site = group(view, 'site');
    expect(site.countText).toBe('1 alias');
    expect(site.emptyText).toBeNull();
    expect(site.rows).toEqual([]);
    expect(ids(group(view, 'just-created'))).toEqual(['j']);
    expect(group(view, 'other').countText).toBe('1 alias');
  });

  it('is counted along with the other aliases of the current site (R69)', () => {
    const view = buildListView(input({ aliases, currentSite: GH, justCreatedId: 'j' }));
    const site = group(view, 'site');
    expect(site.countText).toBe('2 aliases');
    expect(ids(site)).toEqual(['s']);
  });

  it('leaves the site count alone when it belongs to another site (R69)', () => {
    const other = [alias('j', { forDomain: 'https://example.org' }), alias('s', { forDomain: GH })];
    const view = buildListView(input({ aliases: other, currentSite: GH, justCreatedId: 'j' }));
    expect(group(view, 'site').countText).toBe('1 alias');
    const none = buildListView(
      input({
        aliases: [alias('j', { forDomain: 'https://example.org' })],
        currentSite: GH,
        justCreatedId: 'j',
      }),
    );
    expect(group(none, 'site').countText).toBe('0 aliases');
    expect(group(none, 'site').emptyText).not.toBeNull();
  });

  it('is excluded from All aliases when it has no site and the page has none', () => {
    const list = [alias('j'), alias('o')];
    const view = buildListView(input({ aliases: list, currentSite: null, justCreatedId: 'j' }));
    expect(view.groups.map((g) => g.id)).toEqual(['just-created', 'other']);
    expect(ids(group(view, 'other'))).toEqual(['o']);
    expect(group(view, 'other').countText).toBe('1 alias');
  });

  it('gives no group for a pending or unknown alias', () => {
    for (const justCreatedId of ['p', 'nope']) {
      const view = buildListView(input({ aliases, justCreatedId }));
      expect(view.groups.map((g) => g.id)).toEqual(['other']);
    }
  });

  it('is hidden in results mode unless it matches', () => {
    const miss = buildListView(input({ aliases, justCreatedId: 'j', query: 'o@' }));
    expect(miss.groups.map((g) => g.id)).toEqual(['results']);
    expect(ids(group(miss, 'results'))).toEqual(['o']);
    const hit = buildListView(input({ aliases, justCreatedId: 'j', query: 'j@' }));
    expect(ids(group(hit, 'results'))).toEqual(['j']);
  });
});

describe('buildListView: results mode', () => {
  const aliases = [
    alias('alpha', { description: 'Shopping' }),
    alias('beta', { forDomain: 'https://shop.example.com' }),
    alias('gamma', { state: 'disabled', description: 'shop club' }),
    alias('delta', { state: 'deleted', description: 'shop old' }),
  ];

  it('returns one Results group matching the query and filter', () => {
    const view = buildListView(input({ aliases, query: '  SHOP ' }));
    expect(view.mode).toBe('results');
    expect(view.groups).toHaveLength(1);
    const results = group(view, 'results');
    expect(results.label).toBe('Results');
    expect(results.tile).toBeNull();
    expect(results.collapsible).toBe(false);
    expect(results.showsSortChip).toBe(true);
    expect(ids(results).toSorted()).toEqual(['alpha', 'beta', 'gamma']);
    expect(results.countText).toBe('3 matches');
    expect(results.emptyText).toBeNull();
    const deleted = buildListView(input({ aliases, query: 'shop', filter: 'deleted' }));
    expect(ids(group(deleted, 'results'))).toEqual(['delta']);
  });

  it('uses "1 match" for a single result', () => {
    const view = buildListView(input({ aliases, query: 'beta' }));
    expect(group(view, 'results').countText).toBe('1 match');
  });

  it('ignores the current site', () => {
    const view = buildListView(input({ aliases, query: 'beta', currentSite: GH }));
    expect(view.groups.map((g) => g.id)).toEqual(['results']);
  });

  it('words the empty text for each filter, with the trimmed query', () => {
    const expected: Record<Filter, string> = {
      all: 'No aliases match “zzz”.',
      active: 'No active aliases match “zzz”.',
      disabled: 'No disabled aliases match “zzz”.',
      deleted: 'No deleted aliases match “zzz”.',
    };
    for (const filter of FILTERS) {
      const results = group(buildListView(input({ aliases, query: ' zzz ', filter })), 'results');
      expect(results.rows).toEqual([]);
      expect(results.countText).toBe('0 matches');
      expect(results.emptyText).toBe(expected[filter]);
    }
  });
});

describe('buildListView: empty-state text', () => {
  it('words the Other group without a site', () => {
    const expected: Record<Filter, string> = {
      all: 'No aliases yet',
      active: 'No active aliases.',
      disabled: 'No disabled aliases.',
      deleted: 'No deleted aliases.',
    };
    for (const filter of FILTERS) {
      const view = buildListView(input({ filter }));
      expect(group(view, 'other').emptyText).toBe(expected[filter]);
    }
  });

  it('words the site and Other groups with a site', () => {
    const site: Record<Filter, string> = {
      all: 'No aliases for github.com yet. Create makes one and copies it.',
      active: 'No active aliases for github.com.',
      disabled: 'No disabled aliases for github.com.',
      deleted: 'No deleted aliases for github.com.',
    };
    const other: Record<Filter, string> = {
      all: 'No other aliases.',
      active: 'No other active aliases.',
      disabled: 'No other disabled aliases.',
      deleted: 'No other deleted aliases.',
    };
    for (const filter of FILTERS) {
      const view = buildListView(input({ filter, currentSite: GH }));
      expect(group(view, 'site').emptyText).toBe(site[filter]);
      expect(group(view, 'other').emptyText).toBe(other[filter]);
    }
  });

  it('is null for non-empty groups', () => {
    const view = buildListView(input({ aliases: [alias('a')] }));
    expect(group(view, 'other').emptyText).toBeNull();
  });
});

describe('buildListView: sort chip placement (R22)', () => {
  const aliases = [alias('j', { forDomain: GH }), alias('a')];

  it('sits on Other without a site', () => {
    const view = buildListView(input({ aliases }));
    expect(group(view, 'other').showsSortChip).toBe(true);
  });

  it('sits on the site group, not Other, with a site', () => {
    const view = buildListView(input({ aliases, currentSite: GH }));
    expect(group(view, 'site').showsSortChip).toBe(true);
    expect(group(view, 'other').showsSortChip).toBe(false);
  });

  it('never sits on Just created', () => {
    for (const currentSite of [null, GH]) {
      const view = buildListView(input({ aliases, currentSite, justCreatedId: 'j' }));
      expect(group(view, 'just-created').showsSortChip).toBe(false);
      expect(view.groups.filter((g) => g.showsSortChip)).toHaveLength(1);
    }
  });
});

describe('buildListView: placeholder and search label (R29)', () => {
  const state = (s: MaskedEmailState, id: string): MaskedEmail => alias(id, { state: s });

  it('counts the all total when the filter is all', () => {
    expect(buildListView(input()).placeholder).toBe('Search aliases');
    expect(buildListView(input({ aliases: [alias('a')] })).placeholder).toBe('Search 1 alias');
    const three = [alias('a'), alias('b'), state('disabled', 'c'), state('deleted', 'd')];
    expect(buildListView(input({ aliases: three })).placeholder).toBe('Search 3 aliases');
  });

  it('does not count pending aliases', () => {
    const aliases = [alias('a'), state('pending', 'p')];
    expect(buildListView(input({ aliases })).placeholder).toBe('Search 1 alias');
  });

  it('is plain "Search" under any other filter', () => {
    for (const filter of ['active', 'disabled', 'deleted'] as const) {
      expect(buildListView(input({ aliases: [alias('a')], filter })).placeholder).toBe('Search');
    }
  });

  it('names the search field after the filter', () => {
    const labels = FILTERS.map((filter) => buildListView(input({ filter })).searchLabel);
    expect(labels).toEqual([
      'Search aliases',
      'Search active aliases',
      'Search disabled aliases',
      'Search deleted aliases',
    ]);
  });
});

describe('buildListView: performance', () => {
  it('builds 500 aliases in under 50 ms (median of 5 after a warm-up)', () => {
    const aliases = Array.from({ length: 500 }, (_, i) =>
      alias(`id${i}`, {
        email: `m${i}.${(i * 7919) % 1000}@fastmail.com`,
        forDomain: i % 2 === 0 ? `https://sub${i % 10}.github.com` : `https://site${i}.example.com`,
        lastMessageAt: i % 3 === 0 ? null : new Date(1_700_000_000_000 + i * 60_000).toISOString(),
        state: i % 10 === 0 ? 'disabled' : 'enabled',
      }),
    );
    const run = (): number => {
      const start = performance.now();
      buildListView(input({ aliases, currentSite: GH, justCreatedId: 'id1' }));
      return performance.now() - start;
    };
    run();
    const times = Array.from({ length: 5 }, run).toSorted((a, b) => a - b);
    const median = times[2] ?? Infinity;
    expect(median).toBeLessThan(50);
  });
});

describe('buildListView: held rows (R108)', () => {
  const held = (...heldIds: string[]) => ({ heldIds: new Set(heldIds) });

  it('keeps a disabled alias under the Active filter, in its natural group', () => {
    const aliases = [
      alias('a', { forDomain: GH }),
      alias('b', { forDomain: GH, state: 'disabled' }),
      alias('c', { state: 'disabled' }),
    ];
    const view = buildListView(
      input({ aliases, currentSite: GH, filter: 'active', ...held('b', 'c') }),
    );
    expect(ids(group(view, 'site')).toSorted()).toEqual(['a', 'b']);
    expect(ids(group(view, 'other'))).toEqual(['c']);
    const without = buildListView(input({ aliases, currentSite: GH, filter: 'active' }));
    expect(ids(group(without, 'site'))).toEqual(['a']);
    expect(ids(group(without, 'other'))).toEqual([]);
  });

  it('keeps an enabled alias under the Disabled filter', () => {
    const aliases = [alias('a', { state: 'disabled' }), alias('b')];
    const view = buildListView(input({ aliases, filter: 'disabled', ...held('b') }));
    expect(ids(group(view, 'other')).toSorted()).toEqual(['a', 'b']);
  });

  it('keeps a deleted alias under the Active filter and a restored one under Deleted', () => {
    const aliases = [alias('a'), alias('gone', { state: 'deleted' })];
    const active = buildListView(input({ aliases, filter: 'active', ...held('gone') }));
    expect(ids(group(active, 'other')).toSorted()).toEqual(['a', 'gone']);
    const deleted = buildListView(
      input({ aliases: [alias('a'), alias('back')], filter: 'deleted', ...held('back') }),
    );
    expect(ids(group(deleted, 'other'))).toEqual(['back']);
  });

  it('keeps a note edit under a search that no longer matches, in Results', () => {
    const aliases = [
      alias('a', { description: 'Shopping' }),
      alias('b', { description: 'Work' }),
      alias('c', { description: 'Shop club' }),
    ];
    const view = buildListView(input({ aliases, query: 'shop', ...held('b') }));
    expect(view.mode).toBe('results');
    expect(ids(group(view, 'results')).toSorted()).toEqual(['a', 'b', 'c']);
    expect(group(view, 'results').countText).toBe('2 matches');
  });

  it('does not count held rows in the group headers', () => {
    const aliases = [
      alias('a', { forDomain: GH }),
      alias('b', { forDomain: GH, state: 'disabled' }),
      alias('c'),
      alias('d', { state: 'disabled' }),
    ];
    const view = buildListView(
      input({ aliases, currentSite: GH, filter: 'active', ...held('b', 'd') }),
    );
    expect(group(view, 'site').countText).toBe('1 alias');
    expect(group(view, 'site').rows).toHaveLength(2);
    expect(group(view, 'other').countText).toBe('1 alias');
    expect(group(view, 'other').rows).toHaveLength(2);
  });

  it('shows no empty text for a group that holds only a held row, and counts it as none', () => {
    const aliases = [alias('b', { state: 'disabled' })];
    const view = buildListView(input({ aliases, filter: 'active', ...held('b') }));
    const other = group(view, 'other');
    expect(ids(other)).toEqual(['b']);
    expect(other.countText).toBe('0 aliases');
    expect(other.emptyText).toBeNull();
  });

  it('leaves the filter counts and the placeholder unchanged by held rows', () => {
    const aliases = [
      alias('a'),
      alias('b', { state: 'disabled' }),
      alias('c', { state: 'deleted' }),
    ];
    const plain = buildListView(input({ aliases, filter: 'active' }));
    const withHeld = buildListView(input({ aliases, filter: 'active', ...held('b', 'c') }));
    expect(withHeld.counts).toEqual(plain.counts);
    expect(withHeld.counts).toEqual({ all: 2, active: 1, disabled: 1, deleted: 1 });
    expect(withHeld.placeholder).toBe(plain.placeholder);
  });

  it('keeps a pinned Just created alias in Just created', () => {
    const aliases = [alias('j', { forDomain: GH, state: 'disabled' }), alias('o')];
    const view = buildListView(
      input({ aliases, currentSite: GH, filter: 'active', justCreatedId: 'j', ...held('j') }),
    );
    expect(ids(group(view, 'just-created'))).toEqual(['j']);
    expect(ids(group(view, 'site'))).toEqual([]);
    expect(ids(group(view, 'other'))).toEqual(['o']);
    expect(group(view, 'site').countText).toBe('0 aliases');
  });

  it('ignores held ids that are not in the list and does not hold pending aliases', () => {
    const aliases = [alias('a'), alias('p', { state: 'pending' })];
    const view = buildListView(input({ aliases, ...held('nope', 'p') }));
    expect(ids(group(view, 'other'))).toEqual(['a']);
    const results = buildListView(input({ aliases, query: 'a@', ...held('nope', 'p') }));
    expect(ids(group(results, 'results'))).toEqual(['a']);
  });

  it('sorts held rows with the others', () => {
    const aliases = [
      alias('a', { email: 'a@x.com' }),
      alias('b', { email: 'b@x.com', state: 'disabled' }),
      alias('c', { email: 'c@x.com' }),
    ];
    const sort: SortPrefs = { key: 'address', reversed: false };
    const view = buildListView(input({ aliases, sort, filter: 'active', ...held('b') }));
    expect(ids(group(view, 'other'))).toEqual(['a', 'b', 'c']);
  });
});

describe('buildListView: leavingIds (R125)', () => {
  const held = (...heldIds: string[]) => ({ heldIds: new Set(heldIds) });

  it('a held row that no longer matches the filter is leaving', () => {
    const aliases = [
      alias('a', { forDomain: GH }),
      alias('b', { forDomain: GH, state: 'disabled' }),
      alias('c', { state: 'disabled' }),
    ];
    const view = buildListView(
      input({ aliases, currentSite: GH, filter: 'active', ...held('b', 'c') }),
    );
    expect([...view.leavingIds].toSorted()).toEqual(['b', 'c']);
  });

  it('a held row that still matches is not', () => {
    const aliases = [alias('a'), alias('b', { state: 'disabled' })];
    const view = buildListView(input({ aliases, filter: 'active', ...held('a', 'b') }));
    expect([...view.leavingIds]).toEqual(['b']);
    const all = buildListView(input({ aliases, ...held('a', 'b') }));
    expect(all.leavingIds.size).toBe(0);
  });

  it('in results mode a held row that fails the query is leaving', () => {
    const aliases = [
      alias('a', { description: 'Shopping' }),
      alias('b', { description: 'Work' }),
      alias('c', { description: 'Shop club', state: 'disabled' }),
    ];
    const view = buildListView(
      input({ aliases, query: 'shop', filter: 'active', ...held('a', 'b', 'c') }),
    );
    expect(view.mode).toBe('results');
    expect([...view.leavingIds].toSorted()).toEqual(['b', 'c']);
  });

  it('an unheld row never appears in leavingIds', () => {
    const aliases = [alias('a'), alias('b', { state: 'disabled' })];
    expect(buildListView(input({ aliases, filter: 'active' })).leavingIds.size).toBe(0);
    expect(buildListView(input({ aliases, query: 'a@' })).leavingIds.size).toBe(0);
    expect(
      buildListView(input({ aliases, filter: 'active', ...held('nope') })).leavingIds.size,
    ).toBe(0);
  });

  it('the Just created row is not leaving', () => {
    const aliases = [
      alias('j', { forDomain: GH, state: 'disabled' }),
      alias('o', { state: 'disabled' }),
    ];
    const view = buildListView(
      input({ aliases, currentSite: GH, filter: 'active', justCreatedId: 'j', ...held('j', 'o') }),
    );
    expect([...view.leavingIds]).toEqual(['o']);
  });

  it('counts still exclude held-only rows', () => {
    const aliases = [alias('a'), alias('b', { state: 'disabled' })];
    const view = buildListView(input({ aliases, filter: 'active', ...held('b') }));
    expect(group(view, 'other').countText).toBe('1 alias');
    expect(view.leavingIds.has('b')).toBe(true);
  });
});
