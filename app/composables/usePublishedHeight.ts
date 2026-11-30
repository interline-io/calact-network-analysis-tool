import { onScopeDispose, watch, type Ref } from 'vue'

// Publishes an element's height as a CSS variable on the page, so layout
// rules elsewhere can subtract the height: 0px while the element is absent.
export function usePublishedHeight (el: Ref<HTMLElement | null | undefined>, cssVar: string): void {
  let observer: ResizeObserver | null = null

  function publish (px: number): void {
    document.documentElement.style.setProperty(cssVar, `${px}px`)
  }

  watch(el, (e) => {
    observer?.disconnect()
    observer = null
    if (!e) {
      publish(0)
      return
    }
    observer = new ResizeObserver(() => {
      publish(e.getBoundingClientRect().height)
    })
    observer.observe(e)
  }, { immediate: true })

  onScopeDispose(() => {
    observer?.disconnect()
    publish(0)
  })
}
