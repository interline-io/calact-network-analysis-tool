import { onScopeDispose, watch, type Ref } from 'vue'
import { useElementSize } from '@vueuse/core'

// Publishes an element's height as a CSS variable on the page, so layout
// rules elsewhere can subtract the height: 0px while the element is absent.
export function usePublishedHeight (el: Ref<HTMLElement | null | undefined>, cssVar: string): void {
  const { height } = useElementSize(el, undefined, { box: 'border-box' })

  function publish (px: number): void {
    document.documentElement.style.setProperty(cssVar, `${px}px`)
  }

  watch(height, publish, { immediate: true })
  onScopeDispose(() => publish(0))
}
