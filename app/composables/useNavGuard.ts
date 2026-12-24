// Asks before the user discards work they would have to run again (#491).
//
// A component that holds such work declares it with useNavGuard. The nav-guard
// plugin asks before the user leaves for another page, or closes or refreshes
// the tab, and confirmDiscard asks anywhere else the app would discard it.

import { onScopeDispose, shallowReactive, toValue, type MaybeRefOrGetter } from 'vue'

export interface NavGuardWork {
  kind: 'query' | 'analysis'
  running: MaybeRefOrGetter<boolean>
  hasResults: MaybeRefOrGetter<boolean>
}

// The work of every component now mounted. One set for the app, as there is
// one tab to close. It holds each component's live state, not a copy.
const guarded = shallowReactive(new Set<NavGuardWork>())

// Guards a component's work for as long as the component is mounted
export function useNavGuard (work: NavGuardWork) {
  guarded.add(work)
  onScopeDispose(() => guarded.delete(work))
}

// The question to ask before discarding work, of one kind or of any, or ''
// when there is none to discard
export function discardWarning (kind?: NavGuardWork['kind']): string {
  const work = [...guarded].filter(w => !kind || w.kind === kind)
  if (work.some(w => toValue(w.running))) {
    return `${kind === 'analysis' ? 'An analysis' : 'A query or analysis'} is still running. Continuing will discard it, and you'll need to run it again. Do you want to continue?`
  }
  const kinds = (['query', 'analysis'] as const).filter(k => work.some(w => w.kind === k && toValue(w.hasResults)))
  if (kinds.length === 0) {
    return ''
  }
  return `You have ${kinds.join(' and ')} results loaded. Continuing will clear them, and you'll need to run the ${kinds.join(' and ')} again. Do you want to continue?`
}

// Whether to go ahead with discarding work, of one kind or of any. Asks the
// user only when there is some.
export function confirmDiscard (kind?: NavGuardWork['kind']): boolean {
  const warning = discardWarning(kind)
  return !warning || confirm(warning)
}
