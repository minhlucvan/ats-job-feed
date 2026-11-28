#!/usr/bin/env node
// MCP server (stdio): jobs from Greenhouse, Lever, Ashby and Workday career pages, plus a "what changed since last time" job feed.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseCompany, sourceKey } from './lib/parse.js';
import { FETCHERS } from './lib/sources/index.js';
import { buildFilter, diff } from './lib/feed.js';
import { redactContacts, mapLimit } from './lib/util.js';

const VERSION = '0.1.0';
const STATE_DIR = process.env.ATS_JOB_FEED_STATE_DIR || path.join(os.homedir(), '.cache', 'ats-job-feed-mcp');

const filterShape = {
    keywords: z.array(z.string()).optional().describe('Keep jobs whose title contains any of these (case-insensitive).'),
    excludeKeywords: z.array(z.string()).optional().describe('Drop jobs whose title contains any of these.'),
    locations: z.array(z.string()).optional().describe('Keep jobs whose location contains any of these, e.g. "Berlin", "Remote".'),
    remoteOnly: z.boolean().optional(),
    departments: z.array(z.string()).optional(),
    postedWithinDays: z.number().int().positive().optional(),
};

function slim(job, includeDescription, maxDescriptionChars) {
    const out = {
        company: job.companyName || job.company, ats: job.ats, title: job.title, department: job.department, team: job.team,
        location: job.location, remote: job.remote, workplaceType: job.workplaceType, employmentType: job.employmentType,
        salary: job.salary, postedAt: job.postedAt, url: job.url, id: `${job.ats}:${job.company}:${job.jobId}`,
    };
    if (includeDescription) out.description = redactContacts(job.descriptionText || '').slice(0, maxDescriptionChars);
    return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== null && v !== undefined && v !== ''));
}

async function fetchCompany(raw, { includeDescription, maxJobs, postedWithinDays, titleMatch }) {
    const src = parseCompany(raw, null);
    if (src.error) return { input: raw, error: src.error };
    try {
        const { jobs, complete } = await FETCHERS[src.ats](src, { includeDescription, maxJobs, postedWithinDays, titleMatch: titleMatch ? (t) => titleMatch({ title: t }) : null, log: null });
        return { input: raw, src, jobs, complete: complete ?? true };
    } catch (err) {
        return { input: raw, src, error: err.status === 404 ? `board not found (${src.ats} "${src.company}")` : err.message };
    }
}

const json = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

const server = new McpServer({ name: 'ats-job-feed', version: VERSION });

server.registerTool('search_company_jobs', {
    title: 'Search jobs at companies (Greenhouse, Lever, Ashby, Workday)',
    description: 'List open jobs from company career pages. Pass career page URLs (boards.greenhouse.io/<co>, jobs.lever.co/<co>, jobs.ashbyhq.com/<co>, <tenant>.wdN.myworkdayjobs.com/<site>) or shorthand like "greenhouse:stripe". Returns title, department, location, remote, salary when published, posted date and URL. Public job board endpoints only; no API key.',
    inputSchema: {
        companies: z.array(z.string()).min(1).max(20).describe('Career page URLs or "ats:slug" (greenhouse:stripe, lever:palantir, ashby:openai).'),
        ...filterShape,
        limit: z.number().int().min(1).max(200).optional().describe('Max jobs returned in total (default 30).'),
        includeDescription: z.boolean().optional().describe('Include a plain-text description (default false; uses more context).'),
        maxDescriptionChars: z.number().int().min(200).max(20000).optional().describe('Description length cap per job (default 1500).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
}, async (a) => {
    const limit = a.limit ?? 30;
    const match = buildFilter(a);
    const titleMatch = buildFilter({ keywords: a.keywords, excludeKeywords: a.excludeKeywords });
    const results = await mapLimit(a.companies, 3, (c) => fetchCompany(c, { includeDescription: !!a.includeDescription, maxJobs: 2000, postedWithinDays: a.postedWithinDays, titleMatch }));
    const companies = [];
    let jobs = [];
    for (const r of results) {
        if (r.error) { companies.push({ input: r.input, error: r.error }); continue; }
        const matched = r.jobs.filter(match);
        companies.push({ input: r.input, ats: r.src.ats, company: r.src.company, openJobs: r.jobs.length, matched: matched.length });
        jobs = jobs.concat(matched);
    }
    jobs.sort((x, y) => (Date.parse(y.postedAt || 0) || 0) - (Date.parse(x.postedAt || 0) || 0));
    return json({ companies, totalMatched: jobs.length, returned: Math.min(limit, jobs.length), jobs: jobs.slice(0, limit).map((j) => slim(j, a.includeDescription, a.maxDescriptionChars ?? 1500)) });
});

server.registerTool('get_new_jobs', {
    title: 'New, updated and closed jobs since the last check',
    description: 'A job feed: compares the companies\' boards with the previous call that used the same watchName and returns only new, updated and closed jobs (matching your filters). The first call records a baseline and returns current matches as "new". State is stored locally on this machine.',
    inputSchema: {
        watchName: z.string().min(1).max(60).describe('Name of this watch, e.g. "ai-engineer-berlin". Reuse it to get changes since last time.'),
        companies: z.array(z.string()).min(1).max(50),
        ...filterShape,
        limit: z.number().int().min(1).max(200).optional().describe('Max changes returned (default 50).'),
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
}, async (a) => {
    const watch = a.watchName.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    const file = path.join(STATE_DIR, `${watch}.json`);
    const store = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    const firstRun = Object.keys(store).length === 0;
    const match = buildFilter(a);
    const now = new Date().toISOString();
    const results = await mapLimit(a.companies, 3, (c) => fetchCompany(c, { includeDescription: false, maxJobs: 2000, postedWithinDays: null, titleMatch: null }));
    const changes = [];
    const errors = [];
    for (const r of results) {
        if (r.error) { errors.push({ input: r.input, error: r.error }); continue; }
        const key = sourceKey(r.src);
        const d = diff(store[key] || null, r.jobs, match, r.complete, now);
        store[key] = d.state;
        for (const x of d.results) if (x.changeType !== 'unchanged') changes.push({ change: x.changeType, ...slim(x.job, false), firstSeenAt: x.firstSeenAt });
        for (const c of d.closed) changes.push({ change: 'closed', company: r.src.company, ats: r.src.ats, title: c.title, location: c.location, url: c.url, firstSeenAt: c.firstSeenAt });
    }
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(store));
    const limit = a.limit ?? 50;
    const counts = changes.reduce((acc, c) => ({ ...acc, [c.change]: (acc[c.change] || 0) + 1 }), {});
    return json({ watchName: watch, firstRun, checkedAt: now, counts, returned: Math.min(limit, changes.length), changes: changes.slice(0, limit), errors });
});

server.registerTool('detect_ats', {
    title: 'Which ATS does this career page use?',
    description: 'Parse a career page URL or shorthand and tell which supported ATS it is (greenhouse, lever, ashby, workday) and the board identifier, without fetching jobs.',
    inputSchema: { url: z.string().min(3) },
    annotations: { readOnlyHint: true, openWorldHint: false },
}, async ({ url }) => json(parseCompany(url, null)));

await server.connect(new StdioServerTransport());
