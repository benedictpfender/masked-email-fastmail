import { INITIAL_CONNECTION, KEYS, type ConnectionState } from '../../core/connection/state';
import type { Platform } from '../../core/platform';
import { createMemoryStore } from '../../core/testing/memoryStore';
import type { SiteIcons } from '../../core/icons/types';
import { siteKey, tileLetterFromKey } from '../../core/site';
import { applyPatch } from '../../core/changes/display';
import type { ChangeRecords, ChangeRequest } from '../../core/changes/types';
import type { MaskedEmail } from '../../core/types';

/**
 * In-memory platform for looking at the popup in a plain browser page (screenshots, design review).
 * main.tsx loads it with a dynamic import only when the WebExtension APIs are missing, so it can never
 * be the real path inside the installed extension and sits in a chunk the extension never fetches. It holds sample data only; commands do nothing.
 */

export type PreviewState = 'not-set-up' | 'connected' | 'sync-error' | 'invalid-token' | 'checking';
export type PreviewView = 'list' | 'settings';

export interface PreviewOptions {
  state: PreviewState;
  view: PreviewView | null;
  /** `?site=<host>`: the current tab's host, or null for no site. */
  site: string | null;
  /** `?aliases=<n>`: replace the sample list with n generated aliases (1 to 2000). */
  aliases: number | null;
  /** `?justCreated=<id>`: an alias id to show in the Just created group. */
  justCreated: string | null;
  /** `?copy=fail`: make the clipboard reject, to see the failure feedback. */
  copyFails: boolean;
  /** `?createFail=1`: make Create fail after its delay, to see the failure feedback. */
  createFails: boolean;
  /** `?changeFail=1`: make a row action fail after its delay, to see the failure strip. */
  changeFails: boolean;
  /** `?icons=1`: seed saved site icons for the sample sites, to see the icon tiles. */
  icons: boolean;
}

const MAX_GENERATED = 2000;
const HOST_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;

const STATES: readonly PreviewState[] = [
  'not-set-up',
  'connected',
  'sync-error',
  'invalid-token',
  'checking',
];

export function parsePreviewOptions(search: string): PreviewOptions {
  const params = new URLSearchParams(search);
  const state = params.get('state');
  const view = params.get('view');
  const site = params.get('site');
  const count = Number(params.get('aliases'));
  const justCreated = params.get('justCreated');
  return {
    state: STATES.find((s) => s === state) ?? 'connected',
    view: view === 'list' || view === 'settings' ? view : null,
    site: site !== null && HOST_PATTERN.test(site) ? site : null,
    aliases:
      params.has('aliases') && Number.isInteger(count) && count > 0
        ? Math.min(count, MAX_GENERATED)
        : null,
    justCreated: justCreated === '' ? null : justCreated,
    copyFails: params.get('copy') === 'fail',
    createFails: params.get('createFail') === '1',
    changeFails: params.get('changeFail') === '1',
    icons: params.get('icons') === '1',
  };
}

const DAY = 86_400_000;

function makeAlias(
  now: number,
  id: string,
  email: string,
  state: MaskedEmail['state'],
  forDomain: string,
  description: string,
  createdAgo: number,
  lastMailAgo: number | null,
): MaskedEmail {
  return {
    id,
    email,
    state,
    forDomain,
    description,
    createdAt: new Date(now - createdAgo).toISOString(),
    lastMessageAt: lastMailAgo === null ? null : new Date(now - lastMailAgo).toISOString(),
    createdBy: 'Masked Email for Fastmail',
    url: null,
  };
}

const ADJECTIVES = ['quick', 'calm', 'dusty', 'bold', 'quiet', 'amber', 'lucky', 'misty'];
const NOUNS = ['otter', 'maple', 'fern', 'falcon', 'river', 'comet', 'willow', 'heron'];
const SITES = [
  'github.com',
  'example.com',
  'news.example.org',
  'amazon.com',
  'shop.example.co.uk',
  'netflix.com',
  'spotify.com',
  'dropbox.com',
  'figma.com',
  'notion.so',
  'linear.app',
  'stripe.com',
  'gitlab.com',
  'reddit.com',
  'wikipedia.org',
  'nytimes.com',
  'theguardian.com',
  'booking.com',
  'airbnb.com',
  'uber.com',
  'paypal.com',
  'ebay.com',
  'etsy.com',
  'twitch.tv',
  'zoom.us',
  'slack.com',
  'asana.com',
  'medium.com',
  'bandcamp.com',
  'codeberg.org',
];
const NOTES = ['', 'Receipts', 'Newsletter', 'Account', 'Shopping', 'Work', 'Trial', 'Forum login'];

/** A fixed pseudo-random value in [0, 1) from an index and a salt: the same inputs always agree. */
function unit(index: number, salt: number): number {
  // A murmur-style finaliser, so values for different salts are not linear in each other.
  let h = Math.imul(index ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 2 ** 32;
}

/** n aliases from index arithmetic alone, so the same n always gives the same list (stable screenshots). */
function generatedAliases(now: number, n: number): MaskedEmail[] {
  return Array.from({ length: n }, (_, i) => {
    const adjective = ADJECTIVES[i % ADJECTIVES.length];
    const noun = NOUNS[Math.floor(i / ADJECTIVES.length) % NOUNS.length];
    const email = `${adjective}.${noun}.${String(1000 + ((i * 7919) % 9000))}@fastmail.com`;
    // About one in 12 has no site; the rest spread over the sites.
    const forDomain =
      unit(i, 1) < 1 / 12 ? '' : `https://${SITES[Math.floor(unit(i, 2) * SITES.length)]}`;
    const stateRoll = unit(i, 3);
    const state = stateRoll < 0.12 ? 'disabled' : stateRoll < 0.18 ? 'deleted' : 'enabled';
    // One in five has never had mail; the rest were last mailed within about 200 days.
    const lastMailAgo = unit(i, 4) < 0.2 ? null : unit(i, 5) * 200 * DAY + 60_000;
    const note = NOTES[Math.floor(unit(i, 6) * NOTES.length)] ?? '';
    // Created before its last mail, by a different amount per alias.
    const createdAgo = (lastMailAgo ?? 0) + (1 + unit(i, 7) * 100) * DAY;
    return makeAlias(now, `g${i}`, email, state, forDomain, note, createdAgo, lastMailAgo);
  });
}

function sampleAliases(now: number): MaskedEmail[] {
  const make = (
    ...args: [string, string, MaskedEmail['state'], string, string, number, number | null]
  ) => makeAlias(now, ...args);
  return [
    make(
      'm1',
      'quick.otter.4821@fastmail.com',
      'enabled',
      'https://github.com',
      'GitHub',
      2 * DAY,
      3_600_000,
    ),
    make(
      'm2',
      'calm.maple.1093@fastmail.com',
      'enabled',
      'https://www.example.com',
      'Example shop',
      9 * DAY,
      3 * DAY,
    ),
    make(
      'm3',
      'dusty.fern.7750@fastmail.com',
      'disabled',
      'https://news.example.org',
      'Newsletter',
      30 * DAY,
      null,
    ),
    make(
      'm4',
      'bold.falcon.3306@fastmail.com',
      'enabled',
      'https://login.github.com',
      'GitHub work account',
      40 * DAY,
      5 * DAY,
    ),
    make(
      'm5',
      'misty.river.9148@fastmail.com',
      'deleted',
      'https://shop.example.com',
      'Old shop',
      200 * DAY,
      120 * DAY,
    ),
    make('m6', 'lucky.comet.2057@fastmail.com', 'enabled', '', '', 12 * DAY, null),
    make(
      'm7',
      'quiet.willow.6612.with-a-really-long-address-part@fastmail.com',
      'enabled',
      'https://very-long-subdomain-name.example-company.co.uk',
      'A very long note that goes on and on to show how the row truncates text that does not fit in a single line of the popup',
      60 * DAY,
      21 * DAY,
    ),
  ];
}

/** The account of the preview's connection; the seeded icons belong to it (O51). */
const PREVIEW_ACCOUNT = 'alex@fastmail.com';

/** Makes the icon of a site as a `data:image/png` URL: its first letter on a colour from its key. */
export type MakeIcon = (key: string) => string;

/** Draws with a DOM canvas, so it runs in the preview page only (the Node tests inject their own). */
const canvasIcon: MakeIcon = (key) => {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context === null) return '';
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  context.fillStyle = `hsl(${hash} 55% 45%)`;
  context.fillRect(0, 0, size, size);
  context.fillStyle = '#fff';
  context.font = 'bold 20px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(tileLetterFromKey(key), size / 2, size / 2 + 1);
  return canvas.toDataURL('image/png');
};

function sampleIcons(makeIcon: MakeIcon): SiteIcons {
  const keys = new Set(SITES.map((host) => siteKey(`https://${host}`)));
  const sites: Record<string, string> = {};
  for (const key of keys) {
    if (key !== null) sites[key] = makeIcon(key);
  }
  return { account: PREVIEW_ACCOUNT, sites };
}

function seed(options: PreviewOptions, now: number, makeIcon: MakeIcon): Record<string, unknown> {
  const { state } = options;
  if (state === 'not-set-up') {
    return { [KEYS.connection]: INITIAL_CONNECTION, [KEYS.aliases]: [] };
  }
  if (state === 'checking') {
    return { [KEYS.connection]: { ...INITIAL_CONNECTION, status: 'checking' }, [KEYS.aliases]: [] };
  }
  const base: ConnectionState = {
    status: 'connected',
    account: PREVIEW_ACCOUNT,
    lastSyncedAt: now - 60_000,
    syncingSince: null,
    errorDetail: null,
  };
  const connection: ConnectionState =
    state === 'connected'
      ? base
      : state === 'sync-error'
        ? {
            ...base,
            status: 'sync-error',
            lastSyncedAt: now - 2 * 3_600_000,
            errorDetail: 'Fastmail didn’t respond (HTTP 503)',
          }
        : { ...base, status: 'invalid-token', errorDetail: 'Fastmail returned HTTP 401' };
  return {
    [KEYS.connection]: connection,
    [KEYS.aliases]:
      options.aliases === null ? sampleAliases(now) : generatedAliases(now, options.aliases),
    ...(options.icons && { [KEYS.icons]: sampleIcons(makeIcon) }),
  };
}

const CREATE_DELAY_MS = 900;
const CHANGE_DELAY_MS = 600;
const DEFAULT_PREFIX = 'quiet.heron';

function randomLetters(n: number): string {
  return Array.from({ length: n }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join('');
}

export function createPreviewPlatform(
  options: PreviewOptions,
  makeIcon: MakeIcon = canvasIcon,
): Platform {
  const { site, copyFails, createFails, changeFails } = options;
  const storage = createMemoryStore(seed(options, Date.now(), makeIcon));
  let created = 0;
  // Appends are read-modify-write on the store, so run them one at a time.
  let appending: Promise<unknown> = Promise.resolve();

  const append = (alias: MaskedEmail): Promise<void> => {
    const run = async (): Promise<void> => {
      await appending;
      const current = await storage.get<MaskedEmail[]>(KEYS.aliases);
      await storage.set({ [KEYS.aliases]: [...(current ?? []), alias] });
    };
    const next = run();
    appending = next.catch(() => undefined);
    return next;
  };

  // Edits of `aliases` and `changes` are read-modify-write on the store, so run them one at a time.
  const edit = (change: () => Promise<void>): Promise<void> => {
    const next = appending.then(change);
    appending = next.catch(() => undefined);
    return next;
  };

  const applyChange = async (request: ChangeRequest): Promise<void> => {
    await new Promise((resolve) => setTimeout(resolve, CHANGE_DELAY_MS));
    await edit(async () => {
      const records = (await storage.get<ChangeRecords>(KEYS.changes)) ?? {};
      if (changeFails) {
        await storage.set({
          [KEYS.changes]: {
            ...records,
            [request.id]: {
              kind: request.kind,
              patch: request.patch,
              status: 'failed',
              at: Date.now(),
            },
          },
        });
        return;
      }
      const current = (await storage.get<MaskedEmail[]>(KEYS.aliases)) ?? [];
      const { [request.id]: dropped, ...rest } = records;
      await storage.set({
        [KEYS.aliases]: current.map((alias) =>
          alias.id === request.id ? applyPatch(alias, request.patch) : alias,
        ),
        ...(dropped !== undefined && { [KEYS.changes]: rest }),
      });
    });
  };

  const dismissFailures = (ids: readonly string[]): Promise<void> =>
    edit(async () => {
      const records = (await storage.get<ChangeRecords>(KEYS.changes)) ?? {};
      const rest = Object.fromEntries(
        Object.entries(records).filter(
          ([id, record]) => !(record.status === 'failed' && ids.includes(id)),
        ),
      );
      if (Object.keys(rest).length !== Object.keys(records).length) {
        await storage.set({ [KEYS.changes]: rest });
      }
    });

  const markSeen = (ids: readonly string[]): Promise<void> =>
    edit(async () => {
      const records = (await storage.get<ChangeRecords>(KEYS.changes)) ?? {};
      const next: ChangeRecords = {};
      let changed = false;
      for (const [id, record] of Object.entries(records)) {
        if (record.status === 'failed' && record.seen !== true && ids.includes(id)) {
          next[id] = { ...record, seen: true };
          changed = true;
        } else {
          next[id] = record;
        }
      }
      if (changed) await storage.set({ [KEYS.changes]: next });
    });

  return {
    storage,
    clipboard: {
      writeText: () => (copyFails ? Promise.reject(new Error('preview')) : Promise.resolve()),
    },
    currentSite: {
      get: () =>
        Promise.resolve(site === null ? null : { origin: `https://${site}`, favIconUrl: null }),
    },
    commands: {
      saveToken: () => Promise.resolve(),
      clearToken: () => Promise.resolve(),
      sync: () => Promise.resolve(),
    },
    aliases: {
      async create(args) {
        await new Promise((resolve) => setTimeout(resolve, CREATE_DELAY_MS));
        if (createFails) return { ok: false };
        created += 1;
        const alias: MaskedEmail = {
          id: `preview-${created}`,
          email: `${args.emailPrefix ?? DEFAULT_PREFIX}.${randomLetters(5)}@fastmail.com`,
          state: 'enabled',
          forDomain: args.forDomain ?? '',
          description: args.description ?? '',
          createdAt: new Date().toISOString(),
          lastMessageAt: null,
          createdBy: 'Masked Email for Fastmail',
          url: null,
        };
        await append(alias);
        return { ok: true, alias };
      },
    },
    changes: { apply: applyChange, dismiss: dismissFailures, markSeen },
    // Saving does nothing here: the icons of `?icons=1` are seeded at load.
    icons: { save: () => Promise.resolve() },
  };
}
