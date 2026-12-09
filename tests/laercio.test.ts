import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Store } from '../src/database.ts';
import { DEMOGRAPHIC_SERIES, DemographicCache } from '../src/demographics.ts';
import { studyLaercio, studyLaercioParity, weightedDraw } from '../src/laercio.ts';
import { choose, portfolioComparison, repetitionCheck, reportedFive, reportedTacticDraw } from '../src/laercio-tactics.ts';

test('o cache demográfico reabre sem duplicar e mantém fontes e categorias', t => {
  const directory = mkdtempSync(join(tmpdir(), 'laercio-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'cache.sqlite');
  const first = new DemographicCache(path);
  const month = first.series(DEMOGRAPHIC_SERIES.births);
  assert.match(month.source, /agregados\/2680/);
  assert.equal(month.values[3], 215476);
  first.close();

  const second = new DemographicCache(path);
  try {
    assert.deepEqual(second.series(DEMOGRAPHIC_SERIES.births), month);
    assert.equal(Object.keys(second.series(DEMOGRAPHIC_SERIES.births).values).length, 12);
    assert.equal(Object.keys(second.series(DEMOGRAPHIC_SERIES.deaths).values).length, 12);
    assert.equal(Object.keys(second.series(DEMOGRAPHIC_SERIES.population).values).length, 43);
    assert.equal(Object.keys(second.series(DEMOGRAPHIC_SERIES.holidays).values).length, 10);
  } finally {
    second.close();
  }
});

test('a amostragem ponderada calcula as probabilidades exatas sem reposição', () => {
  const draw = weightedDraw([1, 2, 3], [0, 0.9, 0.1], 2);
  assert.deepEqual(draw.inclusion, [5 / 11, 8 / 11, 9 / 11]);
  assert.deepEqual(draw.generated, [1, 3]);
  const uniform = weightedDraw(Array<number>(60).fill(1), Array<number>(60).fill(0.5), 6);
  assert.ok(uniform.inclusion.every(probability => Math.abs(probability - 0.1) < 1e-12));
  assert.equal(new Set(uniform.generated).size, 6);
});

test('cinco dezenas fixas preservam o núcleo e as restrições dos bilhetes', () => {
  for (const value of [0, 0.3, 0.55, 0.99999999]) {
    const uniforms = Array<number>(60).fill(value);
    for (const method of ['fixed-five-free', 'fixed-five-calendar'] as const) {
      const draw = reportedTacticDraw(method, uniforms);
      assert.equal(new Set(draw.generated).size, 6);
      assert.ok(reportedFive.every(ball => draw.generated.includes(ball) && draw.inclusion[ball - 1] === 1));
      assert.ok(Math.abs(draw.inclusion.reduce((sum, p) => sum + p, 0) - 6) < 1e-12);
      if (method === 'fixed-five-calendar') assert.ok(draw.generated.every(ball => ball <= 31));
    }
    const balanced = reportedTacticDraw('three-even', uniforms);
    assert.equal(balanced.generated.filter(ball => ball % 2 === 0).length, 3);
    assert.ok(balanced.inclusion.every(p => p === 0.1));
    const separated = reportedTacticDraw('no-consecutive', uniforms);
    assert.equal(separated.generated.length, 6);
    assert.ok(separated.generated.slice(1).every((ball, i) => ball - separated.generated[i] > 1));
    assert.ok(Math.abs(separated.inclusion.reduce((sum, p) => sum + p, 0) - 6) < 1e-12);
  }
});

test('as duas regras fixas com paridade mantêm três pares e três ímpares', () => {
  const eligible = Array.from({ length: 30 }, (_, i) => 2 * i + 1).filter(ball => !reportedFive.includes(ball));
  assert.equal(eligible.length, 28);
  for (const [i, sixth] of eligible.entries()) {
    const uniforms = Array<number>(60).fill((i + 0.5) / eligible.length);
    const fixed = reportedTacticDraw('fixed-six-balanced', uniforms);
    assert.deepEqual(fixed.generated, [1, 3, 6, 24, 27, 28]);

    const variable = reportedTacticDraw('fixed-five-odd', uniforms);
    assert.deepEqual(variable.generated.filter(ball => !reportedFive.includes(ball)), [sixth]);
    assert.equal(variable.generated.filter(ball => ball % 2 === 0).length, 3);
    assert.equal(new Set(variable.generated).size, 6);
    for (let ball = 1; ball <= 60; ball++) {
      assert.equal(variable.inclusion[ball - 1], reportedFive.includes(ball) ? 1 : Number(eligible.includes(ball)) / 28);
    }
  }
});

test('o teste de repetição usa a ordem física do concurso anterior quando disponível', () => {
  const history = [
    { number: 1, date: '2026-01-01', numbers: [1, 2, 3, 4, 5, 6] },
    { number: 2, date: '2026-01-02', numbers: [1, 2, 40, 41, 50, 51] },
    { number: 3, date: '2026-01-03', numbers: [1, 10, 11, 12, 13, 14] },
  ];
  const period = { from: 2, fitThrough: 2, through: 3 };
  const order = new Map([[1, [5, 6, 1, 2, 3, 4]]]);
  const check = repetitionCheck(history, period, order);
  assert.equal(check.all.total?.observed, 3);
  assert.equal(check.lastTwo.total?.contests, 1);
  assert.equal(check.lastTwo.total?.observed, 0);
  assert.equal(check.lastTwo.test, null);
  assert.equal(check.lastTwo.fit?.lowerTail, choose(58, 6) / choose(60, 6));
  const portfolios = portfolioComparison(history, period, 'bolao');
  for (const { pool, closure, uniform } of portfolios.byContest) {
    assert.equal(pool.length, 7);
    for (const tickets of [closure, uniform]) {
      assert.equal(new Set(tickets.map(ticket => ticket.join(','))).size, 7);
      assert.ok(tickets.every(ticket => new Set(ticket).size === 6));
    }
    assert.ok(closure.every(ticket => ticket.filter(number => pool.includes(number)).length === 6));
  }
  assert.ok(portfolios.expected.uniform.bestHits > portfolios.expected.closure.bestHits);
});

test('resultados no teste não escolhem a fórmula nem alteram o sorteio do próprio concurso', t => {
  const cache = new DemographicCache(':memory:');
  t.after(() => cache.close());
  const period = { from: 101, fitThrough: 108, through: 112 };
  const history = Array.from({ length: period.through }, (_, index) => ({
    number: index + 1,
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    numbers: Array.from({ length: 6 }, (_, i) => (index + 10 * i) % 60 + 1),
  }));
  const modified = history.map(contest => contest.number <= period.fitThrough ? contest : { ...contest, numbers: [3, 4, 5, 6, 7, 8] });
  const original = studyLaercio(history, cache, 'comparacao', period);
  const changed = studyLaercio(modified, cache, 'comparacao', period);
  const anotherSeed = studyLaercio(history, cache, 'outra', period);
  assert.equal(original.selected, changed.selected);
  assert.equal(original.selectedMix, changed.selectedMix);
  assert.deepEqual(original.byContest[8].scores.map(score => score.generated), changed.byContest[8].scores.map(score => score.generated));
  assert.deepEqual(original.formulas.map(f => [f.fit.expected, f.test.expected]), anotherSeed.formulas.map(f => [f.fit.expected, f.test.expected]));
});

test('várias seeds agregam acertos e zeros por fase e preservam a primeira simulação', t => {
  const cache = new DemographicCache(':memory:');
  t.after(() => cache.close());
  const period = { from: 101, fitThrough: 103, through: 106 };
  const history = Array.from({ length: period.through }, (_, index) => ({
    number: index + 1,
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    numbers: Array.from({ length: 6 }, (_, i) => (index + 10 * i) % 60 + 1),
  }));
  const batch = studyLaercio(history, cache, 'varias', period, 3);
  assert.deepEqual(batch.seeds, ['varias', 'varias:2', 'varias:3']);
  const singles = batch.seeds.map(seed => studyLaercio(history, cache, seed, period));
  for (const [index, row] of batch.byContest.entries()) {
    for (const [formula, score] of row.scores.entries()) {
      const samples = singles.map(single => single.byContest[index].scores[formula]);
      assert.deepEqual(score.generated, samples[0].generated);
      assert.equal(score.hits, samples[0].hits);
      assert.equal(score.sampledHits, samples.reduce((sum, current) => sum + current.hits, 0));
      assert.equal(score.zeroCount, samples.filter(current => current.hits === 0).length);
    }
  }
  for (const [index, formula] of batch.formulas.entries()) {
    for (const phase of ['fit', 'test'] as const) {
      const independent = singles.map(single => single.formulas[index][phase]);
      const { hits, zeros, draws, mean, zeroRate } = formula[phase].sampled;
      assert.equal(draws, 9);
      assert.equal(hits, independent.reduce((sum, sample) => sum + sample.sampled.hits, 0));
      assert.equal(zeros, independent.reduce((sum, sample) => sum + sample.sampled.zeros, 0));
      assert.equal(mean, hits / draws);
      assert.equal(zeroRate, zeros / draws);
      assert.equal(formula[phase].expected, independent[0].expected);
    }
  }

  const parity = studyLaercioParity(history.slice(period.fitThrough), 'varias', { from: period.fitThrough + 1, through: period.through }, 3);
  assert.equal(parity.period.fitThrough, null);
  assert.equal(parity.formulas.length, 3);
  for (const formula of parity.formulas) {
    const full = batch.formulas.find(item => item.name === formula.name)!;
    assert.deepEqual(formula.test, full.test);
    assert.deepEqual(parity.byContest.map(row => row.scores[formula.index]),
      batch.byContest.slice(3).map(row => row.scores[full.index]));
  }
  assert.throws(() => studyLaercioParity(history.slice(-2), 'varias', { from: 104, through: 106 }), /período contínuo/);
});

test('banco anterior preserva os relatórios ao aceitar um teste inteiro sem ajuste', t => {
  const directory = mkdtempSync(join(tmpdir(), 'laercio-db-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'megasena.sqlite');
  const original = new DatabaseSync(path);
  original.exec(`
    CREATE TABLE research_runs (
      id INTEGER PRIMARY KEY, study TEXT NOT NULL, seed TEXT NOT NULL,
      first_contest INTEGER NOT NULL, fit_through INTEGER NOT NULL, last_contest INTEGER NOT NULL,
      report TEXT NOT NULL CHECK (json_valid(report)),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      CHECK (first_contest <= fit_through AND fit_through < last_contest)
    ) STRICT;
    INSERT INTO research_runs VALUES (4, 'laercio', 'anterior', 2997, 3066, 3096, '{"version":4}', '2026-12-09T12:00:00.000Z');
  `);
  original.close();

  const store = new Store(path);
  const testPeriod = { from: 2996, fitThrough: null, through: 2996 };
  const id = store.saveResearchRun('laercio', 'paridade', testPeriod, { version: 5 });
  store.close();

  const reopened = new Store(path);
  try {
    assert.equal(id, 5);
    assert.deepEqual(reopened.researchReport('laercio', 4), { version: 4 });
    assert.deepEqual(reopened.researchReport('laercio', id), { version: 5 });
    const [newRun, oldRun] = reopened.listResearchRuns('laercio');
    assert.equal(oldRun.createdAt, '2026-12-09T12:00:00.000Z');
    assert.equal(oldRun.fitThrough, 3066);
    assert.equal(newRun.fitThrough, null);
  } finally {
    reopened.close();
  }
});

test('o Brier vale 5,4 no uniforme, pune combinações fixas e escolhe a fórmula no ajuste', t => {
  const cache = new DemographicCache(':memory:');
  t.after(() => cache.close());
  const period = { from: 101, fitThrough: 110, through: 115 };
  const history = Array.from({ length: period.through }, (_, index) => ({
    number: index + 1,
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    numbers: Array.from({ length: 6 }, (_, i) => (index * 7 + 10 * i) % 60 + 1).sort((a, b) => a - b),
  }));
  const report = studyLaercio(history, cache, 'brier', period);
  assert.equal(report.scoring, 'brier');
  assert.ok(Math.abs(report.uniformBrier - 5.4) < 1e-12);
  const uniform = report.formulas.find(formula => formula.name === 'Uniforme')!;
  const fixed = report.formulas.find(formula => formula.name === 'Repetir seis fixas')!;
  for (const row of report.byContest) {
    assert.ok(Math.abs(row.scores[uniform.index].brier - 5.4) < 1e-9);
    // Com inclusões 0 ou 1, o Brier conta as dezenas fixas que não saíram e as sorteadas fora do conjunto.
    assert.equal(row.scores[fixed.index].brier, 12 - 2 * row.scores[fixed.index].hits);
  }
  assert.ok(Math.abs(uniform.test.brier.skill) < 1e-12);
  const fitOrder = report.formulas.map(formula => formula.fit.brier.mean);
  assert.deepEqual(fitOrder, [...fitOrder].sort((a, b) => a - b));
  assert.equal(report.selected, report.formulas[0].name);
  const mixed = report.formulas.filter(formula => formula.mixed);
  assert.equal(report.selectedMix, mixed[0].name);
});

test('a correção pela escolha repete ajuste e teste em históricos uniformes e é reproduzível', t => {
  const cache = new DemographicCache(':memory:');
  t.after(() => cache.close());
  const period = { from: 101, fitThrough: 110, through: 115 };
  const history = Array.from({ length: period.through }, (_, index) => ({
    number: index + 1,
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    numbers: Array.from({ length: 6 }, (_, i) => (index * 7 + 10 * i) % 60 + 1).sort((a, b) => a - b),
  }));
  const report = studyLaercio(history, cache, 'selecao', period, 1, 30);
  const { selection } = report;
  assert.ok(selection);
  assert.equal(selection.simulations, 30);
  const selected = report.formulas[0];
  assert.equal(selection.fit.observed, selected.fit.brier.skill);
  assert.equal(selection.test.observed, selected.test.brier.skill);
  for (const phase of [selection.fit, selection.test]) {
    assert.ok(phase.p > 0 && phase.p <= 1);
  }
  // O melhor de 27 no ajuste sempre empata ou supera o uniforme, que marca ganho zero.
  assert.ok(selection.fit.mean >= 0);
  assert.deepEqual(studyLaercio(history, cache, 'selecao', period, 1, 30).selection, selection);
  assert.equal(studyLaercio(history, cache, 'selecao', period, 1, 0).selection, null);
  assert.throws(() => studyLaercio(history, cache, 'selecao', period, 1, -1), RangeError);
});

test('o Δ das amostras usa um intervalo pareado por concurso, não por amostra', t => {
  const cache = new DemographicCache(':memory:');
  t.after(() => cache.close());
  const period = { from: 101, fitThrough: 105, through: 112 };
  const history = Array.from({ length: period.through }, (_, index) => ({
    number: index + 1,
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    numbers: Array.from({ length: 6 }, (_, i) => (index * 7 + 10 * i) % 60 + 1).sort((a, b) => a - b),
  }));
  const report = studyLaercio(history, cache, 'pareado', period, 8, 0);
  const uniform = report.formulas.find(formula => formula.name === 'Uniforme')!;
  const fixed = report.formulas.find(formula => formula.name === 'Repetir seis fixas')!;
  assert.deepEqual(uniform.test.sampledVsUniform!.mean, { mean: 0, approximate95: [0, 0] });
  const paired = fixed.test.sampledVsUniform!;
  assert.equal(paired.contests, 7);
  const rows = report.byContest.filter(row => row.contest.number > period.fitThrough);
  const differences = rows.map(row => (row.scores[fixed.index].sampledHits - row.scores[uniform.index].sampledHits) / 8);
  const mean = differences.reduce((a, b) => a + b, 0) / differences.length;
  assert.ok(Math.abs(paired.mean.mean - (fixed.test.sampled.mean - uniform.test.sampled.mean)) < 1e-12);
  assert.ok(Math.abs(paired.mean.mean - mean) < 1e-12);
  const se = Math.sqrt(differences.reduce((acc, value) => acc + (value - mean) ** 2, 0) / (7 * 6));
  assert.ok(Math.abs(paired.mean.approximate95![1] - (mean + 1.96 * se)) < 1e-12);
});
