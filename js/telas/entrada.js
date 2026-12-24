// Primeira abertura em cada celular: quem é e a chave do casal.

import { esc, ICONE } from '../formato.js';
import { ceu } from '../paisagem.js';
import { bolaDaPessoa } from './comum.js';
import * as Dados from '../dados.js';

export const formulario = true;

export function render(app) {
  const f = app.formEntrada = app.formEntrada || { pessoa: app.pessoa || '', chave: '', erro: '', enviando: false };
  const semEndereco = !Dados.endereco();
  if (Dados.situacao.tipo === 'chave' && !f.erro) f.erro = 'A chave do casal não confere mais. Digite de novo.';
  return `<div class="tela com-ceu entrada-tela">${ceu('<span class="astro" aria-hidden="true"></span><h1>Finanças do casal</h1>', { classe: 'ceu-entrada', casa: true })}
    <div class="papel">
    <p class="explica">Na primeira vez em cada celular: diga quem você é e digite a chave do casal.</p>
    ${semEndereco ? '<div class="faixa-erro">O endereço do script ainda não foi colocado no app. Fale com o Eduardo.</div>' : ''}
    <div class="parte"><p class="lbl">Quem é você?</p>
      <div class="pessoas">${['Eduardo', 'Geovana'].map(p => `<button data-acao="pessoa" data-valor="${p}" aria-pressed="${f.pessoa === p}">${bolaDaPessoa(p)}<span>${p}</span>${f.pessoa === p ? ICONE.conferido : ''}</button>`).join('')}</div></div>
    <label class="campo-coluna"><span class="lbl">Chave do casal</span>
      <input class="entrada chave-entrada" data-campo="chave" value="${esc(f.chave)}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="as palavras combinadas"></label>
    ${f.erro ? `<p class="erro-texto">${esc(f.erro)}</p>` : ''}
    <button class="botao" data-acao="entrar" ${f.enviando || semEndereco ? 'disabled' : ''} ${f.enviando ? 'aria-busy="true"' : ''}>${f.enviando ? '<span class="girador" aria-hidden="true"></span><span class="oculto">Conferindo a chave</span>' : 'Entrar'}</button>
    </div>
  </div>`;
}

export function aoDigitar(app, alvo) {
  if (alvo.dataset.campo === 'chave') app.formEntrada.chave = alvo.value;
}

export const acoes = {
  pessoa(app, alvo) { app.formEntrada.pessoa = alvo.dataset.valor; app.redesenhar(); },
  async entrar(app) {
    const f = app.formEntrada;
    if (!f.pessoa) { f.erro = 'Escolha quem é você.'; app.redesenhar(); return; }
    if (!f.chave.trim()) { f.erro = 'Digite a chave do casal.'; app.redesenhar(); return; }
    f.enviando = true; f.erro = ''; app.redesenhar();
    try {
      await Dados.entrar(f.pessoa, f.chave.trim());
      app.pessoa = f.pessoa;
      app.formEntrada = null;
      app._sujo = true;
      app.ir('inicio', { trocar: true });
      import('../app.js').then(m => { m.talvezBoasVindas(app); m.talvezFechou(app); });
    } catch (e) {
      f.enviando = false;
      f.erro = e.tipo === 'chave' ? 'Chave do casal não confere. Confira com o Eduardo.' : e.message;
      app.redesenhar();
    }
  }
};
