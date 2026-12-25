import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { syncCaixa } from './caixa.ts';
import { Store } from './database.ts';
import { DEMOGRAPHIC_SERIES, DemographicCache } from './demographics.ts';
import { EXAMPLE_CONTESTS } from './example.ts';
import { runExperiment, summarize } from './experiments.ts';
import { REGISTRATION_SEED, registerNext, registrationReport } from './registration.ts';
import { generateGames } from './generator.ts';
import { DEFAULT_SIMULATIONS, MAX_SIMULATIONS, randomnessReport } from './randomness.ts';
import { DEFAULT_SELECTION_SIMULATIONS, MAX_SELECTION_SIMULATIONS, isLaercioSeedCount, laercioPeriod, LAERCIO_PERIOD, LAERCIO_SEED, LAERCIO_STUDY, loadLaercioReport, MAX_LAERCIO_SEEDS, runLaercio, runLaercioParity } from './laercio.ts';
import { viradaReport } from './virada.ts';

const assets = new Map([
  ['/', { file: 'index.html', type: 'text/html' }],
  ['/laercio', { file: 'laercio.html', type: 'text/html' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css' }],
  ['/app.js', { file: 'app.js', type: 'text/javascript' }],
  ['/ui.js', { file: 'ui.js', type: 'text/javascript' }],
  ['/laercio.js', { file: 'laercio.js', type: 'text/javascript' }],
  ['/aleatoriedade', { file: 'aleatoriedade.html', type: 'text/html' }],
  ['/aleatoriedade.js', { file: 'aleatoriedade.js', type: 'text/javascript' }],
  ['/virada', { file: 'virada.html', type: 'text/html' }],
  ['/virada.js', { file: 'virada.js', type: 'text/javascript' }],
  ['/gerador', { file: 'gerador.html', type: 'text/html' }],
  ['/gerador.js', { file: 'gerador.js', type: 'text/javascript' }],
  ['/registro', { file: 'registro.html', type: 'text/html' }],
  ['/registro.js', { file: 'registro.js', type: 'text/javascript' }],
]);

type ImportState =
  | { status: 'idle' }
  | { status: 'running'; saved: number; target?: number }
  | { status: 'done'; added: number; saved: number }
  | { status: 'error'; message: string; saved: number };

class RequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function send(response: ServerResponse, status: number, data: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

async function readPayload(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new RequestError(415, 'Envie os campos do formulário como JSON.');
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 8192) throw new RequestError(413, 'Formulário maior que o limite permitido.');
    chunks.push(chunk);
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch {
    // O mesmo erro cobre JSON inválido e campos que não vieram em um objeto.
  }
  throw new RequestError(400, 'Formulário inválido.');
}

function optionalContest(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
    throw new RequestError(400, 'Os números dos concursos devem ser inteiros positivos.');
  }
  return value;
}

function requiredSeed(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 256) {
    throw new RequestError(400, 'Informe uma seed de até 256 caracteres.');
  }
  return value;
}

export function createWebServer(store: Store, caixaRequest: typeof fetch = fetch, ibgePath = 'data/ibge.sqlite') {
  let importState: ImportState = { status: 'idle' };

  function withCache<T>(read: (cache: DemographicCache) => T): T {
    const cache = new DemographicCache(ibgePath);
    try { return read(cache); }
    finally { cache.close(); }
  }

  return createServer(async (request, response) => {
    const host = request.headers.host;
    const suffix = request.socket.localPort === 80 ? '' : `:${request.socket.localPort}`;
    if (host !== `127.0.0.1${suffix}` && host !== `localhost${suffix}`) {
      send(response, 403, { message: 'Abra a interface pelo endereço local informado no terminal.' });
      return;
    }

    try {
      const origin = `http://${host}`;
      const url = new URL(request.url ?? '/', origin);
      if (url.origin !== origin || (request.method === 'POST' && request.headers.origin && request.headers.origin !== origin)) {
        throw new RequestError(403, 'Origem diferente da interface local.');
      }

      if (request.method === 'GET') {
        const asset = assets.get(url.pathname);
        if (asset) {
          const data = readFileSync(new URL(`../web/${asset.file}`, import.meta.url));
          response.writeHead(200, {
            'Content-Type': `${asset.type}; charset=utf-8`,
            'Cache-Control': 'no-cache',
            'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
          });
          response.end(data);
          return;
        }
        if (url.pathname === '/api/estado') {
          send(response, 200, {
            histories: { caixa: store.historyOverview('caixa'), exemplo: store.historyOverview('exemplo') },
            experiments: store.listExperiments(),
            importState,
          });
          return;
        }
        if (url.pathname === '/api/laercio') {
          const series = withCache(cache => Object.entries(DEMOGRAPHIC_SERIES).map(([key, id]) => {
            const { year, source, values } = cache.series(id);
            return { key, year, source, count: Object.keys(values).length };
          }));
          send(response, 200, {
            period: LAERCIO_PERIOD, seed: LAERCIO_SEED, maxSeeds: MAX_LAERCIO_SEEDS, latest: store.lastContest('caixa'),
            runs: store.listResearchRuns(LAERCIO_STUDY), series,
          });
          return;
        }
        if (url.pathname === '/api/registros') {
          send(response, 200, { seed: REGISTRATION_SEED, report: registrationReport(store) });
          return;
        }
        if (url.pathname === '/api/virada') {
          const latest = store.lastContest('caixa');
          try {
            send(response, 200, { latest, report: viradaReport(store.history('caixa', latest)) });
          } catch (error) {
            if (error instanceof RangeError) throw new RequestError(409, error.message);
            throw error;
          }
          return;
        }
        if (url.pathname === '/api/aleatoriedade') {
          const source = url.searchParams.get('fonte') ?? 'caixa';
          if (source !== 'caixa' && source !== 'exemplo') throw new RequestError(400, 'Selecione a fonte dos concursos.');
          const latest = store.lastContest(source);
          if (latest === 0) throw new RequestError(409, 'Histórico vazio. Importe os concursos na aba Experimentos.');
          const parameter = (name: string) => {
            const value = url.searchParams.get(name);
            if (value === null || value === '') return undefined;
            if (!/^\d+$/.test(value)) throw new RequestError(400, 'Os campos numéricos devem ser inteiros não negativos.');
            return Number(value);
          };
          const from = parameter('de') ?? 1;
          const through = parameter('ate') ?? latest;
          if (from < 1 || through <= from) throw new RequestError(400, 'O concurso final deve ser posterior ao inicial.');
          if (through > latest) throw new RequestError(409, `O histórico local vai até o concurso ${latest}.`);
          const seed = url.searchParams.get('seed') || undefined;
          if (seed !== undefined && seed.length > 256) throw new RequestError(400, 'Informe uma seed de até 256 caracteres.');
          try {
            const report = randomnessReport(store.history(source, through, from), {
              seed, blocks: parameter('blocos'), simulations: parameter('simulacoes') ?? DEFAULT_SIMULATIONS,
            });
            send(response, 200, { source, latest, maxSimulations: MAX_SIMULATIONS, report });
          } catch (error) {
            if (error instanceof RangeError) throw new RequestError(400, error.message);
            throw error;
          }
          return;
        }
        const researchId = /^\/api\/laercio\/(\d+)$/.exec(url.pathname);
        if (researchId) {
          const id = Number(researchId[1]);
          if (!Number.isSafeInteger(id) || !store.listResearchRuns(LAERCIO_STUDY).some(item => item.id === id)) {
            throw new RequestError(404, 'Estudo Laércio não encontrado.');
          }
          send(response, 200, { id, report: loadLaercioReport(store, id) });
          return;
        }
        const experimentId = /^\/api\/experimentos\/(\d+)$/.exec(url.pathname);
        if (experimentId) {
          const id = Number(experimentId[1]);
          if (!Number.isSafeInteger(id) || !store.listExperiments().some(item => item.id === id)) {
            throw new RequestError(404, 'Experimento não encontrado.');
          }
          const data = store.loadExperiment(id);
          send(response, 200, { ...data, summary: summarize(data.results, data.experiment.fitThrough) });
          return;
        }
      }

      if (request.method === 'POST' && url.pathname === '/api/registros') {
        const fields = await readPayload(request);
        try {
          send(response, 201, registerNext(store, requiredSeed(fields.seed ?? REGISTRATION_SEED)));
        } catch (error) {
          if (error instanceof RangeError) throw new RequestError(409, error.message);
          throw error;
        }
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/gerador') {
        const { count } = await readPayload(request);
        try {
          send(response, 200, { games: generateGames(count as number), generatedAt: new Date().toISOString() });
        } catch (error) {
          if (error instanceof RangeError) throw new RequestError(400, error.message);
          throw error;
        }
        return;
      }

      if (request.method === 'POST' && url.pathname === '/api/laercio') {
        const fields = await readPayload(request);
        const seed = requiredSeed(fields.seed);
        const seedCount = fields.seedCount === undefined ? 1 : fields.seedCount;
        if (!isLaercioSeedCount(seedCount)) {
          throw new RequestError(400, `Informe uma quantidade de seeds entre 1 e ${MAX_LAERCIO_SEEDS}.`);
        }
        const selectionSimulations = fields.selectionSimulations ?? DEFAULT_SELECTION_SIMULATIONS;
        if (typeof selectionSimulations !== 'number' || !Number.isInteger(selectionSimulations) ||
            selectionSimulations < 0 || selectionSimulations > MAX_SELECTION_SIMULATIONS) {
          throw new RequestError(400, `Informe de 0 a ${MAX_SELECTION_SIMULATIONS} simulações da escolha.`);
        }
        const mode = fields.mode ?? 'full';
        if (mode !== 'full' && mode !== 'parity') throw new RequestError(400, 'Selecione o tipo de estudo.');
        const period = laercioPeriod(optionalContest(fields.from), optionalContest(fields.through), optionalContest(fields.fitThrough));
        if (period.through < period.from) throw new RequestError(400, 'O concurso final deve ser igual ou posterior ao inicial.');
        if (mode === 'parity' && fields.fitThrough !== undefined) {
          throw new RequestError(400, 'O teste de paridade usa todo o período e dispensa corte de ajuste.');
        }
        if (store.lastContest('caixa') < period.through) {
          throw new RequestError(409, `Atualize o histórico oficial até o concurso ${period.through} na aba Experimentos.`);
        }
        try {
          const { id } = mode === 'parity' ? runLaercioParity(store, seed, seedCount, period)
            : withCache(cache => runLaercio(store, cache, seed, seedCount, period, selectionSimulations));
          send(response, 201, { id });
        } catch (error) {
          if (error instanceof RangeError) throw new RequestError(400, error.message);
          throw error;
        }
        return;
      }

      if (request.method === 'POST' && ['/api/importar', '/api/experimentos'].includes(url.pathname)) {
        const fields = await readPayload(request);
        const { source } = fields;
        if (source !== 'caixa' && source !== 'exemplo') throw new RequestError(400, 'Selecione a fonte dos concursos.');

        if (url.pathname === '/api/importar') {
          if (source === 'exemplo') {
            send(response, 200, store.importContests('exemplo', EXAMPLE_CONTESTS));
            return;
          }
          if (importState.status !== 'running') {
            importState = { status: 'running', saved: store.lastContest('caixa') };
            void syncCaixa(store, {
              request: caixaRequest,
              progress: (saved, target) => { importState = { status: 'running', saved, target }; },
            }).then(({ added }) => {
              importState = { status: 'done', added, saved: store.lastContest('caixa') };
            }, error => {
              importState = { status: 'error', message: String(error.message), saved: store.lastContest('caixa') };
            });
          }
          send(response, 202, importState);
          return;
        }

        const seed = requiredSeed(fields.seed);
        try {
          const id = runExperiment(store, {
            source, seed, from: optionalContest(fields.from), through: optionalContest(fields.through),
            fitThrough: optionalContest(fields.fitThrough),
          });
          send(response, 201, { id });
        } catch (error) {
          throw new RequestError(400, error instanceof Error ? error.message : 'Não foi possível rodar o experimento.');
        }
        return;
      }

      throw new RequestError(404, 'Página não encontrada.');
    } catch (error) {
      if (error instanceof RequestError) send(response, error.status, { message: error.message });
      else {
        console.error(error);
        send(response, 500, { message: 'Ocorreu um erro no servidor local. Consulte o terminal.' });
      }
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { db: { type: 'string' }, 'ibge-db': { type: 'string' }, porta: { type: 'string', default: '4173' } } });
  const port = Number(values.porta);
  if (!/^\d+$/.test(values.porta) || !Number.isInteger(port) || port < 1 || port > 65_535) {
    console.error('Informe uma porta entre 1 e 65535.');
    process.exitCode = 1;
  } else {
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    const server = createWebServer(store, fetch, values['ibge-db']);
    server.once('error', error => {
      console.error(`Falha ao iniciar o servidor: ${error.message}`);
      store.close();
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => console.log(`Mega-Sena disponível em http://127.0.0.1:${port}`));
  }
}
