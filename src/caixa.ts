import { setTimeout as delay } from 'node:timers/promises';
import type { Store } from './database.ts';
import { parseContest } from './history.ts';
import type { Contest } from './history.ts';

export const CAIXA_URL = 'https://servicebus2.caixa.gov.br/portaldeloterias/api/megasena';
const BATCH_SIZE = 30;
const CONCURRENT_REQUESTS = 6;
const MAX_ATTEMPTS = 3;

function parseCaixa(value: unknown, expected?: number): Contest {
  if (typeof value !== 'object' || value === null) throw new Error('Resposta da CAIXA inválida.');
  const { numero, dataApuracao, listaDezenas, tipoJogo } = value as Record<string, unknown>;
  if (tipoJogo !== 'MEGA_SENA' || (expected !== undefined && numero !== expected)) {
    throw new Error(`A CAIXA devolveu modalidade ou concurso diferente do solicitado (${expected ?? 'mais recente'}).`);
  }

  const date = typeof dataApuracao === 'string'
    ? dataApuracao.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, '$3-$2-$1')
    : dataApuracao;
  const numbers = Array.isArray(listaDezenas) ? listaDezenas.map(number =>
    typeof number === 'string' && /^\d{1,2}$/.test(number) ? Number(number) : number,
  ) : listaDezenas;
  return parseContest({ number: numero, date, numbers });
}

async function fetchContest(request: typeof fetch, number?: number): Promise<Contest> {
  const url = number === undefined ? CAIXA_URL : `${CAIXA_URL}/${number}`;
  for (let attempt = 1; ; attempt++) {
    let response: Response | undefined;
    try {
      response = await request(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) return parseCaixa(await response.json(), number);
      await response.body?.cancel();
      throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      const retryable = !response || response.status === 429 || response.status >= 500;
      if (!retryable || attempt === MAX_ATTEMPTS) {
        throw new Error(`Falha ao consultar a CAIXA (${number ?? 'concurso mais recente'}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
      const retryAfter = Number(response?.headers.get('Retry-After'));
      await delay(retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : attempt * 500);
    }
  }
}

export async function syncCaixa(
  store: Store,
  options: {
    through?: number;
    request?: typeof fetch;
    progress?: (savedThrough: number, target: number) => void;
  } = {},
): Promise<{ added: number; target: number }> {
  const requested = options.through;
  if (requested !== undefined) {
    if (!Number.isSafeInteger(requested) || requested < 1) {
      throw new Error('O limite de importação deve ser um inteiro positivo.');
    }
    if (requested <= store.lastContest('caixa')) return { added: 0, target: requested };
  }

  const request = options.request ?? fetch;
  const latest = await fetchContest(request);
  const target = requested ?? latest.number;
  if (target > latest.number) {
    throw new Error(`O limite deve estar entre 1 e o último concurso publicado pela CAIXA (${latest.number}).`);
  }

  let added = 0;
  for (let first = store.lastContest('caixa') + 1; first <= target; first += BATCH_SIZE) {
    const last = Math.min(first + BATCH_SIZE - 1, target);
    const batch: Contest[] = [];
    for (let start = first; start <= last; start += CONCURRENT_REQUESTS) {
      const size = Math.min(last - start + 1, CONCURRENT_REQUESTS);
      const group = await Promise.all(Array.from({ length: size }, (_, index) => {
        const number = start + index;
        return number === latest.number ? latest : fetchContest(request, number);
      }));
      batch.push(...group);
    }
    added += store.importContests('caixa', batch).added;
    options.progress?.(last, target);
  }
  return { added, target };
}
