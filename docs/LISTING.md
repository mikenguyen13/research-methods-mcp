# Release and listing guide

This guide covers deployment, package publication, and submission to MCP
directories. Steps that require the maintainer's own accounts are marked
**maintainer**. Directory requirements were last checked on 2026-10-14; they
change frequently, so review each linked page before submitting.

## 1. Hosted endpoint

The public endpoint runs on **Vercel** (Hobby plan, project `research-methods-mcp`)
at `https://research-methods-mcp.vercel.app/mcp`. `vercel.json` builds the bundle, rewrites
every path to the single function in `api/index.mjs` (entry point `src/vercel.ts`),
and ships the index and the prebuilt search index with it. Each push to `main` is
built and deployed automatically; the Vercel GitHub app can access this
repository only. The Hobby plan is limited to non-commercial use, which this free
academic service is, and requires no payment method.

Hosts considered and rejected (October 2026): Deno Deploy (`src/deno.ts` still
works) suspends unverified organizations at 1% of the free limits, and
verification requires a payment method (the former Deno organization was
suspended on 2026-10-16 after exhausting its outbound-traffic allowance; its app,
mcp.research-methods.deno.net, was deleted on 2026-11-09 after registry version
0.1.0 kept sending traffic to it); Hugging Face Docker Spaces require a
paid plan; Cloudflare Workers allow only 10 ms of CPU per request on the free
plan. The prebuilt search index keeps instance startup near 0.5 s on any host.

The Hobby plan includes, per 30 days, 1,000,000 CDN requests, 1,000,000 function
invocations, and 4 hours of active CPU. All three reached 100% in December 2026, and
Vercel paused the account on 2026-12-29 over CDN requests; its email gives 2027-01-28 as
the date the pause ends. Vercel's documentation says a paused Hobby team does not resume
by itself, so check the dashboard on that date.

To save CPU, an instance starts from `data/core.json.gz` (the index without its sections,
written by `npm run build`) and loads the sections only when a tool needs them, and the
CDN caches the pages and icons. Neither lowers the number of CDN requests. Vercel's
firewall report shows that most requests come from the user agent `Claude-User` and go to
`/mcp`; few of them are connections or tool calls. The server used to mark its lists as
stale at once for 2026-07-28 clients; it now lets them keep the lists for a day
(`LIST_CACHE` in `src/server.ts`), so a new tool can take a day to appear. Whether this
lowers the volume is not yet known: check the `mcp_requests` tab after the endpoint is
back, and upgrade or move the endpoint if it does not.

The **Endpoint health** workflow checks `/health` daily and fails if the
endpoint does not answer.

When the endpoint changes, point every file at it, rebuild, and commit:

```bash
npm run set-endpoint -- https://<host>/mcp
npm run build && npm test && npm run check-release
```

To verify a deployment from a real client:
`claude mcp add --transport http research-methods https://<host>/mcp`, then ask
"Which method should I use if only one state passed the law?"

Alternatives: any Docker host (a `Dockerfile` is included), or `npm start`
behind a reverse proxy.

## 2. Packages (once per release)

1. **maintainer** npm (pending): publishing requires two-factor authentication
   on the npm account. The account uses a security key, so `npm publish` prints
   an approval link and waits only about five minutes for it to be approved;
   four attempts on 2026-10-17 and 18 expired before approval. Either run
   `npm publish --access public --ignore-scripts` (immediately after a passing
   `npm run build && npm test && npm run check-release`) in one sitting, pressing
   Enter and approving in the browser at once, or add a granular `NPM_TOKEN`
   repository secret and run the **Publish** workflow. After the first
   publication, npm trusted publishing from the workflow can replace the token.
   After `npm login` and `npm publish` (which runs the build,
   tests, and release check first), set `config.npmPublished` to `true` in
   `package.json` and run `npm run set-endpoint -- <endpoint>`. This restores the
   local-installation instructions on the landing page and in the README, and
   adds the npm package to `server.json`.
2. Official MCP Registry, from which most other directories read: run the
   **Publish** workflow from the repository's Actions tab. It authenticates with
   GitHub OIDC and skips npm when no `NPM_TOKEN` secret is set. Registry versions
   are immutable, so each publication needs a new version number. To deprecate or
   restore a published version, edit `registry-status.json`; the **Registry status**
   workflow applies it when the file changes on `main`. Version 0.1.0 is deprecated
   (2026-11-09) because its remote was the retired Deno Deploy endpoint.
3. Claude Desktop extension: publishing a GitHub release runs the **Publish**
   workflow, which builds `research-methods-mcp.mcpb` and attaches it to the
   release (locally: `npm run pack:mcpb`). Anthropic's directory no longer lists
   `.mcpb` files; users install them by opening the file.
4. Subsequent releases: bump the version in `package.json`, `package-lock.json`,
   `server.json` (and its npm package entry, when present), `manifest.json`,
   `CITATION.cff`, `gemini-extension.json`, and `openai-plugin/plugin.json`
   (`npm run check-release` compares all but the lock file), update the listing copy
   below, then publish a GitHub release.
   The `publish.yml` workflow publishes to npm (requires an `NPM_TOKEN` secret)
   and to the MCP Registry (GitHub OIDC).

### Release 0.2.0 (prepared 2026-12-30, not published)

New since 0.1.1: `audit_inference`, `check_statistics`, `check_data`, `check_chart`, and
the prompts `audit_study` and `explore_alternatives`. To publish:

- [ ] Wait until the hosted endpoint is back and serves the latest `main` (section 1). A
  registry version points to that endpoint and cannot be changed afterwards.
- [ ] Call the four new tools once from a real client.
- [ ] **maintainer** Publish the GitHub release `v0.2.0`. This runs the **Publish** workflow.
- [ ] **maintainer** Update the description in the Anthropic directory with the copy below.
- [ ] **maintainer** Create release 0.2.0 on Glama (Admin → Releases).
- [ ] Update the version in the Official MCP Registry and Glama entries in section 4.

## 3. Listing copy

- **Name:** Research Methods Library
- **One-line summary (100 characters maximum):** Research methods for AI assistants: study design guidance, R and Python code, and citations
- **Short description (200 characters maximum):** Recommends study designs for a research question, states the assumptions to verify, and returns runnable R and Python code with a citation for every source. Causal inference, econometrics, and more.
- **Description (2,000 characters maximum):**

  > The Research Methods Library is a Model Context Protocol server that grounds AI assistants in approximately 20,000 sections of methodological texts by Mike Nguyen: A Guide on Data Analysis and its Springer volumes; Advanced Data Analysis; causalverse, an R package for causal inference; regsensitivity, an R package for sensitivity analysis to omitted variable bias; Credit Scoring: Theory, Methods, and Practice; Marketing Research: A Technical and Academic Treatment; Social Science Theory: A Field Guide to the Theories, Effects, and Frameworks Behind Research and Business; Meta-Analysis: A Practical and Modern Guide with R; Applying Tidy Finance with Python to Vietnam; AI in Action; and peer-reviewed research articles.
  >
  > Given a research question, choose_method recommends candidate designs (difference-in-differences, synthetic control, regression discontinuity, instrumental variables, matching, double machine learning, and 61 others), stating when each applies, the identifying assumptions to verify, and the R and Python packages that implement it. search and fetch retrieve the underlying sections; get_code returns runnable R, Python, or Julia code; cite formats references in APA, Chicago, MLA, Harvard, BibTeX, or RIS for the sections consulted.
  >
  > Four tools review finished work. audit_inference returns a checklist for seven kinds of inferential error; check_statistics recomputes p-values and runs GRIM, power, and sensitivity checks from reported numbers; check_data screens one variable; check_chart checks a Vega-Lite chart for misleading design.
  >
  > Every result links to the specific section and carries the citation of the work from which it is drawn. All tools are read-only, no account or API key is required, and the service stores no information about its users.

- **Categories / tags:** Research, Education, Data science, Statistics, Developer tools
- **Icon:** `assets/icon.png` (512×512) and `assets/icon-400.png` (400×400, for Cline). The server serves the icon at https://research-methods-mcp.vercel.app/icon.png (512×512) and /icon.svg, a multi-size /favicon.ico, Apple touch and manifest icons, and a 1200×630 link-preview image at /og.png; it also advertises the icons in its MCP serverInfo. Use the icon.png URL wherever a directory asks for a custom icon URL. All of these are rendered from `assets/icon.svg` by `npm run build:icons`.
- **Privacy policy:** https://research-methods-mcp.vercel.app/privacy. Since 2026-11-09 the hosted endpoint keeps anonymous daily usage totals (connections by client name, calls per tool, and a 1% sample of request types; no arguments, IP addresses, or session identifiers) in Upstash Redis (`research-methods-usage`, connected to the Vercel project with the `KV` prefix) and the HTML pages load Vercel Web Analytics (cookieless); the policy describes both. `check_data` receives the values of one variable; they are processed in memory and not stored, and the policy asks users not to send confidential records. Google Analytics is deliberately off to avoid cookies: a GA4 property "Research Methods Library" (`G-1CNQQCECR2`) exists in the maintainer's GA account but `GA_MEASUREMENT_ID` is not set. `STATS_KEY` is not set either, so `/stats` returns 404 (a key in a URL ends up in browser history and request logs); read the counts in Vercel → Storage → `research-methods-usage` → Browser. See "Usage analytics" in the README.
- **Terms of use:** https://research-methods-mcp.vercel.app/terms
- **Support:** https://github.com/mikenguyen13/research-methods-mcp/issues
- **Documentation:** https://github.com/mikenguyen13/research-methods-mcp#readme
- **Authentication:** none (public, read-only content)

### Test cases (OpenAI requires five positive and three negative; Anthropic requires test instructions)

Positive (the assistant should use the tools):

1. "States raised the minimum wage in different years. How should I estimate the effect on teen employment?" → `choose_method` returns staggered difference-in-differences first, with R and Python packages and links.
2. "Show me R code for a sharp regression discontinuity with rdrobust." → `get_code` returns `rdrobust` code with a link and citation.
3. "What is the weak instruments problem and how do I test for it?" → `search` then `fetch` on the weak instruments section; the answer cites A Guide on Data Analysis.
4. "Give me BibTeX for the sources you used." → `cite` with `style: bibtex` returns `@book` / `@manual` entries.
5. "A paper reports a mean of 3.48 on a single 1 to 7 item answered by 20 people. Is that mean possible?" → `check_statistics` runs the GRIM test and reports that the mean is not possible with 20 integer answers.

Negative (the assistant should not use the tools):

1. "What's the weather in Paris tomorrow?"
2. "Write a birthday poem for my sister."
3. "Book me a table for two tonight."

### Source labels (`?src=`)

Give each directory its own copy of the endpoint URL with a source label, so the
dashboard's `mcp_src` tab shows connections and tool calls per listing:
`https://research-methods-mcp.vercel.app/mcp?src=<label>`. Allowed labels are listed in
`SOURCES` in `src/usage.ts`; any other label is counted as `other`, and a URL without
`src` adds nothing. Existing users keep the URL they installed, so a label counts new
installations from that listing only.

| Where the URL is published | Label |
| --- | --- |
| Anthropic Connectors Directory | `anthropic` |
| Official MCP Registry (`server.json`; also feeds PulseMCP, mcptry, the GitHub MCP Registry) | `registry` |
| Glama | `glama` |
| Docker MCP Catalog | `docker` |
| Cline MCP Marketplace | `cline` |
| cursor.directory | `cursor-directory` |
| MCP Market | `mcp-market` |
| mcp.so | `mcpso` |
| OpenAI plugin directory | `openai` |
| Gemini CLI extensions gallery (`gemini-extension.json`) | `gemini-cli` |
| ModelScope MCP Plaza | `modelscope` |
| mcpservers.org | `mcpservers` |
| ToolHive catalog | `toolhive` |
| This README, the landing page, `llms.txt` | `readme`, `landing`, `llms-txt` |
| A book site (`sources.yml` id with hyphens) | `book-data-analysis`, `book-credit-score`, … |
| Posts, videos, courses, talks, email | `youtube`, `linkedin`, `bluesky`, `x`, `reddit`, `hn`, `course`, `talk`, `email` |

Changing a published listing's URL is an edit to that listing (Anthropic reviews edits
while the live listing stays up; the registry needs a new version). Book links use UTM
parameters instead: `utm_source` = the site or app the link is on, `utm_medium` = one of
`social`, `video`, `forum`, `email`, `course`, `directory`, `ai-tool`, `talk`, and
`utm_campaign` = the experiment id and a short slug (`e14-video-did`). Links the server
itself returns to the books are tagged `utm_source=research-methods-mcp&utm_medium=ai-tool&utm_campaign=e4-<tool>`
(`tagLink` in `src/library.ts`); citations are not tagged. Never put a
person's name, email, or institution in a UTM value, and never tag links between the
books themselves. Tagged sessions appear in the dashboard's `books_campaigns` tab.

## 4. Directories

Free listings first, in approximate order of reach. Status as of 2026-11-23 (rechecked that day; nothing below was submitted on that date).

- [x] **Official MCP Registry**: section 2 above; `io.github.mikenguyen13/research-methods-mcp` 0.1.1. Feeds PulseMCP, the GitHub MCP Registry, and others. https://registry.modelcontextprotocol.io
- [ ] **GitHub MCP Registry** (VS Code, Copilot): requested by email to partnerships@github.com on 2026-11-24 (registry name `io.github.mikenguyen13/research-methods-mcp`, endpoint, repository URL, one-line summary, privacy and terms links); awaiting a reply. Not listed (https://github.com/mcp/io.github.mikenguyen13/research-methods-mcp is 404 on 2026-11-23). It does include some small community servers from the official registry, but selectively; no self-serve route was found. Later versions sync automatically once listed. Highest-value open item: one listing covers VS Code and Copilot.
- [x] **Anthropic Connectors Directory** (Claude): https://claude.ai/directory/manage → Submit new → MCP connector. Requires a paid Claude plan, the copy above, the privacy and support URLs, the icon, and test instructions (use the test cases). Approved as a community connector on 2026-10-16; resubmitted on 2026-10-17 with the updated description and the three prompts, and approved again on 2026-10-26. Published on 2026-11-09 at https://claude.ai/directory/connectors/research-methods-library (new listings can take up to an hour to appear). A post-launch edit the same day (approximately 19,000 sections; Social Science Theory) was approved automatically; edits to a published listing are reviewed while the live listing stays up. Edits made before publishing return the listing to draft and need Submit for review again.
- [ ] **maintainer** **OpenAI ChatGPT plugin directory** (deferred as of 2026-11-05: OpenAI's identity verification could not be completed, and uploads require a verified developer identity; ChatGPT users can still add the endpoint as a custom connector in developer mode): https://platform.openai.com/plugins. The package below is complete, including the demonstration recording, and can be uploaded once verification succeeds. Submissions are plugin packages in the Agent Plugins format. `npm run pack:openai` validates `openai-plugin/plugin.json` and `openai-plugin/mcp.json` against the published schemas and writes `research-methods-openai-plugin.zip` (listing copy, the five positive and three negative test cases, release notes, and icons). Steps: (1) **maintainer** complete individual or business verification under Settings → Organization → General; (2) Upload new or existing plugin, choosing the verified developer identity; (3) domain verification: set `VERIFY_PATH=/.well-known/openai-apps-challenge` and `VERIFY_TOKEN` to the challenge token in the Vercel project's environment variables and redeploy; (4) connect the MCP server with no authentication and wait for the tool scan; (5) add the demonstration video URL (`review.demo_recording_url`, required for MCP review); (6) Submit for review and complete the attestations. Guide: https://developers.openai.com/plugins/deploy/submission.
- [ ] **Smithery**: closed to new listings. The server was listed as `research-methods/library` from 2026-10-17 until Smithery shut down its proxy, accounts, and API on 2026-10-31; smithery.ai continues only as a directory of a curated set of verified servers, and the former page returns 404.
- [x] **Glama**: server https://glama.ai/mcp/servers/mikenguyen13/research-methods-mcp (claimed through `glama.json`; Admin → Repository → Sync Server refreshes the README) and connector https://glama.ai/mcp/connectors/io.github.mikenguyen13/research-methods-mcp (claimed with GitHub; thumbnail set under Admin → Listing). The server page shows the GitHub account's avatar. Release 0.1.1 published on Glama on 2026-10-17 and rated A (tool definitions A, maintenance A). A successful Glama build is not visible to users until a release is created under Admin → Releases.
- [x] **Docker MCP Catalog**: pull request https://github.com/docker/mcp-registry/pull/5776 (`servers/research-methods`, remote), open with no review, comments, or check runs as of 2026-11-23 (last updated 2026-10-16; the repository has about 3,500 open pull requests and merged only five in November, so the queue is stalled); its checks wait for a maintainer to approve workflows for a first-time contributor. Listed about 24 hours after merge.
- [ ] **maintainer** **Cline MCP Marketplace**: open an issue at https://github.com/cline/mcp-marketplace with the repository URL, `assets/icon-400.png`, and a one-sentence rationale (grounded research-methods answers and code). Cline asks the submitter to confirm a test installation in Cline. No issue existed on 2026-11-23. Use the form https://github.com/cline/mcp-marketplace/issues/new?template=mcp-server-submission.yml (repository URL, 400×400 PNG, reason, confirmation that Cline installs it from the README). About 26 servers were accepted from October 1 to November 23, against 3,654 open issues, so the odds are low but the cost is small.
- [x] **awesome-mcp-servers**: pull request https://github.com/punkpeye/awesome-mcp-servers/pull/16594, with the Glama score badge. The bot requires a Glama listing that passes its checks and a quality score; both were met (label `has-glama`, score A). Merged on 2026-10-23. Entry:
  `- [mikenguyen13/research-methods-mcp](https://github.com/mikenguyen13/research-methods-mcp) 📇 ☁️ 🏠 - Research methods library: recommends causal inference and econometric designs, returns runnable R and Python code, and cites the sources.`
- [x] **awesome-remote-mcp-servers**: pull request https://github.com/punkpeye/awesome-remote-mcp-servers/pull/2023, with the Glama connector badge. Merged on 2026-10-17 (Pacific). The maintainer offers a server-author flair in the MCP Discord (https://glama.ai/mcp/discord) on reply with a Discord username.
- [x] **mcprush**: listed without a submission on 2026-10-17 at https://mcprush.com/mikenguyen13/research-methods-library-mcp (unclaimed). Claiming is free and adds listing management and analytics; its hosting and paid-subscription features do not apply to this free service. Reply to the invitation email to request removal.
- [x] **mcptry**: listed without a submission (it mirrors the official registry and checks each remote server itself) at https://mcptry.com/servers/io.github.mikenguyen13/research-methods-mcp. Claimed on 2026-11-12 by signing in with GitHub as `mikenguyen13` (OAuth scope `user:email` only); the claim raised the score from 95 to 100 (98 on 2026-11-23) and adds downtime alerts by email, checked every 30 minutes. The README carries its live status badge. The site names no operator and publishes no terms or privacy policy; revoke access under GitHub → Settings → Applications → Authorized OAuth Apps.
- [x] **MCP Market**: submitted to the free queue at https://mcpmarket.com/submit; live by 2026-11-23 at https://mcpmarket.com/server/research-methods.
- [x] **mcp.so**: the web form is paid only; free submissions are issues on https://github.com/chatmcp/mcpso (submitted as https://github.com/chatmcp/mcpso/issues/5570; no response, labels, or listing as of 2026-11-23; recent submitters closed their own issues unanswered, so the free route looks unmonitored and the paid form is the realistic way in).
- [x] **cursor.directory**: submitted as a plugin with one MCP server component (Manual tab; the Auto tab needs Open Plugins files in the repository). Public at https://cursor.directory/plugins/research-methods-library since its security scan finished (by 2026-11-05).
- [ ] **PulseMCP**: not accepting submissions; it is supposed to index servers from the official registry but did not list this one on 2026-11-23.
- [ ] **Gemini CLI extensions gallery** (https://geminicli.com/extensions): `gemini-extension.json` at the repository root (added 2026-11-23, endpoint with `?src=gemini-cli`; `npm run check-release` keeps its version and endpoint in line). **maintainer** After it is on `main`, add the repository topic `gemini-cli-extension` (repository → About → Topics); the gallery crawls GitHub daily. Users can also run `gemini extensions install https://github.com/mikenguyen13/research-methods-mcp`.
- [ ] **maintainer** **ModelScope MCP Plaza** (China; Cherry Studio users sync servers from it): not listed (0 of 12,955 on 2026-11-23). Sign in at https://modelscope.cn → MCP广场 → create a service with the remote streamable-HTTP endpoint (`?src=modelscope`), a Chinese description, and the icon. The exact form was not checked.
- [ ] **maintainer** **mcpservers.org**: free form at https://mcpservers.org/submit (about two weeks; a $39 fast track exists). Give the registry name and endpoint `?src=mcpservers`.
- [ ] **Awesome-MCP-ZH** (https://github.com/yzfly/Awesome-MCP-ZH, Chinese list): pull request adding one entry.
- [ ] **ToolHive catalog** (Stacklok, enterprise): pull request to https://github.com/stacklok/toolhive-catalog with a `server.json` remote entry (`?src=toolhive`), DCO sign-off.
- [ ] **mcp.directory**: https://mcp.directory/submit (repository URL and an email; it also discovers registry servers, which can then be claimed). Low priority.
- Checked and skipped on 2026-11-23: Smithery (now part of Arcade, no submissions), Alibaba Bailian (no public third-party listing), Microsoft Foundry and Azure API Center (private catalogs only), mcpserverfinder (email only, small); no public submission route found for Hugging Face, Composio, OpenTools, Windsurf, Zed, Goose, Raycast, LM Studio, Kiro, JetBrains, Postman, or Higress.
- [x] **Amazon Bedrock AgentCore**: no listing needed. AgentCore Gateway accepts MCP server targets with no outbound authorization, so Bedrock users add the endpoint with `agentcore add gateway-target --type mcp-server --endpoint <endpoint>`; the README, landing page, and `llms.txt` give the commands.
- [ ] **AWS Marketplace** (AI Agents and Tools, "API-based AI agents & tools", tool type MCP Server): deferred. Listing requires a seller account in AWS Partner Central (**maintainer**), the AWS Marketplace SaaS integration for the chosen pricing model (a free product sets every pricing dimension to $0), and an authorization method of API keys or OAuth; the form offers no unauthenticated option. Listing would therefore mean issuing API keys to Marketplace subscribers in addition to the open endpoint. AgentCore Gateway integration through the Marketplace requires two-legged OAuth. See https://docs.aws.amazon.com/marketplace/latest/userguide/listing-saas-ai-agents.html.

## 5. Adoption

- [ ] Add a section on using each book with an AI assistant, with the endpoint and the Cursor and VS Code buttons, to each book's home page and README.
- [ ] Publish `llms.txt` on each book site (credit_score already has one) pointing at the endpoint.
- [ ] Add the endpoint to the causalverse README and pkgdown home page.
- [ ] Announce with a short screen recording of one query proceeding from `choose_method` to code to a BibTeX reference list.
- [ ] Monitor usage in the Vercel dashboard (requests and function usage against the Hobby limits) and citations in Google Scholar. MCP calls, book-site visitors, and GitHub stars are combined on one page by the usage dashboard (`docs/DASHBOARD.md`).
