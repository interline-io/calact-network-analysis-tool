import type { Command } from 'commander'
import { format, nextMonday, nextSunday } from 'date-fns'
import { cannedBboxes, parseBbox, parseDate, BasicGraphQLClient, apiFetch, SCENARIO_DEFAULTS, STOP_BUFFER_DEFAULT_LAYER } from '~~/src/core'
import type { ScenarioData, ScenarioConfig } from '~~/src/scenario'
import { isRunRefusal, runScenarioFetcher } from '~~/src/scenario'

export function scenarioOptionsAdd (program: Command): Command {
  return program
    .option('--bbox <bbox>', 'Bounding box in format "min_lon,min_lat,max_lon,max_lat"')
    .option('--geography-ids <ids>', 'Comma-separated census geography ids to clip to, instead of a bbox')
    .option('--start-date <date>', 'Start date (YYYY-MM-DD)')
    .option('--end-date <date>', 'End date (YYYY-MM-DD)')
    .option('--start-time <time>', 'Start time (HH:MM)', '06:00')
    .option('--end-time <time>', 'End time (HH:MM)', '22:00')
    .option('--output <format>', 'Output format (json|csv|summary)', 'summary')
    .option('--save-scenario-data <filename>', 'Save scenario data and config to file')
    .option('--aggregate-layer <layer>', 'Census geography layer for aggregation (e.g., tract, bg)', 'tract')
    .option('--bbox-name <name>', 'Use canned bounding box', 'portland')
    .option('--stop-buffer-radius <meters>', 'Stop buffer radius in meters; > 0 enables the per-stop/route/agency buffer passes', Number.parseFloat, SCENARIO_DEFAULTS.stopBufferRadius)
    .option('--stop-buffer-layer <layer>', 'Census geography layer the buffer passes intersect against', STOP_BUFFER_DEFAULT_LAYER)
}

export function configureScenarioCli (program: Command) {
  scenarioOptionsAdd(program)
    .allowUnknownOption(false)
    .action(async (options) => {
      const opts = options as ScenarioCliOptions
      scenarioOptionsCheck(opts)
      console.log('🚌 Starting transit scenario fetch...')

      // Parse configuration from CLI options
      const config: ScenarioConfig = {
        reportName: opts.reportName || '',
        bbox: opts.bbox ? parseBbox(opts.bbox) : undefined,
        geographyIds: parseGeographyIds(opts.geographyIds),
        startDate: parseDate(opts.startDate)!,
        endDate: parseDate(opts.endDate)!,
        aggregateLayer: opts.aggregateLayer,
        geoDatasetName: SCENARIO_DEFAULTS.geoDatasetName,
        // The buffer and census-values phases both gate on this, so the CLI
        // only reaches them once it is set.
        tableDatasetName: SCENARIO_DEFAULTS.tableDatasetName,
        stopBufferRadius: opts.stopBufferRadius || 0,
        stopBufferLayer: opts.stopBufferLayer,
      }

      const client = new BasicGraphQLClient(
        (process.env.TRANSITLAND_API_BASE || '') + '/query',
        apiFetch(process.env.TRANSITLAND_API_KEY || '')
      )

      // Create a controller that optionally saves to file
      const controller = createStreamController(opts.saveScenarioData)
      const result = await runScenarioFetcher(controller, config, client)
      if (isRunRefusal(result)) {
        console.error(`❌ Error: ${result.refusal}`)
        process.exit(1)
      }

      // Output results based on format
      switch (opts.output) {
        case 'json':
          console.log(JSON.stringify(result, null, '  '))
          break

        case 'csv':
          scenarioOutputCsv(result)
          break

        case 'summary':
        default:
          scenarioOutputSummary(result)
          break
      }

      return result
    })
}

/**
 * Utilities
 */
export function scenarioOptionsCheck (options: ScenarioCliOptions) {
  // --bbox-name defaults to a canned box, so the assignment below would
  // otherwise overwrite an explicit geography with Portland.
  if (!options.geographyIds) {
    if (options.bboxName) {
      const b = cannedBboxes[options.bboxName as keyof typeof cannedBboxes]
      options.bbox = b?.bboxString
      options.reportName = options.reportName || b?.label || ''
    }
    if (!options.bbox) {
      console.error('❌ Error: Must provide --bbox or --geography-ids')
      process.exit(1)
    }
  }

  // Check for required environment variables
  try {
    checkTransitlandEnv()
  } catch {
    console.error('❌ Error: missing required environment variables')
    process.exit(1)
  }

  const today = new Date() // Or any starting date you desire
  const monday = nextMonday(today)
  if (!options.startDate) {
    options.startDate = format(monday, 'yyyy-MM-dd')
    console.log('using next monday as start date:', options.startDate)
  }
  if (!options.endDate) {
    options.endDate = format(nextSunday(monday), 'yyyy-MM-dd')
    console.log('using next sunday as end date:', options.endDate)
  }
}

/**
 * CLI options interface for scenario commands
 */
// Census geography ids as the UI carries them. Exits on a non-integer rather
// than dropping it, since a silently narrowed region reads as a real result.
export function parseGeographyIds (ids?: string): number[] | undefined {
  if (!ids) {
    return undefined
  }
  return ids.split(',').map((s) => {
    const n = Number(s.trim())
    if (!Number.isInteger(n)) {
      console.error(`❌ Error: --geography-ids expects integers, got "${s.trim()}"`)
      process.exit(1)
    }
    return n
  })
}

export interface ScenarioCliOptions {
  reportName: string
  bbox?: string
  geographyIds?: string
  bboxName: string
  startDate: string
  endDate: string
  startTime: string
  endTime: string
  output: string
  aggregateLayer: string
  stopBufferRadius: number
  stopBufferLayer: string
  saveScenarioData?: string
}

/**
 * Output summary of results
 */
export function scenarioOutputSummary (result: ScenarioData) {
  console.log('\n📊 Results Summary:')
  console.log(`🚏 Total Stops: ${result.stops.length}`)
  console.log(`🚌 Total Routes: ${result.routes.length}`)

  const markedStops = result.stops.filter((s: any) => s.marked)
  const markedRoutes = result.routes.filter((r: any) => r.marked)

  console.log(`✅ Filtered Stops: ${markedStops.length}`)
  console.log(`✅ Filtered Routes: ${markedRoutes.length}`)

  if (markedRoutes.length > 0) {
    console.log('\n🚌 Sample Routes:')
    markedRoutes.slice(0, 5).forEach((route: any) => {
      console.log(`  - ${route.route_name} (${route.route_mode}) - ${route.agency_name}`)
    })
  }
}

/**
 * Output CSV format (simplified)
 */
export function scenarioOutputCsv (result: any) {
  console.log('\n📄 Routes CSV:')
  console.log('id,route_name,route_mode,agency_name,marked')
  result.routes.forEach((route: any) => {
    console.log(`${route.id},"${route.route_name}","${route.route_mode}","${route.agency_name}",${route.marked}`)
  })

  console.log('\n📄 Stops CSV:')
  console.log('id,stop_name,marked,routes_count')
  result.stops.forEach((stop: any) => {
    const routeCount = stop.route_stops?.length || 0
    console.log(`${stop.id},"${stop.stop_name || 'Unnamed'}",${stop.marked},${routeCount}`)
  })
}

/**
 * Check environemnt config
 */
export function checkTransitlandEnv () {
  const apiEndpoint = process.env.TRANSITLAND_API_BASE
  const apiKey = process.env.TRANSITLAND_API_KEY

  if (!apiEndpoint) {
    console.error('❌ Error: TRANSITLAND_API_BASE environment variable is required')
    console.error('   Please set it to your TransitLand GraphQL API endpoint')
    console.error('   Example: export TRANSITLAND_API_BASE="https://api.transit.land/api/v2"')
    throw new Error('Missing TRANSITLAND_API_BASE environment variable')
  }

  if (!apiKey) {
    console.error('❌ Error: TRANSITLAND_API_KEY environment variable is required')
    console.error('   Please set it to your TransitLand API key')
    console.error('   Example: export TRANSITLAND_API_KEY="your_api_key_here"')
    throw new Error('Missing TRANSITLAND_API_KEY environment variable')
  }
}

/**
 * A stream controller standing in for the HTTP response the server writes to.
 *
 * The stream is always drained, whether or not anything is being saved. An
 * unread ReadableStream queues every chunk that is enqueued into it, so a CLI
 * run that left it unread held the whole NDJSON payload in memory and reported
 * memory numbers the server would never see. Draining keeps `DEBUG_MEMORY=1`
 * runs an honest proxy for the request path.
 */
export function createStreamController (saveToFile?: string): ReadableStreamDefaultController {
  let controller: ReadableStreamDefaultController

  const stream = new ReadableStream({
    start (ctrl) {
      controller = ctrl
    }
  })

  const reader = stream.getReader()
  const decoder = new TextDecoder()

  // Import fs dynamically to handle Node.js environment
  import('node:fs').then(async (fs) => {
    const writeStream = saveToFile ? fs.createWriteStream(saveToFile) : undefined

    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) { break }

        // `stream: true`, because chunks are sized by the writer rather than
        // by character boundaries: a stop name's multi-byte sequence split
        // across two reads would otherwise decode as two replacement
        // characters and be saved as mojibake in otherwise valid JSON.
        writeStream?.write(decoder.decode(value, { stream: true }))
      }
      writeStream?.write(decoder.decode())
    } catch (error) {
      console.error('Error reading scenario stream:', error)
    } finally {
      writeStream?.end()
      reader.releaseLock()
    }
  }).catch((error) => {
    console.error('Error importing fs module:', error)
  })

  return controller!
}
