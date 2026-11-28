// Turn user input (career page URLs, "ats:slug" strings or bare slugs) into source descriptors.

export const ATS = ['greenhouse', 'lever', 'ashby', 'workday'];

/**
 * @returns {{ats: string, company: string, site?: string, host?: string, region?: string, input: string} | {error: string, input: string}}
 */
export function parseCompany(raw, defaultAts = null) {
    const input = String(raw || '').trim();
    if (!input) return { error: 'empty entry', input };

    // "ats:slug" shorthand, e.g. "greenhouse:stripe", "workday:nvidia.wd5/NVIDIAExternalCareerSite"
    const short = input.match(/^(greenhouse|lever|ashby|workday)\s*:\s*(.+)$/i);
    if (short) {
        const ats = short[1].toLowerCase();
        if (ats === 'workday') return parseWorkdayShort(short[2].trim(), input);
        return { ats, company: short[2].trim().replace(/\/+$/, ''), input };
    }

    let url;
    try {
        url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    } catch {
        url = null;
    }

    if (url && url.hostname.includes('.')) {
        const host = url.hostname.toLowerCase();
        const parts = url.pathname.split('/').filter(Boolean);
        const q = url.searchParams;

        if (host.endsWith('greenhouse.io')) {
            // boards.greenhouse.io/stripe, job-boards.greenhouse.io/stripe, boards.greenhouse.io/embed/job_board?for=stripe,
            // boards-api.greenhouse.io/v1/boards/stripe/jobs
            const forParam = q.get('for');
            if (forParam) return { ats: 'greenhouse', company: forParam, input };
            const bi = parts.indexOf('boards');
            if (host.startsWith('boards-api') && bi >= 0 && parts[bi + 1]) return { ats: 'greenhouse', company: parts[bi + 1], input };
            if (parts[0] && parts[0] !== 'embed') return { ats: 'greenhouse', company: parts[0], input };
        }
        if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
            if (parts[0]) return { ats: 'lever', company: parts[0], region: host.includes('.eu.') ? 'eu' : 'us', input };
        }
        if (host === 'api.lever.co' || host === 'api.eu.lever.co') {
            const pi = parts.indexOf('postings');
            if (pi >= 0 && parts[pi + 1]) return { ats: 'lever', company: parts[pi + 1], region: host.includes('.eu.') ? 'eu' : 'us', input };
        }
        if (host === 'jobs.ashbyhq.com') {
            if (parts[0]) return { ats: 'ashby', company: decodeURIComponent(parts[0]), input };
        }
        if (host === 'api.ashbyhq.com') {
            const bi = parts.indexOf('job-board');
            if (bi >= 0 && parts[bi + 1]) return { ats: 'ashby', company: decodeURIComponent(parts[bi + 1]), input };
        }
        if (host.endsWith('.myworkdayjobs.com') || host.endsWith('.myworkdaysite.com')) {
            return parseWorkdayUrl(host, parts, input);
        }
        if (!defaultAts) return { error: `unrecognised career page URL (supported: Greenhouse, Lever, Ashby, Workday): ${input}`, input };
    }

    // Bare slug: needs a default ATS (set per actor variant) to be meaningful.
    if (defaultAts && /^[\w.\-]+(\/[\w.\-]+)?$/.test(input)) {
        if (defaultAts === 'workday') return parseWorkdayShort(input, input);
        return { ats: defaultAts, company: input, input };
    }
    return { error: `cannot tell which ATS this is; use a career page URL or "greenhouse:slug": ${input}`, input };
}

const LOCALE = /^[a-z]{2}(-[A-Z]{2})?$/;

function parseWorkdayUrl(host, parts, input) {
    // https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/...
    // https://nvidia.wd5.myworkdayjobs.com/wday/cxs/nvidia/NVIDIAExternalCareerSite/jobs
    const tenant = host.split('.')[0];
    let rest = parts;
    if (rest[0] === 'wday' && rest[1] === 'cxs') return rest[3] ? { ats: 'workday', company: tenant, host, site: rest[3], input } : { error: `missing Workday site in ${input}`, input };
    if (rest[0] && LOCALE.test(rest[0])) rest = rest.slice(1);
    if (host.endsWith('.myworkdaysite.com') && rest[0] === 'recruiting') rest = rest.slice(2); // /recruiting/<tenant>/<site>
    const site = rest[0];
    if (!site || site === 'job') return { error: `missing Workday career site name in ${input} (expected https://<tenant>.wdN.myworkdayjobs.com/<site>)`, input };
    return { ats: 'workday', company: tenant, host, site, input };
}

function parseWorkdayShort(spec, input) {
    // "nvidia.wd5/NVIDIAExternalCareerSite" or a full URL
    if (/myworkday(jobs|site)\.com/i.test(spec)) {
        const u = new URL(/^https?:\/\//i.test(spec) ? spec : `https://${spec}`);
        return parseWorkdayUrl(u.hostname.toLowerCase(), u.pathname.split('/').filter(Boolean), input);
    }
    const m = spec.match(/^([\w-]+)\.(wd\d+)\/([\w.\-]+)$/i);
    if (!m) return { error: `Workday entries need the career site URL, e.g. https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite: ${input}`, input };
    const host = `${m[1].toLowerCase()}.${m[2].toLowerCase()}.myworkdayjobs.com`;
    return { ats: 'workday', company: m[1].toLowerCase(), host, site: m[3], input };
}

/** Stable key for state storage (KV keys allow a-zA-Z0-9!-_.'() up to 256 chars). */
export function sourceKey(src) {
    const raw = [src.ats, src.company, src.site].filter(Boolean).join('_');
    return raw.replace(/[^a-zA-Z0-9!\-_.'()]/g, '-').slice(0, 200);
}
