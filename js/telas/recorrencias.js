// Recorrências: as do mês (js/telas/recorrentes-do-mes.js), a lista de todas as regras e o
// formulário de uma regra.

import { R, esc, moeda, dataBR, dataCurta, lerNumero, ICONE, iconeDaCategoria } from '../formato.js';
import { campoValor, paraCampo } from '../valor.js';
import { apagarRecorrencia } from '../acoes.js';
import { fimDaRegra, quantasFaltam, camposDoFim, resumoDoFim, fimDoForm, erroDoFim, mostrarAte, mudarAte, mudarVezes, lerVezes } from '../repeticao.js';
import { aindaAcontece, opcoesDeInicio, opsDeMudanca, opsDeEncerrar, versaoAnteriorAte, primeiraDepoisDoFim } from '../mudar-recorrencia.js';
import * as DoMes from './recorrentes-do-mes.js';
import { topoVolta, tresDeQuem, nadaAqui, opcoesSelect, listaDeContas } from './comum.js';

export const formulario = false;

// A próxima que ainda não aconteceu: a de hoje, já lançada, não é mais a próxima.
function proxima(app, rec) {
  const ate = R.somaDias(app.hoje, 800);
  const feita = d => (app.ctx.porRecTodas[rec.codigo] || []).some(l => l.situacao !== 'previsto' && R.periodo(rec, l.data) === R.periodo(rec, d));
  return R.ocorrencias(rec, app.hoje, ate).find(d => !feita(d)) || '';
}

// Conta e de quem é. O dia já aparece na próxima data; sem ela, vem escrito aqui.
function descricaoRegra(rec, prox) {
  const anual = rec.frequencia === 'anual';
  const quando = prox ? (anual ? 'todo ano · ' : '') : (anual ? 'todo ano em ' + dataCurta(rec.inicio) : 'todo dia ' + (+rec.inicio.slice(8, 10))) + ' · ';
  let quem = rec.deQuem;
  if (rec.deQuem === 'Casal') {
    const pe = Math.round(rec._fracE * 100);
    quem = pe === 50 ? 'Casal' : 'Casal ' + pe + '/' + (100 - pe);
  }
  return quando + rec.conta + ' · ' + quem;
}

// "faltam 19 de 24", na que tem número de vezes.
function quantoFalta(app, r) {
  const v = quantasFaltam(app.ctx, r);
  return v && v.faltam ? (v.faltam === 1 ? 'falta 1' : 'faltam ' + v.faltam) + ' de ' + v.total : '';
}

export function ehFormulario(app) { return app.rota === 'recorrencia'; }

function lista(app) {
  const ctx = app.ctx;
  const ativas = ctx.recs.filter(r => aindaAcontece(ctx, r)).map(r => ({ r, p: proxima(app, r) }))
    .sort((a, b) => (a.p || '9') < (b.p || '9') ? -1 : 1);
  const encerradas = ctx.recs.filter(r => !aindaAcontece(ctx, r));
  const comProblema = ctx.todasRecs.filter(r => r.motivos);
  const bola = r => (r.motivos ? `<span class="bola problema" aria-hidden="true">${ICONE.alerta}</span>`
    : `<span class="bola ${r.tipo}${aindaAcontece(ctx, r) ? '' : ' vai'}" aria-hidden="true">${iconeDaCategoria(r.categoria, r.tipo)}</span>`);
  const item = (r, sub, valor, embaixo = '', falta = '') => `<button class="item" data-acao="abrir" data-codigo="${esc(r.codigo)}">${bola(r)}<span class="meio">
      <span class="nome">${esc(r.nome)}${r.valorE === 'estimado' ? '<span class="tag">estimado</span>' : ''}${r._ehCartao ? '<span class="tag">cartão</span>' : ''}${r._auto ? '<span class="tag">entra sozinha</span>' : ''}</span>
      <span class="lbl">${esc(sub)}${falta ? '<br>' + esc(falta) : ''}</span></span><span class="fim">${valor === '' ? '' : `<span class="num valor${r.tipo === 'receita' ? ' entrou' : ''}">${r.tipo === 'receita' ? '+ ' : '\u2212 '}${moeda(valor)}</span>`}${embaixo ? `<span class="lbl">${esc(embaixo)}</span>` : ''}</span></button>`;
  let h = '';
  if (ativas.length) h += `<div class="grupo"><p class="lbl">Ativas</p><div class="lista">${ativas.map(({ r, p }) => item(r, descricaoRegra(r, p), R.valorEstimado(ctx, r), p ? 'próxima ' + dataCurta(p) : '', quantoFalta(app, r))).join('')}</div></div>`;
  if (comProblema.length) h += `<div class="grupo"><p class="lbl">Com problema na planilha</p><div class="lista">${comProblema.map(r => item(r, r.motivos.join('; '), '')).join('')}</div></div>`;
  if (encerradas.length) h += `<div class="grupo"><p class="lbl">Encerradas</p><div class="lista">${encerradas.map(r => item(r, 'até ' + dataBR(r.fim) + ' · ' + r.conta, R.cent(r.valor))).join('')}</div></div>`;
  return h || nadaAqui('Nenhuma recorrência ainda.', '<button class="botao medio" data-acao="nova">Criar a primeira</button>');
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
    ate: '', vezes: 0,
    obs: b.obs || '', erro: '',
    automatica: b.automatica === 'sim', mexeuAuto: !!rec
  };
  if (rec) Object.assign(app.formRec, fimDaRegra(ctx, rec));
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
  const lancadas = f.original ? ctx.porRecTodas[f.codigo] || [] : [];
  // No valor que varia, a previsão é a média: quem digita um valor novo precisa saber
  // que a média recomeça dele.
  const media = f.original && !f.original.motivos && f.estimado && f.original.valorE === 'estimado' ? R.valorEstimado(ctx, f.original) : 0;
  const fim = fimDoForm(f, f.inicio, f.frequencia);
  const ficam = fim ? lancadas.filter(l => l.data > fim && l.data <= app.hoje && l.situacao === 'efetivado').length : 0;
  let h = `<div class="tela sem-barra">${topoVolta(nova ? 'Nova recorrência' : 'Recorrência', 'recorrencias')}`;
  if (f.original && f.original.motivos) h += `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>`;
  if (f.erro) h += `<p class="erro-texto">${esc(f.erro)}</p>`;
  h += `<div class="seg" role="group" aria-label="Tipo"><button data-acao="tipo" data-valor="despesa" aria-pressed="${f.tipo === 'despesa'}">Despesa</button><button data-acao="tipo" data-valor="receita" aria-pressed="${f.tipo === 'receita'}">Receita</button></div>
    <div class="form">
      <div class="campo"><span class="rot">Nome</span><input class="texto" data-campo="nome" value="${esc(f.nome)}" placeholder="Aluguel, Netflix, Salário"></div>
      <div class="campo"><span class="rot">Valor</span>${campoValor({ classe: 'texto num', atributos: 'data-campo="valor"', valor: f.valor })}</div>
      <div class="campo"><span class="rot">O valor varia<br><span class="lbl">${media && lancadas.length ? 'a média agora é ' + moeda(media) + ',<br>e valor novo recomeça a média' : 'usa a média dos últimos 12 meses'}</span></span><button class="chave-liga" role="switch" data-acao="estimado" aria-checked="${f.estimado}" aria-label="O valor varia"><span></span></button></div>
      <label class="campo"><span class="rot">Categoria</span><span class="val"><span>${esc(f.categoria || 'Escolha')}</span></span><select class="sobre" data-campo="categoria">${opcoesSelect(cats, f.categoria, 'Escolha')}</select></label>
      <label class="campo"><span class="rot">Conta ou cartão</span><span class="val"><span>${esc(f.conta || 'Escolha')}</span><span class="ajuda">${f.conta && ctx.cartoes[f.conta] ? 'no cartão entra sozinha na data' : (podeEntrarSozinha(app, f) && f.automatica ? 'entra sozinha na data' : 'na conta fica prevista até alguém confirmar')}</span></span><select class="sobre" data-campo="conta">${opcoesSelect(contas, f.conta, 'Escolha')}</select></label>
      ${podeEntrarSozinha(app, f) ? `<div class="campo"><span class="rot">Entra sozinha na data<br><span class="lbl">sem pedir confirmação, como no cartão</span></span><button class="chave-liga" role="switch" data-acao="automatica" aria-checked="${f.automatica}" aria-label="Entra sozinha na data"><span></span></button></div>` : ''}
    </div>
    <div class="form">
      <div class="campo-cheio"><p class="rot">De quem</p>${tresDeQuem(app, f.deQuem)}</div>
      ${f.deQuem === 'Casal' ? `<div class="campo"><span class="rot">% do Eduardo</span><input class="texto num" inputmode="decimal" data-campo="pct" value="${esc(f.pct)}"></div>` : ''}
      <div class="campo"><span class="rot">Frequência</span><div class="pilulas"><button class="pilula" data-acao="freq" data-valor="mensal" aria-pressed="${f.frequencia === 'mensal'}">Mensal</button><button class="pilula" data-acao="freq" data-valor="anual" aria-pressed="${f.frequencia === 'anual'}">Anual</button></div></div>
      <label class="campo"><span class="rot">Primeira data</span><span class="val"><span>${dataBR(f.inicio)}</span><span class="ajuda">dá o dia de cada ${f.frequencia === 'anual' ? 'ano' : 'mês'}</span></span><input class="sobre" type="date" data-campo="inicio" value="${esc(f.inicio)}"></label>
      ${camposDoFim(app, f, f.inicio, f.frequencia, R.cent(lerNumero(f.valor) || 0))}
      ${ficam ? `<p class="lbl ficam">${ficam === 1 ? 'O lançamento feito depois do fim continua.' : 'Os ' + ficam + ' lançamentos feitos depois do fim continuam.'}</p>` : ''}
      <div class="campo"><span class="rot">Observação</span><input class="texto" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional"></div>
    </div>`;
  if (!nova) h += `<button class="botao-borda perigo" data-acao="encerrar">Encerrar hoje</button><button class="botao-texto perigo" data-acao="apagar-rec">Apagar a recorrência</button>`;
  h += `</div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;
  return h;
}

export function render(app) {
  if (app.rota === 'recorrencia') {
    if (!app.formRec || app.formRec._para !== app.partes[0]) { abrirForm(app, app.partes[0] || 'nova'); app.formRec._para = app.partes[0]; }
    return formulario_(app);
  }
  if (app.partes[0] !== 'todas') return DoMes.render(app);
  return `<div class="tela sem-barra">${topoVolta('Todas as recorrências', 'recorrencias', '<button class="botao-texto" data-acao="nova">Nova</button>')}
    <p class="explica">Na conta, cada mês fica previsto até alguém confirmar. No cartão, entra sozinha na data. Para mudar só um mês, abra esse mês na tela anterior e toque nela.</p>
    ${lista(app)}</div>`;
}

export function aoDigitar(app, alvo, ev) {
  const f = app.formRec;
  if (!f) return;
  const campo = alvo.dataset.campo;
  if (['nome', 'valor', 'pct', 'obs', 'vezes'].includes(campo)) {
    if (campo === 'vezes') lerVezes(f, alvo.value); else f[campo] = alvo.value;
    const dica = document.querySelector('[data-dica="fim"]');
    if (dica && (campo === 'valor' || campo === 'vezes')) dica.innerHTML = resumoDoFim(app, f, f.inicio, f.frequencia, R.cent(lerNumero(f.valor) || 0));
    return;
  }
  if (ev.type !== 'change') return;
  if (campo === 'inicio' || campo === 'fim') { if (!alvo.value || R.ehData(alvo.value)) f[campo] = alvo.value; }
  else f[campo] = alvo.value;
  // Crédito de VR é sempre igual e na mesma data: já vem marcado para entrar sozinho.
  if (campo === 'conta' && !f.mexeuAuto) { const c = app.ctx.contas[f.conta]; f.automatica = !!(c && c.ehVR && f.tipo === 'receita'); }
  if (campo === 'conta') deQuemDaReceita(app, f);
  app.redesenhar();
}

function dadosDoForm(app, f) {
  const b = f.original && (f.original._bruta || f.original);
  const pct = f.deQuem === 'Casal' ? lerNumero(f.pct) : '';
  return {
    nome: f.nome.trim(), tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem,
    // Regra sem % própria segue a divisão padrão do casal, e continua seguindo.
    pctE: b && b.deQuem === 'Casal' && !R.ehNumero(b.pctE) && pct === app.ctx.config.divisaoPadrao ? '' : pct,
    frequencia: f.frequencia, inicio: f.inicio, fim: fimDoForm(f, f.inicio, f.frequencia),
    valor: lerNumero(f.valor), valorE: f.estimado ? 'estimado' : 'fixo', obs: f.obs.trim(),
    automatica: podeEntrarSozinha(app, f) && f.automatica ? 'sim' : 'não'
  };
}

// A regra como está agora: ela pode ter mudado enquanto o formulário estava aberto.
function regraDeAgora(app, f) { return app.ctx.recsPorCodigo[f.codigo] || f.original; }

function gravarForm(app, f, nova, inicio) {
  const g = app.grupo();
  let ops, recado = 'Recorrência salva';
  if (!f.original) {
    const codigo = R.novoCodigo('R');
    ops = [{ aba: 'recorrencias', tipo: 'inserir', chave: codigo, grupo: g, dados: Object.assign({ codigo, anterior: '', lancadaAte: '' }, nova) }];
  } else {
    const r = opsDeMudanca(app.ctx, Object.assign({ rec: regraDeAgora(app, f), velha: f.original._bruta || f.original, nova, grupo: g }, inicio));
    ops = r.ops;
    if (r.mudadas) recado = r.mudadas === 1 ? 'Salvo, e 1 lançamento mudou junto' : 'Salvo, e ' + r.mudadas + ' lançamentos mudaram junto';
    else if (r.inicio) recado = 'Salvo, vale a partir de ' + dataBR(r.inicio);
  }
  app.salvar(ops, recado);
  app.formRec = null;
  app.voltar('recorrencias');
}

// A mudança mexe em meses que já foram lançados: a pessoa diz de quando ela vale,
// para o que ela esperava mudar mudar mesmo.
function perguntarInicio(app, f, nova, { proxima: prox, lancadas, pendentes }) {
  const feitas = lancadas.filter(d => !prox || d < prox), n = feitas.length;
  const opcoes = [prox ? { titulo: 'Só os próximos', sub: 'de ' + dataBR(prox) + ' em diante', como: { desde: prox } }
    : { titulo: 'Só a recorrência', sub: 'o que já foi lançado fica como está', como: { soRegra: true } }];
  const ultimoPendente = pendentes[pendentes.length - 1];
  if (ultimoPendente && (!n || ultimoPendente > feitas[n - 1])) {
    opcoes.push({ titulo: 'Desde ' + dataBR(ultimoPendente), sub: 'que ainda espera confirmação', como: { desde: ultimoPendente } });
  }
  if (n > 1) opcoes.push({ titulo: 'Desde ' + dataBR(feitas[n - 1]), sub: 'muda também o último lançado', como: { desde: feitas[n - 1] } });
  if (n) opcoes.push({ titulo: 'Desde ' + dataBR(feitas[0]), sub: n === 1 ? 'muda também o que já foi lançado' : 'muda também os ' + n + ' que já foram lançados', como: { desde: '' } });
  const outros = feitas.slice(1, -1).concat(pendentes.slice(0, -1)).sort().reverse();
  if (opcoes.length === 1) { gravarForm(app, f, nova, opcoes[0].como); return; }
  app.abrirFolha({
    manter: true,
    html: `<div><h2>A partir de quando vale?</h2><p class="lbl">${esc(nova.nome)}</p></div>
      <div>${opcoes.map((o, k) => `<button class="opcao" data-acao="desde" data-k="${k}"><span><span class="forte">${esc(o.titulo)}</span><br><span class="lbl">${esc(o.sub)}</span></span></button>`).join('')}</div>
      ${outros.length ? `<label class="campo-coluna"><span class="lbl">Ou desde outro mês</span><select class="entrada" data-folha="outro">${opcoesSelect(outros.map(d => ({ valor: d, texto: dataBR(d) })), '', 'Escolha')}</select></label>` : ''}
      <p class="lbl">O mês que vocês corrigiram à mão continua com a correção.</p>
      <button class="botao-texto" data-acao="fechar-folha">Voltar</button>`,
    aoMontar: el => {
      const outro = el.querySelector('[data-folha="outro"]');
      if (outro) outro.addEventListener('change', () => { if (outro.value) { app.fecharFolha(); gravarForm(app, f, nova, { desde: outro.value }); } });
    },
    acoes: { desde: alvo => { app.fecharFolha(); gravarForm(app, f, nova, opcoes[+alvo.dataset.k].como); } }
  });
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
  const semFim = erroDoFim(f, f.inicio, f.frequencia);
  if (semFim) return semFim.texto;
  const ate = f.original && R.mesDe(f.inicio) < R.mesDe(f.original.inicio) ? versaoAnteriorAte(app.ctx, f.original, f.inicio) : '';
  if (ate) return 'Até ' + dataBR(ate) + ' vale a versão anterior desta recorrência, que está em Encerradas. Escolha a primeira data depois disso.';
  return '';
}

export const acoes = {
  ...DoMes.acoes,
  nova(app) { app.formRec = null; app.ir('recorrencia/nova'); },
  abrir(app, alvo) { app.formRec = null; app.ir('recorrencia/' + alvo.dataset.codigo); },
  tipo(app, alvo) { if (app.formRec.tipo === alvo.dataset.valor) return; app.formRec.tipo = alvo.dataset.valor; app.formRec.categoria = ''; deQuemDaReceita(app, app.formRec); app.redesenhar(); },
  estimado(app) { app.formRec.estimado = !app.formRec.estimado; app.redesenhar(); },
  automatica(app) { app.formRec.automatica = !app.formRec.automatica; app.formRec.mexeuAuto = true; app.redesenhar(); },
  dequem(app, alvo) { app.formRec.deQuem = alvo.dataset.valor; app.formRec.mexeuDeQuem = true; app.redesenhar(); },
  freq(app, alvo) { app.formRec.frequencia = alvo.dataset.valor; app.redesenhar(); },
  ate(app, alvo) { const f = app.formRec; mudarAte(f, alvo.dataset.valor, f.inicio, f.frequencia); app.redesenhar(); mostrarAte(); },
  vezes(app, alvo) { const f = app.formRec; mudarVezes(f, +alvo.dataset.delta, f.inicio, f.frequencia); app.redesenhar(); },
  // Encerrar pede confirmação, como no lançamento previsto.
  encerrar(app) {
    const f = app.formRec, b = f.original._bruta || f.original;
    app.abrirFolha({
      html: `<h2>Encerrar ${esc(b.nome || 'a recorrência')} hoje?</h2><p class="explica">Ela para de aparecer depois de hoje, ${dataBR(app.hoje)}. O que já foi lançado fica como está.</p>
        <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Encerrar</button></div>`,
      acoes: {
        sim: () => {
          app.fecharFolha();
          app.salvar(opsDeEncerrar(app.ctx, f.original, app.hoje, app.grupo()), 'Recorrência encerrada');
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
    const velha = f.original && (f.original._bruta || f.original), nova = dadosDoForm(app, f);
    const tarde = velha ? primeiraDepoisDoFim(app.ctx, regraDeAgora(app, f), velha, nova) : '';
    if (tarde) {
      f.erro = `Na ${f.frequencia}, a próxima vez seria em ${dataBR(tarde)}, depois do fim, em ${dataBR(nova.fim)}. Mude o fim ou escolha Sem fim.`;
      app.redesenhar(); window.scrollTo(0, 0); return;
    }
    const inicios = velha ? opcoesDeInicio(app.ctx, regraDeAgora(app, f), velha, nova) : null;
    if (inicios) perguntarInicio(app, f, nova, inicios);
    else gravarForm(app, f, nova, {});
  }
};
