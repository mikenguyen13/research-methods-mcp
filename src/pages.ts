// HTML pages served next to the MCP endpoint: install instructions, privacy, terms.
// Directory listings (Anthropic, OpenAI) require public privacy and terms URLs.

import pkg from '../package.json' with { type: 'json' };
import type { Library } from './library.ts';
import type { DayCounts } from './usage.ts';
import { HOMEPAGE, PUBLIC_ORIGIN, SERVER_DESCRIPTION, SERVER_NAME, SERVER_TITLE } from './server.ts';

/** Local (npx) installation is offered only once the package is on npm; see package.json config. */
export const NPM_PUBLISHED: boolean = pkg.config.npmPublished;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Page-view analytics for the HTML pages (not the MCP endpoint); both are off unless configured. */
export interface WebAnalytics {
  /** Vercel Web Analytics: cookieless; enable it in the Vercel project first. */
  vercel?: boolean;
  /** Google Analytics 4 measurement ID (G-XXXXXXX). Sets cookies. */
  googleId?: string;
}

let analytics: WebAnalytics = {};

export function configureWebAnalytics(a: WebAnalytics): void {
  const googleId = a.googleId && /^G-[A-Z0-9]{4,20}$/.test(a.googleId) ? a.googleId : undefined;
  analytics = { vercel: !!a.vercel, googleId };
}

function analyticsHead(): string {
  const parts: string[] = [];
  if (analytics.vercel) {
    parts.push(`<script>window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)}</script><script defer src="/_vercel/insights/script.js"></script>`);
  }
  if (analytics.googleId) {
    const id = analytics.googleId;
    parts.push(`<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${id}')</script>`);
  }
  return parts.join('\n');
}

const STYLE = `
:root{--bg:#f6f7f9;--fg:#18202c;--muted:#586274;--card:#fff;--line:#dde1e8;--accent:#2b5a8f;--code:#eef1f5;--brand:#22385c}
@media (prefers-color-scheme:dark){:root{--bg:#0f141c;--fg:#e4e9f1;--muted:#9aa6b8;--card:#161d28;--line:#2a3443;--accent:#8db8e8;--code:#1b2431;--brand:#c9d7ec}}
.brand{display:flex;align-items:center;gap:14px;margin:0 0 8px}.brand img{width:48px;height:48px;flex:none}.brand h1{margin:0;color:var(--brand)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:880px;margin:0 auto;padding:40px 16px 64px}h1{font-size:2rem;line-height:1.2;margin:0 0 8px}
h2{font-size:1.25rem;margin:40px 0 12px}p.lede{color:var(--muted);font-size:1.1rem;margin:0 0 24px}
a{color:var(--accent)}code,pre{font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
pre{background:var(--code);border:1px solid var(--line);border-radius:8px;padding:12px 14px;overflow-x:auto;margin:8px 0 0}
code{background:var(--code);padding:1px 5px;border-radius:4px}pre code{background:none;padding:0}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.card h3{margin:0 0 4px;font-size:1rem}.card p{margin:0;color:var(--muted);font-size:.93rem}
.endpoint{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.endpoint pre{flex:1;margin:0;min-width:0}
button{font:inherit;font-size:.9rem;border:1px solid var(--line);background:var(--card);color:var(--fg);border-radius:6px;padding:6px 12px;cursor:pointer}
.badges{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.badges a{display:inline-block;border:1px solid var(--line);background:var(--card);border-radius:6px;padding:6px 12px;text-decoration:none;font-size:.93rem}
dl{margin:0}dt{font-weight:600;margin-top:14px}dd{margin:4px 0 0}footer{margin-top:48px;color:var(--muted);font-size:.9rem}
`;

function page(title: string, body: string, path = '/', track = true): string {
  const url = `${PUBLIC_ORIGIN}${path}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(SERVER_DESCRIPTION)}">
<link rel="canonical" href="${esc(url)}">
<link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"><link rel="icon" type="image/svg+xml" href="/icon.svg">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest"><meta name="theme-color" content="#22385c">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(SERVER_TITLE)}"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(SERVER_DESCRIPTION)}"><meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${PUBLIC_ORIGIN}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(SERVER_TITLE)}: study designs, assumptions, R and Python code, and citations for AI assistants">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(SERVER_DESCRIPTION)}"><meta name="twitter:image" content="${PUBLIC_ORIGIN}/og.png">
<style>${STYLE}</style>${track ? analyticsHead() : ''}</head><body><main>${body}
<footer><a href="/">Home</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="${HOMEPAGE}">Source on GitHub</a> · <a href="${HOMEPAGE}/issues">Support</a></footer>
</main></body></html>`;
}

/** A URL as a shell argument: quoted once it has a query, since zsh (the macOS default) globs `?`. */
const shellArg = (url: string) => (url.includes("?") ? `"${url}"` : url);

/** One-click install links. The https redirect forms also work inside GitHub READMEs. */
export function installLinks(endpoint: string) {
  const name = 'research-methods';
  const cursorConfig = btoa(JSON.stringify({ url: endpoint }));
  return {
    cursor: `https://cursor.com/en/install-mcp?name=${name}&config=${encodeURIComponent(cursorConfig)}`,
    vscode: `https://insiders.vscode.dev/redirect/mcp/install?name=${name}&config=${encodeURIComponent(JSON.stringify({ type: 'http', url: endpoint }))}`,
    claudeCode: `claude mcp add --transport http ${name} ${shellArg(endpoint)}`,
    json: JSON.stringify({ mcpServers: { [name]: { url: endpoint } } }, null, 2),
    stdio: JSON.stringify({ mcpServers: { [name]: { command: 'npx', args: ['-y', SERVER_NAME] } } }, null, 2),
  };
}

/**
 * How to add the server in each assistant, one entry per client, for the landing page,
 * the README install block, and llms.txt. `steps` marks code with backticks; `config`
 * is a block of code to paste. Menu names change often, so steps name the setting and
 * not every click.
 */
export interface ClientSetup {
  name: string;
  steps: string;
  config?: string;
}

export function clientSetups(endpoint: string): ClientSetup[] {
  const l = installLinks(endpoint);
  return [
    { name: 'Claude (web, desktop, and mobile)', steps: 'Settings → Connectors → Add custom connector; paste the endpoint.' },
    {
      name: 'ChatGPT (web; Plus, Pro, Business, Enterprise, and Edu)',
      steps: 'Settings → Apps (or Connectors) → Advanced: turn on developer mode, then create a connector of type MCP server with the endpoint and no authentication. In a chat, turn it on from the + menu.',
    },
    {
      name: 'Gemini (gemini.google.com)',
      steps: 'Settings → Connectors → Custom (on the web, where your account offers custom connectors); paste the endpoint.',
    },
    { name: 'Mistral Le Chat', steps: 'Connectors → Add connector → Custom MCP connector; enter a name and the endpoint, with no authentication.' },
    { name: 'Perplexity (Pro, Max, and Enterprise)', steps: 'Settings → Connectors → Custom connector → Remote; enter a name and the endpoint, with no authentication.' },
    { name: 'Microsoft Copilot Studio', steps: 'In an agent: Tools → Add a tool → New tool → Model Context Protocol; enter the endpoint, with no authentication.' },
    { name: 'GitHub Copilot in Visual Studio Code', steps: 'Use the Install in VS Code button, or run MCP: Add Server from the command palette and choose HTTP.' },
    { name: 'Cursor', steps: 'Use the Add to Cursor button.' },
    { name: 'Claude Code', steps: `\`${l.claudeCode}\`` },
    { name: 'Gemini CLI', steps: `\`gemini mcp add --transport http research-methods ${shellArg(endpoint)}\`` },
    { name: 'OpenAI Codex (CLI and IDE extension)', steps: `\`codex mcp add research-methods --url ${shellArg(endpoint)}\`` },
    {
      name: 'Windsurf',
      steps: 'Add to `~/.codeium/windsurf/mcp_config.json` (Windsurf uses `serverUrl`), then refresh the MCP list:',
      config: JSON.stringify({ mcpServers: { 'research-methods': { serverUrl: endpoint } } }, null, 2),
    },
    {
      name: 'Zed',
      steps: 'Add to `settings.json`:',
      config: JSON.stringify({ context_servers: { 'research-methods': { url: endpoint } } }, null, 2),
    },
    {
      name: 'Amazon Bedrock AgentCore',
      steps: 'Add the endpoint as an MCP server target of an AgentCore Gateway, with no outbound authorization:',
      config: `agentcore add gateway-target --name research-methods --type mcp-server --endpoint ${shellArg(endpoint)} --gateway <gateway>\nagentcore deploy`,
    },
    {
      name: 'Cline, JetBrains AI Assistant, LM Studio, and most other MCP clients',
      steps: "Add the following to the client's MCP configuration:",
      config: l.json,
    },
  ];
}

/** A setup entry on one line, for Markdown tables and llms.txt: JSON collapsed, commands as separate code spans. */
export function setupInline(c: ClientSetup): string {
  if (!c.config) return c.steps;
  const config = c.config.startsWith('{')
    ? `\`${c.config.replace(/\s*\n\s*/g, ' ')}\``
    : c.config.split('\n').map((line) => `\`${line}\``).join(', then ');
  return `${c.steps} ${config}`;
}

/** `code` spans in a setup step as HTML. */
const stepHtml = (s: string) => esc(s).replace(/`([^`]+)`/g, (_, c) => (c.length > 60 ? `<pre><code>${c}</code></pre>` : `<code>${c}</code>`));

export function landingPage(lib: Library, origin: string, src?: string): string {
  // A source label (book sites link here with ?src=book-<id>) carries into every
  // address on the page, so a reader's connection is counted for the link they followed.
  const endpoint = `${origin}/mcp${src ? `?src=${encodeURIComponent(src)}` : ''}`;
  const links = installLinks(endpoint);
  const sources = lib.index.sources
    .map((s) => `<div class="card"><h3><a href="${esc(s.site)}">${esc(s.title)}</a></h3><p>${esc(s.summary)}</p><p>${s.languages.map((l) => (l === 'r' ? 'R' : l[0].toUpperCase() + l.slice(1))).join(', ')} · ${s.sections.toLocaleString('en-US')} sections</p></div>`)
    .join('');
  const total = lib.sectionCount.toLocaleString('en-US');
  return page(SERVER_TITLE, `
<div class="brand"><img src="/icon.svg" alt="" width="48" height="48"><h1>${SERVER_TITLE}</h1></div>
<p class="lede">A Model Context Protocol server that grounds AI assistants in ${total} sections of methodological texts on causal inference, econometrics, experimental design, marketing research, credit scoring, and artificial intelligence. Responses include study design recommendations, the assumptions to verify, runnable R and Python code, and a citation for every source. Access is free and requires no account or API key.</p>
<div class="endpoint"><pre><code id="ep">${esc(endpoint)}</code></pre><button onclick="navigator.clipboard.writeText(document.getElementById('ep').textContent)">Copy URL</button></div>
<div class="badges"><a href="${esc(links.cursor)}">Add to Cursor</a><a href="${esc(links.vscode)}">Install in VS Code</a></div>

<h2 id="setup">Installation</h2>
<p>The endpoint works in any assistant that can add a remote MCP server. Where a step says "the endpoint", paste the address above.</p>
<dl>
${clientSetups(endpoint)
  .map((c) => `<dt>${esc(c.name)}</dt><dd>${stepHtml(c.steps)}${c.config ? `<pre><code>${esc(c.config)}</code></pre>` : ''}</dd>`)
  .join('\n')}
${NPM_PUBLISHED ? `<dt>Local installation (requires Node.js 20 or later)</dt><dd><pre><code>${esc(links.stdio)}</code></pre></dd>` : ''}
</dl>

<h2>Example queries</h2>
<div class="grid">
<div class="card"><h3>Study design</h3><p>"States raised the minimum wage in different years. How do I estimate the effect on teen employment?"</p></div>
<div class="card"><h3>Implementation</h3><p>"Give me Python code for a regression discontinuity with a data-driven bandwidth."</p></div>
<div class="card"><h3>Identifying assumptions</h3><p>"What could break my synthetic control estimate, and how do I test for it?"</p></div>
<div class="card"><h3>Citation</h3><p>"Write my methods section and give me BibTeX for the sources."</p></div>
</div>

<h2>Tools</h2>
<dl>
<dt><code>choose_method</code></dt><dd>Matches a research question to methods, with assumptions, R and Python packages, and readings.</dd>
<dt><code>search</code> and <code>fetch</code></dt><dd>Find and read sections, with code and links. Compatible with ChatGPT deep research.</dd>
<dt><code>get_code</code></dt><dd>Runnable R, Python, or Julia code for a task.</dd>
<dt><code>cite</code></dt><dd>References in APA, Chicago, MLA, Harvard, BibTeX, or RIS for the sections consulted.</dd>
<dt><code>list_sources</code></dt><dd>The works in the library: textbooks, R packages, and research articles.</dd>
<dt><code>audit_inference</code></dt><dd>A checklist for seven kinds of inferential error: measurement, data-generating process, causality, sample size and variance, missing data, outliers, and data visualization.</dd>
<dt><code>check_statistics</code></dt><dd>Checks computed from reported numbers: p-values, GRIM, power, attenuation, sensitivity to confounding, and missing-data bounds.</dd>
<dt><code>check_data</code></dt><dd>Screens one variable for missing data, outliers, and distributional problems.</dd>
<dt><code>check_chart</code></dt><dd>Checks a Vega-Lite chart for misleading design.</dd>
</dl>

<h2>Prompts</h2>
<dl>
<dt><code>plan_analysis</code>, <code>write_methods_section</code>, <code>explain_method</code></dt><dd>Plan an analysis, draft a methods section, or explain a method, grounded in the library and with references.</dd>
<dt><code>explore_alternatives</code></dt><dd>Brainstorm research questions, designs, or cases away from the conventional answer, with random cues from Recoding-Decoding (<a href="https://gking.harvard.edu/quest/">Luo, King, Puett, and Smith 2026</a>), then ground each idea in a design.</dd>
</dl>

<h2>Sources</h2>
<div class="grid">${sources}</div>
`);
}

export function privacyPage(usageCounts = false): string {
  const web: string[] = [];
  if (analytics.vercel) {
    web.push('Vercel Web Analytics, which counts page views without cookies and without storing IP addresses');
  }
  if (analytics.googleId) {
    web.push('Google Analytics, which sets cookies and processes page-view data under <a href="https://policies.google.com/privacy">Google\'s privacy policy</a>');
  }
  const websiteAnalytics = web.length
    ? `<h2>Website analytics</h2>
<p>Visits to this website's pages (not the MCP endpoint) are measured with ${web.join(', and with ')}. Tool calls made by AI assistants are not sent to these services.</p>`
    : '';
  return page(`Privacy · ${SERVER_TITLE}`, `
<h1>Privacy policy</h1>
<p class="lede">In brief: the service has no user accounts, does not track individuals, and stores no information about its users.</p>
<h2>What the service receives</h2>
<p>When an AI assistant calls a tool, the service receives the tool's arguments: a search query, a section identifier, a topic, a citation style, or, for the checking tools, summary statistics, the values of one variable, or a chart specification. These are used to look up an answer in a read-only index of published works or to compute a result, which is returned. Do not send names, identifiers, or confidential records to the checking tools.</p>
<h2>What the service stores</h2>
<p>Tool arguments are processed in memory and are not written to a database or log by this service. There are no user accounts or advertising.</p>
${usageCounts ? `<p>The service keeps anonymous daily totals: how many times each tool and prompt was called, and the name each AI assistant application reports for itself when it connects (for example, <code>claude-ai</code> or <code>cursor</code>). When the connection address includes a source label chosen by this service for the place the address was published (for example, <code>?src=glama</code> for the Glama directory), the totals also count connections and tool calls per label; labels outside a fixed list are counted as "other". For about one request in a hundred, chosen at random, the totals also count the type of request, the protocol version, and whether the application's user agent is Claude's. These totals contain no tool arguments, IP addresses, or identifiers of people or sessions, and are deleted after about 13 months.</p>` : ''}
${websiteAnalytics}
<h2>Hosting provider</h2>
<p>The hosting provider may keep standard request logs (such as IP address, time, and requested path) for security and operations, under its own privacy policy.</p>
<h2>AI assistant providers</h2>
<p>Conversations remain with the AI assistant in use (for example, Claude or ChatGPT) and are governed by that provider's privacy policy. The service never receives the conversation, only the tool arguments the assistant sends.</p>
<h2>Children</h2>
<p>The service collects no personal information from anyone, including children.</p>
<h2>Contact</h2>
<p>Questions about this policy may be raised by <a href="${HOMEPAGE}/issues">opening an issue on GitHub</a>.</p>
`, '/privacy');
}

/** Private usage report (/stats): totals over the period, then one row per day. */
export function statsPage(days: DayCounts[]): string {
  const totals: Record<string, number> = {};
  for (const d of days) for (const [k, v] of Object.entries(d.counts)) totals[k] = (totals[k] ?? 0) + v;
  const group = (prefix: string) =>
    Object.entries(totals)
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => [k.slice(prefix.length), v] as const)
      .sort((a, b) => b[1] - a[1]);
  const table = (head: string, rows: (readonly [string, number])[]) =>
    rows.length
      ? `<table><thead><tr><th>${head}</th><th>Count</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table>`
      : '<p>None yet.</p>';
  const n = (d: DayCounts, k: string) => (d.counts[k] ?? 0).toLocaleString('en-US');
  const daily = days
    .map((d) => `<tr><td>${d.date}</td><td>${n(d, 'connect')}</td><td>${n(d, 'calls')}</td></tr>`)
    .join('');
  const range = days.length ? `${days[days.length - 1].date} to ${days[0].date} (UTC)` : '';
  return page(`Usage · ${SERVER_TITLE}`, `
<style>table{border-collapse:collapse;width:100%;margin:8px 0}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line)}td:last-child,th:last-child{text-align:right}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}.cards .card b{display:block;font-size:1.6rem}</style>
<h1>Usage</h1>
<p class="lede">${range}. Connections are MCP sessions started by a client; one person can start many.</p>
<div class="cards">
<div class="card"><b>${(totals.connect ?? 0).toLocaleString('en-US')}</b>connections</div>
<div class="card"><b>${(totals.calls ?? 0).toLocaleString('en-US')}</b>tool calls</div>
<div class="card"><b>${group('client:').length}</b>client applications</div>
</div>
<h2>Tool calls</h2>${table('Tool', group('tool:'))}
<h2>Clients</h2>${table('Client', group('client:'))}
<h2>Prompts</h2>${table('Prompt', group('prompt:'))}
<h2>By day</h2><table><thead><tr><th>Date</th><th>Connections</th><th>Tool calls</th></tr></thead><tbody>${daily}</tbody></table>
`, '/stats', false);
}

export function termsPage(): string {
  return page(`Terms · ${SERVER_TITLE}`, `
<h1>Terms of use</h1>
<p>The ${SERVER_TITLE} is a free, read-only service that returns excerpts, code, and citations from books and software written by Mike Nguyen.</p>
<h2>Content and licenses</h2>
<p>Each work retains its own license, listed by the <code>list_sources</code> tool and on each work's website. Works under open licenses are served in full; for the others, only short excerpts and code are served, and the full text remains on the work's website. Users are asked to cite the works they draw on; the <code>cite</code> tool formats the references.</p>
<h2>No warranty</h2>
<p>The service and its content are provided as is, without warranty of any kind. Statistical guidance is provided for educational purposes; users should verify results and assumptions against their own data before relying on them.</p>
<h2>Acceptable use</h2>
<p>The service must not be overloaded or used to reproduce the works wholesale. Access may be rate limited or changed at any time.</p>
<h2>Contact</h2>
<p>Questions may be raised by <a href="${HOMEPAGE}/issues">opening an issue on GitHub</a>.</p>
`, '/terms');
}
