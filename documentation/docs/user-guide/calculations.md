---
icon: lucide/calculator
---

# How NAT calculates results

This page explains how NAT computes statistics and other numbers, such as service frequency.

!!! info "Where calculations happen"

    Geometry calculations (buffers, intersections, areas) are performed by the Transitland API, not in your browser. Filtering after data is fetched happens in the browser.

## Route frequency

Route frequency is the average gap between departures, called the **headway**, in minutes. A smaller number means more frequent service.

### How NAT measures it

1. **Departures come from scheduled trips.** Trips defined by frequency (for example, "every 10 minutes from 6 am to 9 am") are expanded into individual departures.
2. **Only your selected days are used.** Dates that fall on weekdays you haven't selected are dropped.
3. **One representative stop is chosen per route, direction, and date.** This is the stop inside your study area with the most departures. If stops tie, the one with the lower stop ID is used.
4. **Each trip counts once at that stop.** This keeps a loop route's return to its starting stop from looking like a very short gap. If a trip visits the stop more than once, a visit where riders can board is preferred over a drop-off-only visit.
5. **Departures are limited to your time-of-day window** and sorted in order.
6. **Gaps are measured within each day only.** The gap is the time between one departure and the next. NAT never measures a gap across midnight or between two different days.
7. **Gaps under 2 minutes are ignored** as noise, such as duplicate or near-duplicate departures.
8. **The busier direction is used.** The direction with more total departures is kept and the other is ignored. If the directions tie, direction 0 is used.

### What is reported

For each route, NAT stores three values, shown in minutes:

| Value | Meaning |
| --- | --- |
| **Average frequency** | The mean of all remaining gaps |
| **Fastest frequency** | The smallest gap |
| **Slowest frequency** | The largest gap |

$$
\text{average frequency} = \frac{\text{sum of all gaps (min)}}{\text{number of gaps}}
$$

### Filtering by frequency

The **Avg. Frequency ≦ X min** and **Avg. Frequency > X min** filters compare X against each route's average frequency. When either filter is on, routes with no usable gaps are excluded. A route with no usable gaps has too few departures, or only gaps under 2 minutes.

### Caveat flags

NAT flags routes whose average may be misleading:

- **Irregular:** the route has at least 3 gaps, and its longest gap is at least 3× the median gap and at least 2 hours. For example, frequent service with one long midday break.
- **Directions differ:** the average gaps in the two directions differ by more than 1.5×.

### Trips per day and per hour

NAT also reports the average number of trips per day and per hour for a route. These divide by **all calendar days in your date range**, not just days with service. A route that runs only on some days will therefore show a lower average.

## Stop visits

For stops, NAT reports **visits** rather than frequency. A visit is one scheduled departure at the stop, counted across **all routes** that serve it.

- For each selected date, NAT counts every departure at the stop inside your time-of-day window.
- It records the total number of **visits** and the number of **days** counted. This is done overall and for each weekday.

$$
\text{average visits per day} = \frac{\text{total visits}}{\text{number of days}}
$$

- A weekday has **all-date service** only if every date of that weekday in your range had at least one visit.

### Filtering by stop visits

The **Stop visits ≦** and **Stop visits >** filters test a stop's **total** visit count over the selected dates, not the daily average. A route stays included if at least one of its stops passes.

!!! note "Stop frequency in the WSDOT study"

    The WSDOT study uses "frequency" for stops in a different way. It means **departures per hour** on one chosen weekday and one chosen weekend day. That value is compared against the study's service-level thresholds.

## Other statistics

[insert descriptions of other calculated values]
