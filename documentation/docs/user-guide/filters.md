---
icon: lucide/list-filter
---

# Filters

Once the initial query parameters are set the user can run the query. The results will show on the map and the user can then alter the available filters. 

![Map results after a query is run](../assets/images/user-guide/11.png)

The legend in the bottom right corner of the map explains the data already shown. The dots and lines represent stops and routes while the colors show the transit mode. 

Users can access the filter by clicking on the funnel icon in the left side menu. 

![Filters funnel icon in the left sidebar](../assets/images/user-guide/12.png)

## Timeframes

![Timeframes filter panel](../assets/images/user-guide/13.png)

By default, NAT shows all days and hours. Select the days of the week and, if desired, a time range to focus on when service operates.

For example, to look at weekday evening service, select the weekdays and set an evening time range. The map will only show routes that operate within the selected times on any of the selected days. Switch the day matching option to **All** to require routes to operate on all selected days instead of any selected day.

![Weekday and evening time selections](../assets/images/user-guide/14.png)

## Modes & Agencies

Choose which service types, modes, and agencies to include. NAT defaults to not showing flex services.

![Modes and agencies filter panel](../assets/images/user-guide/15.png)

### Service types

By default, NAT does not display flexible transit services described by GTFS-Flex. These services can be displayed by checking the box next to **Flex** in the **Service Types** section:

![Fixed-route and flex service type options](../assets/images/user-guide/16.png)

The user can select Fixed-Route or Flex or both to display. 

### Fixed-route modes

If the user has Fixed-Route selected, they can also select or deselect specified fixed-route modes. Options include light rail, subway, intercity rail, bus or ferry. The user can select any combination of these service modes.

![Fixed-route mode selections](../assets/images/user-guide/17.png)

### Agencies

NAT defaults to showing all agencies that meet the previously set filters. Users can deselect agencies from the list as desired and also search for agencies in the search bar. 

![Agency filter list](../assets/images/user-guide/18.png)

## Fixed-Route Services

This tab is available when fixed-route services are selected.

![Fixed-route services filter panel](../assets/images/user-guide/19.png)

### Route frequency

Under route frequency the user can opt to filter by how frequently a route operates. The top filter will display routes with a frequency equal to or less than the number provided. The second line will show routes with a frequency greater than the number provided. It is possible for the user to fill in both lines. Learn more about [how NAT calculates frequency](calculations.md).

### Stop visits

Under stop visits the user can filter by stop visits. Stop visits are calculated as the number of visits to a stop by any route across the days and times currently selected in the filters. The top filter will display stops with visits equal to or less than the number provided. The second line will show stops with visits greater than the number provided. It is possible for the user to fill in both lines. Routes will continue to appear on the map if one or more of their stops meet the filter requirements. 

### Stop statistical radius and buffer layer

The stop statistical radius controls how far around stops NAT measures census demographics. It is used in the Stops, Routes, Agencies, and Aggregation tables. Set it to `0` to disable the buffer calculations. The default is **402 m** (about ¼ mile); the control accepts values up to **1,600 m**.

When the radius is greater than zero, choose the **Buffer layer** used for buffer intersections. Tracts are the default; block groups are also available where loaded and can provide finer apportionment. Changing the buffer layer triggers a buffer-only refetch without rerunning the whole scenario.

### Stop clustering

Select **Cluster nearby stops across agencies** to find nearby stops served by different agencies—potential transfer hubs. **Max distance** is the largest distance between stops in a cluster, in meters.

You can optionally select **Filter by transfer time** and set a maximum transfer time. A stop must have a departure within that many minutes of a departure at another stop in the cluster. Transfer-time filtering is available after departures have loaded.

### Color coding

By default, the colors on the map correspond to the transit mode. This can be modified within this filter so that the colors instead represent the agency, route frequency, or stop visits. When the colors are updated, the legend will also automatically update to show what each color means. 

## Flex Services

This tab is available when Flex services are selected. Many agencies do not publish GTFS-Flex data, and available data may be incomplete. Contact the agency for questions about data completeness.

![Flex service filter options](../assets/images/user-guide/20.png)

### Advance notice

Filter services by how much notice riders must give in order to schedule a ride.

- **On-Demand**: the rider can schedule with no prior notice
- **Same day**: The rider can schedule within 24 hours
- **More than 24 hours**: The rider must must schedule a trip more than a day in advance

### Pick up and drop off options

Next the user can filter by whether a service picks up, drops off, or does both within the selected geographic area. 

### Rider eligibility

The next section allows the user to filter based on rider eligibility restrictions for flex services. At this time, NAT can only display whether eligibility restrictions exist or not. The GTFS-Flex spec currently does not make it possible to detail what the eligibility restrictions are.

### Color coding options

By default, flex services are color coded by agency. Users can change this to color code by advanced notice requirements instead. This will update the map and the legend. 

## Fares

Filter by fare category and amount. Fare information is available only when an agency publishes GTFS Fares data.

![Fares filter panel](../assets/images/user-guide/21.png)

### Fare category

Under **Fare Category** the user can select free, sometimes paid, always paid, and/or unknown. This will filter the data shown on the map by their standard single-ride fare: the feed's default rider category in GTFS Fares v2, or the published fare in Fares v1. Many agencies do not publish GTFS fares data and will show only if **unknown** is selected.

### Fare amount

Next the user can filter based on fare amount. This section only impacts routes where GTFS Fares data is available and will keep routes displayed that meet the fare amount input by the users. Users can filter by a maximum or minimum fare. 

## Map Display

The **Map Display** panel changes the visual presentation and census/aggregation overlays in the Map view.

![Map Display settings panel](../assets/images/user-guide/22.png)

### Base map

The only available option is **Streets**, which uses Protomaps vector tiles with a customized version of the “light” view and OpenStreetMap as the geographic source. Satellite imagery may be added later.

### Aggregation

Select **Show Agg. Areas** to display the selected aggregation areas on the map. This also adds the **Shade map by** selection to the legend. The checkbox must be on for the aggregation overlay to appear.

### Clipping mode

Clipping mode controls which portion of each census geography is measured and drawn. Clipped modes scale Census demographic values according to the portion included. The default is **Query area + stop buffers**.

| Option | What it includes |
| --- | --- |
| **None (full geographies)** | The complete census geographies, including areas outside the query area. Only geographies that intersect the query area are included. |
| **Query area** | Only the portion of each geography inside the current query area. |
| **Query area + stop buffers** | The portion inside both the query area and the configured stop statistical radius. Areas outside the selected buffers are not shaded. |
| **Areas outside stop buffers** | The portion inside the query area but outside every stop buffer. This can show Census statistics for areas not reached by transit. |

Changing the aggregate geography or stop radius recomputes data automatically.

### Aggregate by

Choose the Census geographic level used to group stop visits and demographic results. With **Show Agg. Areas** enabled, these geographies are also shown and shaded on the map. Available levels come from the TIGER dataset selected under **Query → Advanced Settings**, and not all levels are available for every query.

The default is **Census Tract**. When a stop buffer radius is set, some layers, such as Places, are disabled. Set the radius to `0` to disable buffer calculations and make more aggregation options available.

### Shade map by

Choose the statistic used to color the census choropleth. Options include stop-derived statistics—**Total stop visits** and **Number of stops**—and Census-derived statistics such as population, public transit commuters, household characteristics, and age or disability counts.

Color ranges are calculated by quantiles from the included data. The legend shows the ranges when **Show Agg. Areas** is on.

### Shade as density

For eligible additive counts, such as population, select **Shade as density** to shade by counts per unit of area instead of raw counts. The option is unavailable for statistics where density is not meaningful, such as percentages and stop counts.

### Only show geographies with stops

Select this option to exclude Census geographies that have no transit stops matching the current filters in the query area.

## Overlay

**Show geographic filters** displays the bounding-box or query-boundary outline on the map. It is on by default.

## Display Options

**Show filtered routes/stops** is on by default. It shows routes and stops that satisfy all filters as well as those that do not. Nonmatching features are visually smaller, thinner, or otherwise de-emphasized, so you can see which services were excluded.

Turn it off to hide routes, stops, agencies, clusters, and flex areas that do not satisfy the active filters.

## Settings

Under **Settings**, change the units of measurement between US and metric.

![Measurement unit settings](../assets/images/user-guide/23.png)
