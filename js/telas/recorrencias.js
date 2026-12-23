// Recorrências: a lista das regras e o formulário de uma regra.

import { R, esc, moeda, dataBR, dataCurta, lerNumero } from '../formato.js';
import { campoValor, paraCampo } from '../valor.js';
import { apagarRecorrencia } from '../acoes.js';
import { topoVolta, opcoesSelect, listaDeContas } from './comum.js';

export const formulario = false;

function proxima(app, rec) {
  const ate = R.somaDias(app.hoje, 800);
  const d = R.ocorrencias(rec, app.hoje, ate)[0];
  return d || '';
}

function descricaoRegra(rec) {
  const quando = rec.frequencia === 'anual' ? 'todo ano em ' + dataCurta(rec.inicio) : 'todo dia ' + (+rec.inicio.slice(8, 10));
  let quem = rec.deQuem;
  if (rec.deQuem === 'Casal') {
    const pe = Math.round(rec._fracE * 100);
    quem = pe === 50 ? 'Casal' : 'Casal ' + pe + '/' + (100 - pe);
  }
  return quando + ' · ' + rec.conta + ' · ' + quem;
}

export function ehFormulario(app) { return app.rota === 'recorrencia'; }

// Primeira data a partir de "d" que cai no dia (e no mês, na anual) da regra.
function primeiraDataDesde(d, inicio, frequencia) {
  const dia = +inicio.slice(8, 10);
  if (frequencia === 'anual') {
    let x = R.dataNoMes(d.slice(0, 4) + '-' + inicio.slice(5, 7), dia);
    if (x < d) x = R.dataNoMes((+d.slice(0, 4) + 1) + '-' + inicio.slice(5, 7), dia);
    return x;
  }
  const x = R.dataNoMes(R.mesDe(d), dia);
  return x >= d ? x : R.dataNoMes(R.somaMesesAoMes(R.mesDe(d), 1), dia);
}

function lista(app) {
  const ctx = app.ctx;
  const ativas = ctx.recs.filter(r => !r.fim || r.fim >= app.hoje).map(r => ({ r, p: proxima(app, r) }))
    .sort((a, b) => (a.p || '9') < (b.p || '9') ? -1 : 1);
  const encerradas = ctx.recs.filter(r => r.fim && r.fim < app.hoje);
  const comProblema = ctx.todasRecs.filter(r => r.motivos);
  const item = (r, sub, valor) => `<button class="item" data-acao="abrir" data-codigo="${esc(r.codigo)}"><span class="meio">
      <span class="nome">${esc(r.nome)}${r.valorE === 'estimado' ? '<span class="tag">estimado</span>' : ''}${r._ehCartao ? '<span class="tag">cartão</span>' : ''}${r._auto ? '<span class="tag">entra sozinha</span>' : ''}${r.tipo === 'receita' ? '<span class="tag verde">receita</span>' : ''}</span>
      <span class="lbl">${esc(sub)}</span></span><span class="fim"><span class="num forte">${valor}</span></span></button>`;
  let h = `<div class="grupo"><p class="lbl">Ativas</p><div class="lista">${ativas.map(({ r, p }) =>
    item(r, descricaoRegra(r) + (p ? ' · próxima ' + dataCurta(p) : ''), moeda(R.valorEstimado(ctx, r)))).join('') || '<p class="vazio" style="padding:12px 14px">Nenhuma recorrência ainda.</p>'}</div></div>`;
  if (comProblema.length) h += `<div class="grupo"><p class="lbl">Com problema na planilha</p><div class="lista">${comProblema.map(r => item(r, r.motivos.join('; '), '')).join('')}</div></div>`;
  if (encerradas.length) h += `<div class="grupo"><p class="lbl">Encerradas</p><div class="lista">${encerradas.map(r => item(r, 'até ' + dataBR(r.fim) + ' · ' + r.conta, moeda(R.cent(r.valor)))).join('')}</div></div>`;
  return h;
}

/* ------------------------------------------------------------ formulário */

function abrirForm(app, codigo) {
  const ctx = app.ctx;
  const rec = codigo === 'nova' ? null : (ctx.recsPorCodigo[codigo] || ctx.todasRecs.find(r => r.codigo === codigo));
  const b = rec ? (rec._bruta || rec) : {};
  app.formRec = {
    codigo: rec ? rec.codigo : '', original: rec, nome: b.nome || '', tipo: b.tipo || 'despesa',
    valor: paraCampo(b.valor), estimado: b.valorE === 'estimado',
    categoria: b.categoria || '', conta: b.conta || '', deQuem: b.deQuem || 'Casal',
    pct: b.deQuem === 'Casal' && R.ehNumero(b.pctE) ? String(b.pctE).replace('.', ',') : String(ctx.config.divisaoPadrao),
    frequencia: b.frequencia || 'mensal', inicio: R.ehData(b.inicio) ? b.inicio : app.hoje, fim: R.ehData(b.fim) ? b.fim : '',
    obs: b.obs || '', apartir: rec && !rec.motivos ? (proxima(app, rec) || app.hoje) : app.hoje, erro: '',
    automatica: b.automatica === 'sim', mexeuAuto: !!rec
  };
}

// Receita nova fica com o dono da conta, enquanto ninguém mexer no "de quem".
function deQuemDaReceita(app, f) {
  if (f.original || f.tipo !== 'receita' || f.mexeuDeQuem) return;
  const c = app.ctx.contas[f.conta];
  if (c) f.deQuem = c.dono;
}

// Na conta, com valor fixo, a recorrência pode entrar sozinha na data.
function podeEntrarSozinha(app, f) { return !!f.conta && !app.ctx.cartoes[f.conta] && !f.estimado; }

function formulario_(app) {
  const f = app.formRec, ctx = app.ctx;
  const nova = !f.codigo;
  const cats = ctx.listaCategorias.filter(c => c.tipo === f.tipo && (c.ativa || c.nome === f.categoria)).map(c => c.nome);
  const contas = listaDeContas(app, (c, cartao) => f.tipo === 'despesa' || !cartao);
  const temLinhas = f.original && (ctx.porRecTodas[f.codigo] || []).length > 0;
  let h = `<div class="tela sem-barra">${topoVolta(nova ? 'Nova recorrência' : 'Recorrência', 'recorrencias')}`;
  if (f.original && f.original.motivos) h += `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>`;
  if (f.erro) h += `<p class="erro-texto">${esc(f.erro)}</p>`;
  h += `<div class="seg pequeno" role="group" aria-label="Tipo"><button data-acao="tipo" data-valor="despesa" aria-pressed="${f.tipo === 'despesa'}">Despesa</button><button data-acao="tipo" data-valor="receita" aria-pressed="${f.tipo === 'receita'}">Receita</button></div>
    <div class="form branco">
      <div class="campo"><span class="rot">Nome</span><input class="texto" data-campo="nome" value="${esc(f.nome)}" placeholder="Aluguel, Netflix, Salário"></div>
      <div class="campo"><span class="rot">Valor</span>${campoValor({ classe: 'texto num', atributos: 'data-campo="valor"', valor: f.valor })}</div>
      <div class="campo"><span class="rot">O valor varia<br><span class="lbl">usa a média dos últimos 12 meses</span></span><button class="chave-liga" role="switch" data-acao="estimado" aria-checked="${f.estimado}" aria-label="O valor varia"><span></span></button></div>
      <label class="campo"><span class="rot">Categoria</span><span class="val"><span>${esc(f.categoria || 'Escolha')}</span></span><select class="sobre" data-campo="categoria">${opcoesSelect(cats, f.categoria, 'Escolha')}</select></label>
      <label class="campo"><span class="rot">Conta ou cartão</span><span class="val"><span>${esc(f.conta || 'Escolha')}</span><span class="ajuda">${f.conta && ctx.cartoes[f.conta] ? 'no cartão entra sozinha na data' : (podeEntrarSozinha(app, f) && f.automatica ? 'entra sozinha na data' : 'na conta fica prevista até alguém confirmar')}</span></span><select class="sobre" data-campo="conta">${opcoesSelect(contas, f.conta, 'Escolha')}</select></label>
      ${podeEntrarSozinha(app, f) ? `<div class="campo"><span class="rot">Entra sozinha na data<br><span class="lbl">sem pedir confirmação, como no cartão</span></span><button class="chave-liga" role="switch" data-acao="automatica" aria-checked="${f.automatica}" aria-label="Entra sozinha na data"><span></span></button></div>` : ''}
    </div>
    <div class="form branco">
      <div class="campo"><span class="rot">De quem</span><div class="pilulas">${['Eduardo', 'Casal', 'Geovana'].map(p => `<button class="pilula" data-acao="dequem" data-valor="${p}" aria-pressed="${f.deQuem === p}">${p}</button>`).join('')}</div></div>
      ${f.deQuem === 'Casal' ? `<div class="campo"><span class="rot">% do Eduardo</span><input class="texto num" inputmode="decimal" data-campo="pct" value="${esc(f.pct)}"></div>` : ''}
      <div class="campo"><span class="rot">Frequência</span><div class="pilulas"><button class="pilula" data-acao="freq" data-valor="mensal" aria-pressed="${f.frequencia === 'mensal'}">Mensal</button><button class="pilula" data-acao="freq" data-valor="anual" aria-pressed="${f.frequencia === 'anual'}">Anual</button></div></div>
      <label class="campo"><span class="rot">Primeira data</span><span class="val"><span>${dataBR(f.inicio)}</span><span class="ajuda">dá o dia de cada ${f.frequencia === 'anual' ? 'ano' : 'mês'}</span></span><input class="sobre" type="date" data-campo="inicio" value="${esc(f.inicio)}"></label>
      <label class="campo"><span class="rot">Termina em</span><span class="val"><span>${f.fim ? dataBR(f.fim) : 'sem fim'}</span></span><input class="sobre" type="date" data-campo="fim" value="${esc(f.fim)}"></label>
      ${f.fim ? '<button class="botao-texto" data-acao="sem-fim" style="align-self:flex-end;padding:8px 14px">Tirar a data de fim</button>' : ''}
      <div class="campo"><span class="rot">Observação</span><input class="texto" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional"></div>
    </div>`;
  if (temLinhas) {
    h += `<div class="form branco"><label class="campo"><span class="rot">Mudança vale a partir de</span><span class="val"><span>${dataBR(f.apartir)}</span><span class="ajuda">antes disso, fica o histórico</span></span><input class="sobre" type="date" data-campo="apartir" value="${esc(f.apartir)}"></label></div>`;
  }
  if (!nova) h += `<button class="botao-borda perigo" data-acao="encerrar">Encerrar hoje</button><button class="botao-texto" data-acao="apagar-rec" style="color:var(--erro-texto)">Apagar a recorrência</button>`;
  h += `</div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;
  return h;
}

export function render(app) {
  if (app.rota === 'recorrencia') {
    if (!app.formRec || app.formRec._para !== app.partes[0]) { abrirForm(app, app.partes[0] || 'nova'); app.formRec._para = app.partes[0]; }
    return formulario_(app);
  }
  return `<div class="tela sem-barra">${topoVolta('Recorrências', 'mais', '<button class="botao-texto" data-acao="nova">Nova</button>')}
    <p class="explica">Na conta, cada mês aparece previsto até alguém confirmar, a não ser que a recorrência esteja marcada para entrar sozinha. No cartão, entra sozinha na data. Para mudar só um mês, toque no lançamento previsto do mês.</p>
    ${lista(app)}</div>`;
}

export function aoDigitar(app, alvo, ev) {
  const f = app.formRec;
  if (!f) return;
  const campo = alvo.dataset.campo;
  if (['nome', 'valor', 'pct', 'obs'].includes(campo)) { f[campo] = alvo.value; return; }
  if (ev.type !== 'change') return;
  if (campo === 'inicio' || campo === 'fim' || campo === 'apartir') { if (!alvo.value || R.ehData(alvo.value)) f[campo] = alvo.value; }
  else f[campo] = alvo.value;
  // Crédito de VR é sempre igual e na mesma data: já vem marcado para entrar sozinho.
  if (campo === 'conta' && !f.mexeuAuto) { const c = app.ctx.contas[f.conta]; f.automatica = !!(c && c.ehVR && f.tipo === 'receita'); }
  if (campo === 'conta') deQuemDaReceita(app, f);
  app.redesenhar();
}

function grupoOps(app, f) {
  const ctx = app.ctx;
  const valor = lerNumero(f.valor);
  const pct = lerNumero(f.pct);
  const dados = {
    nome: f.nome.trim(), tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem,
    pctE: f.deQuem === 'Casal' ? pct : '', frequencia: f.frequencia, inicio: f.inicio, fim: f.fim || '',
    valor, valorE: f.estimado ? 'estimado' : 'fixo', obs: f.obs.trim(),
    automatica: podeEntrarSozinha(app, f) && f.automatica ? 'sim' : 'não'
  };
  const g = app.grupo();
  const rec = f.original;
  if (!rec) return [{ aba: 'recorrencias', tipo: 'inserir', chave: '', grupo: g, dados: Object.assign({ codigo: R.novoCodigo('R'), anterior: '', lancadaAte: '' }, dados) }].map(o => Object.assign(o, { chave: o.dados.codigo }));
  const b = rec._bruta || rec;
  const atual = Object.assign({}, b, dados);
  const mudouDinheiro = ['tipo', 'categoria', 'conta', 'deQuem', 'pctE', 'frequencia', 'inicio', 'valor', 'valorE']
    .some(k => String(b[k] === undefined ? '' : b[k]) !== String(dados[k] === undefined ? '' : dados[k]));
  const linhas = ctx.porRecTodas[rec.codigo] || [];
  const d = f.apartir;
  if (!mudouDinheiro || !linhas.length || rec.motivos || d <= b.inicio) {
    return [{ aba: 'recorrencias', tipo: 'alterar', chave: rec.codigo, dados: atual, fp: b._fp || '', grupo: g }];
  }
  // Mudou dinheiro e já tem histórico: a regra atual termina e uma nova começa.
  const nova = Object.assign({}, dados, {
    codigo: R.novoCodigo('R'), inicio: primeiraDataDesde(d, dados.inicio, dados.frequencia), anterior: rec.codigo,
    lancadaAte: R.ehData(b.lancadaAte) && b.lancadaAte >= d ? b.lancadaAte : ''
  });
  const ops = [
    { aba: 'recorrencias', tipo: 'alterar', chave: rec.codigo, dados: Object.assign({}, b, { fim: R.somaDias(d, -1) }), fp: b._fp || '', grupo: g },
    { aba: 'recorrencias', tipo: 'inserir', chave: nova.codigo, dados: nova, grupo: g }
  ];
  linhas.filter(l => l.data >= d).forEach(l => {
    ops.push({ aba: 'lancamentos', tipo: 'alterar', chave: l.codigo, dados: Object.assign({}, l._bruta, { recorrencia: nova.codigo }), fp: (l._bruta && l._bruta._fp) || '', grupo: g });
  });
  return ops;
}

function validar(app, f) {
  if (!f.nome.trim()) return 'Falta o nome.';
  const v = lerNumero(f.valor);
  if (v === null || v < 0) return 'Digite o valor, por exemplo 2.500,00.';
  if (!f.categoria) return 'Escolha a categoria.';
  if (!f.conta) return 'Escolha a conta ou o cartão.';
  if (f.tipo === 'receita' && app.ctx.cartoes[f.conta]) return 'Receita entra numa conta, não num cartão.';
  if (f.deQuem === 'Casal') { const p = lerNumero(f.pct); if (p === null || p < 0 || p > 100) return 'O % do Eduardo vai de 0 a 100.'; }
  if (!R.ehData(f.inicio)) return 'Escolha a primeira data.';
  if (f.fim && f.fim < f.inicio) return 'A data de fim vem antes da primeira data.';
  return '';
}

export const acoes = {
  nova(app) { app.formRec = null; app.ir('recorrencia/nova'); },
  abrir(app, alvo) { app.formRec = null; app.ir('recorrencia/' + alvo.dataset.codigo); },
  tipo(app, alvo) { app.formRec.tipo = alvo.dataset.valor; app.formRec.categoria = ''; deQuemDaReceita(app, app.formRec); app.redesenhar(); },
  estimado(app) { app.formRec.estimado = !app.formRec.estimado; app.redesenhar(); },
  automatica(app) { app.formRec.automatica = !app.formRec.automatica; app.formRec.mexeuAuto = true; app.redesenhar(); },
  dequem(app, alvo) { app.formRec.deQuem = alvo.dataset.valor; app.formRec.mexeuDeQuem = true; app.redesenhar(); },
  freq(app, alvo) { app.formRec.frequencia = alvo.dataset.valor; app.redesenhar(); },
  'sem-fim'(app) { app.formRec.fim = ''; app.redesenhar(); },
  // Encerrar pede confirmação, como no lançamento previsto.
  encerrar(app) {
    const f = app.formRec, b = f.original._bruta || f.original;
    app.abrirFolha({
      html: `<h2>Encerrar ${esc(b.nome || 'a recorrência')} hoje?</h2><p class="explica">Ela para de aparecer depois de hoje, ${dataBR(app.hoje)}. O que já foi lançado fica como está.</p>
        <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Encerrar</button></div>`,
      acoes: {
        sim: () => {
          app.fecharFolha();
          app.salvar([{ aba: 'recorrencias', tipo: 'alterar', chave: f.codigo, dados: Object.assign({}, b, { fim: app.hoje }), fp: b._fp || '', grupo: app.grupo() }], 'Recorrência encerrada');
          app.formRec = null;
          app.voltar('recorrencias');
        }
      }
    });
  },
  'apagar-rec'(app) { apagarRecorrencia(app, app.formRec.original); },
  salvar(app) {
    const f = app.formRec;
    if (!f) return;
    f.erro = validar(app, f);
    if (f.erro) { app.redesenhar(); window.scrollTo(0, 0); return; }
    app.salvar(grupoOps(app, f), 'Recorrência salva');
    app.formRec = null;
    app.voltar('recorrencias');
  }
};
