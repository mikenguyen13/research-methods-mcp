// Distribution functions and statistical checks computed from reported numbers.
// Pure functions: nothing is stored and no external service is called.

function logGamma(x: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const c of g) s += c / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}

/** Regularized incomplete beta function I_x(a, b), by continued fraction. */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(1 - x, b, a);
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)) / a;
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 10000; m++) {
    const step = (num: number) => {
      d = 1 + num * d;
      d = 1 / (Math.abs(d) < tiny ? tiny : d);
      c = 1 + num / c;
      if (Math.abs(c) < tiny) c = tiny;
      h *= d * c;
    };
    step((m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m)));
    step((-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1)));
    if (Math.abs(d * c - 1) < 1e-13) break;
  }
  return front * h;
}

/** Upper tail of the chi-squared distribution, Q(df/2, x/2). */
export function chi2Upper(x: number, df: number): number {
  if (x <= 0) return 1;
  const a = df / 2;
  const z = x / 2;
  const front = Math.exp(-z + a * Math.log(z) - logGamma(a));
  if (z < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let n = 1; n < 10000 && term > sum * 1e-15; n++) sum += term *= z / (a + n);
    return 1 - front * sum;
  }
  let b = z + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-14) break;
  }
  return front * h;
}

export const normalPdf = (z: number) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);
export const normalCdf = (z: number) => (z >= 0 ? 1 - chi2Upper(z * z, 1) / 2 : chi2Upper(z * z, 1) / 2);
export const tTwoSided = (t: number, df: number) => incompleteBeta(df / (df + t * t), df / 2, 0.5);
export const fUpper = (f: number, df1: number, df2: number) => (f <= 0 ? 1 : incompleteBeta(df2 / (df2 + df1 * f), df2 / 2, df1 / 2));

/** Positive critical value whose two-sided tail probability is `alpha`. */
function critical(twoSided: (x: number) => number, alpha: number): number {
  let lo = 0;
  let hi = 1;
  while (twoSided(hi) > alpha && hi < 1e12) hi *= 2;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (twoSided(mid) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
export const zCritical = (alpha: number) => critical((z) => 2 * normalCdf(-z), alpha);
export const tCritical = (alpha: number, df: number) => critical((t) => tTwoSided(t, df), alpha);

// --- Checks on reported statistics -------------------------------------------

export const TESTS = ['t', 'z', 'chi2', 'f', 'r'] as const;
export type TestName = (typeof TESTS)[number];

function pFor(test: TestName, x: number, df1?: number, df2?: number): number {
  switch (test) {
    case 'z': return 2 * normalCdf(-Math.abs(x));
    case 't': return tTwoSided(x, df1!);
    case 'chi2': return chi2Upper(x, df1!);
    case 'f': return fUpper(x, df1!, df2!);
    case 'r': return Math.abs(x) >= 1 ? 0 : tTwoSided(x * Math.sqrt(df1! / (1 - x * x)), df1!);
  }
}

/** Recomputes a p-value and compares it with the reported one, allowing for rounding of both. */
export function recomputeP(o: { test: TestName; statistic: number; df1?: number; df2?: number; reported_p?: number; relation: '=' | '<' | '>'; decimals: number; p_decimals: number; alpha: number }) {
  const half = 0.5 * 10 ** -o.decimals;
  const a = Math.abs(o.statistic);
  const p = pFor(o.test, a, o.df1, o.df2);
  const lowest = pFor(o.test, a + half, o.df1, o.df2);
  const highest = pFor(o.test, Math.max(0, a - half), o.df1, o.df2);
  if (o.reported_p === undefined) return { p, p_range: [lowest, highest] };
  const slack = o.relation === '=' ? 0.5 * 10 ** -o.p_decimals + 1e-12 : 0;
  const consistent =
    o.relation === '<' ? lowest < o.reported_p
    : o.relation === '>' ? highest > o.reported_p
    : o.reported_p >= lowest - slack && o.reported_p <= highest + slack;
  const claimsSignificance = o.relation === '>' ? (o.reported_p >= o.alpha ? false : undefined)
    : o.relation === '<' ? (o.reported_p <= o.alpha ? true : undefined)
    : o.reported_p < o.alpha;
  return { p, p_range: [lowest, highest], consistent, decision_error: !consistent && claimsSignificance !== undefined && claimsSignificance !== p < o.alpha };
}

/** GRIM test (Brown and Heathers 2017): can a mean of integer responses take this value at this n? */
export function grim(mean: number, n: number, decimals: number, items: number) {
  const cells = n * items;
  const half = 0.5 * 10 ** -decimals;
  const k = Math.round(mean * cells);
  // Either rounding direction at an exact half counts as possible.
  const possible = [k - 1, k, k + 1].some((i) => Math.abs(i / cells - mean) <= half + 1e-9);
  return { possible, nearest_means: [Math.floor(mean * cells + 1e-9) / cells, Math.ceil(mean * cells - 1e-9) / cells], informative: cells < 10 ** decimals };
}

/** Power, Type S, and Type M error (Gelman and Carlin 2014), normal approximation, closed form. */
export function retrodesign(trueEffect: number, se: number, alpha: number) {
  const l = Math.abs(trueEffect) / se;
  const z = zCritical(alpha);
  const right = normalCdf(l - z);
  const wrong = normalCdf(-l - z);
  const power = right + wrong;
  const meanAbs = (normalPdf(z - l) + l * right + normalPdf(z + l) - l * wrong) / power;
  return { power, type_s: wrong / power, exaggeration: meanAbs / l };
}

/** Two-arm comparison of means, equal arms, with an optional design effect for clustering. */
export function sampleSize(o: { effect?: number; n_per_arm?: number; sd: number; alpha: number; power: number; cluster_size: number; icc: number }) {
  const z = zCritical(o.alpha);
  const k = z + zCritical(2 * (1 - o.power));
  const designEffect = 1 + (o.cluster_size - 1) * o.icc;
  // z^2 / 4 is Guenther's (1981) correction from the normal to the t test.
  const n = o.effect === undefined ? undefined : Math.ceil(((2 * (k * o.sd) ** 2) / o.effect ** 2 + (z * z) / 4) * designEffect);
  const effective = o.n_per_arm === undefined ? undefined : o.n_per_arm / designEffect - (z * z) / 4;
  const mde = effective === undefined ? undefined : effective > 0 ? k * o.sd * Math.sqrt(2 / effective) : null;
  return { design_effect: designEffect, ...(n === undefined ? {} : { n_per_arm: n }), ...(mde === undefined ? {} : { minimum_detectable_effect: mde }) };
}

/** Correction for attenuation under classical measurement error. */
export function disattenuate(estimate: number, kind: 'correlation' | 'slope', relX: number, relY: number) {
  return kind === 'correlation' ? estimate / Math.sqrt(relX * relY) : estimate / relX;
}

/** E-value (VanderWeele and Ding 2017) for a risk ratio and the confidence limit closer to 1. */
export function eValue(rr: number, low?: number, high?: number) {
  const e = (x: number) => { const r = x < 1 ? 1 / x : x; return r + Math.sqrt(r * (r - 1)); };
  const limit = rr >= 1 ? low : high;
  const ci = limit === undefined ? undefined : (rr >= 1 ? limit <= 1 : limit >= 1) ? 1 : e(limit);
  return { e_value: e(rr), ...(ci === undefined ? {} : { e_value_ci: ci }) };
}

/** Robustness value and partial R2 (Cinelli and Hazlett 2020) from a regression t statistic. */
export function robustnessValue(t: number, df: number, alpha: number) {
  const rv = (f: number) => (f <= 0 ? 0 : (Math.sqrt(f ** 4 + 4 * f ** 2) - f ** 2) / 2);
  const f = Math.abs(t) / Math.sqrt(df);
  const crit = tCritical(alpha, df - 1) / Math.sqrt(df - 1);
  // The second branch applies to very strong estimates; the two meet at f = 1 / crit.
  const rva = f <= crit ? 0 : f < 1 / crit ? rv(f - crit) : (f * f - crit * crit) / (1 + f * f);
  return { partial_r2: (t * t) / (t * t + df), robustness_value: rv(f), robustness_value_alpha: rva };
}

/** Worst-case bounds on a difference in means when outcomes are missing (Horowitz and Manski 2000). */
export function missingBounds(o: { mean1: number; observed1: number; total1: number; mean0: number; observed0: number; total0: number; min: number; max: number }) {
  const r1 = o.observed1 / o.total1;
  const r0 = o.observed0 / o.total0;
  const fill = (m: number, r: number, v: number) => m * r + v * (1 - r);
  return {
    complete_case: o.mean1 - o.mean0,
    lower: fill(o.mean1, r1, o.min) - fill(o.mean0, r0, o.max),
    upper: fill(o.mean1, r1, o.max) - fill(o.mean0, r0, o.min),
    missing_share: [1 - r1, 1 - r0],
  };
}

// --- One column of data ------------------------------------------------------

const quantile = (s: number[], p: number) => {
  const h = (s.length - 1) * p;
  const i = Math.floor(h);
  return s[i] + (h - i) * ((s[i + 1] ?? s[i]) - s[i]);
};
const average = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;

export interface Finding { error: string; finding: string; next: string }

/** Screens one numeric variable for missingness, outliers, and signs of its data-generating process. */
export function profileColumn(raw: (number | null)[]) {
  const seen = raw.flatMap((v, i) => (v === null ? [] : [{ v, i }]));
  const x = seen.map((d) => d.v);
  const n = x.length;
  const s = [...x].sort((a, b) => a - b);
  const mean = average(x);
  const m2 = average(x.map((v) => (v - mean) ** 2));
  const sd = Math.sqrt((m2 * n) / (n - 1));
  const skew = m2 > 0 ? average(x.map((v) => (v - mean) ** 3)) / m2 ** 1.5 : 0;
  const [q1, median, q3] = [0.25, 0.5, 0.75].map((p) => quantile(s, p));
  const iqr = q3 - q1;
  const mad = quantile(x.map((v) => Math.abs(v - median)).sort((a, b) => a - b), 0.5);
  const byFence = iqr > 0 ? seen.filter((d) => d.v < q1 - 1.5 * iqr || d.v > q3 + 1.5 * iqr) : [];
  const byMad = mad > 0 ? seen.filter((d) => (0.6745 * Math.abs(d.v - median)) / mad > 3.5) : [];
  const cut = Math.floor(n * 0.1);
  const trimmed = average(s.slice(cut, n - cut));
  const extreme = seen.reduce((a, b) => (Math.abs(b.v - mean) > Math.abs(a.v - mean) ? b : a));
  const meanWithout = (mean * n - extreme.v) / (n - 1);
  const share = (f: (v: number) => boolean) => x.filter(f).length / n;
  const missing = raw.length - n;
  const integers = x.every(Number.isInteger);
  const distinct = new Set(x).size;
  const zeros = share((v) => v === 0);
  const count = integers && s[0] >= 0 && distinct > 2;
  const dispersion = count && mean > 0 ? (sd * sd) / mean : undefined;
  const atMin = share((v) => v === s[0]);
  const atMax = share((v) => v === s[n - 1]);
  const heaped = share((v) => v % 5 === 0);

  const findings: Finding[] = [];
  const add = (error: string, finding: string, next: string) => findings.push({ error, finding, next });
  const pct = (v: number) => `${(100 * v).toFixed(1)}%`;
  if (missing) add('missing_data', `${missing} of ${raw.length} values are missing (${pct(missing / raw.length)}).`, 'Compare units with and without the value on observed covariates, then choose between complete cases, multiple imputation, and a sensitivity analysis for values missing not at random.');
  if (sd === 0) add('data_generating_process', 'The variable is constant.', 'It carries no information for an analysis. Check the extraction.');
  if (byMad.length || byFence.length) add('outliers', `${byMad.length} values exceed a modified z score of 3.5 and ${byFence.length} fall outside the 1.5 IQR fences. Dropping the single most extreme value moves the mean from ${+mean.toPrecision(5)} to ${+meanWithout.toPrecision(5)}.`, 'Trace each flagged value to its source. Correct data errors, keep genuine values, and report the estimate with and without them or with a robust estimator. A flag alone does not justify deletion.');
  if (Math.abs(skew) > 1 && distinct > 2) add('data_generating_process', `The distribution is strongly skewed (skewness ${skew.toFixed(2)}).`, s[0] > 0 ? 'Consider a log-scale model or a generalized linear model with a log link.' : 'Consider a generalized linear model suited to the support of the variable. Avoid log(x + 1) when zeros are present.');
  if (count && dispersion! > 1.5) add('data_generating_process', `If this is a count, its variance is ${dispersion!.toFixed(1)} times its mean, so a Poisson variance does not hold before conditioning on covariates.`, 'Use Poisson with robust standard errors or a negative binomial model, and check dispersion again after adding covariates.');
  if (count && zeros > Math.exp(-mean) + 0.1) add('data_generating_process', `${pct(zeros)} of values are zero, against ${pct(Math.exp(-mean))} under a Poisson distribution with the same mean.`, 'Ask whether zeros come from a separate process (hurdle or zero-inflated model) or from overdispersion.');
  if (distinct > 10 && Math.max(atMin, atMax) > 0.1) add('measurement', `${pct(Math.max(atMin, atMax))} of values sit at the ${atMax >= atMin ? 'maximum' : 'minimum'} (${atMax >= atMin ? s[n - 1] : s[0]}).`, 'Check for censoring, top-coding, or a ceiling or floor in the instrument. Consider a Tobit or interval model.');
  if (integers && distinct > 10 && n >= 30 && heaped > 0.4) add('measurement', `${pct(heaped)} of values are multiples of 5, against about 20% without rounding.`, 'Respondents or instruments may be rounding. Consider the effect on thresholds and bins.');
  if (n < 30) add('sample_size_variance', `Only ${n} values are observed.`, 'Report intervals rather than relying on significance, and avoid normal approximations for skewed data.');

  return {
    n, missing, mean, median, sd, min: s[0], max: s[n - 1], iqr, mad, skewness: skew, trimmed_mean_10pct: trimmed,
    ...(dispersion === undefined ? {} : { variance_to_mean: dispersion }), zero_share: zeros,
    // Positions count from 1 and refer to the values as they were sent.
    outliers: [...new Set([...byMad, ...byFence])].sort((a, b) => a.i - b.i).slice(0, 50).map((d) => ({ position: d.i + 1, value: d.v })),
    findings,
  };
}
