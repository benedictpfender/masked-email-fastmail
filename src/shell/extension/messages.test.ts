import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaskedEmail } from '../../core/types';
import { isCreateMessage, sendCreateMessage } from './messages';

const create = (options: unknown, type: unknown = 'alias/create') => ({ type, options });

describe('isCreateMessage', () => {
  it('accepts full, partial and empty options', () => {
    expect(
      isCreateMessage(
        create({ forDomain: 'https://example.com', description: 'Shop', emailPrefix: 'shop_1' }),
      ),
    ).toBe(true);
    expect(isCreateMessage(create({ description: 'Only a note' }))).toBe(true);
    expect(isCreateMessage(create({ forDomain: 'https://sub.example.co.uk' }))).toBe(true);
    expect(isCreateMessage(create({ forDomain: 'https://[::1]' }))).toBe(true);
    expect(isCreateMessage(create({}))).toBe(true);
  });

  it('accepts boundary lengths', () => {
    expect(isCreateMessage(create({ emailPrefix: 'a'.repeat(64) }))).toBe(true);
    expect(isCreateMessage(create({ description: 'n'.repeat(200) }))).toBe(true);
  });

  it('rejects anything that is not an object with the right type', () => {
    expect(isCreateMessage(null)).toBe(false);
    expect(isCreateMessage('alias/create')).toBe(false);
    expect(isCreateMessage(create({}, 'alias/other'))).toBe(false);
    expect(isCreateMessage({ options: {} })).toBe(false);
    expect(isCreateMessage({ type: 'alias/create' })).toBe(false);
  });

  it('rejects options that are not a plain object', () => {
    expect(isCreateMessage(create(null))).toBe(false);
    expect(isCreateMessage(create('x'))).toBe(false);
    expect(isCreateMessage(create([]))).toBe(false);
    expect(isCreateMessage(create(42))).toBe(false);
  });

  it('rejects an unknown key', () => {
    expect(isCreateMessage(create({ token: 'secret' }))).toBe(false);
    expect(isCreateMessage(create({ description: 'ok', state: 'enabled' }))).toBe(false);
  });

  it('rejects a bad prefix', () => {
    expect(isCreateMessage(create({ emailPrefix: 'Shop' }))).toBe(false);
    expect(isCreateMessage(create({ emailPrefix: 'a'.repeat(65) }))).toBe(false);
    expect(isCreateMessage(create({ emailPrefix: '' }))).toBe(false);
    expect(isCreateMessage(create({ emailPrefix: 'a-b' }))).toBe(false);
    expect(isCreateMessage(create({ emailPrefix: 5 }))).toBe(false);
  });

  it('rejects a bad note', () => {
    expect(isCreateMessage(create({ description: 'n'.repeat(201) }))).toBe(false);
    expect(isCreateMessage(create({ description: '' }))).toBe(false);
    expect(isCreateMessage(create({ description: 5 }))).toBe(false);
  });

  it('rejects a forDomain that is not exactly https://<legal hostname>', () => {
    for (const forDomain of [
      'http://x.com',
      'https://x.com/',
      'https://x.com/path',
      'https://x.com?q=1',
      'https://x.com#h',
      'https://x.com:8080',
      'https://user@x.com',
      'https://user:pw@x.com',
      'https://X.com',
      'https://a b.com',
      'x.com',
      'https://',
      '',
      5,
    ]) {
      expect([forDomain, isCreateMessage(create({ forDomain }))]).toEqual([forDomain, false]);
    }
  });
});

describe('sendCreateMessage', () => {
  afterEach(() => vi.unstubAllGlobals());

  const alias: MaskedEmail = {
    id: 'a1',
    email: 'shop.abc@fastmail.com',
    state: 'enabled',
    forDomain: 'https://example.com',
    description: 'Shop',
    lastMessageAt: null,
    createdAt: '2026-11-11T10:00:00Z',
    createdBy: 'Masked Email for Fastmail',
    url: null,
  };

  function stub(sendMessage: (message: unknown) => Promise<unknown>) {
    const spy = vi.fn<(message: unknown) => Promise<unknown>>(sendMessage);
    vi.stubGlobal('browser', { runtime: { sendMessage: spy } });
    return spy;
  }

  it('sends the typed message and returns the alias from a good reply', async () => {
    const spy = stub(() => Promise.resolve({ ok: true, alias }));
    const options = { forDomain: 'https://example.com', description: 'Shop' };
    await expect(sendCreateMessage(options)).resolves.toEqual({ ok: true, alias });
    expect(spy).toHaveBeenCalledWith({ type: 'alias/create', options });
  });

  it('passes a failure reply through', async () => {
    stub(() => Promise.resolve({ ok: false }));
    await expect(sendCreateMessage({})).resolves.toEqual({ ok: false });
  });

  it('accepts string urls and lastMessageAt', async () => {
    const full = { ...alias, lastMessageAt: '2026-11-11T11:00:00Z', url: 'https://x.test/' };
    stub(() => Promise.resolve({ ok: true, alias: full }));
    await expect(sendCreateMessage({})).resolves.toEqual({ ok: true, alias: full });
  });

  it('returns { ok: false } when the send rejects', async () => {
    stub(() => Promise.reject(new Error('Could not establish connection')));
    await expect(sendCreateMessage({})).resolves.toEqual({ ok: false });
  });

  it('returns { ok: false } for an undefined or malformed reply', async () => {
    const replies: unknown[] = [
      undefined,
      null,
      'ok',
      {},
      { ok: 'yes' },
      { ok: true },
      { ok: true, alias: null },
      { ok: true, alias: { ...alias, state: 'weird' } },
      { ok: true, alias: { ...alias, email: 5 } },
      { ok: true, alias: { ...alias, lastMessageAt: 5 } },
      { ok: true, alias: { ...alias, url: undefined } },
    ];
    const results = await Promise.all(
      replies.map((reply) => {
        stub(() => Promise.resolve(reply));
        return sendCreateMessage({});
      }),
    );
    expect(results).toEqual(replies.map(() => ({ ok: false })));
  });

  it('returns exactly the validated fields, dropping anything extra', async () => {
    stub(() =>
      Promise.resolve({
        ok: true,
        token: 'fmu1-secret',
        alias: { ...alias, token: 'fmu1-secret', session: { apiUrl: 'x' } },
      }),
    );
    const result = await sendCreateMessage({});
    expect(result).toEqual({ ok: true, alias });
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('drops extra fields from a failure reply too', async () => {
    stub(() => Promise.resolve({ ok: false, token: 'fmu1-secret' }));
    const result = await sendCreateMessage({});
    expect(result).toEqual({ ok: false });
    expect(Object.keys(result)).toEqual(['ok']);
  });
});
