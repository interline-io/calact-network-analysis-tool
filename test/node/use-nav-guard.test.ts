import { afterEach, describe, it, expect, vi } from 'vitest'
import { effectScope, ref, type EffectScope } from 'vue'
import { confirmDiscard, discardWarning, useNavGuard, type NavGuardWork } from '../../app/composables/useNavGuard'

// Components, as scopes that end when they unmount
const mounted: EffectScope[] = []
function mount (kind: NavGuardWork['kind']) {
  const work = { running: ref(false), hasResults: ref(false) }
  const scope = effectScope()
  scope.run(() => useNavGuard({ kind, ...work }))
  mounted.push(scope)
  return { ...work, unmount: () => scope.stop() }
}

afterEach(() => {
  mounted.splice(0).forEach(scope => scope.stop())
  vi.unstubAllGlobals()
})

describe('useNavGuard', () => {
  it('follows a component\'s work until it unmounts', () => {
    const query = mount('query')
    expect(discardWarning()).toBe('')
    query.running.value = true
    expect(discardWarning()).toContain('still running')
    query.running.value = false
    query.hasResults.value = true
    expect(discardWarning()).toContain('You have query results loaded')
    query.unmount()
    expect(discardWarning()).toBe('')
  })

  it('names all the work that would be discarded, or only the kind asked about', () => {
    mount('query').hasResults.value = true
    expect(discardWarning('analysis')).toBe('')
    const analysis = mount('analysis')
    analysis.hasResults.value = true
    expect(discardWarning()).toContain('query and analysis results')
    expect(discardWarning('analysis')).toContain('You have analysis results loaded')
    analysis.running.value = true
    expect(discardWarning('analysis')).toContain('An analysis is still running')
  })

  it('asks only when there is work to discard, and goes by the answer', () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const query = mount('query')
    expect(confirmDiscard()).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
    query.hasResults.value = true
    expect(confirmDiscard()).toBe(false)
    confirm.mockReturnValue(true)
    expect(confirmDiscard()).toBe(true)
    expect(confirm).toHaveBeenCalledTimes(2)
  })
})
