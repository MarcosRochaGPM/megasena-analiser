import { api, balls, byId, element, formatDate, integer, reportError, status } from './ui.js';

const oneDecimal = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });
const amount = value => Number.isInteger(value) ? integer.format(value) : oneDecimal.format(value);
const times = count => count === 0 ? 'Nunca' : count === 1 ? '1 vez' : `${integer.format(count)} vezes`;

function rowHeader(content, className = '') {
  const cell = element('th', className, content);
  cell.scope = 'row';
  return cell;
}

function render({ report }) {
  const { editions, ranking, comparisons, simulations } = report;
  const first = editions[0];
  const last = editions[editions.length - 1];
  byId('virada-content').hidden = false;

  byId('ranking-note').textContent = `Resultados oficiais · ${integer.format(editions.length)} viradas, de ${first.year} a ${last.year}. O esperado é quantas das 60 dezenas ficariam em cada linha num sorteio ao acaso.`;
  byId('ranking-rows').replaceChildren(...ranking.map(({ count, balls: numbers, expected }) => {
    const set = balls(numbers);
    set.classList.add('wrap-balls');
    return element('tr', '', [
      rowHeader(times(count)),
      element('td', '', numbers.length ? set : '—'),
      element('td', 'count', integer.format(numbers.length)),
      element('td', '', oneDecimal.format(expected)),
    ]);
  }));

  const outside = comparisons.filter(row => row.observed < row.range95[0] || row.observed > row.range95[1]).length;
  const verdict = outside === 0 ? 'Todas as medidas ficaram dentro da faixa comum do acaso.'
    : `${integer.format(outside)} de ${integer.format(comparisons.length)} medidas ficaram fora da faixa comum do acaso.`;
  byId('chance-note').textContent = `${verdict} A comparação usa ${integer.format(simulations)} históricos simulados com ${integer.format(editions.length)} sorteios uniformes cada.`;
  byId('chance-rows').replaceChildren(...comparisons.map(row => element('tr', '', [
    rowHeader([row.name, element('span', 'metadata', row.description)], 'test-name'),
    element('td', 'count', amount(row.observed)),
    element('td', '', oneDecimal.format(row.mean)),
    element('td', '', `${amount(row.range95[0])} a ${amount(row.range95[1])}`),
    element('td', '', percent.format(row.atLeast)),
  ])));

  byId('edition-rows').replaceChildren(...[...editions].reverse().map(edition => element('tr', '', [
    rowHeader(String(edition.year)),
    element('td', '', integer.format(edition.contest)),
    element('td', '', formatDate(edition.date)),
    element('td', '', balls(edition.numbers, edition.repeated)),
    element('td', '', edition === first ? '—' : integer.format(edition.repeated.length)),
  ])));
}

async function load() {
  try {
    render(await api('/api/virada'));
    status('page-status');
  } catch (error) {
    reportError('page-status', error);
  }
}

byId('reconnect').addEventListener('click', load);
await load();
