# Job hunt tracker

A small local app for tracking a job search: contacts pipeline, applications, the outreach log, target companies, tasks and LinkedIn replies to triage.

It is one HTML page plus a stdlib Python server. No build step, no dependencies.

## Run

```bash
python3 tracker/server.py          # from the folder that holds linkedin_crm.json
open http://127.0.0.1:8765
```

Environment variables:

- `PORT`: port to listen on (default `8765`).
- `JOBHUNT_ROOT`: folder that holds `linkedin_crm.json` (default: the parent of this folder).

The data file is never part of this repo. Every save keeps a timestamped copy of the previous file in `$JOBHUNT_ROOT/.backup/` (last 50), and rebuilds `linkedin_crm.xlsx` if `build_crm.py` and `openpyxl` (or `uv`) are available.

## Data

- `linkedin_crm.json`: `people`, `companies`, `interactions`, `applications`, `tasks`, `reply_decisions`.
- `.tmp/linkedin_replies_*.json`: the latest LinkedIn reply scan, shown on the Replies page.
