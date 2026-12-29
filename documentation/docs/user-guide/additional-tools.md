---
icon: lucide/wrench
---

# Additional Tools

## Saving a query

NAT displays a summary of the query and results at the bottom of the Filters tab. Next to this summary is a vertical dot menu.

![Query summary and three-dot menu](../assets/images/user-guide/25.png)

Click the menu and select the option “Save query”. A box will pop up allowing you to name your query and then save it to your profile.

![Save query dialog](../assets/images/user-guide/26.png)

Saved queries can be accessed through your profile by clicking the bottom icon in the side menu.

![Saved queries in the account menu](../assets/images/user-guide/27.png)

From here you can load a saved query, rename a query, or delete saved queries.

## Query comparison

From the same menu you can access the ability to compare queries. Click the three dot menu at the bottom of the filters tab and select “Load comparison.”

![Load comparison menu option](../assets/images/user-guide/28.png)

From here you can either opt to load a save query or load a query by pasting in the URL.

![Saved query or URL comparison selection](../assets/images/user-guide/29.png)

Click the “compare” button and NAT will load your current and selected queries side by side.

![Two queries displayed side by side](../assets/images/user-guide/30.png)

Limited filtering options are available in comparison mode. Maps can be color coded by agency, transit mode, route frequency, or stop visits. You can select to show the aggregate areas and you can change what results are aggregated by to options other than census tract.

## Transfer Analyst

When viewing a report, users can select “Transfer Analyst” from the list of report options.

![Transfer Analyst report tab](../assets/images/user-guide/31.png)

Users can also access Transfer Analyst from the map by clicking on a stop and selecting “Enter Transfer Analyst.”

![Enter Transfer Analyst from a map stop](../assets/images/user-guide/37.png)

From the starting page users can choose a stop to analyze from the drop down menu and set a date and time if desired.

![Transfer Analyst stop, date, and time selection](../assets/images/user-guide/38.png)

The resulting transfer reports show all potential transfers that a rider can make from an incoming route to an outgoing route, as well as the potential transfers that the rider would have just missed. The reports consider transfer opportunities that a rider would have missed by five minutes up to transfers with 20 minutes to spare.

The system groups transfers into the following brackets:

- “Just missed” (red color in report tables): -5 minutes to 0 minutes of time to spare to make the transfer.
- “Close” (orange): 0 to 6 minutes of time.
- “Acceptable” (dark green): 6 to 10 minutes of time.
- “Unacceptable” (light green) 10 to 20 minutes of time.

Transfers with less than -5 minutes or greater than +20 minutes are ignored.

These are the default ranges, but users can set their own ranges by adjusting the settings

![Transfer report with transfer grades](../assets/images/user-guide/39.png)

### Report details

The report also shows the percentage of transfers that are close or acceptable and the median wait time.

Each trip displayed in the report can be clicked to show it individually.

![Clickable trip details in a transfer report](../assets/images/user-guide/40.png)

### Views

Users can switch to **Individual** view for the full table by selecting “Individual” from the options under the station drop down menu.

![Individual transfer report view](../assets/images/user-guide/41.png)

Individual view will show all incoming trips and list potential transfers underneath. This will show all possible transfers from the selected stop during the time frame selected.

Users can also select **Compass** from the same list of options to see a visualization of all transfers and their locations with respect to the chosen stop or stop cluster.

On the right, users can opt to display some, all, or none of the trip pairs listed.

![Compass view and trip pair options](../assets/images/user-guide/42.png)

### Additional options

From any of the three views, the user can access the additional options available to the right:

- **Stops & Platforms**
- **Wait & Walking**
- **Trip Filtering**

![Transfer Analyst additional options](../assets/images/user-guide/43.png)

By selecting Stops & Platforms, users can view the selected stop or stops in the selected stop cluster on the map. Stops can be removed in the list to the right of the map.

Under **Wait & Walking**, users can customize walk times and transfer grades. Users can switch between calculating walk times based on a straight line, or based on using the street network. Users can also change the walking speed by increasing or decreasing the number of seconds per meter.

![Stops and platforms view](../assets/images/user-guide/44.png)

Users can also change the ranges for the different transfer grades from this menu. Adjusting any of the numbers will automatically adjust the surrounding ranges to coordinate.

![Wait and walking settings](../assets/images/user-guide/45.png)

Finally, users can make changes to the connections settings.

- Checking the first box will show all possible connections, instead of just the first available connection on a route.
- Checking the second box will include all trips going back the way the rider came from on the original trip. Since this is not a typical transfer need, these trips are not counted by default.

![Transfer connection settings](../assets/images/user-guide/46.png)

From the **Trip Filtering** menu, users can see a visualization of all transfers and remove specific agencies or trips from the view and report.

![Trip filtering menu](../assets/images/user-guide/47.png)

### Export

To export data, select the **Share** button on the right. Users can create a link to the specific view, or opt to download `.csv` copies of the individual or summary views or SVG copies of the compass or wait time charts.
