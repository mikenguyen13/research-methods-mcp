// End-to-end test through real MCP clients:
//   - the v2 client (2026-07-28 protocol) over Streamable HTTP
//   - the v1 SDK client (2025 protocol, what most hosts still speak) over HTTP
//   - the bundled stdio binary, if dist/stdio.js exists
// Run: npm test            (SAMPLES=1 also prints sample answers)

import { createSign, generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { Client as V1Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport as V1HttpTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../src/http.ts';
import { resetJwksCache } from '../src/oidc.ts';
import { configureWebAnalytics } from '../src/pages.ts';
import { clientLabel, describeCall, sampleField, sourceLabel, usageFields, type UsageStore } from '../src/usage.ts';
import { bingCoverage, bingDate, bioMilestones, bookSites, coveringProperty, dedupe, MEASURES, mcpRows, orcidWorks, reachRows, scorecardRows, searchSites, seriesVolumes, MCP_DAILY_HEADER, storedCitations, withSite, workCitations } from '../scripts/sync-stats.ts';
import { INFERENCE_ERRORS } from '../src/errors.ts';
import { Library } from '../src/library.ts';
import { loadLibrary } from '../src/load.ts';

const failures: string[] = [];
let passed = 0;
function check(cond: unknown, msg: string) {
  if (cond) passed++;
  else failures.push(msg);
}

type ToolResult = { content: { type: string; text?: string }[]; structuredContent?: any; isError?: boolean };
type Caller = (name: string, args: Record<string, unknown>) => Promise<ToolResult>;

const t0 = Date.now();
const lib = await loadLibrary();
const loadMs = Date.now() - t0;

// The prebuilt search index (data/search.json.gz) must rank exactly like a freshly built one.
{
  check(typeof (lib as any).searchJson === 'string' && !(lib as any).sectionSearch, 'prebuilt search index is present and not built at startup');
  const fresh = new Library(lib.index);
  for (const q of ['staggered difference-in-differences', 'weak instruments', 'probability of default gradient boosting']) {
    const a = lib.search(q, { limit: 10 }).map((h) => h.id).join('|');
    const b = fresh.search(q, { limit: 10 }).map((h) => h.id).join('|');
    check(a === b && a.length > 0, `prebuilt search index matches a fresh build for "${q}"`);
  }
}
// The hosted function starts without the sections and loads them when a tool first needs them.
{
  let loads = 0;
  const { records, ...rest } = lib.index;
  const lazy = Library.lazy({ ...rest, sections: records.length }, async () => {
    if (++loads === 1) throw new Error('first load fails');
    return new Library(lib.index);
  });
  const lazyApp = createApp(lazy);
  const rpc = async (method: string, params: Record<string, unknown> = {}) => {
    const res = await lazyApp(new Request('http://x/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }));
    const text = await res.text();
    return JSON.parse(text.slice(text.indexOf('{')));
  };
  const get = async (p: string) => (await lazyApp(new Request(`http://x${p}`))).text();
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } });
  const listed = (await rpc('tools/list')).result?.tools ?? [];
  await rpc('prompts/list');
  await rpc('resources/list');
  const sourcesAnswer = await rpc('tools/call', { name: 'list_sources', arguments: {} });
  const full = createApp(lib);
  for (const p of ['/', '/llms.txt', '/sitemap.xml', '/health']) {
    check((await get(p)) === (await (await full(new Request(`http://x${p}`))).text()), `${p} is the same before the sections load`);
  }
  check(listed.length === 10 && sourcesAnswer.result?.structuredContent?.sources?.length === lib.index.sources.length, 'lists and list_sources answer before the sections load');
  check(loads === 0, `connections, lists, and pages do not load the sections (${loads} loads)`);
  const failed = await rpc('tools/call', { name: 'search', arguments: { query: 'weak instruments' } });
  check(failed.error || failed.result?.isError, 'a failed section load is an error, not an empty answer');
  const args: [string, Record<string, unknown>][] = [
    ['search', { query: 'weak instruments' }],
    ['fetch', { id: records[0].id }],
    ['choose_method', { question: 'regression discontinuity at an age cutoff' }],
    ['get_code', { topic: 'rdrobust bandwidth' }],
    ['cite', { ids: [records[0].id] }],
    ['list_sources', {}],
    ['audit_inference', {}],
    ['check_statistics', { check: 'grim', mean: 3.45, n: 20 }],
    ['check_data', { values: [1, 2, 3, null, 40] }],
    ['check_chart', { spec: { mark: 'bar', encoding: { x: { field: 'g' }, y: { field: 'v', type: 'quantitative' } } } }],
  ];
  const untested = listed.map((t: { name: string }) => t.name).filter((n: string) => !args.some(([name]) => name === n));
  check(untested.length === 0, `every tool is tried on a lazy library; missing: ${untested}`);
  for (const [name, a] of args) {
    // A fresh lazy library per tool, so each one proves it waits for the sections.
    const one = createApp(Library.lazy({ ...rest, sections: records.length }, async () => lib));
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a } });
    const ask = async (f: typeof one) => (await f(new Request('http://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body }))).text();
    const [x, y] = [await ask(one), await ask(full)];
    check(x === y && !x.includes('"isError":true'), `${name} answers the same from a lazy library`);
  }
  const toc = await rpc('resources/read', { uri: `rml://sources/${lib.index.sources[0].id}` });
  check((toc.result?.contents?.[0]?.text ?? '').split('\n').length > 10, 'a table of contents loads the sections');
  await Promise.all([rpc('tools/call', { name: 'search', arguments: { query: 'iv' } }), rpc('tools/call', { name: 'cite', arguments: {} })]);
  check(loads === 2, `the sections load once after a failed try (${loads} loads)`);
}
const http = createHttpServer(toNodeHandler({ fetch: createApp(lib) }));
await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;

// --- v2 client, full surface ---------------------------------------------------
const client = new Client({ name: 'smoke', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
const call: Caller = (name, args) => client.callTool({ name, arguments: args }) as Promise<ToolResult>;

// Server identity that clients and directories display.
const info = client.getServerVersion() as { title?: string; description?: string; websiteUrl?: string; icons?: { src: string; mimeType?: string }[] } | undefined;
check(info?.title === 'Research Methods Library' && (info.description ?? '').length > 50, 'serverInfo has title and description');
check((info?.icons ?? []).some((i) => i.mimeType === 'image/svg+xml') && (info?.icons ?? []).every((i) => /^https:\/\/.+\/icon/.test(i.src)), `serverInfo advertises absolute icon URLs: ${JSON.stringify(info?.icons)}`);
check(/^https:\/\//.test(info?.websiteUrl ?? ''), 'serverInfo has a website URL');

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check(JSON.stringify(names) === JSON.stringify(['audit_inference', 'check_chart', 'check_data', 'check_statistics', 'choose_method', 'cite', 'fetch', 'get_code', 'list_sources', 'search']), `tool names: ${names}`);
for (const t of tools) {
  check(t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false && t.annotations?.openWorldHint === false, `${t.name}: annotations`);
  check(t.title && t.description && t.description.length > 60, `${t.name}: title and description`);
}

// search: OpenAI shape, JSON text mirrors structuredContent
const s = await call('search', { query: 'staggered difference-in-differences' });
const hits = s.structuredContent?.results ?? [];
check(hits.length >= 5, 'search returns results');
check(JSON.stringify(JSON.parse(s.content[0].text!)) === JSON.stringify(s.structuredContent), 'search text is JSON of structuredContent');
check(hits.every((h: any) => h.id && h.title && /^https:\/\//.test(h.url) && h.cite_as), 'search hits have id, title, https url, citation');
check(hits.slice(0, 3).some((h: any) => /stagger/i.test(h.title + h.path)), `search top hits on topic: ${hits.slice(0, 3).map((h: any) => h.title)}`);

const py = await call('search', { query: 'regression discontinuity', language: 'python' });
check((py.structuredContent?.results ?? []).length > 0, 'search with language filter');

// fetch: OpenAI shape, citation footer, long sections split
const f = await call('fetch', { id: hits[0].id });
const doc = f.structuredContent;
check(doc?.id === hits[0].id && doc.text.includes('Source:') && doc.url === hits[0].url.replace('utm_campaign=e4-search', 'utm_campaign=e4-fetch') && doc.metadata?.cite_as, 'fetch returns text, url, citation');
const bookHit = hits.find((h: any) => !/doi.org/.test(h.url));
check(/[?&]utm_source=research-methods-mcp&utm_medium=ai-tool&utm_campaign=e4-search(#|$)/.test(bookHit?.url ?? ''), `book links carry UTM tags (E4): ${bookHit?.url}`);
check(doc.text.includes(doc.url), 'fetch text links the tagged url');
const longest = lib.index.records.reduce((a, b) => (b.md.length > a.md.length ? b : a));
const p1 = (await call('fetch', { id: longest.id })).structuredContent;
const p2 = (await call('fetch', { id: `${longest.id}@2` })).structuredContent;
check(p1?.metadata.parts >= 2 && p1.text.includes(`${longest.id}@2`) && p2?.metadata.part === 2, 'long sections are split into parts');
check((await call('fetch', { id: 'nope:missing' })).isError === true, 'unknown id is an error');
const teaserRec = lib.index.records.find((r) => r.source === 'marketing_research' && r.langs.length)!;
const teaser = (await call('fetch', { id: teaserRec.id })).structuredContent;
check(teaser?.metadata.text_access === 'teaser' && teaser.text.includes('full text of this section'), 'teaser sources point to the website');

// choose_method: realistic questions map to the right design
const expect: [string, string][] = [
  ['States raised the minimum wage in different years; effect on teen employment', 'did_staggered'],
  ['A test score cutoff decides who gets a scholarship; effect on college enrollment', 'rd'],
  ['Defendants are randomly assigned to judges who differ in harshness', 'examiner_iv'],
  ['Which customers should get a discount to maximize incremental purchases', 'uplift'],
  ['Probability of default model for loan applicants that regulators can audit', 'credit_scorecard'],
  ['Only California passed the law; I have 30 years of state data', 'synthetic_control'],
  ['Effect of an endogenous price on demand with a cost shifter instrument', 'iv'],
  ['How much of the training effect on wages runs through job search effort', 'mediation'],
  ['Panel of firms over ten years; control for unobserved firm characteristics', 'panel'],
  ['Does the text of online reviews predict sales?', 'text_as_data'],
  ['How long until a customer churns, with some customers still active', 'survival'],
  ['Allocate the advertising budget across TV, search, and social', 'mmm'],
  ['How much do consumers value battery life versus price in a phone?', 'preference'],
  ['Treatment was assigned by a coin flip for each participant', 'rct'],
  ['Treatment was assigned at the school level; how should I compute standard errors?', 'clustered_se'],
  ['Is my observational estimate robust to an unobserved confounder?', 'sensitivity'],
  ['How many participants do I need to detect a 2 percentage point lift?', 'power'],
  ['Wages are only observed for people who work', 'selection'],
  ['Effect of a new store opening on nearby stores sales; the treatment spills over', 'interference'],
  ['I collected 25 published studies of the same intervention; how do I combine their results?', 'meta_analysis'],
  ['Most studies in my review report several outcomes each, so the effect sizes are correlated', 'meta_dependent'],
  ['Only significant studies seem to get published; is my pooled estimate inflated?', 'publication_bias'],
  ['Rank five drugs when each trial compared only two of them', 'network_meta'],
  ['Do investors underreact to economic narratives in the news?', 'over_underreaction'],
  ['Stock price reaction to merger announcements', 'event_study_finance'],
];
for (const [q, id] of expect) {
  const r = await call('choose_method', { question: q });
  const ids = (r.structuredContent?.methods ?? []).map((m: any) => m.id);
  check(ids.includes(id), `choose_method "${q}" -> expected ${id}, got ${ids.join(', ')}`);
}

// audit_inference: all seven kinds, with every curated section present in the index
const audit = (await call('audit_inference', {})).structuredContent;
check(audit?.errors.length === 7 && audit.sources.length > 0, 'audit_inference covers seven kinds of error');
for (const e of INFERENCE_ERRORS) for (const id of e.sections) check(lib.byId.has(id), `audit_inference ${e.id}: section ${id} exists`);
const auditR = (await call('audit_inference', { errors: ['outliers'], language: 'r' })).structuredContent;
check(auditR?.errors.length === 1 && auditR.errors[0].packages.r.includes('robustbase') && !auditR.errors[0].packages.python, 'audit_inference filters by kind and language');

// check_statistics: published or independently known values
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const stat = async (args: Record<string, unknown>) => (await call('check_statistics', args)).structuredContent?.result;
const pOf = async (args: Record<string, unknown>) => (await stat({ check: 'p_value', ...args })).p;
check(near(await pOf({ test: 't', statistic: 2.228139, df1: 10 }), 0.05, 1e-6), 'p_value: t table');
check(near(await pOf({ test: 'chi2', statistic: 3.841459, df1: 1 }), 0.05, 1e-6), 'p_value: chi2 table');
check(near(await pOf({ test: 'chi2', statistic: 18.30704, df1: 10 }), 0.05, 1e-6), 'p_value: chi2 table, 10 df');
check(near(await pOf({ test: 'f', statistic: 3.325835, df1: 5, df2: 10 }), 0.05, 1e-6), 'p_value: F table');
check(near(await pOf({ test: 'z', statistic: -1.959964 }), 0.05, 1e-6), 'p_value: z');
check(near(await pOf({ test: 'r', statistic: 0.576, df1: 10 }), 0.05, 1e-4), 'p_value: r table');
const wrongP = await stat({ check: 'p_value', test: 't', statistic: 1.2, df1: 28, reported_p: 0.03 });
check(wrongP.consistent === false && wrongP.decision_error === true, 'p_value: flags a decision error');
check((await stat({ check: 'p_value', test: 't', statistic: 2.2, df1: 28, reported_p: 0.05, relation: '<' })).consistent === true, 'p_value: accepts p < .05');
check((await stat({ check: 'grim', mean: 5.19, n: 28 })).possible === false && (await stat({ check: 'grim', mean: 5.18, n: 28 })).possible === true, 'grim: 5.19 is impossible and 5.18 possible at n = 28');
const gc = await stat({ check: 'retrodesign', true_effect: 2, se: 8.1 });
check(near(gc.power, 0.057, 0.001) && near(gc.type_s, 0.24, 0.01) && near(gc.exaggeration, 9.7, 0.2), `retrodesign: Gelman and Carlin (2014) example: ${JSON.stringify(gc)}`);
check((await stat({ check: 'sample_size', effect: 0.5, sd: 1 })).n_per_arm === 64 && (await stat({ check: 'sample_size', effect: 0.2, sd: 1 })).n_per_arm === 394, 'sample_size: matches the t test for d = 0.5 and 0.2');
check(near((await stat({ check: 'sample_size', n: 64, sd: 1 })).minimum_detectable_effect, 0.5, 0.002), 'sample_size: minimum detectable effect inverts the sample size');
check((await stat({ check: 'sample_size', effect: 0.5, sd: 1, cluster_size: 21, icc: 0.05 })).n_per_arm === 128, 'sample_size: design effect of 2 doubles n');
const ev = await stat({ check: 'e_value', risk_ratio: 3.9, ci_low: 1.8, ci_high: 8.7 });
check(near(ev.e_value, 7.26, 0.01) && near(ev.e_value_ci, 3, 0.01), 'e_value: VanderWeele and Ding (2017) example');
const rv = await stat({ check: 'robustness_value', statistic: 4.184, df1: 783 });
check(near(rv.partial_r2, 0.022, 0.001) && near(rv.robustness_value, 0.139, 0.001) && near(rv.robustness_value_alpha, 0.076, 0.001), `robustness_value: Cinelli and Hazlett (2020) Darfur example: ${JSON.stringify(rv)}`);
check(near((await stat({ check: 'attenuation', estimate: 0.3, kind: 'correlation', reliability_x: 0.8, reliability_y: 0.7 })).corrected, 0.4009, 0.0001), 'attenuation: Spearman correction');
const mb = await stat({ check: 'missing_bounds', mean1: 0.6, observed1: 80, total1: 100, mean0: 0.5, observed0: 90, total0: 100, min: 0, max: 1 });
check(near(mb.lower, -0.07, 1e-9) && near(mb.upper, 0.23, 1e-9), 'missing_bounds: worst-case bounds');
const missingInput = await call('check_statistics', { check: 'grim', mean: 3 });
check(missingInput.isError === true && /needs n/.test(missingInput.content[0].text ?? ''), 'check_statistics names the missing input');
for (const bad of [{ check: 'missing_bounds', mean1: 2, observed1: 8, total1: 10, mean0: 0, observed0: 9, total0: 10, min: 0, max: 1 }, { check: 'robustness_value', statistic: 2, df1: 1 }, { check: 'e_value', risk_ratio: 2, ci_low: 3, ci_high: 4 }, { check: 'retrodesign', true_effect: 0, se: 1 }]) {
  check((await call('check_statistics', bad)).isError === true, `check_statistics rejects impossible input: ${JSON.stringify(bad)}`);
}

// check_data
const kinds = async (values: (number | null)[]) => {
  const r = (await call('check_data', { values })).structuredContent;
  return { r, kinds: (r?.findings ?? []).map((x: any) => x.error) as string[] };
};
const steady = Array.from({ length: 40 }, (_, i) => 50 + ((i * 7) % 13) + 0.25);
check((await kinds(steady)).kinds.length === 0, 'check_data: a regular column triggers nothing');
const dirty = await kinds([...steady, null, 900]);
check(dirty.kinds.includes('missing_data') && dirty.kinds.includes('outliers') && dirty.r.outliers.length === 1 && dirty.r.outliers[0].position === 42, 'check_data: finds the missing value and the outlier by position');
check((await kinds([...Array(60).fill(0), ...Array.from({ length: 40 }, (_, i) => 1 + (i % 12))])).kinds.includes('data_generating_process'), 'check_data: flags excess zeros');
check((await kinds([5, 5, 5, 5])).kinds.includes('data_generating_process'), 'check_data: constant column');
check((await call('check_data', { values: [1, null, null] })).isError === true, 'check_data: too few observed values is an error');

// check_chart
const rules = async (spec: Record<string, unknown>) => ((await call('check_chart', { spec })).structuredContent?.issues ?? []).map((i: any) => i.rule) as string[];
const bar = (scale: object, extra: object = {}) => ({ mark: 'bar', encoding: { x: { field: 'g', type: 'nominal' }, y: { field: 'v', type: 'quantitative', scale } }, ...extra });
check((await rules(bar({}))).length === 0, 'check_chart: a plain bar chart passes');
check((await rules(bar({ domain: [90, 100] }))).includes('truncated_axis') && (await rules(bar({ zero: false }))).includes('truncated_axis'), 'check_chart: truncated bars');
check((await rules(bar({ domain: [0, 5] }, { data: { values: [{ g: 'a', v: 9 }] } }))).includes('hidden_data'), 'check_chart: data outside the axis');
check((await rules(bar({ type: 'log' }))).includes('nonlinear_length'), 'check_chart: bars on a log scale');
check((await rules({ layer: [bar({}), { ...bar({}), mark: 'line' }], resolve: { scale: { y: 'independent' } } })).includes('dual_axis'), 'check_chart: dual axis');
check(!(await rules({ mark: 'point', encoding: { x: { field: 'a', type: 'quantitative', scale: { zero: false } }, y: { field: 'b', type: 'quantitative', scale: { zero: false } } } })).includes('truncated_axis'), 'check_chart: scatter plots need no zero');
const meanBar = { mark: 'bar', encoding: { x: { field: 'g', type: 'nominal' }, y: { field: 'v', aggregate: 'mean', type: 'quantitative' } } };
check((await rules(meanBar)).includes('no_uncertainty') && !(await rules({ layer: [meanBar, { ...meanBar, mark: 'errorbar' }] })).includes('no_uncertainty'), 'check_chart: means need uncertainty unless a layer shows it');
check((await call('check_chart', { spec: {} })).isError === true, 'check_chart: empty specification is an error');

// get_code: language-specific code, with a fallback note when a language is missing
const rCode = await call('get_code', { topic: 'group-time average treatment effects', language: 'r' });
const rBlocks = (rCode.structuredContent?.results ?? []).flatMap((x: any) => x.blocks);
check(rBlocks.length > 0 && rBlocks.every((b: any) => b.language === 'r'), 'get_code returns R code');
const pyCode = await call('get_code', { topic: 'gradient boosting probability of default', language: 'python' });
const pyBlocks = (pyCode.structuredContent?.results ?? []).flatMap((x: any) => x.blocks);
check(pyBlocks.length > 0 && pyBlocks.every((b: any) => b.language === 'python'), 'get_code returns Python code');

// cite
const bib = await call('cite', { ids: [hits[0].id, 'causalverse'], style: 'bibtex' });
check(/@(book|incollection|misc)\{/.test(bib.content[0].text!) && /@manual\{Nguyen2026causalverse/.test(bib.content[0].text!), 'cite bibtex for a section and a source');
// Sections of chapters published in the Springer volumes cite the chapter (with its DOI) first.
const chapterSec = lib.index.records.find((r) => r.file.endsWith('21-causality.Rmd'));
check(chapterSec?.cite.length === 3 && chapterSec.cite[1] === 'Nguyen2025Vol4' && chapterSec.cite[2] === 'Nguyen2020Guide', `chapter sections cite chapter, volume, online book: ${chapterSec?.cite}`);
const apa = await call('cite', { ids: [chapterSec!.id] });
check(apa.content[0].text!.includes('Nguyen, M. (2025). Causal inference. In *Experimental design* (Vol. 4, pp. 7–48). Springer Cham. https://doi.org/10.1007/978-3-032-01839-7_2'), `chapter sections cite the Springer chapter in APA: ${apa.content[0].text!.split('\n')[0]}`);
const vol2 = lib.index.records.find((r) => r.file.endsWith('05-linear-regression.Rmd'))!;
const apa2 = await call('cite', { ids: [vol2.id] });
check(apa2.content[0].text!.includes('Nguyen, M. (2026). *Regression techniques for data analysis* (Vol. 2). Springer Cham. https://doi.org/10.1007/978-3-032-01835-9'), 'volume 2 sections cite the volume by DOI');
const all = await call('cite', {});
check((all.structuredContent?.references ?? []).length === lib.index.sources.length, 'cite with no ids lists every work');
{
  const all = JSON.stringify(lib.index);
  check(!all.includes('bookdown.org/mike/data_analysis') && !all.includes('bookdown.org/mike/marketing_research'), 'no link points at a retired bookdown.org/mike site');
}

// The author's publications are searchable and citable.
const pubs = await call('search', { query: 'p-hacking publication bias design-based causal studies information systems' });
const pub = (pubs.structuredContent?.results ?? []).find((h: any) => h.source === 'publications');
check(pub && /p-Hacking/.test(pub.title) && pub.url === 'https://doi.org/10.1287/isre.2024.1365', 'search finds the ISR article with its DOI');
const pubCite = await call('cite', { ids: [pub?.id ?? 'none'], style: 'apa' });
check(/Information Systems Research\*\. https:\/\/doi\.org\/10\.1287\/isre\.2024\.1365/.test(pubCite.content[0].text!), 'cite formats the ISR article in APA');

const ls = await call('list_sources', {});
check((ls.structuredContent?.sources ?? []).length === lib.index.sources.length, 'list_sources');

// prompts and resources
const { prompts } = await client.listPrompts();
check(prompts.length === 5, 'five prompts');
const pr = await client.getPrompt({ name: 'plan_analysis', arguments: { question: 'Does remote work raise productivity?' } });
check(JSON.stringify(pr.messages).includes('choose_method'), 'plan_analysis prompt');
const explore = async (args: Record<string, string>) => {
  const res = await client.getPrompt({ name: 'explore_alternatives', arguments: args });
  return (res.messages[0].content as { text: string }).text;
};
const ex1 = await explore({ topic: 'minimum wage and teen employment' });
const ex2 = await explore({ topic: 'minimum wage and teen employment' });
const cueLines = (t: string) => t.split('\n').filter((l) => /^\d+\. \*\*Related to [A-Z]+:\*\* [A-Z][a-z]{2}$/.test(l));
check(cueLines(ex1).length === 10, `explore_alternatives draws ten cues by default: ${cueLines(ex1).length}`);
check(cueLines(ex1).join() !== cueLines(ex2).join(), 'explore_alternatives draws new cues on each request');
check(ex1.includes('choose_method') && ex1.includes('https://gking.harvard.edu/quest/') && ex1.includes('Luo, Q., King, G.'), 'explore_alternatives grounds ideas and cites Luo, King, Puett, and Smith');
check(cueLines(await explore({ topic: 'x', count: '50' })).length === 20 && cueLines(await explore({ topic: 'x', count: '1' })).length === 3, 'explore_alternatives clamps the idea count');
const { resources } = await client.listResources();
check(resources.length === lib.index.sources.length + 1, 'resources');
const toc = await client.readResource({ uri: 'rml://sources/causalverse' });
check(JSON.stringify(toc.contents).includes('causalverse:articles/c_did'), 'table of contents resource');
await client.close();

// --- v1 client (2025 protocol) --------------------------------------------------
const v1 = new V1Client({ name: 'smoke-v1', version: '1.0.0' });
await v1.connect(new V1HttpTransport(new URL(`${base}/mcp`)));
const v1Tools = await v1.listTools();
check(v1Tools.tools.length === 10, '2025-protocol client lists tools');
const v1Res = (await v1.callTool({ name: 'search', arguments: { query: 'weak instruments' } })) as ToolResult;
check((v1Res.structuredContent?.results ?? []).length > 0, '2025-protocol client calls search');
await v1.close();

// --- web pages -------------------------------------------------------------------
for (const p of ['/', '/privacy', '/terms', '/health']) {
  const res = await fetch(base + p);
  check(res.ok, `GET ${p}`);
  if (p === '/') check((await res.text()).includes(`${base}/mcp`), 'landing page shows the endpoint');
}
for (const p of ['/icon.png', '/icon-192.png', '/apple-touch-icon.png', '/favicon-32x32.png', '/favicon-16x16.png', '/og.png']) {
  const res = await fetch(base + p);
  const bytes = new Uint8Array(await res.arrayBuffer());
  check(res.ok && res.headers.get('content-type') === 'image/png' && bytes[1] === 0x50 && bytes.length > 100, `GET ${p} serves a PNG`);
}
{
  const ico = new Uint8Array(await (await fetch(`${base}/favicon.ico`)).arrayBuffer());
  const count = ico[4] | (ico[5] << 8);
  check(ico[0] === 0 && ico[2] === 1 && count === 3, 'GET /favicon.ico serves a real ICO with 3 sizes');
  const svg = await fetch(`${base}/icon.svg`);
  check(svg.headers.get('content-type') === 'image/svg+xml' && (await svg.text()).startsWith('<svg'), 'GET /icon.svg serves the SVG icon');
  const sitemapXml = await (await fetch(`${base}/sitemap.xml`)).text();
  check(sitemapXml.includes('<urlset') && sitemapXml.includes('/llms.txt</loc>'), 'sitemap.xml lists the pages');
  const llms = await (await fetch(`${base}/llms.txt`)).text();
  check(llms.startsWith('# Research Methods Library') && llms.includes('/mcp') && llms.includes('A Guide on Data Analysis'), 'llms.txt describes the server, endpoint, and sources');
  check((await (await fetch(`${base}/robots.txt`)).text()).includes('Sitemap:'), 'robots.txt points at the sitemap');
  const manifest = await (await fetch(`${base}/site.webmanifest`)).json();
  check(manifest.name === 'Research Methods Library' && manifest.icons.length === 3, 'web manifest lists the icons');
  const landing = await (await fetch(`${base}/`)).text();
  check(['og:image', 'twitter:card', 'rel="icon"', 'rel="manifest"', 'rel="canonical"'].every((t) => landing.includes(t)), 'landing page has icon, manifest, canonical, and link-preview tags');
  check(['Claude Code', 'ChatGPT', 'Gemini CLI', 'Mistral Le Chat', 'Windsurf', 'serverUrl', 'context_servers'].every((t) => landing.includes(t)), 'landing page covers the major assistants');
  const tagged = await (await fetch(`${base}/?src=book-data-analysis`)).text();
  check(tagged.includes(`${base}/mcp?src=book-data-analysis`) && tagged.includes(`gemini mcp add --transport http research-methods &#34;${base}/mcp?src=book-data-analysis&#34;`), 'landing page carries an allowed ?src= label into the setup steps');
  const untagged = await (await fetch(`${base}/?src=%3Cscript%3E`)).text();
  check(!untagged.includes('<script>') && !untagged.includes('mcp?src='), 'landing page ignores an unknown ?src= label');
}

// --- usage counts and analytics ------------------------------------------------
{
  check(
    JSON.stringify(usageFields({ method: 'tools/call', params: { name: 'search', arguments: { query: 'secret' } } })) === '["calls","tool:search"]',
    'usage fields name the tool, never its arguments',
  );
  check(
    JSON.stringify(usageFields([{ method: 'tools/call', params: { name: 'made_up' } }, { method: 'tools/list' }, null])) === '["calls","tool:other"]',
    'unknown tool names count as other; listings and junk are ignored',
  );
  const described = describeCall([
    { method: 'tools/call', params: { name: 'search', arguments: { query: 'secret question text', limit: 5, ids: ['a', 'b'] } } },
    { method: 'initialize', params: { clientInfo: { name: 'Claude AI' } } },
    { id: 1, result: {} },
  ]);
  check(
    described === 'tools/call search (query=20 chars, limit=5, ids=2 items); initialize claude-ai; response' && !described.includes('secret'),
    `slow-request descriptions give sizes, never argument text: ${described}`,
  );
  check(clientLabel('Claude AI <script>') === 'claude-ai-script' && clientLabel(42) === 'unknown' && clientLabel('x'.repeat(99)).length === 40, 'client names are reduced to short safe labels');

  const recorded: string[] = [];
  const memory: UsageStore = {
    async record(fields) {
      recorded.push(...fields);
    },
    async recent(days) {
      const counts: Record<string, number> = {};
      for (const f of recorded) counts[f] = (counts[f] ?? 0) + 1;
      return Array.from({ length: days }, (_, i) => ({ date: `2026-11-${String(9 - i).padStart(2, '0')}`, counts: i === 0 ? counts : {} }));
    },
  };
  const pending: Promise<unknown>[] = [];
  const app = createApp(lib, {
    usage: memory,
    waitUntil: (p) => pending.push(p),
    statsKey: 'k3y',
    webAnalytics: { vercel: true, googleId: 'G-TEST123' },
  });
  const srv = createHttpServer(toNodeHandler({ fetch: app }));
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const ubase = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const uc = new Client({ name: 'Usage-Test', version: '1.0.0' });
  await uc.connect(new StreamableHTTPClientTransport(new URL(`${ubase}/mcp`)));
  await uc.callTool({ name: 'search', arguments: { query: 'weak instruments', limit: 1 } });
  await uc.callTool({ name: 'cite', arguments: { ids: [] } }).catch(() => undefined);
  await uc.close();
  await Promise.all(pending);
  check(recorded.includes('connect') && recorded.includes('client:usage-test'), `usage records the connecting client: ${recorded}`);
  check(recorded.filter((f) => f === 'calls').length === 2 && recorded.includes('tool:search') && recorded.includes('tool:cite'), 'usage counts each tool call');
  check(!recorded.some((f) => f.includes('weak')), 'usage never records tool arguments');
  check(!recorded.some((f) => f.startsWith('src')), 'a URL without ?src= adds no source fields');

  check(
    sourceLabel('Glama') === 'glama' && sourceLabel('book-data-analysis') === 'book-data-analysis' && sourceLabel('evil<script>') === 'other' &&
      sourceLabel('') === undefined && sourceLabel(null) === undefined,
    'source labels are allowlisted; anything else counts as other',
  );
  check(
    JSON.stringify(usageFields([{ method: 'initialize', params: { clientInfo: { name: 'x' } } }, { method: 'tools/call', params: { name: 'fetch' } }], 'glama')) ===
      '["connect","client:x","src:glama","calls","tool:fetch","src_calls:glama"]',
    'a source label is counted on connections and tool calls',
  );
  const before = recorded.length;
  for (const src of ['glama', 'Not-On-The-List']) {
    const sc = new Client({ name: 'Src-Test', version: '1.0.0' });
    await sc.connect(new StreamableHTTPClientTransport(new URL(`${ubase}/mcp?src=${src}`)));
    await sc.callTool({ name: 'search', arguments: { query: 'regression discontinuity', limit: 1 } });
    await sc.close();
  }
  await Promise.all(pending);
  const withSrc = recorded.slice(before);
  check(
    ['src:glama', 'src_calls:glama', 'src:other', 'src_calls:other'].every((f) => withSrc.includes(f)) && !withSrc.some((f) => /not-on|regression/i.test(f)),
    `?src= on the MCP URL is counted per allowlisted label: ${withSrc.filter((f) => f.startsWith('src')).join(', ')}`,
  );
  {
    const { sources } = mcpRows([{ date: '2026-11-15', counts: { connect: 3, 'src:glama': 2, 'src_calls:glama': 5, 'src_calls:anthropic': 1 } }]);
    check(
      JSON.stringify(sources) === '[["2026-11-15","anthropic",0,1],["2026-11-15","glama",2,5]]',
      `the sync turns source counters into mcp_src rows: ${JSON.stringify(sources)}`,
    );
    // Experiment scorecard: E1 doubles while the control (engaged sessions outside Direct and
    // Unassigned, net of E1's own rows) stays flat; a Direct bot burst in the run and E1's own
    // engaged sessions must not move the control. E5 has not started.
    const day = (i: number) => new Date(Date.UTC(2026, 10, 1) + i * 86_400_000).toISOString().slice(0, 10);
    const sourcesRows = Array.from({ length: 56 }, (_, i) => [
      [day(i), 'A Guide on Data Analysis', 'Organic Search', 'google', 'organic', i < 28 ? 10 : 20, 0, 0, i < 28 ? 10 : 20],
      [day(i), 'Marketing Research', 'Organic Search', 'google', 'organic', 8, 0, 0, 5],
      ...(i >= 28 ? [[day(i), 'A Guide on Data Analysis', 'Direct', '(direct)', '(none)', 1000, 0, 0, 100]] : []),
    ]).flat();
    const booksRows = Array.from({ length: 56 }, (_, i) => [day(i), 'A Guide on Data Analysis', 0, 0, 100, 0, 0]);
    const plan = [
      { id: 'E1', channel: 'SEO', start: day(28), end: day(80), decision: 'running' },
      { id: 'E5', channel: 'MCP', start: day(90), end: day(100), decision: 'planned' },
      { id: 'E2', channel: 'SEO', start: day(10), end: day(80), decision: 'planned' },
    ];
    const card = scorecardRows({ sources: sourcesRows, books: booksRows, mcp: [] }, plan, new Date(Date.parse(day(56)) + 3_600_000));
    check(
      card[0][5] === 28 && card[0][6] === 70 && card[0][7] === 140 && card[0][9] === 100 && card[0][10] === 0 && card[0][11] === 100,
      `scorecard computes baseline, current, and adjusted change: ${JSON.stringify(card[0])}`,
    );
    check(
      card[0][12] === 'improving; below target' && card[1][12] === 'not started' && /not shipped/.test(String(card[2][12])),
      `scorecard statuses: ${card[0][12]} / ${card[1][12]} / ${card[2][12]}`,
    );
    // The same doubling on one session a day over a week is within noise, not a trend.
    const tiny = Array.from({ length: 35 }, (_, i) => [
      [day(i), 'A Guide on Data Analysis', 'Organic Search', 'google', 'organic', i < 28 ? 1 : 2, 0, 0, 0],
      [day(i), 'Marketing Research', 'Organic Search', 'google', 'organic', 1, 0, 0, 1],
    ]).flat();
    const noisy = scorecardRows({ sources: tiny, mcp: [] }, [plan[0]], new Date(Date.parse(day(35)) + 3_600_000));
    check(
      noisy[0][5] === 7 && noisy[0][11] === 100 && noisy[0][12] === 'no clear change yet (within noise)',
      `a change smaller than twice its standard error is not called a trend: ${JSON.stringify(noisy[0])}`,
    );
    // A rate whose data starts inside the 28-day baseline window averages over the days with
    // data, not the whole window: 10 a day from day 50 on is a baseline of 10, not 10 × 6 / 28.
    const mcpRowsShort = Array.from({ length: 12 }, (_, i) => [day(50 + i), 0, i < 6 ? 10 : 12]);
    const short = scorecardRows(
      { sources: sourcesRows, books: booksRows, mcp: mcpRowsShort },
      [{ id: 'E5', channel: 'MCP', start: day(56), end: day(90), decision: 'running' }],
      new Date(Date.parse(day(62)) + 3_600_000),
    );
    check(
      short[0][6] === 10 && short[0][7] === 12 && short[0][9] === 20 && /baseline from 6 of 28 days/.test(String(short[0][12])),
      `scorecard baseline uses only days with data: ${JSON.stringify(short[0])}`,
    );
    // Rows a run wrote twice (same date, book and breakdown) collapse to one, keeping the fuller count.
    const deduped = dedupe(
      [
        ['2026-11-14', 'A', 'Vietnam', 2, 14, 3],
        ['2026-11-14', 'A', 'Vietnam', 2, 14, 4],
        ['2026-11-14', 'A', 'Vietnam', 2, 14, 3],
        ['2026-11-14', 'B', 'Vietnam', 1, 1, 0],
      ],
      3,
    );
    check(
      JSON.stringify(deduped) === '[["2026-11-14","A","Vietnam",2,14,4],["2026-11-14","B","Vietnam",1,1,0]]',
      `duplicate sheet rows collapse to one per key: ${JSON.stringify(deduped)}`,
    );
    const ids = JSON.parse(readFileSync(new URL('../scripts/experiments.json', import.meta.url), 'utf8')).map((e: { id: string }) => e.id);
    check(ids.every((id: string) => id === 'E10' || MEASURES[id]?.target !== undefined), 'every planned experiment but E10 has a measured target');
    const sites = bookSites();
    check(
      sites.some((s) => s.book === 'credit_score' && s.site === 'https://mikenguyen13.github.io/credit_score/') && sites.at(-1)?.book === 'mcp_site',
      'the Search Console sync finds each book site in sources.yml',
    );
    const searched = searchSites();
    const da = searched.filter((s) => s.book === 'data_analysis').map((s) => s.site);
    check(
      da[0] === 'https://mikenguyen13.github.io/data_analysis/' &&
        da.includes('https://bookdown.org/mike/data_analysis/') &&
        searched.filter((s) => s.book === 'credit_score').length === 1 &&
        !sites.some((s) => s.site.includes('bookdown.org')),
      `Search Console also reads a book's old addresses from \`moved\`, and only for Search Console: ${JSON.stringify(da)}`,
    );
    const filled = withSite(
      [['2026-11-20', 'data_analysis', 1, 10, 0.1, 5], ['2026-11-20', 'data_analysis', 2, 20, 0.1, 6, 'https://bookdown.org/mike/data_analysis/']],
      new Map([['data_analysis', 'https://mikenguyen13.github.io/data_analysis/']]),
    );
    check(
      filled[0][6] === 'https://mikenguyen13.github.io/data_analysis/' && filled[1][6] === 'https://bookdown.org/mike/data_analysis/',
      'gsc_daily rows written before the site column are credited to the book\'s own site',
    );
    const props = ['https://mikenguyen13.github.io/', 'https://mikenguyen13.github.io/credit_score/', 'sc-domain:netlify.app'];
    check(
      coveringProperty('https://mikenguyen13.github.io/credit_score/', props) === 'https://mikenguyen13.github.io/credit_score/' &&
        coveringProperty('https://mikenguyen13.github.io/mlpy/', props) === 'https://mikenguyen13.github.io/' &&
        coveringProperty('https://advanced-data-analysis.netlify.app/', props) === 'sc-domain:netlify.app' &&
        coveringProperty('https://mike-data-analysis.share.connect.posit.cloud/', props) === undefined,
      'each book site maps to the most specific Search Console property that covers it',
    );
    check(
      bingDate('/Date(1763884800000-0800)/') === '2025-11-23' && bingDate('/Date(1763856000000+0000)/') === '2025-11-23' && bingDate('garbage') === '',
      'Bing dates are read in the zone Bing gives them',
    );
    const covered = bingCoverage(
      [
        { book: 'data_analysis', site: 'https://mikenguyen13.github.io/data_analysis/' },
        { book: 'data_analysis', site: 'https://bookdown.org/mike/data_analysis/' },
        { book: 'credit_score', site: 'https://mikenguyen13.github.io/credit_score/' },
      ],
      ['https://mikenguyen13.github.io/', 'https://mikenguyen13.github.io/credit_score/'],
    );
    check(
      covered.get('https://mikenguyen13.github.io/')?.map((a) => a.book).join() === 'data_analysis' &&
        covered.get('https://mikenguyen13.github.io/credit_score/')?.map((a) => a.book).join() === 'credit_score' &&
        covered.size === 2,
      'each book address is counted under one Bing site only, the most specific; uncovered addresses are left out',
    );
    const orcid = {
      group: [
        { 'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.1007/978-3-032-01858-8' }] }, 'work-summary': [{ type: 'book', title: { title: { value: 'Foundations' } }, 'publication-date': { year: { value: '2025' } } }] },
        { 'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.1007/978-3-032-01858-8_2' }] }, 'work-summary': [{ type: 'book-chapter', title: { title: { value: 'Prerequisites' } } }] },
        { 'external-ids': { 'external-id': [{ 'external-id-type': 'doi', 'external-id-value': '10.5281/ZENODO.1' }] }, 'work-summary': [{ type: 'book', title: { title: { value: 'Field Guide' } } }] },
        { 'external-ids': { 'external-id': [] }, 'work-summary': [{ type: 'book', title: { title: { value: 'No DOI' } } }] },
      ],
    };
    const works = orcidWorks(orcid);
    check(works.length === 3 && works[2].doi === '10.5281/zenodo.1', 'ORCID works keep those with a DOI, lowercased');
    check(seriesVolumes(works).map((w) => w.title).join() === 'Foundations', 'series volumes are Springer books, not chapters or other books');
    // The Sheets API drops a row's trailing blank cells, so the Zenodo row ends at openalex.
    const stored = storedCitations([
      ['Foundations', 'book', '2025', '10.1007/978-3-032-01858-8', 9, 4, 9, 'yes'],
      ['Field Guide', 'book', '', '10.5281/zenodo.1', 3, 3],
    ]);
    check(stored.get('10.5281/zenodo.1')?.openalex === 3 && stored.get('10.5281/zenodo.1')?.crossref === undefined, 'stored citations read blank cells as not indexed');
    const crossrefDown = async (url: string, pick: (j: any) => number) => {
      if (url.includes('crossref')) throw new Error('api.crossref.org: 429');
      return pick({ cited_by_count: 5 });
    };
    const cited = await workCitations(works, stored, crossrefDown);
    const found = cited.counts.get('10.1007/978-3-032-01858-8');
    check(
      found?.openalex === 5 && found.crossref === 9 && cited.stale === 1 && cited.missing.length === 1 && cited.missing[0].includes('_2'),
      `a failed Crossref lookup keeps the stored count, and only a work never stored is missing: ${JSON.stringify({ found, stale: cited.stale, missing: cited.missing })}`,
    );
    const reach = reachRows([
      { book: 'A', readers: 10, views: 30, engaged: 4, since: '2021-05', countries: new Set(['Vietnam', 'France']) },
      { book: 'B', readers: 50, views: 60, engaged: 9, since: '2020-01', countries: new Set(['France', 'Peru']) },
      { book: 'C', readers: 0, views: 0, engaged: 0, since: '', countries: new Set() },
    ]);
    check(
      JSON.stringify(reach) === JSON.stringify([['All books', 60, 90, 13, 3, '2020-01'], ['B', 50, 60, 9, 2, '2020-01'], ['A', 10, 30, 4, 2, '2021-05']]),
      `reach rows total the books, count each country once, and drop empty books: ${JSON.stringify(reach)}`,
    );
    const bio = bioMilestones(529152, 1076993, 218);
    check(JSON.stringify(bio) === '{"readers":500000,"views":1000000,"countries":200}', `bio numbers round down to milestones: ${JSON.stringify(bio)}`);
    check(JSON.stringify(bioMilestones(9, 0, 49)) === '{"readers":9,"views":0,"countries":0}', 'small bio numbers stay whole and never go negative');
  }

  check((await fetch(`${ubase}/stats`)).status === 404 && (await fetch(`${ubase}/stats?key=wrong`)).status === 404, '/stats is hidden without the key');
  const statsRes = await fetch(`${ubase}/stats?key=k3y&days=7`);
  const statsHtml = await statsRes.text();
  check(statsRes.status === 200 && statsHtml.includes('usage-test') && statsHtml.includes('search') && statsRes.headers.get('x-robots-tag') === 'noindex', '/stats shows tool and client totals');
  check(!statsHtml.includes('googletagmanager') && !statsHtml.includes('/_vercel/insights'), '/stats loads no analytics (its URL holds the key)');
  const statsJson = await (await fetch(`${ubase}/stats?key=k3y&days=3&format=json`)).json();
  check(Array.isArray(statsJson) && statsJson.length === 3 && statsJson[0].counts['tool:search'] === recorded.filter((f) => f === 'tool:search').length, '/stats returns JSON on request');

  const landing = await (await fetch(`${ubase}/`)).text();
  check(landing.includes('/_vercel/insights/script.js') && landing.includes('gtag/js?id=G-TEST123'), 'landing page loads the configured web analytics');
  const privacy = await (await fetch(`${ubase}/privacy`)).text();
  check(privacy.includes('anonymous daily totals') && privacy.includes('source label') &&privacy.includes('Vercel Web Analytics') && privacy.includes('Google Analytics'), 'privacy page discloses usage totals and web analytics');
  srv.close();

  // Defaults (as in the earlier checks): no store, no analytics, nothing disclosed or loaded.
  configureWebAnalytics({});
  const plain = createApp(lib);
  const plainPrivacy = await (await plain(new Request('http://x/privacy'))).text();
  const plainLanding = await (await plain(new Request('http://x/'))).text();
  check(!plainPrivacy.includes('anonymous daily totals') && !plainPrivacy.includes('Website analytics'), 'privacy page omits analytics that are not configured');
  check(!plainLanding.includes('googletagmanager') && !plainLanding.includes('/_vercel/insights'), 'landing page loads no analytics by default');
  {
    const h = (o: Record<string, string>) => new Headers(o);
    check(sampleField('POST', h({ 'user-agent': 'Claude-User', 'mcp-protocol-version': '2026-07-28' }), { method: 'tools/list' }) === 'sampled:claude|2026-07-28|tools/list', 'a sampled request is counted by agent, protocol, and type');
    check(sampleField('GET', h({ 'user-agent': 'node' })) === 'sampled:other|none|http-get', 'a sampled GET is counted');
    check(
      sampleField('POST', h({ 'user-agent': 'secret', 'mcp-protocol-version': 'secret' }), { method: 'secret', params: { x: 'secret' } }) === 'sampled:other|other|other',
      'sampled fields come from fixed lists only',
    );
    check(sampleField('POST', h({}), [{ method: 'ping' }]) === 'sampled:other|none|batch' && sampleField('POST', h({}), null) === 'sampled:other|none|other', 'batches and junk are counted');
    const run = async (sample: () => boolean) => {
      const got: string[] = [];
      const waits: Promise<unknown>[] = [];
      const a = createApp(lib, { usage: { record: async (f) => void got.push(...f), recent: async () => [] }, waitUntil: (p) => waits.push(p), sample });
      await a(new Request('http://x/mcp', { headers: { accept: 'text/event-stream' } }));
      await a(new Request('http://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' }));
      await Promise.all(waits);
      return got.join();
    };
    check((await run(() => true)) === 'sampled:other|none|http-get,sampled:other|none|tools/list', 'sampled requests reach the store');
    check((await run(() => false)) === '', 'requests outside the sample record nothing');
    const { requests } = mcpRows([{ date: '2027-02-01', counts: { 'sampled:claude|2026-07-28|tools/list': 3 } }]);
    // Rows stored before 0.2.0 keep their place: new tool columns come after the original 14.
    const { daily } = mcpRows([{ date: '2027-02-01', counts: { 'tool:other': 2, 'tool:check_chart': 7, 'resource:read': 5 } }]);
    const at = (name: string) => daily[0][MCP_DAILY_HEADER.indexOf(name)];
    check(
      MCP_DAILY_HEADER.slice(11, 14).join() === 'tool_other,prompts,resource_reads' && daily[0].length === MCP_DAILY_HEADER.length &&
        at('tool_other') === 2 && at('resource_reads') === 5 && at('tool_check_chart') === 7,
      `mcp_daily columns are only added at the end: ${MCP_DAILY_HEADER}`,
    );
    check(JSON.stringify(requests) === '[["2027-02-01","claude","2026-07-28","tools/list",3,300]]', 'sampled requests become dashboard rows');
  }
  check((await plain(new Request('http://x/stats?key=k3y'))).status === 404, '/stats does not exist without a usage store');
  check(configureWebAnalytics({ googleId: "G-X');alert(1)//" }) === undefined && !(await (await plain(new Request('http://x/'))).text()).includes('alert'), 'malformed measurement IDs are ignored');

  // /stats.json: only the configured workflow, proven by its GitHub OIDC token.
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid', alg: 'RS256', use: 'sig' };
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt = (claims: object, kid = 'test-kid', key = privateKey, alg = 'RS256') => {
    const unsigned = `${b64({ alg, typ: 'JWT', kid })}.${b64(claims)}`;
    return `${unsigned}.${createSign('RSA-SHA256').update(unsigned).sign(key, 'base64url')}`;
  };
  const repo = 'owner/repo';
  const workflow = '.github/workflows/stats.yml@refs/heads/main';
  const good = {
    iss: 'https://token.actions.githubusercontent.com',
    aud: 'research-methods-stats',
    repository: repo,
    workflow_ref: `${repo}/${workflow}`,
    exp: Math.floor(Date.now() / 1000) + 300,
  };
  resetJwksCache();
  const oapp = createApp(lib, { usage: memory, statsOidc: { repository: repo, workflow, fetchJwks: async () => [jwk] } });
  const getStats = (token?: string) => oapp(new Request('http://x/stats.json?days=2', { headers: token ? { authorization: `Bearer ${token}` } : {} }));
  const okRes = await getStats(jwt(good));
  const okBody = await okRes.json();
  check(okRes.status === 200 && Array.isArray(okBody) && okBody.length === 2 && okRes.headers.get('cache-control') === 'no-store', '/stats.json answers the allowed workflow');
  const forger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const refused = [
    undefined,
    'not-a-token',
    jwt({ ...good, repository: 'evil/repo', workflow_ref: `evil/repo/${workflow}` }),
    jwt({ ...good, workflow_ref: `${repo}/.github/workflows/other.yml@refs/heads/main` }),
    jwt({ ...good, workflow_ref: `${repo}/.github/workflows/stats.yml@refs/heads/dev` }),
    jwt({ ...good, aud: 'someone-else' }),
    jwt({ ...good, iss: 'https://evil.example' }),
    jwt({ ...good, exp: Math.floor(Date.now() / 1000) - 3600 }),
    jwt(good, 'test-kid', forger),
    jwt(good, 'unknown-kid'),
    jwt(good, 'test-kid', privateKey, 'none'),
  ];
  const statuses = await Promise.all(refused.map(async (t) => (await getStats(t)).status));
  check(statuses.every((s) => s === 401), `/stats.json refuses other repositories, workflows, branches, audiences, issuers, and expired or forged tokens: ${statuses}`);
  check((await plain(new Request('http://x/stats.json'))).status === 404, '/stats.json does not exist unless configured');
}

// --- subscriptions/listen (2026-07-28) -------------------------------------------
// The server offers no change notifications, so a listen stream must be acknowledged
// with nothing and closed at once; an open one runs a Vercel function to its time limit.
{
  const V = '2026-07-28';
  const res = await createApp(lib)(
    new Request('http://x/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': V, 'mcp-method': 'subscriptions/listen' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'listen-1',
        method: 'subscriptions/listen',
        params: {
          notifications: { toolsListChanged: true, promptsListChanged: true, resourcesListChanged: true },
          _meta: { 'io.modelcontextprotocol/protocolVersion': V, 'io.modelcontextprotocol/clientCapabilities': {} },
        },
      }),
    }),
  );
  const text = await Promise.race([res.text(), new Promise<string>((r) => setTimeout(() => r('STILL OPEN'), 3000))]);
  check(text !== 'STILL OPEN', 'subscriptions/listen closes instead of staying open');
  check(text.includes('"notifications":{}') && text.includes('"resultType":"complete"'), `subscriptions/listen is acknowledged with no notifications: ${text.slice(0, 160)}`);
  const init = await createApp(lib)(
    new Request('http://x/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } }),
    }),
  );
  const initText = await init.text();
  // Lists can be kept for a day by 2026-07-28 clients; 2025-era answers carry no cache fields.
  const list = async (method: string, modern: boolean) => {
    const r = await createApp(lib)(
      new Request('http://x/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(modern ? { 'mcp-protocol-version': V, 'mcp-method': method } : {}) },
        body: JSON.stringify({
          jsonrpc: '2.0', id: 1, method,
          params: modern ? { _meta: { 'io.modelcontextprotocol/protocolVersion': V, 'io.modelcontextprotocol/clientCapabilities': {} } } : {},
        }),
      }),
    );
    const t = await r.text();
    return JSON.parse(t.slice(t.indexOf('{'))).result ?? {};
  };
  for (const m of ['server/discover', 'tools/list', 'prompts/list', 'resources/list', 'resources/templates/list']) {
    const r = await list(m, true);
    check(r.ttlMs === 86_400_000 && r.cacheScope === 'public', `${m} may be cached for a day: ttlMs ${r.ttlMs}, ${r.cacheScope}`);
  }
  const old = await list('tools/list', false);
  check(old.tools?.length === 10 && !('ttlMs' in old), '2025-era tools/list is unchanged');
  const caps = JSON.parse(initText.slice(initText.indexOf('{'))).result?.capabilities ?? {};
  check(caps.tools?.listChanged === false && caps.prompts?.listChanged === false && caps.resources?.listChanged === false, `capabilities advertise no list changes: ${JSON.stringify(caps)}`);
}

// --- stdio binary ----------------------------------------------------------------
if (existsSync('dist/stdio.js')) {
  const stdio = new Client({ name: 'smoke-stdio', version: '1.0.0' });
  await stdio.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/stdio.js'] }));
  const r = (await stdio.callTool({ name: 'choose_method', arguments: { question: 'regression discontinuity at an age cutoff' } })) as ToolResult;
  check(r.content[0].text!.includes('Regression discontinuity'), 'stdio binary answers');
  await stdio.close();
} else {
  console.log('(dist/stdio.js not built; skipped the stdio check)');
}

// --- samples -----------------------------------------------------------------------
if (process.env.SAMPLES) {
  const c2 = new Client({ name: 'samples', version: '1.0.0' });
  await c2.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  for (const [name, args] of [
    ['choose_method', { question: 'staggered rollout of a policy across states', limit: 2 }],
    ['get_code', { topic: 'rdrobust bandwidth selection', language: 'r', limit: 1 }],
    ['search', { query: 'weak instruments', limit: 3 }],
  ] as const) {
    const r = (await c2.callTool({ name, arguments: args })) as ToolResult;
    console.log(`\n==================== ${name} ${JSON.stringify(args)}\n${r.content[0].text!.slice(0, 2500)}`);
  }
  await c2.close();
}

http.close();
console.log(`\nindex load ${loadMs} ms · ${passed} checks passed · ${failures.length} failed`);
for (const f of failures) console.log(`  FAIL ${f}`);
process.exit(failures.length ? 1 : 0);
