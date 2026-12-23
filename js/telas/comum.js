// Pedaços de tela usados em mais de um lugar.

import { R, esc, moeda, ICONE, nomeMes, mesCurto, rotuloDeQuem, dataCurta, dataBR } from '../formato.js';

export function seletorVisao(app, mini = false) {
  return `<div class="seg${mini ? ' mini' : ''}" role="group" aria-label="Visão">
    <button data-acao="visao" data-valor="casal" aria-pressed="${app.visao === 'casal'}">Casal</button>
    <button data-acao="visao" data-valor="eu" aria-pressed="${app.visao === 'eu'}">Eu</button>
  </div>`;
}

// Casal ou Eu e os meses na mesma linha, para o cabeçalho ficar baixo.
export function linhaMesVisao(app) {
  return `<div class="mes-visao">${navegacaoMes(app, true)}${seletorVisao(app, true)}</div>`;
}

// Título da tela com Casal ou Eu do lado.
export function tituloComVisao(app, titulo) {
  return `<div class="titulo-visao"><h1>${esc(titulo)}</h1>${seletorVisao(app, true)}</div>`;
}

// No cabeçalho baixo, o mês vai sem o "de" ("Dezembro 2026") para caber inteiro.
export function navegacaoMes(app, compacto = false) {
  const nome = compacto ? nomeMes(app.mes).replace(' de ', ' ') : nomeMes(app.mes);
  return `<div class="mes-nav">
    <button class="icone-botao" data-acao="mes" data-delta="-1" aria-label="Mês anterior">${ICONE.voltar}</button>
    <p>${esc(nome)}</p>
    <button class="icone-botao" data-acao="mes" data-delta="1" aria-label="Próximo mês">${ICONE.avancar}</button>
  </div>`;
}

// Mês inteiro antes do ponto de partida: os números ficaram no Balance, e o app
// só tem as parcelas antigas lançadas no começo.
export function notaAntesDoPonto(app) {
  const ponto = app.ctx.config.ponto;
  if (!ponto || app.mes >= ponto.slice(0, 7)) return '';
  return `<p class="nota-ponto">O app começa em ${esc(dataBR(ponto))}, no ponto de partida. Antes disso, só aparecem as parcelas de compras antigas, e o resto ficou no Balance.</p>`;
}

// Linha da média: "média dos 3 meses anteriores R$ 2.050,00, -8%".
export function textoDaMedia(atual, media) {
  if (!media) return 'sem gasto nos 3 meses anteriores';
  const dif = R.diferencaDaMedia(atual, media);
  return 'média dos 3 meses anteriores ' + moeda(media) + (dif === null ? '' : ', ' + (dif > 0 ? '+' : '') + dif + '%');
}

// Barra de efetivado e previsto, medida contra o maior valor da lista.
export function barraDupla(ef, pr, maximo) {
  const total = Math.max(maximo, 1);
  const pe = Math.max(0, ef) / total * 100, pp = Math.max(0, pr) / total * 100;
  return `<span class="barra-dupla"><span class="ef" style="width:${pe.toFixed(1)}%"></span><span class="pr" style="width:${pp.toFixed(1)}%"></span></span>`;
}

// Nome do orçamento para quem está com o celular: "dos dois", "seu" ou o da outra pessoa.
export function nomeDoOrcamento(app, dono, maiuscula = false) {
  const t = dono === 'Casal' ? 'orçamento dos dois' : dono === app.pessoa ? 'seu orçamento' : 'orçamento ' + R.rotuloDoDono(dono);
  return maiuscula ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

// Barra do orçamento, no mesmo desenho da barra do Resumo: efetivado, previsto
// e livre, e o que passa do limite em vermelho, depois de um traço onde ele acaba.
// Um traço fino marca os 80%, onde começa o aviso.
export function barraOrcamento(s) {
  const ef = Math.max(0, s.efetivado), pr = Math.max(0, s.previsto);
  const escala = Math.max(ef + pr, s.limite, 1);
  const pct = v => (v / escala * 100).toFixed(2) + '%';
  const passa = ef + pr > s.limite;
  const rotulo = moeda(s.total) + ' de ' + moeda(s.limite) + ', ' + s.pct + '%';
  return `<span class="orc-barra" role="img" aria-label="${esc(rotulo)}">
      <span class="barra-mes"><span class="ef" style="width:${pct(ef)}"></span><span class="pr" style="width:${pct(pr)}"></span>
        ${passa ? `<span class="passa" style="left:${pct(s.limite)}"></span><span class="marca" style="left:${pct(s.limite)}"></span>` : ''}</span>
      <span class="traco" style="left:${pct(s.limite * R.AVISO_ORCAMENTO / 100)}"></span>
    </span>`;
}

export function topoVolta(titulo, padrao = 'inicio', direita = '') {
  return `<div class="topo-volta">
    <button class="icone-botao" data-acao="voltar" data-padrao="${padrao}" aria-label="Voltar">${ICONE.voltar}</button>
    <h1>${esc(titulo)}</h1><span class="espaco"></span>${direita}
  </div>`;
}

export function topoFechar(titulo) {
  return `<div class="topo-volta">
    <button class="icone-botao" data-acao="fechar" aria-label="Fechar">${ICONE.fechar}</button>
    <h1>${esc(titulo)}</h1><span class="espaco"></span><span style="width:44px"></span>
  </div>`;
}

// Quanto aparece para o item: na visão individual, a parte da pessoa.
export function valorNaVisao(app, it) {
  if ((it.tipo === 'despesa' || it.tipo === 'receita') && app.quemVe) return app.quemVe === 'Eduardo' ? it._e : it._g;
  return it._c !== undefined ? it._c : R.cent(it.valor);
}

export function descricao(it) {
  if (it.motivos) return esc(it.motivos[0]);
  if (it.tipo === 'transferência' || it.tipo === 'acerto') return esc((it.conta || '?') + ' para ' + (it.destino || '?'));
  if (it.tipo === 'pagamento de fatura') return esc('Fatura de ' + (R.ehMes(it.fatura) ? mesCurto(it.fatura) : '?') + ' · ' + it.conta);
  if (it.tipo === 'ajuste') return esc('Ajuste · ' + it.conta + (it._ehCartao && R.ehMes(it.fatura) ? ', fatura de ' + mesCurto(it.fatura) : ''));
  return esc((it.categoria || 'Sem categoria') + ' · ' + (it.conta || 'sem conta'));
}

export function tagsDoItem(it, hoje) {
  let t = '';
  if (it.motivos) t += '<span class="tag erro">problema</span>';
  if (it.parcela) t += `<span class="tag">${esc(it.parcela)}</span>`;
  if (it.recorrencia) t += '<span class="tag">recorrência</span>';
  if (it.planejado) t += '<span class="tag">planejado</span>';
  if (it.tipo === 'despesa' && R.cent(it.valor) < 0) t += '<span class="tag verde">estorno</span>';
  if (it.estimado) t += '<span class="tag">estimado</span>';
  if ((!it._ehCartao || it.planejado) && it.situacao === 'previsto' && it.data < hoje) t += '<span class="tag alerta">atrasado</span>';
  if (it._pendente || (it._bruta && it._bruta._pendente)) t += '<span class="tag alerta">não salvo</span>';
  return t;
}

export function itemLista(app, it, opcoes = {}) {
  const status = it.motivos ? 'efetivado' : R.statusDoItem(it, app.hoje);
  const valor = valorNaVisao(app, it);
  const sub = opcoes.sub !== undefined ? opcoes.sub : descricao(it);
  const direita = opcoes.direita !== undefined ? opcoes.direita : esc(it.motivos ? '' : rotuloDeQuem(it));
  return `<button class="item${status === 'previsto' ? ' previsto' : ''}" data-acao="abrir-item" data-codigo="${esc(it.codigo)}">
    <span class="meio"><span class="nome">${esc(it.nome || '(sem nome)')}${tagsDoItem(it, app.hoje)}</span><span class="lbl">${sub}</span></span>
    <span class="fim"><span class="num valor forte">${moeda(valor)}</span><span class="lbl">${direita}</span></span>
  </button>`;
}

export function opcoesSelect(lista, atual, vazio) {
  let h = vazio ? `<option value="">${esc(vazio)}</option>` : '';
  let grupo = '';
  lista.forEach(o => {
    const v = typeof o === 'string' ? o : o.valor, t = typeof o === 'string' ? o : o.texto;
    const g = (typeof o === 'object' && o.grupo) || '';
    if (g !== grupo) { h += (grupo ? '</optgroup>' : '') + (g ? `<optgroup label="${esc(g)}">` : ''); grupo = g; }
    h += `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(t)}</option>`;
  });
  return h + (grupo ? '</optgroup>' : '');
}

// O que a conta é, em uma palavra: conta, cartão ou VR.
export function tipoDaConta(c) { return c.ehCartao ? 'cartão' : c.ehVR ? 'VR' : c.ehReserva ? 'reserva' : 'conta'; }
export function doDono(dono) { return dono === 'Geovana' ? 'da Geovana' : 'do ' + dono; }
const nomeDiz = (c, palavra) => c.nome.toLowerCase().split(/\s+/).includes(palavra.toLowerCase());
// Só o que o nome ainda não diz: "conta do Eduardo", "da Geovana", ou nada.
export function complementoDaConta(c) {
  if (!c) return '';
  return [nomeDiz(c, tipoDaConta(c)) ? '' : tipoDaConta(c), nomeDiz(c, c.dono) ? '' : doDono(c.dono)].filter(Boolean).join(' ');
}
function nomeComTipo(c) { return nomeDiz(c, tipoDaConta(c)) ? c.nome : c.nome + ' · ' + tipoDaConta(c); }

// Contas e cartões para escolher, as da pessoa primeiro. A reserva só aparece
// onde ela serve, que é nas transferências ("comReserva").
export function listaDeContas(app, filtro, comReserva = false) {
  const ctx = app.ctx;
  const todas = ctx.listaContas.map(c => ({ c, cartao: false })).concat(ctx.listaCartoes.map(c => ({ c, cartao: true })));
  return todas.filter(x => (x.c.ativa !== false && x.c.ativo !== false) && (comReserva || !x.c.ehReserva) && (!filtro || filtro(x.c, x.cartao)))
    .sort((a, b) => (a.c.dono === app.pessoa ? 0 : 1) - (b.c.dono === app.pessoa ? 0 : 1) || (a.cartao - b.cartao))
    .map(x => ({ valor: x.c.nome, texto: nomeComTipo(x.c), grupo: x.c.dono === app.pessoa ? x.c.dono + ' (você)' : x.c.dono }));
}

export function falhaSeVazio(lista, texto) {
  return lista.length ? lista : `<p class="vazio">${esc(texto)}</p>`;
}

// VR em barra: o 100% é o último crédito, a parte cheia é o que já foi usado.
// "acao" diz o que o toque faz (abrir a conta ou ir para a tela Contas).
// Tabela de saldos: com número de seis dígitos ou mais, o nome sobe sozinho
// para a linha de cima e os números ficam embaixo dele, sem encostar.
export function classeTabela(valores) {
  const longo = valores.some(v => moeda(v).length >= 13);
  return 'tabela-contas' + (longo ? ' empilhada' : '');
}

export function barraVR(app, conta, acao) {
  const u = R.usoVR(app.ctx, conta.nome);
  const renova = u.proximo ? 'renova em ' + dataCurta(u.proximo.data) : 'VR';
  return `<button class="vr-uso" ${acao}>
    <div class="linha"><div><p style="font-weight:600">${esc(conta.nome)}</p><p class="lbl">${esc([complementoDaConta(conta), u.proximo ? renova : ''].filter(Boolean).join(' · '))}</p></div>
      <div style="text-align:right"><p class="num forte">${moeda(u.saldo)}</p><p class="lbl">disponível</p></div></div>
    <span class="barra-vr" role="img" aria-label="${u.pct}% usado"><span style="width:${u.pct}%"></span></span>
    <div class="linha"><p class="lbl">usado ${moeda(u.usado)} (${u.pct}%)</p><p class="lbl">de ${moeda(u.total)} (100%)</p></div>
  </button>`;
}

// Gráfico mês a mês: uma barra por mês, saindo da linha do zero, para cima
// quando o saldo previsto é positivo e para baixo quando é negativo. O mês
// mais apertado leva o nome em negrito. Com "tocar", cada mês é um botão que
// escolhe o mês (o valor aparece em quem chamou); sem ele, o gráfico só mostra.
export function graficoDoAno(lt, opcoes = {}) {
  const alto = opcoes.alto || 72, escolhido = opcoes.escolhido || '';
  const valores = lt.meses.map(x => x.saldo);
  const max = Math.max(0, ...valores), min = Math.min(0, ...valores);
  const faixa = max - min || 1;
  const zero = Math.round(alto * max / faixa);
  const descricao = 'Saldo previsto no fim de cada mês, de ' + R.nomeDoMes(lt.meses[0].mes) + ' a ' + R.nomeDoMes(lt.meses[lt.meses.length - 1].mes) +
    (lt.negativo ? '; ' + R.nomeDoMes(lt.negativo.mes) + ' fica negativo' : '');
  const n = lt.meses.length;
  const colunas = lt.meses.map((x, k) => {
    // Barra de pelo menos 2px quando há valor, para o mês não sumir.
    const h = x.saldo ? Math.max(2, Math.round(alto * Math.abs(x.saldo) / faixa)) : 0;
    const neg = x.saldo < 0;
    const pos = neg ? `top:${zero}px` : `top:${zero - h}px`;
    const mostra = n <= 13 || k % Math.ceil(n / 12) === 0;
    const rotulo = mostra ? esc(mesCurto(x.mes).split('/')[0]) : '&nbsp;';
    const classe = 'lt-col' + (x.passado ? ' passado' : '') + (x.mes === lt.apertado.mes ? ' apertado' : '') + (x.mes === escolhido ? ' escolhido' : '');
    const barra = `<span class="lt-area" style="height:${alto}px"><span class="lt-barra${neg ? ' neg' : ''}" style="${pos};height:${h}px"></span></span><span class="lt-rotulo">${rotulo}</span>`;
    return opcoes.tocar
      ? `<button class="${classe}" data-acao="lt-mes" data-mes="${esc(x.mes)}" aria-pressed="${x.mes === escolhido}" aria-label="${esc(R.nomeDoMes(x.mes) + ': ' + moeda(x.saldo))}">${barra}</button>`
      : `<span class="${classe}">${barra}</span>`;
  }).join('');
  return `<div class="lt-grafico${n > 18 ? ' fino' : ''}" style="--n:${n}" role="${opcoes.tocar ? 'group' : 'img'}" aria-label="${esc(descricao)}">
    <span class="lt-zero" style="top:${zero}px" aria-hidden="true"></span>${colunas}</div>`;
}
