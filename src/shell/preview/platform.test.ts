import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYS } from '../../core/connection/state';
import type { MaskedEmail } from '../../core/types';
import { createPreviewPlatform, parsePreviewOptions } from './platform';

describe('parsePreviewOptions createFail', () => {
  it('is off by default and on for ?createFail=1', () => {
    expect(parsePreviewOptions('').createFails).toBe(false);
    expect(parsePreviewOptions('?createFail=0').createFails).toBe(false);
    expect(parsePreviewOptions('?createFail=1').createFails).toBe(true);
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
