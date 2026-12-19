import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import { ignore } from '../testing/fixtures';
import { SearchField } from './SearchField';

const COUNTS = { all: 5, active: 3, disabled: 1, deleted: 1 };

function field(filter: 'all' | 'active') {
  return (
    <SearchField
      query=""
      onQuery={ignore}
      filter={filter}
      onFilter={ignore}
      counts={COUNTS}
      placeholder="Search"
      label="Search"
      funnel={null}
    />
  );
}

function px(name: string): number {
  return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
}

describe('SearchField filter chip ×', () => {
  it('is a small-target hit area while its layout box stays the drawn size', async () => {
    await render(field('active'));
    const button = page.getByRole('button', { name: 'Clear Active filter' }).element();
    const rect = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    expect(rect.width).toBeGreaterThanOrEqual(px('--quiet-height'));
    expect(rect.height).toBeGreaterThanOrEqual(px('--quiet-height'));
    expect(rect.width + parseFloat(style.marginLeft) + parseFloat(style.marginRight)).toBeCloseTo(
      px('--search-chip-x'),
    );
    expect(rect.height + parseFloat(style.marginTop) + parseFloat(style.marginBottom)).toBeCloseTo(
      px('--search-chip-x'),
    );
  });

  it('leaves the search field as tall as without a chip', async () => {
    const withChip = await render(field('active'));
    const tall = document.querySelector('.search-field__box')!.getBoundingClientRect().height;
    await withChip.unmount();
    await render(field('all'));
    const plain = document.querySelector('.search-field__box')!.getBoundingClientRect().height;
    expect(tall).toBe(plain);
  });
});
