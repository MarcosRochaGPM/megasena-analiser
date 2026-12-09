import { parseArgs } from 'node:util';
import { Store } from './database.ts';
import { DEMOGRAPHIC_SERIES, DemographicCache } from './demographics.ts';
import { isLaercioSeedCount, laercioPeriod, LAERCIO_SEED, loadLaercioReport, MAX_LAERCIO_SEEDS, runLaercio, runLaercioParity } from './laercio.ts';
import type { LaercioSavedReport } from './laercio.ts';

const percentage = (rate: number) => `${(rate * 100).toFixed(2)}%`;
const ci = (range: readonly number[] | null | undefined) => range ? `${range[0].toFixed(4)} a ${range[1].toFixed(4)}` : '—';
const skill = (rate: number) => `${rate > 0 ? '+' : ''}${(rate * 100).toFixed(3)}%`;

function printReport(id: number, report: LaercioSavedReport): void {
  const { seed, seeds, period } = report;
  console.log(`Estudo Laércio #${id} | seed base ${JSON.stringify(seed)} | ${seeds.length} seed(s)`);
  if ('mode' in report) {
    const [uniform] = report.formulas;
    console.log(`Teste de paridade sem reajuste · ${period.from}–${period.through} · ${uniform.test.sampled.draws} amostras por fórmula`);
    console.table(report.formulas.map(formula => ({
      Fórmula: formula.name,
      'Teste · média simulada': formula.test.sampled.mean.toFixed(4),
      'Teste · zero acertos': percentage(formula.test.sampled.zeroRate),
      'Δ média vs. uniforme': (formula.test.sampled.mean - uniform.test.sampled.mean).toFixed(4),
      'Δ zeros vs. uniforme (pp)': ((formula.test.sampled.zeroRate - uniform.test.sampled.zeroRate) * 100).toFixed(2),
      'Teste · Brier': formula.test.brier?.mean.toFixed(4) ?? '—',
      'Δ média · IC 95% por concurso': ci(formula.test.sampledVsUniform?.mean.approximate95),
    })));
    console.log(`O IC 95% trata cada um dos ${uniform.test.sampledVsUniform?.contests ?? '—'} concursos como uma observação; as seeds repetem os mesmos resultados.`);
    return;
  }
  const { formulas, selected, selectedMix, byContest, period: adjustedPeriod } = report;
  console.log(`Ajuste ${adjustedPeriod.from}–${adjustedPeriod.fitThrough} | Teste ${adjustedPeriod.fitThrough + 1}–${adjustedPeriod.through}`);
  const criterion = report.scoring === 'brier' ? 'menor Brier' : 'maior média esperada';
  console.log(`Escolhida no ajuste (${criterion}): ${selected} | Melhor combinação de frequência e demografia no ajuste: ${selectedMix}`);
  console.table(formulas.map(formula => ({
    Fórmula: formula.name,
    'Ajuste · Brier': formula.fit.brier?.mean.toFixed(4) ?? '—',
    'Teste · Brier': formula.test.brier?.mean.toFixed(4) ?? '—',
    'Teste · ganho vs. uniforme': formula.test.brier ? skill(formula.test.brier.skill) : '—',
    'Ajuste · média esperada': formula.fit.expected.toFixed(4),
    'Teste · média esperada': formula.test.expected.toFixed(4),
    'Teste · Δ vs. uniforme': formula.test.delta.toFixed(4),
    'Teste · acertos na seed': formula.test.sampleHits,
  })));
  if (report.scoring === 'brier') console.log(`Brier soma (p − y)² nas 60 dezenas; menor é melhor. O uniforme tem ${report.uniformBrier.toFixed(4)} em todo concurso.`);
  const uniform = formulas.find(formula => formula.name === 'Uniforme')!;
  const sampled = [uniform, ...formulas.filter(formula => formula !== uniform)];
  console.log(`Amostras por fórmula: ${uniform.fit.sampled.draws} no ajuste e ${uniform.test.sampled.draws} no teste.`);
  console.table(sampled.map(formula => ({
    Fórmula: formula.name,
    'Ajuste · média simulada': formula.fit.sampled.mean.toFixed(4),
    'Ajuste · zero acertos': percentage(formula.fit.sampled.zeroRate),
    'Teste · média simulada': formula.test.sampled.mean.toFixed(4),
    'Teste · zero acertos': percentage(formula.test.sampled.zeroRate),
    'Teste · Δ média · IC 95% por concurso': ci(formula.test.sampledVsUniform?.mean.approximate95),
  })));
  if (report.repetition) {
    console.table([
      { Recorte: 'Seis anteriores no período', stats: report.repetition.all.total },
      { Recorte: 'Duas últimas na saída no período', stats: report.repetition.lastTwo.total },
      { Recorte: `Seis anteriores até ${period.through}`, stats: report.repetition.allHistory },
    ].map(({ Recorte, stats }) => ({
      Recorte, Transições: stats?.contests, Observado: stats?.observed, Esperado: stats?.expected,
      Taxa: stats ? `${(100 * stats.rate).toFixed(2)}%` : 'Ordem indisponível',
      'p unilateral': stats?.lowerTail.toFixed(4),
    })));
  }
  if (report.portfolios) {
    const { closure, uniform, ticketsPerContest, expected } = report.portfolios;
    console.log(`Bolão · ${ticketsPerContest} combinações distintas por concurso, contando o melhor bilhete da seed.`);
    console.table([
      { Cobertura: 'Uniforme', results: uniform, theoretical: expected.uniform },
      { Cobertura: 'Fechamento de sete dezenas', results: closure, theoretical: expected.closure },
    ].map(({ Cobertura, results, theoretical }) => ({
      Cobertura, Ajuste: results.fit.bestHits.toFixed(4), Teste: results.test.bestHits.toFixed(4),
      'Melhor bilhete esperado': theoretical.bestHits.toFixed(4),
      '4+ esperado': `${(100 * theoretical.fourOrMore).toFixed(3)}%`,
    })));
  }
  if (report.selection) {
    const { simulations, fit, test } = report.selection;
    console.log(`Correção pela escolha · ${simulations} históricos uniformes simulados, com ajuste, escolha e teste repetidos em cada um.`);
    console.table([['Ajuste · melhor fórmula', fit], ['Teste · fórmula escolhida', test]].map(([Fase, row]) => {
      const item = row as typeof fit;
      return {
        Fase, 'Ganho observado': skill(item.observed), 'Média simulada': skill(item.mean),
        '95% das simulações até': skill(item.percentile95), p: item.p.toFixed(4),
      };
    }));
  }
  const last = byContest.at(-1)!;
  const winnerIndex = formulas.find(formula => formula.name === selected)!.index;
  console.log(`Último concurso (${last.contest.number}): ${last.contest.numbers.join(' ')} | ${selected}: ${last.scores[winnerIndex].generated.join(' ')} | ${last.scores[winnerIndex].hits} acertos`);
}

function optionalContest(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) throw new Error('Informe números de concurso inteiros e positivos.');
  return number;
}

function main(): void {
  const { values } = parseArgs({ options: {
    db: { type: 'string', default: 'data/megasena.sqlite' },
    'ibge-db': { type: 'string', default: 'data/ibge.sqlite' },
    seed: { type: 'string', default: LAERCIO_SEED },
    seeds: { type: 'string', default: '1' },
    de: { type: 'string' },
    ate: { type: 'string' },
    'ajuste-ate': { type: 'string' },
    paridade: { type: 'boolean' },
    id: { type: 'string' },
    json: { type: 'boolean' },
    'somente-cache': { type: 'boolean' },
    'simulacoes-selecao': { type: 'string' },
  } });

  if (values['somente-cache']) {
    const cache = new DemographicCache(values['ibge-db']);
    try {
      const series = Object.values(DEMOGRAPHIC_SERIES).map(id => {
        const { published, source, values } = cache.series(id);
        return { id, published, source, count: Object.keys(values).length };
      });
      console.log(`Cache demográfico em ${values['ibge-db']}`);
      console.table(series);
    } finally {
      cache.close();
    }
    return;
  }

  const store = new Store(values.db);
  try {
    let report: LaercioSavedReport;
    let id: number;
    if (values.id !== undefined) {
      id = Number(values.id);
      if (!/^\d+$/.test(values.id) || !Number.isSafeInteger(id) || id < 1) throw new Error('Informe um ID de estudo válido.');
      report = loadLaercioReport(store, id);
    } else {
      if (!values.seed.trim()) throw new Error('Informe uma seed de demonstração.');
      const count = Number(values.seeds);
      if (!/^\d+$/.test(values.seeds) || !isLaercioSeedCount(count)) {
        throw new Error(`Informe --seeds com um inteiro entre 1 e ${MAX_LAERCIO_SEEDS}.`);
      }
      const period = laercioPeriod(optionalContest(values.de), optionalContest(values.ate), optionalContest(values['ajuste-ate']));
      if (values.paridade) {
        if (values['ajuste-ate'] !== undefined) throw new Error('Use --paridade sem --ajuste-ate para testar o período inteiro.');
        ({ id, report } = runLaercioParity(store, values.seed, count, period));
      } else {
        const cache = new DemographicCache(values['ibge-db']);
        try {
          const raw = values['simulacoes-selecao'];
          const selection = raw === undefined ? undefined : Number(raw);
          if (raw !== undefined && !/^\d+$/.test(raw)) throw new Error('Informe --simulacoes-selecao com um inteiro de 0 em diante.');
          ({ id, report } = runLaercio(store, cache, values.seed, count, period, selection));
        } finally {
          cache.close();
        }
      }
    }
    if (values.json) console.log(JSON.stringify({ id, ...report }, null, 2));
    else printReport(id, report);
  } finally {
    store.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
