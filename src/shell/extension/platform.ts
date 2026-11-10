import type { Clipboard, CurrentSite, KeyValueStore, Platform } from '../../core/platform';

/** storage.local adapter. The popup uses it for non-secret state only; the token key is background-only. */
const storage: KeyValueStore = {
  async get<T>(key: string) {
    const result = await browser.storage.local.get(key);
    return result[key] as T | undefined;
  },
  async set(values) {
    await browser.storage.local.set(values);
  },
  async remove(keys) {
    await browser.storage.local.remove(keys);
  },
  subscribe(listener) {
    const onChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== 'local') return;
      listener(Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.newValue])));
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  },
};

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

export const extensionPlatform: Platform = { storage, clipboard, currentSite };
