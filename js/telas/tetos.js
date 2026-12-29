// Tetos do mês: quanto da receita de todo mês cada grupo de gastos pode usar, o que já está
// lançado em cada um e o Resto. Em "Mudar", as porcentagens e as categorias de cada teto.

import { R, esc, moeda, lerNumero, ICONE } from '../formato.js';
import { topoVolta, navegacaoMes, nadaAqui, emLista, opConfig } from './comum.js';

export function ehFormulario(app) { return app.rota === 'tetos-mudar'; }

const soNome = mes => R.nomeDoMes(mes).split(' de ')[0];
const porcento = v => String(v).replace('.', ',') + '%';
const NOMES_DA_TELA = ['resto', 'guardar'];

/* ---------------------------------------------------------- os tetos do mês */

// O cheio já saiu, o claro já está marcado, e o que passa do teto fica vermelho.
function barra(l) {
  const ef = Math.max(0, l.efetivado), pr = Math.max(0, l.previsto), escala = Math.max(ef + pr, l.limite, 1), pct = v => (v / escala * 100).toFixed(2) + '%';
  return `<span class="barra-mes" role="img" aria-label="${esc(l.pct + '% do teto')}"><span class="ef" style="width:${pct(ef)}"></span><span class="pr" style="width:${pct(pr)}"></span>${l.passou ? `<span class="passa" style="left:${pct(l.limite)}"></span><span class="marca" style="left:${pct(l.limite)}"></span>` : ''}</span>`;
}

function linhaTeto(app, l) {
  const sobra = l.nivel === 'passou' ? `<span class="passa-texto">passou ${moeda(l.passou)}</span>` : `<span${l.nivel === 'perto' ? ' class="perto-texto"' : ''}>sobram ${moeda(l.falta)}</span>`;
  const itens = l.categorias.map(c => `<button class="ma-item" data-acao="ir" data-rota="categoria/${esc(encodeURIComponent(c.nome))}"><span class="texto">${esc(c.nome)}</span><span class="num">${moeda(c.total)}</span></button>`).join('');
  return `<details class="ma-parte teto" data-parte="${esc(l.nome)}"${(app._tetosAbertos || {})[l.nome] ? ' open' : ''}><summary>
      <span class="cat-nome"><span>${esc(l.nome)} <span class="lbl">${l.vr ? 'o VR dos dois' : porcento(l.pctTeto)}</span></span><span class="chevron">${ICONE.baixo}</span></span>
      ${barra(l)}
      <span class="teto-conta lbl"><span class="num">${moeda(l.total)} de ${moeda(l.limite)}</span>${sobra}</span></summary>
    <div class="ma-itens">${itens || '<p class="lbl">Nada lançado ainda.</p>'}</div></details>`;
}

function doMes(app) {
  const t = R.tetosDoMes(app.ctx, app.mes), navegacao = `<div class="mes-visao">${navegacaoMes(app)}</div>`;
  if (!t) {
    const vem = app.ctx.config.tetos.find(x => x.desde > app.mes && x.grupos.length);
    return `<div class="tela sem-barra">${topoVolta('Tetos', 'inicio', '', navegacao)}
      ${nadaAqui(vem ? `Os tetos começam em ${R.nomeDoMes(vem.desde)}.` : `Nenhum teto em ${soNome(app.mes)}.`, vem ? '' : '<button class="botao-texto" data-acao="mudar-tetos">Criar os tetos</button>')}</div>`;
  }
  const rec = t.receita, temDois = t.linhas.some(l => l.efetivado) && t.linhas.some(l => l.previsto), linhas = vr => t.linhas.filter(l => l.vr === vr).map(l => linhaTeto(app, l)).join('');
  return `<div class="tela sem-barra">${topoVolta('Tetos', 'inicio', '<button class="botao-texto" data-acao="mudar-tetos">Mudar</button>', `${navegacao}
      <section class="resumo" aria-label="Receita de todo mês"><p class="rotulo">Receita de todo mês</p><p class="numero medio">${moeda(rec.semVR)}</p><p class="sub">${rec.soSalario ? 'os dois salários, sem 13º, férias e adiantamento' : 'o que se repete, sem o VR, 13º, férias e adiantamento'}</p></section>`)}
    <section class="cartao" aria-label="Tetos">
      ${temDois ? '<p class="legenda-cat"><span><span class="ponto ef"></span>já saiu</span><span><span class="ponto pr"></span>já marcado</span></p>' : ''}
      <div>${linhas(false)}
      <p class="ma-linha"><span>Guardar <span class="lbl">${porcento(rec.guardarPct)}</span></span><span class="num">${moeda(rec.guardar)}</span></p>
      ${linhas(true)}</div>
    </section></div>`;
}

/* ------------------------------------------------------------------- mudar */

// O que está sendo mudado, até salvar: começa pelo que vale no mês ou, antes do primeiro
// teto, pelo que vai valer. A porcentagem fica como foi digitada.
function rascunho(app) {
  if (!app.formTetos || app.formTetos.mes !== app.mes) {
    const t = R.tetosQueValem(app.ctx, app.mes) || app.ctx.config.tetos.find(x => x.desde > app.mes) || { grupos: [] };
    app.formTetos = { mes: app.mes, erro: '', grupos: t.grupos.map(g => ({ nome: g.nome, vr: g.vr, texto: g.vr ? '' : String(g.pct).replace('.', ','), categorias: g.categorias.slice() })) };
  }
  return app.formTetos;
}

const pctDe = g => Math.max(0, lerNumero(g.texto) || 0);
const comoGrupo = g => ({ nome: g.nome, vr: g.vr, pct: g.vr ? 0 : pctDe(g), categorias: g.categorias });
const junta = g => (g.categorias.length > 1 || g.categorias[0] !== g.nome ? emLista(g.categorias) + ' · ' : '');

// As partes que mudam enquanto alguém digita uma porcentagem.
function contas(app) {
  const f = rascunho(app), rec = R.receitaDeTodoMes(app.ctx, app.mes), resto = R.restoDosTetos(rec, f.grupos.map(comoGrupo));
  return { rec, resto: `as outras categorias · ${moeda(Math.max(0, resto.valor))}`, pct: porcento(resto.pct), falta: resto.pct < 0 ? -resto.pct : 0, de: g => junta(g) + moeda(Math.round(rec.semVR * pctDe(g) / 100)) };
}

function mudar(app) {
  const f = rascunho(app), c = contas(app), depois = app.ctx.config.tetos.find(x => x.desde > app.mes);
  // O nome de um teto é um botão, que abre a folha dele.
  const linha = (nome, sub, valor, dica = '', i = null) => `<div class="campo explicado teto-linha">${i === null ? '<span class="rot">' : `<button class="rot teto-nome" data-acao="editar-teto" data-i="${i}">`}<span>${esc(nome)}${i === null ? '' : ICONE.chevron}</span><span class="lbl"${dica}>${esc(sub)}</span></${i === null ? 'span' : 'button'}><span class="teto-pct">${valor}</span></div>`;
  const linhas = vr => f.grupos.map((g, i) => g.vr !== vr ? '' : vr ? linha(g.nome, junta(g) + 'o VR dos dois', `<span class="num">${moeda(c.rec.vr)}</span>`, '', i)
    : linha(g.nome, c.de(g), `<input class="texto num" inputmode="decimal" data-campo="pct" data-i="${i}" value="${esc(g.texto)}" placeholder="0" aria-label="${esc(g.nome)}, em %">%`, ` data-dica="teto-${i}"`, i)).join('');
  return `<div class="tela sem-barra">${topoVolta('Mudar os tetos', 'tetos')}
    <p class="explica">Vale de ${esc(soNome(app.mes))} em diante${depois ? `, também no lugar do que estava marcado para ${esc(R.nomeDoMes(depois.desde))}` : ''}. Os meses anteriores ficam como estavam.</p>
    ${f.erro ? `<p class="erro-texto">${esc(f.erro)}</p>` : ''}
    <div class="form">${linhas(false)}
      ${linha('Resto', c.resto, `<span class="num${c.falta ? ' passa-texto' : ''}" data-dica="resto-pct">${c.pct}</span>`, ' data-dica="resto"')}
      ${linha('Guardar', moeda(c.rec.guardar), `<span class="num">${porcento(c.rec.guardarPct)}</span>`)}
      ${linhas(true)}
      <button class="botao-texto" data-acao="novo-teto">Novo teto</button></div>
    <p class="explica">O Resto se ajusta sozinho para a soma fechar em 100% da receita sem o VR.</p>
  </div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar-tetos">Salvar</button></div></div>`;
}

// Criar ou mudar um teto: as categorias dele, o nome e se o limite é a porcentagem ou o VR.
function folhaTeto(app, i) {
  const f = rascunho(app), novo = i === undefined, g = novo ? { nome: '', vr: false, texto: '', categorias: [] } : f.grupos[i], outros = f.grupos.filter(x => x !== g), r = { vr: g.vr, categorias: g.categorias.slice() };
  const livres = app.ctx.listaCategorias.filter(c => c.tipo === 'despesa' && (c.ativa || r.categorias.includes(c.nome)) && !outros.some(x => x.categorias.includes(c.nome)));
  const el = app.abrirFolha({
    manter: true,
    html: `<h2>${novo ? 'Novo teto' : esc(g.nome)}</h2>
      <div class="parte"><p class="lbl forte">Categorias</p><div class="opcoes-chip">${livres.map(c => `<button class="chip" data-acao="escolher" data-nome="${esc(c.nome)}">${esc(c.nome)}</button>`).join('') || '<span class="lbl">Todas já estão em algum teto.</span>'}</div></div>
      <label class="campo-coluna"><span class="lbl forte">Nome</span><input class="entrada" data-folha="nome" value="${esc(g.nome)}" autocomplete="off"></label>
      ${outros.some(x => x.vr) ? '' : `<div class="parte"><p class="lbl forte">Limite</p><div class="seg" role="group"><button data-acao="limite" data-valor="">Porcentagem</button><button data-acao="limite" data-valor="vr">O VR dos dois</button></div></div>`}
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao medio" data-acao="pronto">${novo ? 'Criar' : 'Pronto'}</button>
      ${novo ? '' : '<button class="botao-texto perigo" data-acao="tirar">Tirar este teto</button>'}`,
    acoes: {
      // Enquanto ninguém escreve um nome, vale o da primeira categoria escolhida.
      escolher: alvo => {
        const n = alvo.dataset.nome, nome = el.querySelector('[data-folha="nome"]'), dela = !nome.value.trim() || nome.value === r.categorias[0];
        r.categorias = r.categorias.includes(n) ? r.categorias.filter(x => x !== n) : r.categorias.concat(n);
        if (dela) nome.value = r.categorias[0] || '';
        mostrar();
      },
      limite: alvo => { r.vr = !!alvo.dataset.valor; mostrar(); },
      pronto: () => {
        const nome = el.querySelector('[data-folha="nome"]').value.trim(), baixo = nome.toLowerCase();
        const erro = !r.categorias.length ? 'Escolha pelo menos uma categoria.' : !nome ? 'Falta o nome.'
          : NOMES_DA_TELA.includes(baixo) ? `${nome} já é uma linha desta tela. Escolha outro nome.` : outros.some(x => x.nome.toLowerCase() === baixo) ? 'Já existe um teto com esse nome.' : '';
        if (erro) { el.querySelector('[data-folha="erro"]').textContent = erro; return; }
        Object.assign(g, r, { nome });
        if (novo) f.grupos.push(g);
        fechar();
        // O teto novo ainda não tem porcentagem: o campo dele já abre para digitar.
        const campo = novo && !g.vr && document.querySelector(`.teto-pct input[data-i="${f.grupos.length - 1}"]`);
        if (campo) campo.focus();
      },
      tirar: () => { f.grupos.splice(i, 1); fechar(); }
    }
  });
  function fechar() { f.erro = ''; app.fecharFolha(); app.redesenhar(); }
  function mostrar() {
    el.querySelector('[data-folha="erro"]').textContent = '';
    el.querySelectorAll('[data-acao="escolher"]').forEach(b => b.setAttribute('aria-pressed', String(r.categorias.includes(b.dataset.nome))));
    el.querySelectorAll('[data-acao="limite"]').forEach(b => b.setAttribute('aria-pressed', String(!!b.dataset.valor === r.vr)));
  }
  mostrar();
}

function validar(app, f) {
  for (const g of f.grupos.filter(x => !x.vr)) {
    const v = lerNumero(g.texto);
    if (v === null || v <= 0 || v > 100) return `Digite a porcentagem de ${g.nome}, de 1 a 100.`;
  }
  const c = contas(app);
  return c.falta ? `A soma passa de 100% em ${porcento(c.falta)}. Diminua algum teto.` : '';
}

/* ------------------------------------------------------------------- a tela */

export const render = app => (app.rota === 'tetos-mudar' ? mudar(app) : doMes(app));

export function aoMontar(app, raiz) {
  raiz.querySelectorAll('.teto').forEach(d => d.addEventListener('toggle', () => { (app._tetosAbertos = app._tetosAbertos || {})[d.dataset.parte] = d.open; }));
}

export function aoDigitar(app, alvo) {
  const f = app.formTetos, i = +alvo.dataset.i;
  if (!f || alvo.dataset.campo !== 'pct') return;
  f.grupos[i].texto = alvo.value;
  const c = contas(app), dica = nome => document.querySelector(`[data-dica="${nome}"]`);
  dica('teto-' + i).textContent = c.de(f.grupos[i]);
  dica('resto').textContent = c.resto;
  dica('resto-pct').textContent = c.pct;
  dica('resto-pct').classList.toggle('passa-texto', !!c.falta);
}

export const acoes = {
  'mudar-tetos'(app) { app.formTetos = null; app.ir('tetos-mudar'); },
  'novo-teto'(app) { folhaTeto(app); },
  'editar-teto'(app, alvo) { folhaTeto(app, +alvo.dataset.i); },
  'salvar-tetos'(app) {
    const f = rascunho(app);
    f.erro = validar(app, f);
    if (f.erro) { app.redesenhar(); window.scrollTo(0, 0); return; }
    const texto = R.trocarTetos(app.ctx, app.mes, f.grupos.map(comoGrupo)), igual = texto === R.escreverTetos(app.ctx.config.tetos);
    if (!igual) app.salvar([opConfig('tetos', texto, app.grupo())], 'Tetos salvos');
    app.formTetos = null;
    app.voltar('tetos');
  }
};
