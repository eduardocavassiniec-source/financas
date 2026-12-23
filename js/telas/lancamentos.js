// Lançamentos do mês, por dia, com filtros. Os previstos ficam num grupo próprio.

import { R, esc, moeda, ICONE, rotuloDoDia } from '../formato.js';
import { linhaMesVisao, itemLista, listaDeContas, notaAntesDoPonto, complementoDaConta } from './comum.js';

// Chave, nome no botão (curto, para os quatro caberem a partir de 360) e nome na folha.
const FILTROS = [['categoria', 'Categoria', 'categoria'], ['nome', 'Nome', 'nome'], ['pessoa', 'Pessoa', 'pessoa'], ['conta', 'Conta', 'conta ou cartão']];

function chips(app) {
  return `<div class="chips" role="group" aria-label="Filtros">${FILTROS.map(([k, t]) => {
    const v = app.filtros[k];
    return v
      ? `<button class="chip ativo" data-acao="filtro" data-chave="${k}">${esc(v)}<span aria-hidden="true" style="margin-left:2px">${ICONE.fechar}</span></button>`
      : `<button class="chip" data-acao="filtro" data-chave="${k}">${t}${ICONE.baixo}</button>`;
  }).join('')}</div>`;
}

export function render(app) {
  const ctx = app.ctx;
  const itens = R.lancamentosDoMes(ctx, app.mes, app.filtros, app.quemVe);
  const efetivados = [], previstos = [];
  itens.forEach(it => (!it.motivos && R.statusDoItem(it, app.hoje) === 'previsto' ? previstos : efetivados).push(it));
  efetivados.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : String(b.criadoEm || '9999').localeCompare(String(a.criadoEm || '9999'))));
  previstos.sort((a, b) => (a.data < b.data ? -1 : 1));
  const gastos = itens.filter(it => it.tipo === 'despesa' && !it.motivos)
    .reduce((s, it) => s + (app.quemVe ? (app.quemVe === 'Eduardo' ? it._e : it._g) : it._c), 0);
  const porDia = {};
  efetivados.forEach(it => { const d = R.ehData(it.data) ? it.data : '0000-00-00'; (porDia[d] = porDia[d] || []).push(it); });
  let corpo = Object.keys(porDia).sort().reverse().map(d => `<div class="grupo"><p class="lbl">${d === '0000-00-00' ? 'Sem data' : rotuloDoDia(d, app.hoje)}</p>
    <div class="lista">${porDia[d].map(it => itemLista(app, it)).join('')}</div></div>`).join('');
  if (previstos.length) {
    corpo += `<div class="grupo"><p class="lbl">Previstos no mês</p><div class="lista">${previstos.map(it => {
      let quando;
      if (it.planejado) quando = (it._ehCartao ? 'no cartão, ' : '') + R.dataCurta(it.data);
      else if (it._ehCartao) quando = 'no cartão, ' + R.dataCurta(it.data);
      else if (it.auto) quando = 'entra sozinha em ' + R.dataCurta(it.data);
      else if (it.tipo === 'receita') quando = (it.data < app.hoje ? 'era para ' : 'recebe ') + R.dataCurta(it.data);
      else if (it.tipo === 'despesa') quando = (it.data < app.hoje ? 'venceu ' : 'vence ') + R.dataCurta(it.data);
      else quando = R.dataCurta(it.data);
      return itemLista(app, it, { sub: esc(quando + ' · ' + it.conta) });
    }).join('')}</div></div>`;
  }
  if (!itens.length) corpo = `<p class="vazio">Nenhum lançamento ${Object.keys(app.filtros).length ? 'com esses filtros ' : ''}neste mês.</p>`;
  const n = itens.length;
  return `<div class="tela">
    <header class="cabeca"><h1>Lançamentos</h1>${linhaMesVisao(app)}${chips(app)}</header>
    ${app.linhaSituacao()}
    ${notaAntesDoPonto(app)}
    <p class="lbl" style="padding-left:4px">${n === 1 ? '1 lançamento' : n + ' lançamentos'} no mês, ${moeda(gastos)} em gastos</p>
    ${corpo}
  </div>`;
}

export const acoes = {
  filtro(app, alvo) {
    const chave = alvo.dataset.chave;
    if (app.filtros[chave]) { delete app.filtros[chave]; app.render(false); return; }
    const ctx = app.ctx;
    let opcoes = [];
    if (chave === 'categoria') opcoes = ctx.listaCategorias.map(c => c.nome);
    if (chave === 'nome') opcoes = R.nomesSugeridos(ctx).map(n => n.nome);
    if (chave === 'pessoa') opcoes = ['Casal', 'Eduardo', 'Geovana'];
    if (chave === 'conta') opcoes = listaDeContas(app).map(c => c.valor);
    const titulo = FILTROS.find(f => f[0] === chave)[2];
    app.abrirFolha({
      html: `<h2>Filtrar por ${titulo}</h2>${chave === 'nome' ? '<input class="entrada" data-folha="busca" placeholder="Buscar nome" autocomplete="off">' : ''}
        <div data-folha="lista">${opcoes.map(o => `<button class="opcao" data-acao="escolher" data-valor="${esc(o)}"><span>${esc(o)}${chave === 'conta' ? `<br><span class="lbl">${esc(complementoDaConta(ctx.contas[o] || ctx.cartoes[o]))}</span>` : ''}</span></button>`).join('')}</div>`,
      aoMontar: el => {
        const b = el.querySelector('[data-folha="busca"]');
        if (!b) return;
        b.addEventListener('input', () => {
          const t = b.value.trim().toLowerCase();
          el.querySelectorAll('[data-acao="escolher"]').forEach(x => { x.style.display = !t || x.dataset.valor.toLowerCase().includes(t) ? '' : 'none'; });
        });
      },
      acoes: {
        escolher: el => {
          app.filtros[chave] = el.dataset.valor;
          app.fecharFolha();
          app.render(false);
        }
      }
    });
  }
};
