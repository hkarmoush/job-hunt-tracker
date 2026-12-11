# Job hunt tracker

A small local app for tracking a job search: a daily "due today" list, a job feed of new leads, contacts pipeline, applications, the outreach log, target companies, tasks and LinkedIn replies to triage.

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
- `job_feed.json`: leads found by `job_feed.py`, with your Track/Dismiss decisions.

### Sync with ~/dev/job-hunt

The `/mine-*` routines keep a second copy in `~/dev/job-hunt` (CSV files written only by `leads.py`). `leads.py sync` keeps the two in step: people, connection state, applications and their stages, sends (invites, messages, comments, emails) and leads. It only moves a record forward and fills empty fields; it never overwrites text or deletes. The server runs it before it serves the data and after every save (set `JOB_HUNT_NOSYNC=1` to turn it off, `JOB_HUNT_LEADS` to point at another `leads.py`).

Every response carries a revision. A save from a page that loaded an older copy (because a sync or another tab changed the file) is refused with 409, and the page reloads the data and asks you to redo the last change, so a stale page can never undo a sync.

## Today and follow-up dates

The app opens on Today: every open task, live application and contact whose date has arrived, with buttons to finish it or push it 1, 3 or 7 days.

- Applications have a "Follow up on" date. Moving one to Applied sets it to 7 days after the application date unless you pick a date yourself.
- Each application has an interview log (date, round, with whom, questions asked, how it went, outcome) in its drawer. Adding one moves the stage forward and logs an interview touch. `leads.py interview` does the same from the command line.
- "Copy /mine-apply command" in the application drawer, and "Apply kit" on a lead card, copy the command that builds an apply kit in Claude Code.
- Contacts have the same field. Logging a DM sets it 5 days out, a connection request 7 days out, and a reply or an accepted request to today.

## Job feed

`job_feed.py` collects mobile roles from LinkedIn (Amman and the Gulf, through `python-jobspy`) and from the Remotive and Jobicy public APIs (remote roles open to Jordan). It keeps titles that match Flutter, iOS or mobile engineering, drops anything already in the feed or in your applications, and scores the rest. The Leads page adds what the CRM knows: target companies and people you know at the company.

A scheduled job (`jobfeed`, daily 08:00, in `~/dev/Github/scripts/schedule.sh`) runs the feed and the sync every morning. The server refreshes the feed itself only when it is older than 30 hours, and the Leads page has a "Check now" button. To run it by hand:

```bash
uv run --quiet --with python-jobspy python3 tracker/job_feed.py
```

LinkedIn blocks the search after a burst of requests. The feed then stops, keeps what it has, and shows a notice. Searches, pacing and the title filter are constants at the top of `job_feed.py`.
