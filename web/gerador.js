import { api, balls, byId, element, reportError, status } from './ui.js';

const kind = byId('kind');
const count = byId('count');
const runButton = byId('run-button');

async function generate() {
  if (runButton.disabled) return;
  runButton.disabled = true;
  try {
    const label = kind.value;
    const { games, generatedAt } = await api('/api/gerador', { count: Number(count.value) });
    const time = new Date(generatedAt).toLocaleTimeString('pt-BR');
    byId('games-empty').hidden = true;
    byId('game-list').prepend(...games.map(game => element('li', '', [
      balls(game),
      element('span', 'metadata', `${label} · ${time}`),
    ])));
    status('run-status');
  } catch (error) {
    reportError('run-status', error);
  } finally {
    runButton.disabled = false;
  }
}

byId('generator-form').addEventListener('submit', event => { event.preventDefault(); generate(); });
byId('reconnect').addEventListener('click', generate);
