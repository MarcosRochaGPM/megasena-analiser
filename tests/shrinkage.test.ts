import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateConcentration, posteriorWeights } from '../src/shrinkage.ts';
import { randomFor } from '../src/simulation.ts';

test('contagens iguais ou uniformes levam a concentração infinita e pesos iguais', () => {
  assert.equal(estimateConcentration(Array(60).fill(50)), Infinity);
  assert.equal(estimateConcentration(Array(60).fill(0)), Infinity);
  assert.deepEqual(posteriorWeights(Array(60).fill(50), Infinity), Array(60).fill(1));
  // Sorteios uniformes sem reposição são menos dispersos que a multinomial: o α costuma ser infinito e, quando não é, os pesos ficam entre 1 e a frequência bruta.
  let infinite = 0;
  let largest = 0;
  for (let run = 0; run < 40; run++) {
    const next = randomFor(`encolhimento-${run}`, 'contagens');
    const counts = Array<number>(60).fill(0);
    for (let draw = 0; draw < 500; draw++) {
      const pool = Array.from({ length: 60 }, (_, i) => i);
      for (let k = 0; k < 6; k++) counts[pool.splice(next(pool.length), 1)[0]]++;
    }
    const alpha = estimateConcentration(counts);
    if (alpha === Infinity) infinite++;
    // O encolhimento nunca afasta uma dezena de 1 mais do que a frequência bruta.
    posteriorWeights(counts, alpha).forEach((weight, i) => {
      largest = Math.max(largest, Math.abs(weight - 1) - Math.abs(60 * counts[i] / 3000 - 1));
    });
  }
  assert.ok(infinite >= 20, `${infinite} de 40`);
  assert.ok(largest <= 1e-12, `peso além da frequência bruta: ${largest}`);
});

test('contagens muito dispersas pedem pouca concentração e os pesos seguem a média a posteriori', () => {
  const counts = Array.from({ length: 60 }, (_, i) => i < 10 ? 400 : 50);
  const alpha = estimateConcentration(counts);
  assert.ok(Number.isFinite(alpha) && alpha < 1000, String(alpha));
  const weights = posteriorWeights(counts, alpha);
  assert.ok(Math.abs(weights.reduce((a, b) => a + b, 0) - 60) < 1e-9);
  assert.ok(weights[0] > 1 && weights[59] < 1);
  const total = counts.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(weights[0] - 60 * (400 + alpha / 60) / (total + alpha)) < 1e-12);
  // Mais concentração aproxima os pesos de 1.
  const shrunk = posteriorWeights(counts, alpha * 100);
  assert.ok(shrunk[0] < weights[0] && shrunk[0] > 1);
});
