"""Daily job feed for the tracker.

Collects mobile roles (LinkedIn for Amman and the Gulf, public remote-job APIs for remote), keeps the relevant ones, drops what is
already in the feed or in the CRM's applications, and writes $JOBHUNT_ROOT/job_feed.json.

Run by hand:   uv run --quiet --with python-jobspy python3 tracker/job_feed.py
The tracker server runs the same thing when the feed is older than 20 hours.

  --scrape-only FILE   scrape and write raw rows to FILE without touching the feed
  --hours N            only postings from the last N hours (default 96)
"""
import argparse
import json
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.environ.get("JOBHUNT_ROOT") or os.path.dirname(HERE))
FEED = os.path.join(ROOT, "job_feed.json")
CRM = os.path.join(ROOT, "linkedin_crm.json")

# LinkedIn, through python-jobspy: (region label, search term, location).
# Plain terms only: LinkedIn's guest search turns OR queries into noise.
SEARCHES = [
    ("Amman", "Flutter", "Amman, Jordan"),
    ("Amman", "iOS", "Amman, Jordan"),
    ("Amman", "Mobile", "Amman, Jordan"),
    ("Gulf", "Flutter", "Saudi Arabia"),
    ("Gulf", "Mobile Lead", "Saudi Arabia"),
    ("Gulf", "Flutter", "United Arab Emirates"),
    ("Gulf", "Mobile Lead", "United Arab Emirates"),
    ("Gulf", "Flutter", "Qatar"),
]
RESULTS = 15            # per search; more pages means more requests and an earlier block
PAUSE = 10              # seconds between LinkedIn searches
# Public remote-job APIs: (name, url, list key, field names). Their search is loose,
# so every row still has to pass the title filter below.
BOARDS = [
    ("Remotive", "https://remotive.com/api/remote-jobs?category=software-dev", "jobs",
     {"title": "title", "company": "company_name", "where": "candidate_required_location", "url": "url", "date": "publication_date"}),
    ("Jobicy", "https://jobicy.com/api/v2/remote-jobs?count=50&tag=flutter", "jobs",
     {"title": "jobTitle", "company": "companyName", "where": "jobGeo", "url": "url", "date": "pubDate"}),
    ("Jobicy", "https://jobicy.com/api/v2/remote-jobs?count=50&tag=ios", "jobs",
     {"title": "jobTitle", "company": "companyName", "where": "jobGeo", "url": "url", "date": "pubDate"}),
    ("Remote OK", "https://remoteok.com/api?tag=flutter", None,
     {"title": "position", "company": "company", "where": "location", "url": "url", "date": "date"}),
    ("Remote OK", "https://remoteok.com/api?tag=ios", None,
     {"title": "position", "company": "company", "where": "location", "url": "url", "date": "date"}),
]
# Remote roles are only worth showing if someone based in Jordan can take them.
OPEN_TO_JORDAN = re.compile(r"worldwide|anywhere|global|emea|middle east|mena|jordan", re.I)
KEEP_DAYS = 30          # untouched leads older than this are dropped
MOBILE = re.compile(r"\b(flutter|dart|ios|swift|swiftui|mobile|cross[- ]platform)\b", re.I)
CORE = re.compile(r"\b(flutter|dart|ios|swift|swiftui)\b", re.I)
OTHER_STACK = re.compile(r"\b(android|kotlin|react[- ]native|xamarin|ionic|\.net|maui)\b", re.I)
NOT_ENGINEERING = re.compile(
    r"\b(intern|internship|junior|jr|trainee|graduate|fresh|sales|marketing|qa|quality|tester|test|"
    r"designer|design|product manager|product owner|recruiter|talent|support|technician|repair|"
    r"account|business|analyst|writer|instructor|trainer|teacher|games?|unity|nationals?)\b", re.I)
SENIOR = re.compile(r"\b(lead|principal|staff|head|manager|architect|director)\b", re.I)
MID_SENIOR = re.compile(r"\b(senior|sr)\b", re.I)


def norm(s):
    s = re.sub(r"\(.*?\)", " ", str(s or "").lower())
    s = re.sub(r"\b(llc|ltd|inc|co|company|group|technologies|technology|tech|solutions|fz|fze|wll)\b", " ", s)
    return re.sub(r"[^a-z0-9؀-ۿ]+", " ", s).strip()


def job_key(url):
    m = re.search(r"/jobs/view/(\d+)", url or "")
    return "li" + m.group(1) if m else re.sub(r"[^a-z0-9]+", "-", (url or "").lower())[-60:]


def relevant(title):
    if not MOBILE.search(title) or NOT_ENGINEERING.search(title):
        return False
    return not (OTHER_STACK.search(title) and not CORE.search(title))


def score(title, region):
    pts, why = 0, []
    t = title.lower()
    if re.search(r"\b(flutter|dart)\b", t):
        pts += 5; why.append("Flutter")
    if re.search(r"\b(ios|swift|swiftui)\b", t):
        pts += 3; why.append("iOS")
    if "mobile" in t and not why:
        pts += 3; why.append("Mobile")
    if SENIOR.search(t):
        pts += 2; why.append("Lead level")
    elif MID_SENIOR.search(t):
        pts += 1; why.append("Senior")
    if region == "Amman":
        pts += 2; why.append("Amman")
    elif region == "Remote":
        pts += 1; why.append("Remote")
    return pts, why


def clean(v):
    s = "" if v is None else str(v).strip()
    return "" if s.lower() in ("nan", "none", "nat") else s


def scrape_linkedin(hours, rows, errors):
    import logging
    from jobspy import scrape_jobs

    class Blocked(logging.Handler):  # jobspy logs a 429 and returns nothing, so listen for it
        hit = False
        def emit(self, record):
            if "429" in record.getMessage():
                self.hit = True
    watch = Blocked()
    logging.getLogger("jobspy.linkedin").addHandler(watch)
    for n, (region, term, location) in enumerate(SEARCHES):
        if n:
            time.sleep(PAUSE)
        watch.hit = False
        try:
            df = scrape_jobs(site_name=["linkedin"], search_term=term, location=location,
                             results_wanted=RESULTS, hours_old=hours)
        except Exception as e:  # one failed search must not lose the others
            errors.append(f"LinkedIn {location}: {e}")
            continue
        if watch.hit:  # blocked: keep what this search returned, then stop asking
            errors.append(f"LinkedIn rate-limited the feed at search {n + 1} of {len(SEARCHES)} ({term}, {location}). "
                          "Later searches were skipped, so results are incomplete. Check again in a few hours.")
        got = [] if df is None else df.to_dict("records")
        print(f"LinkedIn {term:12} {location:22} {len(got)}", file=sys.stderr)
        for r in got:
            rows.append({"title": clean(r.get("title")), "company": clean(r.get("company")),
                         "location": clean(r.get("location")), "url": clean(r.get("job_url")),
                         "posted": clean(r.get("date_posted"))[:10], "region": region,
                         "remote": r.get("is_remote") is True, "source": "LinkedIn"})
        if watch.hit:
            break


def scrape_boards(hours, rows, errors):
    import urllib.request
    oldest = time.strftime("%Y-%m-%d", time.localtime(time.time() - max(hours, 24 * 14) * 3600))
    for name, url, key, f in BOARDS:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "job-feed/1.0", "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.load(resp)
        except Exception as e:
            errors.append(f"{name}: {e}")
            continue
        jobs = (data.get(key) if key else data) or []
        kept = 0
        for j in jobs:
            if not isinstance(j, dict) or not j.get(f["title"]):
                continue
            where, posted = clean(j.get(f["where"])), clean(j.get(f["date"]))[:10]
            if (where and not OPEN_TO_JORDAN.search(where)) or (posted and posted < oldest):
                continue
            rows.append({"title": clean(j.get(f["title"])), "company": clean(j.get(f["company"])),
                         "location": "Remote" + (f" ({where})" if where else ""), "url": clean(j.get(f["url"])),
                         "posted": posted, "region": "Remote", "remote": True, "source": name})
            kept += 1
        print(f"{name:9} {kept}", file=sys.stderr)
        time.sleep(1)


def scrape(hours):
    rows, errors = [], []
    scrape_boards(hours, rows, errors)
    try:
        scrape_linkedin(hours, rows, errors)
    except ImportError:
        errors.append("LinkedIn skipped: python-jobspy is not installed (run through uv)")
    return {"rows": rows, "errors": errors, "fetched_at": time.strftime("%Y-%m-%d %H:%M")}


def load_feed():
    try:
        with open(FEED, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"fetched_at": "", "leads": [], "errors": []}


def save_feed(feed):
    tmp = FEED + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(feed, f, ensure_ascii=False, indent=1)
    os.replace(tmp, FEED)


def applied_keys():
    """URLs and company+role pairs already tracked as applications."""
    try:
        with open(CRM, encoding="utf-8") as f:
            apps = json.load(f).get("applications", [])
    except (OSError, ValueError):
        return set()
    keys = set()
    for a in apps:
        if a.get("url"):
            keys.add(job_key(a["url"]))
        keys.add(norm(a.get("company")) + "|" + norm(a.get("role")))
    return keys


def merge(scraped):
    """Fold scraped rows into the feed. Returns (feed, number of new leads)."""
    feed = load_feed()
    today = time.strftime("%Y-%m-%d")
    by_id = {l["id"]: l for l in feed["leads"]}
    by_pair = {norm(l["company"]) + "|" + norm(l["title"]): l for l in feed["leads"]}
    tracked = applied_keys()
    new = 0
    for r in scraped["rows"]:
        if not r["title"] or not r["url"] or not relevant(r["title"]):
            continue
        key, pair = job_key(r["url"]), norm(r["company"]) + "|" + norm(r["title"])
        old = by_id.get(key) or by_pair.get(pair)
        if old:  # seen before (or a repost of the same role): refresh, keep the user's decision
            old["last_seen"] = today
            if r["region"] == "Amman":
                old["region"] = "Amman"
            continue
        pts, why = score(r["title"], r["region"])
        lead = {"id": key, "title": r["title"], "company": r["company"], "location": r["location"],
                "region": r["region"], "remote": r["remote"], "source": r.get("source", ""), "url": r["url"], "posted": r["posted"],
                "first_seen": today, "last_seen": today, "score": pts, "why": why,
                "status": "tracked" if (key in tracked or pair in tracked) else "new"}
        new += lead["status"] == "new"
        feed["leads"].append(lead)
        by_id[key] = by_pair[pair] = lead
    cutoff = time.strftime("%Y-%m-%d", time.localtime(time.time() - KEEP_DAYS * 86400))
    feed["leads"] = [l for l in feed["leads"] if l["status"] == "tracked"
                     or (l["last_seen"] >= cutoff and (l["status"] != "new" or relevant(l["title"])))]
    feed["fetched_at"] = scraped["fetched_at"]
    feed["errors"] = scraped["errors"]
    feed["last_new"] = new
    save_feed(feed)
    return feed, new


def set_status(lead_id, status):
    feed = load_feed()
    for l in feed["leads"]:
        if l["id"] == lead_id:
            l["status"] = status
            save_feed(feed)
            return True
    return False


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--scrape-only")
    ap.add_argument("--hours", type=int, default=96)
    args = ap.parse_args()
    data = scrape(args.hours)
    if args.scrape_only:
        with open(args.scrape_only, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        print(f"{len(data['rows'])} rows -> {args.scrape_only}")
    else:
        feed, new = merge(data)
        print(f"{len(data['rows'])} rows scraped, {new} new leads, {len(feed['leads'])} in feed")
        for e in data["errors"]:
            print("ERROR", e)
