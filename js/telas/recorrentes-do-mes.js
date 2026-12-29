// Recorrências do mês: quantas já foram confirmadas, as que faltam, com o botão ali
// mesmo, as que já foram e as que entram sozinhas.

import { R, esc, moeda, ICONE, dataCurta, dataBR, maiuscula, rotuloDeQuem } from '../formato.js';
import { topoVolta, linhaMesVisao, nadaAqui, notaAntesDoPonto, naoVem, textoNaoVem } from './comum.js';
import { recorrentesDoMes, mesesSemConfirmar, chaveDoDobro, opsDeTirar } from '../recorrentes.js';
import { vezDoItem } from '../repeticao.js';
import * as Acoes from '../acoes.js';
import * as Dados from '../dados.js';

const soNome = mes => R.nomeDoMes(mes).split(' de ')[0];
const vezes = n => (n === 1 ? '1 vez' : n + ' vezes');

/* ------------------------------------------------------------ as linhas */

const comSinal = it => `<span class="num${it.tipo === 'receita' ? ' entrou' : ''}">${it.tipo === 'receita' ? '+ ' : '\u2212 '}${moeda(it._c)}</span>`;
// De quem é vem antes da conta: é o que separa duas de mesmo nome.
const deQuemEOnde = it => esc(rotuloDeQuem(it) + ' · ' + it.conta);
const folhinha = (it, classe = '') => `<span class="dia${classe}"><small>dia</small><strong>${+it.data.slice(8)}</strong></span>`;

function nome(app, it) {
  const v = vezDoItem(app.ctx, it);
  return `<span class="nome">${esc(it.nome)}${v ? `<span class="tag" aria-label="${v.n} de ${v.total} vezes">${v.n}/${v.total}</span>` : ''}${it.estimado ? '<span class="tag">estimado</span>' : ''}</span>`;
}

// O que falta: o dia, o prazo e o botão. A entrada de um mês que ainda vem dá para confirmar
// antes, como no Início, e aí o botão pergunta quando e quanto.
function linhaFalta(app, it) {
  const passou = it.data < app.hoje, recebe = it.tipo === 'receita', botao = app.mes > app.hoje.slice(0, 7) ? 'Confirmar' : recebe ? 'Recebi' : 'Paguei';
  const prazo = passou ? (recebe ? 'era para ' : 'venceu ') + dataCurta(it.data) : R.difDias(app.hoje, it.data) <= 3 ? (recebe ? 'recebe ' : 'vence ') + R.quando(app.hoje, it.data) : '';
  return `<div class="falta"><button class="meio" data-acao="abrir-item" data-codigo="${esc(it.codigo)}">${folhinha(it, passou ? ' atrasado' : '')}
      <span class="texto">${nome(app, it)}<span class="lbl quanto">${comSinal(it)}${prazo ? `<span class="perto-texto">${esc(prazo)}</span>` : ''}</span><span class="lbl">${deQuemEOnde(it)}</span></span></button>
    <button class="botao-borda pilula" data-acao="confirmar" data-codigo="${esc(it.codigo)}" aria-label="${esc(botao + ': ' + it.nome)}">${botao}</button></div>`;
}

// O que já aconteceu tem o conferido no lugar do dia; o que ainda vem, o dia.
function linhaCerta(app, it) {
  const ja = it.situacao !== 'previsto' && R.statusDoItem(it, app.hoje) !== 'previsto';
  return `<div class="falta certa"><button class="meio" data-acao="abrir-item" data-codigo="${esc(it.codigo)}">${ja ? `<span class="dia">${ICONE.conferido}</span>` : folhinha(it)}
      <span class="texto">${nome(app, it)}<span class="lbl">${ja ? dataCurta(it.data) + ' · ' : ''}${deQuemEOnde(it)}</span></span><span class="valor">${naoVem(it) ? `<span class="lbl">${textoNaoVem(app, it)}</span>` : comSinal(it)}</span></button></div>`;
}

function parte(titulo, linhas) {
  return linhas.length ? `<section class="cartao" aria-label="${esc(titulo)}"><div class="titulo-lado"><h2>${esc(titulo)}</h2><p class="num">${linhas.length}</p></div><div class="faltas">${linhas.join('')}</div></section>` : '';
}

/* ----------------------------------------------------- o alto e os avisos */

function placar(app, r) {
  const futuro = app.mes > app.hoje.slice(0, 7), lista = futuro ? r.falta.concat(r.feitas, r.sozinhas) : r.falta;
  if (!(futuro ? lista.length : r.total)) return '';
  const soma = tipo => lista.filter(it => it.tipo === tipo).reduce((s, it) => s + it._c, 0), sai = soma('despesa'), entra = soma('receita');
  const quanto = [sai ? 'pagar ' + moeda(sai) : '', entra ? 'receber ' + moeda(entra) : ''].filter(Boolean).join(' e ');
  const sub = futuro ? (quanto ? 'Para ' + quanto : '') : !r.falta.length ? 'Nada esperando confirmação' : quanto ? 'Falta ' + quanto : '';
  return `<div class="resumo"><p class="rotulo">${futuro ? 'Previstas' : 'Confirmadas'} em ${esc(soNome(app.mes))}</p>
    <p class="numero medio">${futuro ? lista.length : r.feitas.length + ' de ' + r.total}</p>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</div>`;
}

const linhaAviso = (texto, alvo) => `<button class="aviso" ${alvo}>${ICONE.alerta}<span>${esc(texto)}</span><span class="chevron">${ICONE.chevron}</span></button>`;

// As que aparecem em dobro, menos as que alguém já disse neste celular que estão certas.
export function avisosDeDobro(app, r = recorrentesDoMes(app.ctx, app.mes, app.quemVe)) {
  return r.dobros.filter(g => !Dados.preferencia(chaveDoDobro(app.ctx, g)))
    .map(g => linhaAviso(`${g[0].nome} aparece ${vezes(g.length)} em ${soNome(app.mes)}`, `data-acao="dobro" data-codigo="${esc(g[0].codigo)}"`));
}

// No mês atual, os que já passaram e ficaram com alguma para trás. Passando de três, o
// último aviso junta os mais antigos.
const MESES_A_VISTA = 3;
function mesesParaTras(app) {
  if (app.mes !== app.hoje.slice(0, 7)) return [];
  const meses = mesesSemConfirmar(app.ctx, app.quemVe), juntos = meses.length > MESES_A_VISTA ? meses.slice(MESES_A_VISTA - 1) : [];
  const linhas = meses.slice(0, meses.length - juntos.length).map(m => linhaAviso(`${maiuscula(soNome(m.mes))} ainda tem ${m.quantas} sem confirmar`, `data-acao="ver-mes" data-mes="${m.mes}"`));
  if (juntos.length) linhas.push(linhaAviso(`Outros ${juntos.length} meses também têm, desde ${R.mesCurto(juntos[juntos.length - 1].mes)}`, `data-acao="ver-mes" data-mes="${juntos[0].mes}"`));
  return linhas;
}

/* ---------------------------------------------------------------- a tela */

export function render(app) {
  const r = recorrentesDoMes(app.ctx, app.mes, app.quemVe), futuro = app.mes > app.hoje.slice(0, 7), avisos = avisosDeDobro(app, r).concat(mesesParaTras(app));
  return `<div class="tela sem-barra rec-mes">${topoVolta('Recorrências', 'mais', '<button class="botao-texto" data-acao="ir" data-rota="recorrencias/todas">Ver todas</button>')}
    ${linhaMesVisao(app)}${placar(app, r)}
    <div class="papel">${app.linhaSituacao()}${notaAntesDoPonto(app)}
      ${avisos.length ? `<section class="avisos" aria-label="Avisos">${avisos.join('')}</section>` : ''}
      ${r.total || r.sozinhas.length ? '' : nadaAqui('Nenhuma recorrência em ' + soNome(app.mes) + '.')}
      ${parte(futuro ? 'Vão pedir confirmação' : 'Falta confirmar', r.falta.map(it => (futuro && it.tipo !== 'receita' ? linhaCerta(app, it) : linhaFalta(app, it))))}
      ${parte('Confirmadas', r.feitas.map(it => linhaCerta(app, it)))}
      ${parte('Entram sozinhas', r.sozinhas.map(it => linhaCerta(app, it)))}
    </div></div>`;
}

// "6 de 9 confirmadas", para as linhas do Início e de Mais que trazem até aqui.
export function quantasConfirmadas(app, mes, quem) {
  const r = recorrentesDoMes(app.ctx, mes, quem);
  return r.total ? r.feitas.length + ' de ' + r.total + (r.total === 1 ? ' confirmada' : ' confirmadas') : '';
}

/* ------------------------------------------------------------- em dobro */

// As de mesmo nome uma embaixo da outra, para ver em que são diferentes e tirar a que sobra.
function folhaDoDobro(app, codigo) {
  const g = recorrentesDoMes(app.ctx, app.mes, null).dobros.find(x => x.some(it => it.codigo === codigo));
  if (!g) return;
  const mes = soNome(app.mes), recebe = g[0].tipo === 'receita', n = g.length === 2 ? 'duas' : g.length;
  const desde = it => {
    const rec = app.ctx.recsPorCodigo[it.recorrencia], inicio = rec && rec.inicio;
    return !inicio ? '' : ', desde ' + (inicio.slice(0, 4) === app.hoje.slice(0, 4) ? dataCurta(inicio) : dataBR(inicio));
  };
  const estado = it => (it._ehCartao || it.auto ? 'entra sozinha' : it.situacao === 'previsto' ? 'falta confirmar' : 'confirmada');
  app.abrirFolha({
    html: `<div><h2>${esc(g[0].nome)} aparece ${vezes(g.length)}</h2><p class="lbl">em ${esc(mes)}, somando ${moeda(g.reduce((s, it) => s + it._c, 0))}</p></div>
      <div class="faltas dobro">${g.map(it => `<div class="falta">${folhinha(it)}
        <span class="texto"><span class="nome">${esc(rotuloDeQuem(it))}</span><span class="lbl">${moeda(it._c)} · ${estado(it)}</span><span class="lbl">${esc(it.conta + desde(it))}</span></span>
        <button class="botao-borda pilula" data-acao="tirar" data-codigo="${esc(it.codigo)}" aria-label="${esc('Tirar a de ' + rotuloDeQuem(it) + ', dia ' + +it.data.slice(8))}">Tirar esta</button></div>`).join('')}</div>
      <p class="lbl">Tirar apaga a de ${esc(mes)} e as próximas. Os meses de antes ficam como estão.</p>
      <button class="botao-borda" data-acao="certo">São ${n} ${recebe ? 'entradas' : 'contas'} mesmo</button>`,
    acoes: {
      certo: () => { Dados.guardarPreferencia(chaveDoDobro(app.ctx, g), '1'); app.fecharFolha(); app.render(false); },
      tirar: alvo => {
        const it = Acoes.itemPorCodigo(app, alvo.dataset.codigo);
        app.fecharFolha();
        // O item pode ter saído ou mudado enquanto a folha estava aberta.
        if (!it) { app.render(false); return; }
        Acoes.salvarComDesfazer(app, opsDeTirar(app.ctx, it, app.grupo()), it.nome + ' do dia ' + +it.data.slice(8) + ' saiu', 'Voltou');
      }
    }
  });
}

export const acoes = {
  confirmar(app, alvo) { Acoes.confirmarNoToque(app, alvo.dataset.codigo); },
  dobro(app, alvo) { folhaDoDobro(app, alvo.dataset.codigo); }
};
