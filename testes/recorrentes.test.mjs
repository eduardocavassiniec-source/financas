// As recorrências de um mês: o que falta confirmar, o que já foi, o que entra sozinho, o
// que está em dobro e o que sai quando alguém tira uma das duas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

globalThis.Regras = createRequire(import.meta.url)('../js/regras.js');
const R = globalThis.Regras;
const { recorrentesDoMes, mesesSemConfirmar, chaveDoDobro, opsDeTirar } = await import('../js/recorrentes.js');

const HOJE = '2026-12-24', CE = 'Conta E', CG = 'Conta G', KE = 'Cartão E';
const regra = o => Object.assign({ codigo: 'R1', nome: 'Internet', tipo: 'despesa', categoria: 'Casa', conta: CE, deQuem: 'Casal', pctE: 50, frequencia: 'mensal', inicio: '2026-11-16', fim: '',
  valor: 100, valorE: 'fixo', anterior: '', lancadaAte: '', automatica: 'não', obs: '' }, o, o.deQuem && o.deQuem !== 'Casal' ? { pctE: '' } : {});
const parteDele = { Casal: 0.5, Eduardo: 1, Geovana: 0 };
const feito = (rec, data, o) => Object.assign({ codigo: 'L' + rec.codigo + data, data, tipo: rec.tipo, nome: rec.nome, categoria: rec.categoria, valor: rec.valor, conta: rec.conta, destino: '', fatura: rec.conta === KE ? '2027-01' : '',
  deQuem: rec.deQuem, parteE: rec.valor * parteDele[rec.deQuem], parteG: rec.valor * (1 - parteDele[rec.deQuem]), situacao: 'efetivado', parcela: '', compra: '', recorrencia: rec.codigo, obs: '' }, o);
const conta = (nome, dono) => ({ nome, tipo: 'conta corrente', dono, saldoInicial: 0, dataSaldo: '2026-11-01', ativa: 'sim' });
const contexto = (recorrencias, lancamentos = [], o = {}) => R.criarContexto({
  config: { divisaoPadrao: 50, ponto: o.ponto || '2026-11-01', dividaInicial: 0 }, orcamentos: [], planejados: [], recorrencias, lancamentos,
  contas: [conta(CE, 'Eduardo'), conta(CG, 'Geovana')], cartoes: [{ nome: KE, dono: 'Eduardo', limite: 1000, fechamento: 3, vencimento: 10, contaPaga: CE, ativo: 'sim' }],
  categorias: [{ nome: 'Casa', tipo: 'despesa', ativa: 'sim' }, { nome: 'Salário', tipo: 'receita', ativa: 'sim' }]
}, o.hoje || HOJE);
function aplicar(recs, lancs, ops) {
  const abas = { recorrencias: recs.map(x => ({ ...x })), lancamentos: lancs.map(x => ({ ...x })) };
  ops.forEach(o => {
    const t = abas[o.aba], i = t.findIndex(x => x.codigo === o.chave);
    assert.ok(i >= 0, 'mexe numa linha que existe');
    if (o.tipo === 'alterar') t[i] = { ...o.dados }; else t.splice(i, 1);
  });
  return contexto(abas.recorrencias, abas.lancamentos);
}
const dias = l => l.map(it => it.data.slice(5));

test('separa o que falta, o que foi confirmado e o que entra sozinho', () => {
  const a = regra({ codigo: 'RA', nome: 'Aluguel', inicio: '2026-11-10' }), b = regra({ codigo: 'RB', nome: 'Luz', inicio: '2026-11-20' });
  const c = regra({ codigo: 'RC', nome: 'Música', conta: KE, inicio: '2026-11-06' }), d = regra({ codigo: 'RD', nome: 'Seguro', automatica: 'sim', inicio: '2026-11-28' });
  const ctx = contexto([a, b, c, d], [feito(a, '2026-12-09')]), r = recorrentesDoMes(ctx, '2026-12', null);
  assert.deepEqual([dias(r.falta), dias(r.feitas), dias(r.sozinhas), r.total], [['12-20'], ['12-09'], ['12-06', '12-28'], 2]);
  const jan = recorrentesDoMes(ctx, '2027-01', null);
  assert.deepEqual([dias(jan.falta), jan.feitas.length, jan.sozinhas.length], [['01-10', '01-20'], 0, 2]);
});

test('lançamento avulso, parcela e o que ficou de uma recorrência apagada não entram', () => {
  const a = regra({}), sobra = feito(regra({ codigo: 'RX', nome: 'Velha' }), '2026-12-05'), avulso = feito(a, '2026-12-07', { codigo: 'LAV', recorrencia: '' });
  const r = recorrentesDoMes(contexto([a], [sobra, avulso]), '2026-12', null);
  assert.deepEqual([r.falta.length, r.feitas.length, r.sozinhas.length], [1, 0, 0]);
});

test('o mês que ficou previsto numa conta espera confirmação, mesmo que a regra passe a entrar sozinha', () => {
  const a = regra({ automatica: 'sim' }), r = recorrentesDoMes(contexto([a], [feito(a, '2026-12-16', { situacao: 'previsto' })]), '2026-12', null);
  assert.deepEqual([r.falta.length, r.sozinhas.length], [1, 0]);
});

test('a visão de cada um tem só o que passa pelas contas dele, e as duas somam a do casal', () => {
  const recs = [regra({ codigo: 'RA', nome: 'Aluguel' }), regra({ codigo: 'RB', nome: 'Luz', conta: CG }), regra({ codigo: 'RC', nome: 'Curso', conta: CG, deQuem: 'Geovana' })], ctx = contexto(recs);
  const n = q => recorrentesDoMes(ctx, '2026-12', q).falta.length;
  assert.deepEqual([n(null), n('Eduardo'), n('Geovana')], [3, 1, 2]);
});

test('em dobro: Casal com um dos dois, com acento e maiúscula diferentes', () => {
  const velha = regra({ codigo: 'RA', nome: 'Água ', deQuem: 'Eduardo' }), nova = regra({ codigo: 'RB', nome: 'agua', inicio: '2026-12-15' });
  const ctx = contexto([velha, nova], [feito(velha, '2026-12-16')]);
  assert.deepEqual(recorrentesDoMes(ctx, '2026-12', null).dobros.map(dias), [['12-15', '12-16']]);
  assert.equal(recorrentesDoMes(ctx, '2026-11', null).dobros.length, 0);
  assert.equal(recorrentesDoMes(ctx, '2027-01', 'Eduardo').dobros.length, 1);
  assert.equal(recorrentesDoMes(ctx, '2027-01', 'Geovana').dobros.length, 0);
});

test('não é dobro: um de cada pessoa, tipos diferentes e o mesmo nome sem repetir no mês', () => {
  const s = o => regra(Object.assign({ nome: 'Salário', tipo: 'receita', categoria: 'Salário' }, o));
  assert.equal(recorrentesDoMes(contexto([s({ codigo: 'RA', deQuem: 'Eduardo' }), s({ codigo: 'RB', deQuem: 'Geovana', conta: CG })]), '2026-12', null).dobros.length, 0);
  assert.equal(recorrentesDoMes(contexto([regra({ codigo: 'RA' }), s({ codigo: 'RB', nome: 'Internet', deQuem: 'Eduardo' })]), '2026-12', null).dobros.length, 0);
  // "Mudar daqui em diante": a versão velha acaba onde a nova começa.
  assert.equal(recorrentesDoMes(contexto([regra({ codigo: 'RA', fim: '2026-12-15' }), regra({ codigo: 'RB', inicio: '2026-12-16', anterior: 'RA' })]), '2026-12', null).dobros.length, 0);
});

test('a resposta "são duas mesmo" continua valendo depois de mudar uma delas', () => {
  const a = regra({ codigo: 'RA', deQuem: 'Eduardo' }), b = regra({ codigo: 'RB', inicio: '2026-12-15' });
  const antes = contexto([a, b]), depois = contexto([a, regra({ codigo: 'RB', inicio: '2026-12-15', fim: '2027-01-14' }), regra({ codigo: 'RC', inicio: '2027-01-15', anterior: 'RB', valor: 120 })]);
  const chave = ctx => chaveDoDobro(ctx, recorrentesDoMes(ctx, '2027-01', null).dobros[0]);
  assert.equal(chave(antes), chave(depois));
});

test('tirar a antiga, já confirmada neste mês: novembro fica e dezembro em diante sai', () => {
  const a = regra({ codigo: 'RA', deQuem: 'Eduardo' }), b = regra({ codigo: 'RB', inicio: '2026-12-15' }), l = [feito(a, '2026-11-16'), feito(a, '2026-12-16')];
  const ctx = contexto([a, b], l), alvo = recorrentesDoMes(ctx, '2026-12', null).feitas[0], depois = aplicar([a, b], l, opsDeTirar(ctx, alvo, 'g'));
  const quais = mes => { const r = recorrentesDoMes(depois, mes, null); return r.falta.concat(r.feitas).map(it => it.recorrencia); };
  assert.deepEqual([quais('2026-11'), quais('2026-12'), quais('2027-01'), quais('2027-06')], [['RA'], ['RB'], ['RB'], ['RB']]);
  assert.equal(depois.recsPorCodigo.RA.fim, '2026-11-30');
});

test('tirar a que começou neste mês apaga a regra inteira', () => {
  const a = regra({ codigo: 'RA', deQuem: 'Eduardo' }), b = regra({ codigo: 'RB', inicio: '2026-12-15' }), l = [feito(a, '2026-11-16')];
  const ctx = contexto([a, b], l), alvo = recorrentesDoMes(ctx, '2026-12', null).falta.find(it => it.recorrencia === 'RB'), depois = aplicar([a, b], l, opsDeTirar(ctx, alvo, 'g'));
  assert.deepEqual(depois.recs.map(r => r.codigo), ['RA']);
  assert.equal(depois.recs[0].fim, '');
});

test('tirar a versão que já foi trocada por outra leva a outra junto', () => {
  const recs = [regra({ codigo: 'RA', fim: '2026-12-15' }), regra({ codigo: 'RB', inicio: '2026-12-16', anterior: 'RA', valor: 130 }), regra({ codigo: 'RC', deQuem: 'Eduardo', inicio: '2026-11-02' })];
  const l = [feito(recs[0], '2026-11-16'), feito(recs[1], '2026-12-16'), feito(recs[2], '2026-11-02')];
  const ctx = contexto(recs, l), alvo = recorrentesDoMes(ctx, '2026-11', null).feitas.find(it => it.recorrencia === 'RA'), depois = aplicar(recs, l, opsDeTirar(ctx, alvo, 'g'));
  assert.deepEqual([depois.recs.map(r => r.codigo), depois.linhas.map(x => x.recorrencia)], [['RC'], ['RC']]);
});

test('meses para trás, do mais novo ao mais antigo, sem o atual', () => {
  const a = regra({ codigo: 'RA', nome: 'Aluguel', inicio: '2026-09-10' }), b = regra({ codigo: 'RB', nome: 'Luz', conta: CG, inicio: '2026-10-12' }), c = regra({ codigo: 'RC', nome: 'Música', conta: KE, inicio: '2026-09-06' });
  const ctx = contexto([a, b, c], [feito(a, '2026-11-10')], { ponto: '2026-11-01' });
  assert.deepEqual(mesesSemConfirmar(ctx, null), [{ mes: '2026-11', quantas: 1 }]);
  assert.deepEqual(mesesSemConfirmar(ctx, 'Eduardo'), []);
  assert.deepEqual(mesesSemConfirmar(contexto([a], [], { hoje: '2027-02-03' }), null).map(x => x.mes), ['2027-01', '2026-12', '2026-11']);
});

// Com regras e meses sorteados: o mês tem as mesmas pendências do Falta pagar, nada aparece
// duas vezes, e tirar uma nunca mexe nos meses de antes nem nas outras regras.
test('sorteio: bate com o Falta pagar, e tirar só mexe no que diz', () => {
  let s = 7; const sorteio = n => { s = (s * 1103515245 + 12345) % 2147483648; return Math.floor(s / 2147483648 * n); };
  const meses = ['2026-11', '2026-12', '2027-01', '2027-02'];
  for (let k = 0; k < 400; k++) {
    const recs = Array.from({ length: 2 + sorteio(4) }, (_, i) => regra({ codigo: 'R' + i, nome: ['Internet', 'Luz'][sorteio(2)], conta: [CE, CG, KE][sorteio(3)], deQuem: ['Casal', 'Eduardo', 'Geovana'][sorteio(3)],
      automatica: sorteio(4) ? 'não' : 'sim', inicio: ['2026-10', '2026-11', '2026-12'][sorteio(3)] + '-' + String(1 + sorteio(31)).padStart(2, '0').replace('31', sorteio(2) ? '30' : '15') }));
    const lancs = [];
    recs.forEach(r => R.ocorrencias(r, '2026-11-01', HOJE).forEach(d => { if (sorteio(2)) lancs.push(feito(r, d)); }));
    const ctx = contexto(recs, lancs), foto = c => meses.map(m => { const r = recorrentesDoMes(c, m, null); return r.falta.concat(r.feitas, r.sozinhas).map(it => it.recorrencia + it.data).sort(); });
    meses.forEach(m => {
      const r = recorrentesDoMes(ctx, m, null), deles = R.pendentes(ctx, m + '-01', R.ultimoDiaDoMes(m)).filter(it => !it.auto).map(it => it.codigo).sort();
      assert.deepEqual(r.falta.map(it => it.codigo).sort(), deles);
      const todos = r.falta.concat(r.feitas, r.sozinhas).map(it => it.codigo);
      assert.equal(new Set(todos).size, todos.length);
    });
    const dobro = recorrentesDoMes(ctx, '2026-12', null).dobros[0];
    if (!dobro) continue;
    const alvo = dobro[sorteio(dobro.length)], antes = foto(ctx), depois = foto(aplicar(recs, lancs, opsDeTirar(ctx, alvo, 'g')));
    assert.deepEqual(depois[0], antes[0]);
    [1, 2, 3].forEach(i => assert.deepEqual(depois[i], antes[i].filter(x => !x.startsWith(alvo.recorrencia))));
  }
});
