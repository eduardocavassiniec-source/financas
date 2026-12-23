// Novo lançamento e edição. Abre direto no valor, com teclado de números.

import { R, esc, moeda, mesCurto, rotuloData, centavosDeDigitos, lerNumero, ICONE } from '../formato.js';
import { campoValor, textoDeCentavos } from '../valor.js';
import { topoFechar, opcoesSelect, listaDeContas, complementoDaConta } from './comum.js';
import { linha, itemPorCodigo } from '../acoes.js';
import * as Dados from '../dados.js';

export const formulario = true;

const TIPOS_NOVO = [['despesa', 'Despesa'], ['receita', 'Receita'], ['transferência', 'Transferir'], ['acerto', 'Acerto']];

function formVazio(app) {
  return {
    modo: 'novo', tipo: 'despesa', valorCent: 0, negativo: false, nome: '', data: app.hoje, categoria: '', conta: '', destino: '',
    parcelas: 1, fat1: '', deQuem: 'Casal', divisao: { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 },
    repete: false, estimado: false, obs: '', tocado: {}, erro: ''
  };
}

// Abre o formulário vazio, ou já preenchido (estorno, transferência, acerto).
export function novo(app, opcoes) {
  const f = formVazio(app);
  if (opcoes.tipo) f.tipo = opcoes.tipo;
  if (opcoes.conta) f.conta = opcoes.conta;
  if (opcoes.destino) f.destino = opcoes.destino;
  if (opcoes.valorCent) f.valorCent = opcoes.valorCent;
  if (opcoes.estornoDe) {
    const it = itemPorCodigo(app, opcoes.estornoDe);
    Object.assign(f, {
      tipo: 'despesa', negativo: true, valorCent: Math.abs(it._c), nome: it.nome, categoria: it.categoria, conta: it.conta,
      deQuem: it.deQuem, obs: 'estorno', estorno: true,
      divisao: { modo: 'pct', pct: it._c ? Math.round(it._e / it._c * 10000) / 100 : 50, parteECent: 0 }
    });
  }
  if (f.tipo === 'acerto') preencherAcerto(app, f);
  if (f.tipo === 'transferência' && !f.conta) f.conta = primeiraConta(app, app.pessoa);
  if (!f.conta && f.tipo !== 'acerto') f.conta = primeiraConta(app, app.pessoa, f.tipo === 'despesa');
  app.form = f;
  app.ir('lancar');
  focarValor();
}

function primeiraConta(app, dono, aceitaCartao) {
  const l = listaDeContas(app, (c, ehCartao) => c.dono === dono && (aceitaCartao || !ehCartao) && !c.ehVR);
  return l.length ? l[0].valor : '';
}

function preencherAcerto(app, f) {
  const d = R.divida(app.ctx).total;
  const devedor = d >= 0 ? 'Geovana' : 'Eduardo';
  f.conta = primeiraConta(app, devedor);
  f.destino = primeiraConta(app, devedor === 'Geovana' ? 'Eduardo' : 'Geovana');
  if (!f.valorCent) f.valorCent = Math.abs(d);
  f.nome = 'Acerto (Pix)';
}

function divisaoDaLinha(l) {
  const t = l._e + l._g;
  if (l.deQuem !== 'Casal' || !t) return { modo: 'padrao', pct: 50, parteECent: 0 };
  const pct = Math.round(l._e / t * 10000) / 100;
  return { modo: 'pct', pct, parteECent: l._e };
}

// Editar um lançamento que já existe: só ele ("linha") ou a compra inteira.
export function editar(app, codigo, modo) {
  const it = itemPorCodigo(app, codigo);
  if (!it) return;
  const f = formVazio(app);
  const valor = R.ehNumero(it.valor) ? R.cent(it.valor) : 0;
  Object.assign(f, {
    modo, codigo, original: it, tipo: R.TIPOS.indexOf(it.tipo) >= 0 ? it.tipo : 'despesa', valorCent: Math.abs(valor), negativo: valor < 0,
    nome: it.nome, data: R.ehData(it.data) ? it.data : app.hoje, categoria: it.categoria, conta: it.conta, destino: it.destino,
    deQuem: it.deQuem || 'Casal', obs: it.obs, recorrencia: it.recorrencia, compra: it.compra,
    divisao: it._e !== undefined ? divisaoDaLinha(it) : { modo: 'padrao', pct: 50, parteECent: 0 }
  });
  // Linha com problema: se as partes não fecham com o valor, a divisão volta ao padrão e a pessoa ajusta.
  if (it.motivos && (it.tipo === 'despesa' || it.tipo === 'receita')) {
    const fecha = R.ehNumero(it.parteE) && R.ehNumero(it.parteG) && R.cent(it.parteE) + R.cent(it.parteG) === valor;
    f.divisao = fecha ? divisaoDaLinha({ deQuem: it.deQuem, _e: R.cent(it.parteE), _g: R.cent(it.parteG) }) : { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 };
    if (['Casal', 'Eduardo', 'Geovana'].indexOf(f.deQuem) < 0) f.deQuem = 'Casal';
  }
  if (modo === 'compra') {
    const parcelas = app.ctx.todas.filter(l => l.compra === it.compra).sort((a, b) => (a.data < b.data ? -1 : 1));
    f.parcelas = parcelas.length;
    f.valorCent = parcelas.reduce((s, l) => s + R.cent(l.valor), 0);
    f.data = parcelas[0].data;
    f.parcelasOriginais = parcelas;
    // A compra que o banco começou a cobrar em outra fatura continua nela.
    if (it._ehCartao && R.ehMes(parcelas[0].fatura) && parcelas[0].fatura !== R.faturaDaData(app.ctx.cartoes[it.conta], f.data)) f.fat1 = parcelas[0].fatura;
    const e = parcelas.reduce((s, l) => s + R.cent(l.parteE), 0);
    f.divisao = divisaoDaLinha({ deQuem: it.deQuem, _e: e, _g: f.valorCent - e });
  }
  app.form = f;
  app.ir('editar/' + codigo);
}

// Mudar uma ocorrência de recorrência: só este mês ou daqui em diante.
export function ocorrencia(app, it, modo) {
  const rec = app.ctx.recsPorCodigo[it.recorrencia];
  const f = formVazio(app);
  Object.assign(f, {
    modo, original: it, rec, dataOcorrencia: it.data, tipo: it.tipo, valorCent: Math.abs(R.cent(it.valor)), nome: it.nome,
    data: it.data, categoria: it.categoria, conta: it.conta, deQuem: it.deQuem, obs: it.obs || '', recorrencia: rec.codigo,
    estimado: rec.valorE === 'estimado', codigo: it.virtual ? '' : it.codigo,
    divisao: rec.deQuem === 'Casal' ? { modo: 'pct', pct: Math.round(rec._fracE * 10000) / 100, parteECent: 0 } : { modo: 'padrao', pct: 50, parteECent: 0 }
  });
  app.form = f;
  app.ir('lancar');
}

function focarValor() {
  const i = document.querySelector('[data-campo="valor"]');
  if (i) i.focus();
}

/* ------------------------------------------------------------- desenho */

function titulo(f) {
  if (f.estorno) return 'Estorno';
  if (f.modo === 'novo') return 'Novo lançamento';
  if (f.modo === 'compra') return 'Compra inteira';
  if (f.modo === 'mes') return 'Mudar só este mês';
  if (f.modo === 'adiante') return 'Mudar daqui em diante';
  return 'Editar lançamento';
}

function contaObj(app, nome) { return app.ctx.contas[nome] || app.ctx.cartoes[nome] || null; }

// Receita costuma ser de uma pessoa só (salário, VR): enquanto ninguém mexer no
// "de quem", ela fica com o dono da conta. Dividida pelo casal, quem recebeu
// passaria a dever metade ao outro.
function deQuemDaReceita(app, f) {
  if (f.modo !== 'novo' || f.tipo !== 'receita' || f.tocado.deQuem) return;
  const c = contaObj(app, f.conta);
  f.deQuem = c ? c.dono : app.pessoa;
}

function dicaParcelas(app, f) {
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || !R.ehData(f.data)) return '';
  if (f.parcelas > 1) return `${moeda(Math.floor(f.valorCent / f.parcelas))} cada`;
  return f.fat1 ? '' : `na fatura de ${mesCurto(R.faturaDaData(c, f.data))}`;
}

// Parcelas só em despesa de cartão: na compra nova, na compra inteira e na compra
// à vista que já existe, que pode virar parcelada.
function podeParcelar(app, f) {
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || f.tipo !== 'despesa' || f.repete || f.negativo) return false;
  if (f.modo === 'linha') return !f.original.compra && !f.original.recorrencia && !f.original.parcela;
  return f.modo === 'novo' || f.modo === 'compra';
}

// Fatura da primeira parcela: a que a data da compra indica ou, quando o banco
// começou a cobrar em outra, a que a pessoa escolheu (f.fat1).
function campoPrimeiraFatura(app, f) {
  if (f.parcelas < 2 && !f.fat1) return '';
  const calculada = R.faturaDaData(contaObj(app, f.conta), f.data), atual = f.fat1 || calculada;
  const meses = [-1, 0, 1, 2].map(k => R.somaMesesAoMes(calculada, k));
  if (!meses.includes(atual)) { meses.push(atual); meses.sort(); }
  const opcoes = meses.map(m => ({ valor: m, texto: mesCurto(m) + (m === calculada ? ' (pela data)' : '') }));
  return `<label class="campo"><span class="rot">${f.parcelas > 1 ? 'Primeira fatura' : 'Fatura'}</span><span class="val"><span>${mesCurto(atual)}</span><span class="ajuda">${f.fat1 ? 'pela data seria ' + mesCurto(calculada) : 'pela data da compra'}</span></span>
    <select class="sobre" data-campo="fat1" aria-label="Primeira fatura">${opcoesSelect(opcoes, atual)}</select></label>`;
}

// Data ou cartão mudou: a fatura escolhida continua se ainda está perto da calculada.
function conferirPrimeiraFatura(app, f) {
  if (!f.fat1) return;
  const c = contaObj(app, f.conta);
  if (!c || !c.ehCartao || !R.ehData(f.data)) { f.fat1 = ''; return; }
  const calculada = R.faturaDaData(c, f.data);
  if (f.fat1 === calculada || f.fat1 < R.somaMesesAoMes(calculada, -1) || f.fat1 > R.somaMesesAoMes(calculada, 2)) f.fat1 = '';
}

// Lançamento com data anterior à da conta não entra no saldo dela.
function avisoDataDaConta(app, f) {
  const nomes = [f.conta, f.destino].filter(n => { const c = app.ctx.contas[n]; return c && c.dataSaldo && f.data < c.dataSaldo; });
  if (!nomes.length) return '';
  const c = app.ctx.contas[nomes[0]];
  return `<div class="faixa-alerta"><p><strong>${esc(c.nome)}</strong> começa em ${R.dataCurta(c.dataSaldo)} no app. Com data anterior, este lançamento fica fora do saldo dela.</p></div>`;
}

function textoDivisao(app, f) {
  const frac = fracaoE(app, f);
  const e = R.dividir(f.valorCent, frac, 'Eduardo');
  if (f.divisao.modo === 'valores') return [`Valores exatos`, `${moeda(f.divisao.parteECent)} do Eduardo e ${moeda(f.valorCent - f.divisao.parteECent)} da Geovana`];
  const pct = Math.round(frac * 10000) / 100;
  const titulo = pct === 50 ? '50% para cada' : `${String(pct).replace('.', ',')}% Eduardo, ${String(Math.round((100 - pct) * 100) / 100).replace('.', ',')}% Geovana`;
  const ajuda = pct === 50 ? `${moeda(e.e)} de cada um, toque para mudar` : `${moeda(e.e)} do Eduardo e ${moeda(e.g)} da Geovana`;
  return [titulo, ajuda];
}

function fracaoE(app, f) {
  if (f.deQuem === 'Eduardo') return 1;
  if (f.deQuem === 'Geovana') return 0;
  if (f.divisao.modo === 'pct') return f.divisao.pct / 100;
  if (f.divisao.modo === 'valores') return f.valorCent ? f.divisao.parteECent / f.valorCent : 0.5;
  return app.ctx.config.divisaoPadrao / 100;
}

function rotuloValor(app, f) {
  if (f.tipo === 'ajuste') return 'Valor do ajuste';
  if (f.tipo === 'pagamento de fatura') return 'Valor pago';
  if (f.volta) return 'Valor que voltou';
  if (f.estorno || f.negativo) return 'Valor do estorno';
  const c = contaObj(app, f.conta);
  if (f.tipo === 'despesa' && c && c.ehCartao && (f.parcelas > 1 || f.modo === 'compra')) return 'Valor total da compra';
  if (f.tipo === 'acerto') return 'Valor do acerto';
  if (f.tipo === 'transferência') return 'Valor da transferência';
  return 'Valor';
}

function mostraValor(f) {
  return (f.negativo && !f.volta && f.valorCent ? '-' : '') + 'R$ ' + textoDeCentavos(f.valorCent);
}

function campoData(f, rotulo = 'Data', travada) {
  if (travada) return `<div class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(rotuloData(f.data, f.hoje))}</span><span class="ajuda">da recorrência</span></span></div>`;
  return `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(rotuloData(f.data, f.hoje))}</span></span>
    <input class="sobre" type="date" data-campo="data" value="${esc(f.data)}" aria-label="${rotulo}"></label>`;
}

function campoSelect(rotulo, campo, valor, opcoes, vazio, ajuda) {
  return `<label class="campo"><span class="rot">${rotulo}</span><span class="val"><span>${esc(valor || vazio)}</span>${ajuda ? `<span class="ajuda">${ajuda}</span>` : ''}</span>
    <select class="sobre" data-campo="${campo}" aria-label="${rotulo}">${opcoes}</select></label>`;
}

export function render(app) {
  const f = app.form;
  if (!f) { setTimeout(() => app.ir('inicio', { trocar: true })); return '<div class="tela"></div>'; }
  f.hoje = app.hoje;
  const ctx = app.ctx;
  const dm = f.tipo === 'despesa' || f.tipo === 'receita';
  const c = contaObj(app, f.conta);
  const ehCartao = !!(c && c.ehCartao);
  const mostraParcelas = podeParcelar(app, f);
  let h = `<div class="tela sem-barra">${topoFechar(titulo(f))}`;
  if (f.modo === 'novo' && !f.estorno) {
    h += `<div class="seg pequeno" role="group" aria-label="Tipo">${TIPOS_NOVO.map(([v, t]) => `<button data-acao="tipo" data-valor="${v}" aria-pressed="${(f.volta ? 'receita' : f.tipo) === v}">${t}</button>`).join('')}</div>`;
    if (f.tipo === 'receita' || f.volta) {
      h += `<div class="pilulas" style="justify-content:center" role="group" aria-label="Que dinheiro é este">
        <button class="pilula" data-acao="volta" data-valor="" aria-pressed="${!f.volta}">Dinheiro novo</button><button class="pilula" data-acao="volta" data-valor="1" aria-pressed="${!!f.volta}">Recebi de volta</button></div>`;
    }
  }
  if (f.original && f.original.motivos) h += `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>`;
  if (f.modo === 'adiante') h += `<p class="explica">A recorrência atual termina em ${esc(R.dataCurta(R.somaDias(f.dataOcorrencia, -1)))} e a nova vale a partir de ${esc(R.dataCurta(f.dataOcorrencia))}. O que já foi lançado antes fica como está.</p>`;
  if (f.modo === 'compra') h += `<p class="explica">As ${f.parcelasOriginais.length} parcelas são refeitas a partir do valor total, da data da compra e do número de parcelas.</p>`;
  if (f.modo === 'linha' && mostraParcelas && f.parcelas > 1) h += `<p class="explica">Ao salvar, esta compra à vista vira ${f.parcelas} parcelas, contadas da data da compra. O valor é o total.</p>`;
  h += `<div class="valor-grande"><p class="lbl">${rotuloValor(app, f)}</p>
    <input class="mostra num${f.valorCent ? '' : ' vazio-valor'}" type="text" inputmode="numeric" autocomplete="off" data-valor="R$"${f.negativo && !f.volta ? ' data-negativo' : ''} data-campo="valor" value="${mostraValor(f)}" aria-label="${rotuloValor(app, f)}"></div>`;
  if (f.erro && !f.erroCampo) h += `<p class="erro-texto">${esc(f.erro)}</p>`;
  if (f.volta) h += '<p class="explica" style="text-align:center">Diminui o gasto da categoria e não conta como receita. Se o gasto foi do casal, o app divide a devolução entre vocês.</p>';

  if (dm) {
    const cats = ctx.listaCategorias.filter(x => x.tipo === f.tipo && (x.ativa || x.nome === f.categoria)).map(x => x.nome);
    const contas = listaDeContas(app, (x, cartao) => f.tipo === 'despesa' || !cartao);
    if (f.conta && !contas.some(x => x.valor === f.conta)) contas.push({ valor: f.conta, texto: f.conta });
    h += `<div class="form">
      <div class="campo"><span class="rot">Nome</span><input class="texto" type="text" data-campo="nome" value="${esc(f.nome)}" placeholder="${f.volta ? 'o que tinha sido pago' : 'estabelecimento ou gasto'}" autocomplete="off" enterkeyhint="done"></div>
      <div class="sugestoes" data-sugestoes></div>
      ${campoData(f, 'Data', f.modo === 'mes' || f.modo === 'adiante')}
      ${campoSelect(f.volta ? 'Categoria do gasto' : 'Categoria', 'categoria', f.categoria, opcoesSelect(cats, f.categoria, 'Escolha') + '<option value="__nova">+ Nova categoria</option>', 'Escolha')}
      ${campoSelect(f.volta ? 'Voltou para' : 'Conta ou cartão', 'conta', f.conta, opcoesSelect(contas, f.conta, 'Escolha'), 'Escolha', [esc(complementoDaConta(c)), ehCartao && !mostraParcelas && f.parcelas === 1 && !f.recorrencia ? dicaParcelas(app, f) : ''].filter(Boolean).join('<br>'))}`;
    // A fatura aparece uma vez só: embaixo das parcelas, quando elas aparecem.
    if (mostraParcelas) {
      h += `<div class="campo" style="min-height:64px"><span class="rot">Parcelas</span>
        <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
          <div class="passo"><button data-acao="parcelas" data-delta="-1" aria-label="Menos uma parcela">${ICONE.menos}</button><span class="num">${f.parcelas}x</span><button data-acao="parcelas" data-delta="1" aria-label="Mais uma parcela">${ICONE.mais}</button></div>
          <span class="lbl" style="text-align:right" data-dica="parcelas">${dicaParcelas(app, f)}</span></div></div>${campoPrimeiraFatura(app, f)}`;
    }
    h += `</div>${avisoDataDaConta(app, f)}<div class="form">
      <div class="campo"><span class="rot">De quem</span><div class="pilulas" role="group" aria-label="De quem">
        ${[[app.pessoa, 'Eu'], ['Casal', 'Casal'], [app.outra, app.outra]].map(([v, t]) => `<button class="pilula" data-acao="dequem" data-valor="${v}" aria-pressed="${f.deQuem === v}">${t}</button>`).join('')}
      </div></div>`;
    if (f.deQuem === 'Casal') {
      const [t, a] = textoDivisao(app, f);
      h += `<button class="campo" data-acao="divisao"><span class="rot">Divisão</span><span class="val"><span>${esc(t)}</span><span class="ajuda" data-dica="divisao">${esc(a)}</span></span></button>`;
    }
    if (f.modo === 'novo' && f.parcelas === 1 && !f.negativo) {
      h += `<div class="campo"><span class="rot">Repete todo mês</span><button class="chave-liga" role="switch" data-acao="repete" aria-checked="${f.repete}" aria-label="Repete todo mês"><span></span></button></div>`;
    }
    if (f.repete || f.modo === 'adiante') {
      h += `<div class="campo"><span class="rot">O valor varia<br><span class="lbl">usa a média do que foi pago</span></span><button class="chave-liga" role="switch" data-acao="estimado" aria-checked="${f.estimado}" aria-label="O valor varia"><span></span></button></div>`;
    }
    h += `<div class="campo"><span class="rot">Observação</span><input class="texto" type="text" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional" enterkeyhint="done"></div></div>`;
  } else if (f.tipo === 'ajuste' || f.tipo === 'pagamento de fatura') {
    // Ajuste e pagamento de fatura: só valor, data e observação.
    h += `<div class="form">
      <div class="campo"><span class="rot">${f.tipo === 'ajuste' ? 'Conta ou cartão' : 'Sai da conta'}</span><span class="val"><span>${esc(f.conta)}</span></span></div>
      ${f.tipo === 'pagamento de fatura' ? `<div class="campo"><span class="rot">Fatura</span><span class="val"><span>${esc(f.destino)}, ${R.ehMes(f.original.fatura) ? mesCurto(f.original.fatura) : '?'}</span></span></div>` : ''}
      ${campoData(f)}
      <div class="campo"><span class="rot">Observação</span><input class="texto" type="text" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional"></div></div>`;
    h += `<p class="lbl">${f.tipo === 'ajuste' ? 'O ajuste corrige a diferença para o banco e não conta como gasto. Valor negativo diminui o saldo ou a fatura.' : 'O pagamento abate a fatura e não conta como gasto de novo.'}</p>`;
    if (f.tipo === 'ajuste') h += `<button class="botao-texto" data-acao="sinal">${f.negativo ? 'Trocar para positivo' : 'Trocar para negativo'}</button>`;
  } else {
    // Transferência e acerto: de uma conta para outra.
    const ehAcerto = f.tipo === 'acerto';
    const origem = listaDeContas(app, (x, cartao) => !cartao, !ehAcerto);
    const dono = c ? c.dono : null;
    const destinos = listaDeContas(app, (x, cartao) => !cartao && x.nome !== f.conta && (!dono || (ehAcerto ? x.dono !== dono : x.dono === dono)), !ehAcerto);
    h += `<div class="form">
      ${campoSelect(ehAcerto ? 'Sai de' : 'De', 'conta', f.conta, opcoesSelect(origem, f.conta, 'Escolha'), 'Escolha')}
      ${campoSelect(ehAcerto ? 'Entra em' : 'Para', 'destino', f.destino, opcoesSelect(destinos, f.destino, 'Escolha'), 'Escolha')}
      ${campoData(f)}
      <div class="campo"><span class="rot">Observação</span><input class="texto" type="text" data-campo="obs" value="${esc(f.obs)}" placeholder="opcional"></div></div>${avisoDataDaConta(app, f)}`;
    h += `<p class="lbl">${ehAcerto ? 'O acerto abate o que um deve ao outro e não conta como gasto.' : 'Transferência entre contas da mesma pessoa não conta como gasto nem como receita. Entre vocês dois, use o acerto.'}</p>`;
  }
  if (f.modo === 'linha' || f.modo === 'compra') {
    h += `<button class="botao-texto" data-acao="apagar" style="color:var(--erro-texto)">Apagar ${f.modo === 'compra' ? 'a compra inteira' : 'este lançamento'}</button>`;
  }
  h += `</div><div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;
  return h;
}

export function aoMontar(app, raiz) {
  atualizarSugestoes(app, raiz);
  marcarErro(app, raiz);
}

// Aviso de campo faltando: aparece em vermelho no próprio campo, que vem para o meio da tela.
function marcarErro(app, raiz) {
  const f = app.form;
  if (!f || !f.erro || !f.erroCampo) return;
  const campo = raiz.querySelector(`[data-campo="${f.erroCampo}"]`);
  const caixa = campo && (campo.closest('.valor-grande') || campo.closest('.campo'));
  if (!caixa) return;
  const aviso = document.createElement('p');
  aviso.className = 'erro-campo';
  aviso.setAttribute('role', 'alert');
  aviso.textContent = f.erro;
  if (caixa.classList.contains('valor-grande')) caixa.appendChild(aviso);
  else { caixa.classList.add('erro'); caixa.insertAdjacentElement('afterend', aviso); }
  caixa.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function limparErro(app, campo) {
  const f = app.form;
  if (!f || !f.erroCampo || f.erroCampo !== campo) return;
  f.erro = ''; f.erroCampo = '';
  document.querySelectorAll('.erro-campo').forEach(e => e.remove());
  document.querySelectorAll('.campo.erro').forEach(e => e.classList.remove('erro'));
}

/* ----------------------------------------------------------- digitação */

// Só nomes já usados em despesa ou receita: ajuste, acerto, transferência e
// pagamento de fatura não servem de sugestão num lançamento novo.
function nomesParaSugerir(ctx) {
  const usados = new Set(ctx.todas.filter(l => l.tipo === 'despesa' || l.tipo === 'receita').map(l => l.nome));
  return R.nomesSugeridos(ctx).filter(n => usados.has(n.nome));
}

function atualizarSugestoes(app, raiz) {
  const caixa = raiz.querySelector('[data-sugestoes]');
  const f = app.form;
  if (!caixa || !f) return;
  const termo = (f.nome || '').trim().toLowerCase();
  if (!termo || f._escolheuNome === f.nome) { caixa.innerHTML = ''; return; }
  const todos = nomesParaSugerir(app.ctx);
  const comeca = todos.filter(n => n.nome.toLowerCase().startsWith(termo));
  const contem = todos.filter(n => !n.nome.toLowerCase().startsWith(termo) && n.nome.toLowerCase().includes(termo));
  const lista = comeca.concat(contem).filter(n => n.nome !== f.nome).slice(0, 5);
  caixa.innerHTML = lista.map(n => {
    const u = R.ultimoUso(app.ctx, n.nome, app.pessoa);
    return `<button data-acao="sugestao" data-nome="${esc(n.nome)}"><span>${esc(n.nome)}</span><span class="lbl">${u ? esc(u.categoria + ' · ' + u.conta) : ''}</span></button>`;
  }).join('');
}

function preencherPeloNome(app, nome) {
  const f = app.form;
  const u = R.ultimoUso(app.ctx, nome, app.pessoa);
  f.nome = u ? u.nome : nome;
  f._escolheuNome = f.nome;
  if (!u) return;
  if (u.tipo === f.tipo) {
    if (app.ctx.categorias[u.categoria]) f.categoria = u.categoria;
    if (!f.volta && contaObj(app, u.conta) && (f.tipo === 'despesa' || !contaObj(app, u.conta).ehCartao)) f.conta = u.conta;
    f.deQuem = u.deQuem || f.deQuem;
    // O "de quem" da última vez com esse nome vale como escolha da pessoa.
    if (u.deQuem) f.tocado.deQuem = true;
    if (f.deQuem === 'Casal') {
      const pct = Math.round(u.fracE * 10000) / 100;
      f.divisao = pct === app.ctx.config.divisaoPadrao ? { modo: 'padrao', pct, parteECent: 0 } : { modo: 'pct', pct, parteECent: 0 };
    }
  }
}

export function aoDigitar(app, alvo, ev) {
  const f = app.form;
  if (!f) return;
  const campo = alvo.dataset.campo;
  const raiz = document.getElementById('app');
  limparErro(app, campo);
  if (campo === 'valor') {
    f.valorCent = centavosDeDigitos(alvo.value);
    alvo.classList.toggle('vazio-valor', !f.valorCent);
    const dp = raiz.querySelector('[data-dica="parcelas"]');
    if (dp) dp.innerHTML = dicaParcelas(app, f);
    const dd = raiz.querySelector('[data-dica="divisao"]');
    if (dd) dd.textContent = textoDivisao(app, f)[1];
    return;
  }
  if (campo === 'nome') {
    f.nome = alvo.value;
    if (ev.type === 'change') {
      const existe = nomesParaSugerir(app.ctx).find(n => n.nome.toLowerCase() === f.nome.trim().toLowerCase());
      if (existe && f._escolheuNome !== existe.nome && !f.tocado.categoria && !f.tocado.conta) { preencherPeloNome(app, existe.nome); app.redesenhar(); }
      return;
    }
    atualizarSugestoes(app, raiz);
    return;
  }
  if (campo === 'obs') { f.obs = alvo.value; return; }
  // Seletores e data só valem quando a escolha termina, para não fechar o seletor no meio.
  if (ev.type !== 'change') return;
  if (campo === 'data') { if (R.ehData(alvo.value)) f.data = alvo.value; conferirPrimeiraFatura(app, f); app.redesenhar(); return; }
  if (campo === 'fat1') {
    f.fat1 = R.ehMes(alvo.value) && alvo.value !== R.faturaDaData(contaObj(app, f.conta), f.data) ? alvo.value : '';
    app.redesenhar(); return;
  }
  if (campo === 'categoria') {
    if (alvo.value === '__nova') { novaCategoria(app); return; }
    f.categoria = alvo.value; f.tocado.categoria = true; app.redesenhar(); return;
  }
  if (campo === 'conta') {
    f.conta = alvo.value; f.tocado.conta = true;
    const c = contaObj(app, f.conta);
    if (!c || !c.ehCartao) f.parcelas = 1;
    conferirPrimeiraFatura(app, f);
    if (f.tipo === 'acerto' || f.tipo === 'transferência') {
      const d = contaObj(app, f.destino);
      if (d && c && (f.tipo === 'acerto' ? d.dono === c.dono : d.dono !== c.dono)) f.destino = '';
    }
    deQuemDaReceita(app, f);
    app.redesenhar(); return;
  }
  if (campo === 'destino') { f.destino = alvo.value; app.redesenhar(); }
}

function novaCategoria(app) {
  const f = app.form;
  app.abrirFolha({
    manter: true,
    html: `<h2>Nova categoria de ${esc(f.tipo)}</h2>
      <p class="explica">As categorias valem para os dois. Prefira poucas, e use o nome para o detalhe.</p>
      <input class="entrada" data-folha="nome" placeholder="Nome da categoria" autocomplete="off">
      <p class="erro-texto" data-folha="erro"></p>
      <button class="botao" data-acao="criar">Criar</button>`,
    aoMontar: el => el.querySelector('[data-folha="nome"]').focus(),
    acoes: {
      criar: (alvo, ev, el) => {
        const nome = el.querySelector('[data-folha="nome"]').value.trim();
        if (!nome) return;
        if (app.ctx.categorias[nome]) { el.querySelector('[data-folha="erro"]').textContent = 'Essa categoria já existe.'; return; }
        if (/^outros?$/i.test(nome)) { el.querySelector('[data-folha="erro"]').textContent = 'Combinado de vocês: sem categoria "Outros". Escolha um nome que diga o que é.'; return; }
        app.salvar([{ aba: 'categorias', tipo: 'inserir', chave: nome, grupo: app.grupo(), dados: { nome, tipo: f.tipo, ativa: 'sim' } }]);
        app._sujo = true;
        f.categoria = nome;
        f.tocado.categoria = true;
        app.fecharFolha();
        app.redesenhar();
      }
    }
  });
}

/* --------------------------------------------------------------- toques */

export const acoes = {
  fechar(app) { app.form = null; app.voltar(); },
  tipo(app, alvo) {
    const f = app.form;
    f.tipo = alvo.dataset.valor;
    f.volta = false; f.negativo = false;
    f.erro = ''; f.erroCampo = '';
    f.repete = false;
    f.parcelas = 1; f.fat1 = '';
    if (f.tipo === 'acerto') preencherAcerto(app, f);
    else if (f.tipo === 'transferência') { f.nome = ''; f.conta = primeiraConta(app, app.pessoa); f.destino = ''; }
    else {
      const c = contaObj(app, f.conta);
      if (!c || c.ehReserva || (f.tipo === 'receita' && c.ehCartao)) f.conta = primeiraConta(app, app.pessoa, f.tipo === 'despesa');
      const cat = app.ctx.categorias[f.categoria];
      if (cat && cat.tipo !== f.tipo) f.categoria = '';
      if (f.nome === 'Acerto (Pix)') f.nome = '';
      deQuemDaReceita(app, f);
    }
    app.redesenhar();
    focarValor();
  },
  // "Recebi de volta": grava como o Estornar, uma despesa negativa na categoria.
  volta(app, alvo) {
    const f = app.form;
    f.volta = !!alvo.dataset.valor;
    f.negativo = f.volta;
    f.tipo = f.volta ? 'despesa' : 'receita';
    f.erro = ''; f.erroCampo = '';
    const cat = app.ctx.categorias[f.categoria];
    if (cat && cat.tipo !== f.tipo) f.categoria = '';
    const c = contaObj(app, f.conta);
    if (!c || c.ehCartao) f.conta = primeiraConta(app, app.pessoa);
    if (f.volta && !f.tocado.deQuem) f.deQuem = 'Casal';
    deQuemDaReceita(app, f);
    app.redesenhar();
    focarValor();
  },
  parcelas(app, alvo) {
    const f = app.form, o = f.original;
    // Compra à vista com a fatura já corrigida: as parcelas começam nela.
    if (f.modo === 'linha' && f.parcelas === 1 && +alvo.dataset.delta > 0 && R.ehMes(o.fatura) && o.conta === f.conta && o.data === f.data) {
      f.fat1 = o.fatura;
      conferirPrimeiraFatura(app, f);
    }
    f.parcelas = Math.max(1, Math.min(48, f.parcelas + (+alvo.dataset.delta)));
    if (f.parcelas > 1) f.repete = false;
    else if (f.modo !== 'compra') f.fat1 = '';
    app.redesenhar();
  },
  dequem(app, alvo) { app.form.deQuem = alvo.dataset.valor; app.form.tocado.deQuem = true; app.redesenhar(); },
  repete(app) { app.form.repete = !app.form.repete; app.redesenhar(); },
  estimado(app) { app.form.estimado = !app.form.estimado; app.redesenhar(); },
  sinal(app) { app.form.negativo = !app.form.negativo; app.redesenhar(); },
  sugestao(app, alvo) {
    preencherPeloNome(app, alvo.dataset.nome);
    app.redesenhar();
  },
  divisao(app) { folhaDivisao(app); },
  apagar(app) {
    const f = app.form;
    if (!f) return;
    const linhas = f.modo === 'compra' ? f.parcelasOriginais : [f.original];
    app.form = null;
    app.voltar();
    app.apagarComDesfazer(linhas);
  },
  salvar(app) {
    const f = app.form;
    // Toque duplo no Salvar: o segundo não faz nada.
    if (!f) return;
    const erro = validar(app, f);
    if (erro) {
      f.erro = erro.texto; f.erroCampo = erro.campo;
      app.redesenhar();
      if (!erro.campo) window.scrollTo(0, 0);
      return;
    }
    const ops = montarOps(app, f);
    app.form = null;
    app.salvar(ops, f.modo === 'novo' ? 'Lançado' : 'Salvo');
    app.voltar();
  }
};

function folhaDivisao(app) {
  const f = app.form;
  const pct = f.divisao.modo === 'pct' ? f.divisao.pct : app.ctx.config.divisaoPadrao;
  const parteE = f.divisao.modo === 'valores' ? f.divisao.parteECent : Math.round(f.valorCent * pct / 100);
  app.abrirFolha({
    manter: true,
    html: `<h2>Divisão entre os dois</h2>
      <div><p class="lbl" style="margin-bottom:8px">Eduardo / Geovana</p>
        <div class="atalhos" role="group" aria-label="Atalhos de divisão">${[70, 60, 50, 40, 30].map(e => {
          const marcado = f.divisao.modo !== 'valores' && Number(pct) === e;
          return `<button data-acao="atalho" data-pct="${e}" aria-pressed="${marcado}" aria-label="${e}% Eduardo, ${100 - e}% Geovana">${e}/${100 - e}</button>`;
        }).join('')}</div>
        <div class="atalhos-legenda" aria-hidden="true"><span>mais Eduardo</span><span>metade</span><span>mais Geovana</span></div></div>
      <button class="opcao" data-acao="padrao"><span>Padrão do casal<br><span class="lbl">${app.ctx.config.divisaoPadrao}% do Eduardo</span></span></button>
      <div class="campo-coluna" style="padding:8px 0"><span class="lbl">Outro percentual para o Eduardo</span>
        <div class="botoes"><input class="entrada num" inputmode="decimal" data-folha="pct" value="${String(pct).replace('.', ',')}"><button class="botao-borda" data-acao="usar-pct">Usar</button></div></div>
      <div class="campo-coluna" style="padding:8px 0"><span class="lbl">Valor exato do Eduardo (o resto é da Geovana)</span>
        <div class="botoes">${campoValor({ atributos: 'data-folha="valorE"', valor: textoDeCentavos(parteE) })}<button class="botao-borda" data-acao="usar-valor">Usar</button></div></div>
      <p class="erro-texto" data-folha="erro"></p>`,
    acoes: {
      padrao: () => { f.divisao = { modo: 'padrao', pct: app.ctx.config.divisaoPadrao, parteECent: 0 }; app.fecharFolha(); app.redesenhar(); },
      atalho: alvo => {
        const e = Number(alvo.dataset.pct);
        f.divisao = e === Number(app.ctx.config.divisaoPadrao) ? { modo: 'padrao', pct: e, parteECent: 0 } : { modo: 'pct', pct: e, parteECent: 0 };
        app.fecharFolha(); app.redesenhar();
      },
      'usar-pct': (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="pct"]').value);
        if (n === null || n < 0 || n > 100) { el.querySelector('[data-folha="erro"]').textContent = 'Use um número de 0 a 100.'; return; }
        f.divisao = { modo: 'pct', pct: n, parteECent: 0 };
        app.fecharFolha(); app.redesenhar();
      },
      'usar-valor': (alvo, ev, el) => {
        const n = lerNumero(el.querySelector('[data-folha="valorE"]').value);
        if (n === null || R.cent(n) < 0 || R.cent(n) > f.valorCent) { el.querySelector('[data-folha="erro"]').textContent = 'O valor do Eduardo precisa ficar entre zero e o total.'; return; }
        f.divisao = { modo: 'valores', pct: 0, parteECent: R.cent(n) };
        app.fecharFolha(); app.redesenhar();
      }
    }
  });
}

/* ------------------------------------------------------------- gravação */

// Devolve o aviso e o campo onde ele aparece ('' quando está tudo certo).
function validar(app, f) {
  const aviso = (campo, texto) => ({ campo, texto });
  if (!f.valorCent) return aviso('valor', 'Digite o valor.');
  const c = contaObj(app, f.conta);
  if (f.tipo === 'despesa' || f.tipo === 'receita') {
    if (!f.nome.trim()) return aviso('nome', 'Falta o nome: o estabelecimento ou o tipo de gasto.');
    if (!f.categoria || !app.ctx.categorias[f.categoria]) return aviso('categoria', 'Escolha a categoria.');
    if (!c) return aviso('conta', 'Escolha a conta ou o cartão.');
    if (f.tipo === 'receita' && c.ehCartao) return aviso('conta', 'Receita entra numa conta, não num cartão.');
    if (!R.ehData(f.data)) return aviso('data', 'Escolha a data.');
    return '';
  }
  if (f.tipo === 'ajuste') return c ? '' : aviso('', 'A conta deste ajuste não existe mais.');
  const d = contaObj(app, f.destino);
  if (f.tipo === 'pagamento de fatura') return c && d ? '' : aviso('', 'A conta ou o cartão deste pagamento não existe mais.');
  if (!c) return aviso('conta', f.tipo === 'acerto' ? 'Escolha de que conta sai.' : 'Escolha a conta de onde sai.');
  if (!d) return aviso('destino', f.tipo === 'acerto' ? 'Escolha em qual conta entra.' : 'Escolha a conta para onde vai.');
  if (c.ehCartao || d.ehCartao) return aviso('conta', 'Use contas, não cartões.');
  if (f.tipo === 'transferência' && c.dono !== d.dono) return aviso('destino', 'Transferência é entre contas da mesma pessoa. Entre vocês dois, use o acerto.');
  if (f.tipo === 'acerto' && c.dono === d.dono) return aviso('destino', 'O acerto é de uma pessoa para a outra.');
  return '';
}

function partes(app, f, valorCent, pagador) {
  if (f.deQuem === 'Casal' && f.divisao.modo === 'valores' && Math.abs(valorCent) === f.valorCent) {
    const e = f.divisao.parteECent * (valorCent < 0 ? -1 : 1);
    return { parteE: R.real(e), parteG: R.real(valorCent - e) };
  }
  const p = R.dividir(valorCent, fracaoE(app, f), pagador);
  return { parteE: R.real(p.e), parteG: R.real(p.g) };
}

function pctDaRecorrencia(app, f) {
  if (f.deQuem !== 'Casal') return '';
  return Math.round(fracaoE(app, f) * 10000) / 100;
}

function op(tipo, aba, dados, grupo, extra) {
  const chave = aba === 'lancamentos' || aba === 'recorrencias' ? dados.codigo : dados.nome;
  return Object.assign({ aba, tipo, chave, dados, grupo }, extra || {});
}

function montarOps(app, f) {
  const ctx = app.ctx, g = app.grupo();
  const c = contaObj(app, f.conta), ehCartao = !!(c && c.ehCartao);
  const valorCent = f.negativo ? -f.valorCent : f.valorCent;
  const dm = f.tipo === 'despesa' || f.tipo === 'receita';
  const pagador = c ? c.dono : app.pessoa;
  const base = {
    tipo: f.tipo, nome: f.nome.trim() || (f.tipo === 'acerto' ? 'Acerto (Pix)' : f.tipo === 'transferência' ? 'Transferência' : ''),
    categoria: dm ? f.categoria : '', conta: f.conta, destino: dm ? '' : f.destino, deQuem: dm ? f.deQuem : '', obs: f.obs.trim()
  };
  const situacaoPelaData = (data) => (!ehCartao && data > app.hoje ? 'previsto' : 'efetivado');

  if (f.modo === 'novo') {
    if (f.repete && dm) {
      const rec = {
        codigo: R.novoCodigo('R'), nome: base.nome, tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem,
        pctE: pctDaRecorrencia(app, f), frequencia: 'mensal', inicio: f.data, fim: '', valor: R.real(f.valorCent),
        valorE: f.estimado ? 'estimado' : 'fixo', anterior: '', lancadaAte: '', obs: base.obs,
        // Crédito de VR que se repete entra sozinho na data, sem pedir confirmação.
        automatica: !f.estimado && f.tipo === 'receita' && app.ctx.contas[f.conta] && app.ctx.contas[f.conta].ehVR ? 'sim' : 'não'
      };
      const ops = [];
      if (f.data <= app.hoje) {
        const l = linha(Object.assign({}, base, partes(app, f, valorCent, pagador), {
          codigo: R.novoCodigo('L'), data: f.data, valor: R.real(valorCent), situacao: 'efetivado', recorrencia: rec.codigo,
          fatura: ehCartao ? R.faturaDaData(c, f.data) : ''
        }));
        if (ehCartao) rec.lancadaAte = f.data;
        ops.push(op('inserir', 'lancamentos', l, g));
      }
      ops.unshift(op('inserir', 'recorrencias', rec, g));
      return ops;
    }
    if (ehCartao && f.tipo === 'despesa' && f.parcelas > 1) {
      const compra = R.novoCodigo('C');
      return R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: c, fracE: fracaoE(app, f), pagador, fatura1: f.fat1 })
        .map(p => op('inserir', 'lancamentos', linha(Object.assign({}, base, {
          codigo: R.novoCodigo('L'), data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG, fatura: p.fatura,
          parcela: p.parcela, compra, situacao: 'efetivado'
        })), g));
    }
    const l = linha(Object.assign({}, base, dm ? partes(app, f, valorCent, pagador) : {}, {
      codigo: R.novoCodigo('L'), data: f.data, valor: R.real(valorCent), situacao: situacaoPelaData(f.data),
      fatura: ehCartao ? R.faturaDaData(c, f.data) : ''
    }));
    return [op('inserir', 'lancamentos', l, g)];
  }

  // Compra à vista que virou parcelada: a linha dela passa a ser a primeira parcela,
  // com o mesmo código, e as outras entram junto. Apagar e lançar de novo soltaria
  // o planejado que nasceu dela.
  if (f.modo === 'linha' && f.parcelas > 1 && podeParcelar(app, f)) {
    const o = f.original, compra = R.novoCodigo('C');
    const ops = R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: c, fracE: fracaoE(app, f), pagador, fatura1: f.fat1 }).map((p, k) => {
      const dados = linha(Object.assign({}, k ? {} : o._bruta || o, base, {
        codigo: k ? R.novoCodigo('L') : o.codigo, data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG,
        fatura: p.fatura, parcela: p.parcela, compra, situacao: 'efetivado'
      }));
      return k ? op('inserir', 'lancamentos', dados, g) : op('alterar', 'lancamentos', dados, g, { fp: (o._bruta && o._bruta._fp) || '' });
    });
    const plano = ctx.planejados.find(p => p.lancamento === o.codigo);
    if (plano) ops.push(Dados.op.alterar('planejados', plano.codigo, Object.assign({}, plano._bruta, { lancamento: compra }), g));
    return ops;
  }

  if (f.modo === 'linha') {
    const o = f.original;
    const mudouLugar = f.data !== o.data || f.conta !== o.conta;
    const l = linha(Object.assign({}, o._bruta || o, base, dm ? partes(app, f, valorCent, pagador) : { parteE: '', parteG: '' }, {
      data: f.data, valor: R.real(valorCent),
      fatura: ehCartao ? (mudouLugar || !R.ehMes(o.fatura) ? R.faturaDaData(c, f.data) : o.fatura) : (o.tipo === 'pagamento de fatura' ? o.fatura : ''),
      situacao: ehCartao ? 'efetivado' : (R.SITUACOES.indexOf(o.situacao) >= 0 ? o.situacao : situacaoPelaData(f.data))
    }));
    if (o.tipo === 'pagamento de fatura' || o.tipo === 'ajuste') { l.tipo = o.tipo; l.destino = o.destino; l.categoria = ''; l.deQuem = ''; l.parteE = ''; l.parteG = ''; }
    return [op('alterar', 'lancamentos', l, g, { fp: (o._bruta && o._bruta._fp) || '' })];
  }

  if (f.modo === 'compra') {
    const ops = f.parcelasOriginais.map(l => op('apagar', 'lancamentos', { codigo: l.codigo }, g, { fp: (l._bruta && l._bruta._fp) || '' }));
    const compra = f.compra;
    R.gerarParcelas({ data: f.data, valor: R.real(valorCent), n: f.parcelas, cartao: ehCartao ? c : null, fracE: fracaoE(app, f), pagador, fatura1: f.fat1 })
      .forEach(p => ops.push(op('inserir', 'lancamentos', linha(Object.assign({}, base, {
        codigo: R.novoCodigo('L'), data: p.data, valor: p.valor, parteE: p.parteE, parteG: p.parteG,
        fatura: ehCartao ? p.fatura : '', parcela: p.parcela, compra, situacao: ehCartao ? 'efetivado' : situacaoPelaData(p.data)
      })), g)));
    return ops;
  }

  const rec = f.rec;
  if (f.modo === 'mes') {
    const dados = linha(Object.assign({}, base, partes(app, f, valorCent, pagador), {
      codigo: f.codigo || R.novoCodigo('L'), data: f.dataOcorrencia, valor: R.real(valorCent), recorrencia: rec.codigo,
      // A que entra sozinha continua sem pedir confirmação, mesmo mudada só neste mês.
      situacao: ehCartao || rec._auto || f.dataOcorrencia <= app.hoje ? 'efetivado' : 'previsto', fatura: ehCartao ? R.faturaDaData(c, f.dataOcorrencia) : ''
    }));
    if (f.codigo) return [op('alterar', 'lancamentos', dados, g, { fp: (f.original._bruta && f.original._bruta._fp) || '' })];
    return [op('inserir', 'lancamentos', dados, g)];
  }

  // Daqui em diante: a regra atual termina na véspera e uma nova começa na data.
  const d = f.dataOcorrencia;
  const novaRegra = {
    nome: base.nome, tipo: f.tipo, categoria: f.categoria, conta: f.conta, deQuem: f.deQuem, pctE: pctDaRecorrencia(app, f),
    frequencia: rec.frequencia, valor: R.real(f.valorCent), valorE: f.estimado ? 'estimado' : 'fixo', obs: base.obs,
    // A regra nova herda o "entra sozinha" da antiga (o VR que muda de valor continua entrando sozinho).
    automatica: rec.automatica || ''
  };
  const ops = [];
  if (d <= rec.inicio) {
    ops.push(op('alterar', 'recorrencias', Object.assign({}, rec._bruta, novaRegra), g, { fp: rec._bruta._fp || '' }));
    return ops;
  }
  const nova = Object.assign({}, novaRegra, {
    codigo: R.novoCodigo('R'), inicio: d, fim: rec.fim || '', anterior: rec.codigo,
    lancadaAte: R.ehData(rec.lancadaAte) && rec.lancadaAte >= d ? rec.lancadaAte : ''
  });
  ops.push(op('alterar', 'recorrencias', Object.assign({}, rec._bruta, { fim: R.somaDias(d, -1) }), g, { fp: rec._bruta._fp || '' }));
  ops.push(op('inserir', 'recorrencias', nova, g));
  // As linhas já lançadas desta data em diante passam para a regra nova.
  (ctx.porRecTodas[rec.codigo] || []).filter(l => l.data >= d).forEach(l => {
    let dados = Object.assign({}, l._bruta, { recorrencia: nova.codigo });
    if (f.codigo && l.codigo === f.codigo) {
      dados = Object.assign(dados, base, partes(app, f, valorCent, pagador), { valor: R.real(valorCent), recorrencia: nova.codigo,
        fatura: ehCartao ? R.faturaDaData(c, l.data) : '' });
    }
    ops.push(op('alterar', 'lancamentos', linha(dados), g, { fp: (l._bruta && l._bruta._fp) || '' }));
  });
  return ops;
}
