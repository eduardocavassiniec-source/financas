// A conferência com o banco, do lado do celular: abre o que o script da planilha guardou,
// compara com os lançamentos pelas mesmas contas dele (js/conferir.js) e prepara a gravação do
// que a pessoa decide. A tela fica em js/telas/conferir.js. Enquanto ninguém liga o banco,
// nada disto carrega nem aparece.

import { R, dataCurta } from './formato.js';
import * as Dados from './dados.js';

const ABA = 'conferencia';

/* -------------------------------------------------------- como está a ligação */

let lida = { linhas: null, banco: null };

// { nome, lido, desde, vence, estado, contas: [{ nome, ate }] }, ou null enquanto não há banco ligado.
export function banco() {
  const linhas = Dados.vista()[ABA];
  if (lida.linhas !== linhas) lida = { linhas, banco: abrirLigacao(linhas) };
  return lida.banco;
}

function abrirLigacao(linhas) {
  const abrir = l => { try { return JSON.parse(l.dados); } catch (e) { return null; } };
  const l = linhas.find(x => x.tipo === 'banco'), b = l && abrir(l);
  return b && Object.assign(b, { contas: linhas.filter(x => x.tipo === 'conta' && x.conta).map(x => ({ nome: x.conta, ate: (abrir(x) || {}).ate || '' })) });
}

// Sem notícia por mais dias que isto, algo parou. E a autorização avisa antes de vencer.
const SEM_NOTICIA = 3, PERTO_DE_VENCER = 10;

// O que atrapalha a conferência: { por, em, vence }, ou null quando está tudo andando. "por" é o
// que o script encontrou, 'leitura' (ele não lê o banco desde o dia), 'banco' (o banco não manda
// nada desde o dia) ou 'vence' (a autorização acaba em breve, e ainda não parou nada).
export function problema(app) {
  const b = banco();
  if (!b) return null;
  const lido = String(b.lido || '').slice(0, 10), ate = b.contas.map(c => c.ate).filter(R.ehData).sort()[0] || lido;
  const passou = dia => R.ehData(dia) && R.difDias(dia, app.hoje) > SEM_NOTICIA;
  if (b.estado) return { por: b.estado, em: ate };
  if (!b.contas.some(c => R.buscarContaOuCartao(app.ctx, c.nome))) return { por: 'sem conta', em: ate };
  if (passou(lido)) return { por: 'leitura', em: lido };
  if (passou(ate)) return { por: 'banco', em: ate };
  return R.ehData(b.vence) && R.difDias(app.hoje, b.vence) <= PERTO_DE_VENCER ? { por: 'vence', em: b.vence } : null;
}

/* ------------------------------------------------------------- a comparação */

let motor = null, vindo = null, feita = { ctx: null, res: null };

// As contas da comparação só vêm quando são precisas, depois que a tela já apareceu.
export function carregar() {
  if (!vindo) vindo = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = 'js/conferir.js';
    s.onload = () => { motor = globalThis.Conferir; ok(); };
    s.onerror = () => { vindo = null; s.remove(); falha(new Error('Não deu para abrir a conferência agora.')); };
    document.head.appendChild(s);
  });
  return vindo;
}

export const contas = () => motor;

const lembranca = app => 'conferir:' + app.pessoa;

// O resultado de Conferir.comparar para a cópia de agora, ou null se as contas dela ainda não
// vieram. Só refaz quando os dados mudam.
export function resultado(app) {
  if (!motor || !banco()) return null;
  const { ctx } = app;
  if (feita.ctx !== ctx) {
    const g = motor.lerGuardado(Dados.vista()[ABA]);
    feita = { ctx, res: motor.comparar(ctx, g.movimentos, g) };
    if (Dados.preferencia(lembranca(app)) !== String(feita.res.total)) Dados.guardarPreferencia(lembranca(app), String(feita.res.total));
  }
  return feita.res;
}

// Quantas diferenças há. Enquanto a conta não é refeita, vale a última, e a tela só é
// redesenhada se o número mudar.
export function quantas(app) {
  if (!banco()) return 0;
  if (feita.ctx !== app.ctx) refazer(app);
  return feita.ctx === app.ctx ? feita.res.total : +(Dados.preferencia(lembranca(app)) || 0);
}

const COM_O_NUMERO = ['inicio', 'mais'];
let marcada = false;
function refazer(app) {
  if (marcada) return;
  marcada = true;
  const quandoDer = window.requestIdleCallback ? f => window.requestIdleCallback(f, { timeout: 1500 }) : f => setTimeout(f, 250);
  carregar().then(() => quandoDer(() => {
    marcada = false;
    const antes = Dados.preferencia(lembranca(app)) || '0', res = resultado(app);
    if (res && String(res.total) !== antes && COM_O_NUMERO.includes(app.rota) && !app.folhaAberta) app.render(false);
  })).catch(e => { marcada = false; Dados.registrarErro('conferência', e); });
}

const plural = n => (n === 1 ? '1 diferença' : n + ' diferenças');

// O que o Início avisa: quantas diferenças esperam e se a conferência parou.
export function avisos(app) {
  const b = banco(), textos = [];
  if (!b) return textos;
  const n = quantas(app), p = problema(app);
  if (n) textos.push(`${plural(n)} com o ${b.nome} para conferir`);
  if (p) textos.push(p.por === 'vence' ? `A autorização do ${b.nome} vence em ${dataCurta(p.em)}` : `A conferência com o ${b.nome} parou em ${dataCurta(p.em)}`);
  return textos;
}

// Embaixo de "Conferir com o banco", em Mais.
export function resumo(app) {
  const n = quantas(app), p = problema(app);
  return banco().nome + ', ' + (p && p.por !== 'vence' ? 'parou em ' + dataCurta(p.em) : n ? plural(n) : 'tudo bate');
}

/* ---------------------------------------------------- o que a pessoa decide */

// Guarda uma decisão, para o assunto não voltar: 'ignora', 'certo', 'junta' ou 'separa'.
export function decisao(app, grupo, tipo, movs, itens, extra) {
  const { conta, dados } = motor.guardarDecisao(motor.decidir(tipo, movs, itens, extra));
  return Dados.op.inserir(ABA, { codigo: R.novoCodigo('D'), dono: app.pessoa, tipo: 'decisão', conta, dados }, grupo);
}

// Os lançamentos que estão sendo gravados, do jeito que a comparação os enxerga: a parcelada é
// uma compra só, com o código dela.
function gravados(ops) {
  const porCompra = {}, itens = [];
  ops.filter(o => o.aba === 'lancamentos' && o.tipo !== 'apagar').forEach(({ dados: l }) => {
    const n = +String(l.parcela).split('/')[1] || 1;
    if (n > 1 && porCompra[l.compra]) { porCompra[l.compra].c += R.cent(l.valor); return; }
    const it = { codigo: l.codigo, compra: l.compra, n, c: R.cent(l.valor), data: l.data, conta: l.conta, destino: l.destino, fatura: l.fatura };
    if (n > 1) porCompra[l.compra] = it;
    itens.push(it);
  });
  return itens;
}

// O que foi lançado a partir do banco quase sempre bate com ele sozinho. Quando a pessoa muda
// o valor, o dia ou a conta, ou quando um lançamento vale vários movimentos, fica dito que é a
// mesma compra. "outros" são os lançamentos que já existiam e fazem parte dela.
export function ligarAoBanco(app, ops, movs, outros = []) {
  const itens = gravados(ops), [a] = itens, [b] = movs, soma = lista => Math.abs(motor.somaDe(lista));
  if (!a) return [];
  const dif = soma(movs) - soma(itens.concat(outros)), nome = b.conta;
  const sozinho = movs.length === 1 && itens.length === 1 && !outros.length && !b.partes && !dif && a.n === b.n && (a.conta === nome || a.destino === nome)
    && Math.abs(R.difDias(a.data, b.data)) <= 3 && (!b.ehCartao || a.n > 1 || motor.faturasPossiveis(b, b._conta).includes(a.fatura));
  return sozinho ? [] : [decisao(app, ops[0].grupo, 'junta', movs, itens.concat(outros), { dif, aceita: true })];
}

// O que ela já decidiu, do mais novo para o mais antigo: { codigo, tipo, movs, linhas }. O que
// falava de um lançamento que não existe mais fica fora.
export function decisoes(app) {
  const lista = [];
  Dados.vista()[ABA].forEach((l, i) => {
    if (l.tipo !== 'decisão') return;
    const d = (motor.lerGuardado([{ tipo: 'banco', dados: '{}' }, l]) || { decisoes: [] }).decisoes[0];
    if (!d) return;
    const linhas = d.app.map(c => app.ctx.linhas.filter(x => x.codigo === c || x.compra === c)).filter(x => x.length);
    if (d.app.length && !linhas.length) return;
    lista.push({ codigo: l.codigo, tipo: d.tipo, movs: d.retratos, linhas, ordem: (l.alteradoEm || '9') + String(i).padStart(6, '0') });
  });
  return lista.sort((a, b) => (a.ordem < b.ordem ? 1 : -1));
}
