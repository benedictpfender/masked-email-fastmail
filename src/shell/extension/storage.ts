import type { KeyValueStore } from '../../core/platform';
import { SECRET_KEYS } from '../../core/connection/state';

const isSecret = (key: string): boolean => SECRET_KEYS.includes(key);

/**
 * storage.local adapter. With `hideSecrets` (the popup) the secret keys, i.e. the token,
 * can be neither read, written nor observed; only the background passes `hideSecrets: false`.
 */
export function createExtensionStore(options: { hideSecrets: boolean }): KeyValueStore {
  const { hideSecrets } = options;
  return {
    async get<T>(key: string) {
      if (hideSecrets && isSecret(key)) throw new Error('secret keys are background-only');
      const result = await browser.storage.local.get(key);
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- storage boundary: the key's owner defines T
      return result[key] as T | undefined;
    },
    async set(values) {
      if (hideSecrets && Object.keys(values).some(isSecret)) {
        throw new Error('secret keys are background-only');
      }
      await browser.storage.local.set(values);
    },
    async remove(keys) {
      await browser.storage.local.remove(keys);
    },
    subscribe(listener) {
      const onChanged = (
        changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
        area: string,
      ) => {
        if (area !== 'local') return;
        const visible = Object.entries(changes).filter(([key]) => !(hideSecrets && isSecret(key)));
        if (visible.length === 0) return;
        listener(Object.fromEntries(visible.map(([key, change]) => [key, change.newValue])));
      };
      browser.storage.onChanged.addListener(onChanged);
      return () => browser.storage.onChanged.removeListener(onChanged);
    },
  };
}
