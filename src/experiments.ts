import type { Store } from './database.ts';
import type { Source } from './history.ts';
import { evaluate, STRATEGIES } from './simulation.ts';
import type { Period, Result } from './simulation.ts';

export function runExperiment(store: Store, options: Partial<Period> & { source: Source; seed: string }): number {
  const { source, seed, from = 1 } = options;
  if (!seed.trim()) throw new Error('Informe uma seed para repetir o experimento.');
  const latest = store.lastContest(source);
  if (latest === 0) throw new Error('Histórico vazio. Importe os concursos para rodar um experimento.');
  const through = options.through ?? latest;
  const fitThrough = options.fitThrough ?? from + Math.floor((through - from + 1) * 0.8) - 1;
  const period = { from, through, fitThrough };
  const results = evaluate(store.history(source, through), seed, period);
  return store.saveExperiment(source, seed, period, results);
}

export function summarize(results: readonly Result[], fitThrough: number) {
  return (['ajuste', 'teste'] as const).flatMap(phase => {
    const inPhase = results.filter(row => (row.contest <= fitThrough) === (phase === 'ajuste'));
    const metrics = STRATEGIES.map(strategy => {
      const hits = inPhase.filter(row => row.strategy === strategy).map(row => row.hits);
      const average = hits.reduce((sum, hits) => sum + hits, 0) / hits.length;
      const histogram = Array<number>(7).fill(0);
      for (const count of hits) histogram[count]++;
      return { phase, strategy, count: hits.length, average, histogram };
    });
    const baseline = metrics.find(row => row.strategy === 'uniforme')!.average;
    return metrics.map(row => ({ ...row, delta: row.average - baseline }));
  });
}
