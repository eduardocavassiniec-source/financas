// O "Repete todo mês" do formulário de lançamento: a recorrência que nasce dele, no Lançar
// e ao editar, e o que acontece com os meses que vieram depois do lançamento.

import { R } from './formato.js';
import { mesmaPessoa, semAcento } from './recorrentes.js';
import { fimDoForm, erroDoFim } from './repeticao.js';
import { ehParcela } from './acoes.js';

// De quando em diante as recorrências contam: o ponto de partida ou a data da conta.
export function comecoDaConta(app, f) {
  const c = app.ctx.contas[f.conta], ponto = app.ctx.config.ponto || '';
  return c && c.dataSaldo ? R.maior(ponto, c.dataSaldo) : ponto;
}

// Na conta, com valor fixo, a recorrência pode entrar sozinha na data.
export const podeEntrarSozinha = (app, f) => { const c = app.ctx.contas[f.conta]; return !!c && !f.estimado; };
export function entraSozinha(app, f) {
  if (!podeEntrarSozinha(app, f)) return false;
  // Crédito de VR que se repete já vem marcado para entrar sozinho.
  return f.tocado.automatica ? f.automatica : f.tipo === 'receita' && !!app.ctx.contas[f.conta].ehVR;
}

export function recorrenciaDoForm(app, f, base, pctE) {
  return {
    codigo: R.novoCodigo('R'), nome: base.nome, tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem,
    pctE, frequencia: 'mensal', inicio: f.data, fim: fimDoForm(f, f.data), valor: R.real(f.valorCent),
    valorE: f.estimado ? 'estimado' : 'fixo', anterior: '', lancadaAte: '', obs: base.obs,
    automatica: entraSozinha(app, f) ? 'sim' : 'não'
  };
}

// O mesmo gasto já lançado à mão nos meses seguintes ao que está sendo editado, um por
// mês. Com dois no mesmo mês, vale o de valor e dia mais parecidos.
export function lancadosAMao(app, f) {
  if (f.modo !== 'linha' || !f.repete || !R.ehData(f.data)) return [];
  const { ctx } = app, nomes = [f.nome, f.original.nome].map(semAcento), mes = R.mesDe(f.data), fim = fimDoForm(f, f.data), meses = {};
  const longe = l => Math.abs(l._c - f.valorCent) * 100 + Math.abs(+l.data.slice(8) - +f.data.slice(8));
  ctx.linhas.filter(l => l.tipo === f.tipo && l._c > 0 && l.codigo !== f.original.codigo && R.mesDe(l.data) > mes && (!fim || R.mesDe(l.data) <= R.mesDe(fim))
    && !ctx.recsPorCodigo[l.recorrencia] && !ehParcela(app, l) && nomes.includes(semAcento(l.nome)) && mesmaPessoa(l, f))
    .forEach(l => { const m = R.mesDe(l.data); if (!meses[m] || longe(l) < longe(meses[m])) meses[m] = l; });
  return Object.keys(meses).sort().map(m => meses[m]);
}

// Ao editar um lançamento que já ficou para trás: o que vai acontecer com os meses de lá
// até hoje. Os que alguém já lançou à mão têm a pergunta deles, ao salvar.
export function mesesDesde(app, f) {
  if (f.modo !== 'linha' || !f.repete || !R.ehData(f.data) || erroDoFim(f, f.data)) return '';
  const aMao = lancadosAMao(app, f).map(l => R.mesDe(l.data));
  const datas = R.ocorrencias({ inicio: f.data, frequencia: 'mensal', fim: fimDoForm(f, f.data) }, R.maior(R.somaDias(f.data, 1), comecoDaConta(app, f)), app.hoje).filter(d => !aMao.includes(R.mesDe(d)));
  const n = datas.length, so = app.ctx.cartoes[f.conta] || entraSozinha(app, f);
  if (!n) return '';
  return n === 1 ? 'o mês depois deste ' + (so ? 'entra sozinho' : 'vai pedir confirmação') : `os ${n} meses depois deste ${so ? 'entram sozinhos' : 'vão pedir confirmação'}`;
}
