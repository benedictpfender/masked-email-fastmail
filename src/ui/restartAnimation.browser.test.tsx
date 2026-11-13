import { afterEach, describe, expect, it } from 'vitest';
import { restartAnimations } from './restartAnimation';

const KEYFRAMES = '@keyframes restart-test-a { from { opacity: 1 } to { opacity: 0 } }';

function setUp() {
  const style = document.createElement('style');
  style.textContent = `${KEYFRAMES} @keyframes restart-test-b { from { width: 1px } to { width: 2px } }`;
  const element = document.createElement('div');
  element.style.cssText =
    'animation: restart-test-a 10s linear, restart-test-b 10s linear; transition: height 10s;';
  document.head.append(style);
  document.body.append(element);
  return { style, element };
}

const created: Element[] = [];
afterEach(() => {
  for (const node of created.splice(0)) node.remove();
});

function named(element: Element, name: string): CSSAnimation {
  const found = element
    .getAnimations()
    .find((animation) => animation instanceof CSSAnimation && animation.animationName === name);
  if (found === undefined || !(found instanceof CSSAnimation)) throw new Error(`No ${name}`);
  return found;
}

describe('restartAnimations', () => {
  it('rewinds the named CSS animation only', () => {
    const { style, element } = setUp();
    created.push(style, element);
    const a = named(element, 'restart-test-a');
    const b = named(element, 'restart-test-b');
    a.currentTime = 5000;
    b.currentTime = 5000;

    restartAnimations(element, 'restart-test-a');

    expect(a.currentTime).toBeLessThan(1000);
    expect(b.currentTime).toBeGreaterThanOrEqual(5000);
  });

  it('never touches a transition', () => {
    const { style, element } = setUp();
    created.push(style, element);
    element.style.height = '10px';
    void element.offsetHeight; // settles the start value, so the next change transitions
    element.style.height = '50px';
    const transition = element
      .getAnimations()
      .find((animation): animation is CSSTransition => animation instanceof CSSTransition);
    if (transition === undefined) throw new Error('No transition started');
    transition.currentTime = 5000;

    restartAnimations(element, 'height');

    expect(transition.currentTime).toBeGreaterThanOrEqual(5000);
  });
});
