import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import snapshot from '../research/laercio-ibge.json' with { type: 'json' };

const { nascimentos2024: births, obitos2024: deaths, populacao2022: population, feriados2026: holidays } = snapshot;

export const DEMOGRAPHIC_SERIES = {
  births: 'sidra-2680-2024',
  deaths: 'sidra-2681-2024',
  population: 'sidra-9514-2022',
  holidays: 'feriados-nacionais-2026',
} as const;

const indexed = (startingAt: number, values: readonly number[]): [string, number][] =>
  values.map((value, offset) => [String(startingAt + offset), value]);

const initialSeries = [
  { id: DEMOGRAPHIC_SERIES.births, year: 2024, published: '2025-12-10', source: births.fonte, entries: indexed(1, births.porMes) },
  { id: DEMOGRAPHIC_SERIES.deaths, year: 2024, published: '2025-12-10', source: deaths.fonte, entries: indexed(1, deaths.porMes) },
  { id: DEMOGRAPHIC_SERIES.population, year: 2022, published: '2023-10-27', source: population.fonte, entries: indexed(population.idadeInicial, population.porIdade) },
  { id: DEMOGRAPHIC_SERIES.holidays, year: 2026, published: '2025-12-30', source: holidays.fonte, entries: holidays.datas.map((date): [string, number] => [date, 1]) },
];

export class DemographicCache {
  #db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS series (
        id TEXT PRIMARY KEY,
        reference_year INTEGER NOT NULL,
        published_on TEXT NOT NULL,
        source_url TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS observations (
        series_id TEXT NOT NULL REFERENCES series(id),
        category TEXT NOT NULL,
        value INTEGER NOT NULL CHECK (value >= 0),
        PRIMARY KEY (series_id, category)
      ) STRICT;
    `);
    const addSeries = this.#db.prepare('INSERT INTO series VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING');
    const addValue = this.#db.prepare('INSERT INTO observations VALUES (?, ?, ?)');
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      for (const { id, year, published, source, entries } of initialSeries) {
        if (addSeries.run(id, year, published, source).changes === 0) continue;
        for (const [category, value] of entries) addValue.run(id, category, value);
      }
      this.#db.exec('COMMIT');
    } catch (error) {
      this.#db.exec('ROLLBACK');
      this.#db.close();
      throw error;
    }
  }

  series(id: string): { year: number; published: string; source: string; values: Record<string, number> } {
    const meta = this.#db.prepare('SELECT reference_year, published_on, source_url FROM series WHERE id = ?').get(id);
    if (!meta) throw new Error(`Série demográfica ${id} não encontrada no cache.`);
    const rows = this.#db.prepare('SELECT category, value FROM observations WHERE series_id = ? ORDER BY category').all(id);
    return {
      year: meta.reference_year as number,
      published: meta.published_on as string,
      source: meta.source_url as string,
      values: Object.fromEntries(rows.map(row => [row.category as string, row.value as number])),
    };
  }

  close(): void {
    this.#db.close();
  }
}
