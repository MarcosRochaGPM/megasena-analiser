import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAIXA_URL, syncCaixa } from '../src/caixa.ts';
import { Store } from '../src/database.ts';
import { EXAMPLE_CONTESTS } from '../src/example.ts';

const [first, second, third] = EXAMPLE_CONTESTS;

test('reimporta sem duplicar e mantém o histórico fictício separado', t => {
  const store = new Store(':memory:');
  t.after(() => store.close());

  assert.deepEqual(store.importContests('caixa', [second, first]), { added: 2, unchanged: 0 });
  const reordered = { ...first, numbers: [...first.numbers].reverse() };
  assert.deepEqual(store.importContests('caixa', [reordered, second, third]), { added: 1, unchanged: 2 });
  assert.deepEqual(store.importContests('exemplo', [first]), { added: 1, unchanged: 0 });
  assert.deepEqual(store.history('caixa', 3), [first, second, third]);
  assert.deepEqual(store.history('exemplo', 3), [first]);
});

test('rejeita dados inválidos, lacunas, datas fora de ordem e conflitos sem gravar um lote parcial', t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  store.importContests('exemplo', [first]);

  assert.throws(() => store.importContests('exemplo', [second, { ...third, date: '2099-02-29' }]), /data.*inválida/);
  assert.throws(() => store.importContests('exemplo', [{ ...second, numbers: [1, 1, 3, 4, 5, 6] }]), /seis dezenas/);
  assert.throws(() => store.importContests('exemplo', [{ ...second, numbers: [1, 2, 3, 4, 5, 61] }]), /seis dezenas/);
  assert.throws(() => store.importContests('exemplo', [third]), /Lacuna/);
  assert.throws(() => store.importContests('exemplo', [{ ...second, date: '2098-12-31' }]), /antecede/);
  assert.throws(() => store.importContests('exemplo', [second, third, { ...third, numbers: first.numbers }]), /diverge/);
  assert.deepEqual(store.history('exemplo', 3), [first]);
});

test('sincronização pela API retoma do último concurso e valida o número recebido', async t => {
  const store = new Store(':memory:');
  t.after(() => store.close());
  let latest = 2;
  let wrongContest = false;
  const calls: string[] = [];
  const request: typeof fetch = async input => {
    const url = String(input);
    calls.push(url);
    const number = url === CAIXA_URL ? latest : Number(url.slice(CAIXA_URL.length + 1));
    return Response.json({
      tipoJogo: 'MEGA_SENA',
      numero: wrongContest && number === 3 ? 2 : number,
      dataApuracao: `${String(number).padStart(2, '0')}/03/1996`,
      listaDezenas: ['11', '05', '50', '01', '20', '33'],
    });
  };

  assert.deepEqual(await syncCaixa(store, { request }), { added: 2, target: 2 });
  assert.deepEqual(calls.splice(0), [CAIXA_URL, `${CAIXA_URL}/1`]);
  assert.deepEqual(await syncCaixa(store, { request }), { added: 0, target: 2 });
  assert.deepEqual(calls.splice(0), [CAIXA_URL]);
  assert.deepEqual(await syncCaixa(store, { request, through: 2 }), { added: 0, target: 2 });
  assert.deepEqual(calls, []);

  latest = 4;
  wrongContest = true;
  await assert.rejects(syncCaixa(store, { request }), /diferente do solicitado \(3\)/);
  assert.equal(store.lastContest('caixa'), 2);
  calls.length = 0;
  wrongContest = false;
  assert.deepEqual(await syncCaixa(store, { request }), { added: 2, target: 4 });
  assert.deepEqual(calls, [CAIXA_URL, `${CAIXA_URL}/3`]);
  assert.deepEqual(store.history('caixa', 4).at(-1), {
    number: 4, date: '1996-03-04', numbers: [1, 5, 11, 20, 33, 50],
  });
});
