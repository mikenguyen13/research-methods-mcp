// Rule-based checks of a Vega-Lite specification for design choices that mislead.

type Obj = Record<string, any>;
export interface ChartIssue { rule: string; severity: 'high' | 'medium' | 'low'; where: string; issue: string; fix: string }

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const COMPOSED = ['layer', 'hconcat', 'vconcat', 'concat'] as const;
const RAINBOW = /^(rainbow|sinebow|turbo)/i;

/** Lints a unit, layered, concatenated, faceted, or repeated Vega-Lite specification. */
export function lintChart(spec: Obj): { views: number; issues: ChartIssue[] } {
  const issues: ChartIssue[] = [];
  let views = 0;

  const visit = (node: Obj, where: string, inherited: Obj, data: unknown) => {
    const encoding: Obj = { ...inherited, ...(isObj(node.encoding) ? node.encoding : {}) };
    const rows = isObj(node.data) ? node.data.values : data;
    if (Array.isArray(node.layer)) {
      const scale = node.resolve?.scale;
      for (const ch of ['x', 'y']) {
        if (scale?.[ch] === 'independent') issues.push({ rule: 'dual_axis', severity: 'high', where, issue: `Two independent ${ch} scales share one panel, so where the series cross or how closely they move depends on arbitrary scaling.`, fix: 'Use separate panels, or index both series to a common base.' });
      }
    }
    let nested = false;
    for (const key of COMPOSED) {
      if (!Array.isArray(node[key])) continue;
      nested = true;
      node[key].forEach((child: unknown, i: number) => isObj(child) && visit(child, `${where}.${key}[${i}]`, encoding, rows));
    }
    if (isObj(node.spec)) {
      nested = true;
      if (node.resolve?.scale?.y === 'independent') issues.push({ rule: 'free_panel_scales', severity: 'medium', where, issue: 'Panels use different y scales, so equal heights do not mean equal values.', fix: 'Share the scale across panels, or state in the caption that scales differ.' });
      visit(node.spec, `${where}.spec`, encoding, rows);
    }
    if (!nested && node.mark !== undefined) {
      views++;
      lintUnit(node, encoding, where, rows);
    }
  };

  const lintUnit = (node: Obj, enc: Obj, where: string, rows: unknown) => {
    const mark: string = isObj(node.mark) ? String(node.mark.type) : String(node.mark);
    const push = (rule: string, severity: ChartIssue['severity'], issue: string, fix: string) => issues.push({ rule, severity, where, issue, fix });
    // For bars and areas only the axis that carries length must start at zero.
    const quantitative = (['x', 'y'] as const).filter((c) => isObj(enc[c]) && (enc[c].type === 'quantitative' || enc[c].aggregate) && !enc[c].bin);
    const orient = isObj(node.mark) ? node.mark.orient : undefined;
    const lengthAxis = orient === 'horizontal' ? 'x' : orient === 'vertical' ? 'y' : quantitative.length === 1 ? quantitative[0] : 'y';

    for (const ch of ['x', 'y'] as const) {
      const e = enc[ch];
      if (!isObj(e)) continue;
      const scale: Obj = isObj(e.scale) ? e.scale : {};
      const domain = Array.isArray(scale.domain) && scale.domain.length === 2 && scale.domain.every((v: unknown) => typeof v === 'number') ? (scale.domain as [number, number]) : undefined;
      const [lo, hi] = domain ? [Math.min(...domain), Math.max(...domain)] : [scale.domainMin, scale.domainMax];
      const log = ['log', 'symlog', 'pow', 'sqrt'].includes(scale.type);
      const isQuantitative = quantitative.includes(ch);
      const excludesZero = scale.zero === false || (typeof lo === 'number' && lo > 0) || (typeof hi === 'number' && hi < 0);

      if (isQuantitative && ch === lengthAxis && ['bar', 'area'].includes(mark) && !enc[`${ch}2`]) {
        if (log) push('nonlinear_length', 'high', `A ${mark} encodes value as length from a baseline, and a ${scale.type} scale has no meaningful zero baseline.`, 'Use points on the transformed scale, or a linear scale from zero.');
        else if (excludesZero) push('truncated_axis', 'high', `The ${ch} axis of a ${mark} chart does not start at zero, which exaggerates differences.`, 'Start the axis at zero, or switch to points with intervals if zero is not meaningful.');
      } else if (isQuantitative && log) {
        push('nonlinear_scale', 'low', `The ${ch} axis uses a ${scale.type} scale.`, 'State the scale in the axis title.');
      } else if (isQuantitative && mark === 'line' && ch === 'y' && excludesZero) {
        push('truncated_axis', 'low', 'The y axis of a line chart excludes zero. This can be legitimate, but it magnifies small changes.', 'State the range in the caption and choose it from a meaningful effect size.');
      }
      if (isQuantitative && (scale.reverse === true || e.sort === 'descending' || (domain && domain[0] > domain[1]))) push('inverted_axis', 'high', `The ${ch} axis runs from high to low, so an increase looks like a decrease.`, 'Use the conventional direction, or label the reversal prominently.');
      if (Array.isArray(rows) && typeof e.field === 'string' && !e.aggregate && isQuantitative) {
        const out = rows.filter((r) => isObj(r) && typeof r[e.field] === 'number' && ((typeof lo === 'number' && r[e.field] < lo) || (typeof hi === 'number' && r[e.field] > hi))).length;
        if (out) push('hidden_data', 'high', `${out} data value(s) of "${e.field}" fall outside the ${ch} axis domain.`, 'Widen the axis, or report how many points are not shown and why.');
      }
      if (e.title === null || e.axis === null || (isObj(e.axis) && (e.axis.title === null || e.axis.labels === false))) push('unlabeled_axis', 'medium', `The ${ch} axis has no title or labels.`, 'Name the variable and its unit.');
      if (['mean', 'average', 'median'].includes(e.aggregate) && ['bar', 'line', 'point'].includes(mark)) push('no_uncertainty', 'medium', `The chart shows a ${e.aggregate} of "${e.field ?? 'a variable'}" without its spread or sample size.`, 'Add an errorbar or errorband layer, say whether it is a standard deviation, standard error, or confidence interval, and report n. Ignore this if another layer already shows it.');
    }

    if (mark === 'arc') push('angle_encoding', 'low', 'A pie or donut encodes values as angles, which readers compare less accurately than positions.', 'Use a sorted bar or dot plot, unless there are only two or three parts of a whole.');
    if (isObj(node.mark) && node.mark.clip === true) push('clipped_marks', 'medium', 'Marks outside the axis range are clipped and disappear without notice.', 'Widen the axis or report what is not shown.');
    const color = enc.color ?? enc.fill;
    if (isObj(color)) {
      const scheme = isObj(color.scale) ? (isObj(color.scale.scheme) ? color.scale.scheme.name : color.scale.scheme) : undefined;
      if (typeof scheme === 'string' && RAINBOW.test(scheme)) push('rainbow_colormap', 'medium', `The "${scheme}" scheme creates visual boundaries that are not in the data and is hard to read with color vision deficiency.`, 'Use a perceptually uniform scheme such as viridis or cividis.');
    }
    for (const t of Array.isArray(node.transform) ? node.transform : []) {
      if (isObj(t) && (t.loess || t.regression)) push('fit_without_interval', 'low', 'A fitted line has no confidence band in this layer.', 'Show the raw points and an interval, and name the smoother and its settings.');
      if (isObj(t) && t.filter !== undefined) push('filtered_data', 'low', 'The chart filters the data before drawing it.', 'State the filter and the number of rows removed.');
    }
  };

  visit(spec, '$', {}, undefined);
  const rank = { high: 0, medium: 1, low: 2 };
  // A layer with an interval already answers the uncertainty rule.
  const text = JSON.stringify(spec);
  const hasInterval = /"(errorbar|errorband|boxplot)"/.test(text) || /"(ci0|ci1|stderr|stdev)"/.test(text);
  return { views, issues: issues.filter((i) => !(hasInterval && i.rule === 'no_uncertainty')).sort((a, b) => rank[a.severity] - rank[b.severity]) };
}
