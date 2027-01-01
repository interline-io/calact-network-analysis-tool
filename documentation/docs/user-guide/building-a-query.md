---
icon: lucide/search
---

# Building a query

Select **Start Building a Query** on the homepage. Initial query building has three parts:

1. [Date range](#date-range)
2. [Geographic bounds](#geographic-bounds)
3. [Advanced settings](#advanced-settings)

## Date range

Dates default to the soonest upcoming week. To change them, type a date in `YYYY-MM-DD` format or click the calendar icon and pick a date.

![Date range settings](../assets/images/user-guide/3.png)

After you choose a start date, the end date defaults to one week later. You can set it to any date that does not precede the start date.

!!! note

    Dates must use the ISO format, for example `2026-03-02`.

### Feed archive

To view historical data, select **Open Feed Archive** in the date range section.

![Feed archive option](../assets/images/user-guide/4.png)

From there you can:

- view all available feeds for each agency
- select older feeds to use
- exclude specific feeds

![Available agency feeds](../assets/images/user-guide/5.png)

## Geographic bounds

Choose the area to analyze using one of three methods.

=== "Bounding box"

    The default. Drag the box around the map and drag a corner to resize it. The query shows service only within the box.

    ![Bounding box map](../assets/images/user-guide/6.png)

=== "Area covered by map"

    Select **Covering extent of map** from the geographic bounds menu. NAT uses the boundaries of the visible map as the query area and updates them as you move or zoom the map.


=== "Administrative boundary"

    Select **Administrative boundaries** to choose preset boundaries based on US Census data. Choose a boundary type, then search and select one or more areas. You can combine selections from different boundary types, such as a city and a county. Selected areas appear on the map.

### Saved or uploaded boundaries

Select **Saved or uploaded boundaries** to use a custom query area. Choose a GeoJSON file to upload, or drag and drop it into the upload box. You can also use saved boundaries from your profile.

![Saved or uploaded boundary options](../assets/images/user-guide/A.png)

## Advanced settings

You can run a query without changing the advanced settings. They let you choose which data to load, change the Census dataset, and change how data is displayed in reports.

![Advanced query settings](../assets/images/user-guide/B.png)

### Data to Load

You may exclude certain types of data; all are included by default. For very large geographic bounds (such as entire state areas), removing unnecessary datasets may improve load times and performance.

### Census geography datatset

NAT currently uses the Census geographic boundaries from 2021. 

### Aggregate by Census geographic hierarchy level

This aggregation level is as the default in maps and reports, and can also be changed after loading the query.
