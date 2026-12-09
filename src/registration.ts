import { createHash } from 'node:crypto';
import type { Store } from './database.ts';
import { BALL_COUNT, DRAW_SIZE } from './history.ts';
import type { Contest } from './history.ts';
import { recentFrequencies, UNIFORM_BRIER } from './laercio.ts';
import { reportedTacticModel, weightedModel } from './laercio-tactics.ts';
import { estimateConcentration, posteriorWeights } from './shrinkage.ts';
import { randomFor } from './simulation.ts';

// Registro prévio: congela as probabilidades de cada regra para o próximo concurso antes do sorteio.
// O hash SHA-256 do conteúdo permite conferir depois que nada mudou.

export const REGISTRATION_VERSION = 1;
export const REGISTRATION_SEED = 'registro-1';
// Sorteios da Mega-Sena às 20h de Brasília. Registros a partir desse horário não valem para o teste.
export const DRAW_DEADLINE = 'T20:00:00-03:00';

const balls = Array.from({ length: BALL_COUNT }, (_, i) => i + 1);
const tilt = (signal: readonly number[], coefficient: number) => weightedModel(signal.map(value => Math.exp(coefficient * value)), DRAW_SIZE);

export const REGISTRATION_RULES = [
  { id: 'uniforme', name: 'Uniforme', model: () => weightedModel(balls.map(() => 1), DRAW_SIZE) },
  {
    id: 'frequencia-bayesiana', name: 'Frequência bayesiana · histórico completo',
    model: (history: readonly Contest[]) => {
      const counts = Array<number>(BALL_COUNT).fill(0);
      for (const contest of history) for (const ball of contest.numbers) counts[ball - 1]++;
      return weightedModel(posteriorWeights(counts, estimateConcentration(counts)), DRAW_SIZE);
    },
  },
  { id: 'quentes-25', name: 'Quentes · 25 anteriores', model: (history: readonly Contest[]) => tilt(recentFrequencies(history, history.length, 25), 0.45) },
  { id: 'frias-25', name: 'Frias · 25 anteriores', model: (history: readonly Contest[]) => tilt(recentFrequencies(history, history.length, 25), -0.45) },
  { id: 'quentes-100', name: 'Quentes · 100 anteriores', model: (history: readonly Contest[]) => tilt(recentFrequencies(history, history.length, 100), 0.45) },
  { id: 'cinco-fixas-sexta-impar', name: 'Cinco fixas · sexta ímpar variável', model: () => reportedTacticModel('fixed-five-odd') },
] as const;

export type RuleId = typeof REGISTRATION_RULES[number]['id'];

interface Payload {
  version: number;
  rule: RuleId;
  target: number;
  historyThrough: number;
  lastDraw: readonly number[];
  seed: string;
  createdAt: string;
  inclusion: readonly number[];
  numbers: readonly number[];
}

const digest = (payload: string) => createHash('sha256').update(payload).digest('hex');

export function registerNext(store: Store, seed = REGISTRATION_SEED, now = new Date()) {
  if (!seed.trim() || seed.length > 256) throw new RangeError('Informe uma seed de até 256 caracteres.');
  const last = store.lastContest('caixa');
  if (last < 100) throw new RangeError('Importe o histórico oficial antes de registrar uma previsão.');
  const target = last + 1;
  if (store.listRegistrations().some(row => row.target === target)) {
    throw new RangeError(`O concurso ${target} já tem um registro. Atualize o histórico depois do sorteio para registrar o seguinte.`);
  }
  const history = store.history('caixa', last);
  const createdAt = now.toISOString();
  const next = randomFor(seed, `registro/concurso=${target}`);
  const uniforms = balls.map(() => next(2 ** 32) / 2 ** 32);
  const rows = REGISTRATION_RULES.map(rule => {
    const model = rule.model(history);
    const payload: Payload = {
      version: REGISTRATION_VERSION, rule: rule.id, target, historyThrough: last, lastDraw: history[last - 1].numbers,
      seed, createdAt, inclusion: model.inclusion, numbers: model.draw(uniforms),
    };
    const text = JSON.stringify(payload);
    return { target, rule: rule.id, payload: text, hash: digest(text), createdAt };
  });
  const ids = store.saveRegistrations(rows);
  return { target, createdAt, ids, hashes: rows.map(row => ({ rule: row.rule, hash: row.hash })) };
}

function interval(values: readonly number[]) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (values.length < 2) return { mean, approximate95: null };
  const se = Math.sqrt(values.reduce((acc, value) => acc + (value - mean) ** 2, 0) / (values.length * (values.length - 1)));
  return { mean, approximate95: [mean - 1.96 * se, mean + 1.96 * se] as [number, number] };
}

export function registrationReport(store: Store) {
  const last = store.lastContest('caixa');
  const history = store.history('caixa', last);
  const entries = store.listRegistrations().map(row => {
    const payload = JSON.parse(row.payload) as Payload;
    const intact = digest(row.payload) === row.hash && payload.target === row.target && payload.rule === row.rule;
    const contest = history[row.target - 1];
    const name = REGISTRATION_RULES.find(rule => rule.id === row.rule)?.name ?? row.rule;
    const base = { id: row.id, target: row.target, rule: row.rule, name, hash: row.hash, createdAt: row.createdAt, numbers: payload.numbers, intact };
    if (!contest) return { ...base, status: 'pendente' as const, observed: null, date: null, hits: null, brier: null, expectedHits: null };
    const observed = new Set(contest.numbers);
    const onTime = Date.parse(row.createdAt) < Date.parse(`${contest.date}${DRAW_DEADLINE}`);
    const brier = payload.inclusion.reduce((acc, p, i) => acc + (p - Number(observed.has(i + 1))) ** 2, 0);
    return {
      ...base,
      status: !intact ? 'alterado' as const : onTime ? 'valido' as const : 'atrasado' as const,
      observed: contest.numbers, date: contest.date,
      hits: payload.numbers.filter(ball => observed.has(ball)).length,
      brier, expectedHits: contest.numbers.reduce((acc, ball) => acc + payload.inclusion[ball - 1], 0),
    };
  });
  const rules = REGISTRATION_RULES.map(rule => {
    const valid = entries.filter(entry => entry.rule === rule.id && entry.status === 'valido');
    return {
      rule: rule.id, name: rule.name, contests: valid.length,
      pending: entries.filter(entry => entry.rule === rule.id && entry.status === 'pendente').length,
      hits: valid.reduce((acc, entry) => acc + entry.hits!, 0),
      expectedHits: valid.length ? interval(valid.map(entry => entry.expectedHits!)) : null,
      // Ganho do Brier em relação ao uniforme, concurso a concurso; positivo é melhor.
      skill: valid.length ? interval(valid.map(entry => 1 - entry.brier! / UNIFORM_BRIER)) : null,
    };
  });
  return { version: REGISTRATION_VERSION, latest: last, next: last + 1, registeredNext: entries.some(entry => entry.target === last + 1), rules, entries };
}

export type RegistrationReport = ReturnType<typeof registrationReport>;
