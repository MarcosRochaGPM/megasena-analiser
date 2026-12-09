import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseContest } from './history.ts';
import type { Contest, Source } from './history.ts';
import { ENGINE_VERSION } from './simulation.ts';
import type { Period, Result } from './simulation.ts';

interface ContestRow {
  contest: number;
  draw_date: string;
  numbers: string;
}

interface Experiment extends Period {
  id: number;
  source: Source;
  seed: string;
  engineVersion: number;
  createdAt: string;
}

export interface StoredResult extends Result {
  date: string;
  observed: readonly number[];
}

type ResearchPeriod = Omit<Period, 'fitThrough'> & { fitThrough: number | null };

const createResearchRuns = `
  CREATE TABLE IF NOT EXISTS research_runs (
    id INTEGER PRIMARY KEY,
    study TEXT NOT NULL,
    seed TEXT NOT NULL,
    first_contest INTEGER NOT NULL,
    fit_through INTEGER,
    last_contest INTEGER NOT NULL,
    report TEXT NOT NULL CHECK (json_valid(report)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CHECK (first_contest > 0 AND first_contest <= last_contest),
    CHECK (fit_through IS NULL OR (first_contest <= fit_through AND fit_through < last_contest))
  ) STRICT;
`;

export class Store {
  #db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;

      CREATE TABLE IF NOT EXISTS contests (
        source TEXT NOT NULL CHECK (source IN ('caixa', 'exemplo')),
        contest INTEGER NOT NULL CHECK (contest > 0),
        draw_date TEXT NOT NULL,
        numbers TEXT NOT NULL,
        PRIMARY KEY (source, contest)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS experiments (
        id INTEGER PRIMARY KEY,
        source TEXT NOT NULL CHECK (source IN ('caixa', 'exemplo')),
        seed TEXT NOT NULL,
        first_contest INTEGER NOT NULL,
        fit_through INTEGER NOT NULL,
        last_contest INTEGER NOT NULL,
        engine_version INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
        CHECK (first_contest <= fit_through AND fit_through < last_contest)
      ) STRICT;

      CREATE TABLE IF NOT EXISTS results (
        experiment_id INTEGER NOT NULL REFERENCES experiments(id),
        contest INTEGER NOT NULL,
        strategy TEXT NOT NULL CHECK (strategy IN ('uniforme', 'data-20h', 'frequencia')),
        generated TEXT NOT NULL,
        hits INTEGER NOT NULL CHECK (hits BETWEEN 0 AND 6),
        PRIMARY KEY (experiment_id, contest, strategy)
      ) STRICT;

      ${createResearchRuns}

      CREATE TABLE IF NOT EXISTS registrations (
        id INTEGER PRIMARY KEY,
        target_contest INTEGER NOT NULL CHECK (target_contest > 1),
        rule TEXT NOT NULL,
        payload TEXT NOT NULL CHECK (json_valid(payload)),
        hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (target_contest, rule)
      ) STRICT;
    `);
    const needsMigration = () => this.#db.prepare('PRAGMA table_info(research_runs)').all()
      .some(column => column.name === 'fit_through' && column.notnull === 1);
    if (needsMigration()) {
      this.#transaction(() => {
        if (!needsMigration()) return;
        this.#db.exec(`
          ALTER TABLE research_runs RENAME TO research_runs_previous;
          ${createResearchRuns}
          INSERT INTO research_runs (id, study, seed, first_contest, fit_through, last_contest, report, created_at)
          SELECT id, study, seed, first_contest, fit_through, last_contest, report, created_at FROM research_runs_previous;
          DROP TABLE research_runs_previous;
        `);
      });
    }
  }

  close(): void {
    this.#db.close();
  }

  lastContest(source: Source): number {
    const row = this.#db.prepare('SELECT MAX(contest) AS latest FROM contests WHERE source = ?').get(source);
    return (row?.latest as number | null) ?? 0;
  }

  historyOverview(source: Source): { latest: number; firstDate: string | null; lastDate: string | null } {
    const date = this.#db.prepare('SELECT draw_date FROM contests WHERE source = ? AND contest = ?');
    const latest = this.lastContest(source);
    return {
      latest,
      firstDate: (date.get(source, 1)?.draw_date as string | undefined) ?? null,
      lastDate: (date.get(source, latest)?.draw_date as string | undefined) ?? null,
    };
  }

  importContests(source: Source, records: readonly unknown[]): { added: number; unchanged: number } {
    const contests = records.map(parseContest).sort((a, b) => a.number - b.number);
    const getContest = this.#db.prepare('SELECT draw_date, numbers FROM contests WHERE source = ? AND contest = ?');
    const insert = this.#db.prepare('INSERT INTO contests (source, contest, draw_date, numbers) VALUES (?, ?, ?, ?)');

    return this.#transaction(() => {
      let last = this.lastContest(source);
      let previousDate = getContest.get(source, last)?.draw_date as string | undefined;
      let added = 0;
      for (const { number, date, numbers } of contests) {
        const encoded = JSON.stringify(numbers);
        if (number <= last) {
          const stored = getContest.get(source, number);
          if (stored?.draw_date !== date || stored.numbers !== encoded) {
            throw new Error(`Concurso ${number} diverge do histórico gravado. Lote cancelado.`);
          }
          continue;
        }
        if (number !== last + 1) {
          throw new Error(`Lacuna no histórico: esperado concurso ${last + 1}, recebido ${number}.`);
        }
        if (previousDate && date < previousDate) {
          throw new Error(`A data do concurso ${number} antecede a do concurso ${last}.`);
        }
        insert.run(source, number, date, encoded);
        added++;
        last = number;
        previousDate = date;
      }
      return { added, unchanged: contests.length - added };
    });
  }

  history(source: Source, through: number, from = 1): Contest[] {
    const rows = this.#db.prepare(`
      SELECT contest, draw_date, numbers FROM contests WHERE source = ? AND contest BETWEEN ? AND ? ORDER BY contest
    `).all(source, from, through) as unknown as ContestRow[];
    return rows.map(row => ({ number: row.contest, date: row.draw_date, numbers: JSON.parse(row.numbers) }));
  }

  saveExperiment(source: Source, seed: string, period: Period, results: readonly Result[]): number {
    return this.#transaction(() => {
      const { lastInsertRowid } = this.#db.prepare(`
        INSERT INTO experiments (source, seed, first_contest, fit_through, last_contest, engine_version)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(source, seed, period.from, period.fitThrough, period.through, ENGINE_VERSION);
      const insert = this.#db.prepare(`
        INSERT INTO results (experiment_id, contest, strategy, generated, hits) VALUES (?, ?, ?, ?, ?)
      `);
      for (const result of results) {
        insert.run(lastInsertRowid, result.contest, result.strategy, JSON.stringify(result.generated), result.hits);
      }
      return Number(lastInsertRowid);
    });
  }

  listExperiments(): Experiment[] {
    return this.#db.prepare(`
      SELECT id, source, seed, first_contest AS "from", fit_through AS fitThrough, last_contest AS through,
             engine_version AS engineVersion, created_at AS createdAt
      FROM experiments ORDER BY id DESC
    `).all() as unknown as Experiment[];
  }

  loadExperiment(id: number): { experiment: Experiment; results: StoredResult[] } {
    const experiment = this.#db.prepare(`
      SELECT id, source, seed, first_contest AS "from", fit_through AS fitThrough, last_contest AS through,
             engine_version AS engineVersion, created_at AS createdAt
      FROM experiments WHERE id = ?
    `).get(id) as unknown as Experiment | undefined;
    if (!experiment) throw new Error(`Experimento ${id} não encontrado.`);

    const rows = this.#db.prepare(`
      SELECT r.strategy, r.contest, r.generated, r.hits, c.draw_date AS date, c.numbers AS observed
      FROM results AS r
      JOIN contests AS c ON c.contest = r.contest AND c.source = ?
      WHERE r.experiment_id = ? ORDER BY r.contest, r.strategy
    `).all(experiment.source, id) as unknown as Array<
      Omit<StoredResult, 'generated' | 'observed'> & { generated: string; observed: string }
    >;
    const results = rows.map(row => ({
      ...row,
      generated: JSON.parse(row.generated),
      observed: JSON.parse(row.observed),
    }));
    return { experiment, results };
  }

  saveResearchRun(study: string, seed: string, period: ResearchPeriod, report: unknown): number {
    const { lastInsertRowid } = this.#db.prepare(`
      INSERT INTO research_runs (study, seed, first_contest, fit_through, last_contest, report)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(study, seed, period.from, period.fitThrough, period.through, JSON.stringify(report));
    return Number(lastInsertRowid);
  }

  listResearchRuns(study: string): Array<ResearchPeriod & { id: number; seed: string; createdAt: string }> {
    return this.#db.prepare(`
      SELECT id, seed, created_at AS createdAt, first_contest AS "from", fit_through AS fitThrough, last_contest AS through
      FROM research_runs WHERE study = ? ORDER BY id DESC
    `).all(study) as unknown as Array<ResearchPeriod & { id: number; seed: string; createdAt: string }>;
  }

  researchReport(study: string, id: number): unknown {
    const row = this.#db.prepare('SELECT report FROM research_runs WHERE study = ? AND id = ?').get(study, id);
    if (!row) throw new Error(`Estudo ${study} #${id} não encontrado.`);
    return JSON.parse(row.report as string);
  }

  saveRegistrations(rows: readonly { target: number; rule: string; payload: string; hash: string; createdAt: string }[]): number[] {
    return this.#transaction(() => {
      const insert = this.#db.prepare('INSERT INTO registrations (target_contest, rule, payload, hash, created_at) VALUES (?, ?, ?, ?, ?)');
      return rows.map(row => Number(insert.run(row.target, row.rule, row.payload, row.hash, row.createdAt).lastInsertRowid));
    });
  }

  listRegistrations(): { id: number; target: number; rule: string; payload: string; hash: string; createdAt: string }[] {
    return this.#db.prepare(`
      SELECT id, target_contest AS target, rule, payload, hash, created_at AS createdAt FROM registrations ORDER BY target_contest DESC, id
    `).all() as unknown as { id: number; target: number; rule: string; payload: string; hash: string; createdAt: string }[];
  }

  #transaction<T>(write: () => T): T {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = write();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
}
