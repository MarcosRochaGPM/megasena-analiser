export type Source = 'caixa' | 'exemplo';

export interface Contest {
  readonly number: number;
  readonly date: string;
  readonly numbers: readonly number[];
}

export const BALL_COUNT = 60;
export const DRAW_SIZE = 6;

export function parseContest(value: unknown): Contest {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Registro de concurso inválido.');
  }
  const { number, date, numbers } = value as Record<string, unknown>;
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 1) {
    throw new Error('Número de concurso inválido.');
  }

  const parsed = typeof date === 'string' ? new Date(`${date}T00:00:00Z`) : null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !parsed ||
      Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw new Error(`Concurso ${number}: data de sorteio inválida.`);
  }
  if (!Array.isArray(numbers) || numbers.length !== DRAW_SIZE ||
      !Array.from(numbers).every(n => Number.isInteger(n) && n >= 1 && n <= BALL_COUNT) ||
      new Set(numbers).size !== DRAW_SIZE) {
    throw new Error(`Concurso ${number}: esperadas seis dezenas distintas entre 1 e 60.`);
  }

  return { number, date, numbers: [...numbers].sort((a, b) => a - b) };
}
