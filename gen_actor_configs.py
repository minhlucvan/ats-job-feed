"""Generate .actor configs for the umbrella actor and the 4 per-ATS SEO variants (same engine, same Docker image).
Run: python3 gen_actor_configs.py"""
import json, os, copy

ROOT = os.path.dirname(os.path.abspath(__file__))

VARIANTS = {
    None: dict(name="career-page-job-scraper", title="Career Page Job Scraper: Greenhouse, Lever, Ashby, Workday",
               desc="Job board scraper for company career pages on Greenhouse, Lever, Ashby and Workday. One clean schema, salary when published, and a change feed of new, updated and closed jobs. Public job board APIs only, no login.",
               field_desc="Career page URLs from any supported ATS, e.g. https://boards.greenhouse.io/stripe, https://jobs.lever.co/palantir, https://jobs.ashbyhq.com/openai, https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite. Shorthand also works: greenhouse:stripe.",
               prefill=["https://boards.greenhouse.io/stripe", "https://jobs.ashbyhq.com/openai", "https://jobs.lever.co/palantir"]),
    "greenhouse": dict(name="greenhouse-jobs-scraper", title="Greenhouse Jobs Scraper & API: New Jobs Feed",
               desc="Scrape jobs from any Greenhouse job board (boards.greenhouse.io) via the public Greenhouse jobs API. Clean JSON with departments, locations, salary when published, and a feed of new, updated and closed jobs.",
               field_desc="Greenhouse board URLs or board tokens, e.g. https://boards.greenhouse.io/stripe, job-boards.greenhouse.io/anthropic, or just stripe.",
               prefill=["stripe", "anthropic", "airbnb"]),
    "lever": dict(name="lever-jobs-scraper", title="Lever Jobs Scraper & API: New Jobs Feed",
               desc="Scrape jobs from any Lever job board (jobs.lever.co) via the public Lever postings API, US and EU. Clean JSON with team, location, workplace type, salary range when published, and a feed of new, updated and closed jobs.",
               field_desc="Lever job board URLs or company slugs, e.g. https://jobs.lever.co/palantir, https://jobs.eu.lever.co/<company>, or just palantir.",
               prefill=["palantir", "spotify"]),
    "ashby": dict(name="ashby-jobs-scraper", title="Ashby Jobs Scraper & API: New Jobs Feed",
               desc="Scrape jobs from any Ashby job board (jobs.ashbyhq.com) via the public Ashby posting API. Clean JSON with compensation ranges, remote and workplace type, and a feed of new, updated and closed jobs.",
               field_desc="Ashby job board URLs or board names, e.g. https://jobs.ashbyhq.com/openai, or just openai.",
               prefill=["openai", "ramp", "notion"]),
    "workday": dict(name="workday-jobs-scraper", title="Workday Jobs Scraper: Career Site Job Feed",
               desc="Scrape jobs from any Workday career site (myworkdayjobs.com) via its public job search endpoint. Full descriptions, requisition IDs, posting dates, and a feed of new and updated jobs. No login.",
               field_desc="Workday career site URLs, e.g. https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite (tenant, wdN and site name are required).",
               prefill=["https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite"]),
}

def input_schema(v, ats):
    return {
        "title": v["title"],
        "description": v["desc"],
        "type": "object",
        "schemaVersion": 1,
        "properties": {
            "companies": {"title": "Companies / career pages", "type": "array", "editor": "stringList",
                          "description": v["field_desc"], "prefill": v["prefill"]},
            "mode": {"title": "Mode", "type": "string", "editor": "select", "default": "all",
                     "enum": ["all", "changes"], "enumTitles": ["All matching jobs", "Only changes since last run (new, updated, closed)"],
                     "description": "Use 'changes' on a schedule to get a feed of new, updated and closed jobs. The first run returns everything as new. State is kept per 'State key'."},
            "keywords": {"title": "Title keywords", "type": "array", "editor": "stringList", "prefill": ["engineer"],
                         "description": "Keep jobs whose title contains any of these (case-insensitive). Empty = all jobs.", "sectionCaption": "Filters"},
            "excludeKeywords": {"title": "Exclude title keywords", "type": "array", "editor": "stringList",
                                "description": "Drop jobs whose title contains any of these, e.g. intern, senior."},
            "searchDescription": {"title": "Also search keywords in description", "type": "boolean", "default": False},
            "locations": {"title": "Locations", "type": "array", "editor": "stringList",
                          "description": "Keep jobs whose location contains any of these, e.g. Berlin, Germany, Remote."},
            "remoteOnly": {"title": "Remote only", "type": "boolean", "default": False},
            "departments": {"title": "Departments / teams", "type": "array", "editor": "stringList",
                            "description": "Keep jobs whose department or team contains any of these (Greenhouse, Lever, Ashby)."},
            "postedWithinDays": {"title": "Posted within (days)", "type": "integer", "minimum": 1,
                                 "description": "Keep jobs first published within the last N days."},
            "descriptionFormat": {"title": "Job description", "type": "string", "editor": "select", "default": "text",
                                  "enum": ["text", "html", "both", "none"], "enumTitles": ["Plain text", "HTML", "Both", "None (faster, cheaper for Workday)"],
                                  "sectionCaption": "Output"},
            "redactContacts": {"title": "Remove emails and phone numbers from descriptions", "type": "boolean", "default": True,
                               "description": "Strips personal contact details (recruiter emails, phone numbers) from descriptions."},
            "includeClosed": {"title": "Report closed jobs (changes mode)", "type": "boolean", "default": True},
            "maxJobsPerCompany": {"title": "Max jobs per company", "type": "integer", "default": 1000, "minimum": 1, "maximum": 10000},
            "stateKey": {"title": "State key", "type": "string", "default": "default",
                         "description": "Name for the saved job state used by 'changes' mode. Use different keys for different feeds."},
        },
        "required": ["companies"],
    }

DATASET = {
    "actorSpecification": 1,
    "fields": {},
    "views": {
        "overview": {
            "title": "Jobs",
            "transformation": {"fields": ["changeType", "companyName", "title", "location", "remote", "employmentType", "salary", "postedAt", "url"]},
            "display": {"component": "table", "properties": {
                "changeType": {"label": "Change"}, "companyName": {"label": "Company"}, "title": {"label": "Title"},
                "location": {"label": "Location"}, "remote": {"label": "Remote", "format": "boolean"},
                "employmentType": {"label": "Type"}, "salary": {"label": "Salary", "format": "object"},
                "postedAt": {"label": "Posted", "format": "date"}, "url": {"label": "URL", "format": "link"}}},
        }
    },
}

def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(obj, f, indent=2, ensure_ascii=False)
        f.write("\n")

for ats, v in VARIANTS.items():
    adir = os.path.join(ROOT, ".actor") if ats is None else os.path.join(ROOT, "variants", ats, ".actor")
    up = os.path.relpath(ROOT, adir)
    actor = {
        "actorSpecification": 1, "name": v["name"], "title": v["title"], "description": v["desc"],
        "version": "0.1", "buildTag": "latest",
        "dockerfile": "../Dockerfile", "dockerContextDir": "..",
        "input": "./input_schema.json", "readme": "./README.md",
        "storages": {"dataset": "./dataset_schema.json"},
        "defaultRunOptions": {"memoryMbytes": 512, "timeoutSecs": 3600}, "minMemoryMbytes": 256,
    }
    if ats:
        actor["environmentVariables"] = {"ATS_DEFAULT": ats}
    write(os.path.join(adir, "actor.json"), actor)
    write(os.path.join(adir, "input_schema.json"), input_schema(v, ats))
    write(os.path.join(adir, "dataset_schema.json"), DATASET)
    print("wrote", os.path.relpath(adir, ROOT))
