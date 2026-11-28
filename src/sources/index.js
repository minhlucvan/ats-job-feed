// One fetcher per ATS. Each returns { companyName, jobs: NormalizedJob[] } from public, logged-out job board APIs.
import { fetchJson, htmlToText, cleanText, decodeHtml, toIso, parseSalaryText, workdayPostedToIso, sleep, HttpError } from '../util.js';

/**
 * NormalizedJob fields (before change detection):
 * ats, company, companyName, jobId, title, department, team, location, locations[], remote, workplaceType,
 * employmentType, postedAt, postedAtApproximate, updatedAt, url, applyUrl, salary, descriptionText, descriptionHtml, requisitionId
 */
function base(src, companyName) {
    return { ats: src.ats, company: src.company, companyName: companyName || src.company };
}

function remoteFrom(...vals) {
    const s = vals.filter(Boolean).join(' ').toLowerCase();
    if (!s) return null;
    if (/\bremote\b/.test(s)) return true;
    return null;
}

// ---------- Greenhouse: boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
async function greenhouse(src, { includeDescription }) {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(src.company)}/jobs?content=${includeDescription ? 'true' : 'false'}`;
    const data = await fetchJson(url);
    const jobs = (data.jobs || []).map((j) => {
        const html = includeDescription ? decodeHtml(j.content) : '';
        const text = includeDescription ? htmlToText(j.content) : '';
        const location = j.location?.name || null;
        const offices = (j.offices || []).map((o) => o.location || o.name).filter(Boolean);
        return {
            ...base(src, j.company_name),
            jobId: String(j.id),
            requisitionId: j.requisition_id || null,
            title: j.title?.trim() || null,
            department: j.departments?.[0]?.name || null,
            team: j.departments?.[1]?.name || null,
            location,
            locations: [...new Set([location, ...offices].filter(Boolean))],
            remote: remoteFrom(location, j.title),
            workplaceType: null,
            employmentType: null,
            postedAt: toIso(j.first_published),
            postedAtApproximate: false,
            updatedAt: toIso(j.updated_at),
            url: j.absolute_url || null,
            applyUrl: j.absolute_url || null,
            salary: parseSalaryText(text),
            descriptionText: text,
            descriptionHtml: html,
        };
    });
    return { companyName: data.jobs?.[0]?.company_name || src.company, jobs };
}

// ---------- Lever: api.lever.co/v0/postings/{company}?mode=json (EU: api.eu.lever.co)
async function lever(src, { includeDescription }) {
    const hosts = src.region === 'eu' ? ['api.eu.lever.co'] : ['api.lever.co', 'api.eu.lever.co'];
    let lastErr;
    for (const host of hosts) {
        try {
            const out = [];
            const pageSize = 100;
            for (let skip = 0; out.length < 10000; skip += pageSize) {
                const page = await fetchJson(`https://${host}/v0/postings/${encodeURIComponent(src.company)}?mode=json&skip=${skip}&limit=${pageSize}`);
                if (!Array.isArray(page) || page.length === 0) break;
                out.push(...page);
                if (page.length < pageSize) break;
                await sleep(300);
            }
            const jobs = out.map((j) => {
                const c = j.categories || {};
                const parts = [j.openingPlain, j.descriptionBodyPlain || j.descriptionPlain, ...(j.lists || []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain];
                const text = includeDescription ? cleanText(parts.filter(Boolean).join('\n\n')) : '';
                const html = includeDescription ? [j.opening, j.descriptionBody || j.description, ...(j.lists || []).map((l) => `<h3>${l.text}</h3><ul>${l.content}</ul>`), j.additional].filter(Boolean).join('\n') : '';
                const sr = j.salaryRange;
                return {
                    ...base(src),
                    jobId: j.id,
                    requisitionId: null,
                    title: j.text?.trim() || null,
                    department: c.department || null,
                    team: c.team || null,
                    location: c.location || null,
                    locations: c.allLocations?.length ? c.allLocations : [c.location].filter(Boolean),
                    remote: j.workplaceType === 'remote' ? true : remoteFrom(c.location),
                    workplaceType: j.workplaceType || null,
                    employmentType: c.commitment || null,
                    postedAt: toIso(j.createdAt),
                    postedAtApproximate: false,
                    updatedAt: null,
                    url: j.hostedUrl || null,
                    applyUrl: j.applyUrl || null,
                    salary: sr && (sr.min || sr.max)
                        ? { min: sr.min ?? null, max: sr.max ?? null, currency: sr.currency || null, interval: (sr.interval || '').replace('per-', '').replace('-salary', '') || null, source: 'ats' }
                        : parseSalaryText(text),
                    descriptionText: text,
                    descriptionHtml: html,
                };
            });
            return { companyName: src.company, jobs };
        } catch (err) {
            lastErr = err;
            if (!(err instanceof HttpError && err.status === 404)) throw err;
        }
    }
    throw lastErr;
}

// ---------- Ashby: api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true
async function ashby(src, { includeDescription }) {
    const data = await fetchJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(src.company)}?includeCompensation=true`);
    const jobs = (data.jobs || [])
        .filter((j) => j.isListed !== false)
        .map((j) => {
            const comp = (j.compensation?.compensationTiers || []).flatMap((t) => t.components || []).find((c) => c.compensationType === 'Salary' && (c.minValue || c.maxValue));
            const text = includeDescription ? (j.descriptionHtml ? htmlToText(j.descriptionHtml) : cleanText(j.descriptionPlain)) : '';
            const locs = [j.location, ...(j.secondaryLocations || []).map((l) => l.location)].filter(Boolean);
            return {
                ...base(src),
                jobId: j.id,
                requisitionId: null,
                title: j.title?.trim() || null,
                department: j.department || null,
                team: j.team || null,
                location: j.location || null,
                locations: [...new Set(locs)],
                remote: j.isRemote === true ? true : remoteFrom(j.location, j.workplaceType),
                workplaceType: j.workplaceType ? j.workplaceType.toLowerCase() : null,
                employmentType: j.employmentType || null,
                postedAt: toIso(j.publishedAt),
                postedAtApproximate: false,
                updatedAt: null,
                url: j.jobUrl || null,
                applyUrl: j.applyUrl || null,
                salary: comp
                    ? { min: comp.minValue ?? null, max: comp.maxValue ?? null, currency: comp.currencyCode || null, interval: (comp.interval || '').toLowerCase().replace('1 ', '') || null, source: 'ats' }
                    : parseSalaryText(j.compensation?.scrapeableCompensationSalarySummary || text),
                descriptionText: text,
                descriptionHtml: includeDescription ? j.descriptionHtml || '' : '',
            };
        });
    return { companyName: src.company, jobs };
}

// ---------- Workday: POST https://{host}/wday/cxs/{tenant}/{site}/jobs (20 per page), optional detail per job
async function workday(src, { includeDescription, maxJobs, postedWithinDays, titleMatch, log }) {
    const api = `https://${src.host}/wday/cxs/${src.company}/${src.site}`;
    const listing = [];
    let total = null;
    let truncated = false;
    let reachedEnd = false;
    const limit = 20;
    for (let offset = 0; listing.length < maxJobs; offset += limit) {
        const page = await fetchJson(`${api}/jobs`, { method: 'POST', body: { appliedFacets: {}, limit, offset, searchText: '' } });
        if (total === null) total = page.total ?? null;
        const posts = page.jobPostings || [];
        if (!posts.length) { reachedEnd = true; break; }
        let stop = false;
        for (const p of posts) {
            const posted = workdayPostedToIso(p.postedOn);
            // Workday lists newest first; stop paging once older than the window (30+ days entries are open-ended).
            if (postedWithinDays && posted.iso && !posted.plus && Date.now() - Date.parse(posted.iso) > (postedWithinDays + 1) * 864e5) {
                stop = true;
                break;
            }
            if (!titleMatch || titleMatch(p.title || '')) listing.push({ ...p, _posted: posted });
            if (listing.length >= maxJobs) { truncated = true; break; }
        }
        if (truncated || stop) break;
        if (total !== null && offset + limit >= total) { reachedEnd = true; break; }
        await sleep(400);
    }
    const out = [];
    for (const p of listing.slice(0, maxJobs)) {
        const url = `https://${src.host}/${src.site}${p.externalPath}`;
        let info = null;
        if (includeDescription) {
            try {
                info = (await fetchJson(`${api}${p.externalPath}`)).jobPostingInfo || null;
            } catch (err) {
                log?.warning?.(`Workday detail failed for ${url}: ${err.message}`);
            }
            await sleep(250);
        }
        const text = info ? htmlToText(info.jobDescription) : '';
        const jobId = info?.jobReqId || p.bulletFields?.[0] || p.externalPath.split('_').pop();
        const location = info?.location || p.locationsText || null;
        out.push({
            ...base(src),
            jobId: String(jobId),
            requisitionId: info?.jobReqId || p.bulletFields?.[0] || null,
            title: (info?.title || p.title || '').trim() || null,
            department: null,
            team: null,
            location,
            locations: [location, ...(info?.additionalLocations || [])].filter(Boolean),
            remote: remoteFrom(location, info?.remoteType),
            workplaceType: info?.remoteType ? String(info.remoteType).toLowerCase() : null,
            employmentType: info?.timeType || null,
            postedAt: info?.startDate ? toIso(info.startDate) : p._posted.iso,
            postedAtApproximate: !info?.startDate,
            updatedAt: null,
            url: info?.externalUrl || url,
            applyUrl: info?.externalUrl || url,
            salary: parseSalaryText(text),
            descriptionText: text,
            descriptionHtml: info?.jobDescription || '',
        });
    }
    return { companyName: src.company, jobs: out, complete: reachedEnd && !truncated && !postedWithinDays };
}

export const FETCHERS = { greenhouse, lever, ashby, workday };
