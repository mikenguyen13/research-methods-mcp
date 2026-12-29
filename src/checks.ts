// Dispatch, input validation, and plain-language conclusions for `check_statistics`.

import type { ErrorId } from './errors.ts';
import { disattenuate, eValue, grim, missingBounds, recomputeP, retrodesign, robustnessValue, sampleSize, type TestName } from './stats.ts';

export const STATISTIC_CHECKS = ['p_value', 'grim', 'retrodesign', 'sample_size', 'attenuation', 'e_value', 'robustness_value', 'missing_bounds'] as const;
export type StatisticCheck = (typeof STATISTIC_CHECKS)[number];

export interface StatisticInputs {
  alpha?: number; test?: TestName; statistic?: number; df1?: number; df2?: number; reported_p?: number; relation?: '=' | '<' | '>'; decimals?: number; p_decimals?: number;
  mean?: number; n?: number; items?: number; true_effect?: number; se?: number; effect?: number; sd?: number; power?: number; cluster_size?: number; icc?: number;
  estimate?: number; kind?: 'correlation' | 'slope'; reliability_x?: number; reliability_y?: number; risk_ratio?: number; ci_low?: number; ci_high?: number;
  mean1?: number; observed1?: number; total1?: number; mean0?: number; observed0?: number; total0?: number; min?: number; max?: number;
}

export interface CheckResult { kind: ErrorId; conclusion: string; result: Record<string, unknown>; assumes: string; method: string }

const f = (v: number) => (v !== 0 && Math.abs(v) < 0.001 ? v.toExponential(2) : String(+v.toPrecision(4)));
const pct = (v: number) => `${(100 * v).toFixed(1)}%`;

export function runStatisticCheck(check: StatisticCheck, i: StatisticInputs): CheckResult | { error: string } {
  const need = (...names: (keyof StatisticInputs)[]) => names.filter((k) => i[k] === undefined);
  const lacking = (missing: string[]) => ({ error: `The ${check} check needs ${missing.join(', ')}.` });
  const alpha = i.alpha ?? 0.05;

  switch (check) {
    case 'p_value': {
      const m = need('test', 'statistic', ...(i.test === 'z' ? [] : ['df1' as const]), ...(i.test === 'f' ? ['df2' as const] : []));
      if (m.length) return lacking(m);
      if (i.test === 'r' && Math.abs(i.statistic!) > 1) return { error: 'A correlation must lie between -1 and 1.' };
      if ((i.test === 'f' || i.test === 'chi2') && i.statistic! < 0) return { error: `A ${i.test} statistic cannot be negative.` };
      const relation = i.relation ?? '=';
      const r = recomputeP({ test: i.test!, statistic: i.statistic!, df1: i.df1, df2: i.df2, reported_p: i.reported_p, relation, decimals: i.decimals ?? 2, p_decimals: i.p_decimals ?? 3, alpha });
      const verdict = r.consistent === undefined ? ''
        : r.consistent ? ` The reported p ${relation} ${i.reported_p} is consistent with this, allowing for rounding.`
        : ` The reported p ${relation} ${i.reported_p} is not consistent with this, even allowing for rounding${r.decision_error ? `, and the discrepancy changes significance at ${alpha}` : ''}.`;
      return { kind: 'sample_size_variance', conclusion: `The recomputed p-value is ${f(r.p)}.${verdict}`, result: r, assumes: 'A two-sided test for t, z, and r. A one-sided or corrected p-value will look inconsistent, so check for one before reporting an error.', method: 'Recomputation from the test statistic and degrees of freedom, as in statcheck (Nuijten et al. 2016).' };
    }
    case 'grim': {
      const m = need('mean', 'n');
      if (m.length) return lacking(m);
      const items = i.items ?? 1;
      const decimals = i.decimals ?? 2;
      const r = grim(i.mean!, i.n!, decimals, items);
      const conclusion = !r.informative
        ? `The test cannot detect errors here: with n = ${i.n} and ${items} item(s), nearly any mean with ${decimals} decimals is possible.`
        : r.possible ? `A mean of ${i.mean!.toFixed(decimals)} is possible with n = ${i.n}.`
        : `A mean of ${i.mean!.toFixed(decimals)} is not possible with n = ${i.n} integer responses. The nearest possible means are ${r.nearest_means.map((v) => v.toFixed(decimals + 2)).join(' and ')}.`;
      return { kind: 'sample_size_variance', conclusion, result: r, assumes: 'Every response is an integer and n is the number of responses behind this mean. Missing responses, exclusions, or weighting can explain a failure without any misconduct.', method: 'GRIM test (Brown and Heathers 2017).' };
    }
    case 'retrodesign': {
      const m = need('true_effect', 'se');
      if (m.length) return lacking(m);
      if (i.true_effect === 0) return { error: 'true_effect must differ from zero.' };
      const r = retrodesign(i.true_effect!, i.se!, alpha);
      return { kind: 'sample_size_variance', conclusion: `If the true effect is ${i.true_effect}, power is ${pct(r.power)}. A significant estimate would have the wrong sign with probability ${pct(r.type_s)} and would exaggerate the effect ${f(r.exaggeration)} times on average.`, result: r, assumes: 'The true effect comes from evidence outside this study. Using the study\'s own estimate makes the calculation uninformative. The estimate is approximately normal.', method: 'Type S and Type M error (Gelman and Carlin 2014), normal approximation.' };
    }
    case 'sample_size': {
      const m = need('sd');
      if (m.length) return lacking(m);
      if (i.effect === undefined && i.n === undefined) return lacking(['effect (for a sample size) or n (for a minimum detectable effect)']);
      if (i.effect === 0) return { error: 'effect must differ from zero.' };
      const power = i.power ?? 0.8;
      if (power <= alpha) return { error: 'power must exceed alpha.' };
      const r = sampleSize({ effect: i.effect, n_per_arm: i.n, sd: i.sd!, alpha, power, cluster_size: i.cluster_size ?? 1, icc: i.icc ?? 0 });
      const parts: string[] = [];
      if (r.n_per_arm !== undefined) parts.push(`Detecting an effect of ${i.effect} with ${pct(power)} power needs ${r.n_per_arm} units per arm.`);
      if (r.minimum_detectable_effect === null) parts.push(`With ${i.n} units per arm the effective sample is too small for this approximation.`);
      else if (r.minimum_detectable_effect !== undefined) parts.push(`With ${i.n} units per arm the minimum detectable effect is ${f(r.minimum_detectable_effect)}.`);
      if (r.design_effect > 1) parts.push(`Clustering multiplies the required sample by ${f(r.design_effect)}.`);
      return { kind: 'sample_size_variance', conclusion: parts.join(' '), result: r, assumes: 'Two equal arms, a comparison of means, and equal variances. With few clusters the true requirement is larger, so confirm by simulation.', method: 'Normal approximation with the correction of Guenther (1981) for the t test, and the design effect 1 + (m - 1) ICC.' };
    }
    case 'attenuation': {
      const m = need('estimate', 'kind', 'reliability_x');
      if (m.length) return lacking(m);
      if (i.kind === 'correlation' && Math.abs(i.estimate!) > 1) return { error: 'A correlation must lie between -1 and 1.' };
      const corrected = disattenuate(i.estimate!, i.kind!, i.reliability_x!, i.reliability_y ?? 1);
      const impossible = i.kind === 'correlation' && Math.abs(corrected) > 1;
      return { kind: 'measurement', conclusion: `The ${i.kind} corrected for unreliability is ${f(corrected)}, against ${i.estimate} observed.${impossible ? ' A correlation beyond 1 means a reliability is understated, the error is not classical, or sampling error is large.' : ''}`, result: { corrected, observed: i.estimate }, assumes: 'Classical measurement error, independent of true values and of the other variable. The slope correction holds for a single mismeasured regressor without other covariates. The standard error must be rescaled too, so the correction does not add significance.', method: 'Correction for attenuation (Spearman 1904).' };
    }
    case 'e_value': {
      const m = need('risk_ratio');
      if (m.length) return lacking(m);
      if ((i.ci_low !== undefined && i.ci_low > i.risk_ratio!) || (i.ci_high !== undefined && i.ci_high < i.risk_ratio!)) return { error: 'The confidence interval must contain the risk ratio.' };
      const r = eValue(i.risk_ratio!, i.ci_low, i.ci_high);
      return { kind: 'causality', conclusion: `An unmeasured confounder would need risk ratios of at least ${f(r.e_value)} with both treatment and outcome, beyond the measured covariates, to explain away the estimate${r.e_value_ci === undefined ? '' : r.e_value_ci === 1 ? '. The confidence interval already includes no effect' : `, and ${f(r.e_value_ci)} to move the confidence interval to include no effect`}.`, result: r, assumes: 'The estimate is a risk ratio. An odds or hazard ratio approximates one only when the outcome is rare. It addresses confounding only, not selection or measurement error.', method: 'E-value (VanderWeele and Ding 2017).' };
    }
    case 'robustness_value': {
      const m = need('statistic', 'df1');
      if (m.length) return lacking(m);
      if (i.df1! <= 1) return { error: 'df1 must exceed 1.' };
      const r = robustnessValue(i.statistic!, i.df1!, alpha);
      return { kind: 'causality', conclusion: `Unobserved confounders that explain ${pct(r.robustness_value)} of the residual variance of both treatment and outcome would reduce the estimate to zero. ${r.robustness_value_alpha > 0 ? `Explaining ${pct(r.robustness_value_alpha)} would make it nonsignificant at ${alpha}` : `The estimate is already nonsignificant at ${alpha}`}.`, result: r, assumes: 'A linear regression coefficient with its conventional t statistic and residual degrees of freedom. Judge the value against the strength of observed covariates, not against a fixed cutoff.', method: 'Robustness value (Cinelli and Hazlett 2020).' };
    }
    case 'missing_bounds': {
      const m = need('mean1', 'observed1', 'total1', 'mean0', 'observed0', 'total0', 'min', 'max');
      if (m.length) return lacking(m);
      const o = i as Required<StatisticInputs>;
      if (o.observed1 > o.total1 || o.observed0 > o.total0) return { error: 'Observed units cannot exceed total units.' };
      if (o.min >= o.max) return { error: 'min must be below max.' };
      if ([o.mean1, o.mean0].some((v) => v < o.min || v > o.max)) return { error: 'The means must lie between min and max.' };
      const r = missingBounds(o);
      const crosses = r.lower <= 0 && r.upper >= 0;
      return { kind: 'missing_data', conclusion: `The complete-case difference is ${f(r.complete_case)}. Whatever the missing outcomes are, the full-sample difference lies between ${f(r.lower)} and ${f(r.upper)}${crosses ? ', so missing data alone could account for its sign' : ', so its sign does not depend on the missing outcomes'}.`, result: r, assumes: 'The outcome cannot fall outside min and max. The bounds cover missing data only and exclude sampling error. Lee (2009) bounds are tighter when treatment moves attrition in one direction.', method: 'Worst-case bounds (Horowitz and Manski 2000).' };
    }
  }
}
