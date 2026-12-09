import { api, balls, byId, ConnectionError, createPager, element, formatDate, integer, pageSize, range, reportError, status } from './ui.js';

const source = byId('source');
const picker = byId('saved-experiment');
const importButton = byId('import-button');
const runButton = byId('run-button');
const seed = byId('seed');
const from = byId('from');
const through = byId('through');
const fit = byId('fit-through');
const search = byId('contest-search');

const strategies = [
  { id: 'uniforme', name: 'Uniforme', note: 'Linha de base' },
  { id: 'data-20h', name: 'Data às 20h', note: 'Gerador do Delphi' },
  { id: 'frequencia', name: 'Frequência', note: 'Concursos anteriores' },
];
const average = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const difference = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', minimumFractionDigits: 3, maximumFractionDigits: 3 });
let state;
let selected;
let selection = 0;
let phase = 'teste';
let page = 0;
let running = false;
let importing = false;
let importTimer;
let exampleStatus = '';

const renderPager = createPager(index => { page = index; renderDetails(); });

function renderHistory() {
  const history = state.histories[source.value];
  const example = source.value === 'exemplo';
  const job = state.importState;
  const tag = byId('source-tag');
  tag.hidden = false;
  tag.classList.toggle('example', example);
  tag.textContent = example ? 'Fictício' : 'Oficial';
  byId('history-count').textContent = integer.format(history.latest);
  byId('history-range').textContent = history.latest ? `${formatDate(history.firstDate)} a ${formatDate(history.lastDate)}` : 'Histórico ainda vazio';

  importButton.disabled = importing || (!example && job.status === 'running');
  importButton.textContent = example ? 'Carregar exemplo' : job.status === 'running' ? 'Atualizando…' : 'Atualizar da CAIXA';
  let message = example ? exampleStatus : '';
  if (!example && job.status === 'running') {
    message = job.target ? `Concurso ${integer.format(job.saved)} de ${integer.format(job.target)} gravado.` : 'Consultando o último concurso da CAIXA…';
  } else if (!example && job.status === 'done') {
    message = job.added ? `Concursos novos: ${integer.format(job.added)}.` : 'Histórico atualizado. Nenhum concurso novo.';
  } else if (!example && job.status === 'error') {
    const saved = job.saved ? ` Histórico disponível até o concurso ${integer.format(job.saved)}.` : '';
    message = `${job.message}.${saved}`;
  }
  status('import-status', message, !example && job.status === 'error');
  renderPeriod();
}

function renderPeriod() {
  const latest = state?.histories[source.value].latest ?? 0;
  const start = from.valueAsNumber || 1;
  const end = through.valueAsNumber || latest;
  const cutoff = fit.valueAsNumber || start + Math.floor((end - start + 1) * 0.8) - 1;
  const valid = [start, end, cutoff].every(Number.isSafeInteger) && start > 0 && start <= cutoff && cutoff < end && end <= latest;
  const preview = byId('period-preview');
  through.placeholder = latest ? String(latest) : '';
  preview.replaceChildren();
  if (valid) {
    preview.append(
      element('div', '', [element('strong', '', 'Ajuste'), element('span', '', range(start, cutoff))]),
      element('div', '', [element('strong', '', 'Teste'), element('span', '', range(cutoff + 1, end))]),
    );
  } else {
    preview.append(element('span', '', latest < 2 ? 'Importe concursos para definir o período.' : 'Escolha pelo menos um concurso para cada fase.'));
  }
  runButton.disabled = running || !valid;
}

function renderPicker(preferred = Number(picker.value)) {
  const experiments = state.experiments.filter(row => row.source === source.value);
  picker.replaceChildren(...experiments.map(row => new Option(`#${row.id} · ${row.seed}`, String(row.id))));
  if (!experiments.length) picker.add(new Option('Nenhum experimento', ''));
  if (experiments.some(row => row.id === preferred)) picker.value = String(preferred);
  picker.disabled = !experiments.length;
}

function renderComparison() {
  byId('comparison-empty').hidden = Boolean(selected);
  byId('comparison-content').hidden = !selected;
  byId('details').hidden = !selected;
  if (!selected) return;

  const { experiment, summary } = selected;
  const legend = byId('legend');
  legend.replaceChildren(...[
    ['fit', `Ajuste · ${range(experiment.from, experiment.fitThrough)}`],
    ['test', `Teste · ${range(experiment.fitThrough + 1, experiment.through)}`],
  ].map(([color, label]) => {
    const swatch = element('i', `swatch ${color}`);
    swatch.setAttribute('aria-hidden', 'true');
    return element('span', '', [swatch, label]);
  }));

  const maxValue = Math.max(...summary.map(row => row.average));
  const ceiling = Math.max(.4, Math.ceil(maxValue / .4) * .4);
  const chart = byId('score-chart');
  chart.replaceChildren(...strategies.map(strategy => {
    const adjust = summary.find(row => row.strategy === strategy.id && row.phase === 'ajuste');
    const test = summary.find(row => row.strategy === strategy.id && row.phase === 'teste');
    const series = [adjust, test].map(metric => {
      const label = metric.phase === 'ajuste' ? 'Ajuste' : 'Teste';
      const bar = element('i', `bar ${metric.phase === 'ajuste' ? 'fit' : 'test'}`);
      bar.style.width = `${metric.average / ceiling * 100}%`;
      const track = element('div', 'track', bar);
      track.setAttribute('aria-hidden', 'true');
      const value = element('span', 'bar-value', average.format(metric.average));
      value.setAttribute('aria-label', `${label}: ${value.textContent} acertos por concurso`);
      return element('div', 'bar-line', [track, value]);
    });
    const direction = test.delta >= .0005 ? ' positive' : test.delta <= -.0005 ? ' negative' : '';
    const delta = element('span', `delta${direction}`, strategy.id === 'uniforme' ? 'Base' : difference.format(test.delta));
    return element('div', 'score-row', [
      element('div', 'strategy-name', [strategy.name, element('span', 'strategy-note', strategy.note)]),
      element('div', 'bar-pair', series), delta,
    ]);
  }));
  byId('chart-axis').replaceChildren(...Array.from({ length: 5 }, (_, index) =>
    element('span', 'tick', (index * ceiling / 4).toFixed(1).replace('.', ',')),
  ));
  renderDetails();
}

function renderDetails() {
  if (!selected) return;
  const { results, experiment } = selected;
  const first = phase === 'ajuste' ? experiment.from : experiment.fitThrough + 1;
  const last = phase === 'ajuste' ? experiment.fitThrough : experiment.through;
  const term = search.value;
  const groups = new Map();
  for (const row of results) {
    if (row.contest < first || row.contest > last || (term && Number(term) !== row.contest)) continue;
    if (!groups.has(row.contest)) groups.set(row.contest, new Map());
    groups.get(row.contest).set(row.strategy, row);
  }

  const contestsOnPage = [...groups.keys()]
    .sort((a, b) => b - a)
    .slice(page * pageSize, (page + 1) * pageSize);
  const target = byId('detail-rows');
  target.replaceChildren();
  for (const contestNumber of contestsOnPage) {
    const group = groups.get(contestNumber);
    for (const [index, strategy] of strategies.entries()) {
      const row = group.get(strategy.id);
      const tr = element('tr', index === 0 ? 'group-start' : '');
      if (index === 0) {
        const contest = element('th', '', [`#${row.contest}`, element('span', 'metadata', formatDate(row.date))]);
        contest.rowSpan = strategies.length;
        const actual = element('td', '', balls(row.observed));
        actual.rowSpan = strategies.length;
        tr.append(contest, actual);
      }
      tr.append(
        element('td', '', strategy.name),
        element('td', '', balls(row.generated, row.observed)),
        element('td', 'count', `${row.hits} / 6`),
      );
      target.append(tr);
    }
  }
  byId('observed-heading').textContent = experiment.source === 'caixa' ? 'CAIXA' : 'Exemplo fictício';
  byId('phase-range').textContent = `Concursos ${range(first, last)}`;
  byId('detail-empty').hidden = groups.size > 0;
  byId('table-wrap').hidden = groups.size === 0;
  renderPager(page, groups.size);
}

function setPhase(value) {
  phase = value;
  page = 0;
  for (const control of document.querySelectorAll('[data-phase]')) {
    control.setAttribute('aria-pressed', String(control.dataset.phase === value));
  }
  renderDetails();
}

async function openExperiment() {
  const id = picker.value;
  const request = ++selection;
  selected = null;
  const empty = byId('comparison-empty');
  empty.textContent = id ? 'Carregando experimento…' : 'Rode um experimento para comparar as estratégias.';
  renderComparison();
  if (!id) return;
  try {
    const result = await api(`/api/experimentos/${id}`);
    if (request !== selection) return;
    selected = result;
    search.value = '';
    setPhase('teste');
    renderComparison();
  } catch (error) {
    if (request !== selection) return;
    if (error instanceof ConnectionError) {
      empty.textContent = 'Aguardando conexão para carregar o experimento.';
      reportError('page-status', error);
    } else {
      empty.textContent = error.message;
    }
  }
}

function trackImport() {
  clearTimeout(importTimer);
  if (state.importState.status !== 'running') return;
  importTimer = setTimeout(async () => {
    try {
      state = await api('/api/estado');
      status('page-status');
      renderHistory();
    } catch (error) {
      reportError('page-status', error);
    }
    trackImport();
  }, 1000);
}

source.addEventListener('change', () => {
  from.value = '1';
  through.value = '';
  fit.value = '';
  status('run-status');
  renderHistory();
  renderPicker(0);
  void openExperiment();
});
picker.addEventListener('change', openExperiment);

importButton.addEventListener('click', async () => {
  const chosen = source.value;
  importing = true;
  status('page-status');
  renderHistory();
  status('import-status', chosen === 'exemplo' ? 'Carregando os concursos fictícios…' : 'Consultando a CAIXA…');
  try {
    const result = await api('/api/importar', { source: chosen });
    if (chosen === 'exemplo') exampleStatus = result.added ? `${result.added} concursos fictícios carregados.` : 'O histórico fictício já está disponível.';
    else state.importState = result;
    state = await api('/api/estado');
    trackImport();
  } catch (error) {
    reportError('page-status', error);
  } finally {
    importing = false;
    renderHistory();
  }
});

for (const field of [from, through, fit]) field.addEventListener('input', renderPeriod);
byId('experiment-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (runButton.disabled) return;
  const chosen = source.value;
  running = true;
  renderPeriod();
  status('run-status', 'Rodando as três estratégias…');
  try {
    const { id } = await api('/api/experimentos', {
      source: chosen, seed: seed.value,
      from: from.valueAsNumber || undefined, through: through.valueAsNumber || undefined, fitThrough: fit.valueAsNumber || undefined,
    });
    state = await api('/api/estado');
    if (chosen === source.value) {
      renderPicker(id);
      status('run-status', `Experimento #${id} salvo.`);
      await openExperiment();
    }
  } catch (error) {
    reportError('run-status', error);
  } finally {
    running = false;
    renderPeriod();
  }
});

for (const control of document.querySelectorAll('[data-phase]')) {
  control.addEventListener('click', () => setPhase(control.dataset.phase));
}
search.addEventListener('input', () => { page = 0; renderDetails(); });

async function loadDashboard() {
  const reconnect = byId('reconnect');
  reconnect.disabled = true;
  try {
    state = await api('/api/estado');
    status('page-status');
    source.disabled = false;
    renderHistory();
    renderPicker();
    trackImport();
    await openExperiment();
  } catch (error) {
    reportError('page-status', error);
    byId('comparison-empty').textContent = 'Não foi possível carregar os experimentos.';
  } finally {
    reconnect.disabled = false;
  }
}

byId('reconnect').addEventListener('click', loadDashboard);
await loadDashboard();
