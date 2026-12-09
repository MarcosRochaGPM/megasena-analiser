import type { Contest } from './history.ts';

// Valores inventados para demonstrar a CLI sem acessar a CAIXA.
const draws = [
  [1, 2, 3, 4, 5, 6],
  [1, 7, 13, 19, 25, 31],
  [1, 2, 14, 20, 26, 32],
  [7, 8, 9, 10, 11, 12],
  [1, 2, 3, 13, 14, 15],
  [2, 8, 16, 24, 32, 40],
  [1, 3, 5, 17, 29, 41],
  [4, 12, 20, 28, 36, 44],
  [1, 2, 16, 28, 42, 56],
  [9, 18, 27, 36, 45, 54],
];

export const EXAMPLE_CONTESTS: readonly Contest[] = draws.map((numbers, index) => ({
  number: index + 1,
  date: `2099-01-${String(index + 1).padStart(2, '0')}`,
  numbers,
}));
