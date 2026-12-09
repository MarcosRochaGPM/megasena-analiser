import { BALL_COUNT } from './history.ts';
import { logGamma } from './randomness.ts';

// Frequência com encolhimento: as contagens de cada dezena recebem uma priori Dirichlet simétrica
// de concentração α. A média a posteriori é (c + α/60) / (M + α), em que M é o total de dezenas
// observadas. α grande puxa tudo para 1/60; α pequeno confia nas contagens.

const grid = Array.from({ length: 81 }, (_, i) => 10 ** (i / 10));

// Log da verossimilhança marginal Dirichlet-multinomial, sem o coeficiente multinomial, que não depende de α.
function logMarginal(counts: ArrayLike<number>, total: number, alpha: number): number {
  const share = alpha / BALL_COUNT;
  let value = logGamma(alpha) - logGamma(alpha + total);
  for (let i = 0; i < BALL_COUNT; i++) value += logGamma(counts[i] + share) - logGamma(share);
  return value;
}

// Escolhe α por máxima verossimilhança marginal numa grade de 1 a 10⁸. Devolve Infinity quando
// nenhum α finito explica as contagens melhor que as 60 dezenas com a mesma chance.
export function estimateConcentration(counts: ArrayLike<number>): number {
  let total = 0;
  for (let i = 0; i < BALL_COUNT; i++) total += counts[i];
  if (total === 0) return Infinity;
  const uniform = total * Math.log(1 / BALL_COUNT);
  let best = Infinity;
  let bestValue = uniform;
  for (const alpha of grid) {
    const value = logMarginal(counts, total, alpha);
    if (value > bestValue + 1e-9) {
      best = alpha;
      bestValue = value;
    }
  }
  return best;
}

// Pesos proporcionais à média a posteriori, normalizados para média 1.
export function posteriorWeights(counts: ArrayLike<number>, alpha: number): number[] {
  if (!Number.isFinite(alpha)) return Array<number>(BALL_COUNT).fill(1);
  let total = 0;
  for (let i = 0; i < BALL_COUNT; i++) total += counts[i];
  const share = alpha / BALL_COUNT;
  return Array.from({ length: BALL_COUNT }, (_, i) => BALL_COUNT * (counts[i] + share) / (total + alpha));
}
