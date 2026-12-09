import { api, balls, byId, element, formatDate, integer, reportError, status } from './ui.js';

const seed = byId('seed');
const runButton = byId('run-button');
const fixed = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const skill = new Intl.NumberFormat('pt-BR', { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: 3, maximumFractionDigits: 3 });
const situations = { pendente: 'Aguardando sorteio', valido: 'Válido', atrasado: 'Depois do sorteio', alterado: 'Conteúdo alterado' };
let saving = false;

function render({ report, seed: defaultSeed }) {
  if (!seed.value) seed.value = defaultSeed;
  byId('next-contest').textContent = integer.format(report.next);
  byId('next-label').textContent = report.registeredNext ? 'próximo concurso · registrado' : 'próximo concurso';
  byId('history-note').textContent = `Histórico oficial local até o concurso ${integer.format(report.latest)}.`;
  runButton.disabled = saving || report.registeredNext;

  byId('rule-rows').replaceChildren(...report.rules.map(rule => {
    const name = element('th', '', rule.name);
    name.scope = 'row';
    const range = rule.skill?.approximate95;
    return element('tr', '', [
      name,
      element('td', '', integer.format(rule.contests)),
      element('td', '', integer.format(rule.pending)),
      element('td', '', rule.expectedHits ? fixed.format(rule.expectedHits.mean) : '—'),
      element('td', '', rule.skill ? skill.format(rule.skill.mean) : '—'),
      element('td', '', range ? `${skill.format(range[0])} a ${skill.format(range[1])}` : '—'),
    ]);
  }));

  byId('entries-empty').hidden = report.entries.length > 0;
  byId('entry-rows').replaceChildren(...report.entries.map(entry => {
    const contest = element('th', '', [`#${entry.target}`, element('span', 'metadata', entry.date ? formatDate(entry.date) : 'pendente')]);
    contest.scope = 'row';
    const hash = element('td', 'metadata', entry.hash.slice(0, 12));
    hash.title = entry.hash;
    return element('tr', '', [
      contest,
      element('td', 'study-results-formula', entry.name),
      element('td', '', balls(entry.numbers, entry.observed ?? [])),
      element('td', '', situations[entry.status]),
      element('td', 'count', entry.hits === null ? '—' : `${entry.hits} / 6`),
      hash,
    ]);
  }));
}

async function load() {
  try {
    render(await api('/api/registros'));
    status('page-status');
  } catch (error) {
    reportError('page-status', error);
  }
}

byId('registration-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (runButton.disabled) return;
  saving = true;
  runButton.disabled = true;
  status('run-status', 'Gravando as previsões…');
  try {
    const { target, createdAt } = await api('/api/registros', { seed: seed.value });
    status('run-status', `Concurso ${integer.format(target)} registrado em ${new Date(createdAt).toLocaleString('pt-BR')}.`);
  } catch (error) {
    reportError('run-status', error);
  } finally {
    saving = false;
    await load();
  }
});
byId('reconnect').addEventListener('click', load);
await load();
