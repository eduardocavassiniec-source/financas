// Cópia da planilha guardada no celular e as gravações que ainda não chegaram
// lá. Aqui não tem rede nem tela: só a lógica, para dar para testar.

const R = () => globalThis.Regras;

export const ABAS = ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados', 'planos', 'configuracoes', 'conferencia'];
export const CHAVE = { lancamentos: 'codigo', recorrencias: 'codigo', contas: 'nome', cartoes: 'nome', categorias: 'nome', orcamentos: 'codigo', planejados: 'codigo', planos: 'codigo', configuracoes: 'chave', conferencia: 'codigo' };
export const CAMPOS = {
  lancamentos: ['codigo', 'data', 'tipo', 'nome', 'categoria', 'valor', 'conta', 'destino', 'fatura', 'deQuem', 'parteE', 'parteG', 'situacao', 'parcela', 'compra', 'recorrencia', 'plano', 'obs'],
  recorrencias: ['codigo', 'nome', 'tipo', 'categoria', 'conta', 'deQuem', 'pctE', 'frequencia', 'inicio', 'fim', 'valor', 'valorE', 'anterior', 'lancadaAte', 'automatica', 'obs'],
  contas: ['nome', 'tipo', 'dono', 'saldoInicial', 'dataSaldo', 'ativa'],
  cartoes: ['nome', 'dono', 'limite', 'fechamento', 'vencimento', 'contaPaga', 'ativo'],
  categorias: ['nome', 'tipo', 'ativa'],
  orcamentos: ['codigo', 'categoria', 'dono', 'limite', 'desde', 'ate'],
  planejados: ['codigo', 'nome', 'categoria', 'valor', 'data', 'conta', 'parcelas', 'deQuem', 'pctE', 'obs', 'ligado', 'lancamento', 'plano', 'jeito', 'sentido', 'meses', 'troca', 'encerrada'],
  planos: ['codigo', 'nome', 'tipo', 'plano', 'situacao', 'mes', 'categoria', 'opcao', 'valor', 'data', 'guardado', 'deQuem', 'pctE', 'obs'],
  configuracoes: ['chave', 'valor', 'explicacao'],
  // O que veio do banco desta pessoa e o que ela já decidiu. O script não manda o da outra.
  conferencia: ['codigo', 'dono', 'tipo', 'conta', 'dados']
};

export function estadoVazio() {
  const servidor = {};
  ABAS.forEach(a => { servidor[a] = {}; });
  return { servidor, pendentes: [], hoje: '', agora: '', versaoScript: '', versaoDados: '', abasDoScript: null };
}

// Cópia guardada por uma versão anterior do app: ganha as abas que vieram
// depois (vazias até a próxima leitura) e o que mais faltar.
export function completarEstado(salvo) {
  const e = Object.assign(estadoVazio(), salvo || {});
  e.servidor = Object.assign({}, e.servidor || {});
  ABAS.forEach(a => { if (!e.servidor[a] || typeof e.servidor[a] !== 'object') e.servidor[a] = {}; });
  if (!Array.isArray(e.pendentes)) e.pendentes = [];
  return e;
}

// Abas que o script da planilha conhece, pela última resposta completa dele.
// Script antigo não manda a aba de orçamentos: o app não deixa mexer nela.
export function guardarAbasDoScript(estado, abas) {
  if (abas && typeof abas === 'object') estado.abasDoScript = Object.keys(abas);
}

export function scriptConhece(estado, aba) {
  return Array.isArray(estado.abasDoScript) && estado.abasDoScript.indexOf(aba) >= 0;
}

// Linha com todos os campos da aba, para gravar sempre a linha inteira.
export function linhaCompleta(aba, base) {
  const o = {};
  CAMPOS[aba].forEach(c => { const v = base ? base[c] : ''; o[c] = v === undefined || v === null ? '' : v; });
  return o;
}

// Somas por grupo, do jeito que o servidor calcula, para ele mandar só o que mudou.
export function somasConhecidas(estado) {
  const res = {};
  ABAS.forEach(aba => {
    const grupos = {};
    Object.keys(estado.servidor[aba]).forEach(k => {
      const g = R().grupoDaChave(aba, k);
      (grupos[g] = grupos[g] || []).push(estado.servidor[aba][k]._fp);
    });
    res[aba] = {};
    Object.keys(grupos).forEach(g => { res[aba][g] = R().somaDoGrupo(grupos[g]); });
  });
  return res;
}

export function aplicarDiferenca(estado, abas) {
  if (!abas) return;
  guardarAbasDoScript(estado, abas);
  ABAS.forEach(aba => {
    const r = abas[aba];
    if (!r) return;
    const trocados = new Set((r.trocados || []).map(String));
    if (!trocados.size) return;
    const mapa = estado.servidor[aba];
    Object.keys(mapa).forEach(k => { if (trocados.has(String(R().grupoDaChave(aba, k)))) delete mapa[k]; });
    (r.linhas || []).forEach(l => { mapa[l[CHAVE[aba]]] = l; });
  });
}

/* ------------------------------------------------ gravações pendentes */

export function opInserir(aba, dados, grupo) {
  const d = linhaCompleta(aba, dados);
  return { aba, tipo: 'inserir', chave: d[CHAVE[aba]], dados: d, grupo };
}

// "base" é a linha como a tela a mostrou. Com ela dá para saber o que a pessoa
// mudou de verdade, mesmo que a linha tenha mudado enquanto a tela estava aberta.
export function opAlterar(estado, aba, chave, dados, grupo, base) {
  const atual = estado.servidor[aba][chave];
  const op = { aba, tipo: 'alterar', chave, dados: linhaCompleta(aba, dados), fp: atual ? atual._fp : '', grupo };
  if (base) { op.base = base; op.fp = base._fp || ''; }
  return op;
}

export function opApagar(estado, aba, chave, grupo, base) {
  const atual = estado.servidor[aba][chave];
  const op = { aba, tipo: 'apagar', chave, fp: atual ? atual._fp : '', grupo };
  if (base) { op.base = base; op.fp = base._fp || ''; }
  return op;
}

export function opRenomear(estado, aba, de, para, grupo) {
  const atual = estado.servidor[aba][de];
  return { aba, tipo: 'renomear', chave: de, para, fp: atual ? atual._fp : '', grupo };
}

/* ------------------------- a linha mudou enquanto a tela estava aberta */

// Campos que só fazem sentido juntos: se os dois lados mexeram no mesmo grupo, é
// conflito de verdade, e o app avisa em vez de misturar.
const JUNTOS = {
  lancamentos: [['valor', 'parteE', 'parteG', 'deQuem'], ['conta', 'destino', 'data', 'fatura', 'situacao'], ['tipo', 'categoria']],
  recorrencias: [['valor', 'valorE'], ['deQuem', 'pctE'], ['frequencia', 'inicio'], ['tipo', 'categoria']],
  planejados: [['deQuem', 'pctE'], ['conta', 'parcelas'], ['data', 'meses'], ['jeito', 'sentido']],
  planos: [['deQuem', 'pctE'], ['situacao', 'opcao'], ['valor', 'data']],
  contas: [['saldoInicial', 'dataSaldo']],
  cartoes: [['dono', 'contaPaga'], ['fechamento', 'vencimento']]
};
// Marca que o script põe sozinho: não impede de apagar.
const DO_SCRIPT = ['lancadaAte'];
const TENTATIVAS = 3;

function mesmoValor(a, b) {
  const vazio = v => v === undefined || v === null || v === '';
  if (vazio(a) || vazio(b)) return vazio(a) && vazio(b);
  if (typeof a === 'number' || typeof b === 'number') return Math.abs(Number(a) - Number(b)) < 0.0001;
  return String(a).trim() === String(b).trim();
}

// O que a pessoa mudou (de "base" para "dados") em cima da linha de agora.
// Devolve null quando os dois lados mudaram a mesma coisa para valores diferentes.
export function juntarMudancas(aba, base, dados, atual) {
  const res = linhaCompleta(aba, atual);
  const soltos = CAMPOS[aba].filter(c => !(JUNTOS[aba] || []).some(g => g.includes(c))).map(c => [c]);
  for (const grupo of (JUNTOS[aba] || []).concat(soltos)) {
    if (grupo.every(c => mesmoValor(base[c], dados[c]))) continue;
    const mudouLa = grupo.some(c => !mesmoValor(base[c], atual[c]));
    if (mudouLa && !grupo.every(c => mesmoValor(atual[c], dados[c]))) return null;
    grupo.forEach(c => { res[c] = dados[c]; });
  }
  return res;
}

// Leva a gravação para cima da linha de agora. Diz se deu.
function levarPara(op, atual, fp) {
  if (!op.base) return false;
  if (op.tipo === 'apagar') {
    if (CAMPOS[op.aba].some(c => !DO_SCRIPT.includes(c) && !mesmoValor(op.base[c], atual[c]))) return false;
  } else {
    const dados = juntarMudancas(op.aba, op.base, op.dados, atual);
    if (!dados) return false;
    op.dados = dados;
  }
  op.base = linhaCompleta(op.aba, atual);
  op.fp = fp || '';
  return true;
}

// Gravação que acabou de sair da tela: vale sobre o que o celular mostra agora,
// contando as que ainda estão a caminho da planilha.
export function atualizarBase(estado, ops) {
  if (!ops.some(op => op.base)) return;
  const v = vista(estado);
  ops.forEach(op => {
    if (!op.base) return;
    const atual = v[op.aba].find(l => l[CHAVE[op.aba]] === op.chave);
    if (atual) levarPara(op, atual, (estado.servidor[op.aba][op.chave] || {})._fp);
  });
}

// A cópia da planilha mudou: as gravações na fila passam a valer sobre ela, na
// ordem em que foram feitas.
function atualizarFila(estado) {
  const agora = {};
  estado.pendentes.forEach(op => {
    const id = op.aba + '|' + op.chave, doServidor = estado.servidor[op.aba] && estado.servidor[op.aba][op.chave];
    if (op.tipo === 'inserir') { agora[id] = op.dados; return; }
    const atual = agora[id] || doServidor;
    if (!atual) return;
    if (op.tipo === 'renomear') { agora[op.aba + '|' + op.para] = Object.assign({}, atual, { nome: op.para }); return; }
    levarPara(op, atual, doServidor && doServidor._fp);
    if (op.tipo === 'alterar') agora[id] = op.dados;
  });
}

// Junta mudanças seguidas na mesma linha enquanto ela não foi enviada.
export function adicionar(estado, ops) {
  ops.forEach(op => {
    const fila = estado.pendentes;
    const mesma = o => !o.enviando && o.aba === op.aba && o.chave === op.chave && o.tipo !== 'renomear';
    if (op.tipo === 'alterar') {
      const ins = fila.find(o => mesma(o) && o.tipo === 'inserir');
      if (ins) { ins.dados = op.dados; return; }
      const alt = fila.find(o => mesma(o) && o.tipo === 'alterar');
      if (alt) { alt.dados = op.dados; alt.grupo = op.grupo; return; }
    }
    // Desfazer um apagar que ainda não saiu do celular: a linha só volta a ser como era.
    if (op.tipo === 'inserir') {
      const apg = fila.find(o => mesma(o) && o.tipo === 'apagar');
      if (apg) {
        estado.pendentes = fila.filter(o => o !== apg);
        const atual = estado.servidor[op.aba][op.chave];
        if (atual && CAMPOS[op.aba].every(c => String(atual[c] === undefined ? '' : atual[c]) === String(op.dados[c]))) return;
        if (atual) { estado.pendentes.push({ aba: op.aba, tipo: 'alterar', chave: op.chave, dados: op.dados, fp: apg.fp || atual._fp, grupo: op.grupo }); return; }
      }
    }
    if (op.tipo === 'apagar') {
      const ins = fila.find(o => mesma(o) && o.tipo === 'inserir');
      if (ins) { estado.pendentes = fila.filter(o => !mesma(o)); return; }
      const alt = fila.find(o => mesma(o) && o.tipo === 'alterar');
      if (alt) { op.fp = alt.fp; if (alt.base) op.base = alt.base; estado.pendentes = fila.filter(o => o !== alt); }
    }
    estado.pendentes.push(Object.assign({}, op));
  });
}

export function loteParaEnviar(estado) {
  const lote = estado.pendentes.filter(o => !o.enviando);
  lote.forEach(o => { o.enviando = true; });
  return lote.map(o => {
    const c = Object.assign({}, o);
    delete c.enviando;
    delete c.base;
    delete c.tentativas;
    return c;
  });
}

export function devolverLote(estado) {
  estado.pendentes.forEach(o => { delete o.enviando; });
}

// A linha mudou na planilha antes de a gravação chegar lá. Se as mudanças são em
// coisas diferentes, a gravação vai de novo por cima da linha nova.
function podeRepetir(estado, grupo, problemas) {
  const ops = estado.pendentes.filter(o => o.enviando && o.grupo === grupo);
  if (!problemas.every(p => p.motivo === 'mudou') || ops.some(o => (o.tentativas || 0) >= TENTATIVAS)) return false;
  const novas = ops.map(o => Object.assign({}, o));
  const deram = problemas.every(p => {
    const op = novas.find(o => o.aba === p.aba && o.chave === p.chave), atual = estado.servidor[p.aba][p.chave];
    if (!op || !atual) return false;
    // A rotina lançou mais um mês da recorrência que estava sendo trocada: a pessoa
    // precisa ver esse mês antes, senão ele sairia duas vezes.
    const troca = novas.find(o => o.aba === 'recorrencias' && o.tipo === 'inserir' && o.dados.anterior === p.chave);
    if (troca && op.base && !mesmoValor(op.base.lancadaAte, atual.lancadaAte) && atual.lancadaAte >= troca.dados.inicio) return false;
    return levarPara(op, atual, atual._fp);
  });
  if (deram) ops.forEach((o, i) => Object.assign(o, novas[i], { tentativas: (o.tentativas || 0) + 1 }));
  return deram;
}

// Depois da resposta: tira da fila o que foi gravado ou deu conflito e atualiza a cópia.
export function concluirEnvio(estado, resp) {
  aplicarDiferenca(estado, resp.abas);
  const aplicados = new Set(resp.aplicados || []);
  const porGrupo = {};
  (resp.conflitos || []).forEach(c => { (porGrupo[c.grupo] = porGrupo[c.grupo] || []).push(c); });
  const conflitantes = new Set(Object.keys(porGrupo).filter(g => !podeRepetir(estado, g, porGrupo[g])));
  const tocadas = new Set();
  estado.pendentes.forEach(o => { if (o.enviando && aplicados.has(o.grupo)) tocadas.add(o.aba + '|' + (o.tipo === 'renomear' ? o.para : o.chave)); });
  estado.pendentes = estado.pendentes.filter(o => !(o.enviando && (aplicados.has(o.grupo) || conflitantes.has(o.grupo))));
  estado.pendentes.forEach(o => {
    delete o.enviando;
    // Mudança nossa que acabou de ser gravada não é conflito para a próxima.
    if ((o.tipo === 'alterar' || o.tipo === 'apagar') && tocadas.has(o.aba + '|' + o.chave)) {
      const atual = estado.servidor[o.aba][o.chave];
      if (atual) o.fp = atual._fp;
    }
  });
  atualizarFila(estado);
  if (resp.hoje) estado.hoje = resp.hoje;
  if (resp.agora) estado.agora = resp.agora;
  if (resp.versaoDados) estado.versaoDados = resp.versaoDados;
  return (resp.conflitos || []).filter(c => conflitantes.has(c.grupo));
}

/* ------------------------------------------- o que a tela enxerga */

function renomearLocal(mapas, aba, de, para) {
  const alvos = aba === 'categorias'
    ? [['lancamentos', ['categoria']], ['recorrencias', ['categoria']], ['orcamentos', ['categoria']], ['planejados', ['categoria']], ['planos', ['categoria']]]
    : [['lancamentos', ['conta', 'destino']], ['recorrencias', ['conta']], ['cartoes', ['contaPaga']], ['planejados', ['conta']], ['conferencia', ['conta']]];
  alvos.forEach(([a, campos]) => {
    Object.keys(mapas[a]).forEach(k => {
      const l = mapas[a][k];
      if (campos.some(c => l[c] === de)) {
        const n = Object.assign({}, l, { _pendente: true });
        campos.forEach(c => { if (n[c] === de) n[c] = para; });
        mapas[a][k] = n;
      }
    });
  });
}

// A cópia do servidor com as gravações pendentes por cima.
export function vista(estado) {
  const mapas = {};
  ABAS.forEach(a => { mapas[a] = Object.assign({}, estado.servidor[a]); });
  estado.pendentes.forEach(op => {
    const m = mapas[op.aba];
    if (!m) return;
    if (op.tipo === 'inserir') m[op.chave] = Object.assign({}, op.dados, { _pendente: true, _nova: true });
    else if (op.tipo === 'alterar') m[op.chave] = Object.assign({}, m[op.chave] || {}, op.dados, { _pendente: true });
    else if (op.tipo === 'apagar') delete m[op.chave];
    else if (op.tipo === 'renomear' && m[op.chave]) {
      const l = Object.assign({}, m[op.chave], { nome: op.para, _pendente: true });
      delete m[op.chave];
      m[op.para] = l;
      renomearLocal(mapas, op.aba, op.chave, op.para);
    }
  });
  const res = {};
  ABAS.forEach(a => {
    res[a] = Object.keys(mapas[a]).map(k => mapas[a][k]).sort((x, y) => (x._linha || 1e9) - (y._linha || 1e9));
  });
  res.config = R().configDasLinhas(res.configuracoes);
  return res;
}

export function abasParaRegras(v) {
  return { config: v.config, categorias: v.categorias, contas: v.contas, cartoes: v.cartoes, recorrencias: v.recorrencias, lancamentos: v.lancamentos, orcamentos: v.orcamentos, planejados: v.planejados, planos: v.planos };
}
