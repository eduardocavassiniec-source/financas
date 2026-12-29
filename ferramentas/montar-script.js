// Junta as Regras, a conferência e as partes do servidor num arquivo só, que é o que se cola no Apps Script.
// Rodar com: node ferramentas/montar-script.js
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const PARTES = ['js/regras.js', 'js/conferir.js', 'script/cifra.js', 'script/frases.js', 'script/avisos.js', 'script/banco.js', 'script/servidor.js'];
const cabeca = [
  '/**',
  ' * @OnlyCurrentDoc',
  ' *',
  ' * Código do script da planilha do app financeiro do casal.',
  ' * Cole este arquivo inteiro no editor do Apps Script (Extensões > Apps Script),',
  ' * no lugar do que estiver lá, e salve.',
  ' *',
  ' * Ele é montado a partir de js/regras.js, de js/conferir.js e dos arquivos da',
  ' * pasta script, no repositório. Para mudar alguma coisa, mude lá e monte de novo.',
  ' */',
  '',
  ''
].join('\n');

fs.writeFileSync(path.join(raiz, 'script/Codigo.gs'), cabeca + PARTES.map(p => fs.readFileSync(path.join(raiz, p), 'utf8')).join('\n\n'));
console.log('script/Codigo.gs montado.');
