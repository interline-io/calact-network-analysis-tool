// Resolves once the browser has painted the page as it stands. Vue's updates
// run before the frame, so a change made before the call is on screen by then.
export function afterPaint (): Promise<void> {
  // A hidden page paints nothing, and holds frame callbacks until it is shown.
  if (document.visibilityState === 'hidden') {
    return Promise.resolve()
  }
  return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)))
}
