// Anonymous daily usage counts for the hosted endpoint: how many times each tool and
// prompt is called, and which client applications connect. Tool arguments, IP
// addresses, and session identifiers are never read or stored; see the privacy page.
//
// Counts live in a Redis hash per UTC day (usage:YYYY-MM-DD), written through the
// Upstash REST API. Without credentials (local runs, npx, Docker) nothing is recorded.

const PREFIX = 'usage:';
/** About 13 months, so a year-over-year comparison stays possible. */
const TTL_SECONDS = 400 * 86_400;

// Names outside these sets are counted as "other" so arbitrary input cannot add fields.
const TOOLS = new Set(['choose_method', 'search', 'fetch', 'get_code', 'cite', 'list_sources', 'audit_inference', 'check_statistics', 'check_data', 'check_chart']);
const PROMPTS = new Set(['plan_analysis', 'write_methods_section', 'explain_method', 'explore_alternatives']);

/**
 * Labels allowed in `?src=` on the /mcp URL, one per place the URL is published, so the
 * daily totals show which listing or link brought a connection. The label describes the
 * link, not the person using it. Anything else is counted as "other".
 */
export const SOURCES: ReadonlySet<string> = new Set([
  // MCP directories and registries (`registry` also covers its mirrors: PulseMCP, mcptry, GitHub)
  'anthropic', 'registry', 'glama', 'docker', 'cline', 'cursor-directory', 'mcp-market', 'mcpso', 'openai',
  'gemini-cli', 'modelscope', 'mcpservers', 'toolhive',
  // Our own pages
  'readme', 'landing', 'llms-txt',
  // Book sites (sources.yml ids, with hyphens)
  ...['data-analysis', 'advanced-data-analysis', 'causalverse', 'credit-score', 'marketing-research', 'ai-in-action',
    'tidy-finance-vn', 'tidy-finance-vn-vi', 'mlpy', 'social-theory', 'regsensitivity', 'meta-analysis'].map((b) => `book-${b}`),
  // Campaigns
  'youtube', 'linkedin', 'bluesky', 'x', 'reddit', 'hn', 'course', 'talk', 'email',
]);

/** The `src` query value reduced to an allowed label, "other", or undefined when absent. */
export function sourceLabel(src: unknown): string | undefined {
  if (typeof src !== 'string' || !src.trim()) return undefined;
  const label = clientLabel(src);
  return SOURCES.has(label) ? label : 'other';
}

/** A client's self-reported name (clientInfo.name), reduced to a short, safe label. */
export function clientLabel(name: unknown): string {
  if (typeof name !== 'string') return 'unknown';
  const label = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return label || 'unknown';
}

/**
 * Counter fields for one JSON-RPC body sent to /mcp (a message or a batch). Only the
 * method, the tool or prompt name, and the client's name are read; arguments are not.
 * `src` is the label from the URL's `?src=` (see sourceLabel): it adds `src:<label>` to
 * each connection and `src_calls:<label>` to each tool call.
 */
export function usageFields(body: unknown, src?: string): string[] {
  const fields: string[] = [];
  for (const msg of Array.isArray(body) ? body : [body]) {
    if (!msg || typeof msg !== 'object') continue;
    const { method, params } = msg as { method?: unknown; params?: any };
    if (method === 'initialize') {
      fields.push('connect', `client:${clientLabel(params?.clientInfo?.name)}`);
      if (src) fields.push(`src:${src}`);
    } else if (method === 'tools/call') {
      fields.push('calls', `tool:${TOOLS.has(params?.name) ? params.name : 'other'}`);
      if (src) fields.push(`src_calls:${src}`);
    } else if (method === 'prompts/get') {
      fields.push(`prompt:${PROMPTS.has(params?.name) ? params.name : 'other'}`);
    } else if (method === 'resources/read') {
      fields.push('resource:read');
    }
  }
  return fields;
}

/** One /mcp request in this many is counted by type (see sampleField). */
export const SAMPLE_EVERY = 100;

const PROTOCOLS = new Set(['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25', '2026-07-28']);
const METHODS = new Set([
  'initialize', 'notifications/initialized', 'notifications/cancelled', 'ping', 'server/discover', 'subscriptions/listen',
  'tools/list', 'tools/call', 'prompts/list', 'prompts/get', 'resources/list', 'resources/templates/list', 'resources/read',
  'completion/complete', 'logging/setLevel',
]);

/**
 * Counter field for one sampled /mcp request: `sampled:<claude|other>|<protocol>|<type>`.
 * Most requests are neither connections nor tool calls, so usageFields does not count them;
 * the sample shows what they are at a hundredth of the writes. The user agent is reduced to
 * whether it is Claude's, and every part comes from a fixed list.
 */
export function sampleField(httpMethod: string, headers: Headers, body?: unknown): string {
  const agent = /^claude-user\b/i.test(headers.get('user-agent') ?? '') ? 'claude' : 'other';
  const version = headers.get('mcp-protocol-version');
  const protocol = version === null ? 'none' : PROTOCOLS.has(version) ? version : 'other';
  const method = (body as { method?: unknown } | null | undefined)?.method;
  const type =
    httpMethod !== 'POST' ? (httpMethod === 'GET' || httpMethod === 'DELETE' ? `http-${httpMethod.toLowerCase()}` : 'other')
    : Array.isArray(body) ? 'batch'
    : typeof method === 'string' && METHODS.has(method) ? method
    : 'other';
  return `sampled:${agent}|${protocol}|${type}`;
}

/** The shape of a value for diagnostics: its type and size, never its content. */
function shape(v: unknown): string {
  if (typeof v === 'string') return `${v.length} chars`;
  if (Array.isArray(v)) return `${v.length} items`;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return v === null ? 'null' : typeof v;
}

/**
 * A one-line description of a JSON-RPC body for slow-request logs: each message's method,
 * the tool or prompt name, and the argument names with their sizes. Argument text is never
 * included, so the log holds no queries.
 */
export function describeCall(body: unknown): string {
  return (Array.isArray(body) ? body : [body])
    .map((msg) => {
      if (!msg || typeof msg !== 'object') return 'unparsed';
      const { method, params } = msg as { method?: unknown; params?: any };
      if (typeof method !== 'string') return 'response';
      const name = method === 'initialize' ? clientLabel(params?.clientInfo?.name) : typeof params?.name === 'string' ? params.name.slice(0, 40) : '';
      const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      const sizes = Object.entries(args).map(([k, v]) => `${k.slice(0, 30)}=${shape(v)}`);
      return [method.slice(0, 40), name, sizes.length ? `(${sizes.join(', ')})` : ''].filter(Boolean).join(' ');
    })
    .join('; ');
}

export interface DayCounts {
  date: string;
  counts: Record<string, number>;
}

export interface UsageStore {
  record(fields: string[], now?: Date): Promise<void>;
  /** The last `days` UTC days, newest first. */
  recent(days: number, now?: Date): Promise<DayCounts[]>;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/** Upstash Redis over REST: one pipelined request per write or read. */
export class UpstashUsage implements UsageStore {
  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async pipeline(commands: (string | number)[][]): Promise<{ result?: unknown; error?: string }[]> {
    const res = await fetch(`${this.url.replace(/\/+$/, '')}/pipeline`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!res.ok) throw new Error(`usage store responded ${res.status}`);
    return res.json();
  }

  async record(fields: string[], now = new Date()): Promise<void> {
    if (!fields.length) return;
    const key = PREFIX + dayKey(now);
    await this.pipeline([...fields.map((f) => ['HINCRBY', key, f, 1]), ['EXPIRE', key, TTL_SECONDS]]);
  }

  async recent(days: number, now = new Date()): Promise<DayCounts[]> {
    const dates = Array.from({ length: days }, (_, i) => dayKey(new Date(now.getTime() - i * 86_400_000)));
    const replies = await this.pipeline(dates.map((d) => ['HGETALL', PREFIX + d]));
    return dates.map((date, i) => {
      const flat = (replies[i]?.result as string[] | undefined) ?? [];
      const counts: Record<string, number> = {};
      for (let j = 0; j + 1 < flat.length; j += 2) counts[flat[j]] = Number(flat[j + 1]);
      return { date, counts };
    });
  }
}

/**
 * The store configured in the environment: Upstash's own variable names, or the ones
 * Vercel's Upstash integration sets. Undefined when neither is present.
 */
export function usageFromEnv(env: Record<string, string | undefined>): UsageStore | undefined {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN;
  return url && token ? new UpstashUsage(url, token) : undefined;
}
