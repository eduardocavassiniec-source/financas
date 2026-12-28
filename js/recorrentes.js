// As recorrências de um mês: o que falta confirmar, o que já foi confirmado, o que entra
// sozinho e o que aparece em dobro. As telas usam as contas daqui.

import { R } from './formato.js';
import { opsDeEncerrar } from './mudar-recorrencia.js';

export const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
const regraDe = (ctx, codigo) => ctx.todasRecs.find(r => r.codigo === codigo) || null;
// Não espera ninguém: a do cartão e a da conta marcada para entrar sozinha. O mês que ficou
// previsto antes de ela ser marcada ainda espera.
const sozinha = (ctx, it) => !!(it._ehCartao || (it.virtual ? it.auto : it.situacao !== 'previsto' && (regraDe(ctx, it.recorrencia) || {})._auto));

function itensDoMes(ctx, mes) {
  const ini = mes + '-01', fim = R.ultimoDiaDoMes(mes), ponto = ctx.config.ponto || '';
  // O que ficou previsto antes do ponto de partida já está nos números de partida.
  return ctx.linhas.filter(l => l.recorrencia && l.data >= ini && l.data <= fim && regraDe(ctx, l.recorrencia) && !(l.situacao === 'previsto' && l.data < ponto))
    .concat(R.ocorrenciasVirtuais(ctx, ini, fim)).sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

// "quem" é null para o casal, ou o nome da pessoa: só o que passa pelas contas e cartões dela.
export function recorrentesDoMes(ctx, mes, quem) {
  const todas = itensDoMes(ctx, mes), itens = todas.filter(it => !quem || it._dono === quem);
  const falta = [], feitas = [], sozinhas = [];
  itens.forEach(it => { (sozinha(ctx, it) ? sozinhas : it.situacao === 'previsto' ? falta : feitas).push(it); });
  return { falta, feitas, sozinhas, total: falta.length + feitas.length, dobros: emDobro(todas).filter(g => !quem || g.some(it => it._dono === quem)) };
}

// Os meses que já passaram e ainda têm recorrência sem confirmar, do mais novo ao mais antigo.
export function mesesSemConfirmar(ctx, quem) {
  const meses = {};
  R.pendentes(ctx, '0000-01-01', R.somaDias(ctx.hoje.slice(0, 7) + '-01', -1)).forEach(it => {
    if (it.recorrencia && !it.auto && (!quem || it._dono === quem)) meses[R.mesDe(it.data)] = (meses[R.mesDe(it.data)] || 0) + 1;
  });
  return Object.keys(meses).sort().reverse().map(mes => ({ mes, quantas: meses[mes] }));
}

/* ------------------------------------------------------------- em dobro */

// O mesmo nome em duas recorrências no mesmo mês, para a mesma pessoa. "Salário" de um e
// "Salário" do outro são duas coisas; "Internet" do Casal e "Internet" de um dos dois,
// quase nunca.
export const mesmaPessoa = (a, b) => a.deQuem === b.deQuem || a.deQuem === R.CASAL || b.deQuem === R.CASAL;
function emDobro(itens) {
  const nomes = {};
  itens.forEach(it => { const k = it.tipo + '|' + semAcento(it.nome); (nomes[k] = nomes[k] || []).push(it); });
  return Object.values(nomes).map(g => g.filter(a => g.some(b => b.recorrencia !== a.recorrencia && mesmaPessoa(a, b)))).filter(g => g.length > 1);
}

// O nome do grupo para o celular lembrar que está certo assim. Vale pela primeira versão
// de cada regra, para "Mudar daqui em diante" não fazer a pergunta voltar.
export function chaveDoDobro(ctx, grupo) {
  const primeira = codigo => { const r = regraDe(ctx, codigo); return r ? R.cadeia(r, ctx.recsPorCodigo).pop() : codigo; };
  return 'dobro:' + [...new Set(grupo.map(it => primeira(it.recorrencia)))].sort().join('|');
}

// Tirar uma das duas: a deste mês e as próximas saem, e os meses de antes ficam como estão.
// A regra que começou neste mês sai inteira; a mais antiga acaba no fim do mês anterior.
export function opsDeTirar(ctx, it, grupo) {
  const mes = R.mesDe(it.data), rec = regraDe(ctx, it.recorrencia);
  if (!rec) return [];
  const apagar = (aba, x) => ({ aba, tipo: 'apagar', chave: x.codigo, base: x._bruta, fp: (x._bruta && x._bruta._fp) || '', grupo });
  const depois = ctx.todasRecs.filter(r => r !== rec && R.cadeia(r, ctx.recsPorCodigo).includes(rec.codigo)), regras = [rec].concat(depois);
  const ops = depois.map(r => apagar('recorrencias', r));
  if (R.ehData(rec.inicio) && R.mesDe(rec.inicio) < mes) ops.push(...opsDeEncerrar(ctx, rec, R.somaDias(mes + '-01', -1), grupo));
  else ops.push(apagar('recorrencias', rec));
  regras.forEach(r => (ctx.porRecTodas[r.codigo] || []).forEach(l => {
    if (R.mesDe(l.data) >= mes && !ops.some(o => o.aba === 'lancamentos' && o.chave === l.codigo)) ops.push(apagar('lancamentos', l));
  }));
  return ops;
}
