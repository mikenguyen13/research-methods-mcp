// The seven kinds of inferential error behind the `audit_inference` tool.
// Section ids and packages are data; test/smoke.ts fails if a section id is not in the index.

export const ERROR_IDS = ['measurement', 'data_generating_process', 'causality', 'sample_size_variance', 'missing_data', 'outliers', 'visualization'] as const;
export type ErrorId = (typeof ERROR_IDS)[number];

export interface InferenceError {
  id: ErrorId;
  name: string;
  /** How this error makes a conclusion wrong. */
  mistake: string;
  questions: string[];
  diagnostics: string[];
  remedies: string[];
  /** Checks this server can run itself. */
  checks: string[];
  packages: { r: string[]; python: string[] };
  sections: string[];
}

export const INFERENCE_ERRORS: InferenceError[] = [
  {
    id: 'measurement',
    name: 'Measurement',
    mistake: 'The variable does not capture the construct, or captures it with error. Classical error in a single regressor pulls its coefficient toward zero. Error in a control leaves residual confounding, and error correlated with treatment or outcome can bias in either direction.',
    questions: ['What construct does each variable stand for, and what else could move it?', 'Is reliability reported for this sample?', 'Is the error plausibly unrelated to treatment and outcome?', 'Do predictor and outcome come from the same respondent and survey?', 'Did the instrument, definition, or coding change over time or across groups?'],
    diagnostics: ['Omega or alpha, and confirmatory factor analysis for multi-item scales', 'Measurement invariance across groups or waves before comparing means', 'Agreement statistics for human or model-coded labels', 'Ceiling, floor, and heaping in the raw distribution'],
    remedies: ['Latent variable model', 'Correction for attenuation, SIMEX, or validation-sample correction', 'Instrument from a second independent measure'],
    checks: ['check_statistics with check "attenuation"', 'check_data for ceiling, floor, and heaping'],
    packages: { r: ['lavaan', 'semTools', 'psych', 'simex', 'mecor'], python: ['semopy', 'factor-analyzer', 'pingouin'] },
    sections: ['data_analysis:sec-endogeneity#sec-measurement-error', 'marketing_research:02-construct-vs-variable#attenuation-and-disattenuation-in-base-r', 'data_analysis:sec-survey-reliability#measurement-invariance', 'marketing_research:30-measurement-scales#common-method-bias'],
  },
  {
    id: 'data_generating_process',
    name: 'Data-generating process',
    mistake: 'The model assumes a process that did not produce the data: the wrong distribution or functional form, independence that does not hold, or a sample selected on something related to the outcome.',
    questions: ['How did a unit come to be in this data set, and who is absent?', 'What values can the outcome take (count, share, bounded, censored, many zeros)?', 'Are observations nested, repeated, or serially dependent?', 'Would data simulated from the fitted model look like the real data?'],
    diagnostics: ['Simulated residuals and posterior or parametric predictive checks', 'Dispersion and excess-zero checks for counts', 'Residuals against fitted values and each predictor', 'Comparison of the sample with its target population'],
    remedies: ['Generalized linear or mixed model that matches the outcome', 'Selection model or reweighting to the population', 'Simulation of the assumed process before estimation'],
    checks: ['check_data for skewness, dispersion, and zeros'],
    packages: { r: ['DHARMa', 'performance', 'DeclareDesign', 'binsreg'], python: ['statsmodels', 'binsreg'] },
    sections: ['data_analysis:sec-discrete-choice#overdispersion-and-the-negative-binomial', 'data_analysis:sec-discrete-choice#the-log-of-zero-problem', 'credit_score:chapters/03-data#survivorship-and-sample-selection-bias', 'data_analysis:sec-endogeneity#tobit-2-heckmans-sample-selection-model', 'data_analysis:sec-replication#generating-synthetic-data'],
  },
  {
    id: 'causality',
    name: 'Causality',
    mistake: 'An association is read as an effect. Confounding, reverse causality, conditioning on a collider or mediator, or interference can each produce the association without the claimed effect.',
    questions: ['What is the estimand, and which comparison identifies it?', 'What decided who was treated?', 'Could the outcome cause the treatment?', 'Is any control measured after treatment?', 'Does the wording claim more than the design supports?'],
    diagnostics: ['A causal graph with an explicit adjustment set', 'Placebo outcomes, placebo periods, and balance', 'The assumption test specific to the design', 'Sensitivity to an unobserved confounder'],
    remedies: ['A design whose assumption is defensible (use choose_method)', 'Bounds or sensitivity analysis when it is not', 'Associational wording when neither is possible'],
    checks: ['check_statistics with check "robustness_value" or "e_value"', 'choose_method for a design'],
    packages: { r: ['dagitty', 'ggdag', 'sensemakr', 'EValue', 'konfound'], python: ['dowhy', 'PySensemakr'] },
    sections: ['data_analysis:sec-directed-acyclic-graphs#good-and-bad-controls-a-checklist', 'data_analysis:sec-controls#bad-controls', 'data_analysis:sec-endogeneity#sec-reverse-causality', 'causalverse:articles/j_sensitivity#omitted-variable-bias-sensemakr'],
  },
  {
    id: 'sample_size_variance',
    name: 'Sample size and variance',
    mistake: 'Noise is read as signal, or uncertainty is understated. In an underpowered study the estimates that reach significance are exaggerated and can have the wrong sign. Ignored clustering or many untracked tests make intervals too narrow.',
    questions: ['What effect size would matter, and could this study detect it?', 'At what level was treatment assigned, and are standard errors clustered there?', 'How many clusters are there?', 'How many outcomes, subgroups, and specifications were tried?', 'Is a nonsignificant result being read as no effect?'],
    diagnostics: ['Power for an effect size taken from outside the study, not from its own estimate', 'Type S and Type M error', 'Reported means and p-values that can be reproduced from n and the test statistic'],
    remedies: ['Larger sample, or more clusters rather than larger clusters', 'Cluster-robust or wild cluster bootstrap inference', 'Multiple-testing correction and preregistration', 'Equivalence test for a claim of no effect'],
    checks: ['check_statistics with check "sample_size", "retrodesign", "p_value", or "grim"'],
    packages: { r: ['pwr', 'simr', 'Superpower', 'retrodesign', 'statcheck', 'scrutiny'], python: ['statsmodels', 'pingouin', 'statcheck'] },
    sections: ['data_analysis:sec-causal-inference#sec-statistical-conclusion-validity', 'data_analysis:sec-clustered-inference#sec-clu-sim-few', 'causalverse:articles/d_rct#the-multiple-testing-problem', 'data_analysis:sec-experimental-design#turning-the-sample-size-into-a-stopping-rule'],
  },
  {
    id: 'missing_data',
    name: 'Missing data',
    mistake: 'Units with missing values differ from the rest, so the analyzed sample no longer represents the target. Listwise deletion hides this, and single imputation also understates variance.',
    questions: ['How many rows were dropped at each step, and in which groups?', 'Why would a value be missing, and could the reason be the value itself?', 'Does attrition differ by treatment arm?', 'Are missing values coded as zero, 99, or an empty string?'],
    diagnostics: ['Missingness by variable, group, and time', 'Regression of a missingness indicator on observed covariates', "Little's test, which can reject MCAR but cannot establish MAR"],
    remedies: ['Multiple imputation that includes the outcome and is compatible with the analysis model', 'Inverse probability weighting', 'Bounds or a tipping-point analysis for values missing not at random'],
    checks: ['check_statistics with check "missing_bounds"', 'check_data for the missing share'],
    packages: { r: ['naniar', 'mice', 'smcfcs'], python: ['missingno', 'miceforest', 'statsmodels'] },
    sections: ['data_analysis:imputation-missing-data', 'ai_in_action:missing_data#sec-missing-data-mnar', 'ai_in_action:missing_data#sec-missing-data-little-test', 'causalverse:articles/j_sensitivity#lee-bounds'],
  },
  {
    id: 'outliers',
    name: 'Outliers and influence',
    mistake: 'A few observations drive the result, or genuine extreme values are deleted to obtain one. An outlying value need not be influential, and an influential one need not look outlying in a single variable.',
    questions: ['Does the conclusion survive dropping the most influential units?', 'Was the exclusion rule set before the results were seen?', 'Is each extreme value an error, a different population, or a genuine tail?', 'Is the winsorizing or trimming threshold reported and varied?'],
    diagnostics: ["Cook's distance, DFBETAS, and leverage", 'Leave-one-out estimates by unit and by cluster', 'Robust z scores based on the median and MAD'],
    remedies: ['Correct documented errors only', 'Robust or quantile regression', 'Model for heavy tails', 'Results with and without the flagged units'],
    checks: ['check_data for flagged values and their effect on the mean'],
    packages: { r: ['robustbase', 'performance', 'car', 'influence.ME'], python: ['statsmodels', 'pyod'] },
    sections: ['data_analysis:sec-sensitivity-robustness#sensitivity-to-outliers-and-influential-observations', 'ai_in_action:081-linear-regression-assumptions-diagnostics#influence-cooks-distance-and-dffits', 'ai_in_action:082-linear-regression-extensions#choosing-among-robust-methods', 'meta_analysis:sec-sensitivity#sec-sensitivity-concepts'],
  },
  {
    id: 'visualization',
    name: 'Data visualization',
    mistake: 'The figure suggests a pattern that the data do not support, or hides one that matters, through truncated or dual axes, missing uncertainty, overplotting, or bars that conceal the distribution.',
    questions: ['Do bars start at zero?', 'Do two y axes invite a comparison their scales created?', 'Do intervals say what they are (SD, SE, or CI) and what n is?', 'Are raw data visible, or only a summary?', 'Were points, periods, or groups left out?'],
    diagnostics: ['Plot the raw data beside the summary', 'Redraw with a zero baseline or a shared scale and see whether the message changes', 'Check the figure in grayscale and for color vision deficiency'],
    remedies: ['Dot plots with intervals in place of bars of means', 'Small multiples in place of dual axes', 'Binned scatter plots with the underlying sample size'],
    checks: ['check_chart on a Vega-Lite specification of the figure'],
    packages: { r: ['binsreg', 'ggblanket', 'vayr'], python: ['binsreg'] },
    sections: ['ai_in_action:057-data-visualization-principles', 'ai_in_action:057-data-visualization-principles#the-axis-truncation-and-dual-scales', 'ai_in_action:158-regression-metrics-rsquared#anscombes-quartet-and-hidden-misspecification', 'causalverse:articles/e_rd#binned-scatter-plot'],
  },
];

export function auditStudyText(study: string, materials?: string): string {
  return `Audit this study for the seven kinds of inferential error.\n\nStudy: ${study}\n${materials ? `Results, data, or figures: ${materials}\n` : ''}\n` +
    'Call audit_inference for the questions and diagnostics of each kind. Work through all seven: measurement, data-generating process, causality, sample size and variance, missing data, outliers, and visualization.\n\n' +
    'For each kind, give a status (problem found, at risk, no problem found, or cannot tell), the specific evidence in the study, how it could change the conclusion, and the next check. Use "cannot tell" and name the missing information instead of guessing. ' +
    'Where the study reports the numbers, run check_statistics, check_data, or check_chart rather than computing by hand. Do not send personal or confidential records to these tools; use local R or Python code from get_code for those.\n\n' +
    'Then rank the problems by how much they threaten the main conclusion, and end with a reference list from the cite tool for the sections you relied on.';
}
