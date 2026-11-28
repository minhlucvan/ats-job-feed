import { Actor, log } from 'apify';
import { parseCompany, sourceKey } from './parse.js';
import { FETCHERS } from './sources/index.js';
import { buildFilter, diff } from './feed.js';
import { redactContacts, mapLimit } from './util.js';

await Actor.init();

const input = (await Actor.getInput()) || {};
const defaultAts = (process.env.ATS_DEFAULT || input.ats || '').toLowerCase() || null;
const mode = input.mode === 'changes' ? 'changes' : 'all';
const descriptionFormat = ['text', 'html', 'both', 'none'].includes(input.descriptionFormat) ? input.descriptionFormat : 'text';
const includeDescription = descriptionFormat !== 'none';
const maxJobs = Math.max(1, Math.min(Number(input.maxJobsPerCompany) || 1000, 10000));
const redact = input.redactContacts !== false;
const stateKey = String(input.stateKey || 'default').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 30) || 'default';

// ---- Parse companies
const rawList = [...(input.companies || []), ...(input.startUrls || []).map((u) => (typeof u === 'string' ? u : u?.url))].filter(Boolean);
const sources = [];
const seen = new Set();
const inputErrors = [];
for (const raw of rawList) {
    const src = parseCompany(raw, defaultAts);
    if (src.error) {
        inputErrors.push(src.error);
        log.warning(src.error);
        continue;
    }
    const key = sourceKey(src);
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ ...src, key });
}
if (!sources.length) {
    await Actor.fail(`No valid companies in input. ${inputErrors.join('; ') || 'Add career page URLs, e.g. https://boards.greenhouse.io/stripe'}`);
}

const match = buildFilter(input);
const titleMatch = buildFilter({ keywords: input.keywords, excludeKeywords: input.excludeKeywords });
const stateStore = await Actor.openKeyValueStore(`ats-job-feed-state-${stateKey}`);
const nowIso = new Date().toISOString();
const summary = { mode, startedAt: nowIso, companies: [], inputErrors, pushed: 0, chargeLimitReached: false };

let stop = false;

async function emit(items) {
    if (!items.length || stop) return 0;
    // Pay-per-event: one "job" event per item. pushData with an event name charges and truncates at the user's spending limit.
    const res = await Actor.pushData(items, 'job');
    if (res?.eventChargeLimitReached) {
        stop = true;
        summary.chargeLimitReached = true;
        log.warning('Maximum charge per run reached; stopping.');
        return res.chargedCount ?? 0;
    }
    return items.length;
}

function shape(job, changeType, firstSeenAt) {
    const out = {
        id: `${job.ats}:${job.company}:${job.jobId}`,
        changeType,
        ats: job.ats,
        company: job.company,
        companyName: job.companyName,
        jobId: job.jobId,
        requisitionId: job.requisitionId ?? null,
        title: job.title,
        department: job.department,
        team: job.team,
        location: job.location,
        locations: job.locations,
        remote: job.remote,
        workplaceType: job.workplaceType,
        employmentType: job.employmentType,
        salary: job.salary,
        postedAt: job.postedAt,
        postedAtApproximate: job.postedAtApproximate,
        updatedAt: job.updatedAt,
        firstSeenAt,
        url: job.url,
        applyUrl: job.applyUrl,
        scrapedAt: nowIso,
    };
    if (descriptionFormat === 'text' || descriptionFormat === 'both') out.descriptionText = redact ? redactContacts(job.descriptionText) : job.descriptionText;
    if (descriptionFormat === 'html' || descriptionFormat === 'both') out.descriptionHtml = redact ? redactContacts(job.descriptionHtml) : job.descriptionHtml;
    return out;
}

await mapLimit(sources, 3, async (src) => {
    if (stop) return;
    const row = { source: src.input, ats: src.ats, company: src.company, fetched: 0, matched: 0, pushed: 0, new: 0, updated: 0, closed: 0, error: null };
    summary.companies.push(row);
    try {
        const fetcher = FETCHERS[src.ats];
        const { jobs, complete: srcComplete } = await fetcher(src, { includeDescription, maxJobs, postedWithinDays: Number(input.postedWithinDays) || null, titleMatch: (title) => titleMatch({ title }), log });
        row.fetched = jobs.length;
        const complete = srcComplete ?? true;

        const prev = await stateStore.getValue(src.key);
        const { results, closed, state } = diff(prev, jobs, match, complete, nowIso);
        row.matched = results.length;

        let items = results
            .filter((r) => mode === 'all' || r.changeType === 'new' || r.changeType === 'updated')
            .slice(0, maxJobs)
            .map((r) => shape(r.job, r.changeType, r.firstSeenAt));
        row.new = results.filter((r) => r.changeType === 'new').length;
        row.updated = results.filter((r) => r.changeType === 'updated').length;
        row.closed = closed.length;
        if (input.includeClosed !== false) {
            items = items.concat(closed.map((c) => ({
                id: `${src.ats}:${src.company}:${c.jobId}`,
                changeType: 'closed',
                ats: src.ats,
                company: src.company,
                jobId: c.jobId,
                title: c.title,
                location: c.location,
                url: c.url,
                firstSeenAt: c.firstSeenAt,
                closedAt: nowIso,
                scrapedAt: nowIso,
            })));
        }
        row.pushed = await emit(items);
        summary.pushed += row.pushed;
        // Only mark jobs as seen if they were actually delivered (cap or spending limit may cut the list),
        // so undelivered new/updated/closed jobs come through on the next run.
        const delivered = new Set(items.slice(0, row.pushed).map((i) => i.jobId));
        const prevJobs = prev?.jobs || {};
        for (const r of results) {
            const id = r.job.jobId;
            if (delivered.has(id)) continue;
            if (prevJobs[id]) state.jobs[id] = prevJobs[id];
            else delete state.jobs[id];
        }
        for (const c of closed) if (!delivered.has(c.jobId) && prevJobs[c.jobId]) state.jobs[c.jobId] = prevJobs[c.jobId];
        if (!stop || row.pushed > 0) await stateStore.setValue(src.key, state);
        log.info(`${src.ats}:${src.company} fetched ${row.fetched}, matched ${row.matched}, pushed ${row.pushed} (new ${row.new}, updated ${row.updated}, closed ${row.closed})`);
    } catch (err) {
        row.error = err.status === 404 ? `board not found (${src.ats} "${src.company}")` : err.message;
        log.warning(`${src.ats}:${src.company} failed: ${row.error}`);
    }
});

summary.finishedAt = new Date().toISOString();
await Actor.setValue('OUTPUT', summary);
const failed = summary.companies.filter((c) => c.error).length;
if (failed === sources.length) await Actor.fail(`All ${failed} companies failed. See OUTPUT for details.`);
await Actor.exit(`Done: ${summary.pushed} jobs from ${sources.length - failed}/${sources.length} companies (${mode} mode).`);
