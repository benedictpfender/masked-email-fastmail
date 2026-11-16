import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaskedEmail } from '../../core/types';
import { readMessage, send, sendCreateMessage, type Message } from './messages';

const PNG_SOURCE = 'data:image/png;base64,iVBORw0KGgo=';

function stub(sendMessage: (message: unknown) => Promise<unknown>) {
  const spy = vi.fn<(message: unknown) => Promise<unknown>>(sendMessage);
  vi.stubGlobal('browser', { runtime: { sendMessage: spy } });
  return spy;
}

afterEach(() => vi.unstubAllGlobals());

describe('readMessage', () => {
  it('returns one valid message of each type as it is', () => {
    const valid: unknown[] = [
      { type: 'connection/saveToken', token: 'fmu1-secret' },
      { type: 'connection/clearToken' },
      { type: 'connection/sync' },
      { type: 'alias/create', options: {} },
      {
        type: 'alias/create',
        options: { forDomain: 'https://example.com', description: 'Shop', emailPrefix: 'shop_1' },
      },
      {
        type: 'alias/change',
        request: { id: 'a1', kind: 'note', patch: { description: 'Receipts' } },
      },
      {
        type: 'alias/change',
        request: { id: 'a1', kind: 'disable', patch: { state: 'disabled' } },
      },
      { type: 'changes/dismiss', ids: ['a1', 'b2'] },
      { type: 'changes/dismiss', ids: [] },
      { type: 'changes/seen', ids: ['a1'] },
      { type: 'icons/save', key: 'github.com', favIconUrl: PNG_SOURCE },
    ];
    expect(valid.map((message) => readMessage(message))).toEqual(valid);
  });

  it('returns null for a value that is not an object with a known type', () => {
    const rejected: unknown[] = [
      undefined,
      null,
      'alias/create',
      42,
      [],
      new Map(),
      {},
      { type: 5 },
      { type: 'alias/other', options: {} },
      { type: 'icons/delete' },
    ];
    expect(rejected.map((value) => readMessage(value))).toEqual(rejected.map(() => null));
  });

  it('returns null for a missing or wrongly typed required field, one row per type', () => {
    const rejected: unknown[] = [
      { type: 'connection/saveToken' },
      { type: 'connection/saveToken', token: 5 },
      { type: 'alias/create' },
      { type: 'alias/create', options: null },
      { type: 'alias/create', options: 'x' },
      { type: 'alias/create', options: [] },
      { type: 'alias/change' },
      { type: 'alias/change', request: null },
      { type: 'alias/change', request: { kind: 'enable', patch: { state: 'enabled' } } },
      { type: 'alias/change', request: { id: 5, kind: 'enable', patch: { state: 'enabled' } } },
      { type: 'alias/change', request: { id: 'a1', patch: { state: 'enabled' } } },
      { type: 'alias/change', request: { id: 'a1', kind: 'enable' } },
      { type: 'alias/change', request: { id: 'a1', kind: 'enable', patch: null } },
      { type: 'changes/dismiss' },
      { type: 'changes/dismiss', ids: 'a1' },
      { type: 'changes/dismiss', ids: ['a1', 5] },
      { type: 'changes/seen' },
      { type: 'changes/seen', ids: { 0: 'a1' } },
      { type: 'changes/seen', ids: ['a1', 5] },
    ];
    expect(rejected.map((value) => readMessage(value))).toEqual(rejected.map(() => null));
  });

  describe('alias/create domain (O62)', () => {
    const create = (forDomain: unknown) => ({ type: 'alias/create', options: { forDomain } });

    it('accepts an absent domain and exactly https://<legal host>', () => {
      const accepted = [
        { type: 'alias/create', options: {} },
        create(undefined),
        create('https://example.com'),
        create('https://sub.example.co.uk'),
        create('https://[::1]'),
        create('https://localhost'),
      ];
      expect(accepted.map((message) => readMessage(message))).toEqual(accepted);
    });

    it('rejects a domain that is not exactly https://<legal host>', () => {
      const rejected = [
        'https://under_score.example.com',
        'https://example.com.',
        'http://example.com',
        'https://example.com/path',
        'https://example.com/',
        'https://example.com?q=1',
        'https://example.com#h',
        'https://example.com:8080',
        'https://user@example.com',
        'https://X.com',
        'https://a b.com',
        'example.com',
        'https://',
        '',
        5,
        null,
      ];
      expect(rejected.map((forDomain) => readMessage(create(forDomain)))).toEqual(
        rejected.map(() => null),
      );
    });
  });

  describe('icons/save', () => {
    const icon = (extra: Record<string, unknown> = {}) => ({
      type: 'icons/save',
      key: 'github.com',
      favIconUrl: PNG_SOURCE,
      ...extra,
    });

    it('accepts a site key with an image data URL', () => {
      for (const message of [
        icon(),
        icon({ key: 'xn--bcher-kva.example' }),
        icon({ favIconUrl: 'data:image/svg+xml;utf8,<svg/>' }),
      ]) {
        expect(readMessage(message)).toEqual(message);
      }
    });

    it('rejects extra keys, a missing key and another type', () => {
      expect(readMessage(icon({ extra: 1 }))).toBeNull();
      expect(readMessage({ type: 'icons/save', key: 'github.com' })).toBeNull();
      expect(readMessage({ type: 'icons/save', favIconUrl: PNG_SOURCE })).toBeNull();
      expect(readMessage(icon({ type: 'icons/delete' }))).toBeNull();
      expect(readMessage(null)).toBeNull();
      expect(readMessage([])).toBeNull();
      expect(readMessage(new Map())).toBeNull();
    });

    it('rejects a key that is not a site key', () => {
      expect(readMessage(icon({ key: 'GitHub.com' }))).toBeNull();
      expect(readMessage(icon({ key: '' }))).toBeNull();
      expect(readMessage(icon({ key: 'https://github.com' }))).toBeNull();
      expect(readMessage(icon({ key: 5 }))).toBeNull();
    });

    it('rejects a source that is not an allowed data URL', () => {
      expect(readMessage(icon({ favIconUrl: 'https://github.com/favicon.ico' }))).toBeNull();
      expect(readMessage(icon({ favIconUrl: 'data:text/html,<script>1</script>' }))).toBeNull();
      expect(readMessage(icon({ favIconUrl: `${PNG_SOURCE}${'A'.repeat(262_144)}` }))).toBeNull();
      expect(readMessage(icon({ favIconUrl: null }))).toBeNull();
    });
  });
});

describe('send', () => {
  it('passes the message to browser.runtime.sendMessage and resolves with the reply', async () => {
    const spy = stub(() => Promise.resolve('reply'));
    const message: Message = { type: 'changes/seen', ids: ['a1'] };
    await expect(send(message)).resolves.toBe('reply');
    expect(spy).toHaveBeenCalledWith(message);
  });

  it('resolves undefined when the send rejects', async () => {
    stub(() => Promise.reject(new Error('Could not establish connection')));
    await expect(send({ type: 'connection/sync' })).resolves.toBeUndefined();
  });
});

describe('sendCreateMessage', () => {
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

  it('sends the typed message and returns the alias reply', async () => {
    const spy = stub(() => Promise.resolve({ ok: true, alias }));
    const options = { forDomain: 'https://example.com', description: 'Shop' };
    await expect(sendCreateMessage(options)).resolves.toEqual({ ok: true, alias });
    expect(spy).toHaveBeenCalledWith({ type: 'alias/create', options });
  });

  it('returns { ok: false } for a failure reply', async () => {
    stub(() => Promise.resolve({ ok: false }));
    await expect(sendCreateMessage({})).resolves.toEqual({ ok: false });
  });

  it('drops anything extra from a failure reply', async () => {
    stub(() => Promise.resolve({ ok: false, token: 'fmu1-secret' }));
    const result = await sendCreateMessage({});
    expect(result).toEqual({ ok: false });
    expect(Object.keys(result)).toEqual(['ok']);
  });

  it('returns { ok: false } when the send rejects', async () => {
    stub(() => Promise.reject(new Error('Could not establish connection')));
    await expect(sendCreateMessage({})).resolves.toEqual({ ok: false });
  });

  it('returns { ok: false } for a missing or malformed reply', async () => {
    const replies: unknown[] = [
      undefined,
      null,
      'ok',
      {},
      { ok: 'yes' },
      { ok: true },
      { ok: true, alias: null },
      { ok: true, alias: [] },
    ];
    const results = await Promise.all(
      replies.map((reply) => {
        stub(() => Promise.resolve(reply));
        return sendCreateMessage({});
      }),
    );
    expect(results).toEqual(replies.map(() => ({ ok: false })));
  });
});
