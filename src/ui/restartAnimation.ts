/**
 * Starts the CSS animation(s) of `element` called `animationName` over from the beginning. Only
 * CSSAnimation instances with that name: other animations and transitions are left alone.
 */
export function restartAnimations(element: Element, animationName: string): void {
  for (const animation of element.getAnimations()) {
    if (animation instanceof CSSAnimation && animation.animationName === animationName) {
      animation.currentTime = 0;
    }
  }
}
