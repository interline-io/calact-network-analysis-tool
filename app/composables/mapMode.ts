// What a map does and shows for the state of the page: what its clicks go
// to, and how it draws the query area. The page decides it from what's open
// and whether a query has run, so the map, its legend and its viewer never
// work it out from the state of the page themselves.

// What a left click or tap can go to:
// - geographies: a selectable boundary, toggled (Administrative Boundary on
//   the Query tab)
// - features: stops, routes, clusters, flex areas and census areas, whose
//   popup opens; a click on none of them clears the selection
// - place: the access analysis's place, set or moved
export type MapClickTarget = 'geographies' | 'features' | 'place'

// What a right-click can go to:
// - geographies: a selected boundary, deselected
// - accessMenu: the menu offering an access analysis from or to the point.
//   A map that offers it also offers one from a stop's popup.
export type MapContextMenuTarget = 'geographies' | 'accessMenu'

// How the query area is drawn:
// - edit: with what changes it, the box's corner handles or the boundaries to
//   pick from (the Query tab before a query)
// - show: as the area a query runs on
// - hide: not at all. Before a query, it shows only while the Query panel is
//   open; the selection stays in the URL for when it opens again.
export type MapQueryArea = 'edit' | 'show' | 'hide'

// Each list is in order of precedence. A click goes to the first target that
// has something under the pointer; features, place and accessMenu take any
// click that reaches them. One that no target takes is left to the browser.
export interface MapInteraction {
  click: readonly MapClickTarget[]
  contextMenu: readonly MapContextMenuTarget[]
}

export interface MapMode extends MapInteraction {
  queryArea: MapQueryArea
}

// A map whose clicks do nothing, as the analysis views' maps.
export const NO_MAP_INTERACTION: MapInteraction = { click: [], contextMenu: [] }

export interface MapModeState {
  // The open tab, as tne.vue's rail names it
  tab: string
  // A query has run, or is running, and its inputs stay as it ran them
  queryRun: boolean
  // A query's results are loaded. They stay when the inputs reopen, as a
  // preset box picked from the debug menu does.
  hasResults: boolean
  // The Map Display setting "Show query area"
  showQueryArea: boolean
  // The comparison's map, beside the page's own
  comparison?: boolean
}

export function mapMode (s: MapModeState): MapMode {
  const settingArea: MapQueryArea = s.showQueryArea ? 'show' : 'hide'
  // Its stops and routes open popups; access analysis belongs to the page's
  // map.
  if (s.comparison) {
    return { click: ['features'], contextMenu: [], queryArea: settingArea }
  }
  // Boundaries are picked on the Query tab, until a query runs. After one,
  // the Query tab still shows the area its inputs describe.
  if (s.tab === 'query') {
    return {
      click: ['geographies', 'features'],
      contextMenu: ['geographies', 'accessMenu'],
      queryArea: s.queryRun ? 'show' : 'edit',
    }
  }
  if (!s.queryRun && !s.hasResults) {
    // Before a query, the Map tab has nothing to select, so a click sets the
    // access analysis's place.
    const click: MapClickTarget[] = s.tab === 'map' ? ['place'] : ['features']
    return { click, contextMenu: ['accessMenu'], queryArea: 'hide' }
  }
  return { click: ['features'], contextMenu: ['accessMenu'], queryArea: settingArea }
}
