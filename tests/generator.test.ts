import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { generateGames, MAX_GAMES, NO_GUARANTEE } from '../src/generator.ts';

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const run = promisify(execFile);

test('cada jogo tem seis dezenas distintas de 1 a 60 e não se repete no mesmo pedido', () => {
  const games = generateGames(MAX_GAMES);
  assert.equal(games.length, MAX_GAMES);
  assert.equal(new Set(games.map(String)).size, MAX_GAMES);
  for (const game of games) {
    assert.equal(new Set(game).size, 6);
    assert.ok(game.every(ball => Number.isInteger(ball) && ball >= 1 && ball <= 60));
    assert.deepEqual(game, [...game].sort((a, b) => a - b));
  }
  assert.equal(generateGames().length, 1);
  for (const count of [0, MAX_GAMES + 1, 1.5, NaN, '3' as unknown as number]) assert.throws(() => generateGames(count), RangeError);
});

test('as 60 dezenas saem com a mesma frequência', () => {
  const counts = Array<number>(61).fill(0);
  for (let i = 0; i < 1000; i++) for (const game of generateGames(20)) for (const ball of game) counts[ball]++;
  // Esperado 2.000 por dezena, desvio-padrão de 42,4. O limite de sete desvios não falha por azar.
  for (let ball = 1; ball <= 60; ball++) assert.ok(Math.abs(counts[ball] - 2000) < 300, `dezena ${ball}: ${counts[ball]}`);
});

test('cada execução gera jogos diferentes e a CLI e a página mostram o aviso', async () => {
  const outputs = await Promise.all([
    run(process.execPath, [cli, 'gerar', '--jogos', '20']),
    run(process.execPath, [cli, 'gerar', '--jogos', '20', '--virada']),
  ]);
  const games = outputs.map(({ stdout }) => stdout.match(/^ {2}(\d\d ?){6}$/gm) ?? []);
  assert.deepEqual(games.map(list => list.length), [20, 20]);
  assert.notDeepEqual(games[0], games[1]);
  assert.match(outputs[0].stdout, /\| Mega-Sena\n/);
  assert.match(outputs[1].stdout, /\| Mega da Virada\n/);
  for (const { stdout } of outputs) assert.ok(stdout.includes(NO_GUARANTEE));
  assert.ok(readFileSync(new URL('../web/gerador.html', import.meta.url), 'utf8').includes(NO_GUARANTEE));
});
