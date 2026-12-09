import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Store } from '../src/database.ts';
import { EXAMPLE_CONTESTS } from '../src/example.ts';
import { DelphiRandom, delphiDraw, delphiSeedAt20h, ENGINE_VERSION, evaluate, STRATEGIES } from '../src/simulation.ts';

const period = { from: 1, fitThrough: 3, through: 10 };

test('cada estratégia gera seis dezenas distintas e calcula a interseção com o observado', () => {
  for (let index = 0; index < 40; index++) {
    const rows = evaluate(EXAMPLE_CONTESTS, `estudo-${index}`, period);
    assert.equal(rows.length, period.through * STRATEGIES.length);
    for (const { generated, contest, hits } of rows) {
      assert.equal(generated.length, 6);
      assert.equal(new Set(generated).size, 6);
      assert.ok(generated.every(number => Number.isInteger(number) && number >= 1 && number <= 60));
      const same = EXAMPLE_CONTESTS[contest - 1].numbers.filter(number => generated.includes(number));
      assert.equal(hits, same.length);
    }
  }
});

test('a mesma seed reproduz cada estratégia e a avaliação de um concurso independe do recorte', () => {
  const firstRun = evaluate(EXAMPLE_CONTESTS, 'estudo', period);
  assert.deepEqual(evaluate(EXAMPLE_CONTESTS, 'estudo', period), firstRun);
  const otherSeed = evaluate(EXAMPLE_CONTESTS, 'outro', period);
  for (const strategy of STRATEGIES) {
    // A regra do Delphi usa só a data; as outras dependem da seed.
    const [a, b] = [firstRun, otherSeed].map(rows => rows.filter(row => row.strategy === strategy));
    if (strategy === 'data-20h') assert.deepEqual(a, b);
    else assert.notDeepEqual(a, b);
  }
  const shorter = evaluate(EXAMPLE_CONTESTS, 'estudo', { from: 3, fitThrough: 4, through: 7 });
  assert.deepEqual(shorter, firstRun.filter(row => row.contest >= 3 && row.contest <= 7));
});

test('alterar o resultado atual ou futuro não muda as dezenas simuladas até o concurso em teste', () => {
  const firstTest = period.fitThrough + 1;
  const past = [1, 2, 3, 4, 5, 6];
  const observed = [10, 20, 30, 40, 50, 60];
  const history = EXAMPLE_CONTESTS.map(contest => ({
    ...contest, numbers: contest.number < firstTest ? past : observed,
  }));
  const changed = history.map(contest => contest.number < firstTest ? contest : { ...contest, numbers: past });
  const original = evaluate(history, 'isolamento', period);
  const modified = evaluate(changed, 'isolamento', period);
  const predictionsThrough = (rows: typeof original) => rows.filter(row => row.contest <= firstTest)
    .map(({ contest, strategy, generated }) => ({ contest, strategy, generated }));
  assert.deepEqual(predictionsThrough(original), predictionsThrough(modified));
  assert.deepEqual(original.find(row => row.contest === firstTest && row.strategy === 'frequencia')?.generated, past);
  assert.equal(original.find(row => row.contest === firstTest && row.strategy === 'frequencia')?.hits, 0);
  assert.equal(modified.find(row => row.contest === firstTest && row.strategy === 'frequencia')?.hits, 6);
  assert.notDeepEqual(
    original.find(row => row.contest === period.through && row.strategy === 'frequencia')?.generated,
    modified.find(row => row.contest === period.through && row.strategy === 'frequencia')?.generated,
  );
});

test('persiste seed, período, estratégias e resultados após reabrir o SQLite', t => {
  const directory = mkdtempSync(join(tmpdir(), 'megasena-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'history.sqlite');
  const store = new Store(path);
  let id: number;
  const results = evaluate(EXAMPLE_CONTESTS, 'persistência', period);
  try {
    store.importContests('exemplo', EXAMPLE_CONTESTS);
    id = store.saveExperiment('exemplo', 'persistência', period, results);
  } finally {
    store.close();
  }

  const reopened = new Store(path);
  try {
    const loaded = reopened.loadExperiment(id);
    const { createdAt, ...metadata } = loaded.experiment;
    assert.ok(!Number.isNaN(Date.parse(createdAt)));
    assert.deepEqual(metadata, { ...period, id, source: 'exemplo', seed: 'persistência', engineVersion: ENGINE_VERSION });
    assert.equal(loaded.results.length, results.length);
    for (const { date, observed, ...row } of loaded.results) {
      assert.deepEqual(row, results.find(r => r.contest === row.contest && r.strategy === row.strategy));
      assert.equal(date, EXAMPLE_CONTESTS[row.contest - 1].date);
      assert.deepEqual(observed, EXAMPLE_CONTESTS[row.contest - 1].numbers);
    }
  } finally {
    reopened.close();
  }
});

test('o gerador do Delphi reproduz a sequência de RandSeed e a semente das 20h', () => {
  // Com RandSeed = 0, o Random do Delphi devolve 1/2³² e depois 134775814/2³².
  const zero = new DelphiRandom(0);
  assert.equal(zero.float(), 1 / 2 ** 32);
  assert.equal(zero.float(), 134775814 / 2 ** 32);
  assert.equal(zero.seed, 134775814);
  const range = new DelphiRandom(0x7fffffff);
  for (let i = 0; i < 1000; i++) {
    const value = range.next(60);
    assert.ok(Number.isInteger(value) && value >= 0 && value < 60);
  }
  // 11/03/1996 é o dia 35.135 do TDateTime: 35.135 × 86.400 + 72.000 = 3.035.736.000, e os 16 bits baixos valem 42.944.
  assert.equal(delphiSeedAt20h('1996-03-11'), 42944);
  assert.equal(delphiSeedAt20h('1899-12-30'), 72000 % 65536);
  const first = delphiDraw('1996-03-11');
  assert.equal(new Set(first).size, 6);
  assert.deepEqual(delphiDraw('1996-03-11'), first);
  assert.notDeepEqual(delphiDraw('1996-03-12'), first);
});
