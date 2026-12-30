// Um plano por dentro. Escolher compara as opções com o teto; Juntar diz quanto guardar por mês;
// Organizar espalha os gastos pelos meses e, depois do "Vamos fazer", mostra o que já saiu, o
// que sobra das verbas e o que falta pagar.

import { R, esc, moeda, dataBR, mesCurto, ICONE } from '../formato.js';
import { textoDeCentavos } from '../valor.js';
import { topoVolta, nadaAqui, opcoesSelect, listaDeContas, itemLista, emLista } from './comum.js';
import { SIMULACAO, chave, nomeDoMes, total, gastosDaOpcao } from './planos.js';
import * as Planos from '../planos.js';
import * as Acoes from '../acoes.js';

// O gasto solto que ganhou companhia virou um plano de verdade: o endereço antigo leva a ele.
function achar(app) {
  const gasto = Planos.acharGasto(app.ctx, app.partes[0]);
  return Planos.acharPlano(app.ctx, app.partes[0]) || (gasto && gasto._plano);
}
const podeLigar = p => (p.solto ? Planos.podeLigar() : Planos.podeMexer());
const soDe = g => (g.deQuem !== 'Casal' ? 'só ' + (g.deQuem === 'Geovana' ? 'da Geovana' : 'do Eduardo') : g._fracE === 0.5 ? '' : Math.round(g._fracE * 100) + '% do Eduardo');

/* ---------------------------------------------------------- partes da tela */

const resumo = (rotulo, valor, sub) => `<section class="resumo"><p class="rotulo">${esc(rotulo)}</p><p class="numero medio">${valor}</p>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</section>`;
const topo = (p, dentro) => topoVolta(p.nome, 'planos', Planos.podeMexer() ? `<button class="botao-texto" data-acao="ir" data-rota="${esc(Planos.rota('plano-editar', p.codigo))}">Editar</button>` : '', dentro);
const dizeres = (nome, sub) => `<span class="n">${esc(nome)}</span>${sub ? `<span class="lbl">${esc(sub)}</span>` : ''}`;
const linha = (nome, valor, sub = '', classe = '') => `<div class="li${classe}"><span>${dizeres(nome, sub)}</span><span class="num">${valor}</span></div>`;
const toca = (acao, codigo) => `data-acao="${acao}" data-codigo="${esc(codigo)}"`;
const fecho = (acao, texto) => `<div class="fecho"><button class="botao" data-acao="${acao}">${texto}</button></div>`;
const vamosFazer = p => (podeLigar(p) ? fecho('vamos-fazer', 'Vamos fazer') : '');
const secao = (titulo, linhas) => (linhas.length ? `<section class="gp" aria-label="${titulo}"><h3>${titulo}</h3>${linhas.join('')}</section>` : '');

// O valor contra o limite: o que passa fica vermelho, depois de um traço onde o limite acaba.
function barra(v, limite, classe, rotulo) {
  const escala = Math.max(v, limite, 1), pct = x => (Math.max(0, x) / escala * 100).toFixed(2) + '%';
  return `<span class="barra-mes" role="img" aria-label="${esc(rotulo)}"><span class="${classe}" style="width:${pct(v)}"></span>${v > limite ? `<span class="passa" style="left:${pct(limite)}"></span><span class="marca" style="left:${pct(limite)}"></span>` : ''}</span>`;
}

/* ---------------------------------------------------------------- escolher */

function opcaoDoPlano(app, p, o) {
  const c = R.resumoDaOpcao(app.ctx, p, o), ligada = o === p._opcao, aluguel = Planos.principalDe(p, o);
  const cabe = c.sobra === null ? '' : c.sobra < 0 ? `<span class="passa-texto">passa ${moeda(-c.sobra)}</span>` : `<span class="ok">${c.sobra ? 'cabe, sobram ' + moeda(c.sobra) : 'cabe, sem sobrar nada'}</span>`;
  const direita = p._vale ? (ligada ? '<span class="tag verde">valendo</span>' : '') : Planos.podeMexer() ? chave('ligar-opcao', o.codigo, ligada, o.nome) : '';
  // A opção que está valendo já virou conta de todo mês: é nela que se muda o valor.
  const rota = p._vale && ligada ? (aluguel && aluguel.lancamento && app.ctx.recsPorCodigo[aluguel.lancamento] ? Planos.rota('recorrencia', aluguel.lancamento) : '') : Planos.podeMexer() ? Planos.rota('opcao', p.codigo, o.codigo) : '';
  return `<div class="op"><div class="op-l"><button ${rota ? `data-acao="ir" data-rota="${esc(rota)}"` : 'disabled'}><b>${esc(o.nome)}</b><span class="lbl">${esc(gastosDaOpcao(o))}</span></button>${direita}</div>
    ${c.teto ? barra(c.total, c.teto.limite, 'pr', moeda(c.total) + ' de ' + moeda(c.teto.limite)) : ''}<span class="teto-conta lbl"><span class="num">${moeda(c.total)} por mês</span>${cabe}</span></div>`;
}

// O que muda de um lugar para o outro. Enquanto ninguém souber o valor de lá, vale o de hoje.
const DO_LUGAR = /^(?:condom[ií]nio|iptu|seguro)/i;
function oQueSoma(app, p) {
  const o = p._opcao, c = R.resumoDaOpcao(app.ctx, p, o), mudam = c.contas.filter(x => x.muda), iguais = c.contas.filter(x => !x.muda);
  const doLugar = Planos.ehCasa(p) ? iguais.filter(x => DO_LUGAR.test(x.nome)) : [], resto = iguais.filter(x => !doLugar.includes(x));
  const linhas = c.itens.map(i => linha(i.nome === o.nome ? 'Valor por mês' : i.nome, moeda(i.valor))).concat(
    mudam.map(x => linha(x.nome, moeda(x.valor), p._vale ? x.muda.obs : 'hoje, ' + moeda(x.hoje))), doLugar.map(x => linha(x.nome, moeda(x.valor), p._vale ? '' : 'o de hoje, até saberem o de lá')),
    resto.length ? linha(emLista(resto.map((x, k) => (k ? Planos.noMeio(x.nome) : x.nome))), moeda(resto.reduce((s, x) => s + x.valor, 0)), resto.length > 1 ? 'as de hoje' : 'a de hoje') : [], c.outras ? linha('Outras contas do Resto', moeda(c.outras), 'as de hoje') : []);
  return secao('O que soma ' + Planos.emNome(o.nome), linhas);
}

function escolher(app, p) {
  const { teto } = R.contasDoPlano(app.ctx, p), on = p._opcao, mexe = Planos.podeMexer();
  const alto = teto ? resumo('Teto de ' + teto.nome + (teto.vr ? ', o VR dos dois' : ', ' + String(teto.pctTeto).replace('.', ',') + '%'), moeda(teto.limite)) : on ? resumo('Por mês', moeda(R.resumoDaOpcao(app.ctx, p, on).total), on.nome) : '';
  return `${topo(p, alto)}
    ${p._vale ? `<p class="sim"><span class="tag verde">valendo</span> desde ${esc(R.nomeDoMes(p._mes))}</p>` : SIMULACAO}
    ${p.opcoes.map(o => opcaoDoPlano(app, p, o)).join('') || '<p class="lbl">Lance cada alternativa para ver qual cabe.</p>'}
    ${mexe && !p._vale ? `<button class="botao-texto ad" data-acao="ir" data-rota="${esc(Planos.rota('opcao', p.codigo, 'nova'))}">${esc(Planos.lancarOpcao(p))}</button>` : ''}
    ${on ? oQueSoma(app, p) : ''}
    ${on && mexe && !p._vale ? fecho('vamos-com-esse', 'Vamos com esse') : ''}`;
}

// "Vamos com esse": diz o que muda nas contas de todo mês e pergunta desde quando.
function folhaDaEscolha(app, p) {
  const { ctx } = app, o = p._opcao, c = R.resumoDaOpcao(ctx, p, o), novos = o.gastos.filter(g => !g.troca && g._c), trocas = c.contas.filter(x => x.muda && x.valor !== x.hoje), mesHoje = R.mesDe(ctx.hoje);
  const contas = listaDeContas(app, x => !x.ehVR), meses = Array.from({ length: 24 }, (_, k) => R.somaMesesAoMes(mesHoje, k));
  const f = { mes: p._mes, dia: '', conta: '', deQuem: 'Casal' };
  const sel = (campo, rotulo, opcoes, atual) => `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span data-folha="${campo}-texto"></span></span><select class="sobre" data-folha="${campo}" aria-label="${rotulo}">${opcoesSelect(opcoes, atual, campo === 'conta' ? 'Escolha' : '')}</select></label>`;
  const el = app.abrirFolha({
    manter: true,
    html: `<div><h2>Vamos com esse</h2><p class="lbl">${esc(o.nome)}, ${moeda(c.total)} por mês</p></div>
      <div>${novos.map(g => linha(g.nome, moeda(g._c), 'nova conta de todo mês')).join('')}${trocas.map(x => linha(x.nome, moeda(x.valor), 'hoje, ' + moeda(x.hoje))).join('') || (novos.length ? '' : '<p class="lbl">As contas de hoje continuam iguais.</p>')}</div>
      <div class="form">${sel('mes', 'A partir de', meses.map(m => ({ valor: m, texto: R.nomeDoMes(m) })), f.mes)}
        ${novos.length ? `<div class="campo"><span class="rot">Dia do pagamento</span><input class="texto num" inputmode="numeric" data-folha="dia" placeholder="de 1 a 31" aria-label="Dia do pagamento"></div>
        ${sel('conta', 'Conta ou cartão', contas, '')}
        <div class="campo-cheio"><p class="rot">De quem</p><div class="sg" role="group" aria-label="De quem">${['Casal', 'Eduardo', 'Geovana'].map(q => `<button class="pilula" data-acao="de" data-valor="${q}">${q}</button>`).join('')}</div></div>` : ''}</div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Confirmar</button>`,
    acoes: {
      de: alvo => { f.deQuem = alvo.dataset.valor; mostrar(); },
      sim: () => {
        const dia = novos.length ? parseInt(el.querySelector('[data-folha="dia"]').value, 10) : 1;
        const erro = !(dia >= 1 && dia <= 31) ? 'Digite o dia do pagamento, de 1 a 31.' : novos.length && !f.conta ? 'Escolha a conta ou o cartão.' : '';
        if (erro) { el.querySelector('[data-folha="erro"]').textContent = erro; return; }
        app.fecharFolha();
        Acoes.salvarComDesfazer(app, Planos.opsDeEscolher(app, p, o, { mes: f.mes, dia, conta: f.conta, deQuem: f.deQuem }), 'Valendo a partir de ' + nomeDoMes(app, f.mes), 'Voltou para simulação');
      }
    }
  });
  function mostrar() {
    el.querySelector('[data-folha="erro"]').textContent = '';
    el.querySelector('[data-folha="mes-texto"]').textContent = R.nomeDoMes(f.mes);
    if (!novos.length) return;
    el.querySelector('[data-folha="conta-texto"]').textContent = f.conta || 'Escolha';
    el.querySelectorAll('[data-acao="de"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.valor === f.deQuem)));
  }
  el.addEventListener('change', ev => { const campo = ev.target.dataset.folha; if (campo === 'mes' || campo === 'conta') { f[campo] = ev.target.value; mostrar(); } });
  mostrar();
}

/* ------------------------------------------------------------------ juntar */

function entreMeses(de, ate) {
  if (de === ate) return 'em ' + R.nomeDoMes(de);
  return 'de ' + (de.slice(0, 4) === ate.slice(0, 4) ? R.nomeDoMes(de).split(' de ')[0] : R.nomeDoMes(de)) + ' a ' + R.nomeDoMes(ate);
}

function juntar(app, p) {
  const { ctx } = app, c = R.contaDeJuntar(ctx, p), mesHoje = R.mesDe(ctx.hoje), nome = nomeDoMes(app, mesHoje), porMes = c.falta && c.meses.length ? c.meses[0].v : 0;
  const parte = p.deQuem !== 'Casal' ? soDe(p) : app.quemVe && porMes ? 'sua parte ' + moeda(R.dividir(porMes, p._fracE)[app.quemVe === 'Eduardo' ? 'e' : 'g']) : '';
  const alto = porMes ? resumo('Guardar por mês', moeda(porMes), [entreMeses(c.de, c.ate), parte].filter(Boolean).join(', ')) : c.falta ? resumo('Falta', moeda(c.falta), 'a data já passou') : resumo('Já guardado', moeda(c.guardado), 'o total está completo');
  const agora = p._vale ? R.juntarNoMes(ctx, mesHoje).find(x => x.plano === p) : null, transferencias = ctx.porPlano[p.codigo] || [], doMes = transferencias.some(l => R.mesDe(l.data) === mesHoje);
  return `${topo(p, alto)}
    ${p._vale ? '' : SIMULACAO}
    ${linha('Total ' + Planos.doPlano(p.nome), moeda(c.total))}${linha('Data', dataBR(p.data))}${linha('Já guardado', moeda(c.guardado), !doMes ? '' : agora ? 'com uma parte de ' + nome : 'com a parte de ' + nome)}${linha('Falta', moeda(c.falta), '', ' f')}
    <div class="de-juntar">${barra(c.guardado, c.total, 'ef', moeda(c.guardado) + ' de ' + moeda(c.total))}</div>
    ${transferencias.length ? '<button class="botao-texto ad" data-acao="ver-guardados">Ver o que já foi guardado</button>' : ''}
    ${p._vale ? (agora ? fecho('guardar', `Guardar a parte de ${esc(nome)}`) : '') : c.falta ? vamosFazer(p) : ''}`;
}

/* --------------------------------------------------------------- organizar */

const antesOuDepois = (p, g) => { const n = Math.round(R.num(g.meses, 0)); return n ? Planos.mesDoPlano(p.nome, n) : ''; };
const quando = (p, g) => (g._mesSo ? antesOuDepois(p, g) : (g.jeito === R.TODO_MES ? 'desde ' : 'em ') + dataBR(g.data));
const comoVai = g => (g.jeito === R.VERBA ? 'verba, vai abatendo' : g.jeito === R.TODO_MES ? (g._fim ? 'por ' + g._n + (g._n === 1 ? ' mês' : ' meses') : 'todo mês') : Planos.vezes(g));
const rotaDoGasto = (p, g) => Planos.rota('gasto', p.codigo, g.codigo);
const adicionar = p => (Planos.podeMexer() ? `<button class="botao-texto ad" data-acao="ir" data-rota="${esc(Planos.rota('gasto', p.codigo, 'novo'))}">Adicionar gasto</button>` : '');

function previstoDoGasto(app, p, g) {
  const sub = [comoVai(g), quando(p, g), g.deQuem === 'Casal' ? soDe(g) : ''].filter(Boolean).join(', '), passou = !p._vale && g.jeito === R.UMA_VEZ && !g._lancado && g.data < app.hoje;
  return `<button class="li" ${Planos.podeMexer() ? `data-acao="ir" data-rota="${esc(rotaDoGasto(p, g))}"` : 'disabled'}><span><span class="n">${esc(g.nome)}${passou ? '<span class="tag alerta">data passou</span>' : g._lancado ? '<span class="tag">já lançado</span>' : ''}</span>${sub ? `<span class="lbl">${esc(sub)}</span>` : ''}</span>
    <span class="num${g._entra ? ' entrou' : ''}">${g._entra ? '+ ' : ''}${moeda(g._c)}</span></button>`;
}

// Quanto sai em cada mês. O mais pesado fica escuro, e o mês em que entra mais do que sai, verde.
const ALTO = 78;
function porMes(meses) {
  if (meses.filter(x => x.v).length < 2) return '';
  const max = Math.max(...meses.map(x => Math.abs(x.v))), maior = Math.max(...meses.map(x => x.v)), inteiro = v => (v < 0 ? '+ ' : '') + textoDeCentavos(Math.round(Math.abs(v) / 100) * 100).slice(0, -3);
  return `<div class="mcs-rola"><div class="mcs${meses.length > 7 ? ' larga' : ''}" role="group" aria-label="Quanto sai em cada mês">${meses.map((x, k) => {
    const [mes, ano] = mesCurto(x.mes).split('/');
    return `<div class="mc${x.v === maior ? ' on' : x.v < 0 ? ' entra' : ''}" role="img" aria-label="${esc(R.nomeDoMes(x.mes) + ': ' + total(x.v))}"><span class="num">${x.v ? inteiro(x.v) : ''}</span><i style="height:${x.v ? Math.max(4, Math.abs(x.v) / max * ALTO).toFixed(1) : 1}px"></i><span>${mes}${k && x.mes.slice(5) === '01' ? `<small>${ano}</small>` : ''}</span></div>`;
  }).join('')}</div></div>`;
}

function seForEm(app, p) {
  if (p.solto || (p.gastos.length && !p.gastos.some(g => g._mesSo))) return '';
  const mesHoje = R.mesDe(app.ctx.hoje), nome = `<b>${esc(R.nomeDoMes(p._mes))}</b>`;
  if (!Planos.podeMexer()) return `<div class="li"><span class="n">Se for em</span>${nome}</div>`;
  const meses = Array.from({ length: 36 }, (_, k) => R.somaMesesAoMes(mesHoje, k)), lista = meses.includes(p._mes) ? meses : meses.concat(p._mes);
  return `<div class="li"><span class="n">Se for em</span><span class="mn"><button class="icone-botao" data-acao="andar" data-delta="-1" aria-label="Um mês antes"${p._mes <= mesHoje ? ' disabled' : ''}>${ICONE.voltar}</button>
    <label>${nome}<select class="sobre" data-campo="mes" aria-label="Se for em">${opcoesSelect(lista.map(m => ({ valor: m, texto: R.nomeDoMes(m) })), p._mes)}</select></label><button class="icone-botao" data-acao="andar" data-delta="1" aria-label="Um mês depois">${ICONE.avancar}</button></span></div>`;
}

function alto(app, p, r) {
  const meu = app.quemVe && R.resumoDoPlano(app.ctx, p, app.quemVe), parte = meu && meu.previsto !== r.previsto ? 'sua parte ' + total(meu.previsto) : '';
  if (p._vale) return resumo(r.saiu < 0 ? 'Já entrou' : 'Já saiu', moeda(Math.abs(r.saiu)), [r.previsto ? `de ${total(r.previsto)} previstos` : r.porMes ? total(r.porMes) + ' por mês' : '', parte].filter(Boolean).join(', '));
  if (!r.previsto && r.porMes) return resumo('Por mês', total(r.porMes), meu && meu.porMes !== r.porMes ? 'sua parte ' + total(meu.porMes) : '');
  return resumo(r.previsto < 0 ? 'Deve entrar' : 'Total previsto', moeda(Math.abs(r.previsto)), [r.porMes ? 'mais ' + total(r.porMes) + ' por mês' : '', parte].filter(Boolean).join(', '));
}

function organizar(app, p) {
  const r = R.resumoDoPlano(app.ctx, p);
  if (p._vale) return valendo(app, p, r);
  const grupo = (titulo, quem) => secao(titulo, p.gastos.filter(g => g.deQuem === quem).map(g => previstoDoGasto(app, p, g)));
  return `${topo(p, p.gastos.length ? alto(app, p, r) : '')}
    ${SIMULACAO}
    ${seForEm(app, p)}
    ${porMes(r.meses)}
    ${grupo('Do casal', 'Casal')}${grupo('Só do Eduardo', 'Eduardo')}${grupo('Só da Geovana', 'Geovana')}
    ${adicionar(p)}
    ${p.gastos.length ? vamosFazer(p) : ''}`;
}

/* ------------------------------------------------------------ o que já vale */

const aMais = (dif, entra) => `, ${entra ? 'entrou' : 'saiu'} ${moeda(Math.abs(dif))} a ${dif < 0 ? 'menos' : 'mais'}`;
const feito = x => `<button class="li" ${toca('gasto-feito', x.gasto.codigo)}><span>${dizeres(x.gasto.nome, x.saiu === x.previsto ? 'como previsto' : 'previsto ' + moeda(x.previsto) + aMais(x.saiu - x.previsto, x.gasto._entra))}</span><span class="num${x.gasto._entra ? ' entrou' : ''}">${x.gasto._entra ? '+ ' : ''}${moeda(x.saiu)}</span></button>`;

function verba({ gasto: g, saiu }) {
  const sub = g._resto < 0 ? `<span class="passa-texto">passou ${moeda(-g._resto)} de ${moeda(g._c)}</span>` : `${g.encerrada ? 'encerrada, sobraram' : 'sobram'} ${moeda(g._resto)} de ${moeda(g._c)}`;
  return `<button class="vb" ${toca('verba', g.codigo)}><span class="vb-l"><span class="n">${esc(g.nome)}</span><span class="num">${moeda(saiu)}</span></span>${barra(saiu, g._c, 'ef', moeda(saiu) + ' de ' + moeda(g._c))}<span class="lbl">${sub}</span></button>`;
}

const comConfirmar = (codigo, nome, sub, atrasado) => `<div class="li"><button class="toca" ${toca('abrir-item', codigo)}>${dizeres(nome, '')}<span class="lbl">${sub}${atrasado ? `, <span class="perto-texto">${esc(atrasado)}</span>` : ''}</span></button><button class="botao-borda" ${toca('confirmar', codigo)}>Confirmar</button></div>`;

function pendente(app, p, g) {
  const it = R.itemDoPlanejado(app.ctx, g), passou = it.data < app.hoje, noMes = g._mesSo && R.mesDe(g.data) !== p._mes ? 'em ' + nomeDoMes(app, R.mesDe(g.data)) : '';
  return comConfirmar(it.codigo, g.nome, esc([moeda(g._c), Planos.vezes(g), soDe(g), passou ? '' : g._mesSo ? noMes : 'em ' + dataBR(g.data)].filter(Boolean).join(', ')), passou && 'era para ' + (g._mesSo ? nomeDoMes(app, R.mesDe(g.data)) : dataBR(g.data)));
}

// O gasto de todo mês espera confirmação uma vez por mês, começando pela mais antiga.
function todoMes(app, x) {
  const g = x.gasto, vez = R.vezesDoGasto(app.ctx, g, '0000-01-01', R.ultimoDiaDoMes(R.mesDe(app.hoje)))[0], sub = [moeda(g._c) + ' por mês', g._fim ? Object.keys(g._feitos).length + ' de ' + g._n : '', soDe(g)].filter(Boolean).join(', ');
  if (vez) return comConfirmar(vez.codigo, g.nome, esc(sub), R.mesDe(vez.data) < R.mesDe(app.hoje) && 'falta ' + nomeDoMes(app, R.mesDe(vez.data)));
  return `<button class="li" data-acao="ir" data-rota="${esc(rotaDoGasto(g._plano, g))}"><span>${dizeres(g.nome, sub)}</span><span class="num">${moeda(x.saiu)}</span></button>`;
}

function valendo(app, p, r) {
  const umaVez = r.gastos.filter(x => x.gasto.jeito === R.UMA_VEZ), falta = entra => umaVez.filter(x => !x.gasto._lancado && x.gasto._entra === entra).map(x => pendente(app, p, x.gasto));
  return `${topo(p, alto(app, p, r))}
    ${r.previsto > 0 ? `<div class="do-plano">${barra(r.saiu, r.previsto, 'ef', moeda(r.saiu) + ' de ' + moeda(r.previsto))}</div>` : ''}
    ${secao('Já aconteceu', umaVez.filter(x => x.gasto._lancado).map(feito))}
    ${secao('Verbas', r.gastos.filter(x => x.gasto.jeito === R.VERBA).map(verba))}
    ${secao('Todo mês', r.gastos.filter(x => x.gasto.jeito === R.TODO_MES).map(x => todoMes(app, x)))}
    ${secao('Falta pagar', falta(false))}${secao('Falta receber', falta(true))}
    ${adicionar(p)}`;
}

// O gasto que já virou lançamento: quanto foi, quando, e o caminho até ele.
function folhaDoFeito(app, g) {
  const ls = R.lancadosDoGasto(app.ctx, g).slice().sort((a, b) => (a.data < b.data ? -1 : 1)), soma = Math.abs(ls.reduce((s, l) => s + (l.tipo === 'receita' ? l._c : -l._c), 0));
  if (!ls.length) return;
  app.abrirFolha({
    html: `<div><h2>${esc(g.nome)}</h2><p class="lbl">Lançado em ${dataBR(ls[0].data)} por <span class="sem-quebra">${moeda(soma)}</span>${ls.length > 1 ? `, em ${ls.length} parcelas` : ''}. O previsto era <span class="sem-quebra">${moeda(g._c)}</span>.</p></div>
      <div class="opcoes-folha"><button class="opcao" data-acao="ver">Ver o lançamento</button>${Planos.podeMexer() ? '<button class="opcao" data-acao="editar">Editar o gasto</button>' : ''}</div>`,
    acoes: { ver: () => { app.fecharFolha(); Acoes.folhaDoItem(app, ls[0].codigo); }, editar: () => { app.fecharFolha(); app.ir(rotaDoGasto(g._plano, g)); } }
  });
}

/* ----------------------------------------------------------------- a tela */

export function render(app) {
  const p = achar(app);
  if (p) return `<div class="tela sem-barra plano">${{ escolher, juntar, organizar }[p.tipo](app, p)}</div>`;
  const comProblema = app.ctx.todosPlanos.find(x => x.codigo === app.partes[0] && x.motivos);
  return `<div class="tela sem-barra plano">${topoVolta(comProblema ? comProblema.nome || 'Plano' : 'Plano', 'planos')}${comProblema
    ? nadaAqui('Fica fora das contas até ser corrigido: ' + comProblema.motivos.join('; ') + '.', `<button class="botao-texto" data-acao="ir" data-rota="${esc(Planos.rota('plano-editar', comProblema.codigo))}">Corrigir</button>`) : nadaAqui('Esse plano não está mais na planilha.')}</div>`;
}

const mudarMes = (app, p, mes) => app.salvar([Planos.mudarPlano(p, { mes }, app.grupo())]);
export function aoDigitar(app, alvo, ev) {
  const p = achar(app);
  if (p && ev.type === 'change' && alvo.dataset.campo === 'mes' && R.ehMes(alvo.value)) mudarMes(app, p, alvo.value);
}

export const acoes = {
  'ligar-opcao'(app, alvo) {
    const p = achar(app), codigo = alvo.dataset.codigo;
    if (p) app.salvar([Planos.mudarPlano(p, { opcao: p.opcao === codigo ? '' : codigo }, app.grupo())]);
  },
  'vamos-com-esse'(app) { const p = achar(app); if (p && p._opcao) folhaDaEscolha(app, p); },
  'vamos-fazer'(app) {
    const p = achar(app);
    if (!p || p._vale) return;
    Acoes.salvarComDesfazer(app, Planos.opsDeSituacao(app, p, true), p.nome + ' está valendo', 'Voltou para simulação');
    window.scrollTo(0, 0);
  },
  andar(app, alvo) { const p = achar(app); if (p) mudarMes(app, p, R.somaMesesAoMes(p._mes, +alvo.dataset.delta)); },
  guardar(app) { const p = achar(app); if (p) Acoes.guardar(app, p.codigo); },
  'ver-guardados'(app) {
    const p = achar(app), ls = (p && app.ctx.porPlano[p.codigo]) || [];
    app.abrirFolha({ html: `<h2>Já guardado</h2><div class="lista">${ls.slice().sort((a, b) => (a.data > b.data ? -1 : 1)).map(l => itemLista(app, l, { sub: esc(dataBR(l.data) + ' · ' + l.conta) })).join('')}</div>` });
  },
  'gasto-feito'(app, alvo) { const g = Planos.acharGasto(app.ctx, alvo.dataset.codigo); if (g) folhaDoFeito(app, g); },
  verba(app, alvo) { const g = Planos.acharGasto(app.ctx, alvo.dataset.codigo); if (g) Acoes.folhaDaVerba(app, g); }
};
