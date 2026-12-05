// Junta as Regras e o servidor num arquivo só, que é o que se cola no Apps Script.
// Rodar com: node ferramentas/montar-script.js
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const regras = fs.readFileSync(path.join(raiz, 'js/regras.js'), 'utf8');
const servidor = fs.readFileSync(path.join(raiz, 'script/servidor.js'), 'utf8');
const cabeca = [
  '/**',
  ' * @OnlyCurrentDoc',
  ' *',
  ' * Código do script da planilha do app financeiro do casal.',
  ' * Cole este arquivo inteiro no editor do Apps Script (Extensões > Apps Script),',
  ' * no lugar do que estiver lá, e salve.',
  ' *',
  ' * Ele é montado a partir de js/regras.js e script/servidor.js, no repositório.',
  ' * Para mudar alguma coisa, mude esses dois arquivos e monte de novo.',
  ' */',
  '',
  ''
].join('\n');

fs.writeFileSync(path.join(raiz, 'script/Codigo.gs'), cabeca + regras + '\n\n' + servidor);
console.log('script/Codigo.gs montado.');
