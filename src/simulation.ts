import { createHash } from 'node:crypto';
import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';

export const STRATEGIES = ['uniforme', 'data-20h', 'frequencia'] as const;
export type Strategy = typeof STRATEGIES[number];
export const ENGINE_VERSION = 2;

export interface Period {
  readonly from: number;
  readonly through: number;
  readonly fitThrough: number;
}

export interface Result {
  readonly strategy: Strategy;
  readonly contest: number;
  readonly generated: readonly number[];
  readonly hits: number;
}

export const balls: readonly number[] = Array.from({ length: BALL_COUNT }, (_, index) => index + 1);
const uint32Range = 2 ** 32;

// Mulberry32 com estado de 32 bits. A rejeição elimina o viés do módulo.
export function randomFor(seed: string, key: string): (bound: number) => number {
  let state = createHash('sha256').update(JSON.stringify([seed, key])).digest().readUInt32LE(0);
  return bound => {
    const limit = uint32Range - (uint32Range % bound);
    let value: number;
    do {
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), state | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      value = (mixed ^ (mixed >>> 14)) >>> 0;
    } while (value >= limit);
    return value % bound;
  };
}

// Gerador de System.Random do Delphi: RandSeed := RandSeed * $08088405 + 1 e
// Random(n) = (Cardinal(RandSeed) * n) shr 32, com aritmética de 32 bits.
export class DelphiRandom {
  seed: number;

  constructor(randSeed: number) {
    this.seed = randSeed >>> 0;
  }

  next(range: number): number {
    this.seed = (Math.imul(this.seed, 0x08088405) + 1) >>> 0;
    return Math.floor(this.seed * range / 2 ** 32);
  }

  // Random sem argumento: valor em [0, 1).
  float(): number {
    this.seed = (Math.imul(this.seed, 0x08088405) + 1) >>> 0;
    return this.seed / 2 ** 32;
  }
}

// Como no BitBtn2Click do Delphi 7: mSec: Word := Trunc(StrToDateTime(data + ' 20:00:00') * 86400).
// O TDateTime conta dias desde 30/12/1899, então o produto são os segundos desde essa data.
// Com {$R-}, a atribuição a Word guarda só os 16 bits baixos. A conta em ponto flutuante dá o
// valor exato para todas as datas de 1996 a 2030.
const tDateTimeEpoch = Date.UTC(1899, 11, 30);
export function delphiSeedAt20h(date: string): number {
  const days = (Date.parse(`${date}T00:00:00Z`) - tDateTimeEpoch) / 86_400_000;
  return (days * 86_400 + 20 * 3_600) % 65_536;
}

// Usa a semente uma vez e sorteia RandomFrom(aDEZENAS), ou seja, Random(60) + 1, até reunir seis dezenas distintas.
// O Delphi redefinia RandSeed antes de cada dezena e chamava Randomize em seguida; veja o README.
export function delphiDraw(date: string): number[] {
  const random = new DelphiRandom(delphiSeedAt20h(date));
  const drawn = new Set<number>();
  while (drawn.size < DRAW_SIZE) drawn.add(random.next(BALL_COUNT) + 1);
  return [...drawn];
}

export function sample(pool: readonly number[], size: number, random: (bound: number) => number): number[] {
  const shuffled = [...pool];
  for (let i = 0; i < size; i++) {
    const index = i + random(shuffled.length - i);
    [shuffled[i], shuffled[index]] = [shuffled[index], shuffled[i]];
  }
  return shuffled.slice(0, size);
}

function mostFrequent(counts: Uint32Array, random: (bound: number) => number): number[] {
  const ranked = [...balls].sort((a, b) => counts[b] - counts[a]);
  const cutoff = counts[ranked[DRAW_SIZE - 1]];
  const above = ranked.filter(number => counts[number] > cutoff);
  const tied = ranked.filter(number => counts[number] === cutoff);
  return [...above, ...sample(tied, DRAW_SIZE - above.length, random)];
}

export function evaluate(history: readonly Contest[], seed: string, period: Period): Result[] {
  const { from, through, fitThrough } = period;
  if (![from, through, fitThrough].every(Number.isSafeInteger) ||
      from < 1 || fitThrough < from || fitThrough >= through || through > history.length) {
    throw new Error('Período inválido. Informe concursos existentes com início ≤ fim do ajuste < fim do teste.');
  }

  const results: Result[] = [];
  const counts = new Uint32Array(BALL_COUNT + 1);
  for (const [index, contest] of history.slice(0, through).entries()) {
    const { number, date } = contest;
    if (number !== index + 1 || (index > 0 && date < history[index - 1].date)) {
      throw new Error(`Histórico fora de ordem ou com lacuna no concurso ${number}.`);
    }

    if (number >= from) {
      const contestKey = `concurso=${number}`;
      const predictions = {
        uniforme: sample(balls, DRAW_SIZE, randomFor(seed, contestKey)),
        'data-20h': delphiDraw(date),
        frequencia: mostFrequent(counts, randomFor(seed, contestKey)),
      };
      for (const strategy of STRATEGIES) {
        const generated = predictions[strategy].sort((a, b) => a - b);
        const hits = generated.filter(number => contest.numbers.includes(number)).length;
        results.push({ strategy, contest: number, generated, hits });
      }
    }

    // O resultado deste concurso só passa a fazer parte do histórico depois da simulação.
    for (const number of contest.numbers) counts[number]++;
  }
  return results;
}
