// Os formulários dos planos: o plano, uma opção de um plano de escolher e um gasto, que sai de
// uma vez, todo mês ou aos poucos, como verba. O dinheiro que entra usa o mesmo do gasto.

import { R, esc, moeda, dataBR, mesCurto, lerNumero } from '../formato.js';
import { campoValor, paraCampo, textoDeCentavos } from '../valor.js';
import { topoVolta, opcoesSelect, listaDeContas, nadaAqui } from './comum.js';
import * as Planos from '../planos.js';
import * as Acoes from '../acoes.js';
import * as Dados from '../dados.js';

export const formulario = true;

const QUEM = ['Casal', 'Eduardo', 'Geovana'];
const TIPOS = ['escolher', 'juntar', 'organizar'];
const reais = texto => lerNumero(texto);
const centavos = texto => { const n = reais(texto); return n === null ? 0 : R.cent(n); };
const escreverPct = n => String(n).replace('.', ',');

/* ------------------------------------------------------------- os campos */

const campoTexto = (rotulo, campo, valor, dica = '', mais = '') => `<div class="campo"><span class="rot">${rotulo}</span><input class="texto" type="text" data-campo="${campo}" value="${esc(valor)}" placeholder="${esc(dica)}" aria-label="${esc(rotulo)}" autocomplete="off" enterkeyhint="done"${mais}></div>`;
const campoDinheiro = (rotulo, campo, valor, mais = '') => `<div class="campo"><span class="rot">${esc(rotulo)}</span>${campoValor({ classe: 'texto num', atributos: `data-campo="${campo}" aria-label="${esc(rotulo)}"${mais}`, valor, cifra: true })}</div>`;
const mostrado = (texto, ajuda, vago) => `<span class="val"><span${vago ? ' class="ph"' : ''}>${esc(texto)}</span>${ajuda ? `<span class="ajuda">${esc(ajuda)}</span>` : ''}</span>`;
const campoLista = (rotulo, campo, texto, opcoes, ajuda = '', vago = false) => `<label class="campo"><span class="rot">${rotulo}</span>${mostrado(texto, ajuda, vago)}<select class="sobre" data-campo="${campo}" aria-label="${rotulo}">${opcoes}</select></label>`;
const campoData = (rotulo, valor, ajuda = '') => `<label class="campo"><span class="rot">${rotulo}</span>${mostrado(valor ? dataBR(valor) : 'Escolha', ajuda)}<input class="sobre" type="date" data-campo="data" value="${esc(valor)}" aria-label="${rotulo}"></label>`;
const botoes = (campo, rotulo, lista, atual) => `<div class="sg" role="group" aria-label="${rotulo}">${lista.map(([valor, texto]) => `<button class="pilula" data-acao="marcar" data-qual="${campo}" data-valor="${esc(valor)}" aria-pressed="${valor === atual}">${texto}</button>`).join('')}</div>`;
const cheio = (rotulo, dentro) => `<div class="campo-cheio"><p class="rot">${rotulo}</p>${dentro}</div>`;

function campoMes(app, rotulo, f, de, ate) {
  const meses = [];
  for (let m = de; m <= ate; m = R.somaMesesAoMes(m, 1)) meses.push(m);
  if (R.ehMes(f.mes) && !meses.includes(f.mes)) meses.unshift(f.mes);
  return campoLista(rotulo, 'mes', R.nomeDoMes(f.mes), opcoesSelect(meses.map(m => ({ valor: m, texto: R.nomeDoMes(m) })), f.mes));
}

// Casal, Eduardo ou Geovana e, no que é do casal, quanto é de cada um.
function campoDeQuem(f) {
  const pct = reais(f.pct), meio = pct === 50, certo = pct !== null && pct >= 0 && pct <= 100;
  const divisao = f.deQuem !== 'Casal' ? '' : `<div class="divisao"><p data-dica="divisao">${certo ? (meio ? 'Metade para cada.' : `${escreverPct(pct)}% do Eduardo e ${escreverPct(Math.round((100 - pct) * 100) / 100)}% da Geovana.`) : ''}</p>${f.dividir ? '' : '<button class="botao-texto" data-acao="dividir">Mudar divisão</button>'}</div>`;
  return cheio('De quem', botoes('deQuem', 'De quem', QUEM.map(q => [q, q]), f.deQuem) + divisao) + (f.deQuem === 'Casal' && f.dividir ? `<div class="campo"><span class="rot">% do Eduardo</span><input class="texto num" inputmode="decimal" data-campo="pct" value="${esc(f.pct)}" aria-label="% do Eduardo"></div>` : '');
}
const doDivisor = (app, b) => ({ deQuem: QUEM.includes(b.deQuem) ? b.deQuem : 'Casal', pct: escreverPct(b.deQuem === 'Casal' && R.ehNumero(b.pctE) ? b.pctE : app.ctx.config.divisaoPadrao), dividir: false });
const erroDaDivisao = f => { const p = reais(f.pct); return f.deQuem === 'Casal' && (p === null || p < 0 || p > 100) ? 'O % do Eduardo vai de 0 a 100.' : ''; };
const divisao = f => ({ deQuem: f.deQuem, pctE: f.deQuem === 'Casal' ? reais(f.pct) : '' });

const somar = (rotulo, valor, lado) => `<div class="tot"><span><span class="lbl">${rotulo}</span><b class="num">${valor}</b></span>${lado}</div>`;
const tela = (titulo, f, volta, dentro, depois = '') => `<div class="tela sem-barra plano formulario">${topoVolta(titulo, volta)}
    ${f.original && f.original.motivos ? `<div class="faixa-erro"><span>Na planilha: ${esc(f.original.motivos.join('; '))}.</span></div>` : ''}
    ${f.erro ? `<p class="erro-texto" role="alert">${esc(f.erro)}</p>` : ''}
    <div class="form">${dentro}</div>${depois}</div>
  <div class="rodape-fixo"><div><button class="botao" data-acao="salvar">Salvar</button></div></div>`;

/* --------------------------------------------------------------- o plano */

// O nome costuma dizer de qual teto o plano faz parte.
const CATEGORIA = [[/^(?:apartamento|ap[eê]|casa|im[oó]vel|aluguel|quarto)\b/i, 'Moradia'], [/^(?:carro|moto|bicicleta)\b/i, 'Transporte'], [/^plano de sa[uú]de/i, 'Saúde']];
function categoriaDoNome(app, nome) {
  const achou = CATEGORIA.find(([jeito]) => jeito.test(nome.trim())), c = achou && app.ctx.categorias[achou[1]];
  return c && c.ativa && c.tipo === 'despesa' ? c.nome : '';
}

function abrirPlano(app, codigo) {
  const { ctx } = app, novo = app.rota === 'plano-criar', p = novo ? null : ctx.todosPlanos.find(x => x.codigo === codigo) || Planos.acharPlano(ctx, codigo), mesQueVem = R.somaMesesAoMes(R.mesDe(app.hoje), 1);
  if (!novo && !p) return { sumiu: true };
  const b = p && !p.solto ? p._bruta : {}, tipo = novo ? codigo : p.tipo;
  return Object.assign({
    codigo: p ? p.codigo : '', original: p, solto: !!(p && p.solto), tipo: TIPOS.includes(tipo) ? tipo : 'organizar', nome: p ? p.nome : '', categoria: b.categoria || '', tocouCategoria: !!b.categoria,
    mes: p && p._mes ? p._mes : R.ehMes(b.mes) ? b.mes : mesQueVem, tocouMes: !novo, valor: paraCampo(b.valor), data: R.ehData(b.data) ? b.data : '', guardado: b.guardado ? paraCampo(b.guardado) : ''
  }, doDivisor(app, b));
}

// Até que mês dá para começar a juntar: o anterior ao da data ou, se ela for agora, o dela.
function limiteDeJuntar(app, f) {
  const mesHoje = R.mesDe(app.hoje);
  return R.ehData(f.data) ? R.maior(R.somaMesesAoMes(R.mesDe(f.data), -1), mesHoje) : R.somaMesesAoMes(mesHoje, 24);
}

function contaDoForm(app, f) {
  const valor = reais(f.valor);
  if (!(valor > 0) || !R.ehData(f.data) || f.data < app.hoje) return '';
  const c = R.contaDeJuntar(app.ctx, { codigo: f.codigo, valor, guardado: reais(f.guardado) || 0, data: f.data, _mes: f.mes, _fracE: 0.5 });
  if (!c.falta || !c.meses.length) return '';
  return somar('Guardar por mês', moeda(c.meses[0].v), `<span class="lbl">${esc(mesCurto(c.de) + (c.de === c.ate ? '' : ' a ' + mesCurto(c.ate)))}</span>`);
}

function tetoDaCategoria(app, f) {
  const t = f.categoria && R.tetoDoPlano(app.ctx, { categoria: f.categoria, _mes: f.mes });
  return t ? `teto de ${t.nome}, ${moeda(t.limite)}` : '';
}

function formDoPlano(app, f) {
  const { ctx } = app, p = f.original, vale = !!(p && p._vale), mesHoje = R.mesDe(app.hoje), ate = R.somaMesesAoMes(mesHoje, 35);
  const exemplo = { escolher: 'Apartamento', juntar: 'Viagem de dezembro', organizar: 'Mudança' }[f.tipo];
  let h = campoTexto('Nome', 'nome', f.nome, f.solto ? '' : 'Ex: ' + exemplo);
  if (f.tipo === 'escolher') {
    const cats = ctx.listaCategorias.filter(c => c.tipo === 'despesa' && (c.ativa || c.nome === f.categoria)).map(c => c.nome);
    h += campoLista('Categoria', 'categoria', f.categoria || 'Escolha', opcoesSelect(cats, f.categoria, 'Escolha'), tetoDaCategoria(app, f) || (f.categoria ? '' : 'para comparar com o teto dela')) + (vale ? '' : campoMes(app, 'Se for em', f, mesHoje, ate));
  }
  if (f.tipo === 'juntar') {
    h += campoDinheiro('Total', 'valor', f.valor) + campoData('Data', f.data, 'quando o dinheiro vai ser usado') + campoDinheiro('Já guardado', 'guardado', f.guardado)
      + campoMes(app, 'Começar em', f, mesHoje, limiteDeJuntar(app, f)) + campoDeQuem(f) + `<div data-dica="porMes">${contaDoForm(app, f)}</div>`;
  }
  // O mês só importa quando algum gasto depende dele.
  if (f.tipo === 'organizar' && !f.solto && (!p || !p.gastos || !p.gastos.length || p.gastos.some(g => g._mesSo))) h += campoMes(app, vale ? 'Mês ' + Planos.doPlano(f.nome) : 'Se for em', f, mesHoje, ate);
  const fim = !p ? '' : `<div class="fim-form">${vale ? '<button class="botao-borda" data-acao="simular">Voltar para simulação</button>' : ''}<button class="botao-borda perigo" data-acao="apagar">Apagar o plano</button></div>`;
  return tela(p ? 'Editar o plano' : 'Novo plano', f, p ? Planos.rota('plano', f.codigo) : 'plano-novo', h, fim);
}

function erroDoPlano(app, f) {
  if (!f.nome.trim()) return 'Falta o nome.';
  if (f.tipo === 'escolher' && !f.categoria) return 'Escolha a categoria.';
  if (f.tipo !== 'juntar') return '';
  const valor = centavos(f.valor), antigo = f.original && f.original.data === f.data;
  if (valor <= 0) return 'Digite o total, por exemplo 5.500,00.';
  if (!R.ehData(f.data)) return 'Escolha a data.';
  if (f.data < app.hoje && !antigo) return 'Escolha uma data de hoje em diante.';
  if (centavos(f.guardado) > valor) return 'O que já está guardado passa do total.';
  return erroDaDivisao(f);
}

function salvarPlano(app, f) {
  const g = app.grupo(), nome = f.nome.trim();
  if (f.solto) { app.salvar([Planos.mudarGasto(f.original.gastos[0], { nome }, g)], 'Plano salvo'); app.voltar(Planos.rota('plano', f.codigo)); return; }
  const dados = Object.assign({ nome, tipo: f.tipo, mes: f.mes }, f.tipo === 'escolher' ? { categoria: f.categoria } : {}, f.tipo === 'juntar' ? Object.assign({ valor: reais(f.valor), data: f.data, guardado: reais(f.guardado) || '' }, divisao(f)) : {});
  if (f.original) { app.salvar([Planos.mudarPlano(f.original, dados, g)], 'Plano salvo'); app.voltar(Planos.rota('plano', f.codigo)); return; }
  const codigo = R.novoCodigo('N');
  app.salvar([Dados.op.inserir('planos', Object.assign({ codigo, situacao: 'simulação' }, dados), g)]);
  app.voltarPara(Planos.rota('plano', codigo));
}

// Voltar para simulação só pergunta antes quando mexe em contas de todo mês.
function simular(app, p) {
  const fazer = () => { const ops = Planos.opsDeSituacao(app, p, false); Acoes.salvarComDesfazer(app, ops, p.nome + ' voltou para simulação', p.nome + ' está valendo'); app.voltar(Planos.rota('plano', p.codigo)); };
  const gastos = p.tipo === 'escolher' && p._opcao ? p._opcao.gastos : [], novos = gastos.filter(g => !g.troca && g.lancamento), trocas = gastos.filter(g => g.troca && g.obs);
  if (!novos.length && !trocas.length) { fazer(); return; }
  const frases = novos.map(g => `${g.nome} sai das contas de todo mês.`).concat(trocas.map(g => `${g.nome} volta ao que era, ${g.obs.replace(/^antes, /, '')}.`));
  app.abrirFolha({
    html: `<h2>Voltar para simulação?</h2><div>${frases.map(t => `<p class="explica">${esc(t)}</p>`).join('')}<p class="explica">O que já foi pago continua lançado.</p></div>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio" data-acao="sim">Sim, voltar</button></div>`,
    acoes: { sim: () => { app.fecharFolha(); fazer(); } }
  });
}

function perguntarSeApaga(app, titulo, explica, fazer) {
  app.abrirFolha({
    html: `<h2>${esc(titulo)}</h2><p class="explica">${esc(explica)} Logo depois, dá para desfazer por alguns segundos.</p>
      <div class="botoes"><button class="botao-borda" data-acao="fechar-folha">Cancelar</button><button class="botao medio perigo" data-acao="sim">Apagar</button></div>`,
    acoes: { sim: () => { app.fecharFolha(); fazer(); } }
  });
}

function apagarPlano(app, f) {
  const p = f.original, n = p.tipo === 'escolher' ? (p.opcoes || []).length : (p.gastos || []).length, soUm = p.solto || !n;
  const leva = soUm ? 'O plano sai da lista.' : `O plano sai da lista com ${p.tipo === 'escolher' ? (n === 1 ? 'a opção dele' : `as ${n} opções dele`) : n === 1 ? 'o gasto dele' : `os ${n} gastos dele`}.`;
  const lancou = (app.ctx.porPlano[p.codigo] || []).length || (p.gastos || []).some(g => R.lancadosDoGasto(app.ctx, g).length);
  const fica = p.tipo === 'escolher' ? (p._vale ? ' As contas de todo mês que ele criou continuam nas recorrências.' : '') : lancou ? ' O que já foi lançado continua nos lançamentos.' : '';
  perguntarSeApaga(app, `Apagar ${f.nome || 'o plano'}?`, leva + fica, () => {
    const alvo = p.motivos ? [Dados.op.apagar('planos', p.codigo, app.grupo(), p._bruta)] : Planos.opsDeApagar(app, p);
    Acoes.salvarComDesfazer(app, alvo, 'Plano apagado', 'Voltou');
    app.sairDe(p.codigo, 'planos');
  });
}

/* --------------------------------------------------------------- a opção */

function abrirOpcao(app, codigoDoPlano, codigo) {
  const { ctx } = app, plano = Planos.acharPlano(ctx, codigoDoPlano), o = codigo === 'nova' ? null : ctx.todosPlanos.find(x => x.codigo === codigo);
  if (!plano || plano.tipo !== 'escolher' || (codigo !== 'nova' && !o)) return { sumiu: true };
  const gastos = o ? ctx.todosPlanejados.filter(g => g.plano === o.codigo && g.codigo) : [], doNome = o ? Planos.nomeDoPrincipal(plano, o.nome) : '', principal = gastos.find(g => !g.troca && g.nome === doNome) || null, base = R.contasDoPlano(ctx, plano);
  return {
    plano, codigo: o ? o.codigo : '', original: o, nome: o ? o.nome : '', dica: Planos.nomeDaOpcao(plano), principal, aluguel: principal ? paraCampo(principal.valor) : '',
    extras: gastos.filter(g => !g.troca && g !== principal).map(g => ({ gasto: g, nome: g.nome, valor: paraCampo(g.valor) })),
    contas: R.contasDaOpcao(ctx, plano, o).map(c => { const gasto = gastos.find(g => g.troca && R.regrasDaConta(ctx, g.troca).includes(c.rec)) || null; return { rec: c.rec, nome: c.nome, hoje: c.valor, gasto, valor: textoDeCentavos(gasto && R.ehNumero(gasto.valor) ? R.cent(gasto.valor) : c.valor) }; }),
    outras: base.outras, teto: base.teto, obs: o ? o.obs : ''
  };
}

function totalDaOpcao(f) {
  const t = centavos(f.aluguel) + f.outras + f.extras.concat(f.contas).reduce((s, x) => s + centavos(x.valor), 0), sobra = f.teto ? f.teto.limite - t : null;
  return somar('Total por mês', moeda(t), sobra === null ? '' : sobra < 0 ? `<span class="passa-texto">passa ${moeda(-sobra)}</span>` : `<span class="ok">${sobra ? 'cabe, sobram ' + moeda(sobra) : 'cabe, sem sobrar nada'}</span>`);
}

function formDaOpcao(app, f) {
  const casa = Planos.ehCasa(f.plano), deOnde = f.teto && !f.teto.resto ? f.teto.nome : f.plano.categoria;
  const dentro = campoTexto('Nome', 'nome', f.nome, f.dica) + campoDinheiro(casa ? 'Aluguel' : 'Valor por mês', 'aluguel', f.aluguel)
    + f.extras.map((x, i) => `<div class="campo extra"><input class="texto" type="text" data-campo="extra-nome" data-i="${i}" value="${esc(x.nome)}" placeholder="${casa ? 'Ex: IPTU' : 'Nome do gasto'}" aria-label="Nome do gasto" autocomplete="off">${campoValor({ classe: 'texto num', atributos: `data-campo="extra-valor" data-i="${i}" aria-label="Valor por mês"`, valor: x.valor, cifra: true })}</div>`).join('')
    + `<button class="botao-texto ad" data-acao="mais-um">Adicionar outro gasto${casa ? ', como o IPTU' : ''}</button>`
    + (f.contas.length ? `<h3>As contas de ${esc(deOnde)} de hoje</h3><p class="lbl">mude só as que forem diferentes ${casa ? 'lá' : 'nesta opção'}</p>${f.contas.map((c, i) => campoDinheiro(c.nome, 'conta', c.valor, ` data-i="${i}"`)).join('')}` : '')
    + campoTexto('Observação', 'obs', f.obs, casa ? 'link do anúncio, endereço' : 'link, contato') + `<div data-dica="total">${totalDaOpcao(f)}</div>`;
  return tela(f.original ? 'Editar a opção' : 'Nova opção', f, Planos.rota('plano', f.plano.codigo), dentro, f.original ? '<div class="fim-form"><button class="botao-borda perigo" data-acao="apagar">Apagar esta opção</button></div>' : '');
}

const erroDaOpcao = f => (f.extras.some(x => centavos(x.valor) && !x.nome.trim()) ? 'Dê um nome a cada gasto que você adicionou.' : '');

function salvarOpcao(app, f) {
  const g = app.grupo(), nome = f.nome.trim() || f.dica, { plano } = f, codigo = f.codigo || R.novoCodigo('N'), ops = [];
  if (!f.original) {
    ops.push(Dados.op.inserir('planos', { codigo, nome, tipo: R.OPCAO, plano: plano.codigo, obs: f.obs.trim() }, g));
    // A primeira já nasce ligada.
    if (!plano._opcao) ops.push(Planos.mudarPlano(plano, { opcao: codigo }, g));
  } else if (nome !== f.original.nome || f.obs.trim() !== f.original.obs || f.original.motivos) ops.push(Planos.mudarPlano(f.original, { nome, obs: f.obs.trim(), tipo: R.OPCAO, plano: plano.codigo }, g));
  // Cada linha com valor é um gasto de todo mês da opção. A que ficou sem valor sai.
  const guardar = (gasto, dados, fica) => {
    if (!fica) { if (gasto) ops.push(...Planos.opsDeApagarGasto(gasto, g)); return; }
    if (!gasto) ops.push(Dados.op.inserir('planejados', Object.assign({ codigo: R.novoCodigo('P'), categoria: plano.categoria, deQuem: 'Casal', plano: codigo, jeito: R.TODO_MES, sentido: 'sai', meses: 0 }, dados), g));
    else if (gasto.motivos || gasto.nome !== dados.nome || R.cent(gasto.valor) !== R.cent(dados.valor)) ops.push(Planos.mudarGasto(gasto, dados, g));
  };
  guardar(f.principal, { nome: Planos.nomeDoPrincipal(plano, nome), valor: reais(f.aluguel) }, centavos(f.aluguel) > 0);
  f.extras.forEach(x => guardar(x.gasto, { nome: x.nome.trim(), valor: reais(x.valor) }, centavos(x.valor) > 0));
  f.contas.forEach(c => guardar(c.gasto, { nome: c.nome, categoria: c.rec.categoria, valor: reais(c.valor) || 0, troca: c.rec.codigo }, centavos(c.valor) !== c.hoje));
  if (ops.length) app.salvar(ops, f.original ? 'Opção salva' : '');
  app.voltar(Planos.rota('plano', plano.codigo));
}

function apagarOpcao(app, f) {
  perguntarSeApaga(app, `Apagar ${f.original.nome || 'a opção'}?`, 'A opção sai do plano.', () => {
    const g = app.grupo();
    Acoes.salvarComDesfazer(app, Planos.opsDeApagarOpcao(app.ctx, f.original, g).concat(f.plano.opcao === f.codigo ? Planos.mudarPlano(f.plano, { opcao: '' }, g) : []), 'Opção apagada', 'Voltou');
    app.sairDe(f.codigo, Planos.rota('plano', f.plano.codigo));
  });
}

/* --------------------------------------------------------------- o gasto */

const entre = (de, ate) => (+ate.slice(0, 4) - +de.slice(0, 4)) * 12 + +ate.slice(5) - +de.slice(5);
function abrirGasto(app, codigoDoPlano, codigo) {
  const { ctx } = app, p = codigo === 'novo' ? null : ctx.todosPlanejados.find(x => x.codigo === codigo), b = p ? p._bruta : {};
  const casa = ctx.planosPorCodigo[p && p.plano ? p.plano : codigoDoPlano], plano = casa && casa._pai ? null : casa || null;
  if (codigo === 'novo' ? !plano || plano.tipo !== 'organizar' : !p) return { sumiu: true };
  const irmaos = plano ? plano.gastos.filter(g => !g._entra) : [], ultimo = irmaos[irmaos.length - 1], jeito = R.JEITOS.includes(b.jeito) ? b.jeito : R.UMA_VEZ;
  // Quem acrescenta um gasto conta os meses a partir do plano. Se o mês dele já passou, começa no atual.
  const comMes = !!plano && (!plano.solto || !p), jaPassaram = plano ? Math.max(0, entre(plano._mes, R.mesDe(app.hoje))) : 0;
  return Object.assign({
    plano, codigo: p ? p.codigo : '', original: p, comMes, sentido: b.sentido === 'entra' ? 'entra' : 'sai', nome: b.nome || '', valor: paraCampo(b.valor), jeito,
    quando: !comMes || R.ehData(b.data) ? 'data' : String(p ? Math.round(R.num(b.meses, 0)) : jaPassaram), data: R.ehData(b.data) ? b.data : '',
    vezes: jeito === R.TODO_MES && R.ehNumero(b.parcelas) ? String(b.parcelas) : '', parcelas: jeito === R.UMA_VEZ && R.ehNumero(b.parcelas) && b.parcelas > 1 ? String(b.parcelas) : '1',
    categoria: p ? b.categoria || '' : ultimo ? ultimo.categoria : '', conta: b.conta || '', obs: b.obs || ''
  }, doDivisor(app, b));
}

const contaObj = (app, nome) => app.ctx.contas[nome] || app.ctx.cartoes[nome] || null;
const mesDoGasto = f => (f.quando === 'data' ? (R.ehData(f.data) ? R.mesDe(f.data) : '') : R.somaMesesAoMes(f.plano._mes, +f.quando));
const parcela = f => f.sentido === 'sai' && f.jeito === R.UMA_VEZ;

function dicaDasParcelas(app, f) {
  const c = contaObj(app, f.conta), n = parseInt(f.parcelas, 10), v = centavos(f.valor), cada = n > 1 && v ? moeda(Math.floor(v / n)) + ' cada' : '';
  if (!c) return cada || 'se for no cartão';
  return R.ehData(f.data) && f.quando === 'data' ? [cada && cada + ', a primeira', 'na fatura de ' + mesCurto(R.faturaDaData(c, f.data))].filter(Boolean).join(' ') : cada;
}

function camposDeQuando(app, f) {
  const todoMes = f.jeito === R.TODO_MES, rotulo = todoMes ? 'Começa' : 'Quando', mes = mesDoGasto(f), porEnquanto = f.plano && !f.plano._vale ? ', por enquanto' : '';
  let h = '';
  if (f.comMes) {
    const nomes = n => Planos.mesDoPlano(f.plano.nome, n), atual = +f.quando, meses = Array.from({ length: 19 }, (_, k) => k - 6);
    if (f.quando !== 'data' && !meses.includes(atual)) meses.push(atual);
    const opcoes = meses.sort((a, b) => a - b).map(n => ({ valor: String(n), texto: nomes(n) })).concat({ valor: 'data', texto: 'Numa data certa' });
    h = campoLista(rotulo, 'quando', f.quando === 'data' ? 'Numa data certa' : nomes(atual), opcoesSelect(opcoes, f.quando), f.quando === 'data' ? '' : R.nomeDoMes(mes) + porEnquanto);
  }
  if (f.quando === 'data') h += campoData(f.comMes ? (todoMes ? 'Primeira vez' : 'Data') : rotulo, f.data, f.data && f.data < app.hoje ? 'essa data já passou' : '');
  if (todoMes) {
    const ate = n => (mes ? 'até ' + R.nomeDoMes(R.somaMesesAoMes(mes, n - 1)) : ''), vezes = Array.from({ length: 59 }, (_, k) => k + 2), n = +f.vezes;
    if (n && !vezes.includes(n)) vezes.push(n);
    h += campoLista('Termina', 'vezes', n ? `Depois de ${n} ${n === 1 ? 'vez' : 'vezes'}` : 'Sem fim', opcoesSelect([{ valor: '', texto: 'Sem fim' }].concat(vezes.map(k => ({ valor: String(k), texto: [`${k} vezes`, ate(k)].filter(Boolean).join(', ') }))), f.vezes), n ? ate(n) : '');
  }
  return h;
}

function formDoGasto(app, f) {
  const { ctx } = app, entra = f.sentido === 'entra', p = f.original, cartao = !!(contaObj(app, f.conta) || {}).ehCartao, umaVez = f.jeito === R.UMA_VEZ;
  const cats = ctx.listaCategorias.filter(c => c.tipo === 'despesa' && (c.ativa || c.nome === f.categoria)).map(c => c.nome), contas = [{ valor: '', texto: 'escolher depois' }].concat(listaDeContas(app, (c, ehCartao) => !entra || !ehCartao));
  if (f.conta && !contas.some(c => c.valor === f.conta)) contas.push({ valor: f.conta, texto: f.conta });
  const dentro = `<div class="campo-cheio">${botoes('sentido', 'Sai ou entra', [['sai', 'Sai'], ['entra', 'Entra']], f.sentido)}</div>`
    + campoTexto('Nome', 'nome', f.nome) + campoDinheiro('Valor', 'valor', f.valor)
    + cheio('Como vai ser', botoes('jeito', 'Como vai ser', [[R.UMA_VEZ, 'De uma vez'], [R.TODO_MES, 'Todo mês']].concat(entra ? [] : [[R.VERBA, 'Verba']]), f.jeito) + (f.jeito === R.VERBA ? '<span class="lbl">As compras vão abatendo até acabar.</span>' : ''))
    + camposDeQuando(app, f) + campoDeQuem(f)
    + (entra ? '' : campoLista('Categoria', 'categoria', f.categoria || 'Escolha', opcoesSelect(cats, f.categoria, 'Escolha')))
    + campoLista(entra ? 'Conta' : 'Conta ou cartão', 'conta', f.conta || 'escolher depois', opcoesSelect(contas, f.conta), '', !f.conta)
    + (parcela(f) && (cartao || !f.conta) ? `<div class="campo explicado"><span class="rot">Parcelas<br><span class="lbl" data-dica="parcelas">${esc(dicaDasParcelas(app, f))}</span></span><input class="texto num" inputmode="numeric" data-campo="parcelas" value="${esc(f.parcelas)}" aria-label="Parcelas" style="flex:0 0 64px;width:64px"></div>` : '')
    + campoTexto('Observação', 'obs', f.obs, 'opcional');
  const feito = p && p._lancado && umaVez ? '<p class="explica">Este gasto já virou lançamento, e mudar aqui não mexe no que foi lançado.</p>' : '';
  const titulo = p ? (entra ? 'Editar a entrada' : f.jeito === R.VERBA ? 'Editar a verba' : 'Editar o gasto') : entra ? 'Nova entrada' : 'Novo gasto';
  return tela(titulo, f, f.plano ? Planos.rota('plano', f.plano.codigo) : 'planos', dentro + feito, p ? `<div class="fim-form"><button class="botao-borda perigo" data-acao="apagar">Apagar ${entra ? 'a entrada' : f.jeito === R.VERBA ? 'a verba' : 'o gasto'}</button></div>` : '');
}

function erroDoGasto(app, f) {
  if (!f.nome.trim()) return 'Falta o nome.';
  if (centavos(f.valor) <= 0) return 'Digite o valor, por exemplo 800,00.';
  if (f.quando === 'data' && !R.ehData(f.data)) return 'Escolha a data.';
  if (f.sentido === 'sai' && !f.categoria) return 'Escolha a categoria.';
  // Sem um plano que o segure, o gasto precisa dizer de onde sai.
  if (!f.plano && !f.conta) return 'Escolha a conta ou o cartão.';
  const n = Number(f.parcelas);
  if (parcela(f) && !(Number.isInteger(n) && n >= 1 && n <= 48)) return 'As parcelas vão de 1 a 48.';
  return erroDaDivisao(f);
}

function salvarGasto(app, f) {
  const g = app.grupo(), c = contaObj(app, f.conta), entra = f.sentido === 'entra', { plano, original: p } = f;
  const dados = Object.assign({
    nome: f.nome.trim(), categoria: entra ? '' : f.categoria, valor: reais(f.valor), data: f.quando === 'data' ? f.data : '', meses: f.quando === 'data' ? '' : +f.quando, conta: f.conta,
    parcelas: f.jeito === R.TODO_MES ? (f.vezes ? +f.vezes : '') : parcela(f) && (!c || c.ehCartao) ? Number(f.parcelas) : 1, obs: f.obs.trim(), jeito: f.jeito, sentido: f.sentido
  }, divisao(f));
  // O gasto solto que ganha companhia, ou que fica sem conta, passa para um plano de verdade.
  const aberto = plano && plano.solto && (!p || !f.conta) ? Planos.opsDeAbrirPlano(plano, g) : null, ops = [];
  if (p) ops.push(...(aberto ? [aberto.ops[0]] : []), Planos.mudarGasto(p, Object.assign(dados, { plano: aberto ? aberto.codigo : plano && !plano.solto ? plano.codigo : '' }), g));
  else ops.push(...(aberto ? aberto.ops : []), Dados.op.inserir('planejados', Object.assign({ codigo: R.novoCodigo('P'), plano: aberto ? aberto.codigo : plano.codigo }, dados), g));
  app.salvar(ops, (entra ? 'Entrada ' : f.jeito === R.VERBA ? 'Verba ' : 'Gasto ') + (p ? 'salv' : 'adicionad') + (entra || f.jeito === R.VERBA ? 'a' : 'o'));
  app.voltar(plano ? Planos.rota('plano', plano.codigo) : 'planos');
}

function apagarGasto(app, f) {
  const p = f.original, solto = !p.plano;
  perguntarSeApaga(app, `Apagar ${p.nome || 'o gasto'}?`, solto ? 'O plano sai da lista.' : 'O gasto sai do plano.' + (p._lancado || (p.lancamento || '') ? ' O que já foi lançado continua nos lançamentos.' : ''), () => {
    Acoes.salvarComDesfazer(app, Planos.opsDeApagarGasto(p, app.grupo()), 'Apagado', 'Voltou');
    app.sairDe(p.codigo, f.plano && !solto ? Planos.rota('plano', f.plano.codigo) : 'planos');
  });
}

/* ----------------------------------------------------------------- a tela */

const FORMS = {
  'plano-criar': [abrirPlano, formDoPlano, erroDoPlano, salvarPlano],
  'plano-editar': [abrirPlano, formDoPlano, erroDoPlano, salvarPlano, apagarPlano],
  opcao: [abrirOpcao, formDaOpcao, (app, f) => erroDaOpcao(f), salvarOpcao, apagarOpcao],
  gasto: [abrirGasto, formDoGasto, erroDoGasto, salvarGasto, apagarGasto]
};

// O que está sendo escrito, até salvar ou sair da tela.
function rascunho(app) {
  const chave = [app.rota].concat(app.partes).join('/');
  if (!app.formPlano || app.formPlano.chave !== chave) app.formPlano = Object.assign({ chave, erro: '' }, FORMS[app.rota][0](app, ...app.partes));
  return app.formPlano;
}

export function render(app) {
  if (!Planos.podeMexer()) return `<div class="tela sem-barra">${topoVolta('Plano', 'planos')}<p class="explica">${Planos.SEM_SCRIPT}</p></div>`;
  const f = rascunho(app);
  return f.sumiu ? `<div class="tela sem-barra">${topoVolta('Plano', 'planos')}${nadaAqui('Isto não está mais na planilha.')}</div>` : FORMS[app.rota][1](app, f);
}

const dica = (nome, html) => { const el = document.querySelector(`[data-dica="${nome}"]`); if (el) el.innerHTML = html; };
const DE_TEXTO = ['nome', 'valor', 'guardado', 'pct', 'obs', 'parcelas', 'aluguel'];

export function aoDigitar(app, alvo, ev) {
  const f = rascunho(app), { campo, i } = alvo.dataset;
  if (campo === 'extra-nome') { f.extras[+i].nome = alvo.value; return; }
  if (campo === 'extra-valor' || campo === 'conta' && i !== undefined) {
    (campo === 'conta' ? f.contas : f.extras)[+i].valor = alvo.value;
    dica('total', totalDaOpcao(f));
    return;
  }
  if (DE_TEXTO.includes(campo)) {
    f[campo] = alvo.value;
    if (campo === 'nome' && f.tipo === 'escolher' && !f.tocouCategoria && ev.type === 'change') { const c = categoriaDoNome(app, f.nome); if (c && c !== f.categoria) { f.categoria = c; app.redesenhar(); } }
    if (campo === 'aluguel') dica('total', totalDaOpcao(f));
    if (campo === 'valor' || campo === 'guardado') { if (f.tipo === 'juntar') dica('porMes', contaDoForm(app, f)); }
    if (campo === 'valor' || campo === 'parcelas') { if (f.jeito) dica('parcelas', esc(dicaDasParcelas(app, f))); }
    return;
  }
  if (ev.type !== 'change') return;
  if (campo === 'data') { if (alvo.value && !R.ehData(alvo.value)) return; f.data = alvo.value; if (f.tipo === 'juntar') f.mes = R.menor(f.tocouMes ? f.mes : R.somaMesesAoMes(R.mesDe(app.hoje), 1), limiteDeJuntar(app, f)); } else f[campo] = alvo.value;
  if (campo === 'categoria') f.tocouCategoria = true;
  if (campo === 'mes') f.tocouMes = true;
  app.redesenhar();
}

export const acoes = {
  marcar(app, alvo) {
    const f = rascunho(app), { qual, valor } = alvo.dataset;
    if (f[qual] === valor) return;
    f[qual] = valor;
    // O dinheiro que entra não é verba nem vai para um cartão.
    if (qual === 'sentido' && valor === 'entra') { if (f.jeito === R.VERBA) f.jeito = R.UMA_VEZ; if ((contaObj(app, f.conta) || {}).ehCartao) f.conta = ''; }
    app.redesenhar();
  },
  dividir(app) { rascunho(app).dividir = true; app.redesenhar(); const el = document.querySelector('[data-campo="pct"]'); if (el) el.focus(); },
  'mais-um'(app) {
    const f = rascunho(app);
    f.extras.push({ gasto: null, nome: '', valor: '' });
    app.redesenhar();
    const el = document.querySelector(`[data-campo="extra-nome"][data-i="${f.extras.length - 1}"]`);
    if (el) el.focus();
  },
  simular(app) { simular(app, rascunho(app).original); },
  apagar(app) { FORMS[app.rota][4](app, rascunho(app)); },
  salvar(app) {
    const f = rascunho(app), [, , erro, salvar] = FORMS[app.rota];
    f.erro = erro(app, f);
    if (f.erro) { app.redesenhar(); window.scrollTo(0, 0); return; }
    app.ignorarToques();
    salvar(app, f);
  }
};
