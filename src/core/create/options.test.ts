import { describe, expect, it } from 'vitest';
import type { ConnectionStatus } from '../connection/state';
import {
  buildCreateArgs,
  clearDomain,
  commitDomain,
  createView,
  domainProblem,
  initialOptions,
  prefixProblem,
  typeDomain,
  typeNote,
  typePrefix,
  type CreateOptions,
} from './options';
import * as wording from './wording';

const base: CreateOptions = { domain: '', prefix: '', prefixEdited: false, note: '' };
const github: CreateOptions = {
  domain: 'github.com',
  prefix: 'github',
  prefixEdited: false,
  note: '',
};

describe('initialOptions (O24, R72)', () => {
  it('defaults from the tab origin', () => {
    expect(initialOptions('https://login.github.com/x')).toEqual({
      domain: 'login.github.com',
      prefix: 'github',
      prefixEdited: false,
      note: '',
    });
  });
  it('keeps localhost, whose automatic prefix is localhost (R72)', () => {
    expect(initialOptions('http://localhost:3000')).toEqual({
      domain: 'localhost',
      prefix: 'localhost',
      prefixEdited: false,
      note: '',
    });
  });
  it('gives an empty prefix for an IP address', () => {
    const o = initialOptions('http://127.0.0.1:8080');
    expect(o.domain).toBe('127.0.0.1');
    expect(o.prefix).toBe('');
  });
  it('is blank for no tab', () => {
    expect(initialOptions(null)).toEqual(base);
  });
});

describe('domain edits and the automatic prefix (R72)', () => {
  it('typeDomain stores the raw text and the prefix follows the normalised host', () => {
    const o = typeDomain(base, 'https://www.Example.com/path');
    expect(o.domain).toBe('https://www.Example.com/path');
    expect(o.prefix).toBe('example');
    expect(o.prefixEdited).toBe(false);
  });
  it('commitDomain replaces the text with the host and reports trimming', () => {
    const typed = typeDomain(base, 'https://www.github.com/x');
    expect(commitDomain(typed)).toEqual({
      options: { ...typed, domain: 'github.com', prefix: 'github' },
      trimmed: true,
    });
  });
  it('commitDomain reports no trimming for a plain host', () => {
    const r = commitDomain(typeDomain(base, 'GitHub.com'));
    expect(r.trimmed).toBe(false);
    expect(r.options.domain).toBe('github.com');
  });
  it('clearDomain empties domain and prefix while the prefix is automatic', () => {
    const o = clearDomain(github);
    expect(o.domain).toBe('');
    expect(o.prefix).toBe('');
  });
  it('stops following once the prefix was typed', () => {
    let o = typePrefix(github, 'mine');
    o = typeDomain(o, 'gitlab.com');
    expect(o.prefix).toBe('mine');
    o = commitDomain(o).options;
    expect(o.prefix).toBe('mine');
    o = clearDomain(o);
    expect(o.prefix).toBe('mine');
    expect(o.prefixEdited).toBe(true);
  });
  it('keeps an emptied prefix empty', () => {
    let o = typePrefix(github, '');
    expect(o.prefix).toBe('');
    expect(o.prefixEdited).toBe(true);
    o = typeDomain(o, 'gitlab.com');
    expect(o.prefix).toBe('');
    o = clearDomain(o);
    expect(o.prefix).toBe('');
  });
});

describe('typePrefix (O5)', () => {
  it('lower-cases and removes all whitespace', () => {
    expect(typePrefix(base, 'Foo Bar_1').prefix).toBe('foobar_1');
    expect(typePrefix(base, ' a\tb\nc ').prefix).toBe('abc');
  });
  it('marks the prefix edited even when it equals the automatic one', () => {
    expect(typePrefix(github, 'github').prefixEdited).toBe(true);
  });
  it('does not touch the domain or note', () => {
    const o = typePrefix({ ...github, note: 'n' }, 'x');
    expect(o.domain).toBe('github.com');
    expect(o.note).toBe('n');
  });
});

describe('typeNote', () => {
  it('stores the text as typed', () => {
    expect(typeNote(base, ' hello ').note).toBe(' hello ');
  });
});

describe('prefixProblem (R75)', () => {
  it('accepts empty and valid prefixes', () => {
    expect(prefixProblem('')).toBeNull();
    expect(prefixProblem('abc_123')).toBeNull();
    expect(prefixProblem('a'.repeat(64))).toBeNull();
  });
  it.each(['a-b', 'a.b', 'A', 'a b', 'ü'])('rejects %j', (p) => {
    expect(prefixProblem(p)).toBe(wording.PREFIX_PROBLEM);
  });
  it('rejects 65 characters', () => {
    expect(prefixProblem('a'.repeat(65))).toBe(wording.PREFIX_PROBLEM);
  });
});

describe('domainProblem (R73)', () => {
  it('flags a dotless host', () => {
    expect(domainProblem('github', null)).toBe(wording.DOMAIN_PROBLEM);
  });
  it('accepts the tab host whatever its shape', () => {
    expect(domainProblem('github', 'github')).toBeNull();
  });
  it('accepts empty', () => {
    expect(domainProblem('', null)).toBeNull();
    expect(domainProblem('   ', null)).toBeNull();
  });
  it('judges the normalised host', () => {
    expect(domainProblem('https://github.com/x', null)).toBeNull();
  });
  it('accepts localhost and rejects illegal characters', () => {
    expect(domainProblem('localhost', null)).toBeNull();
    expect(domainProblem('exa mple.com', null)).toBe(wording.DOMAIN_PROBLEM);
  });
});

describe('createView (R76-R78)', () => {
  const ok = github;
  const statuses: [ConnectionStatus, string | null, boolean][] = [
    ['connected', null, false],
    ['sync-error', null, false],
    ['invalid-token', wording.REASON_TOKEN, true],
    ['no-permission', wording.REASON_TOKEN, true],
    ['not-set-up', wording.REASON_NOT_SET_UP, true],
    ['checking', wording.REASON_CHECKING, true],
  ];
  it.each(statuses)('status %s', (status, reason, chevron) => {
    const v = createView(ok, status, 'fastmail.com', 'github.com');
    expect(v.disabledReason).toBe(reason);
    expect(v.chevronDisabled).toBe(chevron);
  });

  it('labels an address when the prefix is non-empty', () => {
    expect(createView(ok, 'connected', 'fastmail.com', null).label).toEqual({
      kind: 'address',
      prefix: 'github',
      domain: 'fastmail.com',
    });
    expect(createView(ok, 'connected', 'example.net', null).label).toEqual({
      kind: 'address',
      prefix: 'github',
      domain: 'example.net',
    });
  });
  it('falls back to the default address domain when blank', () => {
    expect(createView(ok, 'connected', '', null).label).toEqual({
      kind: 'address',
      prefix: 'github',
      domain: 'fastmail.com',
    });
  });
  it('labels "new" for an empty prefix', () => {
    expect(createView({ ...ok, prefix: '' }, 'connected', 'fastmail.com', null).label).toEqual({
      kind: 'new',
    });
  });

  it('disables for a bad prefix but keeps the chevron enabled', () => {
    const v = createView({ ...ok, prefix: 'a-b' }, 'connected', 'fastmail.com', null);
    expect(v.disabledReason).toBe(wording.REASON_PREFIX);
    expect(v.chevronDisabled).toBe(false);
    expect(v.prefixProblem).toBe(wording.PREFIX_PROBLEM);
    expect(v.domainProblem).toBeNull();
  });
  it('disables for a bad domain but keeps the chevron enabled', () => {
    const v = createView({ ...ok, domain: 'nodot' }, 'connected', 'fastmail.com', null);
    expect(v.disabledReason).toBe(wording.REASON_DOMAIN);
    expect(v.chevronDisabled).toBe(false);
    expect(v.domainProblem).toBe(wording.DOMAIN_PROBLEM);
  });
  it('prefix problem beats domain problem', () => {
    const v = createView({ ...ok, prefix: 'a-b', domain: 'nodot' }, 'connected', 'x.com', null);
    expect(v.disabledReason).toBe(wording.REASON_PREFIX);
    expect(v.prefixProblem).not.toBeNull();
    expect(v.domainProblem).not.toBeNull();
  });
  it('token reason wins over a bad prefix, and problems are still reported', () => {
    const v = createView({ ...ok, prefix: 'a-b' }, 'invalid-token', 'fastmail.com', null);
    expect(v.disabledReason).toBe(wording.REASON_TOKEN);
    expect(v.chevronDisabled).toBe(true);
    expect(v.prefixProblem).toBe(wording.PREFIX_PROBLEM);
  });
  it('accepts the tab host as domain', () => {
    const v = createView({ ...ok, domain: 'intranet' }, 'connected', 'fastmail.com', 'intranet');
    expect(v.disabledReason).toBeNull();
    expect(v.domainProblem).toBeNull();
  });
});

describe('buildCreateArgs (R74, O24)', () => {
  it('omits everything that is empty, with no undefined-valued keys', () => {
    const args = buildCreateArgs(base);
    expect(args).toEqual({});
    expect(Object.keys(args)).toEqual([]);
  });
  it('builds forDomain as an https origin of the normalised host', () => {
    expect(buildCreateArgs({ ...base, domain: 'login.github.com' }).forDomain).toBe(
      'https://login.github.com',
    );
    expect(buildCreateArgs({ ...base, domain: 'https://www.GitHub.com/x' }).forDomain).toBe(
      'https://github.com',
    );
  });
  it('trims and cuts the note to 200 characters', () => {
    expect(buildCreateArgs({ ...base, note: '  hi  ' }).description).toBe('hi');
    expect(buildCreateArgs({ ...base, note: 'x'.repeat(250) }).description).toBe('x'.repeat(200));
  });
  it('does not leave half an emoji at the cut', () => {
    const description = buildCreateArgs({ ...base, note: `${'x'.repeat(199)}😀` }).description;
    expect(description).toBe('x'.repeat(199));
    expect(buildCreateArgs({ ...base, note: `${'x'.repeat(198)}😀` }).description).toBe(
      `${'x'.repeat(198)}😀`,
    );
  });
  it('does not leave trailing whitespace at the cut', () => {
    const description = buildCreateArgs({ ...base, note: `${'x'.repeat(199)} y` }).description;
    expect(description).toBe('x'.repeat(199));
  });
  it('omits a whitespace-only note', () => {
    expect('description' in buildCreateArgs({ ...base, note: '   ' })).toBe(false);
  });
  it('includes the prefix only when non-empty', () => {
    expect(buildCreateArgs({ ...base, prefix: 'github' })).toEqual({ emailPrefix: 'github' });
  });
  it('builds all three', () => {
    expect(buildCreateArgs({ ...github, domain: 'login.github.com', note: 'work' })).toEqual({
      forDomain: 'https://login.github.com',
      description: 'work',
      emailPrefix: 'github',
    });
  });
});

describe('wording', () => {
  it('has the limits', () => {
    expect(wording.MAX_NOTE).toBe(200);
    expect(wording.MAX_PREFIX).toBe(64);
  });
});
