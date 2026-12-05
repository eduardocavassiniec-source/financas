// Mais: recorrências, categorias, cadastros, configurações e problemas da planilha.

import { esc, ICONE } from '../formato.js';
import * as Dados from '../dados.js';

function opcao(rota, titulo, sub, acao = 'ir') {
  return `<button class="item" data-acao="${acao}" data-rota="${rota}"><span class="meio"><span class="nome">${esc(titulo)}</span>${sub ? `<span class="lbl">${esc(sub)}</span>` : ''}</span><span class="chevron">${ICONE.chevron}</span></button>`;
}

export function render(app) {
  const ctx = app.ctx;
  const nRec = ctx.recs.filter(r => !r.fim || r.fim >= app.hoje).length;
  const nProb = ctx.problemas.length;
  const ponto = ctx.config.ponto;
  return `<div class="tela">
    <header class="cabeca"><h1>Mais</h1></header>
    ${app.linhaSituacao()}
    <div class="lista">
      ${opcao('recorrencias', 'Recorrências', nRec === 1 ? '1 ativa' : nRec + ' ativas')}
      ${opcao('categorias', 'Categorias', ctx.listaCategorias.filter(c => c.ativa).length + ' em uso')}
      ${opcao('cadastro', 'Contas e cartões', 'cadastrar, mudar limite, arquivar')}
      ${opcao('configuracoes', 'Configurações', 'divisão padrão, ponto de partida, quem é você')}
      ${opcao('problemas', 'Problemas da planilha', nProb ? (nProb === 1 ? '1 linha fora das contas' : nProb + ' linhas fora das contas') : 'nenhum')}
      ${opcao('ponto', 'Ponto de partida', ponto ? 'feito em ' + ponto.split('-').reverse().join('/') : 'para trocar o Balance pelo app')}
    </div>
    <div class="lista">
      ${opcao('', 'Atualizar agora', 'traz o que mudou na planilha', 'atualizar')}
      ${opcao('', 'Trazer a planilha inteira de novo', 'se algo parecer fora do lugar', 'releitura')}
    </div>
    <p class="lbl" style="text-align:center">Você está como ${esc(app.pessoa)}. Versão ${esc(app.versao)}.</p>
  </div>`;
}

export const acoes = {
  async releitura(app) {
    app.recado('Trazendo a planilha inteira…');
    await Dados.releituraCompleta();
    app.recado(Dados.situacao.tipo === 'ok' ? 'Pronto, tudo igual à planilha.' : 'Não deu agora: ' + Dados.situacao.texto);
  }
};
