import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { CAIXA_URL } from '../src/caixa.ts';
import { Store } from '../src/database.ts';
import type { studyLaercioParity } from '../src/laercio.ts';
import { evaluate } from '../src/simulation.ts';
import { createWebServer } from '../src/web.ts';

test('interface web importa as duas fontes, separa experimentos e reabre os resultados', async t => {
  const store = new Store(':memory:');
  const latest = Promise.withResolvers<Response>();
  const official = (numero: number) => Response.json({
    numero, tipoJogo: 'MEGA_SENA', dataApuracao: `0${numero}/01/2000`, listaDezenas: ['03', '14', '21', '35', '47', '50'],
  });
  const server = createWebServer(store, async input => String(input) === CAIXA_URL ? latest.promise : official(1));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    store.close();
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const getState = async () => (await fetch(`${origin}/api/estado`)).json();
  const post = (path: string, data: unknown) => fetch(`${origin}/api/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(data),
  });

  const home = await fetch(origin);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Comparação de estratégias/);
  assert.equal((await getState()).histories.exemplo.latest, 0);
  assert.deepEqual(await (await post('importar', { source: 'exemplo' })).json(), { added: 10, unchanged: 0 });
  assert.deepEqual(await (await post('importar', { source: 'exemplo' })).json(), { added: 0, unchanged: 10 });
  assert.equal((await getState()).histories.caixa.latest, 0);

  const started = await post('importar', { source: 'caixa' });
  assert.equal(started.status, 202);
  assert.deepEqual((await getState()).importState, { status: 'running', saved: 0 });
  latest.resolve(official(2));
  let state = await getState();
  for (let attempt = 0; state.importState.status === 'running' && attempt < 50; attempt++) {
    await delay(20);
    state = await getState();
  }
  assert.deepEqual(state.importState, { status: 'done', added: 2, saved: 2 });
  assert.equal(state.histories.exemplo.latest, 10);

  const period = { from: 2, fitThrough: 6, through: 9 };
  const fields = { ...period, source: 'exemplo', seed: 'teste-web' };
  assert.equal((await post('experimentos', { ...fields, fitThrough: 9 })).status, 400);
  const created = await post('experimentos', fields);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal((await getState()).experiments[0].id, id);

  const saved = await (await fetch(`${origin}/api/experimentos/${id}`)).json();
  assert.equal(saved.experiment.source, fields.source);
  assert.equal(saved.experiment.seed, fields.seed);
  assert.equal(saved.summary.length, 6);
  assert.deepEqual(saved.summary.map((row: { count: number }) => row.count), [5, 5, 5, 3, 3, 3]);
  assert.equal(saved.results.length, 24);
  for (const result of evaluate(store.history('exemplo', 9), fields.seed, period)) {
    const row = saved.results.find((item: typeof result) => item.contest === result.contest && item.strategy === result.strategy);
    assert.deepEqual(row.generated, result.generated);
    assert.equal(row.hits, result.hits);
  }
  assert.equal((await fetch(`${origin}/api/experimentos/9999`)).status, 404);

  const randomnessPage = await fetch(`${origin}/aleatoriedade`);
  assert.equal(randomnessPage.status, 200);
  assert.match(await randomnessPage.text(), /Frequência de cada dezena/);
  const randomness = (query: string) => fetch(`${origin}/api/aleatoriedade?${query}`);
  const sample = await randomness('fonte=exemplo&de=2&ate=9&simulacoes=20&seed=web');
  assert.equal(sample.status, 200);
  const { report, latest: lastExample } = await sample.json();
  assert.equal(lastExample, 10);
  assert.deepEqual([report.period.from, report.period.through, report.period.contests], [2, 9, 8]);
  assert.equal(report.tests.length, 7);
  assert.equal(report.blocks.length, 0);
  assert.equal(report.frequencies.length, 60);
  assert.equal((await randomness('fonte=exemplo&ate=11')).status, 409);
  assert.equal((await randomness('fonte=exemplo&de=5&ate=5')).status, 400);
  assert.equal((await randomness('fonte=exemplo&blocos=2')).status, 400);
  assert.equal((await randomness('fonte=outra')).status, 400);

  assert.match(await (await fetch(`${origin}/gerador`)).text(), /não é garantia de vitória/);
  const generated = await post('gerador', { count: 3 });
  assert.equal(generated.status, 200);
  assert.equal(generated.headers.get('cache-control'), 'no-store');
  const { games } = await generated.json();
  assert.deepEqual(games.map((game: number[]) => new Set(game).size), [6, 6, 6]);
  for (const count of [0, 21, 1.5, '3', null]) assert.equal((await post('gerador', { count })).status, 400);

  assert.match(await (await fetch(`${origin}/virada`)).text(), /Ranking das dezenas/);
  // O histórico oficial deste teste ainda não tem Megas da Virada.
  assert.equal((await fetch(`${origin}/api/virada`)).status, 409);

  assert.equal((await fetch(`${origin}/registro`)).status, 200);
  const registrations = async () => (await (await fetch(`${origin}/api/registros`)).json()).report;
  assert.deepEqual((await registrations()).entries, []);
  // O histórico oficial deste teste tem só dois concursos, pouco para registrar.
  assert.equal((await post('registros', { seed: 'web' })).status, 409);
  store.importContests('caixa', Array.from({ length: 118 }, (_, i) => ({
    number: i + 3, date: new Date(Date.UTC(2000, 0, 3 + i)).toISOString().slice(0, 10), numbers: [0, 1, 2, 3, 4, 5].map(k => ((i + 3) * 7 + 10 * k) % 60 + 1).sort((a, b) => a - b),
  })));
  const registered = await post('registros', { seed: 'web' });
  assert.equal(registered.status, 201);
  assert.equal((await registered.json()).target, 121);
  const pending = await registrations();
  assert.equal(pending.entries.length, 6);
  assert.ok(pending.registeredNext);
  assert.equal((await post('registros', { seed: 'web' })).status, 409);

  store.importContests('caixa', [2009, 2010].map((year, i) => ({ number: 121 + i, date: `${year}-12-31`, numbers: [1, 2, 3, 4, 5, 6 + i] })));
  const virada = await (await fetch(`${origin}/api/virada`)).json();
  assert.equal(virada.latest, 122);
  assert.deepEqual(virada.report.editions.map((edition: { year: number; repeated: number[] }) => [edition.year, edition.repeated.length]), [[2009, 0], [2010, 5]]);
  assert.deepEqual(virada.report.ranking[0].balls, [1, 2, 3, 4, 5]);
});

test('interface Laércio usa o cache local e reabre o mesmo estudo que a CLI grava', async t => {
  const store = new Store(':memory:');
  const noNetwork: typeof fetch = async () => { throw new Error('Este estudo deve rodar sem rede.'); };
  const server = createWebServer(store, noNetwork, ':memory:');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    store.close();
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const getState = async () => (await fetch(`${origin}/api/laercio`)).json();
  const run = (seed: string, seedCount?: number, fields?: Record<string, unknown>) => fetch(`${origin}/api/laercio`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ seed, seedCount, ...fields }),
  });
  const page = await fetch(`${origin}/laercio`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Como interpretar os acertos esperados/);
  assert.deepEqual((await getState()).series.map((item: { count: number }) => item.count), [12, 12, 43, 10]);
  assert.equal((await run('estudo-web')).status, 409);
  assert.equal((await run('')).status, 400);
  assert.equal((await run('estudo-web', 0)).status, 400);
  assert.equal((await run('estudo-web', 257)).status, 400);

  const numbers = [9, 18, 27, 36, 45, 54];
  store.importContests('caixa', Array.from({ length: 3096 }, (_, index) => ({
    number: index + 1,
    date: index < 2996 ? '2025-12-01' : new Date(Date.UTC(2026, 3, index - 2981)).toISOString().slice(0, 10),
    numbers,
  })));
  const created = await run('estudo-web', 3);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.deepEqual((await getState()).runs.map((row: { id: number }) => row.id), [id]);
  const saved = await (await fetch(`${origin}/api/laercio/${id}`)).json();
  assert.deepEqual(saved.report, store.researchReport('laercio', id));
  assert.equal(saved.report.byContest.length, 100);
  assert.deepEqual(saved.report.seeds, ['estudo-web', 'estudo-web:2', 'estudo-web:3']);
  assert.equal(saved.report.formulas.length, 26);
  assert.ok(saved.report.formulas.some((formula: { name: string }) => formula.name === 'Cinco fixas, sexta livre'));
  assert.ok(saved.report.formulas.some((formula: { name: string }) => formula.name === 'Frequência bayesiana · histórico completo'));
  assert.deepEqual(
    saved.report.formulas.filter((formula: { method?: string }) => ['fixed-six-balanced', 'fixed-five-odd'].includes(formula.method ?? ''))
      .map((formula: { method: string }) => formula.method).sort(),
    ['fixed-five-odd', 'fixed-six-balanced'],
  );
  assert.equal(saved.report.period.fitThrough, 3066);
  const uniform = saved.report.formulas.find((formula: { name: string }) => formula.name === 'Uniforme');
  assert.equal(uniform.fit.sampled.draws, 210);
  assert.equal(uniform.test.sampled.draws, 90);
  assert.equal(uniform.test.sampled.zeroRate, uniform.test.sampled.zeros / 90);

  const legacy = structuredClone(saved.report);
  delete legacy.seeds;
  for (const formula of legacy.formulas) {
    delete formula.fit.sampled;
    delete formula.test.sampled;
  }
  const legacyId = store.saveResearchRun('laercio', legacy.seed, legacy.period, legacy);
  const restored = (await (await fetch(`${origin}/api/laercio/${legacyId}`)).json()).report;
  assert.deepEqual(restored.seeds, ['estudo-web']);
  const legacyUniform = restored.formulas.find((formula: { name: string }) => formula.name === 'Uniforme');
  assert.equal(legacyUniform.test.sampled.draws, 30);
  assert.equal(legacyUniform.test.sampled.hits, uniform.test.sampleHits);
  assert.ok(!('seeds' in (store.researchReport('laercio', legacyId) as object)));
  assert.equal((await fetch(`${origin}/api/laercio/999`)).status, 404);

  const custom = await run('outro-periodo', 2, { from: 3050, through: 3069, fitThrough: 3059 });
  assert.equal(custom.status, 201);
  const adjusted = store.researchReport('laercio', (await custom.json()).id) as typeof saved.report;
  assert.deepEqual(adjusted.period, { from: 3050, through: 3069, fitThrough: 3059 });
  assert.equal(adjusted.byContest.length, 20);

  const parityFields = { mode: 'parity', from: 2897, through: 2996 };
  assert.equal((await run('paridade', 64, { ...parityFields, fitThrough: 2950 })).status, 400);
  assert.equal((await run('paridade', 64, { ...parityFields, from: 3000 })).status, 400);
  assert.equal((await run('paridade', 64, { ...parityFields, through: 3097 })).status, 409);
  assert.equal((await run('paridade', 64, { from: 2897, through: 2996 })).status, 400);
  const parityRun = await run('paridade', 64, parityFields);
  assert.equal(parityRun.status, 201);
  const parityId = (await parityRun.json()).id;
  const { report: parity } = await (await fetch(`${origin}/api/laercio/${parityId}`)).json() as { report: ReturnType<typeof studyLaercioParity> };
  assert.deepEqual(parity.period, { from: 2897, through: 2996, fitThrough: null });
  assert.deepEqual(parity, store.researchReport('laercio', parityId));
  assert.equal(parity.mode, 'parity');
  assert.equal(parity.byContest.length, 100);
  assert.equal(parity.formulas.length, 3);
  assert.equal(parity.formulas[0].test.sampled.draws, 6400);
  assert.ok(!('fit' in parity.formulas[1]));
  assert.ok(!('selected' in parity));
  assert.equal((await getState()).runs[0].fitThrough, null);
});
