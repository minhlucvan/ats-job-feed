// Filters and change detection (new / updated / unchanged / closed) against saved state.
import { createHash } from 'node:crypto';

export function buildFilter(input) {
    const lc = (a) => (Array.isArray(a) ? a : []).map((s) => String(s).toLowerCase().trim()).filter(Boolean);
    const keywords = lc(input.keywords);
    const exclude = lc(input.excludeKeywords);
    const locations = lc(input.locations);
    const departments = lc(input.departments);
    const inDesc = input.searchDescription === true;
    const remoteOnly = input.remoteOnly === true;
    const days = Number(input.postedWithinDays) > 0 ? Number(input.postedWithinDays) : null;

    return (job) => {
        const hay = `${job.title || ''} ${inDesc ? job.descriptionText || '' : ''}`.toLowerCase();
        if (keywords.length && !keywords.some((k) => hay.includes(k))) return false;
        if (exclude.length && exclude.some((k) => (job.title || '').toLowerCase().includes(k))) return false;
        if (remoteOnly && job.remote !== true && job.workplaceType !== 'remote') return false;
        if (locations.length) {
            const locHay = [job.location, ...(job.locations || []), job.remote ? 'remote' : '', job.workplaceType || ''].join(' | ').toLowerCase();
            if (!locations.some((l) => locHay.includes(l))) return false;
        }
        if (departments.length) {
            const d = `${job.department || ''} ${job.team || ''}`.toLowerCase();
            if (!departments.some((x) => d.includes(x))) return false;
        }
        if (days && job.postedAt && Date.now() - Date.parse(job.postedAt) > days * 864e5) return false;
        return true;
    };
}

export function jobHash(job) {
    const s = [job.title, job.location, (job.locations || []).join(','), job.employmentType, job.workplaceType, job.salary?.min, job.salary?.max, job.updatedAt]
        .map((v) => v ?? '')
        .join('|');
    return createHash('sha1').update(s).digest('hex').slice(0, 12);
}

/**
 * @param prev  saved state { jobs: { [jobId]: { h, f, m, t, u, l } }, updatedAt }
 * @param jobs  all jobs fetched for the company (unfiltered)
 * @param match filter predicate
 * @param complete whether the listing is the full board (needed to infer closed jobs)
 */
export function diff(prev, jobs, match, complete, nowIso) {
    const prevJobs = prev?.jobs || {};
    const hadState = !!prev;
    const next = {};
    const results = [];
    for (const job of jobs) {
        const old = prevJobs[job.jobId];
        const h = jobHash(job);
        const m = match(job);
        let changeType = 'new';
        if (old) changeType = old.h === h ? 'unchanged' : 'updated';
        next[job.jobId] = { h, f: old?.f || nowIso, m, t: job.title, u: job.url, l: job.location };
        if (m) results.push({ job, changeType, firstSeenAt: old?.f || nowIso });
    }
    const closed = [];
    if (complete && hadState) {
        for (const [id, old] of Object.entries(prevJobs)) {
            if (!next[id] && old.m) closed.push({ jobId: id, title: old.t, url: old.u, location: old.l, firstSeenAt: old.f });
        }
    } else if (!complete) {
        // Partial listing: keep previous records we did not see so they are not lost.
        for (const [id, old] of Object.entries(prevJobs)) if (!next[id]) next[id] = old;
    }
    return { results, closed, state: { jobs: next, updatedAt: nowIso }, hadState };
}
