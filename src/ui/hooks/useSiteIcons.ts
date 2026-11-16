import { useMemo } from 'react';
import { KEYS } from '../../core/connection/state';
import { usableIcons } from '../../core/icons/validate';
import { useStored } from './useStored';

const NOTHING_STORED: unknown = undefined;

/**
 * The saved site icons (R141): the stored `icons` record read with `useStored`, then filtered once
 * per change to the entries that are safe to draw. `loaded` is part of the first-paint gate, so a
 * row never paints a letter and then swaps to its icon.
 */
export function useSiteIcons(): { icons: ReadonlyMap<string, string>; loaded: boolean } {
  const { value, loaded } = useStored<unknown>(KEYS.icons, NOTHING_STORED);
  const icons = useMemo(() => usableIcons(value), [value]);
  return { icons, loaded };
}
