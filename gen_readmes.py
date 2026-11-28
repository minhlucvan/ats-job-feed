"""Generate SEO READMEs for the umbrella actor and per-ATS variants. Run: python3 gen_readmes.py"""
import os
ROOT = os.path.dirname(os.path.abspath(__file__))
OWNER = "minhlucvan"
# Store READMEs need absolute image URLs. Default: this repository on GitHub.
IMG_BASE = os.environ.get("IMG_BASE", "https://raw.githubusercontent.com/minhlucvan/ats-job-feed/main/assets/out")
SIBLINGS = [("career-page-job-scraper", "Career Page Job Scraper (all four ATS)"), ("greenhouse-jobs-scraper", "Greenhouse Jobs Scraper"),
            ("lever-jobs-scraper", "Lever Jobs Scraper"), ("ashby-jobs-scraper", "Ashby Jobs Scraper"), ("workday-jobs-scraper", "Workday Jobs Scraper")]

V = {
 None: dict(slug="career-page-job-scraper", h1="Career Page Job Scraper: Greenhouse, Lever, Ashby & Workday jobs feed",
   lead="Scrape jobs from company career pages on **Greenhouse, Lever, Ashby and Workday** in one run, in one clean schema. Paste career page URLs, get every open job with title, department, locations, remote flag, salary (when the company publishes it), posting date and the full description. Turn on **changes mode** and schedule it to get a **job feed of new, updated and closed jobs**.",
   example='["https://boards.greenhouse.io/stripe", "https://jobs.lever.co/palantir", "https://jobs.ashbyhq.com/openai", "https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite"]',
   kw="job board scraper, career page scraper, ATS job scraper, company jobs API"),
 "greenhouse": dict(slug="greenhouse-jobs-scraper", h1="Greenhouse Jobs Scraper & API: new jobs feed from any Greenhouse board",
   lead="Scrape every open job from any **Greenhouse job board** (boards.greenhouse.io / job-boards.greenhouse.io) through the public Greenhouse jobs API. You get clean JSON with departments, offices, locations, first published date, requisition ID and the full job description as clean text. Schedule it in **changes mode** to get only **new, updated and closed Greenhouse jobs**.",
   example='["stripe", "https://boards.greenhouse.io/airbnb", "job-boards.greenhouse.io/anthropic"]',
   kw="greenhouse jobs scraper, greenhouse jobs API, greenhouse public jobs API, boards.greenhouse.io scraper"),
 "lever": dict(slug="lever-jobs-scraper", h1="Lever Jobs Scraper & API: new jobs feed from any Lever board",
   lead="Scrape every open job from any **Lever job board** (jobs.lever.co and jobs.eu.lever.co) through the public Lever postings API. You get team, department, all locations, workplace type (remote, hybrid, onsite), commitment, salary range when published, and the full description. Schedule it in **changes mode** to get only **new, updated and closed Lever jobs**.",
   example='["palantir", "https://jobs.lever.co/spotify"]',
   kw="lever jobs scraper, lever jobs API, jobs.lever.co API, lever postings API"),
 "ashby": dict(slug="ashby-jobs-scraper", h1="Ashby Jobs Scraper & API: new jobs feed from any Ashby board",
   lead="Scrape every open job from any **Ashby job board** (jobs.ashbyhq.com) through the public Ashby posting API, **including compensation ranges**. You get department, team, all locations, remote and workplace type, employment type and the full description. Schedule it in **changes mode** to get only **new, updated and closed Ashby jobs**.",
   example='["openai", "ramp", "https://jobs.ashbyhq.com/notion"]',
   kw="ashby jobs scraper, ashby jobs API, ashby posting API, jobs.ashbyhq.com scraper"),
 "workday": dict(slug="workday-jobs-scraper", h1="Workday Jobs Scraper: job feed from any myworkdayjobs.com career site",
   lead="Scrape jobs from any **Workday career site** (*.myworkdayjobs.com) through its public job search endpoint, no login and no browser. You get title, locations, time type, requisition ID, posting date and the full description. Filter by title keywords before details are fetched, and schedule it in **changes mode** to get only **new and updated Workday jobs**.",
   example='["https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite"]',
   kw="workday jobs scraper, workday jobs API, myworkdayjobs scraper, workday career site scraper"),
}

SAMPLE = '''{
  "id": "ashby:ramp:34413f8d-26bf-4bbc-8ade-eb309a0e2245",
  "changeType": "new",
  "ats": "ashby",
  "company": "ramp",
  "title": "Software Engineer, Security, Cloud",
  "department": "Engineering",
  "team": "Backend",
  "location": "New York, NY (HQ)",
  "locations": ["New York, NY (HQ)", "Remote (Canada)", "Remote (US)", "Miami, FL"],
  "remote": true,
  "workplaceType": "hybrid",
  "employmentType": "FullTime",
  "salary": { "min": 211400, "max": 290600, "currency": "USD", "interval": "year", "source": "ats" },
  "postedAt": "2026-04-07T17:12:35.753Z",
  "firstSeenAt": "2026-11-28T02:07:15.943Z",
  "url": "https://jobs.ashbyhq.com/ramp/34413f8d-26bf-4bbc-8ade-eb309a0e2245",
  "applyUrl": "https://jobs.ashbyhq.com/ramp/34413f8d-26bf-4bbc-8ade-eb309a0e2245/application",
  "descriptionText": "About Ramp\\nRamp is building the smart infrastructure for finance teams…"
}'''

def readme(ats, v):
    sib = "\n".join(f"- [{t}](https://apify.com/{OWNER}/{s})" for s, t in SIBLINGS if s != v["slug"])
    workday_note = "\n- Workday has no salary or department fields in its public API; salary is parsed from the description when present. Posting dates come from the job detail; with descriptions off they are approximate (\"Posted 3 Days Ago\")." if ats in (None, "workday") else ""
    hero = f"![{v['h1']}]({IMG_BASE}/hero-{v['slug']}.png)"
    preview = f"![Sample output table: one schema across Greenhouse, Lever, Ashby and Workday]({IMG_BASE}/output-preview.png)"
    return f"""# {v['h1']}

{hero}

{v['lead']}

**What it costs:** pay per job returned (see the Pricing tab). No proxies, no browser: it reads the same public JSON the career page itself loads, so runs are fast and cheap.

## Who uses it
- **Recruiters and sourcing teams:** a daily list of new roles at target companies, delivered to Sheets, Slack or your ATS.
- **Job boards and aggregators:** a clean, deduplicated feed with stable IDs and closed-job detection, so dead listings come off your site.
- **Sales and market intelligence:** hiring signals (who is hiring AI engineers in Berlin this week?) for account-based outreach.
- **Job seekers and career tools:** alerts for new roles that match title keywords, location and remote.
- **AI agents and RAG pipelines:** structured jobs JSON for LLM workflows, via the Apify API, MCP server or n8n.

## How to use
1. Add companies: career page URLs or board names, e.g. `{v['example']}`.
2. Optional filters: title keywords, excluded keywords, locations, remote only, departments, posted within N days.
3. Choose **All matching jobs**, or **Only changes since last run** for a feed.
4. Run it, or **schedule it** (hourly or daily) in changes mode and connect an integration (Google Sheets, Slack, webhook, n8n, Make, Zapier).

## Output example
{preview}

Each item (description shortened):
```json
{SAMPLE}
```
`changeType` is `new`, `updated`, `unchanged` (all mode only) or `closed`. Closed items carry `closedAt` and are reported only when the full board was read, so a network error never produces fake closures.

## Changes mode: a job feed, not a dump
The actor keeps a small state per company (job ID, a content hash and first-seen date) under your **State key**. Each run compares the board with that state:
- **new:** the job was not on the board last time
- **updated:** title, location, type, salary or updated date changed
- **closed:** the job disappeared from the board (it matched your filters before)

The first run returns every matching job as `new`. Jobs that a cap or your spending limit kept out of a run are not marked as seen, so they arrive next time. Use a different State key for each feed.

## Input options
| Field | What it does |
|---|---|
| companies | Career page URLs or board names (required) |
| mode | `all` or `changes` |
| keywords / excludeKeywords | Title contains any of / none of (case-insensitive) |
| searchDescription | Also match keywords in the description |
| locations | Location contains any of, e.g. `Germany`, `Remote` |
| remoteOnly | Only jobs marked remote |
| departments | Department or team contains any of |
| postedWithinDays | First published within N days |
| descriptionFormat | `text`, `html`, `both` or `none` |
| redactContacts | Remove emails and phone numbers from descriptions (on by default) |
| maxJobsPerCompany | Cap per company (default 1000) |

## Notes and limits
- Supported: Greenhouse, Lever (US and EU), Ashby, Workday. Other ATS (SmartRecruiters, Workable, Recruitee, Teamtailor, iCIMS) are planned: open an issue with the companies you need.
- Data comes only from public, logged-out job board endpoints that the career pages use themselves. No login, no cookies.
- Personal data: descriptions are scanned and recruiter emails or phone numbers are removed by default. The actor collects job postings, not people.{workday_note}

## Use with n8n, MCP and the API
- **API:** run it with `POST https://api.apify.com/v2/acts/{OWNER}~{v['slug']}/run-sync-get-dataset-items?token=...` and the input above.
- **MCP / AI agents:** add it as a tool through the Apify MCP server so Claude, Cursor or your own agent can pull fresh jobs.
- **n8n:** use the Apify node, or the community node `n8n-nodes-apify`.

## Related actors
{sib}

## Need a custom feed?
I build job and data pipelines, AI agents and n8n automations: other ATS, enrichment, dedupe into your database, LLM classification of roles. Open an issue on this actor or contact me through Apify.

Keywords: {v['kw']}, job scraper API, job postings API, new jobs feed, job board aggregator, job scraper n8n, job scraper MCP.
"""

for ats, v in V.items():
    adir = os.path.join(ROOT, ".actor") if ats is None else os.path.join(ROOT, "variants", ats, ".actor")
    open(os.path.join(adir, "README.md"), "w").write(readme(ats, v))
    print("README", os.path.relpath(adir, ROOT), len(readme(ats, v).split()), "words")
open(os.path.join(ROOT, "README.md"), "w").write(readme(None, V[None]))
