import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';
import { randomFor } from './simulation.ts';

// Testes de aleatoriedade aplicados diretamente aos sorteios oficiais. Cada teste compara
// uma estatística do recorte com a distribuição esperada de um sorteio uniforme sem reposição.

export const RANDOMNESS_VERSION = 1;
export const DEFAULT_SIMULATIONS = 500;
export const MAX_SIMULATIONS = 5000;
export const MAX_BLOCKS = 20;
const MIN_BLOCK_SIZE = 100;

const balls = Array.from({ length: BALL_COUNT }, (_, i) => i + 1);
const inclusion = DRAW_SIZE / BALL_COUNT;
// Covariância entre as contagens de duas dezenas num mesmo sorteio sem reposição.
export const finiteCorrection = (BALL_COUNT - DRAW_SIZE) / (BALL_COUNT - 1);
const pairCount = BALL_COUNT * (BALL_COUNT - 1) / 2;

export type TestId = 'frequencias' | 'paridade' | 'baixas' | 'consecutivas' | 'soma' | 'repeticao' | 'pares';

export interface RandomnessTest {
  id: TestId;
  name: string;
  method: 'qui-quadrado' | 'z' | 'monte-carlo';
  statistic: number;
  df: number | null;
  observed: number;
  expected: number;
  p: number;
  pHolm: number;
  description: string;
}

export interface BallFrequency { ball: number; count: number; expected: number; z: number }
export interface BlockFrequency { from: number; through: number; contests: number; statistic: number; p: number }

export function choose(n: number, k: number): number {
  if (k < 0 || n < k) return 0;
  let value = 1;
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
  return value;
}

export function logGamma(x: number): number {
  // Aproximação de Lanczos (g = 7, n = 9), precisão próxima de 1e-15 para x > 0.
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let sum = c[0];
  for (let i = 1; i < 9; i++) sum += c[i] / (x + i);
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(sum);
}

// Função gama incompleta regularizada superior Q(a, x), por série ou fração contínua.
function upperGamma(a: number, x: number): number {
  if (x <= 0) return 1;
  const prefix = Math.exp(-x + a * Math.log(x) - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let total = term;
    for (let n = 1; n < 1000 && Math.abs(term) > Math.abs(total) * 1e-15; n++) {
      term *= x / (a + n);
      total += term;
    }
    return Math.max(0, 1 - prefix * total);
  }
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return Math.min(1, prefix * h);
}

export function chiSquareUpperTail(statistic: number, df: number): number {
  return upperGamma(df / 2, statistic / 2);
}

export function normalTwoSided(z: number): number {
  // erfc(|z|/√2) = 2·Q(1/2, z²/2).
  return Math.min(1, upperGamma(0.5, z * z / 2));
}

function hypergeometric(successes: number): number[] {
  const total = choose(BALL_COUNT, DRAW_SIZE);
  return Array.from({ length: DRAW_SIZE + 1 }, (_, k) =>
    choose(successes, k) * choose(BALL_COUNT - successes, DRAW_SIZE - k) / total);
}

// Agrupa categorias vizinhas até que cada uma tenha frequência esperada de pelo menos cinco.
function groupedChiSquare(observed: readonly number[], expected: readonly number[]) {
  const groups: { observed: number; expected: number }[] = [];
  let current = { observed: 0, expected: 0 };
  for (let i = 0; i < observed.length; i++) {
    current.observed += observed[i];
    current.expected += expected[i];
    if (current.expected >= 5) {
      groups.push(current);
      current = { observed: 0, expected: 0 };
    }
  }
  if (current.expected > 0) {
    if (groups.length) {
      groups[groups.length - 1].observed += current.observed;
      groups[groups.length - 1].expected += current.expected;
    } else groups.push(current);
  }
  const statistic = groups.reduce((sum, group) => sum + (group.observed - group.expected) ** 2 / group.expected, 0);
  const df = groups.length - 1;
  return { statistic, df, p: df > 0 ? chiSquareUpperTail(statistic, df) : 1 };
}

// A soma de (c − E)² / E tem esperança 54 com 60 dezenas e seis por sorteio.
// O fator 59/54 leva a estatística à distribuição qui-quadrado com 59 graus de liberdade.
function frequencyStatistic(contests: readonly Contest[]) {
  const counts = new Float64Array(BALL_COUNT + 1);
  for (const contest of contests) for (const ball of contest.numbers) counts[ball]++;
  const expected = contests.length * inclusion;
  const pearson = balls.reduce((sum, ball) => sum + (counts[ball] - expected) ** 2 / expected, 0);
  const statistic = pearson / finiteCorrection;
  return { counts, expected, statistic, p: chiSquareUpperTail(statistic, BALL_COUNT - 1) };
}

function pairIndex(a: number, b: number): number {
  // a < b, ambos de 1 a 60.
  return (a - 1) * (2 * BALL_COUNT - a) / 2 + (b - a - 1);
}

function pairStatistic(draws: readonly (readonly number[])[]): number {
  const counts = new Uint32Array(pairCount);
  for (const draw of draws) {
    for (let i = 0; i < DRAW_SIZE; i++) {
      for (let j = i + 1; j < DRAW_SIZE; j++) {
        const [a, b] = draw[i] < draw[j] ? [draw[i], draw[j]] : [draw[j], draw[i]];
        counts[pairIndex(a, b)]++;
      }
    }
  }
  const expected = draws.length / choose(BALL_COUNT, 2) * choose(DRAW_SIZE, 2);
  let statistic = 0;
  for (const count of counts) statistic += (count - expected) ** 2 / expected;
  return statistic;
}

function uniformDraws(seed: string, simulation: number, size: number): number[][] {
  const next = randomFor(seed, `aleatoriedade/simulacao=${simulation}`);
  const pool = [...balls];
  return Array.from({ length: size }, () => {
    for (let i = 0; i < DRAW_SIZE; i++) {
      const index = i + next(BALL_COUNT - i);
      [pool[i], pool[index]] = [pool[index], pool[i]];
    }
    return pool.slice(0, DRAW_SIZE);
  });
}

function holm(pValues: readonly number[]): number[] {
  const order = pValues.map((p, index) => ({ p, index })).sort((a, b) => a.p - b.p);
  const adjusted = Array<number>(pValues.length);
  let running = 0;
  order.forEach(({ p, index }, rank) => {
    running = Math.max(running, Math.min(1, (pValues.length - rank) * p));
    adjusted[index] = running;
  });
  return adjusted;
}

export interface RandomnessOptions {
  seed?: string;
  simulations?: number;
  blocks?: number;
}

export function randomnessReport(contests: readonly Contest[], options: RandomnessOptions = {}) {
  const { seed = 'aleatoriedade-1', simulations = DEFAULT_SIMULATIONS } = options;
  if (contests.length < 2 || contests.some((contest, index) => index > 0 && contest.number !== contests[index - 1].number + 1)) {
    throw new RangeError('Informe um período contínuo com pelo menos dois concursos.');
  }
  if (!Number.isInteger(simulations) || simulations < 1 || simulations > MAX_SIMULATIONS) {
    throw new RangeError(`Informe entre 1 e ${MAX_SIMULATIONS} simulações.`);
  }
  const maxBlocks = Math.min(MAX_BLOCKS, Math.floor(contests.length / MIN_BLOCK_SIZE));
  const blocks = options.blocks ?? Math.min(6, maxBlocks);
  if (!Number.isInteger(blocks) || blocks < 0 || blocks > maxBlocks) {
    throw new RangeError(`Este período comporta até ${maxBlocks} blocos de pelo menos ${MIN_BLOCK_SIZE} concursos.`);
  }

  const n = contests.length;
  const tests: Omit<RandomnessTest, 'pHolm'>[] = [];

  const frequency = frequencyStatistic(contests);
  const sd = Math.sqrt(n * inclusion * (1 - inclusion));
  const frequencies: BallFrequency[] = balls.map(ball => ({
    ball, count: frequency.counts[ball], expected: frequency.expected, z: (frequency.counts[ball] - frequency.expected) / sd,
  }));
  const spread = frequencies.reduce((max, row) => Math.max(max, Math.abs(row.count - row.expected)), 0);
  tests.push({
    id: 'frequencias', name: 'Frequência das 60 dezenas', method: 'qui-quadrado',
    statistic: frequency.statistic, df: BALL_COUNT - 1, observed: spread, expected: 0, p: frequency.p,
    description: 'Compara quantas vezes cada dezena saiu com a mesma frequência esperada para todas. O valor observado é o maior desvio absoluto de uma dezena.',
  });

  for (const [id, name, isTarget, description] of [
    ['paridade', 'Pares por sorteio', (ball: number) => ball % 2 === 0, 'Distribuição de 0 a 6 dezenas pares por sorteio contra a hipergeométrica. O valor observado é a média de pares.'],
    ['baixas', 'Dezenas de 1 a 30 por sorteio', (ball: number) => ball <= 30, 'Distribuição de 0 a 6 dezenas entre 1 e 30 por sorteio contra a hipergeométrica. O valor observado é a média dessas dezenas.'],
  ] as const) {
    const observed = Array<number>(DRAW_SIZE + 1).fill(0);
    for (const contest of contests) observed[contest.numbers.filter(isTarget).length]++;
    const expected = hypergeometric(BALL_COUNT / 2).map(p => p * n);
    const grouped = groupedChiSquare(observed, expected);
    const mean = observed.reduce((sum, count, k) => sum + count * k, 0) / n;
    tests.push({ id, name, method: 'qui-quadrado', statistic: grouped.statistic, df: grouped.df, observed: mean, expected: DRAW_SIZE / 2, p: grouped.p, description });
  }

  const noConsecutive = choose(BALL_COUNT - DRAW_SIZE + 1, DRAW_SIZE) / choose(BALL_COUNT, DRAW_SIZE);
  const withConsecutive = contests.filter(contest => contest.numbers.some((ball, i) => i > 0 && ball - contest.numbers[i - 1] === 1)).length;
  const consecutiveZ = (withConsecutive - n * (1 - noConsecutive)) / Math.sqrt(n * noConsecutive * (1 - noConsecutive));
  tests.push({
    id: 'consecutivas', name: 'Sorteios com dezenas consecutivas', method: 'z',
    statistic: consecutiveZ, df: null, observed: withConsecutive, expected: n * (1 - noConsecutive), p: normalTwoSided(consecutiveZ),
    description: 'Conta os sorteios com pelo menos um par de dezenas vizinhas, como 14 e 15.',
  });

  const meanSum = DRAW_SIZE * (BALL_COUNT + 1) / 2;
  const sumVariance = DRAW_SIZE * (BALL_COUNT ** 2 - 1) / 12 * finiteCorrection;
  const totalSum = contests.reduce((sum, contest) => sum + contest.numbers.reduce((a, b) => a + b, 0), 0);
  const sumZ = (totalSum - n * meanSum) / Math.sqrt(n * sumVariance);
  tests.push({
    id: 'soma', name: 'Soma das seis dezenas', method: 'z',
    statistic: sumZ, df: null, observed: totalSum / n, expected: meanSum, p: normalTwoSided(sumZ),
    description: 'Compara a soma média das dezenas por sorteio com 183, a média de um sorteio uniforme.',
  });

  let repeats = 0;
  for (let i = 1; i < n; i++) repeats += contests[i].numbers.filter(ball => contests[i - 1].numbers.includes(ball)).length;
  const repeatMean = DRAW_SIZE * inclusion;
  const repeatVariance = DRAW_SIZE * inclusion * (1 - inclusion) * finiteCorrection;
  const repeatZ = (repeats - (n - 1) * repeatMean) / Math.sqrt((n - 1) * repeatVariance);
  tests.push({
    id: 'repeticao', name: 'Dezenas repetidas do concurso anterior', method: 'z',
    statistic: repeatZ, df: null, observed: repeats, expected: (n - 1) * repeatMean, p: normalTwoSided(repeatZ),
    description: 'Soma as dezenas que repetem o concurso imediatamente anterior dentro do recorte.',
  });

  const pairs = pairStatistic(contests.map(contest => contest.numbers));
  let asExtreme = 0;
  let simulatedTotal = 0;
  for (let simulation = 1; simulation <= simulations; simulation++) {
    const value = pairStatistic(uniformDraws(seed, simulation, n));
    simulatedTotal += value;
    if (value >= pairs) asExtreme++;
  }
  tests.push({
    id: 'pares', name: 'Frequência dos 1.770 pares de dezenas', method: 'monte-carlo',
    statistic: pairs, df: null, observed: pairs, expected: simulatedTotal / simulations, p: (asExtreme + 1) / (simulations + 1),
    description: `Mede a dispersão das contagens de cada par de dezenas. O p vem de ${simulations} históricos uniformes simulados com a seed.`,
  });

  const adjusted = holm(tests.map(test => test.p));
  const blockRows: BlockFrequency[] = [];
  for (let b = 0; b < blocks; b++) {
    const slice = contests.slice(Math.floor(b * n / blocks), Math.floor((b + 1) * n / blocks));
    const { statistic, p } = frequencyStatistic(slice);
    blockRows.push({ from: slice[0].number, through: slice[slice.length - 1].number, contests: slice.length, statistic, p });
  }

  return {
    version: RANDOMNESS_VERSION,
    seed, simulations,
    period: { from: contests[0].number, through: contests[n - 1].number, contests: n, firstDate: contests[0].date, lastDate: contests[n - 1].date },
    tests: tests.map((test, index) => ({ ...test, pHolm: adjusted[index] })) as RandomnessTest[],
    frequencies,
    blocks: blockRows,
  };
}

export type RandomnessReport = ReturnType<typeof randomnessReport>;
