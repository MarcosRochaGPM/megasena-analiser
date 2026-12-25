import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';
import { choose, finiteCorrection } from './randomness.ts';
import { balls, randomFor, sample } from './simulation.ts';

// Mega da Virada: conta as dezenas dos sorteios de fim de ano e compara as repetições com
// históricos do mesmo tamanho sorteados ao acaso.

export const FIRST_VIRADA = 2009;
export const VIRADA_SEED = 'virada-1';
export const DEFAULT_VIRADA_SIMULATIONS = 10_000;
export const MAX_VIRADA_SIMULATIONS = 100_000;

const inclusion = DRAW_SIZE / BALL_COUNT;

// O sorteio é em 31/12, mas pode atrasar: o de 2025 (concurso 2955) saiu em 01/01/2026.
// Antes de 2009 havia concursos comuns em 31/12.
export function viradaYear(date: string): number | null {
  const calendarYear = Number(date.slice(0, 4));
  const year = date.endsWith('-12-31') ? calendarYear : date.endsWith('-01-01') ? calendarYear - 1 : 0;
  return year >= FIRST_VIRADA ? year : null;
}

export function viradaContests(history: readonly Contest[]): (Contest & { year: number })[] {
  const editions = new Map<number, Contest & { year: number }>();
  for (const contest of history) {
    const year = viradaYear(contest.date);
    if (year !== null && !editions.has(year)) editions.set(year, { ...contest, year });
  }
  return [...editions.values()];
}

function countBalls(draws: readonly (readonly number[])[]): number[] {
  const counts = Array<number>(BALL_COUNT + 1).fill(0);
  for (const draw of draws) for (const ball of draw) counts[ball]++;
  return counts;
}

export type ViradaMeasureId = 'campea' | 'ausentes' | 'viradas-com-repeticao' | 'repeticoes' | 'dispersao';

function measure(draws: readonly (readonly number[])[]): Record<ViradaMeasureId, number> {
  const counts = countBalls(draws).slice(1);
  const expected = draws.length * inclusion;
  const repeats = draws.slice(1).map((draw, i) => draw.filter(ball => draws[i].includes(ball)).length);
  return {
    campea: Math.max(...counts),
    ausentes: counts.filter(count => count === 0).length,
    'viradas-com-repeticao': repeats.filter(count => count > 0).length,
    repeticoes: repeats.reduce((sum, count) => sum + count, 0),
    dispersao: counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0) / finiteCorrection,
  };
}

const measures: readonly { id: ViradaMeasureId; name: string; description: string }[] = [
  { id: 'campea', name: 'Vezes que saiu a dezena mais sorteada', description: 'Maior contagem entre as 60 dezenas.' },
  { id: 'ausentes', name: 'Dezenas que nunca saíram', description: 'Quantas das 60 não apareceram em nenhuma virada.' },
  { id: 'viradas-com-repeticao', name: 'Viradas com dezena do ano anterior', description: 'Viradas que repetiram pelo menos uma dezena da virada anterior.' },
  { id: 'repeticoes', name: 'Dezenas repetidas do ano anterior', description: 'Total de dezenas que voltaram na virada seguinte.' },
  { id: 'dispersao', name: 'Desigualdade entre as dezenas', description: 'Qui-quadrado das 60 contagens. Quanto maior, mais as repetições se concentram em poucas dezenas.' },
];

export interface ViradaMeasure {
  id: ViradaMeasureId;
  name: string;
  description: string;
  observed: number;
  mean: number;
  range95: [number, number];
  // Fração dos históricos simulados com valor igual ou maior que o observado.
  atLeast: number;
}

export interface ViradaOptions {
  seed?: string;
  simulations?: number;
}

export function viradaReport(history: readonly Contest[], options: ViradaOptions = {}) {
  const { seed = VIRADA_SEED, simulations = DEFAULT_VIRADA_SIMULATIONS } = options;
  if (!Number.isInteger(simulations) || simulations < 1 || simulations > MAX_VIRADA_SIMULATIONS) {
    throw new RangeError(`Informe entre 1 e ${MAX_VIRADA_SIMULATIONS} simulações.`);
  }
  const contests = viradaContests(history);
  const n = contests.length;
  if (n < 2) {
    throw new RangeError('O histórico oficial local tem menos de duas Megas da Virada. Atualize os concursos na aba Experimentos ou com npm run mega -- importar.');
  }

  const draws = contests.map(contest => contest.numbers);
  const observed = measure(draws);
  const simulated = Array.from({ length: simulations }, (_, simulation) => {
    const next = randomFor(seed, `virada/simulacao=${simulation + 1}`);
    return measure(Array.from({ length: n }, () => sample(balls, DRAW_SIZE, next)));
  });
  const comparisons: ViradaMeasure[] = measures.map(item => {
    const values = simulated.map(result => result[item.id]).sort((a, b) => a - b);
    const quantile = (p: number) => values[Math.round(p * (simulations - 1))];
    return {
      ...item,
      observed: observed[item.id],
      mean: values.reduce((sum, value) => sum + value, 0) / simulations,
      range95: [quantile(0.025), quantile(0.975)],
      atLeast: values.filter(value => value >= observed[item.id] - 1e-9).length / simulations,
    };
  });

  // Ranking por número de aparições. O esperado soma a binomial das 60 dezenas; o grupo do topo inclui a cauda.
  const counts = countBalls(draws);
  const top = observed.campea;
  const binomial = (k: number) => choose(n, k) * inclusion ** k * (1 - inclusion) ** (n - k);
  const ranking = Array.from({ length: top + 1 }, (_, i) => {
    const count = top - i;
    let share = binomial(count);
    if (count === top) for (let k = top + 1; k <= n; k++) share += binomial(k);
    return { count, balls: balls.filter(ball => counts[ball] === count), expected: BALL_COUNT * share };
  });

  return {
    seed, simulations,
    editions: contests.map(({ year, number, date, numbers }, i) => ({
      year, contest: number, date, numbers, repeated: i === 0 ? [] : numbers.filter(ball => draws[i - 1].includes(ball)),
    })),
    comparisons,
    ranking,
  };
}

export type ViradaReport = ReturnType<typeof viradaReport>;
