<p align="center"><img src="assets/icon.png" width="96" alt=""></p>

<h1 align="center">Research Methods Library</h1>

<p align="center">
A Model Context Protocol server that grounds AI assistants in methodological texts: study design recommendations, identifying assumptions, runnable R and Python code, and a citation for every source.
</p>

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
<img src="https://img.shields.io/badge/MCP-streamable%20HTTP-5b3fd1" alt="MCP: streamable HTTP">
<a href="https://mcptry.com/servers/io.github.mikenguyen13/research-methods-mcp"><img src="https://mcptry.com/badge/io.github.mikenguyen13/research-methods-mcp" alt="mcptry: live status and score"></a>
</p>

The Research Methods Library is a [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server. Given a research question, it recommends candidate designs, states their identifying assumptions, returns runnable R and Python code, and supplies a formatted citation for every source consulted. Its index contains approximately 20,000 sections from 9 books, 2 R packages, and the author's research articles (listed under [Sources](#sources)) covering causal inference, econometrics, experimental design, meta-analysis, marketing research, credit scoring, machine learning, and artificial intelligence.

The server works with Claude, ChatGPT, Gemini, Mistral Le Chat, Perplexity, Microsoft Copilot Studio, GitHub Copilot, Cursor, Windsurf, Zed, Claude Code, Gemini CLI, OpenAI Codex, Amazon Bedrock AgentCore, and any other client that can add a remote MCP server. Access is free and requires no account or API key.

## Installation

<!-- install:start -->
**Endpoint:** `https://research-methods-mcp.vercel.app/mcp`. Access is free and requires no account or API key.

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=research-methods&config=eyJ1cmwiOiJodHRwczovL3Jlc2VhcmNoLW1ldGhvZHMtbWNwLnZlcmNlbC5hcHAvbWNwIn0%3D)
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_server-0098FF?logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=research-methods&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fresearch-methods-mcp.vercel.app%2Fmcp%22%7D)

| Client | Configuration |
| --- | --- |
| Claude (web, desktop, and mobile) | Settings → Connectors → Add custom connector; paste the endpoint. |
| ChatGPT (web; Plus, Pro, Business, Enterprise, and Edu) | Settings → Apps (or Connectors) → Advanced: turn on developer mode, then create a connector of type MCP server with the endpoint and no authentication. In a chat, turn it on from the + menu. |
| Gemini (gemini.google.com) | Settings → Connectors → Custom (on the web, where your account offers custom connectors); paste the endpoint. |
| Mistral Le Chat | Connectors → Add connector → Custom MCP connector; enter a name and the endpoint, with no authentication. |
| Perplexity (Pro, Max, and Enterprise) | Settings → Connectors → Custom connector → Remote; enter a name and the endpoint, with no authentication. |
| Microsoft Copilot Studio | In an agent: Tools → Add a tool → New tool → Model Context Protocol; enter the endpoint, with no authentication. |
| GitHub Copilot in Visual Studio Code | Use the Install in VS Code button, or run MCP: Add Server from the command palette and choose HTTP. |
| Cursor | Use the Add to Cursor button. |
| Claude Code | `claude mcp add --transport http research-methods https://research-methods-mcp.vercel.app/mcp` |
| Gemini CLI | `gemini mcp add --transport http research-methods https://research-methods-mcp.vercel.app/mcp` |
| OpenAI Codex (CLI and IDE extension) | `codex mcp add research-methods --url https://research-methods-mcp.vercel.app/mcp` |
| Windsurf | Add to `~/.codeium/windsurf/mcp_config.json` (Windsurf uses `serverUrl`), then refresh the MCP list: `{ "mcpServers": { "research-methods": { "serverUrl": "https://research-methods-mcp.vercel.app/mcp" } } }` |
| Zed | Add to `settings.json`: `{ "context_servers": { "research-methods": { "url": "https://research-methods-mcp.vercel.app/mcp" } } }` |
| Amazon Bedrock AgentCore | Add the endpoint as an MCP server target of an AgentCore Gateway, with no outbound authorization: `agentcore add gateway-target --name research-methods --type mcp-server --endpoint https://research-methods-mcp.vercel.app/mcp --gateway <gateway>`, then `agentcore deploy` |
| Cline, JetBrains AI Assistant, LM Studio, and most other MCP clients | Add the following to the client's MCP configuration: `{ "mcpServers": { "research-methods": { "url": "https://research-methods-mcp.vercel.app/mcp" } } }` |
<!-- install:end -->

## Example queries

> States raised the minimum wage in different years. How do I estimate the effect on teen employment?

For this query the assistant calls `choose_method`, which returns staggered difference-in-differences together with its scope conditions, the reason a conventional two-way fixed-effects regression can be biased when treatment effects are heterogeneous, the assumptions to verify, implementations in R (`did`, `fixest`, `didimputation`, `HonestDiD`) and Python (`csdid`, `pyfixest`, `differences`), and the relevant readings.

![The query above answered in Claude through the connector, followed by a request for BibTeX references](docs/demo/research-methods-library-demo.gif)

> Give me Python code for a probability-of-default model with gradient boosting.

> Only California passed the law and I have 30 years of state data. What can I do?

> Write the methods section for my regression discontinuity and give me BibTeX for the sources.

Each response links to the specific section consulted and carries the citation of the work from which it is drawn.

## Tools

| Tool | What it does |
| --- | --- |
| `choose_method` | Matches a research question to methods, with when to use each, key assumptions, R and Python packages, and readings. 66 curated methods. |
| `search` | Finds sections across all works, with links, snippets, code languages, and a citation. Compatible with ChatGPT deep research. |
| `fetch` | Reads a section in full, with its code, link, and citation. Compatible with ChatGPT deep research. |
| `get_code` | Runnable R, Python, or Julia code for a task, with the packages it uses. |
| `cite` | References in APA, Chicago, MLA, Harvard, BibTeX, or RIS for the sections consulted, deduplicated by work. |
| `list_sources` | The works in the library (textbooks, R packages, and research articles), with topics, languages, licenses, and links. |
| `audit_inference` | Checklist for seven kinds of inferential error, with diagnostics, remedies, packages, and readings for each. |
| `check_statistics` | Checks computed from reported numbers: p-value recomputation, GRIM, power and Type S/M error, sample size, attenuation, E-value, robustness value, and worst-case bounds for missing outcomes. |
| `check_data` | Screens one numeric variable for missing data, outliers, skewness, overdispersion, excess zeros, ceiling and floor effects, and heaping. |
| `check_chart` | Checks a chart, given as a Vega-Lite specification, for truncated, inverted, or dual axes and other misleading design. |

Prompts (slash commands in clients that support them): `plan_analysis`, `write_methods_section`, `explain_method`, `audit_study` (see [Auditing a study](#auditing-a-study)), `explore_alternatives` (see [Exploring alternatives](#exploring-alternatives)). Resources: the library catalog and a table of contents for each work.

All tools are read-only. The server makes no calls to language models and stores no information about its users, only anonymous daily totals of tool calls and client applications; see the [privacy policy](https://research-methods-mcp.vercel.app/privacy).

## Auditing a study

`audit_inference` and the `audit_study` prompt review a study for seven kinds of inferential error. The calculators run on the server; the packages listed for each kind cover what needs the full data.

| Kind of error | Checks run by the server |
| --- | --- |
| Measurement | Correction for attenuation; ceiling, floor, and heaping screens |
| Data-generating process | Skewness, overdispersion, and excess-zero screens |
| Causality | Robustness value (Cinelli and Hazlett 2020) and E-value (VanderWeele and Ding 2017); `choose_method` for a design |
| Sample size and variance | Sample size and minimum detectable effect with clustering; power, Type S, and Type M error (Gelman and Carlin 2014); p-value recomputation; GRIM (Brown and Heathers 2017) |
| Missing data | Missing share; worst-case bounds (Horowitz and Manski 2000) |
| Outliers | Median-based and interquartile-range flags, with the effect on the mean |
| Data visualization | Rules for misleading axes, scales, and missing uncertainty |

Values passed to `check_data` are processed in memory and not stored. Identifying or confidential records should be analyzed locally instead.

## Exploring alternatives

Asked for research ideas, a language model tends to return the conventional answer, repeats itself when asked for more, and gives the same suggestions to everyone who asks a similar question. Luo, King, Puett, and Smith (2026) show that Recoding-Decoding, which inserts a random priming phrase ("**Related to FOOD:**") and a random diverting word stem ("Pas") as the model writes, yields two to three times more sustained diversity and creativity than standard decoding.

The `explore_alternatives` prompt adapts this method to any MCP client. For each idea it requests, the server draws a random priming noun and diverting stem. The assistant writes one idea per cue, then calls `choose_method` to name a design, its identifying assumption, and a package for each idea that implies an empirical study, and ends with references. Each request draws new cues. Because the cues are given once per idea rather than inserted sentence by sentence in a completion loop, the prompt approximates the algorithm rather than implementing it.

The authors distribute two Claude Code skills built on the method: [/quest](https://gking.harvard.edu/quest/), which runs the full algorithm for open-ended searches such as research topics, cases, and survey questions, and [/rethink](https://gking.harvard.edu/rethink/) (King and Luo 2026), which generates and scores alternatives to a draft paper, plan, or design. Both are installed from their pages under the authors' noncommercial licenses and are not part of this server.

## Sources

<!-- sources:start -->
| Work | Code | Sections | Served | License |
| --- | --- | ---: | --- | --- |
| [A Guide on Data Analysis](https://mikenguyen13.github.io/data_analysis/) | Python, R | 1,897 | Full text | CC BY-NC-SA 4.0 |
| [causalverse: The All-in-One Causal Inference Toolkit](https://mikenguyen13.github.io/causalverse/) | R | 1,186 | Full text and function reference | GPL-3.0 |
| [regsensitivity: Regression Sensitivity Analysis for Omitted Variable Bias](https://mikenguyen13.github.io/regsensitivity/) | R | 113 | Full text and function reference | MIT |
| [Credit Scoring: Theory, Methods, and Practice](https://mikenguyen13.github.io/credit_score/) | Python | 2,659 | Full text | CC BY 4.0 text, MIT code |
| [Marketing Research: A Technical and Academic Treatment](https://mikenguyen13.github.io/marketing_research/) | Python, R | 2,190 | Excerpts and code; full text on the website | All rights reserved text, MIT code |
| [AI in Action: A Reference for Artificial Intelligence](https://mikenguyen13.github.io/ai_in_action/) | Julia, Python | 6,312 | Excerpts and code; full text on the website | All rights reserved |
| [Advanced Data Analysis](https://advanced-data-analysis.netlify.app/) | Python, R | 1,835 | Full text | CC BY 4.0 |
| [Applying Tidy Finance with Python to Vietnam](https://mikenguyen13.github.io/tidy_finance_vn/) | Python | 1,436 | Excerpts and code; full text on the website | All rights reserved |
| [Tài Chính Ứng Dụng với Python](https://mikenguyen13.github.io/tidy_finance_vn_vi/) | Python | 1,310 | Excerpts and code; full text on the website | All rights reserved |
| [Social Science Theory: A Field Guide to the Theories, Effects, and Frameworks Behind Research and Business](https://mikenguyen13.github.io/social-theory/) | R | 1,126 | Full text | CC BY 4.0 text, MIT code |
| [Meta-Analysis: A Practical and Modern Guide with R](https://mikenguyen13.github.io/meta_analysis/) | R | 438 | Full text | CC BY-NC-SA 4.0 |
| [Research Articles and Publications](https://orcid.org/0000-0002-3432-8595) | — | 7 | Abstracts, DOIs, and citations | Publishers' terms |

Sections of *A Guide on Data Analysis* that appear in the Springer print volumes are cited as their published chapter, then the volume. For example, a section on causal inference is cited as Nguyen, M. (2025). Causal inference. In *Experimental design* (Vol. 4, pp. 7–48). Springer Cham. https://doi.org/10.1007/978-3-032-01839-7_2, in Nguyen, M. (2025). *Experimental design* (Vol. 4). Springer Cham. https://doi.org/10.1007/978-3-032-01839-7
<!-- sources:end -->

## Method

The source files of each work (`.Rmd`, `.qmd`, `.Rd`) are parsed into a single index of sections, code blocks, and citations. During index construction every link is verified against the published website: a section whose anchor is absent links to its chapter page, and unpublished pages are excluded. Queries are answered from the in-memory index; no database or language model is involved.

## Self-hosting

```bash
docker build -t research-methods-mcp .
docker run -p 8080:8080 research-methods-mcp     # http://localhost:8080/mcp
```

Or with Node.js: `npm ci && npm run build && npm start` (listens on `127.0.0.1:8787`; set `HOST` and `PORT` to change). The same handler runs on Vercel through `api/index.mjs` and `vercel.json` (the hosted endpoint) and on Deno Deploy through `src/deno.ts`.

### Usage analytics

Usage analytics are off by default. They are controlled by these environment variables:

| Variable | Effect |
| --- | --- |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`, `KV_REST_API_TOKEN`, as set by Vercel's Upstash integration) | Counts, per UTC day, connections by client application (the name the client reports, such as `claude-ai` or `cursor`), calls to each tool, and prompt and resource requests, in an [Upstash Redis](https://upstash.com) hash `usage:YYYY-MM-DD` kept for about 13 months. When the endpoint URL carries a source label (`/mcp?src=glama`), connections and tool calls are also counted per label (`src:<label>`, `src_calls:<label>`); labels outside the list `SOURCES` in `src/usage.ts` count as `other`. One `/mcp` request in 100, chosen at random, is also counted by request type, protocol version, and whether the user agent is Claude's (`sampled:<agent>\|<protocol>\|<type>`). Tool arguments, IP addresses, and session identifiers are never read or stored. |
| `STATS_KEY` | Serves a private usage report at `/stats?key=<STATS_KEY>` (add `&days=90` for a longer period, `&format=json` for raw counts). Requires the Redis variables. |
| `WEB_ANALYTICS_VERCEL=1` | Adds [Vercel Web Analytics](https://vercel.com/docs/analytics) (cookieless page views) to the HTML pages. Enable Web Analytics in the Vercel project first. |
| `GA_MEASUREMENT_ID` | Adds Google Analytics 4 (`G-…`) to the HTML pages. It sets cookies. |

The web analytics measure visits to the landing, privacy, and terms pages only; MCP traffic comes from AI providers' servers rather than browsers, so only the Redis counts measure it. The privacy page describes whichever of these are enabled. The maintainer's dashboard, which combines these counts with the book sites' analytics, is described in [docs/DASHBOARD.md](docs/DASHBOARD.md).

## Development

```bash
npm ci
npm run build:index   # parse the book repositories (sibling folders) into data/index.json.gz
npm run diff-index    # compare the new index with the committed one, page by page
npm run build         # bundle dist/stdio.js and dist/http.js
npm test              # end-to-end tests through real MCP clients
npm run check-links   # audit every link in the index against the live sites
```

The index builder reads each book at the commit its live site was built from, which the `deploy` rule of each book in [`sources.yml`](sources.yml) identifies (the tip of a publishing branch, the source commit named by a deploy action, or a pinned commit). It fetches that commit from GitHub without writing any ref and copies the book's source files from git into a temporary folder, so the sibling checkouts, which usually carry unpublished work, are never switched or modified. The repositories are found in the folder that contains this repository's main checkout (also when building from a git worktree), or in `SOURCES_ROOT`. `npm run build:index -- --working-tree` reads the checkouts as they are instead, to preview unpublished work; an index built that way is not to be committed. After a rebuild, `npm run diff-index` lists the pages added and removed for each book and fails if a removed page is still live.

To add a book, add an entry, with its `deploy` rule, to [`sources.yml`](sources.yml) and rebuild the index. To add or tune a method, edit [`methods.yml`](methods.yml); the build fails if a method points at a section that does not exist.

## Citation

Users are asked to cite the works they draw on; the `cite` tool formats the references. To cite the server itself, see [`CITATION.cff`](CITATION.cff). Ideas generated with `explore_alternatives` should cite the method it adapts:

Luo, Q., King, G., Puett, M., & Smith, M. D. (2026). *Inducing sustained creativity and diversity in large language models* [Working paper]. Harvard University. https://gking.harvard.edu/quest/

Work revised with /rethink should also cite King, G., & Luo, Q. (2026). *ReThink: Making your work more creative* [Computer software]. Harvard University. https://gking.harvard.edu/rethink/

## License

The server code is MIT licensed. The content it returns keeps each work's own license, listed above and by the `list_sources` tool.
