import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYS, type ConnectionState } from '../../core/connection/state';
import { usableIcons } from '../../core/icons/validate';
import { siteKey } from '../../core/site';
import type { ChangeRecords } from '../../core/changes/types';
import type { MaskedEmail } from '../../core/types';
import { createPreviewPlatform, parsePreviewOptions } from './platform';

describe('parsePreviewOptions createFail', () => {
  it('is off by default and on for ?createFail=1', () => {
    expect(parsePreviewOptions('').createFails).toBe(false);
    expect(parsePreviewOptions('?createFail=0').createFails).toBe(false);
    expect(parsePreviewOptions('?createFail=1').createFails).toBe(true);
  });
});

describe('parsePreviewOptions changeFail', () => {
  it('is off by default and on for ?changeFail=1', () => {
    expect(parsePreviewOptions('').changeFails).toBe(false);
    expect(parsePreviewOptions('?changeFail=0').changeFails).toBe(false);
    expect(parsePreviewOptions('?changeFail=1').changeFails).toBe(true);
  });
});

describe('preview aliases.create', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits 900 ms, then returns a fabricated alias and lists it', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?state=connected'));
    const before = (await platform.storage.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
    const pending = platform.aliases.create({
      forDomain: 'https://example.com',
      description: 'Shop',
      emailPrefix: 'shop',
    });
    await vi.advanceTimersByTimeAsync(899);
    expect((await platform.storage.get<MaskedEmail[]>(KEYS.aliases))?.length).toBe(before.length);
    await vi.advanceTimersByTimeAsync(1);
    const result = await pending;
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.alias).toMatchObject({
      state: 'enabled',
      forDomain: 'https://example.com',
      description: 'Shop',
      lastMessageAt: null,
      createdBy: 'Masked Email for Fastmail',
    });
    expect(result.alias.email).toMatch(/^shop\.[a-z]{5}@fastmail\.com$/);
    const after = await platform.storage.get<MaskedEmail[]>(KEYS.aliases);
    expect(after?.at(-1)).toEqual(result.alias);
  });

  it('defaults the prefix, empties missing fields and gives unique ids', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''));
    const first = platform.aliases.create({});
    const second = platform.aliases.create({});
    await vi.advanceTimersByTimeAsync(900);
    const [a, b] = await Promise.all([first, second]);
    if (!a.ok || !b.ok) throw new Error('expected success');
    expect(a.alias.email).toMatch(/^quiet\.heron\.[a-z]{5}@fastmail\.com$/);
    expect(a.alias.forDomain).toBe('');
    expect(a.alias.id).not.toBe(b.alias.id);
  });

  it('fails after the same delay with ?createFail=1 and lists nothing', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?createFail=1'));
    const before = await platform.storage.get<MaskedEmail[]>(KEYS.aliases);
    const pending = platform.aliases.create({ description: 'x' });
    await vi.advanceTimersByTimeAsync(900);
    await expect(pending).resolves.toEqual({ ok: false });
    expect(await platform.storage.get<MaskedEmail[]>(KEYS.aliases)).toEqual(before);
  });
});

describe('preview changes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const row = async (platform: ReturnType<typeof createPreviewPlatform>, id: string) =>
    (await platform.storage.get<MaskedEmail[]>(KEYS.aliases))?.find((item) => item.id === id);

  it('patches the row after a short delay and leaves no record', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''));
    const before = await row(platform, 'm1');
    const pending = platform.changes.apply({
      id: 'm1',
      kind: 'disable',
      patch: { state: 'disabled' },
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(await row(platform, 'm1')).toEqual(before);
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(await row(platform, 'm1')).toEqual({ ...before, state: 'disabled' });
    expect(await platform.storage.get(KEYS.changes)).toBeUndefined();
  });

  it('edits the note and keeps the other rows', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''));
    const other = await row(platform, 'm2');
    const pending = platform.changes.apply({
      id: 'm1',
      kind: 'note',
      patch: { description: 'Work' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect((await row(platform, 'm1'))?.description).toBe('Work');
    expect(await row(platform, 'm2')).toEqual(other);
  });

  it('with ?changeFail=1 writes a failed record and leaves the row', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?changeFail=1'));
    const before = await row(platform, 'm1');
    const pending = platform.changes.apply({
      id: 'm1',
      kind: 'disable',
      patch: { state: 'disabled' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(await row(platform, 'm1')).toEqual(before);
    expect(await platform.storage.get<ChangeRecords>(KEYS.changes)).toEqual({
      m1: {
        kind: 'disable',
        patch: { state: 'disabled' },
        status: 'failed',
        at: expect.any(Number),
      },
    });
  });

  it('dismiss removes the failed records of the given ids only', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?changeFail=1'));
    const pending = ['m1', 'm2'].map((id) =>
      platform.changes.apply({ id, kind: 'enable', patch: { state: 'enabled' } }),
    );
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.all(pending);
    await platform.changes.dismiss(['m1', 'unknown']);
    expect(Object.keys((await platform.storage.get<ChangeRecords>(KEYS.changes)) ?? {})).toEqual([
      'm2',
    ]);
  });

  it('markSeen sets the flag on failed records only', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''));
    const failed = { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 };
    await platform.storage.set({
      [KEYS.changes]: { m1: failed, m2: { ...failed, status: 'pending' }, m3: failed },
    });
    await platform.changes.markSeen(['m1', 'm2', 'unknown']);
    expect(await platform.storage.get<ChangeRecords>(KEYS.changes)).toEqual({
      m1: { ...failed, seen: true },
      m2: { ...failed, status: 'pending' },
      m3: failed,
    });
  });

  it('a success drops an older failed record of the same alias', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''));
    await platform.storage.set({
      [KEYS.changes]: {
        m1: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
        m2: { kind: 'disable', patch: { state: 'disabled' }, status: 'failed', at: 1 },
      },
    });
    const pending = platform.changes.apply({
      id: 'm1',
      kind: 'enable',
      patch: { state: 'enabled' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await pending;
    expect(Object.keys((await platform.storage.get<ChangeRecords>(KEYS.changes)) ?? {})).toEqual([
      'm2',
    ]);
  });
});

describe('preview icons', () => {
  const fakeIcon = () => 'data:image/png;base64,AAAA';

  it('parses ?icons=1 only', () => {
    expect(parsePreviewOptions('').icons).toBe(false);
    expect(parsePreviewOptions('?icons=0').icons).toBe(false);
    expect(parsePreviewOptions('?icons=1').icons).toBe(true);
  });

  it('save resolves and leaves icons unset', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?icons=0'), fakeIcon);
    await expect(
      platform.icons.save('github.com', 'data:image/png;base64,AAAA'),
    ).resolves.toBeUndefined();
    expect(await platform.storage.get(KEYS.icons)).toBeUndefined();
  });

  it('does not seed icons without ?icons=1', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions(''), fakeIcon);
    expect(await platform.storage.get(KEYS.icons)).toBeUndefined();
  });

  it('seeds icons for the sample sites under the preview account', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?icons=1'), fakeIcon);
    const stored = await platform.storage.get<{ account: string }>(KEYS.icons);
    const connection = await platform.storage.get<ConnectionState>(KEYS.connection);
    expect(stored?.account).toBe(connection?.account);
    const icons = usableIcons(stored);
    expect(icons.size).toBeGreaterThan(10);
    expect(icons.get(siteKey('https://github.com') ?? '')).toBe(fakeIcon());
    expect(icons.get(siteKey('https://news.example.org') ?? '')).toBe(fakeIcon());
  });
});
