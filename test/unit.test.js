import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCompany, sourceKey } from '../src/parse.js';
import { htmlToText, redactContacts, parseSalaryText, workdayPostedToIso } from '../src/util.js';
import { buildFilter, diff } from '../src/feed.js';

test('parse career page URLs', () => {
    assert.deepEqual(pick(parseCompany('https://boards.greenhouse.io/stripe')), { ats: 'greenhouse', company: 'stripe' });
    assert.deepEqual(pick(parseCompany('job-boards.greenhouse.io/anthropic/jobs/123')), { ats: 'greenhouse', company: 'anthropic' });
    assert.deepEqual(pick(parseCompany('https://boards.greenhouse.io/embed/job_board?for=airbnb')), { ats: 'greenhouse', company: 'airbnb' });
    assert.deepEqual(pick(parseCompany('https://jobs.lever.co/palantir/abc')), { ats: 'lever', company: 'palantir' });
    assert.equal(parseCompany('https://jobs.eu.lever.co/foo').region, 'eu');
    assert.deepEqual(pick(parseCompany('https://jobs.ashbyhq.com/openai')), { ats: 'ashby', company: 'openai' });
    const wd = parseCompany('https://nvidia.wd5.myworkdayjobs.com/en-US/NVIDIAExternalCareerSite/job/x_JR1');
    assert.deepEqual([wd.ats, wd.company, wd.host, wd.site], ['workday', 'nvidia', 'nvidia.wd5.myworkdayjobs.com', 'NVIDIAExternalCareerSite']);
    assert.equal(parseCompany('greenhouse:stripe').company, 'stripe');
    assert.equal(parseCompany('workday:nvidia.wd5/NVIDIAExternalCareerSite').site, 'NVIDIAExternalCareerSite');
    assert.equal(parseCompany('stripe', 'greenhouse').ats, 'greenhouse');
    assert.ok(parseCompany('stripe').error);
    assert.ok(parseCompany('https://example.com/careers').error);
    assert.match(sourceKey(wd), /^workday_nvidia_NVIDIAExternalCareerSite$/);
});

test('html to text handles Greenhouse double encoding', () => {
    const t = htmlToText('&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;&lt;ul&gt;&lt;li&gt;One&lt;/li&gt;&lt;li&gt;Two&lt;/li&gt;&lt;/ul&gt;');
    assert.equal(t, 'Hello & welcome\n\n- One\n- Two');
});

test('redact contacts but keep salaries', () => {
    const s = redactContacts('Email jane.doe@acme.com or call +1 415-555-0199. Pay $120,000 - $150,000.');
    assert.ok(!s.includes('jane.doe'));
    assert.ok(s.includes('[phone removed]'));
    assert.ok(s.includes('$120,000 - $150,000'));
});

test('salary parsing', () => {
    assert.deepEqual(parseSalaryText('$207K – $285K • Offers Equity'), { min: 207000, max: 285000, currency: 'USD', interval: 'year', source: 'text' });
    assert.equal(parseSalaryText('€40 - €55 per hour').interval, 'hour');
    assert.equal(parseSalaryText('no salary here'), null);
});

test('workday relative dates', () => {
    const now = new Date('2026-11-28T10:00:00Z');
    assert.equal(workdayPostedToIso('Posted Today', now).iso, '2026-11-28T00:00:00.000Z');
    assert.equal(workdayPostedToIso('Posted 3 Days Ago', now).iso, '2026-11-25T00:00:00.000Z');
    assert.equal(workdayPostedToIso('Posted 30+ Days Ago', now).plus, true);
});

test('filter and change detection', () => {
    const job = (id, title, extra = {}) => ({ jobId: id, title, location: 'Berlin', locations: ['Berlin'], url: `u/${id}`, ...extra });
    const match = buildFilter({ keywords: ['engineer'], locations: ['berlin'] });
    const t0 = '2026-11-27T00:00:00.000Z';
    const r1 = diff(null, [job('1', 'Software Engineer'), job('2', 'Sales Lead')], match, true, t0);
    assert.equal(r1.results.length, 1);
    assert.equal(r1.results[0].changeType, 'new');
    assert.equal(r1.closed.length, 0);

    const t1 = '2026-11-28T00:00:00.000Z';
    const r2 = diff(r1.state, [job('1', 'Senior Software Engineer'), job('3', 'Data Engineer')], match, true, t1);
    const types = Object.fromEntries(r2.results.map((r) => [r.job.jobId, r.changeType]));
    assert.deepEqual(types, { 1: 'updated', 3: 'new' });
    assert.equal(r2.results.find((r) => r.job.jobId === '1').firstSeenAt, t0);
    assert.equal(r2.closed.length, 0, 'job 2 never matched, so its removal is not reported');

    const r3 = diff(r2.state, [job('1', 'Senior Software Engineer')], match, true, t1);
    assert.deepEqual(r3.closed.map((c) => c.jobId), ['3']);
    const r4 = diff(r2.state, [job('1', 'Senior Software Engineer')], match, false, t1);
    assert.equal(r4.closed.length, 0, 'partial listing never reports closures');
    assert.ok(r4.state.jobs['3'], 'partial listing keeps unseen records');
});

function pick(o) {
    return { ats: o.ats, company: o.company };
}
