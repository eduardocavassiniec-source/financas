// Ações que aparecem em várias telas: abrir um lançamento, confirmar um
// previsto, pagar e ajustar fatura, ajustar saldo.

import { R, esc, moeda, dataBR, dataCurta, mesCurto, nomeMes, lerNumero, rotuloData, rotuloDeQuem, maiuscula } from './formato.js';
import { campoValor, textoDeCentavos } from './valor.js';
import * as Lancar from './telas/lancar.js';
import { listaDeContas, opcoesSelect, bolaDoItem, valorComSinal, itemLista, nadaAqui, naoVem, textoNaoVem } from './telas/comum.js';
import * as Dados from './dados.js';
import * as Planos from './planos.js';
import { opsDeEncerrar, versaoDeHoje } from './mudar-recorrencia.js';
import { partesNoValor } from './divisao.js';
import { vezDoItem } from './repeticao.js';

export function itemPorCodigo(app, codigo) {
  const ctx = app.ctx;
  // O gasto de um plano, e o que falta guardar no mês para um plano de juntar.
  if (codigo.indexOf('~p~') === 0) return R.itemPlanejado(ctx, codigo);
  if (codigo.indexOf('~g~') === 0) return R.faltaPagarReceber(ctx, R.mesDe(app.hoje)).find(it => it.codigo === codigo) || null;
  if (codigo.charAt(0) === '~') {
    const [, rec, data] = codigo.split('~');
    return R.ocorrenciasVirtuais(ctx, data, data, r => r.codigo === rec)[0] || null;
  }
  return ctx.linhas.find(l => l.codigo === codigo) || ctx.comProblema.find(l => l.codigo === codigo) || null;
}

// Parcela de uma compra. Compra que voltou a 1x numa versão antiga do app guardou o código
// de compra, mas é uma linha só.
export const ehParcela = (app, l) => !!l.parcela || (!!l.compra && app.ctx.todas.some(x => x.compra === l.compra && x.codigo !== l.codigo));

// O que acontece ao apagar o lançamento de um mês de recorrência. Na conta, o mês volta
// como previsto; no cartão e na que entra sozinha, o que a rotina já lançou não volta. É
// null no que não vem de recorrência.
export function oQueApagarFaz(app, it) {
  const { ctx } = app, rec = it && it.recorrencia && !it.motivos && ctx.recsPorCodigo[it.recorrencia];
  if (!rec || !R.ehData(it.data)) return null;
  const sem = linhas => Object.assign({}, linhas, { [rec.codigo]: (linhas[rec.codigo] || []).filter(l => l.codigo !== it.codigo) });
  const depois = Object.assign({}, ctx, { _estimado: {}, porRecTodas: sem(ctx.porRecTodas), porRecValidas: sem(ctx.porRecValidas) });
  const per = R.periodo(rec, it.data), [de, ate] = per.length === 4 ? [per + '-01-01', per + '-12-31'] : [per + '-01', R.ultimoDiaDoMes(per)];
  const volta = R.ocorrenciasVirtuais(depois, de, ate, r => r.codigo === rec.codigo)[0];
  if (!volta) return { rotulo: 'Apagar este mês', titulo: 'Apagar só este mês?', explica: 'Este mês sai e não volta. Os outros meses continuam.', botao: 'Apagar' };
  if (volta.situacao === 'previsto' && it.situacao === 'efetivado' && !it._ehCartao) {
    return { rotulo: 'Desfazer a confirmação deste mês', titulo: 'Desfazer a confirmação?', explica: 'O mês volta a esperar confirmação, com ' + moeda(volta._c) + ' em ' + dataBR(volta.data) + '.', botao: 'Desfazer', recado: 'Voltou a esperar confirmação' };
  }
  return { rotulo: 'Desfazer a mudança deste mês', titulo: 'Desfazer a mudança?', explica: 'O mês volta ao que está na recorrência, com ' + moeda(volta._c) + ' em ' + dataBR(volta.data) + '.', botao: 'Desfazer', recado: 'Voltou ao que está na recorrência' };
}

// O formulário inteiro da recorrência, com o dia, o fim e o "Entra sozinha". Num mês de
// uma versão que outra já substituiu, abre a que vale hoje.
function abrirRecorrencia(app, rec) {
  app.fecharFolha();
  app.formRec = null;
  app.ir('recorrencia/' + versaoDeHoje(app.ctx, rec).codigo);
}

// O alto da folha de um lançamento: o desenho do tipo, o nome, quando e onde e o
// valor inteiro, com o sinal. Embaixo dele, a categoria e de quem é.
function cabecaDoItem(app, it, detalhe) {
  const valor = R.cent(it.valor), dm = (it.tipo === 'despesa' || it.tipo === 'receita') && !it.motivos;
  const quando = (it.virtual ? 'previsto para ' : '') + dataBR(it.data);
  const onde = it.tipo === 'transferência' || it.tipo === 'acerto' ? (it.conta || '?') + ' para ' + (it.destino || '?') : it.conta || 'sem conta';
  const minha = app.pessoa === 'Eduardo' ? it._e : it._g, vez = it.motivos ? null : vezDoItem(app.ctx, it);
  const deQuem = dm ? [it.categoria, rotuloDeQuem(it), it.deQuem === 'Casal' && it._e !== undefined ? 'sua parte ' + moeda(Math.abs(minha)) : ''].filter(Boolean).join(' · ') : '';
  const gasto = it.plano && !it.virtual && Planos.acharGasto(app.ctx, it.plano), junta = it.plano && Planos.acharPlano(app.ctx, it.plano), plano = gasto ? Planos.noPlano(gasto) : junta ? junta.nome : '';
  return `<div class="cabeca-item">${bolaDoItem(it, !it.motivos && R.statusDoItem(it, app.hoje) === 'previsto')}
      <div class="meio"><h2>${esc(it.nome || '(sem nome)')}</h2><p class="lbl">${esc(detalhe || quando + ' · ' + onde + (it.parcela ? ' · parcela ' + it.parcela : '') + (vez ? ' · ' + vez.n + ' de ' + vez.total + ' vezes' : ''))}</p></div></div>
    <div class="valor-item">${valorComSinal(it, valor)}${deQuem ? `<p class="lbl">${esc(deQuem)}</p>` : ''}${plano ? `<p class="lbl">Do plano ${esc(plano)}</p>` : ''}${it.obs ? `<p class="lbl">${esc(it.obs)}</p>` : ''}</div>`;
}

function botao(acao, texto, classe = 'botao-borda') {
  return `<button class="${classe}" data-acao="${acao}">${esc(texto)}</button>`;
}

// O que dá para fazer, uma linha para cada coisa.
function opcao(acao, texto) {
  return `<button class="opcao${/^apagar/.test(acao) ? ' perigo' : ''}" data-acao="${acao}">${esc(texto)}</button>`;
}

// Toque num lançamento: mostra o que dá para fazer com ele.
export function folhaDoItem(app, codigo) {
  const it = itemPorCodigo(app, codigo);
  if (!it) { app.recado('Esse lançamento não está mais na planilha.'); return; }
  if (it.juntar) { app.fecharFolha(); app.ir('plano/' + encodeURIComponent(it.juntar)); return; }
  if (it.planejado) { folhaDoGasto(app, it); return; }
  const rec = it.recorrencia ? app.ctx.recsPorCodigo[it.recorrencia] : null;
  const contaPrevista = !it._ehCartao && (it.virtual || it.situacao === 'previsto');
  let html = cabecaDoItem(app, it);
  if (it.motivos) html += `<div class="faixa-erro"><span>Fica fora das contas até ser corrigido: ${esc(it.motivos.join('; '))}.</span></div>`;
  if (contaPrevista && !it.motivos) html += botao('confirmar', oQueConfirma(app, it).titulo, 'botao medio');
  const estorna = it.tipo === 'despesa' && R.cent(it.valor) > 0 && !it.motivos, b = [];
  if (rec && !it.motivos && (it.virtual || it.situacao === 'previsto')) b.push(opcao('nao-vem', maiuscula(textoNaoVem(app, it))));
  if (it.virtual) {
    b.push(opcao('mudar-mes', 'Mudar só este mês'), opcao('mudar-adiante', 'Mudar daqui em diante'), opcao('ver-regra', 'Abrir a recorrência completa'),
      opcao('encerrar', 'Encerrar a recorrência a partir daqui'), opcao('apagar-rec', 'Apagar a recorrência'));
  } else if (it.compra && ehParcela(app, it)) {
    b.push(opcao('editar-linha', 'Editar só esta parcela'), opcao('editar-compra', 'Editar a compra inteira'));
    if (it.tipo === 'despesa' && R.cent(it.valor) > 0) b.push(opcao('estornar', 'Estornar'));
    b.push(opcao('apagar-linha', 'Apagar só esta parcela'), opcao('apagar-compra', 'Apagar a compra inteira'));
  } else if (rec && !it.motivos) {
    b.push(opcao('editar-linha', 'Editar só este mês'), opcao('mudar-adiante', 'Mudar a recorrência daqui em diante'), opcao('ver-regra', 'Abrir a recorrência completa'));
    if (estorna && !contaPrevista) b.push(opcao('estornar', 'Estornar'));
    b.push(opcao('apagar-linha', (oQueApagarFaz(app, it) || {}).rotulo || 'Apagar este mês'));
  } else {
    b.push(opcao('editar-linha', it.motivos ? 'Corrigir' : 'Editar'));
    if (estorna && !contaPrevista) b.push(opcao('estornar', 'Estornar'));
    b.push(opcao('apagar-linha', 'Apagar'));
  }
  html += `<div class="opcoes-folha">${b.join('')}</div>`;
  const quem = (it.criadoPor ? 'Lançado por ' + it.criadoPor : '') + (it.alteradoPor && it.alteradoEm && it.alteradoEm !== it.criadoEm ? ', alterado por ' + it.alteradoPor + ' em ' + dataBR(String(it.alteradoEm).slice(0, 10)) : '');
  if (quem) html += `<p class="lbl">${esc(quem)}.</p>`;

  app.abrirFolha({
    html,
    acoes: {
      confirmar: () => confirmar(app, it),
      'nao-vem': () => marcarQueNaoVem(app, it),
      'mudar-mes': () => { app.fecharFolha(); Lancar.ocorrencia(app, it, 'mes'); },
      'mudar-adiante': () => { app.fecharFolha(); Lancar.ocorrencia(app, it, 'adiante'); },
      'ver-regra': () => abrirRecorrencia(app, it._rec || rec),
      encerrar: () => encerrar(app, it),
      'apagar-rec': () => apagarRecorrencia(app, it._rec),
      'editar-linha': () => { app.fecharFolha(); Lancar.editar(app, it.codigo, 'linha'); },
      'editar-compra': () => { app.fecharFolha(); Lancar.editar(app, it.codigo, 'compra'); },
      estornar: () => { app.fecharFolha(); Lancar.novo(app, { estornoDe: it.codigo }); },
      'apagar-linha': () => apagar(app, [it], it.compra && ehParcela(app, it) ? 'esta parcela' : 'este lançamento', oQueApagarFaz(app, it)),
      'apagar-compra': () => apagar(app, app.ctx.todas.filter(l => l.compra === it.compra), 'a compra inteira, com ' + app.ctx.todas.filter(l => l.compra === it.compra).length + ' parcelas')
    }
  });
}

export function apagar(app, linhas, oque, mes) {
  const { titulo, explica, botao: fazer, recado } = mes || { titulo: 'Apagar ' + oque + '?', explica: 'A linha sai da planilha.', botao: 'Apagar' };
  app.abrirFolha({
    html: `<h2>${esc(titulo)}</h2><p class="explica">${esc(explica)} Logo depois, dá para ${recado ? 'voltar atrás' : 'desfazer'} por alguns segundos.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio perigo" data-acao="sim">${fazer}</button></div>`,
    acoes: {
      sim: () => {
        app.fecharFolha();
        app.apagarComDesfazer(linhas, [], recado);
      }
    }
  });
}

function encerrar(app, it) {
  const rec = app.ctx.recsPorCodigo[it.recorrencia];
  const fim = R.somaDias(it.data, -1);
  app.abrirFolha({
    html: `<h2>Encerrar ${esc(rec.nome)}?</h2><p class="explica">A recorrência para de aparecer a partir de ${dataBR(it.data)}. O que já foi lançado fica como está.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Encerrar</button></div>`,
    acoes: {
      sim: () => {
        app.fecharFolha();
        app.salvar(opsDeEncerrar(app.ctx, app.ctx.recsPorCodigo[rec.codigo] || rec, fim, app.grupo()), 'Recorrência encerrada');
      }
    }
  });
}

// Apagar a recorrência, para a que foi criada errada: com os lançamentos que ela
// criou ou só a regra. As regras que ela substituiu ("Mudar daqui em diante") vão
// junto; as que vieram depois ficam. Lançamento que ainda não aconteceu sai sempre.
export function apagarRecorrencia(app, rec) {
  const ctx = app.ctx;
  const regras = R.cadeia(rec, ctx.recsPorCodigo).map(c => c && ctx.todasRecs.find(r => r.codigo === c)).filter(Boolean);
  if (!regras.length) { app.recado('Essa recorrência não está mais na planilha.'); return; }
  const codigos = regras.map(r => r.codigo);
  const criados = ctx.todas.filter(l => codigos.includes(l.recorrencia)).sort((a, b) => (a.data < b.data ? -1 : 1));
  const feitos = criados.filter(l => !(l.situacao === 'previsto' && l.data > app.hoje));
  const nome = (rec._bruta || rec).nome || 'a recorrência';
  const n = feitos.length, soma = feitos.reduce((s, l) => s + R.cent(l.valor), 0);
  const resumo = n === 1 ? `Ela criou 1 lançamento, em ${dataBR(feitos[0].data)}, de ${moeda(soma)}.`
    : `Ela criou ${n} lançamentos, de ${dataBR(n ? feitos[0].data : '')} a ${dataBR(n ? feitos[n - 1].data : '')}, somando ${moeda(soma)}.`;
  const apagarCom = linhas => {
    app.fecharFolha();
    app.apagarComDesfazer(linhas, regras);
    if (app.rota === 'recorrencia') { app.formRec = null; app.voltar('recorrencias'); }
  };
  app.abrirFolha({
    html: `<h2>Apagar ${esc(nome)}?</h2><p class="explica">${n ? resumo : 'Ela ainda não criou nenhum lançamento.'} Os meses previstos somem.</p>
      <div class="pilha">
        ${n ? botao('so-regra', n === 1 ? 'Apagar e deixar o lançamento' : 'Apagar e deixar os ' + n + ' lançamentos') + botao('tudo', n === 1 ? 'Apagar com o lançamento' : 'Apagar com os ' + n + ' lançamentos', 'botao-borda perigo') : botao('tudo', 'Apagar', 'botao medio perigo')}
        <button class="botao-texto" data-acao="fechar-folha">Cancelar</button></div>`,
    acoes: { 'so-regra': () => apagarCom(criados.filter(l => !feitos.includes(l))), tudo: () => apagarCom(criados) }
  });
}

/* ------------------------------------------------------- confirmar previsto */

// A regra de onde o previsto veio, se ele veio de uma recorrência.
function regraDoItem(app, it) {
  return it._rec || (it.recorrencia ? app.ctx.recsPorCodigo[it.recorrencia] : null) || null;
}

// O mês desta recorrência que já virou lançamento, pelo script ou pelo outro celular,
// enquanto a tela estava aberta. Conta a regra e as que vieram depois dela.
export function lancadoNoMes(app, it) {
  const rec = it.virtual && app.ctx.recsPorCodigo[it.recorrencia];
  if (!rec) return null;
  const mes = R.periodo(rec, it.data);
  return app.ctx.todas.find(l => l.recorrencia && R.ehData(l.data) && R.periodo(rec, l.data) === mes &&
    (l.recorrencia === rec.codigo || R.cadeia(app.ctx.recsPorCodigo[l.recorrencia] || {}, app.ctx.recsPorCodigo).includes(rec.codigo))) || null;
}

// A data da confirmação diz quando o dinheiro saiu ou entrou. Confirmar antes do
// vencimento quer dizer que já aconteceu: vale hoje. Numa recorrência, a data
// fica no mês dela (no ano, na anual), senão aquele mês voltaria a ficar pendente.
export function dataDaConfirmacao(app, it) {
  if (it.data <= app.hoje) return it.data;
  const rec = regraDoItem(app, it);
  if (rec && R.periodo(rec, app.hoje) !== R.periodo(rec, it.data)) return it.data;
  return app.hoje;
}

// Num mês que ainda vem ninguém recebeu nem pagou: confirmar é deixar certos o valor e o dia.
function oQueConfirma(app, it) {
  const recebe = it.tipo === 'receita';
  if (dataDaConfirmacao(app, it) > app.hoje) return recebe ? { titulo: 'Confirmar a entrada', quando: 'Quando entra' } : { titulo: 'Confirmar a conta', quando: 'Quando sai' };
  return recebe ? { titulo: 'Confirmar que recebeu', quando: 'Quando entrou' } : { titulo: 'Confirmar que pagou', quando: 'Quando saiu' };
}

export function confirmar(app, it) {
  if (it.juntar) { guardar(app, it.juntar); return; }
  if (it.planejado) { confirmarGasto(app, it); return; }
  const valorInicial = textoDeCentavos(R.cent(it.valor));
  const rec = regraDoItem(app, it);
  const recebe = it.tipo === 'receita', diz = oQueConfirma(app, it);
  let data = dataDaConfirmacao(app, it);
  const quando = recebe ? (it.data < app.hoje ? 'era para ' : 'recebe ') : (it.data < app.hoje ? 'venceu ' : 'vence ');
  const ajuda = () => quando + dataCurta(it.data);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>${diz.titulo}</h2>
      <p class="lbl">${esc(it.nome)} · ${esc(it.conta)}${it.estimado ? ' · valor estimado pela média' : ''}</p></div>
      <label class="campo-coluna"><span class="lbl">Valor de verdade</span>
      ${campoValor({ atributos: 'data-folha="valor"', valor: valorInicial })}</label>
      <div class="form"><label class="campo"><span class="rot">${diz.quando}</span>
        <span class="val"><span data-folha="data-texto">${esc(rotuloData(data, app.hoje))}</span><span class="ajuda" data-folha="data-ajuda">${esc(ajuda())}</span></span>
        <input class="sobre" type="date" data-folha="data" value="${esc(data)}" aria-label="${diz.quando}"></label></div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Confirmar</button>`,
    aoMontar: el => {
      const i = el.querySelector('[data-folha="valor"]'); i.focus();
      el.querySelector('[data-folha="data"]').addEventListener('change', ev => {
        if (!R.ehData(ev.target.value)) return;
        data = ev.target.value;
        el.querySelector('[data-folha="data-texto"]').textContent = rotuloData(data, app.hoje);
        el.querySelector('[data-folha="data-ajuda"]').textContent = ajuda();
        el.querySelector('[data-folha="erro"]').textContent = '';
      });
    },
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        const erro = el.querySelector('[data-folha="erro"]');
        if (n === null || n < 0) { erro.textContent = 'Digite o valor, por exemplo 120,50.'; return; }
        if (!R.ehData(data)) { erro.textContent = 'Escolha a data.'; return; }
        if (rec && R.periodo(rec, data) !== R.periodo(rec, it.data)) {
          erro.textContent = 'Escolha uma data em ' + (rec.frequencia === 'anual' ? it.data.slice(0, 4) : nomeMes(R.mesDe(it.data)).toLowerCase()) + ', que é quando esta recorrência cai.';
          return;
        }
        app.fecharFolha();
        const feito = lancadoNoMes(app, it);
        if (feito) { avisarQueJaFoi(app, it, feito); return; }
        app.salvar(opsDeConfirmacao(app, it, R.cent(n), data), 'Confirmado');
      }
    }
  });
}

// O salário que não vem num mês, ou a conta que não chega: o mês fica lançado em zero, com
// Desfazer. Os outros meses não mudam, e o zero não entra na média da que varia.
function marcarQueNaoVem(app, it) {
  app.fecharFolha();
  const feito = lancadoNoMes(app, it);
  if (feito) { avisarQueJaFoi(app, it, feito); return; }
  const rec = regraDoItem(app, it), quando = rec && rec.frequencia === 'anual' ? it.data.slice(0, 4) : nomeMes(R.mesDe(it.data)).split(' de ')[0].toLowerCase();
  salvarComDesfazer(app, opsDeConfirmacao(app, it, 0, it.data), `${it.nome} ${it.tipo === 'receita' ? 'não vem' : 'fica sem cobrança'} em ${quando}`, 'Voltou ao previsto');
}

const avisarQueJaFoi = (app, it, feito) => app.recado(it.nome + ' já foi lançado em ' + dataCurta(feito.data) + ', por ' + moeda(R.cent(feito.valor)) + '.', 5000);

// O Paguei e o Recebi das listas: a recorrência de valor fixo é confirmada na hora, com o
// valor e o dia previstos, e dá para desfazer. A que varia, o gasto de um plano e o que é de um
// mês que ainda vem abrem a folha.
export function confirmarNoToque(app, codigo) {
  const it = itemPorCodigo(app, codigo);
  if (!it) { app.render(false); return; }
  if (!it.recorrencia || it.estimado || it.planejado || R.mesDe(it.data) > R.mesDe(app.hoje)) { confirmar(app, it); return; }
  const data = dataDaConfirmacao(app, it);
  // A lista sobe quando a linha sai: um segundo toque no mesmo lugar pegaria a de baixo.
  app.ignorarToques(500);
  salvarComDesfazer(app, opsDeConfirmacao(app, it, it._c, data), it.nome + ', ' + (it.tipo === 'receita' ? 'recebido' : 'pago') + ' em ' + dataCurta(data), 'Voltou a esperar confirmação');
}

// Grava e, por alguns segundos, deixa voltar cada linha ao que era.
export function salvarComDesfazer(app, ops, recado, volta) {
  const feitas = ops.map(o => ({ aba: o.aba, tipo: o.tipo, chave: o.chave, antes: o.base ? Object.assign({}, o.base) : null }));
  app.salvar(ops);
  app.recado(recado, 6000, {
    rotulo: 'Desfazer',
    fazer: () => {
      const g = app.grupo(), listas = { lancamentos: app.ctx.todas, recorrencias: app.ctx.todasRecs, planejados: app.ctx.todosPlanejados, planos: app.ctx.todosPlanos, conferencia: Dados.vista().conferencia };
      app.salvar(feitas.map(({ aba, tipo, chave, antes }) => {
        const x = listas[aba].find(l => l.codigo === chave), agora = x && (x._bruta || x);
        if (tipo === 'apagar') return agora ? null : Dados.op.inserir(aba, antes, g);
        if (!agora) return null;
        return tipo === 'inserir' ? Dados.op.apagar(aba, chave, g, agora) : Dados.op.alterar(aba, chave, antes, g, agora);
      }).filter(Boolean), volta);
    }
  });
}

// O código do lançamento de um mês da recorrência sai da regra e do mês: se os dois
// confirmarem ao mesmo tempo, cada um no seu celular, a planilha recebe o mesmo
// lançamento e fica com um só. Código que já teve uso (o lançamento foi para outro mês,
// ou uma mudança nele ainda não saiu do celular) dá lugar a um novo.
function codigoDoMes(app, rec, data) {
  const c = 'L' + rec.codigo + R.periodo(rec, data).replace('-', '');
  return app.ctx.todas.some(l => l.codigo === c) || Dados.naFila('lancamentos', c) ? R.novoCodigo('L') : c;
}

export function opsDeConfirmacao(app, it, valorCent, data) {
  const g = app.grupo();
  const pagador = it._dono;
  const quando = R.ehData(data) ? data : it.data;
  if (it.virtual) {
    const rec = it._rec;
    const p = R.dividir(valorCent, rec._fracE, pagador);
    return [{ aba: 'lancamentos', tipo: 'inserir', chave: '', grupo: g, dados: linha({
      codigo: codigoDoMes(app, rec, it.data), data: quando, tipo: it.tipo, nome: it.nome, categoria: it.categoria, valor: R.real(valorCent),
      conta: it.conta, deQuem: it.deQuem, parteE: R.real(p.e), parteG: R.real(p.g), situacao: 'efetivado', recorrencia: rec.codigo, obs: it.obs,
      fatura: it._ehCartao ? it.fatura : ''
    }) }].map(o => Object.assign(o, { chave: o.dados.codigo }));
  }
  const p = partesNoValor(valorCent, it, app.ctx.config.divisaoPadrao, pagador);
  const dados = Object.assign({}, it._bruta, { valor: R.real(valorCent), situacao: 'efetivado', data: quando });
  if (it.tipo === 'despesa' || it.tipo === 'receita') { dados.parteE = R.real(p.e); dados.parteG = R.real(p.g); }
  return [{ aba: 'lancamentos', tipo: 'alterar', chave: it.codigo, dados: linha(dados), base: it._bruta, fp: it._bruta._fp || '', grupo: g }];
}

const CAMPOS_L = ['codigo', 'data', 'tipo', 'nome', 'categoria', 'valor', 'conta', 'destino', 'fatura', 'deQuem', 'parteE', 'parteG', 'situacao', 'parcela', 'compra', 'recorrencia', 'plano', 'obs'];
export function linha(o) {
  const l = {};
  CAMPOS_L.forEach(c => { l[c] = o[c] === undefined || o[c] === null ? '' : o[c]; });
  return l;
}

/* --------------------------------------------------------------- faturas */

export function pagarFatura(app, nome, mes) {
  const ctx = app.ctx, cartao = ctx.cartoes[nome], f = R.faturaDoCartao(ctx, nome, mes);
  const contas = listaDeContas(app, (c, ehCartao) => !ehCartao && !c.ehVR && c.dono === cartao.dono);
  const padrao = contas.some(c => c.valor === cartao.contaPaga) ? cartao.contaPaga : (contas[0] && contas[0].valor);
  const ponto = ctx.config.ponto || '';
  // Fatura que já venceu e está sem pagamento no app quase sempre foi paga no dia:
  // a data vem com o vencimento. Nas outras, vem com hoje.
  let data = f.vencida ? (f.vencimento < ponto ? ponto : f.vencimento) : app.hoje;
  const ajuda = () => (data === f.vencimento ? 'no dia do vencimento' : '');
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Pagar a fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · ${f.vencida ? 'venceu em' : 'vence'} ${dataBR(f.vencimento)}</p></div>
      <label class="campo-coluna"><span class="lbl">Valor pago</span>
      ${campoValor({ atributos: 'data-folha="valor"', valor: textoDeCentavos(f.restante) })}</label>
      <label class="campo-coluna"><span class="lbl">Sai da conta</span>
      <select class="entrada" data-folha="conta">${opcoesSelect(contas, padrao)}</select></label>
      <div class="form"><label class="campo"><span class="rot">Quando pagou</span>
        <span class="val"><span data-folha="data-texto">${esc(rotuloData(data, app.hoje))}</span><span class="ajuda" data-folha="data-ajuda">${ajuda()}</span></span>
        <input class="sobre" type="date" data-folha="data" value="${esc(data)}" max="${esc(app.hoje)}" aria-label="Quando pagou"></label></div>
      <p class="lbl" data-folha="nota" hidden></p>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Registrar o pagamento</button>`,
    aoMontar: el => {
      // Pagamento antes da data da conta abate a fatura, mas não mexe no saldo dela.
      const notar = () => {
        const c = ctx.contas[el.querySelector('[data-folha="conta"]').value], nota = el.querySelector('[data-folha="nota"]');
        const fora = c && c.dataSaldo && data < c.dataSaldo;
        nota.hidden = !fora;
        nota.textContent = fora ? c.nome + ' começa em ' + dataCurta(c.dataSaldo) + ' no app, então este pagamento fica fora do saldo dela.' : '';
      };
      el.querySelector('[data-folha="data"]').addEventListener('change', ev => {
        if (!R.ehData(ev.target.value)) return;
        data = ev.target.value;
        el.querySelector('[data-folha="data-texto"]').textContent = rotuloData(data, app.hoje);
        el.querySelector('[data-folha="data-ajuda"]').textContent = ajuda();
        el.querySelector('[data-folha="erro"]').textContent = '';
        notar();
      });
      el.querySelector('[data-folha="conta"]').addEventListener('change', notar);
      notar();
    },
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        const conta = el.querySelector('[data-folha="conta"]').value;
        if (n === null || n <= 0) { el.querySelector('[data-folha="erro"]').textContent = 'Digite o valor pago.'; return; }
        if (!conta) { el.querySelector('[data-folha="erro"]').textContent = 'Cadastre uma conta do dono do cartão para pagar.'; return; }
        if (data > app.hoje) { el.querySelector('[data-folha="erro"]').textContent = 'Escolha o dia em que o dinheiro saiu, até hoje.'; return; }
        if (data < ponto) { el.querySelector('[data-folha="erro"]').textContent = 'O app começa em ' + dataBR(ponto) + '. Pagamento de antes disso não entra na fatura.'; return; }
        app.fecharFolha();
        app.salvar([opDoPagamento(app, { data, valor: n, conta, cartao: nome, mes })], 'Pagamento registrado');
      }
    }
  });
}

export function opDoPagamento(app, { data, valor, conta, cartao, mes }) {
  const codigo = R.novoCodigo('L');
  return { aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
    codigo, data, tipo: 'pagamento de fatura', nome: 'Pagamento da fatura', valor, conta, destino: cartao, fatura: mes, situacao: 'efetivado'
  }) };
}

export function ajustarFatura(app, nome, mes) {
  const f = R.faturaDoCartao(app.ctx, nome, mes);
  // O banco só mostra o que já aconteceu: recorrência que ainda vai cair e gasto
  // de um plano que ainda não virou compra ficam fora da comparação.
  const naoAconteceu = it => it.virtual && (it.data > app.hoje || it.planejado);
  const futuras = f.itens.filter(naoAconteceu);
  const ateHoje = f.itens.filter(it => !naoAconteceu(it)).reduce((s, it) => s + it._c, 0);
  const foraTexto = futuras.length
    ? `<p class="lbl">Fica fora da comparação o que ainda vai cair: ${futuras.map(it => esc(it.nome) + (it.verba ? ', verba' : (it.planejado ? ', planejado para ' : ' em ') + (it.mesSo ? mesCurto(R.mesDe(it.data)) : dataCurta(it.data))) + ', ' + moeda(it._c)).join('; ')}.</p>` : '';
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Ajustar a fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · no app, ${moeda(ateHoje)}${futuras.length ? ' até hoje' : ''}</p></div>
      <p class="explica">Digite o total que o banco mostra nesta fatura. O app grava a diferença como ajuste, que não conta como gasto de nenhuma categoria.</p>
      ${foraTexto}
      <label class="campo-coluna"><span class="lbl">Total no banco</span>
      ${campoValor({ atributos: 'data-folha="valor"', negativo: true })}</label>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Ajustar</button>`,
    aoMontar: el => el.querySelector('[data-folha="valor"]').focus(),
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        if (n === null) { el.querySelector('[data-folha="erro"]').textContent = 'Digite o total, por exemplo 1.840,20.'; return; }
        const dif = R.cent(n) - ateHoje;
        app.fecharFolha();
        if (!dif) { app.recado('A fatura já bate com o banco.'); return; }
        const codigo = R.novoCodigo('L');
        app.salvar([{ aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
          codigo, data: app.hoje, tipo: 'ajuste', nome: 'Ajuste da fatura', valor: R.real(dif), conta: nome, fatura: mes, situacao: 'efetivado',
          obs: 'Banco mostrava ' + moeda(R.cent(n))
        }) }], 'Fatura ajustada em ' + moeda(dif));
      }
    }
  });
}

export function ajustarSaldo(app, nomeInicial) {
  const contas = listaDeContas(app, (c, ehCartao) => !ehCartao);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Ajustar saldo</h2></div>
      <p class="explica">Digite o saldo que o banco mostra hoje. O app grava a diferença como ajuste, que não conta como gasto nem como receita.</p>
      <label class="campo-coluna"><span class="lbl">Conta</span>
      <select class="entrada" data-folha="conta">${opcoesSelect(contas, nomeInicial || (contas[0] && contas[0].valor))}</select></label>
      <label class="campo-coluna"><span class="lbl">Saldo no banco hoje</span>
      ${campoValor({ atributos: 'data-folha="valor"', negativo: true })}</label>
      <p class="lbl" data-folha="app"></p>
      <div data-folha="atrasados"></div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Ajustar</button>`,
    aoMontar: el => {
      const mostrar = () => {
        const nome = el.querySelector('[data-folha="conta"]').value;
        el.querySelector('[data-folha="app"]').textContent = nome ? 'No app, hoje: ' + moeda(R.saldoDaConta(app.ctx, nome, app.hoje)) : '';
        // O que já devia ter saído ou entrado e ainda não foi confirmado: se o ajuste
        // cobrir a diferença, a confirmação de depois tiraria o valor outra vez.
        const atrasados = nome ? R.pendentes(app.ctx, '0000-01-01', app.hoje, n => n === nome).filter(it => !it.auto) : [];
        el.querySelector('[data-folha="atrasados"]').innerHTML = atrasados.length
          ? `<div class="faixa-alerta"><p>Ainda sem confirmação nesta conta. Se já ${atrasados.length === 1 ? 'aconteceu' : 'aconteceram'} no banco, confirme antes de ajustar:</p>
            ${atrasados.map(it => `<div class="linha"><span>${esc(it.nome)}, ${dataCurta(it.data)}<br><span class="num">${moeda(it._c)}</span></span>
              <button class="botao-borda pilula" data-acao="confirmar-atrasado" data-codigo="${esc(it.codigo)}">Confirmar</button></div>`).join('')}</div>`
          : '';
      };
      el.querySelector('[data-folha="conta"]').addEventListener('change', mostrar);
      mostrar();
    },
    acoes: {
      'confirmar-atrasado': alvo => {
        const it = itemPorCodigo(app, alvo.dataset.codigo);
        if (it) confirmar(app, it);
      },
      sim: (alvo, ev, el) => {
        const nome = el.querySelector('[data-folha="conta"]').value;
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value);
        if (!nome || n === null) { el.querySelector('[data-folha="erro"]').textContent = 'Escolha a conta e digite o saldo do banco.'; return; }
        const dif = R.cent(n) - R.saldoDaConta(app.ctx, nome, app.hoje);
        app.fecharFolha();
        if (!dif) { app.recado('O saldo já bate com o banco.'); return; }
        const codigo = R.novoCodigo('L');
        app.salvar([{ aba: 'lancamentos', tipo: 'inserir', chave: codigo, grupo: app.grupo(), dados: linha({
          codigo, data: app.hoje, tipo: 'ajuste', nome: 'Ajuste de saldo', valor: R.real(dif), conta: nome, situacao: 'efetivado',
          obs: 'Banco mostrava ' + moeda(R.cent(n))
        }) }], 'Saldo ajustado em ' + moeda(dif));
      }
    }
  });
}

export function itensDaFatura(app, nome, mes) {
  const f = R.faturaDoCartao(app.ctx, nome, mes);
  // A fatura é sempre a inteira, também na visão Eu.
  const linhas = f.itens.concat(f.pagamentos).map(it => itemLista(app, it, { sub: dataCurta(it.data) + ' · ' + esc(it.tipo === 'pagamento de fatura' ? it.conta : it.categoria || it.tipo), inteiro: true })).join('');
  app.abrirFolha({
    html: `<div><h2>Fatura de ${mesCurto(mes)}</h2><p class="lbl">${esc(nome)} · fecha ${dataBR(f.fechamento)} · vence ${dataBR(f.vencimento)}</p></div>
      <div class="lista">${linhas || nadaAqui('Nada nesta fatura.')}</div>
      <div class="linha total-folha"><span class="forte">Total</span><span class="num">${moeda(f.total)}</span></div>`,
    acoes: { 'abrir-item': alvo => { app.fecharFolha(); folhaDoItem(app, alvo.dataset.codigo); } }
  });
}

/* ---------------------------------------------------- gasto de um plano */

const quandoVem = it => (it.verba ? 'verba de ' : 'planejado para ') + (it.mesSo || it.verba ? nomeMes(R.mesDe(it._gasto.data)).toLowerCase() : dataBR(it.data));

// Toque num gasto de um plano, em Falta pagar, em Lançamentos ou numa fatura.
function folhaDoGasto(app, it) {
  const p = it._gasto, plano = p._plano, todo = it.parcela ? R.itemDoPlanejado(app.ctx, p) : it;
  if (it.verba) { folhaDaVerba(app, p); return; }
  const detalhe = [plano.solto ? '' : plano.nome, quandoVem(todo), (it.conta || 'conta a escolher') + (Planos.vezes(p) && ', ' + Planos.vezes(p))].filter(Boolean).join(' · ');
  const b = Planos.podeMexer() ? [opcao('editar', 'Editar o gasto'), aberto(app, plano) ? '' : opcao('plano', 'Abrir o plano')] : [];
  if (plano.solto) b.push(opcao('simular', 'Voltar para simulação'));
  app.abrirFolha({
    html: `${cabecaDoItem(app, todo, detalhe)}
      ${it.parcela && !it.inteiro ? `<p class="lbl">Esta é a parcela ${esc(it.parcela)}, de <span class="sem-quebra">${moeda(it._c)}</span>.</p>` : ''}
      ${botao('confirmar', diz(app, it).titulo, 'botao medio')}
      <div class="opcoes-folha">${b.join('')}</div>`,
    acoes: {
      confirmar: () => confirmarGasto(app, todo),
      editar: () => { app.fecharFolha(); app.ir(Planos.rota('gasto', plano.codigo, p.codigo)); },
      plano: () => { app.fecharFolha(); app.ir(Planos.rota('plano', plano.codigo)); },
      simular: () => { app.fecharFolha(); app.salvar(Planos.opsDeSituacao(app, plano, false), 'Voltou para simulação'); }
    }
  });
}

const aberto = (app, plano) => app.rota === 'plano' && (app.partes[0] === plano.codigo || plano.gastos.some(g => g.codigo === app.partes[0]));

// A verba de um plano: quanto sobra, as compras que já abateram e o que dá para fazer com ela.
export function folhaDaVerba(app, p) {
  const plano = p._plano, compras = R.lancadosDoGasto(app.ctx, p).slice().sort((a, b) => (a.data > b.data ? -1 : 1)), mexe = Planos.podeMexer();
  const resta = p._resto < 0 ? `Passou ${moeda(-p._resto)}` : `${p.encerrada ? 'Encerrada, sobraram' : 'Sobram'} ${moeda(p._resto)}`;
  const encerrar = sim => { app.fecharFolha(); salvarComDesfazer(app, [Planos.mudarGasto(p, { encerrada: sim ? 'sim' : '' }, app.grupo())], sim ? 'Verba encerrada' : 'Verba aberta de novo', sim ? 'Verba aberta de novo' : 'Verba encerrada'); };
  app.abrirFolha({
    html: `<div><h2>${esc(p.nome)}</h2><p class="lbl">${esc(plano.solto ? '' : plano.nome + ' · ')}verba de <span class="sem-quebra">${moeda(p._c)}</span></p></div>
      <p class="forte${p._resto < 0 ? ' passa-texto' : ''}">${resta}</p>
      ${p.encerrada || !plano._vale ? '' : botao('lancar', 'Lançar uma compra', 'botao medio')}
      ${compras.length ? `<div class="lista">${compras.map(l => itemLista(app, l, { inteiro: true, sub: esc(dataCurta(l.data) + ' · ' + l.conta) })).join('')}</div>` : '<p class="lbl">Nenhuma compra lançada nela ainda.</p>'}
      ${mexe ? `<div class="opcoes-folha">${opcao('editar', 'Editar a verba')}${p.encerrada ? opcao('abrir', 'Abrir a verba de novo') : p._resto > 0 && plano._vale ? opcao('encerrar', 'Encerrar a verba, sem gastar o resto') : ''}${aberto(app, plano) ? '' : opcao('plano', 'Abrir o plano')}</div>` : ''}`,
    acoes: {
      lancar: () => { app.fecharFolha(); Lancar.novo(app, { plano: p.codigo }); },
      editar: () => { app.fecharFolha(); app.ir(Planos.rota('gasto', plano.codigo, p.codigo)); },
      plano: () => { app.fecharFolha(); app.ir(Planos.rota('plano', plano.codigo)); },
      encerrar: () => encerrar(true),
      abrir: () => encerrar(false)
    }
  });
}

// Num mês que ainda vem, o gasto de todo mês fica na data dele, como nas recorrências. Nos
// outros, confirmar antes da data quer dizer que já aconteceu.
function dataDoGasto(app, it) {
  if (it.todoMes && R.mesDe(it.data) !== R.mesDe(app.hoje)) return it.data;
  return it.mesSo ? app.hoje : R.menor(it.data, app.hoje);
}

function diz(app, it, cartao = it._ehCartao) {
  const entra = it.tipo === 'receita';
  if (it.todoMes && dataDoGasto(app, it) > app.hoje) return entra ? { titulo: 'Confirmar a entrada', quando: 'Quando entra' } : { titulo: 'Confirmar a conta', quando: 'Quando sai' };
  if (entra) return { titulo: 'Confirmar que recebeu', quando: 'Quando entrou' };
  return cartao ? { titulo: 'Confirmar a compra', quando: 'Quando comprou' } : { titulo: 'Confirmar que pagou', quando: 'Quando saiu' };
}

// Confirmar um gasto de um plano: corrige o valor, a data e, no cartão, as parcelas, e cria o
// lançamento de verdade. A conta que tinha ficado para depois é escolhida aqui.
export function confirmarGasto(app, it) {
  const { ctx } = app, p = it._gasto, entra = it.tipo === 'receita', escolhe = !it._conta, umaVez = p.jeito === R.UMA_VEZ;
  if (!Planos.podeLigar()) { app.recado(Planos.SEM_SCRIPT, 5000); return; }
  const cats = ctx.listaCategorias.filter(c => c.ativa && c.tipo === it.tipo).map(c => c.nome);
  let data = dataDoGasto(app, it), conta = it._conta, categoria = it.categoria;
  const linhaDe = (campo, rotulo, valor, opcoes) => `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span data-folha="${campo}-texto">${esc(valor || 'Escolha')}</span></span>
      <select class="sobre" data-folha="${campo}" aria-label="${rotulo}">${opcoesSelect(opcoes, valor, 'Escolha')}</select></label>`;
  app.abrirFolha({
    manter: true,
    html: `<div><h2 data-folha="titulo"></h2>
      <p class="lbl">${esc([p.nome, p._plano.solto ? '' : p._plano.nome, it.conta].filter(Boolean).join(' · '))} · previsto <span class="sem-quebra">${moeda(it._c)}</span></p></div>
      <label class="campo-coluna"><span class="lbl" data-folha="rotulo"></span>
      ${campoValor({ atributos: 'data-folha="valor"', valor: textoDeCentavos(it._c) })}</label>
      <div class="form">
        ${escolhe ? linhaDe('conta', entra ? 'Entrou em' : 'Conta ou cartão', '', listaDeContas(app, (c, ehCartao) => !entra || !ehCartao)) : ''}
        ${categoria ? '' : linhaDe('categoria', 'Categoria', '', cats)}
        <label class="campo"><span class="rot" data-folha="quando"></span>
          <span class="val"><span data-folha="data-texto"></span><span class="ajuda">${esc(quandoVem(it))}</span></span>
          <input class="sobre" type="date" data-folha="data" value="${esc(data)}" aria-label="Data"></label>
        ${umaVez && !entra ? `<label class="campo" data-folha="linha-parcelas"><span class="rot">Parcelas</span><input class="texto num" inputmode="numeric" data-folha="parcelas" value="${p._n}" style="max-width:80px"></label>` : ''}
      </div>
      <p class="lbl" data-folha="dica"></p>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Confirmar</button>`,
    aoMontar: el => {
      const ver = campo => el.querySelector(`[data-folha="${campo}"]`);
      const atualizar = () => {
        const cartao = !!conta && conta.ehCartao, textos = diz(app, it, cartao), parcelas = ver('linha-parcelas'), n = parcelas && cartao ? parseInt(ver('parcelas').value, 10) || 1 : 1;
        const lido = lerNumero(ver('valor').value), valor = lido === null ? it._c : R.cent(lido);
        ver('titulo').textContent = textos.titulo;
        ver('quando').textContent = textos.quando;
        ver('data-texto').textContent = rotuloData(data, app.hoje);
        ver('rotulo').textContent = 'Valor de verdade' + (cartao && umaVez ? ', o total da compra' : '');
        if (parcelas) parcelas.hidden = !cartao;
        ver('dica').hidden = !cartao;
        ver('dica').textContent = !cartao ? '' : (n > 1 ? moeda(Math.floor(valor / n)) + ' cada, a primeira ' : '') + 'na fatura de ' + mesCurto(R.faturaDaData(conta, data));
      };
      ver('data').addEventListener('change', ev => { if (R.ehData(ev.target.value)) { data = ev.target.value; ver('erro').textContent = ''; atualizar(); } });
      if (escolhe) ver('conta').addEventListener('change', ev => { conta = ctx.contas[ev.target.value] || ctx.cartoes[ev.target.value] || null; ver('conta-texto').textContent = conta ? conta.nome : 'Escolha'; ver('erro').textContent = ''; atualizar(); });
      if (ver('categoria')) ver('categoria').addEventListener('change', ev => { categoria = ev.target.value; ver('categoria-texto').textContent = categoria || 'Escolha'; ver('erro').textContent = ''; });
      ['valor', 'parcelas'].forEach(campo => { if (ver(campo)) ver(campo).addEventListener('input', atualizar); });
      atualizar();
      ver('valor').focus();
    },
    acoes: {
      sim: (alvo, ev, el) => {
        const falha = texto => { el.querySelector('[data-folha="erro"]').textContent = texto; };
        const n = lerNumero(el.querySelector('[data-folha="valor"]').value), campoN = el.querySelector('[data-folha="parcelas"]');
        const parcelas = conta && conta.ehCartao && campoN ? parseInt(campoN.value, 10) : 1;
        if (n === null || R.cent(n) <= 0) { falha('Digite o valor, por exemplo 1.200,00.'); return; }
        if (!conta) { falha(entra ? 'Escolha em qual conta entrou.' : 'Escolha a conta ou o cartão.'); return; }
        if (!categoria) { falha('Escolha a categoria.'); return; }
        if (!(parcelas >= 1 && parcelas <= 48)) { falha('As parcelas vão de 1 a 48.'); return; }
        // No de todo mês, cada vez fica no mês dela, senão ele voltaria a ficar pendente.
        if (it.todoMes && R.mesDe(data) !== R.mesDe(it.data)) { falha('Escolha uma data em ' + nomeMes(R.mesDe(it.data)).toLowerCase() + ', que é o mês desta vez.'); return; }
        app.fecharFolha();
        const agora = R.itemPlanejado(app.ctx, it.codigo);
        if (!agora || agora._gasto._lancado) { app.recado(p.nome + ' já foi confirmado.', 5000); return; }
        app.salvar(Planos.opsDeConfirmar(app, agora, { valorCent: R.cent(n), data, parcelas, conta: conta.nome, categoria }), conta.ehCartao ? 'Compra lançada' : 'Confirmado');
      }
    }
  });
}

// O que falta guardar no mês para um plano de juntar: abre a transferência para a reserva já
// preenchida e marcada. Cada um guarda a parte dele, a não ser que só um tenha reserva.
export function guardar(app, codigo) {
  const { ctx } = app, plano = Planos.acharPlano(ctx, codigo), mes = R.mesDe(app.hoje);
  if (!plano) { app.recado('Esse plano não está mais na planilha.'); return; }
  const donos = R.PESSOAS.filter(q => ctx.listaContas.some(c => c.ativa && c.ehReserva && c.dono === q));
  if (!donos.length) { app.recado('Falta uma conta do tipo Reserva para guardar. Crie em Mais, Contas e cartões.', 6000); return; }
  const dono = [plano.deQuem, app.pessoa, donos[0]].find(q => donos.includes(q));
  const falta = q => (R.juntarNoMes(ctx, mes, q).find(x => x.plano === plano) || { v: 0 }).v;
  Lancar.novo(app, {
    tipo: 'transferência', dono, destino: ctx.listaContas.find(c => c.ativa && c.ehReserva && c.dono === dono).nome, plano: codigo,
    valorCent: (donos.length > 1 && falta(dono)) || falta()
  });
}
