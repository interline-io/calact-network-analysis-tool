# Query flow

> How a query gets from a blank page or a saved query to a run. The diagram is Mermaid: GitHub renders it, and so does VS Code's Markdown preview with the Markdown Preview Mermaid Support extension.

Every query, blank or saved, with or without geographies the user chose, goes through the same preflight when a run starts: Run Browse Query, Compare, or a WSDOT report. Opening a query checks nothing. When the preflight finds problems, nothing runs and a notice lists them; when it passes, the run starts, and the server still stops a run that names what it can't use. Saving a clean run freezes its feed versions for the next time the query opens.

```mermaid
---
config:
  flowchart:
    wrappingWidth: 280
---
flowchart TB
  subgraph Starts["Where a query starts"]
    subgraph Blank["Blank page"]
      B1["<b>No user geographies</b><br>The default box, dates and census datasets. No feed versions listed."]
      B2["<b>User geographies</b><br>Administrative boundaries, a file uploaded in this tab, or saved boundaries, which load from the account."]
    end
    subgraph Saved["Saved query or link"]
      B3["<b>No user geographies</b><br>The saved box, dates and datasets. A saved query's feed versions are frozen. Load opens it in a new tab."]
      B4["<b>User geographies</b><br>Administrative boundaries, or saved boundaries, which load from the account. An unsaved upload can't be part of one."]
    end
  end

  Q["<b>Query tab</b><br>Edit any input. A frozen query's first edit brings a heads-up; only a confirmed Unfreeze… lifts the freeze."]

  T1["<b>Run Browse Query</b><br>Runs the page's query."]
  T2["<b>Compare</b><br>Runs a saved or linked query beside the page's."]
  T3["<b>WSDOT Run Report</b><br>A report over the page's query. Census geographies lock its TIGER dataset."]

  P["<b>Preflight</b>: one check, the same for every query<br>• The area has loaded and can be used<br>• Both census datasets exist<br>• Its census geographies are in its TIGER dataset<br>• Every listed feed version exists, belongs to its feed and is imported"]

  C["<b>Can't run</b><br>Nothing runs, and a notice lists each problem to fix on the Query tab. A failed request shows in a toast. From Compare, the notice offers to open that query in a new tab."]

  R["<b>Runs</b><br>The page records the inputs; WSDOT first takes the query's area. The server still stops a run whose geographies are outside its dataset, or whose frozen versions it can't use."]

  Starts --> Q
  Q --> T1 & T2 & T3
  T1 & T2 & T3 --> P
  P -->|problems| C
  P -->|passes| R
  R -.->|Save query| Saved

  classDef step fill:#eeeeee,stroke:#888888,color:#111111
  classDef preflight fill:#cfe0fb,stroke:#2f5fa8,stroke-width:2px,color:#111111
  classDef cantRun fill:#f8d4dc,stroke:#b4405a,color:#111111
  classDef runs fill:#d4efd9,stroke:#2e8b47,color:#111111
  class B1,B2,B3,B4,Q,T1,T2,T3 step
  class P preflight
  class C cantRun
  class R runs
```
