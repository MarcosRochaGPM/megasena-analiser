import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Contest } from '../src/history.ts';
import { chiSquareUpperTail, normalTwoSided, randomnessReport } from '../src/randomness.ts';
import { randomFor } from '../src/simulation.ts';

function uniformHistory(seed: string, size: number, forced?: number): Contest[] {
  const next = randomFor(seed, 'historico-sintetico');
  return Array.from({ length: size }, (_, index) => {
    const pool = Array.from({ length: 60 }, (_, i) => i + 1).filter(ball => ball !== forced);
    const draw = forced ? [forced] : [];
    while (draw.length < 6) draw.push(pool.splice(next(pool.length), 1)[0]);
    const date = new Date(Date.UTC(2000, 0, 1 + 3 * index)).toISOString().slice(0, 10);
    return { number: index + 1, date, numbers: draw.sort((a, b) => a - b) };
  });
}

test('as caudas da qui-quadrado e da normal batem com valores tabelados', () => {
  assert.ok(Math.abs(chiSquareUpperTail(3.841459, 1) - 0.05) < 1e-6);
  assert.ok(Math.abs(chiSquareUpperTail(18.307038, 10) - 0.05) < 1e-6);
  assert.ok(Math.abs(chiSquareUpperTail(77.930524, 59) - 0.05) < 1e-6);
  assert.ok(Math.abs(normalTwoSided(1.959964) - 0.05) < 1e-6);
  assert.ok(Math.abs(normalTwoSided(-2.575829) - 0.01) < 1e-6);
  assert.equal(chiSquareUpperTail(0, 5), 1);
});

test('em históricos uniformes a estatística das frequências segue a qui-quadrado com 59 gl', () => {
  const statistics: number[] = [];
  let rejected = 0;
  for (let run = 0; run < 300; run++) {
    const report = randomnessReport(uniformHistory(`uniforme-${run}`, 200), { simulations: 1, blocks: 0 });
    const frequency = report.tests.find(item => item.id === 'frequencias')!;
    statistics.push(frequency.statistic);
    if (frequency.p < 0.05) rejected++;
  }
  const mean = statistics.reduce((a, b) => a + b, 0) / statistics.length;
  assert.ok(Math.abs(mean - 59) < 2, `média ${mean}`);
  assert.ok(rejected >= 5 && rejected <= 30, `${rejected} rejeições em 300`);
});

test('uma dezena presente em todo sorteio derruba o teste de frequência', () => {
  const report = randomnessReport(uniformHistory('viciado', 300, 7), { simulations: 20, blocks: 3 });
  const frequency = report.tests.find(item => item.id === 'frequencias')!;
  assert.ok(frequency.pHolm < 1e-6);
  assert.equal(report.frequencies[6].count, 300);
  assert.equal(report.blocks.length, 3);
  assert.ok(report.blocks.every(block => block.p < 1e-6));
  assert.deepEqual(report.blocks.map(block => [block.from, block.through]), [[1, 100], [101, 200], [201, 300]]);
});

test('o relatório é reproduzível pela seed e valida o período e os blocos', () => {
  const history = uniformHistory('repetir', 250);
  const first = randomnessReport(history, { seed: 'a', simulations: 50 });
  assert.deepEqual(randomnessReport(history, { seed: 'a', simulations: 50 }), first);
  assert.equal(first.blocks.length, 2);
  assert.equal(first.tests.length, 7);
  for (const item of first.tests) {
    assert.ok(item.p > 0 && item.p <= 1 && item.pHolm >= item.p && item.pHolm <= 1, item.id);
  }
  assert.throws(() => randomnessReport(history.slice(0, 1)), RangeError);
  assert.throws(() => randomnessReport([history[0], history[2]]), RangeError);
  assert.throws(() => randomnessReport(history, { blocks: 3 }), /até 2 blocos/);
  assert.throws(() => randomnessReport(history, { simulations: 0 }), RangeError);
});
