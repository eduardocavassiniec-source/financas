// O que as telas dos planos dividem: as frases com o nome de cada um e o que se grava. As
// contas ficam em regras.js, e as telas em js/telas/plano*.js.

import { R, moeda, dataBR, mesCurto } from './formato.js';
import * as Dados from './dados.js';
import { opsDeMudanca, opsDeEncerrar } from './mudar-recorrencia.js';

// O script antigo não tem a aba dos planos. Com ele, os gastos planejados de antes continuam
// confirmando, ligando e desligando, e o resto espera.
export const podeMexer = () => Dados.scriptConhece('planos');
export const podeLigar = () => Dados.scriptConhece('planejados');
export const SEM_SCRIPT = 'Os planos chegam com a versão nova do script da planilha. Enquanto ela não for publicada, não dá para criar nem mudar.';

export const acharPlano = (ctx, codigo) => ctx.planos.find(p => p.codigo === codigo) || null;
export const acharGasto = (ctx, codigo) => ctx.planejados.find(p => p.codigo === codigo) || null;

export const rota = (...partes) => partes.map(encodeURIComponent).join('/');
// Onde se corrige uma linha com problema: no formulário do plano, da opção ou do gasto.
export function ondeCorrigir(ctx, aba, codigo) {
  const x = codigo && podeMexer() && ctx[aba === 'planos' ? 'todosPlanos' : 'todosPlanejados'].find(p => p.codigo === codigo);
  if (!x) return '';
  if (aba === 'planos') return x.tipo !== R.OPCAO ? rota('plano-editar', codigo) : ctx.planosPorCodigo[x.plano] ? rota('opcao', x.plano, codigo) : '';
  const casa = ctx.planosPorCodigo[x.plano];
  return casa && casa._pai ? rota('opcao', casa._pai.codigo, casa.codigo) : rota('gasto', x.plano || codigo, codigo);
}

/* -------------------------------------------------------------- os nomes */

// "da mudança", "do apartamento": o artigo só é certo para as palavras destas listas. Com as
// outras, a frase fala do plano.
const ELA = 'mudança viagem festa reforma obra casa cirurgia formatura moto bicicleta escola faculdade matrícula geladeira cama mesa cozinha'.split(' ');
const ELE = 'apartamento apê carro curso celular computador notebook tratamento casamento aniversário batizado enxoval bebê quarto banheiro sofá intercâmbio imóvel terreno'.split(' ');
const primeira = nome => (String(nome || '').trim().toLowerCase().match(/^\p{L}+/u) || [''])[0];
const artigo = nome => ELA.includes(primeira(nome)) ? 'a' : ELE.includes(primeira(nome)) ? 'o' : '';

export const doPlano = nome => artigo(nome) ? 'd' + artigo(nome) + ' ' + primeira(nome) : 'do plano';
export const emNome = nome => (artigo(nome) ? 'n' + artigo(nome) : 'em') + ' ' + nome;

// "No mês da mudança", "1 mês antes da mudança" ou "2 meses depois da mudança".
export function mesDoPlano(nome, meses) {
  if (!meses) return 'No mês ' + doPlano(nome);
  const n = Math.abs(meses);
  return n + (n === 1 ? ' mês ' : ' meses ') + (meses < 0 ? 'antes ' : 'depois ') + doPlano(nome);
}

// "Lançar outro apartamento", quando o plano se chama só Apartamento.
export function lancarOpcao(plano) {
  const soIsso = artigo(plano.nome) && primeira(plano.nome) === plano.nome.trim().toLowerCase(), a = soIsso ? artigo(plano.nome) : 'a';
  return 'Lançar ' + (plano.opcoes.length ? 'outr' + a : a === 'a' ? 'uma' : 'um') + ' ' + (soIsso ? primeira(plano.nome) : 'opção');
}

// "Apartamento 3", para quem não quiser dar nome à opção.
export function nomeDaOpcao(plano) {
  const base = artigo(plano.nome) ? plano.nome.trim().split(/\s+/)[0] : 'Opção', usados = plano.opcoes.map(o => o.nome.toLowerCase());
  let n = 1;
  while (usados.includes((base + ' ' + n).toLowerCase())) n++;
  return base + ' ' + n;
}

// Para morar, o gasto principal de cada opção é o aluguel. Nos outros planos de escolher, ele
// tem o nome da própria opção, que é como vai aparecer nas recorrências.
const DE_MORAR = 'apartamento apê casa imóvel quarto aluguel kitnet studio'.split(' ');
export const ehCasa = plano => plano.categoria === 'Moradia' || DE_MORAR.includes(primeira(plano.nome));
export const nomeDoPrincipal = (plano, nomeDaOpcao) => (ehCasa(plano) ? 'Aluguel' : nomeDaOpcao);
export const principalDe = (plano, opcao) => opcao.gastos.find(g => !g.troca && g.nome === nomeDoPrincipal(plano, opcao.nome)) || null;

// No meio da frase, a palavra comum perde a maiúscula. O nome próprio, como o da empresa de
// luz, fica como está.
const COMUNS = 'aluguel água condomínio energia estacionamento faxina financiamento garagem gás internet limpeza luz parcela seguro telefone'.split(' ');
export const noMeio = nome => (COMUNS.includes(primeira(nome)) && /^\p{Lu}\p{Ll}/u.test(nome) ? nome[0].toLowerCase() + nome.slice(1) : nome);

export const noPlano = p => (p._plano.solto ? p.nome : p._plano.nome + ', ' + p.nome);
export const vezes = p => (p._n > 1 && p.jeito === R.UMA_VEZ ? 'em ' + p._n + 'x' : '');

/* ----------------------------------------------------- situação do plano */

// Nada mais a pagar nem a guardar: tudo o que ele previa já virou lançamento, ou a data passou.
export function acabou(ctx, p) {
  if (p.tipo === 'juntar') return p._vale && p.data < ctx.hoje;
  if (p.tipo !== 'organizar' || !p.gastos.length) return false;
  return p.gastos.every(g => (g.jeito === R.TODO_MES ? !!g._fim && !R.vezesDoGasto(ctx, g, g.data, g._fim).length : g._lancado));
}

// Os planos em três grupos, na ordem em que nasceram. Os terminados, do mais novo ao mais antigo.
export function separar(ctx) {
  const terminados = ctx.planos.filter(p => acabou(ctx, p)), abertos = ctx.planos.filter(p => !terminados.includes(p));
  return { simulacoes: abertos.filter(p => !p._vale), valendo: abertos.filter(p => p._vale), terminados: terminados.reverse() };
}

/* ------------------------------------------------------------- gravações */

const mudar = (aba, x, mudou, g) => Dados.op.alterar(aba, x.codigo, Object.assign({}, x._bruta, mudou), g, x._bruta);
export const mudarPlano = (p, mudou, g) => mudar('planos', p, mudou, g);
export const mudarGasto = (p, mudou, g) => mudar('planejados', p, mudou, g);
const apagar = (aba, x, g) => Dados.op.apagar(aba, x.codigo, g, x._bruta);

// "Vamos fazer" e "Voltar para simulação". O gasto de antes dos planos guarda isso no "ligado"
// dele. Valendo, o mês do plano deixa de andar sozinho.
export function opsDeSituacao(app, plano, vale) {
  const g = app.grupo();
  if (plano.solto) return [mudarGasto(plano.gastos[0], { ligado: vale ? 'sim' : 'não' }, g)];
  if (plano.tipo === 'escolher' && !vale) return opsDeDesfazerEscolha(app, plano, g);
  return [mudarPlano(plano, vale ? { situacao: 'valendo', mes: plano._mes } : { situacao: 'simulação' }, g)];
}

// O plano sai com as opções e os gastos dele. O que já foi lançado e as contas de todo mês
// que a escolha criou continuam.
export function opsDeApagar(app, plano) {
  const { ctx } = app, g = app.grupo();
  if (plano.solto) return [apagar('planejados', plano.gastos[0], g)];
  const opcoes = ctx.todosPlanos.filter(o => o.tipo === R.OPCAO && o.plano === plano.codigo);
  return [apagar('planos', plano, g)].concat(opcoes.flatMap(o => opsDeApagarOpcao(ctx, o, g)), gastosDe(ctx, plano.codigo).map(p => apagar('planejados', p, g)));
}
const gastosDe = (ctx, codigo) => ctx.todosPlanejados.filter(p => p.plano === codigo && p.codigo);
export const opsDeApagarOpcao = (ctx, opcao, g) => [apagar('planos', opcao, g)].concat(gastosDe(ctx, opcao.codigo).map(p => apagar('planejados', p, g)));
export const opsDeApagarGasto = (gasto, g) => [apagar('planejados', gasto, g)];

// O gasto de antes dos planos que ganha companhia passa para um plano de verdade, com o mesmo
// nome e na mesma situação.
export function opsDeAbrirPlano(plano, g) {
  const codigo = R.novoCodigo('N'), p = plano.gastos[0];
  const novo = { codigo, nome: plano.nome, tipo: 'organizar', situacao: plano._vale ? 'valendo' : 'simulação', mes: R.mesDe(p.data) };
  return { codigo, ops: [Dados.op.inserir('planos', novo, g), mudarGasto(p, { plano: codigo }, g)] };
}

/* -------------------------------------------------- confirmar um gasto */

// O código do mês de um gasto de todo mês sai do gasto e do mês, como nas recorrências: se os
// dois confirmarem juntos, a planilha fica com um lançamento só. Código que já teve uso dá
// lugar a um novo.
function codigoDoMes(app, p, data) {
  const c = 'L' + p.codigo + R.mesDe(data).replace('-', '');
  return app.ctx.todas.some(l => l.codigo === c) || Dados.naFila('lancamentos', c) ? R.novoCodigo('L') : c;
}

// O lançamento de verdade (as parcelas, no cartão) e, no mesmo grupo, o gasto com o código do
// que foi lançado: ele sai das previsões, e quem confirmar de novo no outro celular não lança
// outra vez. No de todo mês, a conta escolhida ao confirmar vale para os próximos.
export function opsDeConfirmar(app, it, { valorCent, data, parcelas = 1, conta = '', categoria = '' }) {
  const { ctx } = app, g = app.grupo(), p = it._gasto, nome = conta || it.conta, c = ctx.contas[nome] || ctx.cartoes[nome], cat = categoria || it.categoria;
  const lancar = dados => Dados.op.inserir('lancamentos', Object.assign({ tipo: it.tipo, nome: it.nome, categoria: cat, conta: nome, deQuem: p.deQuem, obs: p.obs, situacao: 'efetivado', plano: p.codigo }, dados), g);
  const inteiro = codigo => {
    const d = R.dividir(valorCent, p._fracE, c.dono);
    return lancar({ codigo, data, valor: R.real(valorCent), parteE: R.real(d.e), parteG: R.real(d.g), fatura: c.ehCartao ? R.faturaDaData(c, data) : '' });
  };
  if (it.todoMes) {
    const falta = Object.assign({}, p.conta ? {} : { conta: nome }, p.categoria ? {} : { categoria: cat });
    return [inteiro(codigoDoMes(app, p, it.data))].concat(Object.keys(falta).length ? mudarGasto(p, falta, g) : []);
  }
  if (!c.ehCartao || parcelas < 2) {
    const codigo = R.novoCodigo('L');
    return [inteiro(codigo), mudarGasto(p, { lancamento: codigo }, g)];
  }
  const compra = R.novoCodigo('C');
  return R.gerarParcelas({ data, valor: R.real(valorCent), n: parcelas, cartao: c, fracE: p._fracE, pagador: c.dono })
    .map(x => lancar({ codigo: R.novoCodigo('L'), data: x.data, valor: x.valor, parteE: x.parteE, parteG: x.parteG, fatura: x.fatura, parcela: x.parcela, compra }))
    .concat(mudarGasto(p, { lancamento: compra }, g));
}

/* ----------------------------------------------- "Vamos com esse", e a volta */

// Como a conta de hoje era antes da escolha. Fica escrito na observação do gasto que a troca, e
// é por ali que ela volta (R.comoEra lê).
const comoEra = (ctx, rec) => 'antes, ' + moeda(R.valorEstimado(ctx, rec)) + (R.ehData(rec.fim) ? ', até ' + dataBR(rec.fim) : '');
const linhasDa = (ctx, rec) => ctx.porRecTodas[rec.codigo] || [];
const pagos = (ctx, rec) => linhasDa(ctx, rec).filter(l => l.situacao === 'efetivado' && l.data <= ctx.hoje);
const seguinte = mes => R.somaMesesAoMes(mes, 1);
const noMes = (rec, mes) => R.dataNoMes(mes, +rec.inicio.slice(8));
const comValor = (ctx, rec, valorCent, mes, grupo) =>
  opsDeMudanca(ctx, { rec, velha: rec._bruta, nova: Object.assign({}, rec._bruta, { valor: R.real(valorCent) }), desde: noMes(rec, mes), grupo }).ops;

// Cada gasto da opção vira uma conta de todo mês, do mês escolhido em diante. A conta de hoje
// que muda passa para o valor novo no mesmo mês, ou no seguinte, se aquele já foi pago. Com
// zero, ela acaba.
export function opsDeEscolher(app, plano, opcao, { mes, dia, conta, deQuem }) {
  const { ctx } = app, g = app.grupo(), ops = [];
  opcao.gastos.forEach(p => {
    if (!p.troca) {
      const codigo = R.novoCodigo('R');
      ops.push(Dados.op.inserir('recorrencias', { codigo, nome: p.nome, tipo: 'despesa', categoria: p.categoria, conta: p.conta || conta, deQuem: deQuem || p.deQuem, pctE: (deQuem || p.deQuem) === p.deQuem ? p.pctE : '',
        frequencia: 'mensal', inicio: R.dataNoMes(mes, dia), valor: R.real(p._c), valorE: 'fixo', obs: p.obs }, g), mudarGasto(p, { lancamento: codigo }, g));
      return;
    }
    const rec = R.regrasDaConta(ctx, p.troca).find(r => R.ocorrencias(r, mes + '-01', R.ultimoDiaDoMes(mes)).length);
    if (!rec) return;
    const de = pagos(ctx, rec).some(l => R.mesDe(l.data) === mes) ? seguinte(mes) : mes;
    const troca = p._c ? comValor(ctx, rec, p._c, de, g) : opsDeEncerrar(ctx, rec, R.somaDias(de + '-01', -1), g);
    const nova = troca.find(o => o.aba === 'recorrencias' && o.tipo === 'inserir');
    ops.push(...troca, mudarGasto(p, { lancamento: nova ? nova.chave : '', obs: comoEra(ctx, rec) }, g));
  });
  return ops.concat(mudarPlano(plano, { situacao: 'valendo', opcao: opcao.codigo, mes }, g));
}

// De volta à simulação: a conta que a escolha criou sai ou, se algum mês já foi pago, acaba
// onde está. A que mudou volta a ser como era, do primeiro mês ainda não pago em diante.
function opsDeDesfazerEscolha(app, plano, g) {
  const { ctx } = app, ops = [], ontem = R.somaDias(ctx.hoje, -1);
  (plano._opcao ? plano._opcao.gastos : []).forEach(p => {
    if (p.troca) { ops.push(...opsDeDevolver(ctx, plano, p, g)); return; }
    if (!p.lancamento) return;
    R.regrasDaConta(ctx, p.lancamento).forEach(r => ops.push(...(pagos(ctx, r).length ? opsDeEncerrar(ctx, r, R.ehData(r.fim) ? R.menor(r.fim, ontem) : ontem, g)
      : linhasDa(ctx, r).map(l => apagar('lancamentos', l, g)).concat(apagar('recorrencias', r, g)))));
    ops.push(mudarGasto(p, { lancamento: '' }, g));
  });
  return ops.concat(mudarPlano(plano, { situacao: 'simulação' }, g));
}

function opsDeDevolver(ctx, plano, p, g) {
  const antes = R.comoEra(p), regras = R.regrasDaConta(ctx, p.troca), rec = regras[regras.length - 1], solta = mudarGasto(p, { lancamento: '', obs: '' }, g);
  if (!antes || !rec) return p.obs || p.lancamento ? [solta] : [];
  const feitos = pagos(ctx, rec), anterior = regras[regras.length - 2];
  // Ninguém pagou nada na regra nova: ela sai, e a de antes continua de onde parou.
  if (rec.codigo === p.lancamento && !feitos.length && anterior) {
    return [apagar('recorrencias', rec, g), mudar('recorrencias', anterior, { fim: antes.fim }, g), solta].concat(linhasDa(ctx, rec).map(l => mudar('lancamentos', l, { recorrencia: anterior.codigo }, g)));
  }
  // A conta que a escolha encerrou volta do mês dela ou, se ele já passou, do atual em diante.
  if (!p._c) {
    const de = R.maior(plano._mes, R.mesDe(ctx.hoje));
    return [solta, de === plano._mes ? mudar('recorrencias', rec, { fim: antes.fim }, g)
      : Dados.op.inserir('recorrencias', Object.assign({}, rec._bruta, { codigo: R.novoCodigo('R'), inicio: noMes(rec, de), fim: antes.fim, anterior: rec.codigo, lancadaAte: '' }), g)];
  }
  // Quem encerrou a conta depois da escolha foi alguém: ela continua encerrada.
  if (R.ehData(rec.fim) && rec.fim < ctx.hoje) return [solta];
  const ultimo = feitos.map(l => l.data).sort().pop();
  return [solta].concat(comValor(ctx, rec, antes.valor, ultimo ? seguinte(R.mesDe(ultimo)) : R.mesDe(rec.inicio), g));
}

/* ------------------------------------------------------ "É de um plano?" */

// O que dá para marcar ao lançar: as verbas e os gastos que esperam confirmação nos planos
// valendo; na transferência para a reserva, os planos de juntar. O que já estava marcado
// continua na lista.
export function paraMarcar(app, f, atual = '') {
  const { ctx } = app, res = [];
  const por = (codigo, plano, texto) => res.push({ valor: codigo, texto, grupo: plano });
  if (f.tipo === 'transferência') {
    const de = ctx.contas[f.conta], para = ctx.contas[f.destino];
    if (!para || !para.ehReserva || (de && de.ehReserva)) return res;
    ctx.planos.filter(p => p.tipo === 'juntar' && (p._vale || p.codigo === atual)).forEach(p => por(p.codigo, '', p.nome));
    return res;
  }
  if (f.tipo !== 'despesa' && f.tipo !== 'receita') return res;
  const mes = R.ehData(f.data) ? R.mesDe(f.data) : '';
  // Do que voltou (estorno), só a verba recebe de volta.
  const cabe = p => (p.jeito === R.VERBA ? !p.encerrada : f.negativo ? false : p.jeito === R.UMA_VEZ ? !p._lancado : !!mes && R.vezesDoGasto(ctx, p, mes + '-01', R.ultimoDiaDoMes(mes)).length > 0);
  ctx.planos.filter(plano => plano.tipo === 'organizar').forEach(plano => plano.gastos
    .filter(p => p._entra === (f.tipo === 'receita') && (p.codigo === atual || (plano._vale && cabe(p))))
    .forEach(p => por(p.codigo, plano.solto ? '' : plano.nome, p.nome)));
  return res;
}

// "sobram R$ 1.312,50 da verba", já contando este lançamento. "antes" é quanto ele já abatia.
export function dicaDoMarcado(app, codigo, valorCent, antes = 0) {
  const { ctx } = app, juntar = acharPlano(ctx, codigo), p = acharGasto(ctx, codigo);
  if (juntar && juntar.tipo === 'juntar') {
    const falta = R.contaDeJuntar(ctx, juntar).falta - valorCent + antes;
    return falta > 0 ? 'faltam ' + moeda(falta) + ' depois desta' : 'completa os ' + moeda(R.cent(juntar.valor));
  }
  if (!p) return '';
  if (p.jeito === R.VERBA) {
    const resto = p._resto - valorCent + antes;
    return resto >= 0 ? 'sobram ' + moeda(resto) + ' da verba' : 'passa ' + moeda(-resto) + ' da verba';
  }
  return p.jeito === R.TODO_MES ? 'previsto ' + moeda(p._c) + ' por mês' : 'previsto ' + moeda(p._c) + (p.data && !p._mesSo ? ' para ' + dataBR(p.data) : ' para ' + mesCurto(R.mesDe(p.data)));
}

// O gasto que acontece uma vez guarda o código do que foi lançado: é o que faz os dois
// celulares não lançarem o mesmo gasto. Trocar ou tirar a marca muda os dois lados.
export function opsDeMarcar(ctx, { de = '', para = '', lancamento, g }) {
  const umaVez = codigo => { const p = codigo && acharGasto(ctx, codigo); return p && p.jeito === R.UMA_VEZ ? p : null; };
  const antes = umaVez(de), agora = umaVez(para);
  if (antes === agora) return agora && agora.lancamento !== lancamento ? [mudarGasto(agora, { lancamento }, g)] : [];
  return (antes && antes.lancamento ? [mudarGasto(antes, { lancamento: '' }, g)] : []).concat(agora ? mudarGasto(agora, { lancamento }, g) : []);
}
