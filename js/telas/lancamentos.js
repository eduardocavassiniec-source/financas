// Lançamentos do mês, por dia. No alto, tudo, só as entradas ou só as saídas,
// cada uma com a sua soma. A busca e o Filtrar valem junto, e as somas são
// sempre do que está na lista. Os previstos ficam num grupo próprio.
//
// Com uma conta escolhida, a lista vira o extrato dela, para conferir com o do
// banco: valores inteiros e o que cada lançamento fez no saldo, incluindo
// transferência, acerto e fatura paga.

import { R, esc, moeda, ICONE, iconeDaCategoria, nomeMes, maiuscula, rotuloDoDia } from '../formato.js';
import { linhaMesVisao, itemLista, listaDeContas, notaAntesDoPonto, valorNaVisao, especie } from './comum.js';
import { ceu } from '../paisagem.js';

const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// O texto em que a busca procura: nome, categoria, contas, observação e valor,
// com e sem o ponto dos milhares. Fica guardado, para cada letra não refazer.
const textos = new WeakMap();
function textoDe(l) {
  let t = textos.get(l);
  if (t === undefined) {
    const valor = moeda(Math.abs(R.cent(l.valor)));
    t = semAcento([l.nome, l.categoria, l.conta, l.destino, l.obs, valor, valor.replace(/\./g, '')].join(' | '));
    textos.set(l, t);
  }
  return t;
}

// O lançamento como a lista mostra: quanto ele soma (+) ou tira (-) e de que lado
// fica. Fora do extrato, transferência, acerto e fatura paga não têm lado.
function comoAparece(app, it, conta) {
  const tipo = especie(it);
  if (conta && !it.motivos) {
    const mexe = R.efeito(it, conta);
    return { it, tipo, mexe, lado: mexe > 0 ? 'entradas' : mexe < 0 ? 'saidas' : '', extrato: true };
  }
  const valor = valorNaVisao(app, it);
  if (tipo === 'receita') return { it, tipo, mexe: valor, lado: 'entradas' };
  if (tipo === 'despesa' || tipo === 'estorno') return { it, tipo, mexe: -valor, lado: 'saidas' };
  return { it, tipo, mexe: 0, lado: '' };
}
const doGrupo = (grupo, x) => !grupo || (grupo === 'contas' ? x.tipo === 'contas' : x.lado === grupo);
const contaDoExtrato = (app, f) => (f.conta && app.ctx.contas[f.conta] ? f.conta : '');

// Os itens do mês com os filtros da folha. A busca e as três abas partem daqui
// sem refazer as contas do mês.
let lido = null;
function itensLidos(app, f = app.filtros) {
  const chave = [app.mes, app.quemVe, f.categoria, f.nome, f.pessoa, f.conta].join('|');
  if (!lido || lido.ctx !== app.ctx || lido.chave !== chave) {
    const conta = contaDoExtrato(app, f);
    lido = { ctx: app.ctx, chave, itens: R.lancamentosDoMes(app.ctx, app.mes, f, app.quemVe).map(it => comoAparece(app, it, conta)) };
  }
  return lido.itens;
}

function recorte(app, f = app.filtros) {
  const busca = semAcento(f.busca).trim(), itens = itensLidos(app, f);
  const achados = busca ? itens.filter(x => textoDe(x.it).includes(busca)) : itens;
  let entrou = 0, saiu = 0;
  achados.forEach(x => { if (x.lado === 'entradas') entrou += x.mexe; else saiu -= x.mexe; });
  return {
    busca, total: achados.length, entrou, saiu,
    lista: achados.filter(x => doGrupo(f.grupo, x)),
    // O dinheiro que voltou de um gasto aparece também nas entradas, sem somar de novo.
    voltou: f.grupo === 'entradas' ? achados.filter(x => x.tipo === 'estorno' && x.lado === 'saidas') : []
  };
}

const quantos = n => (n === 1 ? '1 lançamento' : n + ' lançamentos');
const comSinal = v => (v < 0 ? '\u2212 ' : '+ ') + moeda(Math.abs(v));

/* ------------------------------------------------------------- a lista */

function grupo(app, titulo, itens, opcoes = {}) {
  // O total do dia só aparece quando não repete o valor de um item sozinho.
  const contam = itens.filter(x => x.mexe), total = contam.reduce((s, x) => s + x.mexe, 0);
  return `<div class="grupo"><p class="lbl">${titulo}</p>${contam.length > 1 && !opcoes.semTotal ? `<span class="total-dia lbl num">${comSinal(total)}</span>` : ''}${opcoes.nota || ''}
    <div class="lista">${itens.map(x => itemLista(app, x.it, { sub: opcoes.sub && opcoes.sub(x.it), extrato: x.extrato ? x.mexe : undefined })).join('')}</div></div>`;
}

function quandoVem(app, it) {
  const data = R.dataCurta(it.data);
  if (it.planejado || it._ehCartao) return (it._ehCartao ? 'no cartão, ' : '') + data;
  if (it.auto) return 'entra sozinha em ' + data;
  if (it.tipo === 'receita') return (it.data < app.hoje ? 'era para ' : 'recebe ') + data;
  if (it.tipo === 'despesa') return (it.data < app.hoje ? 'venceu ' : 'vence ') + data;
  return data;
}

function corpo(app, r) {
  const f = app.filtros, mes = nomeMes(app.mes).split(' de ')[0].toLowerCase(), previstos = [], porDia = {};
  r.lista.forEach(x => {
    if (!x.it.motivos && R.statusDoItem(x.it, app.hoje) === 'previsto') { previstos.push(x); return; }
    const d = R.ehData(x.it.data) ? x.it.data : '0000-00-00';
    (porDia[d] = porDia[d] || []).push(x);
  });
  const maisNovo = (a, b) => String(b.it.criadoEm || '9999').localeCompare(String(a.it.criadoEm || '9999'));
  let h = Object.keys(porDia).sort().reverse().map(d => grupo(app, d === '0000-00-00' ? 'Sem data' : rotuloDoDia(d, app.hoje), porDia[d].sort(maisNovo))).join('');
  if (previstos.length) {
    previstos.sort((a, b) => (a.it.data < b.it.data ? -1 : 1));
    h += grupo(app, app.mes < app.hoje.slice(0, 7) ? 'Falta confirmar' : 'Ainda vai acontecer', previstos, { sub: it => esc(quandoVem(app, it) + ' · ' + it.conta) });
  }
  if (!h) {
    const nada = f.grupo === 'entradas' ? 'Nada entrou' : f.grupo === 'saidas' ? 'Nada saiu' : f.grupo === 'contas' ? 'Nada passou de uma conta para outra' : 'Nenhum lançamento';
    h = `<div class="nada"><p>${r.busca ? `Nada com \u201C${esc(f.busca.trim())}\u201D em ${esc(mes)}` : nada + ' em ' + esc(mes)}${filtrosLigados(f).length ? (r.busca ? ', com esses filtros' : ' com esses filtros') : ''}.</p>${temRecorte(f) ? '<button class="botao-borda" data-acao="limpar">Ver tudo</button>' : ''}</div>`;
  }
  if (r.voltou.length) h += grupo(app, 'Voltou de um gasto', r.voltou, { semTotal: true, nota: '<p class="nota-grupo">Já está descontado das saídas, por isso não soma aqui.</p>' });
  return h;
}

/* ------------------------------------------- as abas, a busca e os filtros */

// Os filtros da folha que estão ligados, com o nome que aparece na etiqueta.
function filtrosLigados(f) {
  const ligados = ['categoria', 'nome', 'conta', 'pessoa'].filter(k => f[k]).map(k => [k, f[k]]);
  if (f.grupo === 'contas') ligados.push(['grupo', 'Entre contas']);
  return ligados;
}
const temRecorte = f => !!(f.grupo || (f.busca && f.busca.trim()) || filtrosLigados(f).length);

function abas(app, r) {
  const atual = app.filtros.grupo || '';
  const aba = (chave, nome, icone, texto) => `<button class="${chave || 'tudo'}" data-acao="grupo" data-grupo="${chave}" aria-pressed="${atual === chave}"><span>${icone}${nome}</span><strong class="num">${texto}</strong></button>`;
  return aba('', 'Tudo', '', r.total === 1 ? '1 item' : r.total + ' itens') + aba('entradas', 'Entradas', ICONE.entra, moeda(r.entrou)) + aba('saidas', 'Saídas', ICONE.sai, moeda(r.saiu));
}

function etiquetas(app) {
  return filtrosLigados(app.filtros).map(([k, t]) => `<button class="chip ativo" data-acao="tirar" data-chave="${k}" aria-label="Tirar o filtro ${esc(t)}">${esc(t)}${ICONE.fechar}</button>`).join('');
}

function botaoFiltrar(app) {
  const n = filtrosLigados(app.filtros).length;
  return `${ICONE.filtro}Filtrar${n ? `<b class="num">${n}</b>` : ''}`;
}

export function render(app) {
  const r = recorte(app), busca = app.filtros.busca || '';
  return `<div class="tela com-ceu">
    ${ceu(linhaMesVisao(app), { classe: 'ceu-lanc', rotulo: 'Mês', casa: true })}
    <h1 class="oculto">Lançamentos</h1>
    <div class="quais" role="group" aria-label="O que aparece na lista">${abas(app, r)}</div>
    <div class="papel lancamentos">
      ${app.linhaSituacao()}
      <div class="procura">
        <label class="busca">${ICONE.lupa}<span class="oculto">Buscar</span><input data-campo="busca" type="search" enterkeyhint="search" autocomplete="off" placeholder="Nome ou valor" value="${esc(busca)}">
          <button type="button" class="limpa" data-acao="limpar-busca" aria-label="Limpar a busca"${busca ? '' : ' hidden'}>${ICONE.fechar}</button></label>
        <button class="filtrar" data-acao="filtrar">${botaoFiltrar(app)}</button>
      </div>
      <div class="etiquetas">${etiquetas(app)}</div>
      ${notaAntesDoPonto(app)}
      <div class="dias">${corpo(app, r)}</div>
      <div class="noutros"></div>
    </div>
  </div>`;
}

export function aoMontar(app, raiz) {
  procurarFora(app);
  // Presa no alto, a barra ganha um fundo atrás, para a lista não aparecer por cima dela.
  const barra = raiz.querySelector('.quais');
  if (window.IntersectionObserver) new IntersectionObserver(([e]) => barra.classList.toggle('presa', !e.isIntersecting), { rootMargin: '-44px 0px 0px' }).observe(raiz.querySelector('.ceu'));
}

// Quem está digitando na busca não pode perder o teclado: quando os dados mudam
// nessa hora, o app refaz só a lista (js/app.js chama "repintar").
export function digitando(raiz) { return !!raiz.querySelector('.busca input:focus'); }

export function repintar(app) {
  const papel = document.querySelector('.lancamentos');
  if (!papel) return;
  const r = recorte(app);
  // As abas ficam no lugar e só trocam de cor e de número, para a cor passar de uma à outra.
  const novas = document.createElement('div');
  novas.innerHTML = abas(app, r);
  document.querySelectorAll('.quais button').forEach((b, i) => {
    const n = novas.children[i], valor = b.querySelector('strong'), novo = n.querySelector('strong').textContent;
    b.setAttribute('aria-pressed', n.getAttribute('aria-pressed'));
    if (valor.textContent !== novo) valor.textContent = novo;
  });
  papel.querySelector('.filtrar').innerHTML = botaoFiltrar(app);
  papel.querySelector('.etiquetas').innerHTML = etiquetas(app);
  papel.querySelector('.limpa').hidden = !app.filtros.busca;
  papel.querySelector('.dias').innerHTML = corpo(app, r);
  procurarFora(app);
}

// Com a lista rolada, a troca de aba ou de filtro volta para o começo dela.
function trocar(app) {
  repintar(app);
  const papel = document.querySelector('.lancamentos'), abasEl = document.querySelector('.quais');
  const topo = papel.getBoundingClientRect().top + window.scrollY - abasEl.offsetHeight / 2;
  if (window.scrollY > topo) window.scrollTo(0, topo);
}

// O que a busca acha nos outros meses, com um toque para ir até lá. Espera a
// pessoa parar de digitar, porque olha todos os lançamentos.
let espera = 0;
function procurarFora(app) {
  clearTimeout(espera);
  const busca = semAcento(app.filtros.busca).trim(), lugar = document.querySelector('.noutros');
  if (!lugar) return;
  if (busca.length < 2) { lugar.innerHTML = ''; return; }
  espera = setTimeout(() => {
    const f = app.filtros, quem = app.quemVe, conta = contaDoExtrato(app, f), meses = {};
    app.ctx.linhas.forEach(l => {
      const m = String(l.data || '').slice(0, 7);
      if (m === app.mes || !R.ehMes(m) || !textoDe(l).includes(busca) || !doGrupo(f.grupo, comoAparece(app, l, conta))) return;
      if ((f.categoria && l.categoria !== f.categoria) || (f.nome && l.nome !== f.nome) || (f.pessoa && l.deQuem !== f.pessoa) || (f.conta && l.conta !== f.conta && l.destino !== f.conta)) return;
      if (quem && !((l.tipo === 'despesa' || l.tipo === 'receita') && (quem === 'Eduardo' ? l._e : l._g)) && l._dono !== quem && l._destDono !== quem) return;
      meses[m] = (meses[m] || 0) + 1;
    });
    const achou = Object.keys(meses).sort().reverse().slice(0, 8);
    lugar.innerHTML = achou.length ? `<p class="lbl">Também tem em</p><div class="pilulas">${achou.map(m => {
      const [nome, ano] = nomeMes(m).split(' de ');
      return `<button class="pilula" data-acao="ver-mes" data-mes="${esc(m)}">${esc(maiuscula(nome) + (ano === app.hoje.slice(0, 4) ? '' : ' ' + ano))} <span class="num">${meses[m]}</span></button>`;
    }).join('')}</div>` : '';
  }, 300);
}

let ritmo = 0;
export function aoDigitar(app, alvo) {
  if (alvo.dataset.campo !== 'busca' || app.filtros.busca === alvo.value) return;
  if (alvo.value) app.filtros.busca = alvo.value; else delete app.filtros.busca;
  // Uma passada por quadro da tela, mesmo que cheguem várias letras juntas.
  cancelAnimationFrame(ritmo);
  ritmo = requestAnimationFrame(() => repintar(app));
}

export const acoes = {
  grupo(app, alvo) {
    const g = alvo.dataset.grupo;
    // Tocar de novo na aba ligada volta para tudo.
    if (!g || app.filtros.grupo === g) delete app.filtros.grupo; else app.filtros.grupo = g;
    trocar(app);
  },
  tirar(app, alvo) { delete app.filtros[alvo.dataset.chave]; trocar(app); },
  limpar(app) {
    app.filtros = {};
    const campo = document.querySelector('.busca input');
    if (campo) campo.value = '';
    trocar(app);
  },
  'limpar-busca'(app) {
    delete app.filtros.busca;
    const campo = document.querySelector('.busca input');
    campo.value = '';
    campo.focus();
    trocar(app);
  },
  filtrar(app) {
    const f = Object.assign({}, app.filtros), ctx = app.ctx;
    const opcao = (chave, valor, texto, icone = '') => `<button class="chip" data-acao="escolher" data-chave="${chave}" data-valor="${esc(valor)}" aria-pressed="${f[chave] === valor}">${icone}${esc(texto)}</button>`;
    const parte = (titulo, botoes) => `<div class="parte"><p class="lbl forte">${titulo}</p><div class="opcoes-chip">${botoes}</div></div>`;
    const el = app.abrirFolha({
      html: `<h2>Filtrar</h2>
        ${parte('Categoria', ctx.listaCategorias.filter(c => c.ativa !== false || f.categoria === c.nome).map(c => opcao('categoria', c.nome, c.nome, iconeDaCategoria(c.nome, c.tipo))).join(''))}
        ${parte('Conta ou cartão', listaDeContas(app, null, true).map(c => opcao('conta', c.valor, c.texto)).join(''))}
        ${parte('De quem é', ['Casal', 'Eduardo', 'Geovana'].map(p => opcao('pessoa', p, p)).join(''))}
        ${parte('Transferências, acertos e faturas pagas', opcao('grupo', 'contas', 'Só entre contas', ICONE.troca))}
        <div class="botoes rodape-folha"><button class="botao-borda" data-acao="nenhum">Limpar</button><button class="botao medio" data-acao="ver"></button></div>`,
      acoes: {
        escolher: alvo => {
          const { chave, valor } = alvo.dataset;
          if (f[chave] === valor) delete f[chave]; else f[chave] = valor;
          mostrar();
        },
        nenhum: () => { ['categoria', 'conta', 'pessoa', 'nome'].forEach(k => delete f[k]); if (f.grupo === 'contas') delete f.grupo; mostrar(); },
        ver: () => { app.filtros = f; app.fecharFolha(); trocar(app); }
      }
    });
    function mostrar() {
      el.querySelectorAll('[data-acao="escolher"]').forEach(b => b.setAttribute('aria-pressed', String(f[b.dataset.chave] === b.dataset.valor)));
      const n = recorte(app, f).lista.length;
      el.querySelector('[data-acao="ver"]').textContent = n ? 'Ver ' + quantos(n) : 'Ver a lista vazia';
      el.querySelector('[data-acao="nenhum"]').disabled = !filtrosLigados(f).length;
    }
    mostrar();
  }
};
