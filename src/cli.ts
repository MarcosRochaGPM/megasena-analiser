import { parseArgs } from 'node:util';
import { syncCaixa } from './caixa.ts';
import { Store } from './database.ts';
import { EXAMPLE_CONTESTS } from './example.ts';
import { runExperiment, summarize } from './experiments.ts';
import { generateGames, NO_GUARANTEE } from './generator.ts';
import { randomnessReport } from './randomness.ts';
import { REGISTRATION_SEED, registerNext, registrationReport } from './registration.ts';
import { viradaReport } from './virada.ts';

const help = `Mega-Sena — histórico e simulação local

  npm run mega -- importar [--ate CONCURSO | --exemplo]
  npm run mega -- rodar --seed VALOR [--de CONCURSO] [--ate CONCURSO]
                         [--ajuste-ate CONCURSO] [--exemplo] [--detalhes]
  npm run mega -- comparar --id EXPERIMENTO [--detalhes]
  npm run mega -- aleatoriedade [--de CONCURSO] [--ate CONCURSO] [--blocos N]
                         [--simulacoes N] [--seed VALOR] [--exemplo] [--detalhes] [--json]
  npm run mega -- virada [--simulacoes N] [--seed VALOR] [--detalhes] [--json]
  npm run mega -- gerar [--virada] [--jogos N]
  npm run mega -- registrar [--seed VALOR]
  npm run mega -- registros [--detalhes] [--json]

Use --db CAMINHO em qualquer comando, exceto gerar, para escolher o banco (padrão: data/megasena.sqlite).
Use --exemplo em importar e rodar para trabalhar com os dados fictícios integrados.
Use --detalhes para exibir as dezenas e o total de coincidências de cada concurso.
Em aleatoriedade, --detalhes lista a frequência de cada dezena e --json imprime o relatório completo.
virada conta as dezenas das Megas da Virada oficiais e compara as repetições com o acaso; --detalhes lista cada edição.
gerar sorteia jogos com o gerador criptográfico do sistema, sem seed, histórico ou banco.
registrar congela as regras para o próximo concurso oficial; registros pontua os concursos já importados.`;

const textOption = { type: 'string' } as const;
const flagOption = { type: 'boolean' } as const;

function integerOption(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < 1) {
    throw new Error(`--${flag} deve ser um inteiro positivo.`);
  }
  return number;
}

function showExperiment(store: Store, id: number, details: boolean): void {
  const { experiment, results } = store.loadExperiment(id);
  const { source, seed, from, fitThrough, through, engineVersion } = experiment;
  const observedLabel = source === 'caixa' ? 'CAIXA' : 'Exemplo';
  console.log(`Experimento ${id} | ${source === 'caixa' ? 'Resultados oficiais da CAIXA' : 'EXEMPLO FICTÍCIO'} | seed ${JSON.stringify(seed)} | motor v${engineVersion}`);

  console.log(`Ajuste: concursos ${from}–${fitThrough} | Teste: concursos ${fitThrough + 1}–${through}`);
  const summary = summarize(results, fitThrough).map(row => ({
    Fase: row.phase === 'ajuste' ? 'Ajuste' : 'Teste',
    Estratégia: row.strategy,
    Concursos: row.count,
    'Média de acertos': row.average.toFixed(3),
    'Δ vs. uniforme': row.delta.toFixed(3),
    'Frequência por acertos (0–6)': row.histogram.join(' / '),
  }));
  console.table(summary);

  if (details) {
    const format = (numbers: readonly number[]) => numbers.map(n => String(n).padStart(2, '0')).join(' ');
    console.table(results.map(result => ({
      Fase: result.contest <= fitThrough ? 'Ajuste' : 'Teste',
      Concurso: result.contest,
      Data: result.date,
      Estratégia: result.strategy,
      Simulação: format(result.generated),
      [observedLabel]: format(result.observed),
      Acertos: result.hits,
    })));
  }
}

const decimal = (value: number, digits: number) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pValue = (p: number) => p < 0.0001 ? '< 0,0001' : decimal(p, 4);

function showRandomness(report: ReturnType<typeof randomnessReport>, source: 'caixa' | 'exemplo', details: boolean): void {
  const { period, tests, blocks, frequencies, seed, simulations } = report;
  console.log(`Testes de aleatoriedade | ${source === 'caixa' ? 'Resultados oficiais da CAIXA' : 'EXEMPLO FICTÍCIO'} | concursos ${period.from}–${period.through} (${period.contests}) | ${period.firstDate} a ${period.lastDate}`);
  console.table(tests.map(test => ({
    Teste: test.name,
    Método: test.method,
    Estatística: decimal(test.statistic, 2) + (test.df === null ? '' : ` (gl ${test.df})`),
    Observado: decimal(test.observed, 2),
    Esperado: test.id === 'frequencias' ? '—' : decimal(test.expected, 2),
    p: pValue(test.p),
    'p ajustado (Holm)': pValue(test.pHolm),
  })));
  console.log(`Holm corrige os p para os ${tests.length} testes. Pares: ${simulations} simulações com a seed ${JSON.stringify(seed)}.`);
  if (blocks.length) {
    console.log('Frequência das dezenas por bloco consecutivo:');
    console.table(blocks.map(block => ({
      Concursos: `${block.from}–${block.through}`, Sorteios: block.contests, 'Qui-quadrado (gl 59)': decimal(block.statistic, 2), p: pValue(block.p),
    })));
  }
  if (details) {
    console.table([...frequencies].sort((a, b) => b.count - a.count).map(row => ({
      Dezena: String(row.ball).padStart(2, '0'), Sorteada: row.count, Esperado: decimal(row.expected, 1), z: decimal(row.z, 2),
    })));
  }
}

const twoDigits = (numbers: readonly number[]) => numbers.map(n => String(n).padStart(2, '0')).join(' ');

function showVirada({ seed, simulations, editions, comparisons, ranking }: ReturnType<typeof viradaReport>, details: boolean): void {
  const amount = (value: number) => decimal(value, Number.isInteger(value) ? 0 : 1);
  console.log(`Mega da Virada | Resultados oficiais da CAIXA | ${editions.length} edições, de ${editions[0].year} a ${editions[editions.length - 1].year}`);
  console.table(ranking.map(({ count, balls, expected }) => ({
    Vezes: count, Dezenas: balls.length, 'Esperado no acaso': decimal(expected, 1), Quais: twoDigits(balls),
  })));
  console.table(comparisons.map(({ name, observed, mean, range95, atLeast }) => ({
    Medida: name, Observado: amount(observed), 'Média no acaso': decimal(mean, 1),
    'Faixa de 95%': range95.map(amount).join(' a '), 'Igual ou maior no acaso': `${decimal(100 * atLeast, 1)}%`,
  })));
  console.log(`Acaso: ${simulations} históricos uniformes simulados com a seed ${JSON.stringify(seed)}. As dezenas mais sorteadas não têm vantagem na próxima virada.`);
  if (details) {
    console.table(editions.map(({ year, contest, date, numbers, repeated }) => ({
      Virada: year, Concurso: contest, Data: date, Dezenas: twoDigits(numbers), 'Repetidas do ano anterior': twoDigits(repeated) || '—',
    })));
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h') {
    console.log(help);
    return;
  }

  const common = { db: textOption, help: { ...flagOption, short: 'h' } };
  if (command === 'importar') {
    const { values } = parseArgs({ args, options: { ...common, ate: textOption, exemplo: flagOption } });
    if (values.help) return console.log(help);
    const through = integerOption(values.ate, 'ate');
    if (values.exemplo && through !== undefined) throw new Error('Use --ate somente ao importar da CAIXA.');

    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      if (values.exemplo) {
        const { added, unchanged } = store.importContests('exemplo', EXAMPLE_CONTESTS);
        console.log(`EXEMPLO FICTÍCIO | ${added} inseridos, ${unchanged} já gravados.`);
        return;
      }
      let lastProgress = store.lastContest('caixa');
      const { added } = await syncCaixa(store, {
        through,
        progress: (saved, target) => {
          if (saved - lastProgress >= 300 || saved === target) {
            console.log(`CAIXA | Progresso: concurso ${saved} de ${target}.`);
            lastProgress = saved;
          }
        },
      });
      console.log(`CAIXA | ${added} novos concursos. Histórico local até ${store.lastContest('caixa')}.`);
    } finally {
      store.close();
    }
    return;
  }

  if (command === 'rodar') {
    const { values } = parseArgs({ args, options: {
      ...common, seed: textOption, de: textOption, ate: textOption, 'ajuste-ate': textOption,
      exemplo: flagOption, detalhes: flagOption,
    } });
    if (values.help) return console.log(help);
    if (!values.seed?.trim()) throw new Error('Informe uma --seed, por exemplo --seed estudo-1.');

    const source = values.exemplo ? 'exemplo' : 'caixa';
    const from = integerOption(values.de, 'de') ?? 1;
    const requestedEnd = integerOption(values.ate, 'ate');
    const requestedFit = integerOption(values['ajuste-ate'], 'ajuste-ate');
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      if (store.lastContest(source) === 0) {
        throw new Error(`Histórico vazio. Execute npm run mega -- importar${values.exemplo ? ' --exemplo' : ''}.`);
      }
      const id = runExperiment(store, { source, seed: values.seed, from, through: requestedEnd, fitThrough: requestedFit });
      showExperiment(store, id, Boolean(values.detalhes));
    } finally {
      store.close();
    }
    return;
  }

  if (command === 'comparar') {
    const { values } = parseArgs({ args, options: { ...common, id: textOption, detalhes: flagOption } });
    if (values.help) return console.log(help);
    const id = integerOption(values.id, 'id');
    if (id === undefined) throw new Error('Informe --id com o número do experimento.');
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      showExperiment(store, id, Boolean(values.detalhes));
    } finally {
      store.close();
    }
    return;
  }

  if (command === 'aleatoriedade') {
    const { values } = parseArgs({ args, options: {
      ...common, de: textOption, ate: textOption, blocos: textOption, simulacoes: textOption, seed: textOption,
      exemplo: flagOption, detalhes: flagOption, json: flagOption,
    } });
    if (values.help) return console.log(help);
    const source = values.exemplo ? 'exemplo' : 'caixa';
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      const latest = store.lastContest(source);
      if (latest === 0) throw new Error(`Histórico vazio. Execute npm run mega -- importar${values.exemplo ? ' --exemplo' : ''}.`);
      const from = integerOption(values.de, 'de') ?? 1;
      const through = integerOption(values.ate, 'ate') ?? latest;
      if (through > latest) throw new Error(`O histórico local vai até o concurso ${latest}.`);
      if (through <= from) throw new Error('O concurso final deve ser posterior ao inicial.');
      const blocks = values.blocos === '0' ? 0 : integerOption(values.blocos, 'blocos');
      const report = randomnessReport(store.history(source, through, from), {
        seed: values.seed, simulations: integerOption(values.simulacoes, 'simulacoes'), blocks,
      });
      if (values.json) return console.log(JSON.stringify(report, null, 2));
      showRandomness(report, source, Boolean(values.detalhes));
    } finally {
      store.close();
    }
    return;
  }

  if (command === 'virada') {
    const { values } = parseArgs({ args, options: { ...common, simulacoes: textOption, seed: textOption, detalhes: flagOption, json: flagOption } });
    if (values.help) return console.log(help);
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      const report = viradaReport(store.history('caixa', store.lastContest('caixa')), {
        seed: values.seed, simulations: integerOption(values.simulacoes, 'simulacoes'),
      });
      if (values.json) return console.log(JSON.stringify(report, null, 2));
      showVirada(report, Boolean(values.detalhes));
    } finally {
      store.close();
    }
    return;
  }

  if (command === 'gerar') {
    const { values } = parseArgs({ args, options: { help: common.help, virada: flagOption, jogos: textOption } });
    if (values.help) return console.log(help);
    const games = generateGames(integerOption(values.jogos, 'jogos'));
    console.log(`Gerador de sorteio | ${values.virada ? 'Mega da Virada' : 'Mega-Sena'}`);
    for (const game of games) console.log(`  ${twoDigits(game)}`);
    console.log(`AVISO: ${NO_GUARANTEE}`);
    return;
  }

  if (command === 'registrar' || command === 'registros') {
    const { values } = parseArgs({ args, options: { ...common, seed: textOption, detalhes: flagOption, json: flagOption } });
    if (values.help) return console.log(help);
    const store = new Store(values.db ?? 'data/megasena.sqlite');
    try {
      if (command === 'registrar') {
        const { target, createdAt, hashes } = registerNext(store, values.seed ?? REGISTRATION_SEED);
        console.log(`Registro prévio do concurso ${target} gravado em ${createdAt}. Ele vale se o horário for anterior às 20h de Brasília do dia do sorteio.`);
        console.table(hashes.map(({ rule, hash }) => ({ Regra: rule, 'SHA-256': hash })));
        console.log('Depois do sorteio, rode npm run mega -- importar e npm run mega -- registros.');
        return;
      }
      const report = registrationReport(store);
      if (values.json) return console.log(JSON.stringify(report, null, 2));
      const pct = (value: number) => `${value > 0 ? '+' : ''}${(value * 100).toFixed(3)}%`;
      console.log(`Registro prévio | histórico até ${report.latest} | próximo concurso ${report.next}${report.registeredNext ? ' (registrado)' : ' (sem registro)'}`);
      console.table(report.rules.map(rule => ({
        Regra: rule.name, Concursos: rule.contests, Pendentes: rule.pending, 'Acertos da seed': rule.hits,
        'Acertos esperados': rule.expectedHits ? rule.expectedHits.mean.toFixed(4) : '—',
        'Ganho de Brier': rule.skill ? pct(rule.skill.mean) : '—',
        'IC 95%': rule.skill?.approximate95 ? `${pct(rule.skill.approximate95[0])} a ${pct(rule.skill.approximate95[1])}` : '—',
      })));
      console.log('Só entram os registros íntegros e gravados antes das 20h de Brasília do dia do sorteio.');
      if (values.detalhes) {
        console.table(report.entries.map(entry => ({
          Concurso: entry.target, Regra: entry.rule, Situação: entry.status, Registrado: entry.createdAt,
          Dezenas: entry.numbers.join(' '), Sorteio: entry.observed?.join(' ') ?? '—', Acertos: entry.hits ?? '—',
          Brier: entry.brier?.toFixed(4) ?? '—',
        })));
      }
    } finally {
      store.close();
    }
    return;
  }

  throw new Error(`Comando desconhecido: ${command}. Use --help para ver os comandos.`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
