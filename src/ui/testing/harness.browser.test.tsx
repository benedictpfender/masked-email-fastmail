import { expect, test } from 'vitest';

test('the setup file loads the popup global stylesheets', () => {
  // --accent exists only because setup.ts imports tokens.css; `box-sizing: border-box` on body comes from base.css.
  const root = getComputedStyle(document.documentElement);
  expect(root.getPropertyValue('--accent').trim()).toBe('#2450d3');
  expect(getComputedStyle(document.body).boxSizing).toBe('border-box');
});
