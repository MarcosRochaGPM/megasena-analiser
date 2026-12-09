import type { Store } from './database.ts';
import { DEMOGRAPHIC_SERIES } from './demographics.ts';
import type { DemographicCache } from './demographics.ts';
import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';
import { portfolioComparison, repetitionCheck, reportedTacticModel, weightedModel } from './laercio-tactics.ts';
import type { ReportTactic } from './laercio-tactics.ts';
import { estimateConcentration, posteriorWeights } from './shrinkage.ts';
import { randomFor } from './simulation.ts';
import type { Period } from './simulation.ts';
import orderSnapshot from '../research/laercio-ordem-caixa.json' with { type: 'json' };

export { weightedDraw } from './laercio-tactics.ts';

export const LAERCIO_STUDY = 'laercio';
export const LAERCIO_PERIOD = { from: 2997, fitThrough: 3066, through: 3096 } as const;
export const LAERCIO_SEED = 'laercio-1';
export const MAX_LAERCIO_SEEDS = 256;

export function isLaercioSeedCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_LAERCIO_SEEDS;
}

export function laercioPeriod(from: number = LAERCIO_PERIOD.from, through: number = LAERCIO_PERIOD.through, fitThrough?: number): Period {
  return { from, through, fitThrough: fitThrough ?? from + Math.floor((through - from + 1) * 0.7) - 1 };
}

type DemographicFeature = 'nascimentos' | 'idades' | 'obitos' | 'feriados';
type Feature = DemographicFeature | 'recente' | 'historico' | 'anterior' | 'ultimasNaOrdem';
type Coefficients = Partial<Record<Feature, number>>;
interface Formula {
  name: string;
  coefficients: Coefficients;
  mixed?: boolean;
  method?: ReportTactic;
  model?: 'dirichlet';
}

const balls = Array.from({ length: BALL_COUNT }, (_, i) => i + 1);
const theoreticalMean = DRAW_SIZE ** 2 / BALL_COUNT;
// Brier das 60 inclusões no uniforme: seis dezenas sorteadas com (1 − 0,1)² e 54 com 0,1².
export const UNIFORM_BRIER = DRAW_SIZE * (1 - DRAW_SIZE / BALL_COUNT) ** 2 + (BALL_COUNT - DRAW_SIZE) * (DRAW_SIZE / BALL_COUNT) ** 2;
export const LAERCIO_VERSION = 6;
const days2024 = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const days2026 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const dayMs = 86_400_000;
const demographicPenalty = { nascimentos: -0.18, idades: -0.18, obitos: -0.18, feriados: -0.18 };
const uniformFormula: Formula = { name: 'Uniforme', coefficients: {} };
const parityFormulas = [
  { name: 'Seis fixas · três pares e três ímpares', coefficients: {}, method: 'fixed-six-balanced' },
  { name: 'Cinco fixas · sexta ímpar variável', coefficients: {}, method: 'fixed-five-odd' },
] as const satisfies readonly Formula[];

// Grade definida antes da leitura das pontuações. O multiplicador é aplicado no log do peso.
const baseFormulas: readonly Formula[] = [
  uniformFormula,
  { name: 'Quentes · 25 anteriores', coefficients: { recente: 0.45 } },
  { name: 'Frias · 25 anteriores', coefficients: { recente: -0.45 } },
  { name: 'Quentes · 100 anteriores', coefficients: { historico: 0.45 } },
  { name: 'Frias · 100 anteriores', coefficients: { historico: -0.45 } },
  { name: 'Evitar datas de nascimento', coefficients: { nascimentos: -0.45 } },
  { name: 'Evitar idades mais numerosas', coefficients: { idades: -0.45 } },
  { name: 'Evitar números associados aos óbitos', coefficients: { obitos: -0.45 } },
  { name: 'Evitar datas de feriados', coefficients: { feriados: -0.45 } },
  { name: 'Demografia · reduzir peso', coefficients: demographicPenalty },
  { name: 'Demografia · aumentar peso', coefficients: { nascimentos: 0.18, idades: 0.18, obitos: 0.18, feriados: 0.18 } },
  { name: 'Demografia + quentes · 25', coefficients: { ...demographicPenalty, recente: 0.45 }, mixed: true },
  { name: 'Demografia + frias · 25', coefficients: { ...demographicPenalty, recente: -0.45 }, mixed: true },
  { name: 'Demografia + quentes · 100', coefficients: { ...demographicPenalty, historico: 0.45 }, mixed: true },
  { name: 'Demografia + frias · 100', coefficients: { ...demographicPenalty, historico: -0.45 }, mixed: true },
  { name: 'Demografia + frias · 25 e 100', coefficients: { ...demographicPenalty, recente: -0.225, historico: -0.225 }, mixed: true },
  { name: 'Preferir datas de nascimento', coefficients: { nascimentos: 0.45 } },
  { name: 'Repetir seis fixas', coefficients: {}, method: 'fixed-six' },
  { name: 'Cinco fixas, sexta livre', coefficients: {}, method: 'fixed-five-free' },
  { name: 'Cinco fixas, sexta de calendário', coefficients: {}, method: 'fixed-five-calendar' },
  { name: 'Três pares e três ímpares', coefficients: {}, method: 'three-even' },
  { name: 'Sem dezenas consecutivas', coefficients: {}, method: 'no-consecutive' },
  { name: 'Reduzir peso das seis anteriores', coefficients: { anterior: -0.45 } },
  ...parityFormulas,
  { name: 'Frequência bayesiana · histórico completo', coefficients: {}, model: 'dirichlet' },
];
const lastInOrderFormula: Formula = { name: 'Reduzir peso das duas últimas na saída', coefficients: { ultimasNaOrdem: -0.45 } };

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function standardized(values: readonly number[]): number[] {
  const mean = sum(values) / values.length;
  const sd = Math.sqrt(sum(values.map(value => (value - mean) ** 2)) / values.length);
  return values.map(value => sd === 0 ? 0 : Math.max(-2, Math.min(2, (value - mean) / sd)));
}

function dailyByMonth(values: Record<string, number>): number[] {
  return days2024.map((days, index) => values[index + 1] / days);
}

function demographicFeatures(cache: DemographicCache, firstDate: string) {
  const sources = Object.fromEntries(Object.entries(DEMOGRAPHIC_SERIES).map(([key, series]) => [key, cache.series(series)]));
  if (Object.values(sources).some(item => item.published >= firstDate)) {
    throw new RangeError('O início do período deve ser posterior à publicação das séries demográficas em cache.');
  }
  const dailyBirths = dailyByMonth(sources.births.values);
  const dailyDeaths = dailyByMonth(sources.deaths.values);
  const yearBirthsPerDay = sum(Object.values(sources.births.values)) / 366;
  const yearDeathsPerDay = sum(Object.values(sources.deaths.values)) / 366;
  const birthDay = standardized(balls.map(day => sum(dailyBirths.filter((_, month) => day <= days2026[month]))));
  const birthMonth = standardized(balls.map(number => dailyBirths[number - 1] ?? 0));
  const deathMonth = standardized(balls.map(number => dailyDeaths[number - 1] ?? 0));
  const age = standardized(balls.map(number => number < 18 ? 0 : sources.population.values[number - 4]));
  const holidays = Object.keys(sources.holidays.values).map(date => ({
    timestamp: Date.parse(date), month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)),
  }));

  function features(date: string): Record<DemographicFeature, number[]> {
    const day = Number(date.slice(8, 10));
    const month = Number(date.slice(5, 7));
    const birthRatio = dailyBirths[month - 1] / yearBirthsPerDay;
    const deathRatio = dailyDeaths[month - 1] / yearDeathsPerDay;
    const timestamp = Date.parse(date);
    const activeHolidays = holidays.map(holiday => ({
      ...holiday, weight: Math.max(0, 1 - Math.abs(timestamp - holiday.timestamp) / (4 * dayMs)),
    })).filter(holiday => holiday.weight > 0);

    return {
      nascimentos: balls.map((number, i) => 0.6 * birthDay[i] + 0.25 * birthMonth[i] +
        birthRatio * (0.75 * Number(number === day) + 0.4 * Number(number === month))),
      idades: age,
      obitos: balls.map((number, i) => 0.5 * deathMonth[i] +
        deathRatio * (0.75 * Number(number === day) + 0.4 * Number(number === month))),
      feriados: balls.map(number => sum(activeHolidays.map(holiday =>
        holiday.weight * (Number(holiday.day === number) + 0.5 * Number(holiday.month === number))))),
    };
  }

  return { features, sources: Object.values(sources).map(({ published, source }) => ({ published, source })) };
}

export function recentFrequencies(history: readonly Contest[], index: number, window: number): number[] {
  const counts = balls.map(() => 0);
  for (const contest of history.slice(index - window, index)) {
    for (const ball of contest.numbers) counts[ball - 1]++;
  }
  const probability = DRAW_SIZE / BALL_COUNT;
  const sd = Math.sqrt(window * probability * (1 - probability));
  return counts.map(count => Math.max(-2, Math.min(2, (count - window * probability) / sd)));
}

function verifiedOrders(history: readonly Contest[], from: number, through: number) {
  const snapshot = orderSnapshot.orders as Record<string, number[] | undefined>;
  const orders = new Map<number, readonly number[]>();
  for (const contest of history.slice(from - 2, through - 1)) {
    const order = snapshot[contest.number];
    if (order?.length === DRAW_SIZE && [...order].sort((a, b) => a - b).every((ball, i) => ball === contest.numbers[i])) {
      orders.set(contest.number, order);
    }
  }
  return orders;
}

interface Score {
  expectedHits: number;
  brier: number;
  hits: number;
  generated: number[];
  sampledHits: number;
  zeroCount: number;
}

function sampleSummary(hits: number, zeros: number, draws: number) {
  return { hits, zeros, draws, mean: hits / draws, zeroRate: zeros / draws };
}

function studySeeds(seed: string, count: number): string[] {
  if (!isLaercioSeedCount(count)) throw new RangeError(`Informe uma quantidade de seeds entre 1 e ${MAX_LAERCIO_SEEDS}.`);
  return Array.from({ length: count }, (_, index) => index === 0 ? seed : `${seed}:${index + 1}`);
}

function scoreContest(contest: Contest, seeds: readonly string[], models: readonly ReturnType<typeof weightedModel>[]) {
  const uniforms = seeds.map(sampleSeed => {
    const next = randomFor(sampleSeed, `laercio/concurso=${contest.number}`);
    return balls.map(() => next(2 ** 32) / 2 ** 32);
  });
  const observed = new Set(contest.numbers);
  const countHits = (numbers: readonly number[]) => numbers.filter(ball => observed.has(ball)).length;
  const scores: Score[] = models.map(model => {
    const generated = model.draw(uniforms[0]);
    const hits = countHits(generated);
    let sampledHits = hits;
    let zeroCount = Number(hits === 0);
    for (let index = 1; index < uniforms.length; index++) {
      const sample = countHits(model.draw(uniforms[index]));
      sampledHits += sample;
      zeroCount += Number(sample === 0);
    }
    return {
      expectedHits: sum(contest.numbers.map(ball => model.inclusion[ball - 1])),
      brier: sum(model.inclusion.map((probability, i) => (probability - Number(observed.has(i + 1))) ** 2)),
      hits, generated, sampledHits, zeroCount,
    };
  });
  return { contest, scores };
}

function meanInterval(values: readonly number[]) {
  const mean = sum(values) / values.length;
  const standardError = values.length < 2 ? null
    : Math.sqrt(sum(values.map(value => (value - mean) ** 2)) / (values.length * (values.length - 1)));
  return { mean, approximate95: standardError === null ? null : [mean - 1.96 * standardError, mean + 1.96 * standardError] };
}

// As seeds repetem os mesmos concursos, então cada concurso conta como uma observação no intervalo.
// A diferença para o uniforme é pareada por concurso, com a média das seeds de cada um.
function pairedSampleDelta(scores: readonly Score[], baseline: readonly Score[], seedCount: number) {
  return {
    contests: scores.length,
    mean: meanInterval(scores.map((score, i) => (score.sampledHits - baseline[i].sampledHits) / seedCount)),
    zeroRate: meanInterval(scores.map((score, i) => (score.zeroCount - baseline[i].zeroCount) / seedCount)),
  };
}

function summary(scores: readonly Score[], seedCount: number, baseline?: readonly Score[]) {
  const { mean: expected, approximate95 } = meanInterval(scores.map(score => score.expectedHits));
  const brier = meanInterval(scores.map(score => score.brier));
  return {
    expected,
    delta: expected - theoreticalMean,
    approximate95,
    brier: { ...brier, delta: brier.mean - UNIFORM_BRIER, skill: 1 - brier.mean / UNIFORM_BRIER },
    sampleHits: sum(scores.map(score => score.hits)),
    sampled: sampleSummary(
      sum(scores.map(score => score.sampledHits)),
      sum(scores.map(score => score.zeroCount)),
      scores.length * seedCount,
    ),
    sampledVsUniform: baseline ? pairedSampleDelta(scores, baseline, seedCount) : null,
  };
}

export const DEFAULT_SELECTION_SIMULATIONS = 200;
export const MAX_SELECTION_SIMULATIONS = 2000;

export function studyLaercio(history: readonly Contest[], cache: DemographicCache, seed: string, period: Period, seedCount = 1,
  selectionSimulations = DEFAULT_SELECTION_SIMULATIONS) {
  if (!Number.isInteger(selectionSimulations) || selectionSimulations < 0 || selectionSimulations > MAX_SELECTION_SIMULATIONS) {
    throw new RangeError(`Informe de 0 a ${MAX_SELECTION_SIMULATIONS} simulações da escolha.`);
  }
  const { from, fitThrough, through } = period;
  if (![from, fitThrough, through].every(Number.isSafeInteger) ||
      from <= 100 || fitThrough <= from || fitThrough >= through - 1 || history.length < through) {
    throw new RangeError('Informe um período com 100 concursos anteriores disponíveis e pelo menos dois concursos em cada fase.');
  }
  const seeds = studySeeds(seed, seedCount);
  const first = history[from - 1];
  if (!history.slice(from - 1, through).every(contest => contest.date.startsWith('2026-'))) {
    throw new RangeError('Use concursos de 2026 no modo Ajuste e teste, que usa as séries demográficas desse ano.');
  }
  const { features, sources } = demographicFeatures(cache, first.date);
  const orders = verifiedOrders(history, from, through);
  const formulas = orders.size === through - from + 1 ? [...baseFormulas, lastInOrderFormula] : baseFormulas;
  const rules = formulas.map(formula => ({
    terms: Object.entries(formula.coefficients) as [Feature, number][],
    tactic: formula.method ? reportedTacticModel(formula.method) : undefined,
    dirichlet: formula.model === 'dirichlet',
  }));

  // Contagens acumuladas antes de cada concurso e α estimado só com os concursos anteriores ao período.
  const prefixCache = new WeakMap<readonly Contest[], { prefix: Float64Array; alpha: number }>();
  function prefixFor(source: readonly Contest[]) {
    let entry = prefixCache.get(source);
    if (!entry) {
      const prefix = new Float64Array((through + 1) * BALL_COUNT);
      for (let index = 0; index < through; index++) {
        prefix.copyWithin((index + 1) * BALL_COUNT, index * BALL_COUNT, (index + 1) * BALL_COUNT);
        for (const ball of source[index].numbers) prefix[(index + 1) * BALL_COUNT + ball - 1]++;
      }
      const alpha = estimateConcentration(prefix.subarray((from - 1) * BALL_COUNT, from * BALL_COUNT));
      entry = { prefix, alpha };
      prefixCache.set(source, entry);
    }
    return entry;
  }
  function dirichletModel(source: readonly Contest[], index: number) {
    const { prefix, alpha } = prefixFor(source);
    return weightedModel(posteriorWeights(prefix.subarray(index * BALL_COUNT, (index + 1) * BALL_COUNT), alpha), DRAW_SIZE);
  }

  const historyFeatures: readonly Feature[] = ['recente', 'historico', 'anterior', 'ultimasNaOrdem'];
  const dependsOnHistory = rules.map(({ terms, tactic, dirichlet }) => dirichlet || (!tactic && terms.some(([feature]) => historyFeatures.includes(feature))));
  const fixedByDate = new Map<string, ReturnType<typeof weightedModel>[]>();

  function weighted(terms: readonly [Feature, number][], signals: Record<Feature, number[]>) {
    const weights = Array<number>(BALL_COUNT);
    for (let i = 0; i < BALL_COUNT; i++) {
      let exponent = 0;
      for (const [feature, coefficient] of terms) exponent += coefficient * signals[feature][i];
      weights[i] = Math.exp(exponent);
    }
    return weightedModel(weights, DRAW_SIZE);
  }

  // Fórmulas que dependem só da data (demografia, táticas fixas e uniforme) são calculadas uma vez por data.
  function modelsFor(source: readonly Contest[], index: number, sourceOrders: ReadonlyMap<number, readonly number[]>) {
    const { date } = source[index];
    let fixed = fixedByDate.get(date);
    if (!fixed) {
      const signals = features(date) as Record<Feature, number[]>;
      fixed = rules.map(({ terms, tactic }, r) => dependsOnHistory[r] ? null! : tactic ?? weighted(terms, signals));
      fixedByDate.set(date, fixed);
    }
    const previous = source[index - 1];
    const lastTwo = sourceOrders.get(previous.number)?.slice(-2) ?? [];
    let signals: Record<Feature, number[]> | undefined;
    return rules.map(({ terms, dirichlet }, r) => {
      if (!dependsOnHistory[r]) return fixed[r];
      if (dirichlet) return dirichletModel(source, index);
      signals ??= {
        ...features(date),
        recente: recentFrequencies(source, index, 25),
        historico: recentFrequencies(source, index, 100),
        anterior: balls.map(ball => Number(previous.numbers.includes(ball))),
        ultimasNaOrdem: balls.map(ball => Number(lastTwo.includes(ball))),
      };
      return weighted(terms, signals);
    });
  }

  function scoreRange(start: number, end: number) {
    return history.slice(start - 1, end).map(contest => scoreContest(contest, seeds, modelsFor(history, contest.number - 1, orders)));
  }

  // Repete ajuste, escolha e teste em históricos uniformes sintéticos com as mesmas datas.
  // Mostra quanto a melhor fórmula do ajuste costuma parecer boa só por ter sido escolhida entre várias.
  function selectionCheck(observedFit: number, observedTest: number) {
    const fitSkills: number[] = [];
    const testSkills: number[] = [];
    for (let simulation = 1; simulation <= selectionSimulations; simulation++) {
      const next = randomFor(seed, `laercio/selecao/simulacao=${simulation}`);
      const synthetic = history.slice(0, through).map(contest => contest);
      const syntheticOrders = new Map<number, readonly number[]>();
      for (let index = 0; index < through; index++) {
        const pool = [...balls];
        const order = Array.from({ length: DRAW_SIZE }, () => pool.splice(next(pool.length), 1)[0]);
        syntheticOrders.set(index + 1, order);
        synthetic[index] = { ...history[index], numbers: [...order].sort((a, b) => a - b) };
      }
      const totals = (start: number, end: number) => {
        const brier = rules.map(() => 0);
        for (let index = start - 1; index < end; index++) {
          const observed = new Set(synthetic[index].numbers);
          modelsFor(synthetic, index, syntheticOrders).forEach((model, m) => {
            for (let i = 0; i < BALL_COUNT; i++) brier[m] += (model.inclusion[i] - Number(observed.has(i + 1))) ** 2;
          });
        }
        // Arredonda para que empates exatos com o uniforme não dependam da ordem das somas.
        return brier.map(total => Math.round((1 - total / (end - start + 1) / UNIFORM_BRIER) * 1e12) / 1e12);
      };
      const fitSkill = totals(from, fitThrough);
      const best = fitSkill.indexOf(Math.max(...fitSkill));
      fitSkills.push(fitSkill[best]);
      testSkills.push(totals(fitThrough + 1, through)[best]);
    }
    const describe = (values: number[], observed: number) => {
      const sorted = [...values].sort((a, b) => a - b);
      return {
        observed,
        mean: sum(values) / values.length,
        percentile95: sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)],
        p: (values.filter(value => value >= observed).length + 1) / (values.length + 1),
      };
    };
    return { simulations: selectionSimulations, fit: describe(fitSkills, observedFit), test: describe(testSkills, observedTest) };
  }

  const fit = scoreRange(from, fitThrough);
  const fitted = formulas.map((formula, index) => ({ ...formula, index, fit: summary(fit.map(row => row.scores[index]), seedCount, fit.map(row => row.scores[0])) }))
    .sort((a, b) => a.fit.brier.mean - b.fit.brier.mean);
  const selected = fitted[0].name;
  const selectedMix = fitted.find(formula => formula.mixed)!.name;
  const test = scoreRange(fitThrough + 1, through);
  const selectedTest = summary(test.map(row => row.scores[fitted[0].index]), seedCount);
  return {
    version: LAERCIO_VERSION, scoring: 'brier' as const, seed, seeds, period, sources, selected, selectedMix, theoreticalMean, uniformBrier: UNIFORM_BRIER,
    formulas: fitted.map(formula => ({ ...formula, test: summary(test.map(row => row.scores[formula.index]), seedCount, test.map(row => row.scores[0])) })),
    byContest: [...fit, ...test],
    repetition: { ...repetitionCheck(history, period, orders), orderSource: orderSnapshot.source },
    portfolios: portfolioComparison(history, period, seed),
    selection: selectionSimulations > 0 ? selectionCheck(fitted[0].fit.brier.skill, selectedTest.brier.skill) : null,
  };
}

export type LaercioReport = ReturnType<typeof studyLaercio>;

type TestRange = Pick<Period, 'from' | 'through'>;

export function studyLaercioParity(contests: readonly Contest[], seed: string, { from, through }: TestRange, seedCount = 1) {
  if (![from, through].every(Number.isSafeInteger) || from < 1 || through < from ||
      contests.length !== through - from + 1 || contests.some((contest, index) => contest.number !== from + index)) {
    throw new RangeError('Informe um período contínuo de concursos oficiais disponíveis no histórico.');
  }
  const seeds = studySeeds(seed, seedCount);
  const formulas = [uniformFormula, ...parityFormulas];
  const models = [weightedModel(balls.map(() => 1), DRAW_SIZE), ...parityFormulas.map(formula => reportedTacticModel(formula.method))];
  const byContest = contests.map(contest => scoreContest(contest, seeds, models));
  return {
    version: LAERCIO_VERSION, mode: 'parity' as const, scoring: 'brier' as const, seed, seeds, period: { from, through, fitThrough: null }, theoreticalMean, uniformBrier: UNIFORM_BRIER,
    formulas: formulas.map((formula, index) => ({
      ...formula, index, test: summary(byContest.map(row => row.scores[index]), seedCount, byContest.map(row => row.scores[0])),
    })),
    byContest,
  };
}

export type LaercioSavedReport = LaercioReport | ReturnType<typeof studyLaercioParity>;

export function loadLaercioReport(store: Store, id: number): LaercioSavedReport {
  const report = store.researchReport(LAERCIO_STUDY, id) as LaercioSavedReport;
  if ('mode' in report) return report;
  if (report.seeds) return report;

  // Estudos das versões anteriores guardavam uma amostra por concurso.
  const phases = [
    report.byContest.filter(row => row.contest.number <= report.period.fitThrough),
    report.byContest.filter(row => row.contest.number > report.period.fitThrough),
  ];
  report.seeds = [report.seed];
  for (const row of report.byContest) {
    for (const score of row.scores) {
      score.sampledHits = score.hits;
      score.zeroCount = Number(score.hits === 0);
    }
  }
  for (const formula of report.formulas) {
    for (const [index, target] of [formula.fit, formula.test].entries()) {
      const rows = phases[index];
      const zeros = rows.filter(row => row.scores[formula.index].hits === 0).length;
      target.sampled = sampleSummary(target.sampleHits, zeros, rows.length);
    }
  }
  return report;
}

export function runLaercio(store: Store, cache: DemographicCache, seed: string, seedCount = 1, period: Period = LAERCIO_PERIOD,
  selectionSimulations = DEFAULT_SELECTION_SIMULATIONS) {
  const report = studyLaercio(store.history('caixa', period.through), cache, seed, period, seedCount, selectionSimulations);
  const id = store.saveResearchRun(LAERCIO_STUDY, seed, period, report);
  return { id, report };
}

export function runLaercioParity(store: Store, seed: string, seedCount: number, range: TestRange) {
  const report = studyLaercioParity(store.history('caixa', range.through, range.from), seed, range, seedCount);
  const id = store.saveResearchRun(LAERCIO_STUDY, seed, report.period, report);
  return { id, report };
}
