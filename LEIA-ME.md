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

Só é preciso quando mudar `script/servidor.js` ou uma regra de `js/regras.js` que o script usa (problemas das linhas, partes, faturas, recorrências). Quando `js/regras.js` só ganha funções que as telas usam, como as da linha do tempo, o script não precisa ser publicado de novo, e o `script/Codigo.gs` do repositório continua sendo o que está no ar (os testes remontam o arquivo; volte-o com `git checkout script/Codigo.gs` antes de entregar).

1. Rode `node ferramentas/montar-script.js`, que monta `script/Codigo.gs`.
2. Na planilha, abra Extensões, Apps Script, troque todo o código pelo de `script/Codigo.gs` e salve.
3. Em Implantar, Gerenciar implantações, edite a implantação, escolha Nova versão e implante. O endereço continua o mesmo. Sem esse passo, o app continua falando com a versão antiga do script.

Coluna nova, aba nova, gatilho novo e configuração nova não pedem nada no menu: na primeira conversa com o app depois da troca, o script cria o que faltar (coluna que veio marcada como opcional em `DEF`, aba marcada como `nova` em `DEF`, como as de orçamentos e de planejados, gatilhos quando `GATILHOS_VERSAO` muda, linhas de configuração e a lista de tipos de conta quando `CADASTROS_VERSAO` muda, e a aba registro). O que já existe nas abas não muda.

Quando a mudança traz aba nova, publique primeiro o script e depois as telas. Se as telas chegarem antes, elas percebem que o script ainda é o antigo (a resposta dele não traz a aba) e não deixam mexer no que depende dela; telas antigas abertas num celular continuam funcionando com o script novo, que só manda uma aba a mais.

Tipo de conta novo pede um cuidado: a tela antiga trata o tipo que ela não conhece como conta corrente e soma no saldo. Crie a primeira conta do tipo Reserva só depois que os dois celulares mostrarem, no fim da tela Mais, a versão que a conhece (2026-12-23.1 em diante).

## Como o app fica rápido

- O script guarda um valor que muda a cada mudança na planilha, venha ela do app, de uma edição à mão (gatilho de edição) ou de linha apagada ou inserida (gatilho de mudança). O celular manda o último valor que viu: se continua igual, o script responde "nada mudou" sem abrir a planilha.
- Ao abrir o app, a primeira conversa sempre compara tudo, por segurança. Em Mais, "Trazer a planilha inteira de novo" também.
- O vermelho das linhas com problema só faz o script olhar as cores quando há problema ou linha vermelha para limpar.

## O que o app faz sozinho na tela

- A regra do visual, desde 24/12/2026: só fica na tela o que informa alguma coisa ou o que se toca. Nada de paisagem, fundo pintado, sombra ou desenho de enfeite. Cada cor diz uma coisa só: verde, o que entra e o que se toca; terracota, o que sai; amarelo, aviso; vermelho, erro e saldo negativo.
- O claro e o escuro seguem o tema do celular (`prefers-color-scheme`, em `estilo.css`), a qualquer hora, sem botão para trocar. A cor da barra de cima vem das duas linhas `theme-color` do `index.html` e é a mesma do fundo da tela.
- Quem pediu menos movimento no celular ("reduzir movimento") vê tudo parado. O que se mexe usa só `transform` e `opacity`, que o celular desenha sem refazer a tela, e nada fica se mexendo sozinho.
- O alto do Início: o número grande é o saldo previsto para o fim do mês da tela (nos que passaram, o saldo com que ele fechou), sem o VR e sem a reserva. Embaixo dele (`js/meses.js`), uma barra por mês com esse mesmo saldo: a do mês aberto em verde cheio, as outras mais claras, e as de saldo negativo em vermelho, para baixo da linha do zero. Tocar numa barra abre aquele mês. As barras vão até um ano para trás e, quando não cabem na tela, a faixa desliza até o mês aberto.
- Receita, despesa e o resto têm cara própria na lista (`especie`, em `js/telas/comum.js`): receita, bola verde cheia e sinal de mais; despesa, desenho da categoria em terracota e sinal de menos; estorno, contorno verde e sinal de mais; transferência, acerto e fatura paga, cinza e sem sinal; previsto, contorno pontilhado. Categoria nova ganha um desenho pelo nome (`iconeDaCategoria`, em `js/icones.js`) ou, sem nenhum que sirva, a etiqueta (na receita, as moedas).
- Lançamentos: Tudo, Entradas e Saídas no alto, cada uma com a sua soma, e as somas são sempre do que está na lista. A busca procura no nome, na categoria, nas contas, na observação e no valor, e mostra em que outros meses também achou. Com uma conta escolhida em Filtrar, a lista vira o extrato dela: valores inteiros e o que cada lançamento fez no saldo, incluindo transferência, acerto e fatura paga.
- Acerto que chegou: quem recebeu um acerto lançado pelo outro, nos últimos 15 dias, vê o aviso no Início e toca em Recebi. O acerto já conta desde que foi lançado; o toque só escreve na observação dele "Geovana confirmou em 23/12/2026", e quem mandou vê a confirmação até tocar em Ok.
- Salvar um lançamento volta na hora para a tela de antes. Por um terço de segundo o app não aceita outro toque (`ignorarToques`, em `js/app.js`), porque o + da tela seguinte fica no lugar do Salvar e dois toques seguidos abririam outro lançamento.
- Nos dez primeiros dias do mês, quando o mês anterior fechou no azul e sem conta esperando confirmação, o Início mostra um aviso com o saldo dele e o que foi guardado, até alguém tocar em Ok, em cada celular (`mesQueFechou`, em `js/telas/inicio.js`).
- Em Entrou e saiu, no Início, a barra dos gastos é medida contra as receitas do mês: o cheio já saiu, o claro ainda vai sair e o resto é o que sobra. O VR conta dos dois lados. Ao lado do título aparece quanto do que entra já tem destino. A partir de 90% fica amarelo e, no mês atual, entra um aviso; acima de 100%, o pedaço que passa fica vermelho e o aviso diz quanto passou. Os avisos só aparecem no mês atual; passando de quatro, três ficam à vista e os outros abrem com um toque.
- Em Gastos do mês, a legenda embaixo do título aparece quando as barras têm as duas partes: já saiu e ainda vai sair.
- Confirmar um previsto antes do vencimento grava a data de hoje, porque o dinheiro já saiu ou entrou; a folha de confirmar mostra a data e deixa mudar. Numa recorrência, a data fica no mês dela (no ano, na anual), senão aquele mês voltaria a ficar pendente.
- Aviso de fatura no Início abre Contas já no cartão do aviso.
- Fatura a pagar aparece em Falta pagar e receber, no mês em que vence, com o que falta e o botão Pagar (`R.faturasAPagar`). No mês atual entram também as de antes que ficaram sem pagamento, e num mês que já passou o aviso da fatura vencida aparece nele. Ela não soma nos gastos, porque as compras já contam na data delas. A aberta mostra quando fecha e não tem o Pagar.
- Pagar fatura pede a data: a fatura vencida vem com o dia do vencimento, as outras vêm com hoje. Data futura ou anterior ao ponto de partida é recusada.
- Compra parcelada tem o campo Primeira fatura, que vem pela data da compra e pode ser trocado quando o banco começou a cobrar em outra. A escolha fica na coluna fatura das parcelas, e editar a compra inteira a mantém.
- Quem deve a quem (`R.divida`): a compra parcelada do casal conta inteira no dia em que foi feita, numa linha só, porque o número serve para escolher quem paga a próxima compra. A de antes do ponto de partida já está na dívida de partida e não entra. A recorrência conta mês a mês. A previsão da visão Eu espera o mês de cada parcela, sem passar do que se deve hoje (`R.dividaAcertadaAte`): quem já compensou pagando outra compra não acerta de novo.
- Editar uma compra à vista no cartão deixa passar para parcelada: a linha dela vira a primeira parcela, com o mesmo código, e as outras entram junto.
- As contas aparecem separadas por pessoa nas listas de escolher, com o tipo e o dono embaixo quando o nome não diz. Lançar com data anterior à da conta mostra um aviso, e mudar o ponto de partida oferece acertar a data das contas que começam depois dele.
- No Início e em Lançamentos, deslizar para os lados troca o mês. O gesto que começa na borda da tela fica com o celular.
- Orçamento por categoria e por dono (dos dois, do Eduardo ou da Geovana): cada gasto entra só no orçamento de quem ele é, pelo valor inteiro, somando efetivado e previsto. Tocar numa categoria abre a tela dela, onde se liga, muda o limite ou desliga; isso vale a partir do mês na tela, se ele é o atual ou um futuro, e o passado fica como estava. Categoria sem gasto no mês se abre em Mais, Categorias, "Ver gastos e orçamento".
- No Início, a categoria com orçamento diz embaixo quanto dele já foi: amarelo a partir de 80%, vermelho quando passa. A barra com o traço nos 80% fica na tela da categoria. Na visão Casal aparecem os orçamentos dos dois; na visão Eu, os dos dois e os seus. Os avisos de orçamento são por celular (os dos dois e os da pessoa), só no mês atual, depois dos de conta e de fatura.
- Mês a mês (a linha do tempo): começa no mês do ponto de partida e vai até o mês do último gasto já lançado que não vem de recorrência (`R.ultimoMesComGasto`): parcela ou compra no cartão, no mês em que a fatura vence, gasto com data futura ou planejado ligado. A recorrência soma em todos os meses, mas não estica o gráfico. Gasto pago com o VR e data a mais de 5 anos também não esticam. Nos meses que passaram vale o que aconteceu nas contas; do atual em diante, a previsão.
- A previsão: saldo de hoje das contas correntes, sem o VR e sem as reservas, mais o que entra e sai até o fim de cada mês (recorrências, parcelas, faturas no mês do vencimento, planejados ligados), menos o que falta gastar dos orçamentos ligados, mês a mês (o limite menos o efetivado e o previsto, nunca abaixo de zero, só pela parte que costuma sair da conta ou do cartão, olhando os últimos 3 meses; sem histórico, tudo), e menos o que cada um ainda vai guardar (`R.faltaGuardar`). Na visão Eu, só as contas da pessoa, com o que um deve ao outro tratado como acertado (a dívida de hoje, com cada parcela que falta no mês dela, e a dos itens que ainda vão acontecer) e a parte dela de cada orçamento (o dos dois pela divisão padrão). O número grande e as barras do Início, e o aviso do primeiro mês negativo, usam a mesma conta (`R.saldoPrevisto`); a tela Contas continua mostrando o dinheiro de cada conta, sem orçamento, e diz por que o número dela é outro.
- Na tela Mês a mês, que abre tocando no nome dela, em cima das barras do Início, o gráfico é uma cascata: cada mês começa no saldo do anterior, sobe com o que entra (verde), desce com o que sai (laranja) e com o que é guardado (azul), e o ponto marca o saldo; a linha é cheia no que aconteceu e tracejada na previsão. Até 15 meses cabem na tela; com mais, o gráfico desliza para o lado. `R.entraESai` decompõe a diferença de saldo de cada mês item por item (transferência entre as contas da visão não conta; na visão Eu, do mês atual em diante, o acerto de cada item soma no próprio item, e o das parcelas que faltam entra somado no mês), e entra menos sai menos guarda fecha com o saldo em todo mês.
- Conta do tipo Reserva (reserva de emergência, investimentos): recebe transferências e fica fora do Saldo, da tela Contas e do mês a mês. Aparece no Transferir e em Mais, Contas e cartões. A transferência para ela conta como "guarda", e não como "sai". Em Configurações fica quanto cada um guarda, em % das receitas do mês, sem o VR (começa em 20; 0 desliga): a previsão tira essa parte, menos o que já foi para a reserva naquele mês. Conta corrente que já era usada como poupança vira reserva só trocando o tipo dela.
- Campo de dinheiro (`js/valor.js`, em todo input com `data-valor`): os números entram a partir dos centavos (2 0 1 2 1 vira 201,21) e o cursor fica no fim. Num campo preenchido, o primeiro toque marca tudo e digitar troca o valor; tocar de novo corrige só os últimos números. Onde o valor pode ser negativo (ajustes e saldo inicial), há o botão "negativo", porque o teclado de números não tem o menos. Porcentagem, dia e número de parcelas são números comuns, que só abrem marcados.
- Repetir por um número de vezes (`js/repeticao.js`), no Lançar, com "Repete todo mês" ligado, e em Mais, Recorrências: "Até quando" pode ser sem fim, um número de vezes (de 2 a 480) ou uma data. A planilha guarda só a data de fim, na coluna que já existia, e o app conta as vezes por ela: "5/24" na lista, "faltam 19 de 24" em Recorrências. A contagem segue a mesma depois de "Mudar daqui em diante".
- Se a primeira vez é anterior ao ponto de partida, as que passaram antes dele contam no número, mas não viram lançamento.
- Apagar uma recorrência, na tela dela ou no mês previsto: o app conta os lançamentos que ela criou e pergunta se eles vão junto. As regras que ela substituiu ("Mudar daqui em diante") saem com ela. Desfazer traz tudo de volta. Encerrar continua existindo, para a que acabou de verdade.
- Recebi de volta, no Lançar, em Receita: grava como o Estornar, uma despesa negativa na categoria do gasto. Diminui o gasto, não conta como receita e, se o gasto era do casal, divide a devolução.
- Gasto planejado, em Mais, Planejados: nasce desligado e, assim, não mexe em número nenhum. Ligado, entra como previsto no mês da data dele (Início, categorias, orçamentos, saldo do fim do mês e Lançamentos, com a marca "planejado"); no cartão, cada parcela entra na sua fatura enquanto ela está aberta ou é futura, sem descontar o limite, porque a fatura fechada fica com o que o banco cobrou. No mês dele aparece em Falta pagar, inteiro mesmo quando é parcelado; Confirmar cria o lançamento de verdade (as parcelas, no cartão) e o planejado sai das previsões. Se esse lançamento for apagado, o planejado volta a esperar confirmação. Perto da data e depois dela, entra um aviso. O desligado que passou da data ganha a marca "data passou", com Mudar a data e Apagar.
- Na tela de cada categoria vem a média dos três meses anteriores e a diferença, quando esses três meses estão completos depois do ponto de partida (o mês do ponto só conta se ele caiu no dia 1). Num mês futuro não há média.
- Com o app aberto na virada do mês, quem olhava o mês de hoje passa para o mês novo ao voltar ao app.
- Puxar a tela para baixo atualiza: aparece um círculo no topo e o resto da tela fica apagado até a planilha responder. A atualização automática mostra só um círculo pequeno, e só se demorar.
- No Android, segurar o ícone do app mostra o atalho Lançar, que abre direto no valor. O atalho pode levar até um dia para aparecer depois da instalação.
- Na primeira vez que a Geovana abre o app aparece uma tela de boas-vindas com a frase da linha "mensagem de boas-vindas para a Geovana", na aba configurações. A frase mora na planilha, e não no código, porque o código é público. Em Mais, Boas-vindas, a tela abre de novo. "Apagar dados de teste" não apaga essa linha.

## Corrigir algo direto na planilha

- Pode editar qualquer célula, ordenar, filtrar e apagar linhas. O app acha cada linha pelo código, nunca pela posição, e percebe a mudança comparando o conteúdo.
- Ao mudar o valor, as partes são refeitas na mesma proporção. Ao mudar "de quem", as partes voltam à divisão daquela pessoa. Ao mudar a data ou o cartão, a fatura é refeita. Se o banco pôs a compra em outra fatura, corrija só a coluna fatura.
- Linha colada sem código ganha um; sem as partes, ganha a divisão padrão.
- Linha com problema (partes que não somam o valor, categoria ou conta vazia ou que não existe, valor que não é número, data inválida) fica fora das contas e aparece no app em Mais, Problemas da planilha. O script pinta a linha de vermelho claro uns segundos depois da edição, com as mesmas regras do app, e tira o vermelho quando ela é corrigida. Cor que você puser à mão numa célula fica.
- Renomear uma conta, um cartão ou uma categoria numa célula troca o nome em todas as linhas.
- Na aba recorrências, a coluna "entra sozinha" (sim ou não) faz uma recorrência da conta virar lançamento na data, sem confirmação, como no cartão. Só vale com valor fixo.
- Na mesma aba, mudar a data de fim muda o número de vezes que o app mostra. Vazia quer dizer sem fim.
- Na aba orçamentos, cada linha é o limite de uma categoria de despesa para um dono (Casal, Eduardo ou Geovana), de "desde" até "até" (meses; "até" vazio quer dizer sem fim). Para mudar o limite à mão, ponha o mês anterior no "até" da linha antiga e abra uma linha nova. Duas linhas do mesmo dono e da mesma categoria valendo no mesmo mês viram problema: fica a que começou antes.
- Na aba planejados, "ligado" é sim ou não (vazio vale não, e o script completa), e "parcelas" só passa de 1 no cartão. A coluna "lançamento" guarda o código do que foi lançado ao confirmar (o da compra, quando é parcelada): com ela preenchida, o planejado fica fora das previsões.
- A aba registro guarda as últimas falhas do script e dos celulares, com hora e motivo. Pode ler e apagar à vontade: ela não entra nas contas.
- Para voltar atrás, use o histórico de versões do Google Sheets. Lançamento apagado pelo app pode ser desfeito na hora, no botão Desfazer.

## Testes

- Regras e script: `node --test testes/*.test.js testes/*.test.mjs`
- Os testes pelo navegador prendem o relógio do celular em 04/12/2026, o mesmo dia do servidor local. Para outro dia, use a variável `HORA_FIXA`.
- No navegador, com o script imitado: `node testes/servidor-local.js` e abra `http://localhost:8787/index.html?script=http://localhost:8787/exec` (chave de teste: `chave de teste local`).
- Conferência pelas telas com dois celulares: `python3 testes/conferencia.py`, com o servidor local rodando.
- Segunda rodada (VR em barra, desfazer, entra sozinha, caminho rápido): `python3 testes/rodada2.py`, com o servidor local rodando.
- Quarta rodada (barra contra as receitas, "entra sozinha" nas mudanças de recorrência, ajustes de fatura e de saldo, virada do mês, telas de 360 pontos): `python3 testes/rodada4.py`, com o servidor local rodando.
- Segunda etapa, parte 1 (orçamento por dono, média dos três meses, script antigo imitado, cópia antiga no celular): `python3 testes/rodada6.py`, com o servidor local rodando. O servidor local imita um script antigo com `__teste/script-antigo`: sem `sem`, o anterior às duas abas novas; com `{"sem": ["planejados"]}`, o da parte 1.
- Pacote 2 (entra e sai em cascata: quadro do Início sem mudança, legenda, linha do saldo, mês tocado com entra e sai, entra menos sai fechando com o saldo em todo mês e nas três visões, a geometria da cascata, a viagem desligada, 360 escuro): `python3 testes/rodada9.py`, com o servidor local rodando.
- Pacote 8 (repetição com número de vezes: Lançar e Recorrências com "Até quando", a que já tinha começado, a que entra sozinha, a do cartão, a contagem depois de "Mudar daqui em diante", telas de 320 a 412 de largura): `VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8794 node testes/servidor-local.js` e `python3 testes/rodada14.py`. `PARTE=regra` roda só uma parte. A conta das vezes tem teste próprio, com sorteio, em `testes/repeticao.test.mjs`.
- Pacote 10 (compra parcelada inteira em quem deve a quem: a que já estava na planilha, lançar, compensar com outra compra, editar, apagar parcela, estornar, acertar, a de antes do ponto de partida, telas de 320 a 412 de largura): `VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8795 node testes/servidor-local.js` e `python3 testes/rodada15.py`. `PARTE=lancar` roda só uma parte.
- As telas (tipos na lista, busca, filtros e extrato por conta, aviso do acerto, barras dos meses, cores do Lançar, dois toques em Salvar, mês que fechou, os 20% guardados, telas de 320 a 412 de largura, menos movimento, tema do celular): `VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8793 node testes/servidor-local.js` e `python3 testes/rodada13.py`. `PARTE=busca` roda só uma parte.
- Pacote 5 (toda edição salva chega à planilha e aparece na tela: recorrência com os meses já lançados, valor que varia, data de fim, duas mudanças seguidas, rascunho largado, dois celulares ao mesmo tempo, Acerto, Recebi de volta com a parte do outro): `VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8792 node testes/servidor-local.js` e `python3 testes/rodada12.py`.
- Pacote 4 (Mês a mês de 1 a 50 meses, campos de valor, conta do tipo Reserva, apagar recorrência, Recebi de volta): `VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8791 node testes/servidor-local.js` e `python3 testes/rodada11.py`. `PARTE=valor` roda só uma parte.
- As contas de teste antigas somam o saldo sem o que cada um guarda: o servidor local grava 0 nas duas porcentagens. `GUARDA=20` liga.
- Pacote 3 (nomes de conta e cartão, contas por pessoa, avisos de data, Pagar fatura com data, fatura no Início, primeira fatura, à vista para parcelada, deslizar para trocar de mês): `VAZIO=1 AGORA=2026-12-22T09:00:00 PORTA=8790 node testes/servidor-local.js` e `python3 testes/rodada10.py`.
- Segunda etapa, parte 3 (linha do tempo: quadro e aviso no Início, saldo do fim do mês igual ao da tela, barra tocada, ligar e desligar planejado na tela, mês a mês abrindo o Início, visão Eu das duas pessoas somando o casal, 360 escuro): `python3 testes/rodada8.py`, com o servidor local rodando.
- Segunda etapa, parte 2 (gasto planejado: lista, ligar e desligar, mudar a data, apagar e desfazer, formulário, confirmar na conta e no cartão, lançamento apagado, linha com problema, as duas pessoas, 360 escuro, script da parte 1, cópia da parte 1 no celular): `python3 testes/rodada7.py`, com o servidor local rodando.
- Quinta rodada (legenda das categorias, data na confirmação, sugestões de nome, perguntar antes de sair e de encerrar, conta em falta pagar, filtros e mês em 360, pagamento na folha da fatura, aviso que leva ao cartão, meses antes do ponto de partida): `python3 testes/rodada5.py`, com o servidor local rodando.
- Terceira rodada (tela compacta, círculo de atualizar, tema escuro, folhas que fecham arrastando, erro no próprio campo, atalhos da divisão, boas-vindas, atalho do ícone): `python3 testes/rodada3.py`, com o servidor local rodando.
- Ponto de partida numa planilha vazia: `VAZIO=1 PORTA=8788 node testes/servidor-local.js` e `python3 testes/ponto.py`.

## Pastas

- `index.html`, `estilo.css`, `manifest.webmanifest`, `sw.js`: o site.
- `js/`: o app. `regras.js` faz as contas, `sincronia.js` guarda a cópia e as gravações pendentes, `dados.js` conversa com o script, `valor.js` cuida dos campos de dinheiro, `repeticao.js` conta as vezes de uma recorrência, `mudar-recorrencia.js` faz a conta do "Mudar daqui em diante", `icones.js` tem os desenhos, `meses.js` as barras do saldo de cada mês, `telas/` tem cada tela.
- `script/`: o script da planilha.
- `testes/` e `ferramentas/`: só para quem mexe no código.
- `icones/`: os ícones do app e o do atalho Lançar.
- `fontes/`: a fonte Figtree e as licenças, a dela e a dos desenhos (Lucide). Os arquivos da Inter, `js/paisagem.js` e `js/telas/fechou.js`, se ainda estiverem no repositório, não são mais usados e podem ser apagados.
