// MCP surface: tools, prompts, and resources over the Library.

import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import pkg from '../package.json' with { type: 'json' };
import { formatWork, STYLES } from './cite.ts';
import { DEFAULT_IDEAS, drawCues, exploreAlternativesText, ideaCount, MAX_IDEAS, MIN_IDEAS } from './creativity.ts';
import { LANGUAGES, type Library } from './library.ts';
import type { Work } from './types.ts';

export const SERVER_NAME = 'research-methods-mcp';
export const SERVER_TITLE = 'Research Methods Library';
export const VERSION: string = pkg.version;
export const HOMEPAGE = 'https://github.com/mikenguyen13/research-methods-mcp';
/** Public origin of the hosted endpoint (package.json config.endpoint), used for absolute icon and page URLs. */
export const PUBLIC_ORIGIN = new URL(pkg.config.endpoint).origin;
export const SERVER_DESCRIPTION =
  'Study design recommendations, identifying assumptions, runnable R and Python code, and citations from methodological texts on causal inference, econometrics, statistics, experimental design, marketing research, credit scoring, and machine learning.';

/** Icons advertised in serverInfo; clients show them next to the server's name. */
export const SERVER_ICONS = [
  { src: `${PUBLIC_ORIGIN}/icon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
  { src: `${PUBLIC_ORIGIN}/icon.png`, mimeType: 'image/png', sizes: ['512x512'] },
  { src: `${PUBLIC_ORIGIN}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
];

const INSTRUCTIONS = `Research Methods Library: searchable sections, runnable R and Python code, and formatted citations from books, R packages, and research articles by Mike Nguyen on data analysis, statistics, causal inference, econometrics, experimental design, marketing research, empirical finance, credit scoring, machine learning, and AI.

The library is relevant whenever a user asks how to analyze data or answer a research question: which statistical test, model, or study design fits their data; how to estimate a causal or treatment effect; how to check assumptions or robustness; how to plan an experiment or compute sample size; how to write analysis code in R or Python; or how to cite a method.

For a study-design question, start with choose_method. To read the material, use search and then fetch. For runnable code, use get_code. For a reference list, use cite with the ids of the sections you used. Every result includes the section URL and the citation of the work it comes from.

For an open-ended search at the start of a project (research topics, study designs, cases, survey questions, robustness checks), the explore_alternatives prompt asks for ideas away from the conventional answer, using random cues from Recoding-Decoding (Luo, King, Puett, and Smith 2026, https://gking.harvard.edu/quest/), and then grounds each idea in choose_method.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const json = (value: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(value) }],
  structuredContent: value as Record<string, unknown>,
});

const markdown = (text: string, value: unknown) => ({
  content: [{ type: 'text' as const, text }],
  structuredContent: value as Record<string, unknown>,
});

const fail = (text: string) => ({ content: [{ type: 'text' as const, text }], isError: true });

// The lists are the same for every client and change only with a deployment. Without a hint
// the SDK marks them stale at once (ttlMs 0), so 2026-07-28 clients may ask again each time.
// The cost: a client can miss a new tool for up to a day after it ships.
const LIST_CACHE = { ttlMs: 86_400_000, cacheScope: 'public' } as const;

export function createServer(lib: Library): McpServer {
  const sourceIds = [...lib.sources.keys()] as [string, ...string[]];
  const sourceList = lib.index.sources.map((s) => `${s.id} (${s.title})`).join('; ');

  const server = new McpServer(
    { name: SERVER_NAME, title: SERVER_TITLE, version: VERSION, description: SERVER_DESCRIPTION, websiteUrl: PUBLIC_ORIGIN, icons: SERVER_ICONS },
    {
      instructions: INSTRUCTIONS,
      // The tools, prompts, and resources never change while the server runs, so it
      // offers no change notifications. Advertising them (the SDK default) makes
      // 2026-07-28 clients open a subscriptions/listen stream that never ends, which
      // on Vercel runs each function to its 60-second limit; with nothing to offer,
      // the SDK acknowledges a listen request with an empty set and closes it.
      capabilities: {
        tools: { listChanged: false },
        prompts: { listChanged: false },
        resources: { listChanged: false, subscribe: false },
      },
      cacheHints: {
        'server/discover': LIST_CACHE,
        'tools/list': LIST_CACHE,
        'prompts/list': LIST_CACHE,
        'resources/list': LIST_CACHE,
        'resources/templates/list': LIST_CACHE,
      },
    },
  );

  const Language = z.enum(LANGUAGES).describe('Programming language of the code: r, python, or julia.');
  const Source = z.enum(sourceIds).describe(`Limit to one work: ${sourceList}.`);

  // --- search (OpenAI deep-research compatible) ------------------------------
  server.registerTool(
    'search',
    {
      title: 'Search the research methods library',
      description:
        'Search sections of textbooks and R packages on research methods and data analysis: statistics and hypothesis testing, regression and generalized linear models, causal inference (difference-in-differences, synthetic control, regression discontinuity, instrumental variables, matching, double machine learning, sensitivity analysis for omitted variable bias), econometrics, experimental design, survey methods, marketing research, credit scoring, machine learning, and AI. Returns matching sections with their ids, a link, a snippet, the code languages they contain, and a citation.',
      inputSchema: z.object({
        query: z.string().min(1).describe('What to look for, in plain words, e.g. "staggered difference-in-differences with never-treated controls".'),
        source: Source.optional(),
        language: Language.optional().describe('Prefer sections with code in this language.'),
        limit: z.number().int().min(1).max(25).optional().describe('Number of results (default 8).'),
      }),
      annotations: { title: 'Search the research methods library', ...READ_ONLY },
    },
    async ({ query, source, language, limit }) => {
      await lib.ready();
      return json({ results: lib.search(query, { source, language, limit }) });
    },
  );

  // --- fetch (OpenAI deep-research compatible) -------------------------------
  server.registerTool(
    'fetch',
    {
      title: 'Read a library section',
      description:
        'Read one section of the library by its section id. Returns the section in Markdown with its code, the section URL, and the citation of the work it comes from. Long sections come in parts; the text names the id of the next part.',
      inputSchema: z.object({
        id: z.string().min(1).describe('Section id, e.g. "data_analysis:sec-regression-discontinuity".'),
      }),
      annotations: { title: 'Read a library section', ...READ_ONLY },
    },
    async ({ id }) => {
      await lib.ready();
      const doc = lib.fetch(id);
      return doc ? json(doc) : fail(`No section with id "${id}". Use search to find section ids.`);
    },
  );

  // --- choose_method --------------------------------------------------------
  server.registerTool(
    'choose_method',
    {
      title: 'Recommend analysis methods',
      description:
        'Recommend statistical, econometric, causal inference, or machine learning methods for a research question or data analysis task: which statistical test or model fits the data, how to estimate a causal or treatment effect, how to analyze an A/B test or experiment, how many observations are needed (power and sample size), how to handle panel, time-series, survey, text, or survival data, and how to build predictive or credit-scoring models. Describe the question, the data (cross-section, panel, time series, experiment), how the treatment or exposure was assigned, and the outcome. Returns candidate methods with when each applies, key assumptions, R and Python packages, and the library sections that teach them.',
      inputSchema: z.object({
        question: z.string().min(3).describe('The research question and setting, e.g. "effect of a minimum wage increase that some states adopted in different years on teen employment".'),
        language: Language.optional().describe('Only list packages for this language.'),
        limit: z.number().int().min(1).max(6).optional().describe('Number of methods (default 3).'),
      }),
      annotations: { title: 'Recommend analysis methods', ...READ_ONLY },
    },
    async ({ question, language, limit }) => {
      await lib.ready();
      const methods = lib.methods(question, limit ?? 3).map((m) => lib.describeMethod(m, language));
      const related = lib.search(question, { limit: 5, language, campaign: 'choose_method' });
      if (!methods.length && !related.length) return fail('No matching methods. Try describing the data and how treatment was assigned.');
      const lines: string[] = [];
      for (const [i, m] of methods.entries()) {
        lines.push(`## ${i + 1}. ${m.name}`, `**Use when:** ${m.use_when}`, `**Key assumptions:** ${m.assumptions.join('; ')}.`);
        if (m.avoid_when) lines.push(`**Not suitable when:** ${m.avoid_when}`);
        const pk = Object.entries(m.packages).filter(([, v]) => v?.length).map(([k, v]) => `${k === 'r' ? 'R' : k[0].toUpperCase() + k.slice(1)}: ${v!.join(', ')}`);
        if (pk.length) lines.push(`**Packages:** ${pk.join(' | ')}`);
        lines.push('**Readings:**', ...m.sections.map((s) => `- [${s.title}](${s.url}) (id: \`${s.id}\`)`), '');
      }
      if (related.length) {
        lines.push('## Related sections', ...related.map((h) => `- [${h.title}](${h.url}) (id: \`${h.id}\`)`), '');
      }
      const works = uniqueWorks(lib, [...methods.flatMap((m) => m.sections.map((s) => s.id)), ...related.map((h) => h.id)]);
      lines.push('## Sources', ...works.map((w) => `- ${formatWork(w, 'apa')}`));
      return markdown(lines.join('\n'), { methods, related, sources: works.map((w) => formatWork(w, 'apa')) });
    },
  );

  // --- get_code -------------------------------------------------------------
  server.registerTool(
    'get_code',
    {
      title: 'Get runnable R, Python, or Julia code',
      description:
        'Get runnable code from the library for a specific statistical, econometric, causal inference, or machine learning task, in R, Python, or Julia. Suited to requests for code that carries out a named estimator, test, or modeling step; it returns code with brief context, not an explanation of the method. Results can be restricted to one language or one work. Returns code blocks with the section they come from, the packages they use, a link, and a citation.',
      inputSchema: z.object({
        topic: z.string().min(2).describe('The task, e.g. "Callaway and Sant\'Anna group-time ATT", "rdrobust bandwidth", "WoE binning scorecard".'),
        language: Language.optional(),
        source: Source.optional(),
        limit: z.number().int().min(1).max(10).optional().describe('Number of sections to return code from (default 4).'),
      }),
      annotations: { title: 'Get runnable R, Python, or Julia code', ...READ_ONLY },
    },
    async ({ topic, language, source, limit }) => {
      await lib.ready();
      const { note, results } = lib.code(topic, { language, source, limit });
      if (!results.length) return fail(`No code found for "${topic}". Try a broader topic or another language.`);
      const lines: string[] = note ? [`> ${note}`, ''] : [];
      for (const r of results) {
        lines.push(`## ${r.title}`, `_${r.path}_ · [open section](${r.url}) · id: \`${r.id}\``);
        if (r.packages.length) lines.push(`Packages: ${r.packages.join(', ')}`);
        for (const b of r.blocks) lines.push('```' + b.language, b.code, '```');
        lines.push(`Source: ${r.cite_as}`, '');
      }
      return markdown(lines.join('\n'), { note, results });
    },
  );

  // --- cite -----------------------------------------------------------------
  server.registerTool(
    'cite',
    {
      title: 'Format references',
      description:
        'Format references for works in the library in APA, Chicago, MLA, Harvard, BibTeX, or RIS. Pass the ids of the sections you used to get a deduplicated reference list plus the section links, or pass source ids to cite whole works. With no ids, returns a reference for every work in the library.',
      inputSchema: z.object({
        ids: z.array(z.string()).optional().describe(`Section ids, or source ids: ${sourceIds.join(', ')}.`),
        style: z.enum(STYLES).optional().describe('Citation style (default apa).'),
      }),
      annotations: { title: 'Format references', ...READ_ONLY },
    },
    async ({ ids, style = 'apa' }) => {
      await lib.ready();
      const wanted = ids?.length ? ids : sourceIds;
      const unknown: string[] = [];
      const sections: { id: string; title: string; url: string; cite_key: string }[] = [];
      const keys: string[] = [];
      for (const raw of wanted) {
        const id = raw.replace(/@\d+$/, '');
        const rec = lib.byId.get(id);
        const src = lib.sources.get(id);
        if (rec) {
          sections.push({ id: rec.id, title: rec.title, url: rec.url, cite_key: rec.cite[0] });
          keys.push(...rec.cite.slice(0, 1));
        } else if (src) {
          keys.push(src.citation);
        } else unknown.push(raw);
      }
      const works = [...new Set(keys)].map((k) => lib.works.get(k)).filter((w): w is Work => Boolean(w));
      if (!works.length) return fail(`No library section or source matches: ${unknown.join(', ')}.`);
      const references = works.map((w) => ({ key: w.key, text: formatWork(w, style) }));
      const block = style === 'bibtex' || style === 'ris';
      const lines = [
        block ? '```' + (style === 'bibtex' ? 'bibtex' : '') : '',
        ...references.map((r) => (block ? r.text + '\n' : `- ${r.text}`)),
        block ? '```' : '',
      ].filter((l) => l !== '');
      if (sections.length) lines.push('', 'Sections cited:', ...sections.map((s) => `- [${s.title}](${s.url}) [${s.cite_key}]`));
      if (unknown.length) lines.push('', `Not found in the library: ${unknown.join(', ')}`);
      return markdown(lines.join('\n'), { style, references, sections, unknown });
    },
  );

  // --- list_sources ---------------------------------------------------------
  server.registerTool(
    'list_sources',
    {
      title: 'List the works in the library',
      description:
        'List the works in the library (textbooks, R packages, and research articles) with their topics, code languages, section counts, licenses, links, and how to cite each one. Suited to questions about what the library covers or which work to consult. Takes no parameters and returns one entry per work.',
      inputSchema: z.object({}),
      annotations: { title: 'List the works in the library', ...READ_ONLY },
    },
    async () => {
      const sources = lib.index.sources.map((s) => ({
        id: s.id,
        title: s.title,
        summary: s.summary,
        url: s.site,
        github: s.github,
        languages: s.languages,
        sections: s.sections,
        code_blocks: s.code_blocks,
        text_access: s.text_access,
        license: s.license,
        cite_as: lib.sourceCitation(s),
      }));
      const lines = sources.map((s) =>
        `## ${s.title}\n${s.summary}\n- Code: ${s.languages.join(', ') || 'none'} · ${s.sections} sections · ${s.code_blocks} code blocks\n- Read: ${s.url}\n- ${s.text_access === 'full' ? 'Full text available through fetch' : 'Excerpts and code through fetch; full text on the website'}\n- Cite: ${s.cite_as}`,
      );
      return markdown(lines.join('\n\n'), { sources });
    },
  );

  // --- prompts --------------------------------------------------------------
  server.registerPrompt(
    'plan_analysis',
    {
      title: 'Plan an analysis',
      description: 'Turn a research question into a design, assumptions to check, runnable code, and a reference list.',
      argsSchema: z.object({
        question: z.string().describe('Your research question.'),
        data: z.string().optional().describe('What data you have: units, time span, how treatment was assigned, outcome.'),
        language: z.string().optional().describe('R or Python.'),
      }),
    },
    ({ question, data, language }) => userPrompt(
      `I need to plan an empirical analysis.\n\nResearch question: ${question}\nData: ${data || 'not described yet'}\nLanguage: ${language || 'R or Python'}\n\n` +
      `Use the research methods library: call choose_method with my question and data, fetch the most relevant sections to check identifying assumptions and diagnostics, and call get_code for ${language || 'R or Python'} code.\n\n` +
      'Then give me: the recommended design and why it fits, the key assumptions and how to test them, step-by-step code, robustness checks, and a reference list from the cite tool for the sections you relied on.',
    ),
  );

  server.registerPrompt(
    'write_methods_section',
    {
      title: 'Draft a methods section',
      description: 'Draft the methods section of a paper, grounded in the library and with references.',
      argsSchema: z.object({
        analysis: z.string().describe('What you did: design, estimator, data, and robustness checks.'),
        style: z.string().optional().describe('Citation style: apa, chicago, mla, harvard, or bibtex.'),
      }),
    },
    ({ analysis, style }) => userPrompt(
      `Draft the methods section of a paper for this analysis:\n\n${analysis}\n\n` +
      `Use the research methods library (search, fetch) to describe each method accurately and state its assumptions. Build the reference list with the cite tool in ${style || 'apa'} style from the sections you used, and flag any claim you could not check against the library.`,
    ),
  );

  server.registerPrompt(
    'explain_method',
    {
      title: 'Explain a method',
      description: 'Explain a method with its assumptions, diagnostics, pitfalls, and a worked example.',
      argsSchema: z.object({
        method: z.string().describe('The method, e.g. "synthetic control" or "double machine learning".'),
        language: z.string().optional().describe('R or Python for the example.'),
      }),
    },
    ({ method, language }) => userPrompt(
      `Explain ${method} for an applied researcher: the estimand, the identifying assumptions, how to diagnose violations, common mistakes, and a minimal worked example in ${language || 'R or Python'}.\n\n` +
      'Ground the explanation in the research methods library (search, fetch, get_code) and end with a reference list from the cite tool.',
    ),
  );

  server.registerPrompt(
    'explore_alternatives',
    {
      title: 'Explore alternatives',
      description: 'Brainstorm diverse, unconventional research ideas with random cues from Recoding-Decoding (Luo, King, Puett, and Smith 2026), then ground each in a design.',
      argsSchema: z.object({
        topic: z.string().describe('The topic, question, or dataset to explore.'),
        looking_for: z.string().optional().describe('What to brainstorm: research questions, study designs, cases, survey questions, robustness checks, and so on.'),
        count: z.string().optional().describe(`How many ideas, ${MIN_IDEAS} to ${MAX_IDEAS} (default ${DEFAULT_IDEAS}).`),
      }),
    },
    ({ topic, looking_for, count }) => userPrompt(exploreAlternativesText(topic, looking_for, drawCues(ideaCount(count)))),
  );

  // --- resources ------------------------------------------------------------
  server.registerResource(
    'sources',
    'rml://sources',
    { title: 'Library catalog', description: 'Every book and package in the library, with links and citations.', mimeType: 'application/json' },
    (uri) => ({
      contents: [{
        uri: uri.href,
        mimeType: 'application/json',
        text: JSON.stringify(lib.index.sources.map((s) => ({ ...s, cite_as: lib.sourceCitation(s) })), null, 2),
      }],
    }),
  );
  for (const s of lib.index.sources) {
    server.registerResource(
      `toc-${s.id}`,
      `rml://sources/${s.id}`,
      { title: `${s.title}: contents`, description: `Chapter and section outline of ${s.title}, with section ids.`, mimeType: 'text/markdown' },
      async (uri) => {
        await lib.ready();
        return { contents: [{ uri: uri.href, mimeType: 'text/markdown', text: tableOfContents(lib, s.id) }] };
      },
    );
  }

  return server;
}

function userPrompt(text: string) {
  return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] };
}

function uniqueWorks(lib: Library, ids: string[]): Work[] {
  const keys = new Set<string>();
  for (const id of ids) {
    const rec = lib.byId.get(id);
    if (rec) keys.add(rec.cite[0]);
  }
  return [...keys].map((k) => lib.works.get(k)).filter((w): w is Work => Boolean(w));
}

function tableOfContents(lib: Library, source: string): string {
  const s = lib.sources.get(source)!;
  const lines = [`# ${s.title}`, '', s.summary, '', `Cite as: ${lib.sourceCitation(s)}`, ''];
  for (const r of lib.byId.values()) {
    if (r.source !== source || r.level > 2) continue;
    lines.push(`${r.level === 1 ? '- ' : '  - '}${r.title} (\`${r.id}\`)`);
  }
  return lines.join('\n');
}
