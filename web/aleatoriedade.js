import { api, byId, element, formatDate, integer, range, reportError, status } from './ui.js';

const form = byId('randomness-form');
const source = byId('source');
const contestFrom = byId('contest-from');
const contestThrough = byId('contest-through');
const blocks = byId('blocks');
const simulations = byId('simulations');
const seed = byId('seed');
const runButton = byId('run-button');
const fixed = digits => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pValue = p => p < 0.0001 ? '< 0,0001' : fixed(4).format(p);

function pCell(p) {
  const cell = element('td', p < 0.05 ? 'count' : '', pValue(p));
  if (p < 0.05) cell.title = 'Abaixo de 0,05';
  return cell;
}

function render({ report, source: origin }) {
  const { period, tests, blocks: blockRows, frequencies } = report;
  const label = origin === 'caixa' ? 'Resultados oficiais' : 'Exemplo fictício';
  byId('tests-period').textContent = `${label} · concursos ${range(period.from, period.through)} · ${formatDate(period.firstDate)} a ${formatDate(period.lastDate)} · ${integer.format(period.contests)} sorteios`;
  byId('tests-empty').hidden = true;
  byId('tests-content').hidden = false;
  byId('tests-rows').replaceChildren(...tests.map(test => {
    const statistic = test.method === 'z' ? `z = ${signed.format(test.statistic)}`
      : `${fixed(2).format(test.statistic)}${test.df === null ? '' : ` (gl ${test.df})`}`;
    const name = element('th', 'test-name', [test.name, element('span', 'metadata', test.description)]);
    name.scope = 'row';
    const amount = value => Math.abs(value - Math.round(value)) < 1e-9 ? integer.format(Math.round(value)) : fixed(2).format(value);
    return element('tr', '', [
      name,
      element('td', '', statistic),
      element('td', '', test.id === 'frequencias' ? `maior desvio ${fixed(1).format(test.observed)}` : amount(test.observed)),
      element('td', '', test.id === 'frequencias' ? '—' : amount(test.expected)),
      pCell(test.p),
      pCell(test.pHolm),
    ]);
  }));

  byId('blocks-panel').hidden = blockRows.length === 0;
  byId('blocks-rows').replaceChildren(...blockRows.map(block => element('tr', '', [
    element('td', '', range(block.from, block.through)),
    element('td', '', integer.format(block.contests)),
    element('td', '', fixed(2).format(block.statistic)),
    pCell(block.p),
  ])));

  byId('balls-panel').hidden = false;
  byId('balls-note').textContent = `Cada dezena deveria sair ${fixed(1).format(frequencies[0].expected)} vezes no período. O z mede o desvio em desvios-padrão. Entre 60 dezenas, espera-se que cerca de três passem de ±2 por acaso.`;
  byId('ball-grid').replaceChildren(...frequencies.map(row => {
    const tone = row.z >= 2 ? ' above' : row.z <= -2 ? ' below' : '';
    const item = element('li', `ball-cell${tone}`, [
      element('strong', '', String(row.ball).padStart(2, '0')),
      element('span', '', integer.format(row.count)),
      element('span', 'metadata', `z ${signed.format(row.z)}`),
    ]);
    item.setAttribute('aria-label', `Dezena ${row.ball}: ${row.count} vezes, z ${signed.format(row.z)}`);
    return item;
  }));
}

async function run() {
  runButton.disabled = true;
  status('run-status', 'Calculando os testes…');
  try {
    const query = new URLSearchParams({ fonte: source.value, seed: seed.value, simulacoes: simulations.value });
    if (contestFrom.value) query.set('de', contestFrom.value);
    if (contestThrough.value) query.set('ate', contestThrough.value);
    if (blocks.value) query.set('blocos', blocks.value);
    const data = await api(`/api/aleatoriedade?${query}`);
    contestThrough.max = String(data.latest);
    simulations.max = String(data.maxSimulations);
    if (!contestThrough.value) contestThrough.value = String(data.report.period.through);
    render(data);
    status('run-status');
  } catch (error) {
    reportError('run-status', error);
  } finally {
    runButton.disabled = false;
  }
}

form.addEventListener('submit', event => { event.preventDefault(); run(); });
source.addEventListener('change', () => { contestThrough.value = ''; contestFrom.value = '1'; });
byId('reconnect').addEventListener('click', run);
await run();
