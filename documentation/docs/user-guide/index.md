---
icon: lucide/book-open
---

# User Manual

The User Manual covers all the basic functionality of NAT: creating an account, building queries, applying filters, understanding the data, and exporting reports.

!!! info "Account Requirements"

    Using NAT requires a Transitland account. [include requirements for signing up]

## Get started

1. [Create a Transitland account](account.md) and log in to NAT.
2. Select **Start Building a Query** on the homepage.
3. Choose a date range and geographic area. See [Building a query](building-a-query.md) for the available options.
4. Explore the results in maps, tables, and reports.

[insert screenshot: a completed query]

## Summary of functionality

NAT was built with common use cases of transit analysts in mind, with the flexibility to explore data spatially, on the map, and in tabular format. Data comes primarily from GTFS, GTFS-Flex, and Census sources.

!!! warning ""

    NAT is built primarily for analyzing schedule and demographic data, and does not include Realtime sources.

### Visualize transit services

Select geographical areas either by administrative boundaries, map bounds, or custom defined geographies, and view all fixed-route services within that area on an interactive map (as well as demand-responsive services where data is available). Change map views to color and shade the map by statistics such as frequency and transit mode.

### Filter by time of day, service type, frequency, and more

Advanced filters include date ranges, days of week, time of day, minimum or maximum frequency, modes of transit, fares, and transfers. 

### Explore census data

Show statistics on population demographics, view transit service coverage of census areas including block groups, tracts, counties, and states, and set custom distance buffers to determine the percentage served by transit.

### Generate and export tabular reports

Create tables for more advanced reports and analyses, using the same filters as the map view. Show data by route, stop, census area, agency, and more. Export data as a CSV for use in Excel or import into advanced workflows such as R or Python.

### Run pre-set advanced analyses

NAT is able to perform a set of recurring State and Federal analyses for various projects, which will also be confined to the defined query area. These may be expanded in the future, as stakeholders define high-priority analyses.

### Save common geographical areas and queries

Formats such as geojson may be uploaded to NAT and reused for recurring queries and analyses. Queries can easily be saved and shared.

### Compare queries

Compare two queries, allowing analysts to visualize differences in service on different days, timeframes, or with different filter settings.
