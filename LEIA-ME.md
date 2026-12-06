# App financeiro do casal

App do Eduardo e da Geovana para lançar despesas e receitas, saber quem deve a quem e acompanhar contas e cartões. É um site instalado na tela inicial dos dois celulares. Os dados moram numa planilha do Google Sheets na conta pessoal do Eduardo, e um script dentro dela faz a ponte com o app.

A planilha guarda só fatos, uma linha para cada coisa que conta num mês. Saldos, faturas, quem deve a quem e previsões são calculados no app a partir das linhas, com as regras de `js/regras.js`.

## Onde está cada peça

| peça | onde |
|---|---|
| telas do app | este repositório, publicado pelo GitHub Pages |
| regras de cálculo | `js/regras.js`, usado pelo app e pelo script |
| script da planilha | `script/servidor.js` mais as regras, montados em `script/Codigo.gs` |
| dados | a planilha, na conta Google do Eduardo |
| chave do casal | guardada no script (menu App financeiro, Definir a chave do casal), fora da planilha e fora deste código |
| endereço do script | `js/config.js` |

## Publicar uma atualização das telas

1. Mude os arquivos.
2. Troque a versão em `js/config.js` e em `sw.js` (as duas iguais, por exemplo `2027-02-10.1`). É a versão nova no `sw.js` que faz os celulares baixarem as telas novas.
3. Mande os arquivos para o GitHub. Em um ou dois minutos o site está no ar; cada celular pega a versão nova na abertura seguinte.

## Publicar uma atualização do script

Só é preciso quando mudar `js/regras.js` ou `script/servidor.js`.

1. Rode `node ferramentas/montar-script.js`, que monta `script/Codigo.gs`.
2. Na planilha, abra Extensões, Apps Script, troque todo o código pelo de `script/Codigo.gs` e salve.
3. Em Implantar, Gerenciar implantações, edite a implantação, escolha Nova versão e implante. O endereço continua o mesmo. Sem esse passo, o app continua falando com a versão antiga do script.

## Corrigir algo direto na planilha

- Pode editar qualquer célula, ordenar, filtrar e apagar linhas. O app acha cada linha pelo código, nunca pela posição, e percebe a mudança comparando o conteúdo.
- Ao mudar o valor, as partes são refeitas na mesma proporção. Ao mudar "de quem", as partes voltam à divisão daquela pessoa. Ao mudar a data ou o cartão, a fatura é refeita. Se o banco pôs a compra em outra fatura, corrija só a coluna fatura.
- Linha colada sem código ganha um; sem as partes, ganha a divisão padrão.
- Linha com problema (partes que não somam o valor, categoria ou conta vazia ou que não existe, valor que não é número, data inválida) fica fora das contas e aparece no app em Mais, Problemas da planilha. O script pinta a linha de vermelho claro uns segundos depois da edição, com as mesmas regras do app, e tira o vermelho quando ela é corrigida. Cor que você puser à mão numa célula fica.
- Renomear uma conta, um cartão ou uma categoria numa célula troca o nome em todas as linhas.
- Para voltar atrás, use o histórico de versões do Google Sheets.

## Testes

- Regras e script: `node --test testes/*.test.js testes/*.test.mjs`
- Os testes pelo navegador prendem o relógio do celular em 04/12/2026, o mesmo dia do servidor local. Para outro dia, use a variável `HORA_FIXA`.
- No navegador, com o script imitado: `node testes/servidor-local.js` e abra `http://localhost:8787/index.html?script=http://localhost:8787/exec` (chave de teste: `chave de teste local`).
- Conferência pelas telas com dois celulares: `python3 testes/conferencia.py`, com o servidor local rodando.

## Pastas

- `index.html`, `estilo.css`, `manifest.webmanifest`, `sw.js`: o site.
- `js/`: o app. `regras.js` faz as contas, `sincronia.js` guarda a cópia e as gravações pendentes, `dados.js` conversa com o script, `telas/` tem cada tela.
- `script/`: o script da planilha.
- `testes/` e `ferramentas/`: só para quem mexe no código.
- `fontes/`: a fonte Inter, com a licença dela em `fontes/LICENCA-Inter.txt`.
