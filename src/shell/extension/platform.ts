import type {
  AliasCommands,
  ChangeCommands,
  Clipboard,
  ConnectionCommands,
  CurrentSite,
  IconCommands,
  Platform,
} from '../../core/platform';
import {
  sendChangeMessage,
  sendConnectionMessage,
  sendCreateMessage,
  sendDismissMessage,
  sendIconMessage,
  sendSeenMessage,
} from './messages';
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
  saveToken: (token) => sendConnectionMessage({ type: 'connection/saveToken', token }),
  clearToken: () => sendConnectionMessage({ type: 'connection/clearToken' }),
  sync: () => sendConnectionMessage({ type: 'connection/sync' }),
};

const aliases: AliasCommands = {
  create: (args) => sendCreateMessage(args),
};

const changes: ChangeCommands = {
  apply: (request) => sendChangeMessage(request),
  dismiss: (ids) => sendDismissMessage(ids),
  markSeen: (ids) => sendSeenMessage(ids),
};

const icons: IconCommands = {
  save: (key, favIconUrl) => sendIconMessage(key, favIconUrl),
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
