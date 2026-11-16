import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MaskedEmail } from '../../core/types';
import {
  isChangeMessage,
  isDismissMessage,
  isIconMessage,
  isSeenMessage,
  isCreateMessage,
  sendChangeMessage,
  sendCreateMessage,
  sendDismissMessage,
  sendIconMessage,
  sendSeenMessage,
} from './messages';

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

const change = (request: unknown, type: unknown = 'alias/change') => ({ type, request });
const req = (kind: unknown, patch: unknown, id: unknown = 'a1') => change({ id, kind, patch });

describe('isChangeMessage', () => {
  it('accepts every kind with its allowed patch', () => {
    const accepted: [string, unknown][] = [
      ['enable', { state: 'enabled' }],
      ['restore', { state: 'enabled' }],
      ['disable', { state: 'disabled' }],
      ['delete', { state: 'deleted' }],
      ['undo', { state: 'enabled' }],
      ['undo', { state: 'disabled' }],
      ['note', { description: 'Receipts' }],
      ['note', { description: '' }],
      ['note', { description: 'n'.repeat(200) }],
    ];
    expect(accepted.map(([kind, patch]) => isChangeMessage(req(kind, patch)))).toEqual(
      accepted.map(() => true),
    );
  });

  it('rejects a patch that does not fit the kind', () => {
    const rejected: [string, unknown][] = [
      ['enable', { state: 'disabled' }],
      ['enable', { state: 'deleted' }],
      ['restore', { state: 'disabled' }],
      ['disable', { state: 'enabled' }],
      ['delete', { state: 'enabled' }],
      ['undo', { state: 'deleted' }],
      ['note', { state: 'enabled' }],
      ['enable', { description: 'x' }],
      ['enable', {}],
      ['note', {}],
      ['note', { description: 5 }],
      ['enable', { state: 5 }],
    ];
    expect(rejected.map(([kind, patch]) => isChangeMessage(req(kind, patch)))).toEqual(
      rejected.map(() => false),
    );
  });

  it('rejects state pending, a long description and an unknown kind', () => {
    expect(isChangeMessage(req('enable', { state: 'pending' }))).toBe(false);
    expect(isChangeMessage(req('undo', { state: 'pending' }))).toBe(false);
    expect(isChangeMessage(req('note', { description: 'n'.repeat(201) }))).toBe(false);
    expect(isChangeMessage(req('rename', { description: 'x' }))).toBe(false);
    expect(isChangeMessage(req(undefined, { state: 'enabled' }))).toBe(false);
  });

  it('rejects an extra key at any level', () => {
    expect(isChangeMessage(req('enable', { state: 'enabled', description: 'x' }))).toBe(false);
    expect(isChangeMessage(req('note', { description: 'x', state: 'enabled' }))).toBe(false);
    expect(isChangeMessage(req('enable', { state: 'enabled', token: 's' }))).toBe(false);
    expect(
      isChangeMessage(change({ id: 'a1', kind: 'enable', patch: { state: 'enabled' }, x: 1 })),
    ).toBe(false);
    expect(isChangeMessage({ ...req('enable', { state: 'enabled' }), token: 'fmu1-secret' })).toBe(
      false,
    );
  });

  it('rejects an empty or non-string id', () => {
    expect(isChangeMessage(req('enable', { state: 'enabled' }, ''))).toBe(false);
    expect(isChangeMessage(req('enable', { state: 'enabled' }, 5))).toBe(false);
    expect(isChangeMessage(change({ kind: 'enable', patch: { state: 'enabled' } }))).toBe(false);
  });

  it('rejects non-objects, a wrong type and a missing request or patch', () => {
    expect(isChangeMessage(null)).toBe(false);
    expect(isChangeMessage('alias/change')).toBe(false);
    expect(isChangeMessage({ type: 'alias/change' })).toBe(false);
    expect(isChangeMessage(change(null))).toBe(false);
    expect(isChangeMessage(change([]))).toBe(false);
    expect(
      isChangeMessage(change({ id: 'a1', kind: 'enable', patch: { state: 'enabled' } }, 'other')),
    ).toBe(false);
    expect(isChangeMessage(change({ id: 'a1', kind: 'enable' }))).toBe(false);
    expect(isChangeMessage(req('enable', null))).toBe(false);
    expect(isChangeMessage(req('enable', []))).toBe(false);
  });

  it('rejects an object that is not plain', () => {
    class Patch {
      state = 'enabled';
    }
    expect(isChangeMessage(req('enable', new Patch()))).toBe(false);
    expect(isChangeMessage(req('enable', new Date()))).toBe(false);
    expect(isChangeMessage(change(new Map()))).toBe(false);
  });
});

describe('isDismissMessage', () => {
  it('accepts a list of non-empty string ids, also an empty list', () => {
    expect(isDismissMessage({ type: 'changes/dismiss', ids: ['a1', 'b2'] })).toBe(true);
    expect(isDismissMessage({ type: 'changes/dismiss', ids: [] })).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isDismissMessage({ type: 'changes/dismiss', ids: 'a1' })).toBe(false);
    expect(isDismissMessage({ type: 'changes/dismiss', ids: { 0: 'a1' } })).toBe(false);
    expect(isDismissMessage({ type: 'changes/dismiss', ids: ['a1', ''] })).toBe(false);
    expect(isDismissMessage({ type: 'changes/dismiss', ids: ['a1', 5] })).toBe(false);
    expect(isDismissMessage({ type: 'changes/dismiss' })).toBe(false);
    expect(isDismissMessage({ type: 'changes/other', ids: [] })).toBe(false);
    expect(isDismissMessage({ type: 'changes/dismiss', ids: ['a1'], extra: 1 })).toBe(false);
    expect(isDismissMessage(null)).toBe(false);
    expect(isDismissMessage([])).toBe(false);
    expect(isDismissMessage(new Map())).toBe(false);
  });
});

describe('isSeenMessage', () => {
  it('accepts a list of non-empty string ids, also an empty list', () => {
    expect(isSeenMessage({ type: 'changes/seen', ids: ['a'] })).toBe(true);
    expect(isSeenMessage({ type: 'changes/seen', ids: [] })).toBe(true);
  });

  it('rejects anything else', () => {
    expect(isSeenMessage({ type: 'changes/seen', ids: 'a1' })).toBe(false);
    expect(isSeenMessage({ type: 'changes/seen', ids: { 0: 'a1' } })).toBe(false);
    expect(isSeenMessage({ type: 'changes/seen', ids: ['a1', ''] })).toBe(false);
    expect(isSeenMessage({ type: 'changes/seen', ids: ['a1', 5] })).toBe(false);
    expect(isSeenMessage({ type: 'changes/seen' })).toBe(false);
    expect(isSeenMessage({ type: 'changes/dismiss', ids: [] })).toBe(false);
    expect(isSeenMessage({ type: 'changes/seen', ids: ['a1'], extra: 1 })).toBe(false);
    expect(isSeenMessage(null)).toBe(false);
    expect(isSeenMessage([])).toBe(false);
    expect(isSeenMessage(new Map())).toBe(false);
  });
});

describe('sendChangeMessage and sendDismissMessage', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stub(sendMessage: (message: unknown) => Promise<unknown>) {
    const spy = vi.fn<(message: unknown) => Promise<unknown>>(sendMessage);
    vi.stubGlobal('browser', { runtime: { sendMessage: spy } });
    return spy;
  }

  it('sends the typed change message and resolves', async () => {
    const spy = stub(() => Promise.resolve(undefined));
    const request = { id: 'a1', kind: 'note', patch: { description: 'x' } } as const;
    await expect(sendChangeMessage(request)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith({ type: 'alias/change', request });
  });

  it('sends the typed dismiss message and resolves', async () => {
    const spy = stub(() => Promise.resolve(undefined));
    await expect(sendDismissMessage(['a1', 'b2'])).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith({ type: 'changes/dismiss', ids: ['a1', 'b2'] });
  });

  it('sends the typed seen message and resolves', async () => {
    const spy = stub(() => Promise.resolve(undefined));
    await expect(sendSeenMessage(['a1', 'b2'])).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith({ type: 'changes/seen', ids: ['a1', 'b2'] });
  });

  it('swallows a rejected send', async () => {
    stub(() => Promise.reject(new Error('Could not establish connection')));
    await expect(
      sendChangeMessage({ id: 'a1', kind: 'enable', patch: { state: 'enabled' } }),
    ).resolves.toBeUndefined();
    await expect(sendDismissMessage(['a1'])).resolves.toBeUndefined();
    await expect(sendSeenMessage(['a1'])).resolves.toBeUndefined();
  });

  it('ignores whatever the reply is', async () => {
    stub(() => Promise.resolve({ ok: true, token: 'fmu1-secret' }));
    await expect(
      sendChangeMessage({ id: 'a1', kind: 'enable', patch: { state: 'enabled' } }),
    ).resolves.toBeUndefined();
  });
});

const PNG_SOURCE = 'data:image/png;base64,iVBORw0KGgo=';

describe('isIconMessage', () => {
  const icon = (extra: Record<string, unknown> = {}) => ({
    type: 'icons/save',
    key: 'github.com',
    favIconUrl: PNG_SOURCE,
    ...extra,
  });

  it('accepts a site key with an image data URL', () => {
    expect(isIconMessage(icon())).toBe(true);
    expect(isIconMessage(icon({ key: 'xn--bcher-kva.example' }))).toBe(true);
    expect(isIconMessage(icon({ favIconUrl: 'data:image/svg+xml;utf8,<svg/>' }))).toBe(true);
  });

  it('rejects extra keys, a missing key and another type', () => {
    expect(isIconMessage(icon({ extra: 1 }))).toBe(false);
    expect(isIconMessage({ type: 'icons/save', key: 'github.com' })).toBe(false);
    expect(isIconMessage({ type: 'icons/save', favIconUrl: PNG_SOURCE })).toBe(false);
    expect(isIconMessage(icon({ type: 'icons/delete' }))).toBe(false);
    expect(isIconMessage(null)).toBe(false);
    expect(isIconMessage([])).toBe(false);
    expect(isIconMessage(new Map())).toBe(false);
  });

  it('rejects a key that is not a site key', () => {
    expect(isIconMessage(icon({ key: 'GitHub.com' }))).toBe(false);
    expect(isIconMessage(icon({ key: '' }))).toBe(false);
    expect(isIconMessage(icon({ key: 'https://github.com' }))).toBe(false);
    expect(isIconMessage(icon({ key: 5 }))).toBe(false);
  });

  it('rejects a source that is not an allowed data URL', () => {
    expect(isIconMessage(icon({ favIconUrl: 'https://github.com/favicon.ico' }))).toBe(false);
    expect(isIconMessage(icon({ favIconUrl: 'data:text/html,<script>1</script>' }))).toBe(false);
    expect(isIconMessage(icon({ favIconUrl: `${PNG_SOURCE}${'A'.repeat(262_144)}` }))).toBe(false);
    expect(isIconMessage(icon({ favIconUrl: null }))).toBe(false);
  });
});

describe('sendIconMessage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends exactly the typed icon message and resolves', async () => {
    const spy = vi.fn<(message: unknown) => Promise<unknown>>(() => Promise.resolve(undefined));
    vi.stubGlobal('browser', { runtime: { sendMessage: spy } });
    await expect(sendIconMessage('github.com', PNG_SOURCE)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledWith({
      type: 'icons/save',
      key: 'github.com',
      favIconUrl: PNG_SOURCE,
    });
  });

  it('swallows a rejected send', async () => {
    vi.stubGlobal('browser', {
      runtime: { sendMessage: () => Promise.reject(new Error('Could not establish connection')) },
    });
    await expect(sendIconMessage('github.com', PNG_SOURCE)).resolves.toBeUndefined();
  });
});
