import type {
  AliasCommands,
  ChangeCommands,
  Clipboard,
  ConnectionCommands,
  CurrentSite,
  IconCommands,
  Platform,
} from '../../core/platform';
import { send, sendCreateMessage } from './messages';
import { createExtensionStore } from './storage';

const clipboard: Clipboard = {
  writeText: (text) => navigator.clipboard.writeText(text),
};

/** Relies on the activeTab grant from the toolbar click. Spike results: spikes/REPORT.md. */
const currentSite: CurrentSite = {
  async get() {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return null;
    let url: URL;
    try {
      url = new URL(tab.url);
    } catch {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return { origin: url.origin, favIconUrl: tab.favIconUrl ?? null };
  },
};

/** The popup never talks to Fastmail: it asks the background, then reads the outcome from storage. */
const commands: ConnectionCommands = {
  saveToken: async (token) => void (await send({ type: 'connection/saveToken', token })),
  clearToken: async () => void (await send({ type: 'connection/clearToken' })),
  sync: async () => void (await send({ type: 'connection/sync' })),
};

const aliases: AliasCommands = {
  create: (args) => sendCreateMessage(args),
};

const changes: ChangeCommands = {
  apply: async (request) => void (await send({ type: 'alias/change', request })),
  dismiss: async (ids) => void (await send({ type: 'changes/dismiss', ids: [...ids] })),
  markSeen: async (ids) => void (await send({ type: 'changes/seen', ids: [...ids] })),
};

const icons: IconCommands = {
  save: async (key, favIconUrl) => void (await send({ type: 'icons/save', key, favIconUrl })),
};

export const extensionPlatform: Platform = {
  storage: createExtensionStore({ hideSecrets: true }),
  clipboard,
  currentSite,
  commands,
  aliases,
  changes,
  icons,
};
