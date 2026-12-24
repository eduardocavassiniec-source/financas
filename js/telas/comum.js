// Pedaços de tela usados em mais de um lugar.

import { R, esc, moeda, ICONE, iconeDaCategoria, nomeMes, mesCurto, rotuloDeQuem, dataCurta, dataBR } from '../formato.js';
import { MORROS } from '../paisagem.js';

export function seletorVisao(app, mini = false) {
  return `<div class="seg${mini ? ' mini' : ''}" role="group" aria-label="Visão">
    <button data-acao="visao" data-valor="casal" aria-pressed="${app.visao === 'casal'}">Casal</button>
    <button data-acao="visao" data-valor="eu" aria-pressed="${app.visao === 'eu'}">Eu</button>
  </div>`;
}

// Casal ou Eu e os meses na mesma linha, para o cabeçalho ficar baixo.
export function linhaMesVisao(app) {
  return `<div class="mes-visao">${navegacaoMes(app)}${seletorVisao(app, true)}</div>`;
}

// Só o nome do mês, para o cabeçalho respirar. O ano aparece quando não é este.
export function navegacaoMes(app) {
  const [nome, ano] = nomeMes(app.mes).split(' de ');
  return `<div class="mes-nav">
    <button class="icone-botao" data-acao="mes" data-delta="-1" aria-label="Mês anterior">${ICONE.voltar}</button>
    <p>${esc(nome)}${ano === app.hoje.slice(0, 4) ? `<span class="oculto"> de ${esc(ano)}</span>` : ' ' + esc(ano)}</p>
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

// O alto das telas de dentro. "dentro" é o que vai no céu, embaixo do título.
export function topoVolta(titulo, padrao = 'inicio', direita = '', dentro = '') {
  return `<div class="topo-volta">${MORROS}
    <button class="icone-botao" data-acao="voltar" data-padrao="${padrao}" aria-label="Voltar">${ICONE.voltar}</button>
    <h1>${esc(titulo)}</h1><span class="espaco"></span>${direita}${dentro ? `<div class="no-topo">${dentro}</div>` : ''}
  </div>`;
}

// Tela sem nada para mostrar: o desenho, a frase e, se houver, o que fazer.
export function nadaAqui(desenho, texto, botao = '') {
  return `<div class="nada-aqui"><span class="bola calma" aria-hidden="true">${desenho}</span><p>${esc(texto)}</p>${botao}</div>`;
}

// Quanto aparece para o item: na visão individual, a parte da pessoa.
export function valorNaVisao(app, it) {
  if ((it.tipo === 'despesa' || it.tipo === 'receita') && app.quemVe) return app.quemVe === 'Eduardo' ? it._e : it._g;
  return it._c !== undefined ? it._c : R.cent(it.valor);
}

/* ------------------------------------------------------ a cara de cada tipo */

// Receita, despesa, estorno, entre contas (transferência, acerto e pagamento de
// fatura), ajuste ou linha com problema: cada um tem desenho, cor e sinal próprios.
export function especie(it) {
  if (it.motivos) return 'problema';
  if (it.tipo === 'receita') return 'receita';
  if (it.tipo === 'despesa') return R.cent(it.valor) < 0 ? 'estorno' : 'despesa';
  if (it.tipo === 'transferência' || it.tipo === 'acerto' || it.tipo === 'pagamento de fatura') return 'contas';
  return 'ajuste';
}

export function bolaDaPessoa(nome) {
  return `<span class="bola ${nome === 'Geovana' ? 'geo' : 'edu'}" aria-hidden="true">${esc(nome.charAt(0))}</span>`;
}

// As iniciais dos dois, a de quem paga primeiro.
export function parDePessoas(primeiro, classe = '') {
  return `<span class="par${classe}" aria-hidden="true">${bolaDaPessoa(primeiro)}${bolaDaPessoa(primeiro === 'Geovana' ? 'Eduardo' : 'Geovana')}</span>`;
}

// A conta ou o cartão, com o desenho do que é e a cor do dono.
export function bolaDaConta(c) {
  const desenho = c.ehCartao ? ICONE.cartao : c.ehVR ? ICONE.garfo : c.ehReserva ? ICONE.reserva : ICONE.carteira;
  return `<span class="bola ${c.dono === 'Geovana' ? 'geo' : 'edu'}" aria-hidden="true">${desenho}</span>`;
}

// Eu, o casal ou a outra pessoa, em três botões do mesmo tamanho.
export function tresDeQuem(app, atual) {
  return `<div class="tres" role="group" aria-label="De quem">${[[app.pessoa, 'Eu'], ['Casal', 'Casal'], [app.outra, app.outra]].map(([v, t]) => `<button class="pilula${v === 'Geovana' ? ' geo' : ''}" data-acao="dequem" data-valor="${v}" aria-pressed="${atual === v}">${t}</button>`).join('')}</div>`;
}

export function bolaDoItem(it, vai) {
  const tipo = especie(it);
  if (it.tipo === 'acerto' && !it.motivos) return parDePessoas(it._dono, ' mini');
  const desenho = tipo === 'problema' ? ICONE.alerta : tipo === 'receita' ? ICONE.entra : tipo === 'estorno' ? ICONE.estorno
    : tipo === 'despesa' ? iconeDaCategoria(it.categoria) : it.tipo === 'pagamento de fatura' ? ICONE.cartao : it.tipo === 'ajuste' ? ICONE.balanca : ICONE.troca;
  return `<span class="bola ${tipo}${vai ? ' vai' : ''}" aria-hidden="true">${desenho}</span>`;
}

// "+ R$ 80,00" ou "− R$ 80,00", com o espaço que separa o sinal do cifrão.
export function comSinal(cent) { return (cent < 0 ? '\u2212 ' : cent ? '+ ' : '') + moeda(Math.abs(cent)); }

// O valor com o sinal do tipo: + no que entra, − no que sai, nada entre contas.
export function valorComSinal(it, valor) {
  const tipo = especie(it), entra = tipo === 'receita' ? valor >= 0 : tipo === 'estorno';
  if (tipo === 'contas' || tipo === 'problema') return `<span class="num valor neutro">${moeda(valor)}</span>`;
  if (tipo === 'ajuste') return `<span class="num valor neutro">${comSinal(valor)}</span>`;
  return `<span class="num valor${entra ? ' entrou' : ''}">${entra ? '+ ' : '\u2212 '}${moeda(Math.abs(valor))}</span>`;
}

export function descricao(it) {
  if (it.motivos) return esc(it.motivos[0]);
  if (it.tipo === 'transferência' || it.tipo === 'acerto') return esc((it.conta || '?') + ' para ' + (it.destino || '?'));
  if (it.tipo === 'pagamento de fatura') return esc('Fatura de ' + (R.ehMes(it.fatura) ? mesCurto(it.fatura) : '?') + ' · ' + it.conta);
  if (it.tipo === 'ajuste') return esc('Ajuste · ' + it.conta + (it._ehCartao && R.ehMes(it.fatura) ? ', fatura de ' + mesCurto(it.fatura) : ''));
  const conta = it.conta || 'sem conta', cat = it.categoria || 'Sem categoria';
  if (it.tipo === 'receita') return esc('Receita · ' + (cat === it.nome ? '' : cat + ' · ') + conta);
  return esc((R.cent(it.valor) < 0 ? 'Estorno' : cat) + ' · ' + conta);
}

export function tagsDoItem(it, hoje) {
  let t = '';
  if (it.motivos) t += '<span class="tag erro">problema</span>';
  if (it.parcela) t += `<span class="tag">${esc(it.parcela)}</span>`;
  if (it.recorrencia) t += `<span class="repete" role="img" aria-label="recorrência">${ICONE.repete}</span>`;
  if (it.planejado) t += '<span class="tag">planejado</span>';
  if (it.estimado) t += '<span class="tag">estimado</span>';
  if ((!it._ehCartao || it.planejado) && it.situacao === 'previsto' && it.data < hoje) t += '<span class="tag alerta">atrasado</span>';
  if (it._pendente || (it._bruta && it._bruta._pendente)) t += '<span class="tag alerta">não salvo</span>';
  return t;
}

// "sub" troca a linha de baixo. "extrato" é quanto o lançamento mexeu no saldo da
// conta filtrada, e aí o valor é o inteiro, com o sinal do que aconteceu nela.
// "inteiro" mostra o valor todo também na visão Eu.
export function itemLista(app, it, opcoes = {}) {
  const vai = !it.motivos && R.statusDoItem(it, app.hoje) === 'previsto', tipo = especie(it);
  const inteiro = it._c !== undefined ? it._c : R.cent(it.valor), valor = opcoes.inteiro ? inteiro : valorNaVisao(app, it);
  const sub = opcoes.sub !== undefined ? opcoes.sub : descricao(it);
  // Na visão Eu, um valor que é só a parte da pessoa diz de quanto ele é.
  const extrato = opcoes.extrato;
  const direita = it.motivos || tipo === 'contas' || tipo === 'ajuste' ? ''
    : extrato === undefined && Math.abs(valor) !== Math.abs(inteiro) ? 'sua parte de ' + moeda(Math.abs(inteiro)) : esc(rotuloDeQuem(it));
  const quanto = extrato === undefined ? valorComSinal(it, valor)
    : `<span class="num valor${tipo === 'contas' || tipo === 'ajuste' ? ' neutro' : extrato > 0 ? ' entrou' : ''}">${comSinal(extrato)}</span>`;
  return `<button class="item${vai ? ' previsto' : ''}" data-acao="abrir-item" data-codigo="${esc(it.codigo)}">
    ${bolaDoItem(it, vai)}<span class="meio"><span class="nome">${esc(it.nome || '(sem nome)')}${tagsDoItem(it, app.hoje)}</span><span class="lbl">${sub}</span></span>
    <span class="fim">${quanto}${direita ? `<span class="lbl">${direita}</span>` : ''}</span>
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

// O VR de cada um, com a data do próximo crédito no título quando é a mesma: a
// barra mostra o que resta do último, que é o que some quando o novo entra.
// "acao" diz o que o toque faz (abrir a conta ou ir para a tela Contas).
export function blocoVR(app, contas, acao) {
  if (!contas.length) return '';
  const usos = contas.map(c => ({ c, u: R.usoVR(app.ctx, c.nome) }));
  const datas = usos.map(x => (x.u.proximo ? x.u.proximo.data : '')), juntas = datas[0] && datas.every(d => d === datas[0]);
  return `<section class="cartao" aria-label="VR"><h2>VR${juntas ? ' até ' + dataCurta(datas[0]) : ''}</h2>
    <div class="vrs">${usos.map(({ c, u }) => `<button class="vr-uso" ${acao(c)}>
      <span class="lbl">${esc(contas.length > 1 && !nomeDiz(c, c.dono) ? c.nome + ' ' + doDono(c.dono) : c.nome)}</span><strong class="num">${moeda(u.saldo)}</strong>
      <span class="barra-vr" role="img" aria-label="${u.pct}% usado"><span style="width:${100 - u.pct}%"></span></span>
      <span class="lbl">de ${moeda(u.total)}${!juntas && u.proximo ? ', até ' + dataCurta(u.proximo.data) : ''}</span></button>`).join('')}</div></section>`;
}
