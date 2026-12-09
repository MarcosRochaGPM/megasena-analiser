export const byId = id => document.getElementById(id);
export const integer = new Intl.NumberFormat('pt-BR');
export const formatDate = date => date.split('-').reverse().join('/');
export const range = (first, last) => `${integer.format(first)} a ${integer.format(last)}`;
export const pageSize = 4;

export class ConnectionError extends Error {}

export function element(tag, className = '', content = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...(Array.isArray(content) ? content : [content]));
  return node;
}

export function status(id, message = '', error = false) {
  const node = byId(id);
  node.hidden = !message;
  node.textContent = message;
  node.classList.toggle('error', error);
}

export async function api(path, fields) {
  let response;
  let data;
  try {
    response = await fetch(path, fields ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
    } : undefined);
    data = await response.json();
  } catch (cause) {
    if (cause instanceof SyntaxError) throw new Error('Resposta inválida do servidor local.', { cause });
    throw new ConnectionError('Sem conexão com o servidor local.', { cause });
  }
  byId('connection-status').hidden = true;
  if (!response.ok) throw new Error(data.message ?? 'Falha no servidor local.');
  return data;
}

export function reportError(id, error) {
  if (error instanceof ConnectionError) {
    status(id);
    byId('connection-status').hidden = false;
  } else {
    status(id, error.message, true);
  }
}

export function balls(numbers, observed = []) {
  return element('span', 'ball-set', numbers.map(number => {
    const match = observed.includes(number);
    const ball = element('span', match ? 'ball match' : 'ball', String(number).padStart(2, '0'));
    if (match) ball.setAttribute('aria-label', `${number}, coincidência`);
    return ball;
  }));
}

export function createPager(onNavigate) {
  const navigation = byId('page-numbers');
  const previous = byId('prev-page');
  const next = byId('next-page');
  let page = 0;

  function changePage(index, trigger) {
    if (index === page) return;
    onNavigate(index);
    if (!trigger.isConnected || trigger.disabled) navigation.querySelector('[aria-current="page"]')?.focus();
  }

  previous.addEventListener('click', () => changePage(page - 1, previous));
  next.addEventListener('click', () => changePage(page + 1, next));

  return (index, count) => {
    page = index;
    byId('pager').hidden = count === 0;
    previous.disabled = page === 0;
    next.disabled = (page + 1) * pageSize >= count;
    navigation.replaceChildren();
    if (count === 0) return;

    const total = Math.ceil(count / pageSize);
    const current = page + 1;
    const first = Math.max(1, current - 2);
    const last = Math.min(total, current + 2);
    const middle = Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
    const visible = [...new Set([1, ...middle, total])];
    for (const [i, number] of visible.entries()) {
      if (i > 0 && number - visible[i - 1] > 1) {
        const gap = element('span', 'page-gap', '…');
        gap.setAttribute('aria-hidden', 'true');
        navigation.append(gap);
      }
      const button = element('button', 'button compact page-number', integer.format(number));
      button.type = 'button';
      button.setAttribute('aria-label', `Página ${integer.format(number)}`);
      if (number === current) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => changePage(number - 1, button));
      navigation.append(button);
    }
    byId('page-label').textContent = count === 1 ? '1 concurso' :
      `${integer.format(page * pageSize + 1)}–${integer.format(Math.min(count, (page + 1) * pageSize))} de ${integer.format(count)} concursos`;
  };
}
