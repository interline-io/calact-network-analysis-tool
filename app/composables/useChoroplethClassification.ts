import { computed, type ComputedRef, type Ref } from 'vue'
import {
  AGG_CLIP_MODE_OPTIONS,
  CENSUS_COLUMNS,
  CHOROPLETH_ELEMENT_OPTIONS,
  buildChoroplethClassification,
  censusApportionGeometry,
  censusApportionMode,
  censusApportionRatio,
  densityPerArea,
  deriveApportionedColumn,
  getChoroplethColor,
  isElementDensityEligible,
  pickChoroplethValue,
  type AggClipMode,
  type CensusFormat,
  type CensusGeographyData,
  type ChoroplethClassification,
  type Feature,
  type UnitSystem,
} from '~~/src/core'
import type { CensusDataset, CensusGeography } from '~~/src/tl'

interface UseChoroplethClassificationInput {
  choroplethAggregateData: ComputedRef<Array<Record<string, unknown>>>
  censusGeographies: ComputedRef<Map<string, CensusGeographyData> | undefined>
  choroplethGeoResult: Ref<{ census_datasets: CensusDataset[] } | null | undefined>
  showAggAreas: Ref<boolean>
  aggClipMode: Ref<AggClipMode>
  choroplethElement: Ref<string>
  shadeByDensity: Ref<boolean>
  unitSystem: Ref<UnitSystem>
}

// Wires the pure choropleth math from `src/core/choropleth.ts` to Vue refs.
export function useChoroplethClassification (input: UseChoroplethClassificationInput) {
  const { showAggAreas, aggClipMode, choroplethElement, shadeByDensity, unitSystem } = input

  const isDensityEligible = computed(() => isElementDensityEligible(choroplethElement.value))

  // Memoized so classification + feature generation share one pass.
  const pickedByGeoid = computed((): Map<string, number | null> => {
    const aggData = input.choroplethAggregateData.value
    const element = choroplethElement.value
    const isDensity = shadeByDensity.value && isDensityEligible.value
    const geos = input.censusGeographies.value
    const unit = unitSystem.value
    const mode = aggClipMode.value
    const out = new Map<string, number | null>()
    for (const a of aggData) {
      const row = a as Record<string, any>
      out.set(row.geoid as string, pickChoroplethValue(row, element, isDensity, geos, unit, mode))
    }
    return out
  })

  const choroplethClassification = computed((): ChoroplethClassification => {
    const element = choroplethElement.value
    const label = CHOROPLETH_ELEMENT_OPTIONS.find(o => o.value === element)?.label || element
    const format: CensusFormat = CENSUS_COLUMNS.find(c => c.id === element)?.format || 'integer'
    const isDensity = shadeByDensity.value && isDensityEligible.value
    return buildChoroplethClassification({
      pickedByGeoid: pickedByGeoid.value,
      element,
      label,
      format,
      isDensity,
    })
  })

  const choroplethGeoLookup = computed((): Map<string, CensusGeography> => {
    const lookup = new Map<string, CensusGeography>()
    for (const ds of input.choroplethGeoResult.value?.census_datasets || []) {
      for (const geo of ds.geographies || []) {
        lookup.set(geo.geoid, geo)
      }
    }
    return lookup
  })

  // Feature properties carry only geoid/name + styling — the census panel
  // looks up the full row by geoid on click instead of bloating each feature.
  const choroplethFeatures = computed((): Feature[] => {
    if (!showAggAreas.value) { return [] }
    const mode = aggClipMode.value

    const aggData = input.choroplethAggregateData.value
    if (aggData.length === 0) { return [] }
    const geoLookup = choroplethGeoLookup.value
    const censusGeos = input.censusGeographies.value
    const { palette, breaks, label, format } = choroplethClassification.value
    const element = choroplethElement.value
    const elementCol = CENSUS_COLUMNS.find(c => c.id === element)
    const elementIsDensityEligible = elementCol?.densityEligible ?? false
    const picked = pickedByGeoid.value

    const features: Feature[] = []
    for (const agg of aggData) {
      const aggRow = agg as Record<string, any>
      const geo = geoLookup.get(aggRow.geoid as string)
      const censusGeo = censusGeos?.get(aggRow.geoid as string)

      // The clipped outline when the scenario fetched one, so the polygon
      // covers the footprint its value was computed over. Falls back to the
      // full geography until then.
      const geometry = (censusGeo && censusApportionGeometry(censusGeo, mode)) || geo?.geometry
      const featureId = censusGeo?.id ?? geo?.id
      if (!geometry || featureId == null) { continue }

      const pickedValue = picked.get(aggRow.geoid as string) ?? null
      const fullValue = (aggRow[element] ?? null) as number | null

      // The hover tooltip's value and density. A count covers only the part of
      // the geography drawn; ratios and medians describe all of it.
      let shadedValue = fullValue
      let shadedValueLabel = 'Whole geography'
      let densityValue: number | null = null
      if (censusGeo && elementIsDensityEligible) {
        const clip = censusApportionMode(censusGeo, mode)
        shadedValue = deriveApportionedColumn(censusGeo.values, censusApportionRatio(censusGeo, mode), element)
        shadedValueLabel = AGG_CLIP_MODE_OPTIONS.find(o => o.value === clip)!.countLabel
        densityValue = densityPerArea(fullValue, censusGeo.landArea, unitSystem.value)
      }

      features.push({
        type: 'Feature',
        id: featureId.toString(),
        geometry,
        properties: {
          'geoid': aggRow.geoid,
          'name': aggRow.name,
          // Hover-tooltip fields read by map-viewer-ts.
          'stops_count': aggRow.stops_count ?? 0,
          'routes_count': aggRow.routes_count ?? 0,
          'agencies_count': aggRow.agencies_count ?? 0,
          'visit_count_total': aggRow.visit_count_total ?? 0,
          // Currently-shaded element: its value, what that covers, and density.
          'shaded_element': element,
          'shaded_label': label,
          'shaded_format': format,
          'shaded_value': shadedValue,
          'shaded_value_label': shadedValueLabel,
          'shaded_density_value': densityValue,
          'fill': getChoroplethColor(pickedValue, palette, breaks),
          'fill-opacity': 0.45,
          // The selected area is drawn over these by the map, in the
          // highlight color.
          'stroke': '#333',
          'stroke-width': 1.5,
          'stroke-opacity': 0.7,
        }
      })
    }
    return features
  })

  return {
    choroplethClassification,
    choroplethFeatures,
  }
}
