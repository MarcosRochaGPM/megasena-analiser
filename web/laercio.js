import { api, balls, byId, ConnectionError, createPager, element, formatDate, integer, pageSize, range, reportError, status } from './ui.js';

const picker = byId('saved-study');
const formulaPicker = byId('formula');
const seed = byId('seed');
const seedCount = byId('seed-count');
const mode = byId('study-mode');
const contestFrom = byId('contest-from');
const contestThrough = byId('contest-through');
const fitThroughInput = byId('fit-through');
const runButton = byId('run-button');
const search = byId('contest-search');
const paritySourceContest = 2897;
const average = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const signed = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', minimumFractionDigits: 4, maximumFractionDigits: 4 });
const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const percentage = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 3 });
const zeroPercentage = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const brierFormat = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
const skillFormat = new Intl.NumberFormat('pt-BR', { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: 3, maximumFractionDigits: 3 });
const signedPoints = new Intl.NumberFormat('pt-BR', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const seriesLabels = {
  births: ['Nascimentos', 'meses'],
  deaths: ['Óbitos', 'meses'],
  population: ['População por idade', 'idades'],
  holidays: ['Feriados nacionais', 'datas'],
};

let state;
let report;
let selection = 0;
let running = false;
let phase = 'teste';
let page = 0;
let metric = 'expected';

const renderPager = createPager(index => { page = index; renderDetails(); });

function showPeriod() {
  const parity = mode.value === 'parity';
  const from = contestFrom.valueAsNumber;
  const through = contestThrough.valueAsNumber;
  const automaticFit = from + Math.floor((through - from + 1) * 0.7) - 1;
  const fitThrough = fitThroughInput.value ? fitThroughInput.valueAsNumber : automaticFit;
  byId('fit-field').hidden = fitThroughInput.disabled = parity;
  byId('period-provenance').hidden = !(parity && from <= paritySourceContest && through >= paritySourceContest);
  fitThroughInput.placeholder = Number.isSafeInteger(automaticFit) && automaticFit >= 1 ? String(automaticFit) : '';
  byId('mode-hint').textContent = parity
    ? 'Aplica as duas regras de paridade e o uniforme a todo o período oficial informado.'
    : 'Usa o calendário e o cache de 2026. Com o corte em branco, os primeiros 70% ficam no ajuste.';

  let message = '';
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(through) || from < 1 || through < from) {
    message = 'Informe o concurso inicial e um final igual ou posterior.';
  } else if (through > state.latest) {
    message = `Atualize o histórico oficial até o concurso ${integer.format(through)} na aba Experimentos.`;
  } else if (!parity && (!Number.isSafeInteger(fitThrough) || from <= 100 || fitThrough <= from || fitThrough >= through - 1)) {
    message = 'O ajuste precisa de 100 concursos anteriores e de pelo menos dois em cada fase.';
  }
  runButton.disabled = running || Boolean(message);
  const blocks = [];
  if (message) blocks.push(element('div', '', message));
  else {
    if (!parity) blocks.push(periodBlock('Ajuste', from, fitThrough));
    blocks.push(periodBlock(parity ? 'Teste sem reajuste' : 'Teste', parity ? from : fitThrough + 1, through));
  }
  byId('period-preview').replaceChildren(...blocks);
}

function periodBlock(label, from, through) {
  const count = through - from + 1;
  return element('div', '', [element('strong', '', label), element('span', '', range(from, through)),
    element('span', '', `${integer.format(count)} ${count === 1 ? 'concurso' : 'concursos'}`)]);
}

function displayState(preferred = Number(picker.value)) {
  const { series, runs } = state;
  seedCount.max = String(state.maxSeeds);
  const cacheCount = byId('cache-count');
  cacheCount.hidden = false;
  cacheCount.textContent = `${series.reduce((sum, item) => sum + item.count, 0)} registros`;
  byId('cache-list').replaceChildren(...series.map(item => {
    const [name, unit] = seriesLabels[item.key];
    const link = element('a', '', name);
    link.href = item.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return element('li', '', [link, element('span', 'metadata', `${item.year} · ${item.count} ${unit}`)]);
  }));
  showPeriod();

  const orderedRuns = [...runs].sort((a, b) => b.through - a.through || b.id - a.id);
  picker.replaceChildren(...orderedRuns.map(item => {
    const label = item.fitThrough === null ? 'Paridade' : item.seed;
    return new Option(`#${item.id} · ${range(item.from, item.through)} · ${label}`, String(item.id));
  }));
  if (!runs.length) picker.add(new Option('Nenhum estudo', ''));
  if (runs.some(item => item.id === preferred)) picker.value = String(preferred);
  picker.disabled = !runs.length;
}

function renderSummary() {
  byId('comparison-empty').hidden = Boolean(report);
  byId('comparison-content').hidden = !report;
  byId('details').hidden = !report;
  byId('repetition').hidden = !report?.repetition;
  byId('selection').hidden = !report?.selection;
  byId('portfolios').hidden = !report?.portfolios;
  byId('comparison-note').hidden = !report;
  byId('comparison-provenance').hidden = !(report?.mode === 'parity' &&
    report.period.from <= paritySourceContest && report.period.through >= paritySourceContest);
  if (!report) return;

  const { formulas, period, selected } = report;
  const hasAdjustment = period.fitThrough !== null;
  const baseline = formulas.find(formula => formula.name === 'Uniforme');
  const hasBrier = report.scoring === 'brier';
  if (metric === 'brier' && !hasBrier) metric = 'expected';
  const sampled = metric === 'sampled';
  const brier = metric === 'brier';
  document.querySelector('[data-metric="brier"]').hidden = !hasBrier;
  const seedLabel = report.seeds.length === 1 ? '1 seed' : `${integer.format(report.seeds.length)} seeds`;
  const adjustmentCount = hasAdjustment ? (sampled ? baseline.fit.sampled.draws : period.fitThrough - period.from + 1) : 0;
  const testCount = sampled ? baseline.test.sampled.draws : period.through - (period.fitThrough ?? period.from - 1);
  const scope = [range(period.from, period.through)];
  if (sampled) scope.push(seedLabel);
  if (hasAdjustment) scope.push(`${integer.format(adjustmentCount)} no ajuste`);
  scope.push(`${integer.format(testCount)} no teste`);
  byId('study-range').textContent = scope.join(' · ');
  byId('comparison-note').textContent = hasAdjustment
    ? `A fórmula é escolhida ${hasBrier ? 'pelo menor Brier' : 'pela média esperada'} no ajuste.`
    : 'Paridade sem reajuste · Todo o período entra no teste.';
  byId('study-phases').hidden = !hasAdjustment;
  for (const header of document.querySelectorAll('[data-adjustment]')) header.hidden = !hasAdjustment;
  byId('metric-label').textContent = sampled ? 'Simulações por fórmula · Δ em relação ao uniforme'
    : brier ? 'Brier médio por concurso · menor é melhor' : 'Acertos esperados por concurso';
  byId('metric-help').setAttribute('aria-label', sampled ? 'Como interpretar as amostras por seed'
    : brier ? 'Como interpretar o Brier' : 'Como interpretar os acertos esperados');
  byId('expected-help').hidden = sampled || brier;
  byId('sampled-help').hidden = !sampled;
  byId('brier-help').hidden = !brier;
  byId('expected-columns').hidden = sampled || brier;
  byId('sampled-columns').hidden = !sampled;
  byId('brier-columns').hidden = !brier;
  for (const control of document.querySelectorAll('[data-metric]')) {
    control.setAttribute('aria-pressed', String(control.dataset.metric === metric));
  }
  const ordered = [baseline, ...formulas.filter(formula => formula !== baseline)];
  byId('formula-rows').replaceChildren(...ordered.map(formula => {
    const chosen = formula.name === selected;
    const label = formula === baseline ? 'Linha de base' : chosen ? 'Escolhida no ajuste' : '';
    const name = element('th', '', label ? [formula.name, element('span', 'formula-badge', label)] : formula.name);
    name.scope = 'row';
    const cells = sampled ? (hasAdjustment ? ['fit', 'test'] : ['test'])
      .flatMap(phase => sampledCells(formula[phase].sampled, baseline[phase].sampled, formula === baseline, formula[phase].sampledVsUniform))
      : brier ? [
        ...(hasAdjustment ? [element('td', 'bar-value', brierFormat.format(formula.fit.brier.mean))] : []),
        element('td', 'bar-value', brierFormat.format(formula.test.brier.mean)),
        element('td', '', element('span', `delta${formula.test.brier.skill >= .00005 ? ' positive' : formula.test.brier.skill <= -.00005 ? ' negative' : ''}`,
          skillFormat.format(formula.test.brier.skill))),
      ] : [
        ...(hasAdjustment ? [element('td', 'bar-value', average.format(formula.fit.expected))] : []),
        element('td', 'bar-value', average.format(formula.test.expected)),
        element('td', '', element('span', `delta${formula.test.delta >= .00005 ? ' positive' : formula.test.delta <= -.00005 ? ' negative' : ''}`,
          signed.format(formula.test.delta))),
      ];
    return element('tr', chosen ? 'chosen' : '', [name, ...cells]);
  }));
  renderAdditionalResults();
}

function interval(range, format, suffix = '') {
  return range ? `IC 95% ${format.format(range[0])}${suffix} a ${format.format(range[1])}${suffix}` : '';
}

function sampledCells(sample, baseline, isBaseline, paired) {
  const mean = element('td', 'bar-value', average.format(sample.mean));
  const zeros = element('td', 'bar-value', zeroPercentage.format(sample.zeroRate));
  if (!isBaseline) {
    const meanDelta = sample.mean - baseline.mean;
    const zeroDelta = (sample.zeroRate - baseline.zeroRate) * 100;
    const meanDirection = meanDelta > 0 ? ' better' : meanDelta < 0 ? ' worse' : '';
    const zeroDirection = zeroDelta < 0 ? ' better' : zeroDelta > 0 ? ' worse' : '';
    mean.append(element('span', `sample-difference${meanDirection}`, `Δ ${signed.format(meanDelta)}`));
    zeros.append(element('span', `sample-difference${zeroDirection}`, `Δ ${signedPoints.format(zeroDelta)} pp`));
    if (paired?.mean.approximate95) {
      mean.append(element('span', 'sample-difference', interval(paired.mean.approximate95, signed)));
      zeros.append(element('span', 'sample-difference', interval(paired.zeroRate.approximate95.map(value => value * 100), signedPoints, ' pp')));
    }
  }
  zeros.title = `${integer.format(sample.zeros)} de ${integer.format(sample.draws)} amostras com zero acertos`;
  return [mean, zeros];
}

function renderAdditionalResults() {
  if (report.selection) {
    const { simulations, fit, test } = report.selection;
    byId('selection-note').textContent = `Ganho do Brier em relação ao uniforme. As ${integer.format(simulations)} simulações repetem ajuste, escolha e teste em históricos uniformes com as mesmas datas. O p é a fração das simulações com ganho igual ou maior que o observado.`;
    byId('selection-rows').replaceChildren(...[['Ajuste · melhor fórmula', fit], ['Teste · fórmula escolhida', test]].map(([name, row]) => {
      const title = element('th', 'study-results-formula', name);
      title.scope = 'row';
      return element('tr', '', [title, ...[skillFormat.format(row.observed), skillFormat.format(row.mean), skillFormat.format(row.percentile95), average.format(row.p)]
        .map(value => element('td', '', value))]);
    }));
  }
  if (report.repetition) {
    const { all, lastTwo, allHistory } = report.repetition;
    const rows = [
      ['Seis anteriores no período', all.total],
      ['Duas últimas na saída no período', lastTwo.total],
      [`Seis anteriores até #${report.period.through}`, allHistory],
    ];
    byId('repetition-rows').replaceChildren(...rows.map(([name, stats]) => {
      const title = element('th', 'study-results-formula', name);
      title.scope = 'row';
      const cells = stats ? [
        `${integer.format(stats.observed)} / ${integer.format(stats.exposures)}`,
        decimal.format(stats.expected), percentage.format(stats.rate), average.format(stats.lowerTail),
      ] : ['Ordem indisponível', '—', '—', '—'];
      return element('tr', '', [title, ...cells.map(value => element('td', '', value))]);
    }));
  }
  if (report.portfolios) {
    const { uniform, closure, expected, ticketsPerContest } = report.portfolios;
    byId('ticket-count').textContent = integer.format(ticketsPerContest);
    byId('portfolio-rows').replaceChildren(...[
      ['Uniforme', uniform, expected.uniform],
      ['Fechamento de sete dezenas', closure, expected.closure],
    ].map(([name, values, theoretical]) => {
      const title = element('th', 'study-results-formula', name);
      title.scope = 'row';
      const cells = [values.fit.bestHits, values.test.bestHits, theoretical.bestHits].map(value => average.format(value));
      return element('tr', '', [title, ...[...cells, percentage.format(theoretical.fourOrMore)].map(value => element('td', '', value))]);
    }));
  }
}

function renderDetails() {
  if (!report) return;
  const { period, formulas } = report;
  const first = phase === 'ajuste' || period.fitThrough === null ? period.from : period.fitThrough + 1;
  const last = phase === 'ajuste' ? period.fitThrough : period.through;
  const base = formulas.find(formula => formula.name === 'Uniforme');
  const chosen = formulas.find(formula => formula.index === Number(formulaPicker.value));
  const compare = chosen === base ? [base] : [chosen, base];
  const contests = report.byContest.filter(({ contest }) => contest.number >= first && contest.number <= last &&
    (!search.value || search.valueAsNumber === contest.number)).sort((a, b) => b.contest.number - a.contest.number);
  const pageContests = contests.slice(page * pageSize, (page + 1) * pageSize);
  const target = byId('detail-rows');
  target.replaceChildren();
  for (const { contest, scores } of pageContests) {
    for (const [index, formula] of compare.entries()) {
      const score = scores[formula.index];
      const row = element('tr', index === 0 ? 'group-start' : '');
      if (index === 0) {
        const number = element('th', '', [`#${contest.number}`, element('span', 'metadata', formatDate(contest.date))]);
        const official = element('td', '', balls(contest.numbers));
        number.rowSpan = official.rowSpan = compare.length;
        row.append(number, official);
      }
      row.append(
        element('td', 'study-results-formula', formula.name),
        element('td', '', balls(score.generated, contest.numbers)),
        element('td', 'count', `${score.hits} / 6`),
        element('td', 'bar-value', average.format(score.expectedHits)),
      );
      target.append(row);
    }
  }
  byId('phase-range').textContent = `Concursos ${range(first, last)}`;
  byId('detail-empty').hidden = contests.length > 0;
  byId('table-wrap').hidden = contests.length === 0;
  renderPager(page, contests.length);
}

function setPhase(value) {
  phase = value;
  page = 0;
  for (const control of document.querySelectorAll('[data-phase]')) {
    control.setAttribute('aria-pressed', String(control.dataset.phase === value));
  }
  renderDetails();
}

async function openStudy() {
  const id = picker.value;
  const request = ++selection;
  report = null;
  const empty = byId('comparison-empty');
  empty.textContent = id ? 'Carregando estudo…' : 'Rode as fórmulas para ver a comparação.';
  renderSummary();
  if (!id) return;
  try {
    const result = await api(`/api/laercio/${id}`);
    if (request !== selection) return;
    report = result.report;
    metric = report.mode === 'parity' ? 'sampled' : report.scoring === 'brier' ? 'brier' : report.seeds.length > 1 ? 'sampled' : 'expected';
    formulaPicker.replaceChildren(...report.formulas.map(formula => new Option(formula.name, String(formula.index))));
    formulaPicker.value = String((report.formulas.find(formula => formula.name === report.selected) ?? report.formulas[1]).index);
    search.value = '';
    renderSummary();
    setPhase('teste');
  } catch (error) {
    if (request !== selection) return;
    if (error instanceof ConnectionError) {
      empty.textContent = 'Aguardando conexão para carregar o estudo.';
      reportError('page-status', error);
    } else {
      empty.textContent = error.message;
    }
  }
}

async function loadDashboard() {
  const reconnect = byId('reconnect');
  reconnect.disabled = true;
  try {
    const initial = !state;
    state = await api('/api/laercio');
    if (initial) {
      seed.value = state.seed;
      contestFrom.value = state.period.from;
      contestThrough.value = state.period.through;
    }
    status('page-status');
    displayState();
    await openStudy();
  } catch (error) {
    reportError('page-status', error);
    byId('comparison-empty').textContent = 'Não foi possível carregar os estudos.';
  } finally {
    reconnect.disabled = false;
  }
}

byId('study-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (runButton.disabled) return;
  running = true;
  runButton.disabled = true;
  status('run-status', 'Calculando e salvando o estudo…');
  try {
    const fields = {
      mode: mode.value, from: contestFrom.valueAsNumber, through: contestThrough.valueAsNumber,
      seed: seed.value, seedCount: seedCount.valueAsNumber,
    };
    if (!fitThroughInput.disabled && fitThroughInput.value) fields.fitThrough = fitThroughInput.valueAsNumber;
    const { id } = await api('/api/laercio', fields);
    status('run-status', `Estudo Laércio #${id} salvo.`);
    state = await api('/api/laercio');
    displayState(id);
    await openStudy();
  } catch (error) {
    reportError('run-status', error);
  } finally {
    running = false;
    showPeriod();
  }
});

picker.addEventListener('change', openStudy);
for (const field of [mode, contestFrom, contestThrough, fitThroughInput]) {
  field.addEventListener('input', () => {
    if (!state) return;
    if (!running) status('run-status');
    showPeriod();
  });
}
formulaPicker.addEventListener('change', renderDetails);
search.addEventListener('input', () => { page = 0; renderDetails(); });
for (const control of document.querySelectorAll('[data-phase]')) {
  control.addEventListener('click', () => setPhase(control.dataset.phase));
}
for (const control of document.querySelectorAll('[data-metric]')) {
  control.addEventListener('click', () => {
    metric = control.dataset.metric;
    byId('metric-help').parentElement.open = false;
    renderSummary();
  });
}
byId('reconnect').addEventListener('click', loadDashboard);
await loadDashboard();
