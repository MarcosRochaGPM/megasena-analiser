import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Contest } from '../src/history.ts';
import { viradaContests, viradaReport, viradaYear } from '../src/virada.ts';

// Resultados oficiais das 17 primeiras Megas da Virada.
const VIRADAS: readonly Contest[] = ([
  [1140, '2009-12-31', [10, 27, 40, 46, 49, 58]],
  [1245, '2010-12-31', [2, 10, 34, 37, 43, 50]],
  [1350, '2011-12-31', [3, 4, 29, 36, 45, 55]],
  [1455, '2012-12-31', [14, 32, 33, 36, 41, 52]],
  [1560, '2013-12-31', [20, 30, 36, 38, 47, 53]],
  [1665, '2014-12-31', [1, 5, 11, 16, 20, 56]],
  [1775, '2015-12-31', [2, 18, 31, 42, 51, 56]],
  [1890, '2016-12-31', [5, 11, 22, 24, 51, 53]],
  [2000, '2017-12-31', [3, 6, 10, 17, 34, 37]],
  [2110, '2018-12-31', [5, 10, 12, 18, 25, 33]],
  [2220, '2019-12-31', [3, 35, 38, 40, 57, 58]],
  [2330, '2020-12-31', [17, 20, 22, 35, 41, 42]],
  [2440, '2021-12-31', [12, 15, 23, 32, 33, 46]],
  [2550, '2022-12-31', [4, 5, 10, 34, 58, 59]],
  [2670, '2023-12-31', [21, 24, 33, 41, 48, 56]],
  [2810, '2024-12-31', [1, 17, 19, 29, 50, 57]],
  [2955, '2026-01-01', [9, 13, 21, 32, 33, 59]],
] as const).map(([number, date, numbers]) => ({ number, date, numbers }));

test('a edição vem da data, inclui o sorteio adiado para 1º de janeiro e ignora os anos sem virada', () => {
  assert.equal(viradaYear('2009-12-31'), 2009);
  assert.equal(viradaYear('2026-01-01'), 2025);
  assert.equal(viradaYear('2026-12-31'), 2026);
  assert.equal(viradaYear('2008-12-31'), null);
  assert.equal(viradaYear('2009-01-01'), null);
  assert.equal(viradaYear('2016-01-02'), null);
  assert.equal(viradaYear('2025-12-30'), null);
  const others: Contest[] = [
    { number: 1035, date: '2008-12-31', numbers: [1, 2, 3, 4, 5, 6] },
    { number: 1141, date: '2010-01-02', numbers: [1, 2, 3, 4, 5, 6] },
  ];
  const editions = viradaContests([others[0], VIRADAS[0], others[1], ...VIRADAS.slice(1)]);
  assert.deepEqual(editions.map(edition => edition.number), VIRADAS.map(contest => contest.number));
  assert.deepEqual(editions.map(edition => edition.year), Array.from({ length: 17 }, (_, i) => 2009 + i));
});

test('o ranking e as repetições conferem com os 17 sorteios oficiais', () => {
  const report = viradaReport(VIRADAS, { simulations: 200 });
  assert.deepEqual(report.ranking.map(row => row.count), [5, 4, 3, 2, 1, 0]);
  assert.deepEqual(report.ranking[0].balls, [10, 33]);
  assert.deepEqual(report.ranking[1].balls, [5]);
  assert.deepEqual(report.ranking[5].balls, [7, 8, 26, 28, 39, 44, 54, 60]);
  assert.equal(report.ranking.reduce((sum, row) => sum + row.count * row.balls.length, 0), 17 * 6);
  assert.ok(Math.abs(report.ranking.reduce((sum, row) => sum + row.expected, 0) - 60) < 1e-9);
  assert.ok(Math.abs(report.ranking[5].expected - 60 * 0.9 ** 17) < 1e-9);
  assert.deepEqual(report.editions.filter(edition => edition.repeated.length).map(edition => [edition.year, ...edition.repeated]), [
    [2010, 10], [2012, 36], [2013, 36], [2014, 20], [2015, 56], [2016, 51], [2018, 10], [2020, 35],
  ]);
  const observed = Object.fromEntries(report.comparisons.map(row => [row.id, row.observed]));
  assert.equal(observed.campea, 5);
  assert.equal(observed.ausentes, 8);
  assert.equal(observed['viradas-com-repeticao'], 8);
  assert.equal(observed.repeticoes, 8);
});

test('as simulações reproduzem os valores exatos do sorteio uniforme e a seed', () => {
  const report = viradaReport(VIRADAS, { seed: 'a', simulations: 4000 });
  assert.deepEqual(viradaReport(VIRADAS, { seed: 'a', simulations: 4000 }), report);
  const mean = Object.fromEntries(report.comparisons.map(row => [row.id, row.mean]));
  assert.ok(Math.abs(mean.ausentes - 60 * 0.9 ** 17) < 0.2, `ausentes ${mean.ausentes}`);
  // 1 − C(54, 6) / C(60, 6) em cada uma das 16 transições.
  assert.ok(Math.abs(mean['viradas-com-repeticao'] - 16 * (1 - 25_827_165 / 50_063_860)) < 0.2, `viradas ${mean['viradas-com-repeticao']}`);
  assert.ok(Math.abs(mean.repeticoes - 16 * 0.6) < 0.25, `repetições ${mean.repeticoes}`);
  assert.ok(Math.abs(mean.dispersao - 59) < 1, `dispersão ${mean.dispersao}`);
  for (const row of report.comparisons) {
    assert.ok(row.range95[0] <= row.mean && row.mean <= row.range95[1], row.id);
    assert.ok(row.atLeast >= 0 && row.atLeast <= 1, row.id);
  }
});

test('o relatório recusa históricos sem viradas suficientes e simulações fora do limite', () => {
  assert.throws(() => viradaReport([]), RangeError);
  assert.throws(() => viradaReport(VIRADAS.slice(0, 1)), /menos de duas Megas da Virada/);
  assert.throws(() => viradaReport(VIRADAS, { simulations: 0 }), RangeError);
  assert.throws(() => viradaReport(VIRADAS, { simulations: 1.5 }), RangeError);
});
