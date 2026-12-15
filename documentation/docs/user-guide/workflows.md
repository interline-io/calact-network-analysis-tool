---
icon: lucide/route
---

# Common workflows and analyses

## Example workflow

```mermaid
graph LR
  A[Set date range] --> B[Choose area]
  B --> C[Run query]
  C --> D[Review maps and tables]
  D --> E[Export data]
```

## Analyses

Select **Advanced Analyses** in the sidebar for additional reports and exports.

### WSDOT Frequent Transit Service Study

See how frequent service is at stops in your area and how many people live nearby.

| Rating | Service |
| ------ | ------- |
| **Levels 1–6** | Level 1 is the most frequent; Level 6 is the least frequent, with at least two trips per day. |
| **Night** | A separate rating for late-night service. |

Ratings use the most frequent route serving each stop. They consider departures on your chosen weekday and weekend day, including daytime (9 am–5 pm) and extended hours (6–9 am and 5–10 pm). Some levels also consider service across all hours.

Choose a **weekday date**, a **weekend date**, and the census boundary and population datasets. Set the **stop buffer radius** to choose how far around each stop to count residents; it defaults to 800 m and can be set up to 1,000 m.

The results include a map and tables showing stops by rating and the population living near them.

### WSDOT Transit Stops and Transit Routes

Export stops and routes in your area for planning or mapping. The export includes standard transit schedule fields, stop service levels, and the source feed and version. Only stops served by active routes are included.

Choose a **weekday date**, a **weekend date**, and the census datasets. There is no stop buffer setting.

!!! tip "Choose an export format"

    Download **CSV** for spreadsheets or **GeoJSON** for GIS maps.

### NTD Annual Agency Metrics for VisionEval

Create CSV files for VisionEval, a policy modeling tool, using annual National Transit Database data. This analysis does **not** use your map area.

Choose a **state** and **report year**. The defaults are Washington and 2024; report years 2022–2024 are available.

The download contains vehicle revenue miles by urbanized area and transit mode, and operating cost per revenue mile by mode. Modes are matched to VisionEval categories, and records outside urbanized areas are excluded.
