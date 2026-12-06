// Tela da categoria: o total do mês com a média, o orçamento de cada dono
// (dos dois, o seu e o da outra pessoa) e o detalhe por nome.
// Ligar, mudar e desligar valem a partir do mês na tela, se ele é o atual ou
// um futuro. Num mês passado a tela só mostra: o passado fica como estava.

import { R, esc, moeda, mesCurto, lerNumero } from '../formato.js';
import { topoVolta, linhaMesVisao, textoDaMedia, nomeDoOrcamento, barraOrcamento, barraDupla } from './comum.js';
import * as Dados from '../dados.js';

function nomeDaRota(app) { return app.partes[0] || ''; }

// Dá para mexer nos orçamentos deste mês? Só no atual e nos futuros, e só
// quando o script da planilha já tem a aba de orçamentos.
function podeMexer(app) {
  return app.mes >= app.hoje.slice(0, 7) && Dados.scriptConhece('orcamentos');
}

function cartaoTotal(app, nome, c) {
  const ctx = app.ctx;
  const medias = R.mediasDoMes(ctx, app.mes, app.visaoRegras);
  let media = '';
  if (medias) media = `<p class="lbl">${esc(textoDaMedia(c.total, medias[nome] || 0))}</p>`;
  else if (app.mes <= app.hoje.slice(0, 7) && R.mesDaPrimeiraMedia(ctx) && app.mes < R.mesDaPrimeiraMedia(ctx)) {
    media = `<p class="lbl">A comparação com a média aparece a partir de ${esc(mesCurto(R.mesDaPrimeiraMedia(ctx)))}, com três meses completos de lançamentos.</p>`;
  }
  const partes = [];
  if (c.efetivado) partes.push(moeda(c.efetivado) + ' efetivado');
  if (c.previsto) partes.push(moeda(c.previsto) + ' previsto');
  return `<section class="cartao justo" aria-label="Total da categoria">
    <p class="lbl">Total no mês${app.quemVe ? ', a sua parte' : ''}</p>
    <p class="num total-grande">${moeda(c.total)}</p>
    ${partes.length === 2 ? `<p class="lbl">${esc(partes.join(' e '))}</p>` : ''}
    ${media}
  </section>`;
}

// O que ficou fora de um orçamento: os gastos da categoria que são de outro dono.
function ficamFora(app, nome, dono) {
  const porDono = R.gastosPorDono(app.ctx, app.mes)[nome] || {};
  const partes = R.DONOS_ORCAMENTO.filter(d => d !== dono && porDono[d] && porDono[d].total)
    .map(d => moeda(porDono[d].total) + ' ' + R.rotuloDoDono(d));
  return partes.length ? `<p class="lbl">Ficam fora ${esc(partes.join(' e '))}.</p>` : '';
}

function cartaoLigado(app, nome, s, mexe) {
  const titulo = nomeDoOrcamento(app, s.dono, true);
  const periodo = !s.ate ? 'desde ' + mesCurto(s.desde) : s.ate === s.desde ? 'só em ' + mesCurto(s.desde) : 'de ' + mesCurto(s.desde) + ' a ' + mesCurto(s.ate);
  const classe = s.nivel === 'passou' ? 'passa-texto' : s.nivel === 'perto' ? 'perto-texto' : '';
  const resta = s.nivel === 'passou'
    ? `<p>Passou <strong class="num">${moeda(s.passou)}</strong> do limite.</p>`
    : `<p>Faltam <strong class="num">${moeda(s.falta)}</strong> para o limite.</p>`;
  return `<section class="cartao" aria-label="${esc(titulo)}">
    <div><h2>${esc(titulo)}</h2><p class="lbl">${esc(periodo)}</p></div>
    <p class="num orc-valor">${moeda(s.total)} <span>de ${moeda(s.limite)}</span></p>
    ${barraOrcamento(s)}
    <div class="linha"><p class="lbl ${classe}">${s.pct}%, efetivado mais previsto</p><p class="lbl">aviso em ${R.AVISO_ORCAMENTO}%</p></div>
    ${resta}
    ${ficamFora(app, nome, s.dono)}
    ${mexe ? `<div class="botoes"><button class="botao-borda" data-acao="mudar-limite" data-dono="${esc(s.dono)}">Mudar limite</button><button class="botao-borda" data-acao="desligar" data-dono="${esc(s.dono)}">Desligar</button></div>` : ''}
  </section>`;
}

function cartaoOrcamentos(app, nome) {
  const ctx = app.ctx;
  const donos = ['Casal', app.pessoa, app.outra];
  const mexe = podeMexer(app);
  const ligados = [], desligados = [];
  donos.forEach(d => {
    const o = R.orcamentoNoMes(ctx, nome, d, app.mes);
    if (o) ligados.push(R.situacaoDoOrcamento(ctx, o, app.mes)); else desligados.push(d);
  });
  let h = ligados.map(s => cartaoLigado(app, nome, s, mexe)).join('');
  const passado = app.mes < app.hoje.slice(0, 7);
  if (passado) {
    if (!ligados.length) h += `<section class="cartao" aria-label="Orçamentos"><h2>Orçamentos</h2><p class="vazio">Nenhum orçamento valia em ${esc(mesCurto(app.mes))}.</p></section>`;
    return h + '<p class="lbl" style="padding:0 4px">Mês passado: os orçamentos ficam como estavam. Para mudar, use o mês atual ou um dos próximos.</p>';
  }
  if (desligados.length) {
    const semScript = !Dados.scriptConhece('orcamentos');
    const linhas = desligados.map(d => `<div class="linha orc-desligado">
        <div><p style="font-weight:500">${esc(nomeDoOrcamento(app, d, true))}</p><p class="lbl">desligado</p></div>
        ${mexe ? `<button class="botao-borda pilula" data-acao="ligar" data-dono="${esc(d)}">Ligar</button>` : ''}</div>`).join('');
    let nota = '';
    if (semScript) nota = '<p class="explica">Os orçamentos chegam com a versão nova do script da planilha. Enquanto ela não for publicada, não dá para ligar.</p>';
    else if (!ligados.length) nota = `<p class="explica">Cada gasto entra no orçamento de quem ele é, pelo valor inteiro, não importa quem pagou. O aviso vem em ${R.AVISO_ORCAMENTO}% e quando passa.</p>`;
    h += `<section class="cartao" aria-label="${ligados.length ? 'Outros orçamentos' : 'Orçamentos'}" style="gap:8px">
      <h2>${ligados.length ? 'Outros orçamentos' : 'Orçamentos'}</h2>${nota}${linhas}</section>`;
  }
  return h;
}

function cartaoPorNome(app, c) {
  const nomes = (c.nomes || []).filter(n => n.total);
  if (!nomes.length) return `<section class="cartao"><h2>Por nome</h2><p class="vazio">Nenhum gasto nesta categoria no mês.</p></section>`;
  const maximo = Math.max(1, ...nomes.map(n => n.total));
  return `<section class="cartao" aria-label="Por nome" style="gap:4px"><h2 style="padding-bottom:4px">Por nome</h2>
    ${nomes.map(n => `<button class="cat" data-acao="nome" data-nome="${esc(n.nome)}"><span>${esc(n.nome)}</span>${barraDupla(n.efetivado, n.previsto, maximo)}<span class="num" style="text-align:right">${moeda(n.total)}</span></button>`).join('')}
  </section>`;
}

export function render(app) {
  const ctx = app.ctx, nome = nomeDaRota(app);
  const cat = ctx.categorias[nome];
  if (!cat) return `<div class="tela sem-barra">${topoVolta('Categoria')}<p class="vazio">Essa categoria não existe mais na planilha.</p></div>`;
  const r = R.resumoDoMes(ctx, app.mes, app.visaoRegras);
  const c = r.categorias.find(x => x.nome === nome) || { nome, efetivado: 0, previsto: 0, total: 0, nomes: [] };
  return `<div class="tela sem-barra">
    ${topoVolta(nome)}
    ${linhaMesVisao(app)}
    ${app.linhaSituacao()}
    ${cartaoTotal(app, nome, c)}
    ${cat.tipo === 'despesa' ? cartaoOrcamentos(app, nome) : ''}
    ${cartaoPorNome(app, c)}
  </div>`;
}

/* ------------------------------------------------- ligar, mudar, desligar */

// Linhas de orçamento desta categoria e deste dono, na ordem dos meses.
function linhasDoDono(app, nome, dono) {
  return app.ctx.orcamentos.filter(o => o.categoria === nome && o.dono === dono).sort((a, b) => (a.desde < b.desde ? -1 : 1));
}

function dadosDaLinha(o) { return Dados.linhaDoServidor('orcamentos', o.codigo) || o._bruta; }

// Folha para digitar o limite, ao ligar ou ao mudar.
function folhaLimite(app, nome, dono, atual) {
  const inicio = app.mes;
  const referencia = R.mediaDoDono(app.ctx, inicio, nome, dono);
  const quem = dono === 'Casal' ? 'que são dos dois' : 'que são só ' + R.rotuloDoDono(dono);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>${atual ? 'Mudar o limite do ' + esc(nomeDoOrcamento(app, dono)) : 'Ligar o ' + esc(nomeDoOrcamento(app, dono))}</h2>
        <p class="lbl">${esc(nome)} · vale a partir de ${esc(mesCurto(inicio))}</p></div>
      <label class="campo-coluna" style="padding:0"><span class="lbl">Limite por mês</span>
        <input class="entrada num" inputmode="decimal" data-folha="limite" placeholder="0,00" value="${atual ? esc((atual._limite / 100).toFixed(2).replace('.', ',')) : ''}"></label>
      ${referencia !== null ? `<p class="lbl">Nos 3 meses anteriores, a média desses gastos foi ${esc(moeda(referencia))} por mês.</p>` : ''}
      <p class="explica">${atual ? `Antes de ${esc(mesCurto(inicio))} fica o limite de ${esc(moeda(atual._limite))}, como estava.` : `Entram os gastos de ${esc(nome)} ${esc(quem)}, pelo valor inteiro, não importa quem pagou. O aviso vem em ${R.AVISO_ORCAMENTO}% e quando passa.`}</p>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">${atual ? 'Salvar' : 'Ligar'}</button>`,
    aoMontar: el => el.querySelector('[data-folha="limite"]').focus(),
    acoes: {
      sim: (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="limite"]').value);
        if (n === null || R.cent(n) <= 0) { el.querySelector('[data-folha="erro"]').textContent = 'Digite o limite do mês, por exemplo 1.500,00.'; return; }
        app.fecharFolha();
        const ops = atual ? opsMudar(app, nome, dono, atual, n) : opsLigar(app, nome, dono, n);
        if (!ops.length) { app.recado('O limite já era esse.'); return; }
        app.salvar(ops, atual ? 'Limite mudado' : 'Orçamento ligado');
      }
    }
  });
}

// Ligar: uma linha nova a partir do mês na tela. Se já existe uma mudança
// marcada para um mês mais à frente, a linha nova vai até a véspera dela.
function opsLigar(app, nome, dono, limite) {
  const g = app.grupo(), inicio = app.mes;
  const depois = linhasDoDono(app, nome, dono).find(o => o.desde > inicio);
  return [Dados.op.inserir('orcamentos', {
    codigo: R.novoCodigo('O'), categoria: nome, dono, limite, desde: inicio, ate: depois ? R.somaMesesAoMes(depois.desde, -1) : ''
  }, g)];
}

// Mudar o limite: como nas recorrências, a linha antiga termina na véspera e
// uma nova começa no mês na tela. Se a linha começou neste mesmo mês, só muda.
function opsMudar(app, nome, dono, atual, limite) {
  const g = app.grupo(), inicio = app.mes;
  if (R.cent(limite) === atual._limite) return [];
  const base = dadosDaLinha(atual);
  if (atual.desde === inicio) return [Dados.op.alterar('orcamentos', atual.codigo, Object.assign({}, base, { limite }), g)];
  return [
    Dados.op.alterar('orcamentos', atual.codigo, Object.assign({}, base, { ate: R.somaMesesAoMes(inicio, -1) }), g),
    Dados.op.inserir('orcamentos', { codigo: R.novoCodigo('O'), categoria: nome, dono, limite, desde: inicio, ate: atual.ate }, g)
  ];
}

// Desligar: do mês na tela em diante, sem orçamento. A linha que vale termina
// na véspera (ou sai, se começou neste mês), e as marcadas para depois saem.
function opsDesligar(app, nome, dono) {
  const g = app.grupo(), inicio = app.mes, ops = [];
  linhasDoDono(app, nome, dono).forEach(o => {
    if (o.desde >= inicio) ops.push(Dados.op.apagar('orcamentos', o.codigo, g));
    else if (o._ate >= inicio) ops.push(Dados.op.alterar('orcamentos', o.codigo, Object.assign({}, dadosDaLinha(o), { ate: R.somaMesesAoMes(inicio, -1) }), g));
  });
  return ops;
}

export const acoes = {
  nome(app, alvo) {
    app.filtros = { categoria: nomeDaRota(app), nome: alvo.dataset.nome };
    app.ir('lancamentos');
  },
  ligar(app, alvo) {
    if (!podeMexer(app)) return;
    folhaLimite(app, nomeDaRota(app), alvo.dataset.dono, null);
  },
  'mudar-limite'(app, alvo) {
    if (!podeMexer(app)) return;
    const nome = nomeDaRota(app), atual = R.orcamentoNoMes(app.ctx, nome, alvo.dataset.dono, app.mes);
    if (atual) folhaLimite(app, nome, alvo.dataset.dono, atual);
  },
  desligar(app, alvo) {
    if (!podeMexer(app)) return;
    const nome = nomeDaRota(app), dono = alvo.dataset.dono;
    app.abrirFolha({
      html: `<h2>Desligar o ${esc(nomeDoOrcamento(app, dono))}?</h2>
        <p class="explica">A partir de ${esc(mesCurto(app.mes))}, ${esc(nome)} fica sem esse limite. Os meses anteriores continuam como estavam.</p>
        <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Desligar</button></div>`,
      acoes: {
        sim: () => {
          app.fecharFolha();
          app.salvar(opsDesligar(app, nome, dono), 'Orçamento desligado');
        }
      }
    });
  }
};
