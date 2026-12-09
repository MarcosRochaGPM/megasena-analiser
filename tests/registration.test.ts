import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Store } from '../src/database.ts';
import { REGISTRATION_RULES, registerNext, registrationReport } from '../src/registration.ts';

const contest = (number: number) => ({
  number,
  date: new Date(Date.UTC(2026, 0, 1) + 3 * 86_400_000 * (number - 1)).toISOString().slice(0, 10),
  numbers: Array.from({ length: 6 }, (_, i) => (number * 7 + 10 * i) % 60 + 1).sort((a, b) => a - b),
});

test('o registro prévio congela as regras, pontua depois do sorteio e detecta atraso ou alteração', t => {
  const directory = mkdtempSync(join(tmpdir(), 'registro-'));
  const path = join(directory, 'mega.sqlite');
  const store = new Store(path);
  t.after(() => { store.close(); rmSync(directory, { recursive: true, force: true }); });
  store.importContests('caixa', Array.from({ length: 150 }, (_, i) => contest(i + 1)));

  const target = contest(151);
  const before = new Date(`${target.date}T12:00:00-03:00`);
  const first = registerNext(store, 'teste', before);
  assert.equal(first.target, 151);
  assert.equal(first.ids.length, REGISTRATION_RULES.length);
  assert.throws(() => registerNext(store, 'teste', before), /já tem um registro/);

  let report = registrationReport(store);
  assert.equal(report.next, 151);
  assert.ok(report.registeredNext);
  assert.ok(report.entries.every(entry => entry.status === 'pendente' && entry.intact));

  store.importContests('caixa', [target]);
  // O registro do 152 sai depois das 20h do dia do sorteio e não entra na avaliação.
  const late = contest(152);
  registerNext(store, 'teste', new Date(`${late.date}T20:30:00-03:00`));
  store.importContests('caixa', [late]);

  report = registrationReport(store);
  const uniform = report.entries.find(entry => entry.target === 151 && entry.rule === 'uniforme')!;
  assert.equal(uniform.status, 'valido');
  assert.ok(Math.abs(uniform.brier! - 5.4) < 1e-9);
  assert.equal(uniform.hits, uniform.numbers.filter(ball => target.numbers.includes(ball)).length);
  assert.ok(report.entries.filter(entry => entry.target === 152).every(entry => entry.status === 'atrasado'));
  const uniformSummary = report.rules.find(rule => rule.rule === 'uniforme')!;
  assert.equal(uniformSummary.contests, 1);
  assert.ok(Math.abs(uniformSummary.skill!.mean) < 1e-12);

  const raw = new DatabaseSync(path);
  raw.prepare(`UPDATE registrations SET payload = json_set(payload, '$.numbers[0]', 60) WHERE target_contest = 151 AND rule = 'quentes-25'`).run();
  raw.close();
  const tampered = registrationReport(store).entries.find(entry => entry.target === 151 && entry.rule === 'quentes-25')!;
  assert.equal(tampered.status, 'alterado');
  assert.equal(tampered.intact, false);
});

test('as regras registradas usam só o histórico até a véspera e a mesma seed reproduz as dezenas', t => {
  const stores = [new Store(':memory:'), new Store(':memory:')];
  t.after(() => stores.forEach(store => store.close()));
  for (const store of stores) store.importContests('caixa', Array.from({ length: 120 }, (_, i) => contest(i + 1)));
  const when = new Date(`${contest(121).date}T10:00:00-03:00`);
  registerNext(stores[0], 'igual', when);
  registerNext(stores[1], 'igual', when);
  const [a, b] = stores.map(store => store.listRegistrations().map(row => row.hash));
  assert.deepEqual(a, b);
  for (const row of stores[0].listRegistrations()) {
    const payload = JSON.parse(row.payload);
    assert.equal(payload.historyThrough, 120);
    assert.equal(payload.numbers.length, 6);
    assert.equal(new Set(payload.numbers).size, 6);
    assert.ok(Math.abs(payload.inclusion.reduce((x: number, y: number) => x + y, 0) - 6) < 1e-9);
  }
  assert.throws(() => registerNext(new Store(':memory:'), 'vazio'), /Importe o histórico/);
});
