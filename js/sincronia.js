// Cópia da planilha guardada no celular e as gravações que ainda não chegaram
// lá. Aqui não tem rede nem tela: só a lógica, para dar para testar.

const R = () => globalThis.Regras;

export const ABAS = ['lancamentos', 'recorrencias', 'contas', 'cartoes', 'categorias', 'orcamentos', 'planejados', 'configuracoes'];
export const CHAVE = { lancamentos: 'codigo', recorrencias: 'codigo', contas: 'nome', cartoes: 'nome', categorias: 'nome', orcamentos: 'codigo', planejados: 'codigo', configuracoes: 'chave' };
export const CAMPOS = {
  lancamentos: ['codigo', 'data', 'tipo', 'nome', 'categoria', 'valor', 'conta', 'destino', 'fatura', 'deQuem', 'parteE', 'parteG', 'situacao', 'parcela', 'compra', 'recorrencia', 'obs'],
  recorrencias: ['codigo', 'nome', 'tipo', 'categoria', 'conta', 'deQuem', 'pctE', 'frequencia', 'inicio', 'fim', 'valor', 'valorE', 'anterior', 'lancadaAte', 'automatica', 'obs'],
  contas: ['nome', 'tipo', 'dono', 'saldoInicial', 'dataSaldo', 'ativa'],
  cartoes: ['nome', 'dono', 'limite', 'fechamento', 'vencimento', 'contaPaga', 'ativo'],
  categorias: ['nome', 'tipo', 'ativa'],
  orcamentos: ['codigo', 'categoria', 'dono', 'limite', 'desde', 'ate'],
  planejados: ['codigo', 'nome', 'categoria', 'valor', 'data', 'conta', 'parcelas', 'deQuem', 'pctE', 'obs', 'ligado', 'lancamento'],
  configuracoes: ['chave', 'valor', 'explicacao']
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

export function opAlterar(estado, aba, chave, dados, grupo) {
  const atual = estado.servidor[aba][chave];
  return { aba, tipo: 'alterar', chave, dados: linhaCompleta(aba, dados), fp: atual ? atual._fp : '', grupo };
}

export function opApagar(estado, aba, chave, grupo) {
  const atual = estado.servidor[aba][chave];
  return { aba, tipo: 'apagar', chave, fp: atual ? atual._fp : '', grupo };
}

export function opRenomear(estado, aba, de, para, grupo) {
  const atual = estado.servidor[aba][de];
  return { aba, tipo: 'renomear', chave: de, para, fp: atual ? atual._fp : '', grupo };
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
      if (alt) { op.fp = alt.fp; estado.pendentes = fila.filter(o => o !== alt); }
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
    return c;
  });
}

export function devolverLote(estado) {
  estado.pendentes.forEach(o => { delete o.enviando; });
}

// Depois da resposta: tira da fila o que foi gravado ou deu conflito e atualiza a cópia.
export function concluirEnvio(estado, resp) {
  aplicarDiferenca(estado, resp.abas);
  const aplicados = new Set(resp.aplicados || []);
  const conflitantes = new Set((resp.conflitos || []).map(c => c.grupo));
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
  if (resp.hoje) estado.hoje = resp.hoje;
  if (resp.agora) estado.agora = resp.agora;
  if (resp.versaoDados) estado.versaoDados = resp.versaoDados;
  return resp.conflitos || [];
}

/* ------------------------------------------- o que a tela enxerga */

function renomearLocal(mapas, aba, de, para) {
  const alvos = aba === 'categorias'
    ? [['lancamentos', ['categoria']], ['recorrencias', ['categoria']], ['orcamentos', ['categoria']], ['planejados', ['categoria']]]
    : [['lancamentos', ['conta', 'destino']], ['recorrencias', ['conta']], ['cartoes', ['contaPaga']], ['planejados', ['conta']]];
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
  return { config: v.config, categorias: v.categorias, contas: v.contas, cartoes: v.cartoes, recorrencias: v.recorrencias, lancamentos: v.lancamentos, orcamentos: v.orcamentos, planejados: v.planejados };
}
