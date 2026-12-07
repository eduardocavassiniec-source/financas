// Planejados: gastos que ainda vão acontecer, como a viagem de julho. Nascem
// desligados e só entram nas contas quando alguém liga. A lista separa os
// ligados, os desligados e os que já viraram lançamento; o formulário cria e
// edita. Sem a aba no script da planilha, a tela só mostra.

import { R, esc, moeda, dataBR, dataCurta, mesCurto, lerNumero } from '../formato.js';
import { topoVolta, opcoesSelect, listaDeContas } from './comum.js';
import * as Dados from '../dados.js';
import * as Acoes from '../acoes.js';

export function ehFormulario(app) { return app.rota === 'planejado'; }

function podeMexer() { return Dados.scriptConhece('planejados'); }

function dadosDaLinha(p) { return Dados.linhaDoServidor('planejados', p.codigo) || p._bruta; }

function rotuloQuem(p) {
  if (p.deQuem !== 'Casal') return p.deQuem;
  const pe = Math.round(p._fracE * 100);
  return pe === 50 ? 'Casal' : 'Casal ' + pe + '/' + (100 - pe);
}

// Duas linhas: "20/12/2026" e "Nubank Eduardo, em 6x", como em Falta pagar.
// O "de quem" só aparece quando não é o Casal meio a meio, que é o comum.
function descricao(p) {
  const quem = rotuloQuem(p);
  return `<span class="lbl">${esc(dataBR(p.data))}</span>
    <span class="lbl">${esc(p.conta + (p._n > 1 ? ', em ' + p._n + 'x' : '') + (quem === 'Casal' ? '' : ' · ' + quem))}</span>`;
}

// O que foi lançado ao confirmar: o lançamento, ou as parcelas da compra.
function lancadas(app, p) {
  return app.ctx.todas.filter(l => l.codigo === p.lancamento || (l.compra && l.compra === p.lancamento))
    .sort((a, b) => (a.data < b.data ? -1 : 1));
}

/* ------------------------------------------------------------------ lista */

function linha(app, p, mexe) {
  const passou = p.data < app.hoje;
  let tags = '';
  if (p._ligado && passou) tags += '<span class="tag alerta">atrasado</span>';
  if (!p._ligado && passou) tags += '<span class="tag alerta">data passou</span>';
  // Desligado com a data passada: mudar a data ou apagar, no lugar de ligar.
  const comChave = mexe && !(!p._ligado && passou);
  // O valor fica em cima e a chave embaixo dele, para o nome e a data terem espaço.
  const corpo = `<button class="item" data-acao="abrir" data-codigo="${esc(p.codigo)}"${mexe ? '' : ' disabled'}><span class="meio">
      <span class="nome">${esc(p.nome)}${tags}</span>${descricao(p)}</span>
      <span class="fim"><span class="num forte">${moeda(p._c)}</span>${comChave ? '<span class="lugar-chave"></span>' : ''}</span></button>`;
  if (!p._ligado && passou) {
    return `<div class="plan-linha passou">${corpo}${mexe ? `<div class="plan-botoes">
      <button class="botao-texto" data-acao="mudar-data" data-codigo="${esc(p.codigo)}">Mudar a data</button>
      <button class="botao-texto perigo" data-acao="apagar" data-codigo="${esc(p.codigo)}">Apagar</button></div>` : ''}</div>`;
  }
  const chave = mexe ? `<button class="chave-liga" role="switch" data-acao="ligar" data-codigo="${esc(p.codigo)}" aria-checked="${p._ligado}" aria-label="${esc((p._ligado ? 'Desligar ' : 'Ligar ') + p.nome)}"><span></span></button>` : '';
  return `<div class="plan-linha">${corpo}${chave}</div>`;
}

function linhaLancado(app, p) {
  const ls = lancadas(app, p);
  const real = ls.reduce((s, l) => s + R.cent(l.valor), 0);
  const quando = ls.length ? 'lançado em ' + dataBR(ls[0].data) : 'lançado';
  return `<div class="plan-linha"><button class="item" data-acao="abrir-lancado" data-codigo="${esc(p.codigo)}"><span class="meio">
      <span class="nome">${esc(p.nome)}</span><span class="lbl">${esc(quando)}</span><span class="lbl">planejado ${moeda(p._c)}</span></span>
      <span class="fim"><span class="num forte">${moeda(real)}</span></span></button></div>`;
}

function lista(app) {
  const ctx = app.ctx, mexe = podeMexer();
  const porData = (a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  const ligados = ctx.planejados.filter(p => p._ligado && !p._lancado).sort(porData);
  const desligados = ctx.planejados.filter(p => !p._ligado && !p._lancado).sort(porData);
  const feitos = ctx.planejados.filter(p => p._lancado).sort((a, b) => -porData(a, b));
  const comProblema = ctx.todosPlanejados.filter(p => p.motivos);
  let h = '';
  if (ligados.length) h += `<div class="grupo"><p class="lbl">Ligados, entram nas contas</p><div class="lista">${ligados.map(p => linha(app, p, mexe)).join('')}</div></div>`;
  if (desligados.length) h += `<div class="grupo"><p class="lbl">Desligados, fora das contas</p><div class="lista">${desligados.map(p => linha(app, p, mexe)).join('')}</div></div>`;
  if (comProblema.length) {
    h += `<div class="grupo"><p class="lbl">Com problema na planilha</p><div class="lista">${comProblema.map(p => `<button class="item" data-acao="abrir" data-codigo="${esc(p.codigo)}"${mexe && p.codigo ? '' : ' disabled'}>
      <span class="meio"><span class="nome">${esc(p.nome || '(sem nome)')}<span class="tag erro">problema</span></span><span class="lbl">${esc(p.motivos.join('; '))}</span></span></button>`).join('')}</div></div>`;
  }
  if (feitos.length) h += `<div class="grupo"><p class="lbl">Já viraram lançamento</p><div class="lista">${feitos.map(p => linhaLancado(app, p)).join('')}</div></div>`;
  if (!h) h = `<p class="vazio">Nenhum planejado ainda.${mexe ? ' Toque em Novo para criar o primeiro.' : ''}</p>`;
  return h;
}

/* ------------------------------------------------------------ formulário */

function abrirForm(app, codigo) {
  const ctx = app.ctx;
  const p = codigo === 'novo' ? null : ctx.todosPlanejados.find(x => x.codigo === codigo) || null;
  const b = p ? dadosDaLinha(p) || {} : {};
  app.formPlan = {
    codigo: p ? p.codigo : '', original: p, nome: b.nome || '', categoria: b.categoria || '',
    valor: R.ehNumero(b.valor) ? String(b.valor.toFixed(2)).replace('.', ',') : '',
    data: R.ehData(b.data) ? b.data : '', conta: b.conta || '',
    parcelas: R.ehNumero(b.parcelas) && b.parcelas >= 1 ? String(b.parcelas) : '1',
    deQuem: ['Casal', 'Eduardo', 'Geovana'].includes(b.deQuem) ? b.deQuem : 'Casal',
    pct: b.deQuem === 'Casal' && R.ehNumero(b.pctE) ? String(b.pctE).replace('.', ',') : String(ctx.config.divisaoPadrao),
    obs: b.obs || '', ligado: b.ligado === 'sim', erro: ''
  };
}

function contaObj(app, nome) { return app.ctx.contas[nome] || app.ctx.cartoes[nome] || null; }

// "R$ 750,00 cada, a primeira / na fatura de jan/2027", em duas linhas, como no Lançar.
function dicaParcelas(app, f) {
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || !R.ehData(f.data)) return '';
  const fat = R.faturaDaData(c, f.data);
  const n = parseInt(f.parcelas, 10);
  const v = lerNumero(f.valor);
  if (n > 1 && v !== null && v > 0) return esc(moeda(Math.floor(R.cent(v) / n)) + ' cada, a primeira') + '<br>' + esc('na fatura de ' + mesCurto(fat));
  return esc('na fatura de ' + mesCurto(fat));
}

function formulario(app) {
  const f = app.formPlan, ctx = app.ctx;
  const novo = !f.codigo;
  const cats = ctx.listaCategorias.filter(c => c.tipo === 'despesa' && (c.ativa || c.nome === f.categoria)).map(c => c.nome);
  const contas = listaDeContas(app, () => true);
  if (f.conta && !contas.some(c => c.valor === f.conta)) contas.push({ valor: f.conta, texto: f.conta });
  const cartao = !!(contaObj(app, f.conta) || {}).ehCartao;
  const ajudaData = !f.data ? '' : f.data < app.hoje ? 'essa data já passou' : 'quando deve acontecer';
  let h = `<div class="tela sem-barra">${topoVolta(novo ? 'Novo planejado' : 'Planejado', 'planejados')}`;
  if (f.original && f.original.motivos) h += `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>`;
  if (f.original && f.original._lancado) h += `<p class="explica">Este planejado já virou lançamento, e mudar aqui não mexe no que foi lançado.</p>`;
  if (f.erro) h += `<p class="erro-texto">${esc(f.erro)}</p>`;
  h += `<div class="form branco">
      <div class="campo"><span class="rot">Nome</span><input class="texto" data-campo="nome" value="${esc(f.nome)}" placeholder="Viagem de julho, geladeira"></div>
      <div class="campo"><span class="rot">Valor estimado</span><input class="texto num" inputmode="decimal" data-campo="valor" value="${esc(f.valor)}" placeholder="0,00"></div>
      <label class="campo"><span class="rot">Categoria</span><span class="val"><span>${esc(f.categoria || 'Escolha')}</span></span><select class="sobre" data-campo="categoria">${opcoesSelect(cats, f.categoria, 'Escolha')}</select></label>
      <label class="campo"><span class="rot">Data</span><span class="val"><span>${f.data ? dataBR(f.data) : 'Escolha'}</span>${ajudaData ? `<span class="ajuda">${ajudaData}</span>` : ''}</span><input class="sobre" type="date" data-campo="data" value="${esc(f.data)}" aria-label="Data"></label>
      <label class="campo"><span class="rot">Conta ou cartão</span><span class="val"><span>${esc(f.conta || 'Escolha')}</span>${f.conta ? '' : '<span class="ajuda">no cartão, dá para parcelar</span>'}</span><select class="sobre" data-campo="conta">${opcoesSelect(contas, f.conta, 'Escolha')}</select></label>
      ${cartao ? `<div class="campo"><span class="rot">Parcelas<br><span class="lbl" data-dica="parcelas">${dicaParcelas(app, f)}</span></span><input class="texto num" inputmode="numeric" data-campo="parcelas" value="${esc(f.parcelas)}" style="flex:0 0 64px;width:64px"></div>` : ''}
    </div>
    <div class="form branco">
      <div class="campo"><span class="rot">De quem</span><div class="pilulas">${['Eduardo', 'Casal', 'Geovana'].map(p => `<button class="pilula" data-acao="dequem" data-valor="${p}" aria-pressed="${f.deQuem === p}">${p}</button>`).join('')}</div></div>
      ${f.deQuem === 'Casal' ? `<div class="campo"><span class="rot">% do Eduardo</span><input class="texto num" inputmode="decimal" data-campo="pct" value="${esc(f.pct)}"></div>` : ''}
      <div class="campo"><span class="rot">Observação</span><input class="texto" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional"></div>
    </div>
    ${f.original && f.original._lancado ? '' : `<div class="form branco">
      <div class="campo"><span class="rot">Ligado<br><span class="lbl">${f.ligado ? 'entra nas contas como previsto' : 'fora das contas até alguém ligar'}</span></span><button class="chave-liga" role="switch" data-acao="ligado" aria-checked="${f.ligado}" aria-label="Ligado"><span></span></button></div>
    </div>`}`;
  if (!novo) h += `<button class="botao-borda perigo" data-acao="apagar" data-codigo="${esc(f.codigo)}">Apagar o planejado</button>`;
  h += `</div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;
  return h;
}

export function render(app) {
  if (app.rota === 'planejado') {
    if (!podeMexer()) return `<div class="tela sem-barra">${topoVolta('Planejado', 'planejados')}<p class="explica">Os planejados chegam com a versão nova do script da planilha. Enquanto ela não for publicada, não dá para criar nem mudar.</p></div>`;
    if (!app.formPlan || app.formPlan._para !== app.partes[0]) { abrirForm(app, app.partes[0] || 'novo'); app.formPlan._para = app.partes[0]; }
    return formulario(app);
  }
  const mexe = podeMexer();
  const nota = mexe
    ? 'Um gasto que ainda vai acontecer, como a viagem de julho. Desligado, ele fica fora das contas. Ligado, entra como previsto no mês dele, com cada parcela na sua fatura quando é no cartão, e aparece em Falta pagar para confirmar o valor de verdade.'
    : 'Os planejados chegam com a versão nova do script da planilha. Enquanto ela não for publicada, não dá para criar nem ligar.';
  return `<div class="tela sem-barra">${topoVolta('Planejados', 'mais', mexe ? '<button class="botao-texto" data-acao="novo">Novo</button>' : '')}
    <p class="explica">${esc(nota)}</p>
    ${lista(app)}</div>`;
}

export function aoDigitar(app, alvo, ev) {
  const f = app.formPlan;
  if (!f) return;
  const campo = alvo.dataset.campo;
  if (['nome', 'valor', 'pct', 'obs', 'parcelas'].includes(campo)) {
    f[campo] = alvo.value;
    const dica = document.querySelector('[data-dica="parcelas"]');
    if (dica && (campo === 'valor' || campo === 'parcelas')) dica.innerHTML = dicaParcelas(app, f);
    return;
  }
  if (ev.type !== 'change') return;
  if (campo === 'data') { if (!alvo.value || R.ehData(alvo.value)) f.data = alvo.value; }
  else f[campo] = alvo.value;
  if (campo === 'conta' && !(contaObj(app, f.conta) || {}).ehCartao) f.parcelas = '1';
  app.redesenhar();
}

function validar(app, f) {
  if (!f.nome.trim()) return 'Falta o nome.';
  const v = lerNumero(f.valor);
  if (v === null || v <= 0) return 'Digite o valor estimado, por exemplo 2.500,00.';
  if (!f.categoria) return 'Escolha a categoria.';
  if (!R.ehData(f.data)) return 'Escolha a data.';
  if (!f.conta) return 'Escolha a conta ou o cartão.';
  const n = Number(f.parcelas);
  if (!(Number.isInteger(n) && n >= 1 && n <= 48)) return 'As parcelas vão de 1 a 48.';
  if (f.deQuem === 'Casal') { const p = lerNumero(f.pct); if (p === null || p < 0 || p > 100) return 'O % do Eduardo vai de 0 a 100.'; }
  return '';
}

function opsDoForm(app, f) {
  const cartao = !!(contaObj(app, f.conta) || {}).ehCartao;
  const dados = {
    nome: f.nome.trim(), categoria: f.categoria, valor: lerNumero(f.valor), data: f.data, conta: f.conta,
    parcelas: cartao ? Number(f.parcelas) : 1, deQuem: f.deQuem, pctE: f.deQuem === 'Casal' ? lerNumero(f.pct) : '',
    obs: f.obs.trim(), ligado: f.ligado ? 'sim' : 'não'
  };
  const g = app.grupo();
  if (!f.original) return [Dados.op.inserir('planejados', Object.assign({ codigo: R.novoCodigo('P'), lancamento: '' }, dados), g)];
  return [Dados.op.alterar('planejados', f.codigo, Object.assign({}, dadosDaLinha(f.original), dados), g)];
}

/* ------------------------------------------------------------------ ações */

function planejado(app, codigo) { return app.ctx.todosPlanejados.find(p => p.codigo === codigo) || null; }

// Mesmo dia, no primeiro mês em que a data ainda não passou.
function proximaData(data, hoje) {
  let d = data, k = 0;
  while (d < hoje && k < 600) d = R.somaMeses(data, ++k);
  return d;
}

function mudarData(app, p) {
  let data = proximaData(p.data, app.hoje);
  app.abrirFolha({
    manter: true,
    html: `<div><h2>Mudar a data</h2><p class="lbl">${esc(p.nome)} · era para ${esc(dataBR(p.data))}</p></div>
      <div class="form"><label class="campo"><span class="rot">Nova data</span>
        <span class="val"><span data-folha="data-texto">${esc(dataBR(data))}</span></span>
        <input class="sobre" type="date" data-folha="data" value="${esc(data)}" aria-label="Nova data"></label></div>
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="sim">Salvar</button>`,
    aoMontar: el => {
      el.querySelector('[data-folha="data"]').addEventListener('change', ev => {
        if (!R.ehData(ev.target.value)) return;
        data = ev.target.value;
        el.querySelector('[data-folha="data-texto"]').textContent = dataBR(data);
        el.querySelector('[data-folha="erro"]').textContent = '';
      });
    },
    acoes: {
      sim: (alvo, ev, el) => {
        if (!R.ehData(data) || data < app.hoje) { el.querySelector('[data-folha="erro"]').textContent = 'Escolha uma data de hoje em diante.'; return; }
        app.fecharFolha();
        app.salvar([Dados.op.alterar('planejados', p.codigo, Object.assign({}, dadosDaLinha(p), { data }), app.grupo())], 'Data mudada para ' + dataCurta(data));
      }
    }
  });
}

function apagar(app, p) {
  app.abrirFolha({
    html: `<h2>Apagar ${esc(p.nome || 'o planejado')}?</h2><p class="explica">O planejado sai da lista e da planilha.${p._lancado ? ' O que já foi lançado fica como está.' : ''} Logo depois, dá para desfazer por alguns segundos.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio perigo" data-acao="sim">Apagar</button></div>`,
    acoes: {
      sim: () => {
        app.fecharFolha();
        const copia = Object.assign({}, dadosDaLinha(p));
        app.salvar([Dados.op.apagar('planejados', p.codigo, app.grupo())]);
        if (app.rota === 'planejado') { app.formPlan = null; app.voltar('planejados'); }
        app.recado('Planejado apagado', 6000, {
          rotulo: 'Desfazer',
          fazer: () => { app.salvar([Dados.op.inserir('planejados', copia, app.grupo())], 'Voltou'); }
        });
      }
    }
  });
}

// Planejado que já virou lançamento: ver o lançamento ou tirar da lista.
function folhaDoLancado(app, p) {
  const ls = lancadas(app, p);
  const real = ls.reduce((s, l) => s + R.cent(l.valor), 0);
  const quando = ls.length ? 'Lançado em ' + dataBR(ls[0].data) + ' por ' + moeda(real) + (ls.length > 1 ? ', em ' + ls.length + ' parcelas' : '') : 'Lançado';
  app.abrirFolha({
    html: `<div><h2>${esc(p.nome)}</h2><p class="lbl">${esc(quando)}. O planejado era ${moeda(p._c)} para ${esc(dataBR(p.data))}.</p></div>
      <div style="display:flex;flex-direction:column;gap:10px">
        ${ls.length ? '<button class="botao-borda" data-acao="ver" style="width:100%">Ver o lançamento</button>' : ''}
        ${podeMexer() ? '<button class="botao-borda perigo" data-acao="tirar" style="width:100%">Tirar da lista</button>' : ''}
      </div>`,
    acoes: {
      ver: () => { app.fecharFolha(); Acoes.folhaDoItem(app, ls[0].codigo); },
      tirar: () => apagar(app, p)
    }
  });
}

export const acoes = {
  novo(app) { app.formPlan = null; app.ir('planejado/novo'); },
  abrir(app, alvo) { app.formPlan = null; app.ir('planejado/' + encodeURIComponent(alvo.dataset.codigo)); },
  'abrir-lancado'(app, alvo) { const p = planejado(app, alvo.dataset.codigo); if (p) folhaDoLancado(app, p); },
  ligar(app, alvo) {
    const p = planejado(app, alvo.dataset.codigo);
    if (!p || !podeMexer()) return;
    const liga = !p._ligado;
    app.salvar([Dados.op.alterar('planejados', p.codigo, Object.assign({}, dadosDaLinha(p), { ligado: liga ? 'sim' : 'não' }), app.grupo())],
      liga ? 'Planejado ligado, entra nas contas' : 'Planejado desligado');
  },
  'mudar-data'(app, alvo) { const p = planejado(app, alvo.dataset.codigo); if (p) mudarData(app, p); },
  apagar(app, alvo) { const p = planejado(app, alvo.dataset.codigo); if (p) apagar(app, p); },
  dequem(app, alvo) { app.formPlan.deQuem = alvo.dataset.valor; app.redesenhar(); },
  ligado(app) { app.formPlan.ligado = !app.formPlan.ligado; app.redesenhar(); },
  salvar(app) {
    const f = app.formPlan;
    if (!f) return;
    f.erro = validar(app, f);
    if (f.erro) { app.redesenhar(); window.scrollTo(0, 0); return; }
    app.salvar(opsDoForm(app, f), f.original ? 'Planejado salvo' : (f.ligado ? 'Planejado criado e ligado' : 'Planejado criado, desligado'));
    app.formPlan = null;
    app.voltar('planejados');
  }
};
