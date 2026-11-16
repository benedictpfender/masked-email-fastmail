import { describe, expect, it } from 'vitest';
import { KEYS } from '../../core/connection/state';
import { usableIcons } from '../../core/icons/validate';
import { createPreviewPlatform, parsePreviewOptions } from './platform';

describe('preview icons with the canvas', () => {
  it('seeds PNGs that the saved-icon rules accept', async () => {
    const platform = createPreviewPlatform(parsePreviewOptions('?icons=1'));
    const icons = usableIcons(await platform.storage.get(KEYS.icons));
    expect(icons.size).toBeGreaterThan(10);
    expect(icons.get('github.com')).toMatch(/^data:image\/png;base64,/);
  });
});
