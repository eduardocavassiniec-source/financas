// Quantas vezes uma recorrência acontece. A planilha guarda só a data de fim; o
// número de vezes sai dela, e por isso o script e as colunas não mudam. O Lançar e
// o formulário da recorrência usam as contas e os campos daqui.

import { R, esc, moeda, dataBR, nomeMes, ICONE } from './formato.js';
import { semMovimento } from './meses.js';

export const MAX_VEZES = 480;

// A data da vez de número n, contando da primeira.
export function dataDaVez(inicio, frequencia, n) {
  const mes = R.somaMesesAoMes(R.mesDe(inicio), (n - 1) * (frequencia === 'anual' ? 12 : 1));
  return R.dataNoMes(mes, +inicio.slice(8, 10));
}

// Quantos períodos (meses ou anos) vão de uma data a outra.
function periodosEntre(frequencia, de, ate) {
  const anos = +ate.slice(0, 4) - +de.slice(0, 4);
  return frequencia === 'anual' ? anos : anos * 12 + +ate.slice(5, 7) - +de.slice(5, 7);
}

// A versão que veio depois desta, no "Mudar daqui em diante". O valor novo numa que
// varia recomeça a média, e aí a nova não aponta para a antiga: é a de mesmo nome
// que começa onde esta acabou.
function versaoSeguinte(ctx, rec) {
  const ligada = ctx.recs.find(r => r.anterior === rec.codigo);
  if (ligada || !R.ehData(rec.fim)) return ligada;
  const depois = R.somaDias(rec.fim, 1), mes = R.mesDe(depois);
  const naDataDela = depois === dataDaVez(rec.inicio, rec.frequencia, periodosEntre(rec.frequencia, rec.inicio, depois) + 1);
  // Do dia 31 num mês curto, a versão nova só começa no mês seguinte.
  const continua = r => r.inicio === depois || (naDataDela && r.inicio > depois && (R.mesDe(r.inicio) === mes || (R.mesDe(r.inicio) === R.somaMesesAoMes(mes, 1) && +r.inicio.slice(8) > +depois.slice(8))));
  return ctx.recs.find(r => !r.anterior && r !== rec && r.valorE === 'estimado' && r.nome === rec.nome && r.tipo === rec.tipo && r.frequencia === rec.frequencia && continua(r));
}

// De cada recorrência, o começo da primeira versão dela e, na que termina numa das
// datas dela, o total de vezes. Fica guardado: a lista pergunta a cada lançamento.
const contadas = new WeakMap();
function contagens(ctx) {
  let mapa = contadas.get(ctx);
  if (mapa) return mapa;
  contadas.set(ctx, mapa = {});
  const seguinte = new Map(ctx.recs.map(r => [r, versaoSeguinte(ctx, r)])), temAntes = new Set(seguinte.values());
  ctx.recs.filter(r => !temAntes.has(r)).forEach(primeira => {
    const versoes = [primeira];
    for (let r = seguinte.get(primeira); r && !versoes.includes(r); r = seguinte.get(r)) versoes.push(r);
    const ultima = versoes[versoes.length - 1], frequencia = ultima.frequencia;
    // Mensal que virou anual não tem uma conta só.
    if (versoes.some(r => r.frequencia !== frequencia)) return;
    const acabaNaData = R.ehData(ultima.fim) && ultima.fim >= ultima.inicio
      && dataDaVez(ultima.inicio, frequencia, periodosEntre(frequencia, ultima.inicio, ultima.fim) + 1) === ultima.fim;
    const total = acabaNaData ? periodosEntre(frequencia, primeira.inicio, ultima.fim) + 1 : 0;
    versoes.forEach(r => { mapa[r.codigo] = { total, comeco: primeira.inicio, aberta: r === ultima, codigos: versoes.map(x => x.codigo) }; });
  });
  return mapa;
}

// O número de vezes de uma recorrência: { total, comeco, aberta }. É null na que não
// tem fim e na que foi encerrada num dia qualquer. "aberta" é a versão que vale hoje.
export function vezesDaRegra(ctx, rec) {
  const v = rec && contagens(ctx)[rec.codigo];
  return v && v.total > 1 ? v : null;
}

// Quantas ainda não foram pagas ou recebidas: as que vêm pela frente e as que já
// venceram e esperam confirmação.
export function quantasFaltam(ctx, rec) {
  const v = vezesDaRegra(ctx, rec);
  if (!v) return null;
  const falta = i => i.situacao === 'previsto' || i.data > ctx.hoje, regras = r => v.codigos.includes(r.codigo);
  const linhas = v.codigos.reduce((s, c) => s + (ctx.porRecTodas[c] || []).filter(falta).length, 0);
  return { faltam: linhas + R.ocorrenciasVirtuais(ctx, v.comeco, '9999-12-31', regras).filter(falta).length, total: v.total };
}

// Qual das vezes é a de um lançamento: { n: 5, total: 24 }.
export function vezDoItem(ctx, it) {
  const rec = it.recorrencia && ctx.recsPorCodigo[it.recorrencia], v = vezesDaRegra(ctx, rec);
  if (!v || !R.ehData(it.data)) return null;
  const n = periodosEntre(rec.frequencia, v.comeco, it.data) + 1;
  return n >= 1 && n <= v.total ? { n, total: v.total } : null;
}

// O que o formulário de uma recorrência precisa saber dela. "contaDesde" é o que já
// aconteceu e continua na conta quando a primeira data anda para a frente: as versões
// anteriores ou o primeiro lançamento.
export function fimDaRegra(ctx, rec) {
  const c = contagens(ctx)[rec.codigo], fim = (rec._bruta || rec).fim, base = { ate: R.ehData(fim) ? 'data' : '', vezes: 0, comeco: '', contaDesde: '' };
  if (!c) return base;
  const linhas = (ctx.porRecTodas[rec.codigo] || []).map(l => l.data).filter(R.ehData).sort();
  Object.assign(base, { comeco: c.comeco, contaDesde: c.comeco < rec.inicio ? c.comeco : linhas[0] || '' });
  // A versão que outra já substituiu termina na véspera dela: ali vale a data.
  return c.aberta && c.total > 1 ? Object.assign(base, { ate: 'vezes', vezes: c.total }) : base;
}

// Quantas vezes vieram antes de "inicio".
function antesDe(f, inicio, frequencia) {
  return f.contaDesde && f.comeco && periodosEntre(frequencia, f.contaDesde, inicio) > 0 ? Math.max(0, periodosEntre(frequencia, f.comeco, inicio)) : 0;
}

// A data de fim que vai para a planilha, a partir do que está na tela.
export function fimDoForm(f, inicio, frequencia = 'mensal') {
  if (f.ate === 'data') return f.fim || '';
  const n = f.ate === 'vezes' ? f.vezes - antesDe(f, inicio, frequencia) : 0;
  return n > 0 ? dataDaVez(inicio, frequencia, n) : '';
}

export function erroDoFim(f, inicio, frequencia = 'mensal') {
  const antes = antesDe(f, inicio, frequencia);
  if (f.ate === 'vezes' && !(f.vezes >= 2 && f.vezes <= MAX_VEZES)) return { campo: 'vezes', texto: 'O número de vezes vai de 2 a ' + MAX_VEZES + '.' };
  if (f.ate === 'vezes' && f.vezes <= antes) return { campo: 'vezes', texto: (antes === 1 ? 'Já foi 1 vez' : 'Já foram ' + antes + ' vezes') + '. Use um número maior.' };
  if (f.ate === 'data' && !R.ehData(f.fim)) return { campo: 'fim', texto: 'Escolha a data em que termina.' };
  if (f.ate === 'data' && f.fim < inicio) return { campo: 'fim', texto: 'A data de fim vem antes da primeira data.' };
  return null;
}

// O que a escolha quer dizer: quando acaba, quanto soma e, na que já começou, em
// qual das vezes ela está. O total só aparece quando o valor é o mesmo desde o começo.
export function resumoDoFim(app, f, inicio, frequencia, valorCent) {
  if (!f.ate || !R.ehData(inicio) || erroDoFim(f, inicio, frequencia)) return '';
  const antes = antesDe(f, inicio, frequencia), datas = R.ocorrencias({ inicio, frequencia, fim: fimDoForm(f, inicio, frequencia) }, inicio, '9999-12-31');
  if (!datas.length) return '';
  const total = antes + datas.length, ultima = dataBR(datas[datas.length - 1]);
  const partes = [f.ate === 'vezes' ? `A última é em <strong>${ultima}</strong>.` : `São <strong>${total === 1 ? '1 vez' : total + ' vezes'}</strong>, a última em ${ultima}.`];
  if (valorCent && !antes) partes.push(`${f.estimado ? 'Dá perto de' : 'No total,'} <strong class="sem-quebra">${moeda(valorCent * total)}</strong>${f.estimado ? ' no total' : ''}.`);
  // Em qual está, na mensal que já começou.
  const mesHoje = R.mesDe(app.hoje), n = periodosEntre('mensal', antes ? f.comeco : inicio, app.hoje) + 1, faltam = total - n;
  if (frequencia !== 'anual' && n > 1) {
    partes.push('<br>' + (faltam < 0 ? 'Todas já passaram.'
      : `${esc(nomeMes(mesHoje).split(' de ')[0])} é a <strong>${n}ª de ${total}</strong>. ${!faltam ? 'É a última.' : 'Depois dela, ' + (faltam === 1 ? 'falta 1' : 'faltam ' + faltam) + '.'}`));
  }
  return partes.join(' ');
}

// Os campos: sem fim, um número de vezes ou uma data.
export function camposDoFim(app, f, inicio, frequencia, valorCent) {
  const botao = (v, t) => `<button class="pilula" data-acao="ate" data-valor="${v}" aria-pressed="${(f.ate || '') === v}">${t}</button>`;
  return `<div class="campo-cheio ate-quando"><p class="rot">Até quando</p>
      <div class="tres" role="group" aria-label="Até quando">${botao('', 'Sem fim')}${botao('vezes', 'Nº de vezes')}${botao('data', 'Até uma data')}</div>
      ${f.ate === 'vezes' ? `<div class="quantas"><button data-acao="vezes" data-delta="-1" aria-label="Uma vez a menos">${ICONE.menos}</button>
        <label><input class="num" type="text" inputmode="numeric" autocomplete="off" maxlength="3" data-campo="vezes" value="${f.vezes || ''}" aria-label="Quantas vezes"><span>vezes</span></label>
        <button data-acao="vezes" data-delta="1" aria-label="Uma vez a mais">${ICONE.mais}</button></div>` : ''}
      ${f.ate === 'data' ? `<label class="quantas data-fim"><span>Termina em</span><strong>${f.fim ? dataBR(f.fim) : 'Escolha'}</strong><input class="sobre" type="date" data-campo="fim" value="${esc(f.fim || '')}" aria-label="Termina em"></label>` : ''}
      ${f.ate ? `<p class="resumo-fim" data-dica="fim">${resumoDoFim(app, f, inicio, frequencia, valorCent)}</p>` : ''}</div>`;
}

// O que acabou de abrir pode ter ficado atrás do Salvar: a tela sobe até ele aparecer.
export function mostrarAte() {
  setTimeout(() => {
    const campo = document.querySelector('.ate-quando'), rodape = document.querySelector('#app > .rodape-fixo');
    if (!campo || !rodape) return;
    const falta = campo.getBoundingClientRect().bottom - rodape.getBoundingClientRect().top + 8;
    if (falta > 0) window.scrollBy({ top: falta, behavior: semMovimento() ? 'auto' : 'smooth' });
  }, 60);
}

// Trocar o jeito de dizer o fim leva junto o que já estava escolhido.
export function mudarAte(f, valor, inicio, frequencia = 'mensal') {
  const fim = fimDoForm(f, inicio, frequencia);
  if (valor === 'data' && R.ehData(fim)) f.fim = fim;
  if (valor === 'vezes' && f.ate === 'data' && fim >= inicio) f.vezes = antesDe(f, inicio, frequencia) + R.ocorrencias({ inicio, frequencia, fim }, inicio, fim).length;
  if (valor === 'vezes' && !(f.vezes >= 2)) f.vezes = 12;
  f.ate = valor;
}
export function mudarVezes(f, delta, inicio, frequencia = 'mensal') { f.vezes = Math.max(Math.max(2, antesDe(f, inicio, frequencia) + 1), Math.min(MAX_VEZES, (f.vezes || 0) + delta)); }
export function lerVezes(f, texto) { f.vezes = parseInt(String(texto).replace(/\D/g, ''), 10) || 0; }
