import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';
import { randomFor } from './simulation.ts';
import type { Period } from './simulation.ts';

const balls = Array.from({ length: BALL_COUNT }, (_, i) => i + 1);
export const reportedFive = [1, 6, 24, 27, 28];
export const referenceSixth = 2;
const availableSixths = balls.filter(ball => !reportedFive.includes(ball));
const birthdaySixths = availableSixths.filter(ball => ball <= 31);
const oddSixths = availableSixths.filter(ball => ball % 2 === 1);
const sixthPools = {
  'fixed-six': [referenceSixth],
  'fixed-five-free': availableSixths,
  'fixed-five-calendar': birthdaySixths,
  'fixed-six-balanced': oddSixths.slice(0, 1),
  'fixed-five-odd': oddSixths,
};
const portfolioSize = 7;

export type ReportTactic = keyof typeof sixthPools | 'three-even' | 'no-consecutive';

interface DrawModel {
  inclusion: readonly number[];
  draw(uniforms: readonly number[]): number[];
}

export function choose(n: number, k: number): number {
  if (k < 0 || n < k) return 0;
  let value = 1;
  for (let i = 1; i <= k; i++) value = value * (n - i + 1) / i;
  return value;
}

// P(conjunto) é proporcional ao produto dos pesos. Prefixos e sufixos
// permitem calcular a probabilidade de inclusão de cada dezena.
export function weightedModel(weights: readonly number[], size: number): DrawModel {
  // suffix(i, count) fica na posição i·(size + 1) + count de um único vetor.
  const width = size + 1;
  const table = new Float64Array((weights.length + 1) * width);
  const at = (i: number, count: number) => i * width + count;
  table[at(weights.length, 0)] = 1;
  for (let i = weights.length - 1; i >= 0; i--) {
    table[at(i, 0)] = 1;
    for (let count = 1; count <= size; count++) {
      table[at(i, count)] = table[at(i + 1, count)] + weights[i] * table[at(i + 1, count - 1)];
    }
  }
  const suffix = (i: number, count: number) => table[at(i, count)];

  const total = suffix(0, size);
  const prefix = new Float64Array(width);
  prefix[0] = 1;
  const inclusion = weights.map((weight, i) => {
    let products = 0;
    for (let count = 0; count < size; count++) products += prefix[count] * table[at(i + 1, size - 1 - count)];
    for (let count = size; count > 0; count--) prefix[count] += weight * prefix[count - 1];
    return weight * products / total;
  });

  return {
    inclusion,
    draw(uniforms) {
      const generated: number[] = [];
      let remaining = size;
      for (let i = 0; i < weights.length && remaining > 0; i++) {
        const probability = weights[i] * suffix(i + 1, remaining - 1) / suffix(i, remaining);
        if (uniforms[i] < probability) {
          generated.push(i + 1);
          remaining--;
        }
      }
      return generated;
    },
  };
}

export function weightedDraw(weights: readonly number[], uniforms: readonly number[], size: number) {
  const model = weightedModel(weights, size);
  return { inclusion: model.inclusion, generated: model.draw(uniforms) };
}

function uniformSubset(pool: readonly number[], uniforms: readonly number[], size: number): number[] {
  return weightedDraw(pool.map(() => 1), uniforms, size).generated.map(index => pool[index - 1]);
}

const compressedPool = balls.slice(0, BALL_COUNT - DRAW_SIZE + 1);
const odd = balls.filter(ball => ball % 2 === 1);
const even = balls.filter(ball => ball % 2 === 0);
const chooseThree = weightedModel(odd.map(() => 1), 3);
const chooseSeparated = weightedModel(compressedPool.map(() => 1), DRAW_SIZE);

function separatedSets(length: number, count: number): number {
  return choose(length - count + 1, count);
}

const separatedInclusion = balls.map(ball => {
  const left = Math.max(0, ball - 2);
  const right = Math.max(0, BALL_COUNT - ball - 1);
  let count = 0;
  for (let pickedLeft = 0; pickedLeft < DRAW_SIZE; pickedLeft++) {
    count += separatedSets(left, pickedLeft) * separatedSets(right, DRAW_SIZE - 1 - pickedLeft);
  }
  return count / separatedSets(BALL_COUNT, DRAW_SIZE);
});

export function reportedTacticModel(method: ReportTactic): DrawModel {
  if (method === 'three-even') {
    return {
      inclusion: balls.map(() => DRAW_SIZE / BALL_COUNT),
      draw: uniforms => [
        ...chooseThree.draw(uniforms.slice(0, odd.length)).map(index => odd[index - 1]),
        ...chooseThree.draw(uniforms.slice(odd.length)).map(index => even[index - 1]),
      ].sort((a, b) => a - b),
    };
  }
  if (method === 'no-consecutive') {
    // Deslocar a i-ésima dezena de um conjunto comprimido por i-1
    // enumera todos os conjuntos separados, cada um exatamente uma vez.
    return {
      inclusion: separatedInclusion,
      draw: uniforms => chooseSeparated.draw(uniforms).map((number, index) => number + index),
    };
  }

  const pool = sixthPools[method];
  return {
    inclusion: balls.map(ball => reportedFive.includes(ball) ? 1 : Number(pool.includes(ball)) / pool.length),
    draw: uniforms => [...reportedFive, pool[Math.floor(uniforms[0] * pool.length)]].sort((a, b) => a - b),
  };
}

export function reportedTacticDraw(method: ReportTactic, uniforms: readonly number[]) {
  const model = reportedTacticModel(method);
  return { inclusion: model.inclusion, generated: model.draw(uniforms) };
}

function overlapCounts(poolSize: number): number[] {
  return Array.from({ length: DRAW_SIZE + 1 }, (_, hits) => choose(poolSize, hits) * choose(BALL_COUNT - poolSize, DRAW_SIZE - hits));
}

function lowerTail(contests: number, poolSize: number, observed: number): number {
  const total = choose(BALL_COUNT, DRAW_SIZE);
  const perContest = overlapCounts(poolSize).slice(0, poolSize + 1).map(count => count / total);
  let distribution = new Float64Array(observed + 1);
  let next = new Float64Array(observed + 1);
  distribution[0] = 1;
  for (let i = 0; i < contests; i++) {
    next.fill(0);
    for (let value = 0; value <= Math.min(observed, i * poolSize); value++) {
      for (let hits = 0; hits < perContest.length && value + hits <= observed; hits++) {
        next[value + hits] += distribution[value] * perContest[hits];
      }
    }
    [distribution, next] = [next, distribution];
  }
  return Math.min(1, distribution.reduce((acc, probability) => acc + probability, 0));
}

type PreviousNumbers = (previous: Contest) => readonly number[] | undefined;
type Repetition = { contests: number; exposures: number; observed: number; expected: number; rate: number; lowerTail: number };

function repetitionRange(history: readonly Contest[], from: number, through: number, size: number, previousNumbers: PreviousNumbers): Repetition | null {
  let contests = 0;
  let observed = 0;
  for (let index = from - 1; index < through; index++) {
    const previous = previousNumbers(history[index - 1]);
    if (!previous) continue;
    contests++;
    observed += previous.filter(ball => history[index].numbers.includes(ball)).length;
  }
  if (!contests) return null;
  const exposures = contests * size;
  return { contests, exposures, observed, expected: exposures * DRAW_SIZE / BALL_COUNT, rate: observed / exposures, lowerTail: lowerTail(contests, size, observed) };
}

export function repetitionCheck(history: readonly Contest[], period: Period, order: ReadonlyMap<number, readonly number[]>) {
  const all: PreviousNumbers = previous => previous.numbers;
  const lastTwo: PreviousNumbers = previous => order.get(previous.number)?.slice(-2);
  const phases = (size: number, previous: PreviousNumbers) => ({
    fit: repetitionRange(history, period.from, period.fitThrough, size, previous),
    test: repetitionRange(history, period.fitThrough + 1, period.through, size, previous),
    total: repetitionRange(history, period.from, period.through, size, previous),
  });
  return {
    all: phases(DRAW_SIZE, all),
    lastTwo: phases(2, lastTwo),
    allHistory: repetitionRange(history, 2, period.through, DRAW_SIZE, all),
  };
}

function coverageExpectation() {
  const totalTickets = choose(BALL_COUNT, DRAW_SIZE);
  const hitCounts = overlapCounts(DRAW_SIZE);
  let atMost = 0;
  const uniformCdf = hitCounts.map(count => {
    atMost += count;
    return choose(atMost, portfolioSize) / choose(totalTickets, portfolioSize);
  });
  const closureCounts = overlapCounts(portfolioSize);
  return {
    uniform: {
      bestHits: uniformCdf.slice(0, DRAW_SIZE).reduce((acc, p) => acc + 1 - p, 0),
      fourOrMore: 1 - uniformCdf[3],
    },
    closure: {
      bestHits: closureCounts.reduce((acc, count, hits) => acc + count * hits, 0) / totalTickets,
      fourOrMore: closureCounts.slice(4).reduce((acc, count) => acc + count, 0) / totalTickets,
    },
  };
}

export function portfolioComparison(history: readonly Contest[], period: Period, seed: string) {
  const byContest = history.slice(period.from - 1, period.through).map(contest => {
    const next = randomFor(seed, `laercio/fechamento/concurso=${contest.number}`);
    const draw = (size: number) => uniformSubset(balls, balls.map(() => next(2 ** 32) / 2 ** 32), size);
    const pool = draw(portfolioSize);
    const closure = pool.map(excluded => pool.filter(ball => ball !== excluded));
    const unique = new Map<string, number[]>();
    while (unique.size < portfolioSize) {
      const ticket = draw(DRAW_SIZE);
      unique.set(ticket.join(','), ticket);
    }
    const uniform = [...unique.values()];
    const best = (tickets: number[][]) => Math.max(...tickets.map(ticket => ticket.filter(ball => contest.numbers.includes(ball)).length));
    return { number: contest.number, pool, closure, uniform, bestClosure: best(closure), bestUniform: best(uniform) };
  });
  const summary = (rows: typeof byContest, field: 'bestClosure' | 'bestUniform') => ({
    bestHits: rows.reduce((total, row) => total + row[field], 0) / rows.length,
    fourOrMore: rows.filter(row => row[field] >= 4).length,
  });
  const fit = byContest.filter(contest => contest.number <= period.fitThrough);
  const test = byContest.filter(contest => contest.number > period.fitThrough);
  return {
    ticketsPerContest: portfolioSize,
    expected: coverageExpectation(),
    uniform: { fit: summary(fit, 'bestUniform'), test: summary(test, 'bestUniform') },
    closure: { fit: summary(fit, 'bestClosure'), test: summary(test, 'bestClosure') },
    byContest,
  };
}
