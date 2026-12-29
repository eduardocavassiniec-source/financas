# Conferência do pacote 19 (29/12): os tetos do mês, em porcentagem da receita de todo mês. Ver,
# mudar, criar, tirar, trocar o nome da categoria e o aviso no Início. Dados inventados.
# Usa a semente e as ajudas do rodada22.py. Precisa do servidor local vazio, no dia 29/12:
#   VAZIO=1 AGORA=2026-12-29T09:00:00 PORTA=8799 node testes/servidor-local.js
# PARTE=ver,avisos,mudar,meses,criar,tirar,erros,renomear,juntos,rascunho,largura,textos roda só essas partes.
import os, re, sys
sys.argv = sys.argv[:1] + [sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada24']
AQUI = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(AQUI, 'rodada22.py'), encoding='utf-8').read().split('with sync_playwright() as pw:')[0])
PARTES = os.environ.get('PARTE', 'ver,avisos,mudar,meses,criar,tirar,erros,renomear,juntos,rascunho,largura,textos').split(',')
LINHA = 'tetos por mês (% da receita)'
# A receita de todo mês da semente: 5.600 (média dele) e 5.000 dela. O VR é de 900.
TETOS = '2027-01: Moradia 35; Transporte 10; Comida VR (Mercado, Alimentação)'

def config(chave=LINHA): return [l['valor'] for l in abas()['configuracoes'] if l['chave'] == chave]
def por(valor, chave=LINHA):
    l = [x for x in abas()['configuracoes'] if x['chave'] == chave]; d = dict(chave=chave, valor=valor, explicacao='')
    gravar({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': chave, 'dados': d, 'fp': l[0]['_fp']} if l else dict(ins('configuracoes', d), chave=chave))
def leva(p): return T(p, '[data-rota="tetos"]') if p.query_selector('[data-rota="tetos"]') else ''
def teto(p, nome): return T(p, f'.teto[data-parte="{nome}"] > summary') if p.query_selector(f'.teto[data-parte="{nome}"]') else ''
def nomes(p): return [x.get_attribute('data-parte') for x in p.query_selector_all('.teto')]
def itens(p, nome): p.click(f'.teto[data-parte="{nome}"] > summary'); p.wait_for_timeout(200); return T(p, f'.teto[data-parte="{nome}"] .ma-itens')
def mudar(p, m='2027-01'): no_mes(p, m, 'tetos'); p.click('[data-acao="mudar-tetos"]'); p.wait_for_timeout(500)
def linha(p, nome): return next((limpo(x.inner_text()) for x in p.query_selector_all('.form .campo') if limpo(x.inner_text()).startswith(nome + '\n')), '')
def pct(p, nome, v): p.fill(f'input[aria-label="{nome}, em %"]', v)
def salvar(p): p.click('[data-acao="salvar-tetos"]'); p.wait_for_timeout(500)
def folha(p, acao, *cats, nome=None):
    p.click(acao); p.wait_for_timeout(350)
    for c in cats: p.click(f'.folha [data-nome="{c}"]')
    if nome is not None: p.fill('.folha [data-folha="nome"]', nome)
def pronto(p): p.click('.folha [data-acao="pronto"]'); p.wait_for_timeout(400)
def editar(p, nome): return f'.teto-nome:has-text("{nome}")'

# 1. A tela do mês, o caminho no Início e os números de cada teto.
def parte_ver(nav):
    por(TETOS); gravar(gasto('Feira', '2027-01-04', 300, 'Mercado', deQuem='Geovana'), gasto('Almoço', '2027-01-05', 50, 'Alimentação', VR), gasto('Cinema', '2027-01-06', 80, 'Lazer', deQuem='Eduardo'))
    c, p = celular(nav); no_mes(p, '2027-01'); antes = cent(T(p, '.resumo .numero')); ok(leva(p) == 'Tetos de janeiro\n1 perto do limite', f'o Início leva para os tetos ({leva(p)!r})'); p.click('[data-rota="tetos"]'); p.wait_for_timeout(500); foto(p, 'tetos', True)
    ok('R$ 10.600,00\nos dois salários, sem 13º, férias e adiantamento' in T(p, '.resumo'), f'a base são os dois salários ({T(p, ".resumo")!r})')
    ok(nomes(p) == ['Moradia', 'Transporte', 'Resto', 'Comida'], f'na ordem da prévia ({nomes(p)})')
    for n, t in (('Moradia', 'Moradia 35%\nR$ 2.130,00 de R$ 3.710,00\nsobram R$ 1.580,00'), ('Transporte', 'Transporte 10%\nR$ 900,00 de R$ 1.060,00\nsobram R$ 160,00'), ('Resto', 'Resto 35%\nR$ 330,00 de R$ 3.710,00\nsobram R$ 3.380,00'), ('Comida', 'Comida o VR dos dois\nR$ 350,00 de R$ 900,00\nsobram R$ 550,00')): ok(teto(p, n) == t, f'{n} ({teto(p, n)!r})')
    ok('Guardar 20% R$ 2.120,00' in ' '.join(T(p, '[aria-label="Tetos"]').split()), 'Guardar é 20% dos salários')
    ok(itens(p, 'Comida') == 'Mercado\nR$ 300,00\nAlimentação\nR$ 50,00', 'tocar abre as categorias'); ok(itens(p, 'Resto') == 'Compras\nR$ 250,00\nLazer\nR$ 80,00', 'o Resto mostra as que têm gasto, da maior para a menor')
    p.click('.teto[data-parte="Resto"] [data-rota="categoria/Lazer"]'); p.wait_for_timeout(500); ok('Lazer' in T(p, 'h1'), 'e a categoria abre'); p.click('[data-acao="voltar"]'); p.wait_for_timeout(500); ok(p.query_selector('.teto[data-parte="Resto"][open]') is not None, 'na volta, o teto continua aberto')
    p.click('[data-acao="mes"][data-delta="1"]'); p.wait_for_timeout(300); ok('Fevereiro' in T(p, '.mes-visao') and 'R$ 0,00 de R$ 1.060,00' in teto(p, 'Transporte'), 'fevereiro tem os dele, sem o IPVA')
    no_mes(p, '2026-12'); ok(not leva(p), 'antes do primeiro mês com teto, o Início não fala nada'); ir(p, 'tetos'); ok('Os tetos começam em janeiro de 2027.' in T(p, '#app') and not p.query_selector('[data-acao="mudar-tetos"]'), 'e a tela diz quando começam')
    por('2027-01:'); atualizar(p); no_mes(p, '2027-01'); ok(cent(T(p, '.resumo .numero')) == antes, 'o saldo previsto é o mesmo com e sem tetos'); c.close()
    c, p = celular(nav, 'Geovana'); por(TETOS); atualizar(p); no_mes(p, '2027-01'); p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300); p.click('[data-rota="tetos"]'); p.wait_for_timeout(400); ok('R$ 2.130,00 de R$ 3.710,00' in teto(p, 'Moradia'), 'no celular dela, o teto é o do casal inteiro'); c.close()

# 2. O aviso no Início e na tela: a partir de 80% e quando passa. O mês com gasto que já saiu.
def parte_avisos(nav):
    por('2026-12: Transporte 9; Moradia 35; Comida VR (Mercado, Alimentação)'); c, p = celular(nav); no_mes(p, '2027-01'); ok(leva(p) == 'Tetos de janeiro\n1 perto do limite', f'900 de 954 está perto ({leva(p)!r})')
    ir(p, 'tetos'); ok(teto(p, 'Transporte').endswith('sobram R$ 54,00') and p.query_selector('.teto .perto-texto'), 'e a tela marca qual')
    gravar(gasto('Pneu', '2027-01-15', 100, 'Transporte')); atualizar(p); no_mes(p, '2027-01'); ok(leva(p) == 'Tetos de janeiro\n1 passou', f'com mais 100, passou ({leva(p)!r})'); ir(p, 'tetos'); foto(p, 'passou', True)
    ok(teto(p, 'Transporte').endswith('R$ 1.000,00 de R$ 954,00\npassou R$ 46,00') and p.query_selector('.teto .barra-mes .passa'), f'a tela diz quanto ({teto(p, "Transporte")!r})')
    gravar(gasto('Mercado grande', '2027-01-15', 901, 'Mercado')); atualizar(p); no_mes(p, '2027-01'); ok(leva(p).endswith('2 passaram'), 'dois passaram, contando a comida acima do VR')
    no_mes(p, '2026-12', 'tetos'); ok('já saiu' in T(p, '[aria-label="Tetos"]') and 'já marcado' in T(p, '[aria-label="Tetos"]') or not re.search('previsto', T(p, '#app')), 'a legenda aparece quando há dos dois'); foto(p, 'dezembro', True); c.close()

# 3. Mudar as porcentagens: a conta na hora, a linha na planilha e o outro celular.
def parte_mudar(nav):
    por(TETOS); c, p = celular(nav); mudar(p); foto(p, 'mudar', True); ok('Vale de janeiro em diante. Os meses anteriores ficam como estavam.' in T(p, '#app'), 'diz de quando vale')
    ok([linha(p, n) for n in ('Moradia', 'Resto', 'Guardar', 'Comida')] == ['Moradia\nR$ 3.710,00\n%', 'Resto\nas outras categorias · R$ 3.710,00\n35%', 'Guardar\nR$ 2.120,00\n20%', 'Comida\nMercado e Alimentação · o VR dos dois\nR$ 900,00'], f'como na prévia ({[linha(p, n) for n in ("Moradia", "Resto", "Guardar", "Comida")]})')
    p.click('input[aria-label="Moradia, em %"]'); p.keyboard.press('End'); [p.keyboard.press('Backspace') for _ in range(2)]; p.keyboard.type('30,5'); p.wait_for_timeout(150)
    ok(linha(p, 'Moradia') == 'Moradia\nR$ 3.233,00\n%' and linha(p, 'Resto').endswith('R$ 4.187,00\n39,5%'), f'enquanto digita, a conta acompanha ({linha(p, "Resto")!r})'); ok(p.evaluate('document.activeElement.value') == '30,5', 'sem perder o teclado')
    salvar(p); ok('Tetos salvos' in recado(p) and teto(p, 'Moradia').startswith('Moradia 30,5%\nR$ 2.130,00 de R$ 3.233,00'), f'na hora, na tela ({teto(p, "Moradia")!r})'); salvar_e_esperar(p)
    ok(config() == ['2027-01: Moradia 30,5; Transporte 10; Comida VR (Mercado, Alimentação)'], f'e na planilha, numa linha só ({config()})'); c.close()
    c, p = celular(nav, 'Geovana'); no_mes(p, '2027-01', 'tetos'); ok(teto(p, 'Moradia').startswith('Moradia 30,5%'), 'o outro celular vê igual')
    n = len(abas()['registro']) if 'registro' in abas() else None; mudar(p); salvar(p); ok('Tetos salvos' not in recado(p) and nomes(p), 'salvar sem mudar nada só volta'); c.close()

# 4. Mudar em outro mês: os anteriores ficam, e o que vinha depois dá lugar.
def parte_meses(nav):
    por(TETOS); c, p = celular(nav); mudar(p, '2027-03'); ok('Vale de março em diante.' in T(p, '#app'), 'março em diante'); pct(p, 'Moradia', '25'); salvar(p); salvar_e_esperar(p)
    ok(config() == [TETOS + ' | 2027-03: Moradia 25; Transporte 10; Comida VR (Mercado, Alimentação)'], f'duas partes ({config()})')
    for m, v in (('2027-02', '35%'), ('2027-03', '25%'), ('2027-09', '25%')): no_mes(p, m, 'tetos'); ok(teto(p, 'Moradia').startswith('Moradia ' + v), f'{m}: {v}')
    mudar(p, '2027-02'); ok('Vale de fevereiro em diante, também no lugar do que estava marcado para março de 2027. Os meses' in T(p, '#app'), 'mudar antes avisa que troca o que vinha depois'); pct(p, 'Moradia', '28'); salvar(p); salvar_e_esperar(p)
    ok(config() == [TETOS + ' | 2027-02: Moradia 28; Transporte 10; Comida VR (Mercado, Alimentação)'], f'e troca ({config()})'); no_mes(p, '2027-03', 'tetos'); ok(teto(p, 'Moradia').startswith('Moradia 28%'), 'março segue fevereiro'); c.close()

# 5. Começar sem nada: criar os tetos, juntar categorias e usar o VR como limite.
def parte_criar(nav):
    c, p = celular(nav); no_mes(p, '2027-01'); ok(leva(p) == 'Tetos de janeiro\nnenhum ainda', 'sem nenhum teto, o Início oferece'); p.click('[data-rota="tetos"]'); p.wait_for_timeout(400); foto(p, 'nenhum', True); ok('Nenhum teto em janeiro.\nCriar os tetos' in T(p, '#app'), 'e a tela também')
    p.click('[data-acao="mudar-tetos"]'); p.wait_for_timeout(500); ok(linha(p, 'Resto').endswith('R$ 8.480,00\n80%'), 'começa tudo no Resto')
    folha(p, '[data-acao="novo-teto"]', 'Moradia'); foto(p, 'novo'); ok(p.input_value('.folha [data-folha="nome"]') == 'Moradia', 'o nome vem da categoria'); pronto(p); ok(p.evaluate('document.activeElement.getAttribute("aria-label")') == 'Moradia, em %', 'e o campo da porcentagem já abre'); p.keyboard.type('35')
    folha(p, '[data-acao="novo-teto"]', 'Mercado', 'Alimentação', nome='Comida'); ok(not p.query_selector('.folha [data-nome="Moradia"]'), 'a categoria que já tem teto não aparece'); p.click('.folha [data-valor="vr"]'); pronto(p)
    ok(linha(p, 'Comida') == 'Comida\nMercado e Alimentação · o VR dos dois\nR$ 900,00' and linha(p, 'Resto').endswith('45%'), f'o VR fica fora dos 100% ({linha(p, "Comida")!r})')
    folha(p, '[data-acao="novo-teto"]', 'Farmácia'); ok(not p.query_selector('.folha [data-acao="limite"]'), 'com o VR usado, o limite novo é porcentagem'); p.click('.folha [data-nome="Farmácia"]'); ok(p.input_value('.folha [data-folha="nome"]') == '', 'desmarcar tira o nome'); p.click('.folha [data-nome="Farmácia"]'); pronto(p); p.keyboard.type('4,25')
    salvar(p); salvar_e_esperar(p); ok(config() == ['2027-01: Moradia 35; Comida VR (Mercado, Alimentação); Farmácia 4,25'], f'na planilha, a linha nova ({config()})'); ok(nomes(p) == ['Moradia', 'Farmácia', 'Resto', 'Comida'] and 'Resto 40,75%' in teto(p, 'Resto'), 'e na tela'); atualizar(p); no_mes(p, '2027-01'); ok('todos dentro' in leva(p), 'o Início passa a dizer como estão'); c.close()

# 6. Mudar as categorias, o nome, tirar um teto e tirar todos.
def parte_tirar(nav):
    por(TETOS); c, p = celular(nav); mudar(p); folha(p, editar(p, 'Transporte'), 'Farmácia', nome='Carro e saúde'); foto(p, 'editar'); pronto(p); ok(linha(p, 'Carro e saúde').startswith('Carro e saúde\nTransporte e Farmácia · R$ 1.060,00'), 'juntou e trocou o nome')
    folha(p, editar(p, 'Comida')); p.click('.folha [data-valor=""]'); pronto(p); ok(p.query_selector('input[aria-label="Comida, em %"]') is not None, 'do VR para porcentagem'); pct(p, 'Comida', '5'); folha(p, editar(p, 'Moradia')); p.click('.folha [data-acao="tirar"]'); p.wait_for_timeout(400); ok(not linha(p, 'Moradia'), 'tirou'); salvar(p); salvar_e_esperar(p)
    ok(config() == ['2027-01: Carro e saúde 10 (Transporte, Farmácia); Comida 5 (Mercado, Alimentação)'], f'na planilha ({config()})'); ok('R$ 2.380,00' in teto(p, 'Resto'), f'Moradia foi para o Resto ({teto(p, "Resto")!r})')
    mudar(p, '2027-03'); [(p.click('.teto-nome'), p.wait_for_timeout(350), p.click('.folha [data-acao="tirar"]'), p.wait_for_timeout(400)) for _ in range(2)]; salvar(p); salvar_e_esperar(p); ok(config()[0].endswith(' | 2027-03:'), f'tirar todos vale dali em diante ({config()})')
    ok('Nenhum teto em março.' in T(p, '#app'), 'a tela diz que não há'); no_mes(p, '2027-02'); ok('todos dentro' in leva(p), 'fevereiro continua com os dele'); no_mes(p, '2027-04'); ok(leva(p).endswith('nenhum ainda'), 'e abril oferece criar'); c.close()

# 7. O que não dá para salvar.
def parte_erros(nav):
    por(TETOS); c, p = celular(nav); mudar(p)
    def erro(): return T(p, '.erro-texto') if p.query_selector('.tela .erro-texto') else ''
    pct(p, 'Moradia', '75'); ok('-5%' in linha(p, 'Resto') and 'R$ 0,00' in linha(p, 'Resto') and p.query_selector('.teto-pct .passa-texto'), f'passar de 100% fica vermelho na hora ({linha(p, "Resto")!r})'); salvar(p); ok(erro() == 'A soma passa de 100% em 5%. Diminua algum teto.', f'e não salva ({erro()!r})'); foto(p, 'erro', True)
    for v in ('', '0', '-3', 'abc', '101'): pct(p, 'Moradia', v); salvar(p); ok(erro() == 'Digite a porcentagem de Moradia, de 1 a 100.', f'{v!r}: pede de novo ({erro()!r})')
    folha(p, '[data-acao="novo-teto"]'); e = lambda: T(p, '.folha [data-folha="erro"]')
    p.click('.folha [data-acao="pronto"]'); ok(e() == 'Escolha pelo menos uma categoria.', e()); p.click('.folha [data-nome="Lazer"]'); ok(e() == '', 'o erro some ao mexer')
    for n, m in (('', 'Falta o nome.'), ('moradia', 'Já existe um teto com esse nome.'), ('Resto', 'Resto já é uma linha desta tela. Escolha outro nome.')): p.fill('.folha [data-folha="nome"]', n); p.click('.folha [data-acao="pronto"]'); ok(e() == m, f'{n!r}: {e()}')
    p.fill('.folha [data-folha="nome"]', 'Lazer <b>; 50% (nós) | "a"'); pronto(p); pct(p, 'Moradia', '35'); p.fill('.form .campo:nth-child(3) input', '3'); salvar(p); salvar_e_esperar(p); ok('Lazer <b>; 50% (nós) | "a"' in nomes(p), f'nome com sinais funciona ({nomes(p)})'); atualizar(p); no_mes(p, '2027-01', 'tetos'); ok('Lazer <b>; 50% (nós) | "a"' in nomes(p) and len(nomes(p)) == 5, f'e volta igual da planilha ({config()})')
    por('Moradia trinta'); atualizar(p); no_mes(p, '2027-01'); ok(leva(p).endswith('nenhum ainda'), 'linha que não dá para ler não quebra nada'); ir(p, 'tetos'); ok('Nenhum teto' in T(p, '#app'), 'nem a tela'); c.close()

# 8. O nome novo da categoria vai para os tetos.
def parte_renomear(nav):
    por(TETOS + ' | 2027-04: Lar 30 (Moradia, Compras)'); c, p = celular(nav)
    def nome(de, para): ir(p, 'categorias'); p.click(f'[data-acao="categoria"][data-nome="{de}"]'); p.wait_for_timeout(300); p.fill('[data-folha="nome"]', para); p.click('[data-acao="renomear"]'); p.wait_for_timeout(400)
    nome('Moradia', 'Casa'); no_mes(p, '2027-01', 'tetos'); ok('R$ 2.130,00' in teto(p, 'Casa'), f'na hora ({nomes(p)})'); salvar_e_esperar(p); nome('Mercado', 'Feira'); salvar_e_esperar(p); nome('Lazer', 'Passeios'); salvar_e_esperar(p)
    ok(config() == ['2027-01: Casa 35; Transporte 10; Comida VR (Feira, Alimentação) | 2027-04: Lar 30 (Casa, Compras)'], f'na planilha, em todos os meses ({config()})'); ok('Feira' in config('categorias previstas pela média')[0], 'junto com a lista da média'); c.close()

# 9. Os dois mexendo ao mesmo tempo, e sem internet.
def parte_juntos(nav):
    por(TETOS); c1, a = celular(nav); c2, b = celular(nav, 'Geovana'); mudar(a); mudar(b); pct(b, 'Transporte', '12'); salvar(b); salvar_e_esperar(b); pct(a, 'Moradia', '30'); salvar(a); salvar_e_esperar(a); a.wait_for_timeout(600)
    ok(config() == [TETOS.replace('Transporte 10', 'Transporte 12')], f'a segunda não apaga a primeira ({config()})'); ok('não entrou' in recado(a), f'e o celular avisa ({recado(a)!r})'); ok(teto(a, 'Moradia').startswith('Moradia 35%') and teto(a, 'Transporte').startswith('Transporte 12%'), 'mostrando como ficou')
    c1.set_offline(True); mudar(a); pct(a, 'Moradia', '30'); salvar(a); ok(teto(a, 'Moradia').startswith('Moradia 30%'), 'sem internet, muda na tela'); c1.set_offline(False); a.evaluate("dispatchEvent(new Event('online'))"); a.wait_for_timeout(2500); atualizar(a)
    ok(config() == ['2027-01: Moradia 30; Transporte 12; Comida VR (Mercado, Alimentação)'], f'e vai para a planilha quando ela volta ({config()})'); c1.close(); c2.close()

# 10. Sair sem salvar larga o que foi digitado, e o que chega do outro celular não atrapalha quem digita.
def parte_rascunho(nav):
    por(TETOS); c, p = celular(nav); mudar(p); pct(p, 'Moradia', '30'); gravar(gasto('Cinema', '2027-01-06', 80, 'Lazer')); p.evaluate("dispatchEvent(new Event('online')); import('./js/app.js').then(a => a.app.dadosMudaram())"); p.wait_for_timeout(700)
    ok(p.input_value('input[aria-label="Moradia, em %"]') == '30', 'o que está sendo digitado fica'); p.click('[data-acao="voltar"]'); p.wait_for_timeout(500); ok(teto(p, 'Moradia').startswith('Moradia 35%') and config() == [TETOS], 'sair sem salvar não muda nada')
    p.click('[data-acao="mudar-tetos"]'); p.wait_for_timeout(500); ok(p.input_value('input[aria-label="Moradia, em %"]') == '35', 'e na volta começa do que vale'); p.click('.teto-nome'); p.wait_for_timeout(350); p.fill('.folha [data-folha="nome"]', 'Casa'); p.mouse.click(195, 20); p.wait_for_timeout(400); ok(linha(p, 'Moradia') != '', 'fechar a folha sem Pronto também não')
    p.reload(); p.wait_for_timeout(1500); ok(p.query_selector('[data-acao="salvar-tetos"]') is not None or p.query_selector('.resumo') is not None, 'recarregar a página na tela de mudar não quebra'); c.close()

# 11. Cabe na tela pequena, com valor grande e nome comprido, no claro e no escuro.
def parte_largura(nav):
    limpar(); semear(fator=100); nome = 'Cachorro, gato e passarinho'; gravar(ins('categorias', dict(nome=nome, tipo='despesa', ativa='sim')), gasto('Ração', '2027-01-10', 120000, nome)); por(f'2027-01: Moradia 35,25; Transporte 8,5; Bichos de estimação da casa inteira 10 ({nome.replace(",", "%2C")}, Farmácia, Compras); Comida VR (Mercado, Alimentação)')
    for larg, quem in ((320, 'Geovana'), (360, 'Eduardo'), (430, 'Eduardo')):
        c, p = celular(nav, quem, largura=larg, escuro=larg == 360)
        def cabe(tela):
            passa = p.evaluate("() => [...document.querySelectorAll('#app .cartao *, #app .form *, .folha *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || (e.matches('.chip, input') && e.scrollWidth > e.clientWidth + 1)).length")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not passa, f'{larg}: {tela} cabe ({passa})'); foto(p, f'largura-{larg}-{tela}', True)
        def dedo(sel): return p.evaluate("s => [...document.querySelectorAll(s)].every(e => e.getBoundingClientRect().height >= 40)", sel)
        no_mes(p, '2027-01'); cabe('inicio'); ok(dedo('.leva'), f'{larg}: a linha do Início tem altura de dedo'); ir(p, 'tetos'); [d.click() or p.wait_for_timeout(80) for d in p.query_selector_all('.teto > summary')]; cabe('tetos'); ok(dedo('.teto > summary, .teto .ma-item'), f'{larg}: tudo que se toca também')
        p.click('[data-acao="mudar-tetos"]'); p.wait_for_timeout(500); cabe('mudar'); ok(dedo('.teto-nome, .teto-pct input'), f'{larg}: na tela de mudar também'); p.click('[data-acao="novo-teto"]'); p.wait_for_timeout(400); cabe('novo'); c.close()

# 12. Sem travessão, sem palavra de programa, com a versão nova e com o arquivo novo guardado.
def parte_textos(nav):
    por(TETOS); c, p = celular(nav); vistos = {}
    for m in ('2026-10', '2026-12', '2027-01', '2027-02'):
        no_mes(p, m); vistos['inicio' + m] = T(p, '#app'); no_mes(p, m, 'tetos'); [d.click() or p.wait_for_timeout(60) for d in p.query_selector_all('.teto:not([open]) > summary')]; vistos['tetos' + m] = T(p, '#app')
    mudar(p); vistos['mudar'] = T(p, '#app'); p.click('[data-acao="novo-teto"]'); p.wait_for_timeout(350); vistos['novo'] = T(p, '.folha'); p.mouse.click(195, 20); p.wait_for_timeout(300)
    for tela in ('mais', 'configuracoes', 'contas', 'problemas'): ir(p, tela); vistos[tela] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null|object', t)]; ok(not ruins, f'nenhum travessão nem palavra de programa ({ruins})'); ok(not any('2027-01: Moradia' in t for t in vistos.values()), 'a linha da planilha não aparece crua em tela nenhuma')
    raiz = os.path.join(AQUI, '..'); v = [re.search(r"VERSAO = '([^']+)'", open(os.path.join(raiz, f), encoding='utf-8').read()).group(1) for f in ('js/config.js', 'sw.js')]; ok(v[0] == v[1] and v[0] in vistos['mais'], 'a versão é a mesma no app e no sw.js, e aparece em Mais')
    sw = open(os.path.join(raiz, 'sw.js'), encoding='utf-8').read(); app = open(os.path.join(raiz, 'js/app.js'), encoding='utf-8').read(); telas = [f for f in re.findall(r"'\./(telas/[^']+)'", app) if f"'js/{f}'" not in sw]; ok(not telas, f'todas as telas ficam guardadas para abrir sem internet ({telas})'); c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for parte in PARTES:
        limpar(); semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            ok(False, f'{parte} parou no meio: {str(e)[:600]} (linha {e.__traceback__.tb_next.tb_lineno if e.__traceback__.tb_next else "?"})')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
