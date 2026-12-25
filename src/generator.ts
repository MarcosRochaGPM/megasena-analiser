import { randomInt } from 'node:crypto';
import { DRAW_SIZE } from './history.ts';
import { balls, sample } from './simulation.ts';

// Gerador de sorteio. Usa o gerador criptográfico do Node, alimentado pela entropia do sistema
// operacional: não há seed, histórico nem estado gravado que permita repetir ou prever um jogo.
// Os concursos comuns e a Mega da Virada sorteiam seis dezenas entre 60 da mesma forma, então
// a modalidade é só um rótulo da interface e da CLI.

export const MAX_GAMES = 20;
export const NO_GUARANTEE = 'O jogo gerado não é garantia de vitória. Todo jogo de seis dezenas tem a mesma chance de acertar a sena, 1 em 50.063.860, na Mega-Sena comum e na Mega da Virada.';

export function generateGames(count = 1): number[][] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_GAMES) {
    throw new RangeError(`Informe de 1 a ${MAX_GAMES} jogos.`);
  }
  const games = new Map<string, number[]>();
  while (games.size < count) {
    const game = sample(balls, DRAW_SIZE, bound => randomInt(bound)).sort((a, b) => a - b);
    games.set(game.join(' '), game);
  }
  return [...games.values()];
}
