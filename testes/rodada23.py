# Conferência do pacote 18 (29/12): ligar e desligar a previsão pela média em qualquer categoria
# de gasto, trocar o nome de uma ligada e escolher o que fica fora da média. Dados inventados.
# Usa a semente e as ajudas do rodada22.py. Precisa do servidor local vazio, no dia 29/12:
#   VAZIO=1 AGORA=2026-12-29T09:00:00 PORTA=8799 node testes/servidor-local.js
# PARTE=ligar,desligar,renomear,fora,sem,juntos,largura,textos roda só essas partes.
import os, re, sys
sys.argv = sys.argv[:1] + [sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada23']
AQUI = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(AQUI, 'rodada22.py'), encoding='utf-8').read().split('with sync_playwright() as pw:')[0])
PARTES = os.environ.get('PARTE', 'ligar,desligar,renomear,fora,sem,juntos,largura,textos').split(',')
LISTA, FORA = 'categorias previstas pela média', 'nomes que ficam fora da média'
PADRAO = 'Mercado; Alimentação; Transporte; Farmácia'

def config(chave): return [l['valor'] for l in abas()['configuracoes'] if l['chave'] == chave]
def por(chave, valor):
    l = [x for x in abas()['configuracoes'] if x['chave'] == chave]
    d = dict(chave=chave, valor=valor, explicacao='')
    gravar({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': chave, 'dados': d, 'fp': l[0]['_fp']} if l else dict(ins('configuracoes', d), chave=chave))
def sobra(p, m): no_mes(p, m); return cent(T(p, '.resumo .numero'))
def media(p): return T(p, '[aria-label="Previsto pela média"]') if p.query_selector('[aria-label="Previsto pela média"]') else ''
def convite(p): return T(p, '[aria-label="Previsão pela média"]') if p.query_selector('[aria-label="Previsão pela média"]') else ''

# Uma categoria nova: 270 em novembro; em dezembro 180, e mais uma parcela de 120 em janeiro.
def bicho():
    def g(n, d, v, conta=CE, **o): return gasto(n, d, v, 'Cachorro', conta, **o)
    gravar(ins('categorias', dict(nome='Cachorro', tipo='despesa', ativa='sim')), g('Banho', '2026-11-11', 80, CG), g('Ração', '2026-11-20', 190),
           g('Banho', '2026-12-12', 60, CG), g('Ração', '2026-12-10', 120, CARTAO, fatura='2027-01', parcela='1/2', compra='CRACAO'), g('Ração', '2027-01-10', 120, CARTAO, fatura='2027-02', parcela='2/2', compra='CRACAO'))

# 1. Ligar: o botão, o recado, a linha na planilha, o mês, o saldo e o outro celular.
def parte_ligar(nav):
    bicho(); c, p = celular(nav); antes = {m: sobra(p, m) for m in ('2026-12', '2027-01', '2027-02')}
    no_mes(p, '2027-01'); ok(categoria(p, 'Cachorro') == 'Cachorro\nR$ 120,00', f'desligada, janeiro só tem a parcela ({categoria(p, "Cachorro")!r})')
    p.click('.cat-bloco[data-nome="Cachorro"]'); p.wait_for_timeout(500); foto(p, 'desligada', True)
    ok(convite(p) == 'Previsão pela média\nDesligada: os próximos meses só contam o que já está lançado.\nLigar', f'a tela da categoria oferece ligar ({convite(p)!r})'); ok(not media(p), 'e ainda não promete média')
    p.click('[data-acao="media-ligar"]'); p.wait_for_timeout(400); ok('Previsão ligada' in recado(p), f'o recado diz que ligou ({recado(p)!r})'); t = media(p); foto(p, 'ligada', True)
    ok(t.startswith('Previsto pela média\nR$ 150,00 ainda a gastar em janeiro\nR$ 120,00 já lançados\nmédia R$ 270,00\nPor enquanto, a média é o gasto de novembro, o único mês completo.'), f'na hora, com a parcela descontada ({t!r})')
    ok('Fora da média' not in t and not convite(p) and t.endswith('Desligar a previsão'), 'sem falar do que não existe, e com o botão de desligar')
    salvar_e_esperar(p); ok(config(LISTA) == [PADRAO + '; Cachorro'], f'uma linha nas configurações ({config(LISTA)})'); ok(config(FORA) in ([], ['seguro']), 'sem mexer na outra lista')
    no_mes(p, '2027-01'); ok(categoria(p, 'Cachorro') == 'Cachorro\nR$ 270,00\nR$ 150,00 previsto pela média', f'o mês passa a ter a média ({categoria(p, "Cachorro")!r})')
    for nome, m in (('Mercado', '1.000,00'), ('Transporte', '1.240,00')): ok(f'R$ {m}' in categoria(p, nome), f'{nome} continua igual')
    depois = {m: sobra(p, m) for m in antes}; ok([antes[m] - depois[m] for m in antes] == [9000, 24000, 51000], f'o saldo previsto desce o que falta em cada mês, somando ({antes}, {depois})')
    no_mes(p, '2027-01', 'mes'); ok(soma_fecha(p), 'o mês em detalhe fecha'); t = abrir(p, 'Gastos pela média'); ok('Cachorro' in t and '150,00' in t, f'e mostra a categoria nova ({t!r})')
    ir(p, 'contas'); ok('Mercado, Alimentação, Transporte, Farmácia e Cachorro, previstos pela média' in T(p, '[aria-label="Contas"]').replace('\n', ' '), 'Contas explica com ela'); c.close()
    c, p = celular(nav, 'Geovana'); no_mes(p, '2027-01'); ok('previsto pela média' in categoria(p, 'Cachorro'), 'o outro celular vê igual'); c.close()

# 2. Desligar, e desligar todas.
def parte_desligar(nav):
    bicho(); por(LISTA, 'Cachorro; Mercado'); c, p = celular(nav); no_mes(p, '2027-01')
    ok([bool(re.search('pela média', categoria(p, n))) for n in ('Cachorro', 'Mercado', 'Transporte')] == [True, True, False], 'vale o que está na planilha'); com = sobra(p, '2027-01')
    ir(p, 'categoria/Cachorro'); p.click('[data-acao="media-desligar"]'); p.wait_for_timeout(400); ok('Previsão desligada' in recado(p) and convite(p) and not media(p), 'um toque desliga e volta o convite')
    salvar_e_esperar(p); ok(config(LISTA) == ['Mercado'], f'a outra continua ({config(LISTA)})'); no_mes(p, '2027-01'); ok(categoria(p, 'Cachorro') == 'Cachorro\nR$ 120,00' and sobra(p, '2027-01') > com, 'o mês volta a ter só a parcela')
    ir(p, 'categoria/Mercado'); p.click('[data-acao="media-desligar"]'); salvar_e_esperar(p); ok(config(LISTA) == ['nenhuma'], f'sem nenhuma, a planilha diz isso ({config(LISTA)})')
    atualizar(p); no_mes(p, '2027-01'); ok('pela média' not in T(p, '#app'), 'e nada é previsto pela média'); ir(p, 'categoria/Mercado'); p.click('[data-acao="media-ligar"]'); salvar_e_esperar(p); ok(config(LISTA) == ['Mercado'], 'ligar de novo tira o "nenhuma"'); c.close()

# 3. O nome novo da categoria vai junto.
def parte_renomear(nav):
    bicho(); por(LISTA, 'Mercado; Cachorro'); c, p = celular(nav)
    def nome(de, para):
        ir(p, 'categorias'); p.click(f'[data-acao="categoria"][data-nome="{de}"]'); p.wait_for_timeout(300); p.fill('[data-folha="nome"]', para); p.click('[data-acao="renomear"]'); p.wait_for_timeout(400)
    nome('Cachorro', 'Pet'); no_mes(p, '2027-01'); ok('previsto pela média' in categoria(p, 'Pet') and not categoria(p, 'Cachorro'), f'a previsão vai com o nome novo ({categoria(p, "Pet")!r})')
    salvar_e_esperar(p); ok(config(LISTA) == ['Mercado; Pet'], f'e a planilha também ({config(LISTA)})'); ok(all(l['categoria'] == 'Pet' for l in lancs('Ração')), 'os lançamentos trocaram de nome')
    atualizar(p); no_mes(p, '2027-01'); ok('previsto pela média' in categoria(p, 'Pet'), 'continua depois de atualizar')
    nome('Lazer', 'Passeios'); salvar_e_esperar(p); ok(config(LISTA) == ['Mercado; Pet'], 'a categoria sem previsão não mexe na lista')
    limpar(); semear(); atualizar(p); nome('Mercado', 'Compras do mês'); salvar_e_esperar(p); ok(config(LISTA) == ['Compras do mês; Alimentação; Transporte; Farmácia'], f'as que já vinham ligadas também ({config(LISTA)})')
    no_mes(p, '2027-01'); ok('previsto pela média' in categoria(p, 'Compras do mês'), 'com a previsão'); c.close()

# 4. O que fica fora da média: um seguro só, com o outro e a recorrência no lugar certo.
def parte_fora(nav):
    gravar(gasto('Seguro da moto', '2026-11-25', 60, 'Transporte'), gasto('Seguro', '2027-01-20', 258, 'Transporte'))
    c, p = celular(nav); no_mes(p, '2027-01', 'categoria/Transporte'); t = media(p); ok('R$ 340,00 ainda a gastar em janeiro' in t and 'Fora da média: seguro e recorrências.' in t, f'sem mexer em nada, todo seguro fica fora ({t!r})')
    gravar(*[{'aba': 'lancamentos', 'tipo': 'alterar', 'chave': l['codigo'], 'fp': l['_fp'], 'dados': dict({k: v for k, v in l.items() if k[0] != '_'}, nome='Seguro do carro')} for l in lancs('Seguro')]); por(FORA, 'Seguro do carro')
    atualizar(p); no_mes(p, '2027-01', 'categoria/Transporte'); t = media(p); foto(p, 'fora', True)
    ok('R$ 400,00 ainda a gastar em janeiro' in t and 'Fora da média: Seguro do carro e recorrências.' in t, f'com o nome na planilha, só ele fica fora ({t!r})')
    ok(cent(T(p, '.resumo .numero')) == 155800, 'o total soma a média, a parcela do seguro e o IPVA'); ok(config(LISTA) in ([], [PADRAO]), 'sem mexer na outra lista')
    no_mes(p, '2026-12', 'categoria/Transporte'); ok('Fora da média: Seguro do carro.' in media(p), f'cada mês diz o que tem nele ({media(p)!r})'); c.close()

# 5. Onde o convite não aparece, e a ligada que ainda não tem mês completo.
def parte_sem(nav):
    gravar(ins('categorias', dict(nome='Cachorro', tipo='despesa', ativa='sim')), gasto('Ração', '2026-12-10', 120, 'Cachorro'), ins('categorias', dict(nome='Antiga', tipo='despesa', ativa='não')), gasto('Coisa', '2026-12-10', 10, 'Antiga'))
    c, p = celular(nav); no_mes(p, '2026-11', 'categoria/Cachorro'); ok(not convite(p) and not media(p), 'mês que passou não oferece nada')
    no_mes(p, '2027-01', 'categoria/Salário'); ok(not convite(p), 'receita também não'); no_mes(p, '2027-01', 'categoria/Antiga'); ok(not convite(p) and not media(p), 'nem a arquivada')
    no_mes(p, '2027-01', 'categoria/Cachorro'); p.click('[data-acao="media-ligar"]'); p.wait_for_timeout(400)
    ok(media(p) == 'Previsto pela média\nA previsão aparece quando terminar o primeiro mês com gasto aqui.\nDesligar a previsão', f'sem mês completo, diz quando começa ({media(p)!r})'); foto(p, 'sem-mes-completo', True)
    salvar_e_esperar(p); antes = sobra(p, '2027-01'); hora('2027-01-02T09:00:00'); c.close(); c, p = celular(nav, quando='2027-01-02T15:00:00Z'); no_mes(p, '2027-01'); ok(categoria(p, 'Cachorro') == 'Cachorro\nR$ 120,00\nprevisto pela média', f'virou o mês, começa sozinha ({categoria(p, "Cachorro")!r})'); c.close(); hora('2026-12-29T09:00:00')

# 6. Os dois mexendo ao mesmo tempo, e sem internet.
def parte_juntos(nav):
    bicho(); c1, a = celular(nav); c2, b = celular(nav, 'Geovana'); [no_mes(x, '2027-01', 'categoria/' + n) for x, n in ((a, 'Cachorro'), (b, 'Lazer'))]
    b.click('[data-acao="media-ligar"]'); salvar_e_esperar(b); a.click('[data-acao="media-ligar"]'); salvar_e_esperar(a); a.wait_for_timeout(600)
    v = config(LISTA); ok(v == [PADRAO + '; Lazer'], f'a segunda não apaga a primeira, nem dobra a linha ({v})'); ok('não entrou' in recado(a), f'e o celular avisa ({recado(a)!r})'); ok(convite(a), 'mostrando como ficou')
    a.click('[data-acao="media-ligar"]'); salvar_e_esperar(a); ok(config(LISTA) == [PADRAO + '; Lazer; Cachorro'], f'no segundo toque entra ({config(LISTA)})')
    c1.set_offline(True); a.click('[data-acao="media-desligar"]'); a.wait_for_timeout(500); ok(convite(a), 'sem internet, muda na tela'); c1.set_offline(False); a.evaluate("dispatchEvent(new Event('online'))"); a.wait_for_timeout(2500); atualizar(a)
    ok(config(LISTA) == [PADRAO + '; Lazer'], f'e vai para a planilha quando ela volta ({config(LISTA)})'); c1.close(); c2.close()

# 7. Cabe na tela pequena, com valor grande e nome comprido.
def parte_largura(nav):
    limpar(); semear(fator=100); nome = 'Cachorro, gato e passarinho'
    gravar(ins('categorias', dict(nome=nome, tipo='despesa', ativa='sim')), gasto('Ração', '2026-11-20', 19000, nome), gasto('Ração', '2027-01-10', 12000, nome)); por(FORA, 'Seguro; Seguro da moto de entrega; Outro nome bem comprido')
    for larg, quem in ((320, 'Geovana'), (360, 'Eduardo'), (430, 'Eduardo')):
        c, p = celular(nav, quem, largura=larg, escuro=larg == 360)
        def cabe(tela):
            passa = p.evaluate("() => [...document.querySelectorAll('#app .cartao *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 || (e.matches('.pilula, .botao-borda') && e.scrollWidth > e.clientWidth + 1)).length")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not passa, f'{larg}: {tela} cabe ({passa})'); foto(p, f'largura-{larg}-{tela}', True)
        def dedo(acao): return p.evaluate("a => document.querySelector(`[data-acao=\"${a}\"]`).getBoundingClientRect().height", acao) >= 44
        no_mes(p, '2027-01', 'categoria/' + nome); cabe('desligada'); ok(dedo('media-ligar'), f'{larg}: Ligar tem altura de dedo'); p.click('[data-acao="media-ligar"]'); salvar_e_esperar(p); cabe('ligada'); ok(dedo('media-desligar'), f'{larg}: Desligar também')
        no_mes(p, '2027-01', 'categoria/Transporte'); cabe('transporte'); no_mes(p, '2027-01', 'categoria/' + nome); p.click('[data-acao="media-desligar"]'); salvar_e_esperar(p); c.close()

# 8. Sem travessão, sem palavra de programa e com a versão nova.
def parte_textos(nav):
    bicho(); por(LISTA, 'Mercado; Transporte; Cachorro'); c, p = celular(nav); vistos = {}
    for quem in ('casal', 'eu'):
        no_mes(p, '2027-01'); p.click(f'[data-acao="visao"][data-valor="{quem}"]'); p.wait_for_timeout(300)
        for m in ('2026-12', '2027-01'):
            for n in ('Cachorro', 'Transporte', 'Lazer', 'Farmácia'): no_mes(p, m, 'categoria/' + n); vistos[quem + m + n] = T(p, '#app')
        for tela in ('contas', 'mais', 'configuracoes', 'linha-do-tempo'): ir(p, tela); vistos[quem + tela] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null|object', t)]; ok(not ruins, f'nenhum travessão nem palavra de programa ({ruins})')
    raiz = os.path.join(AQUI, '..'); v = [re.search(r"VERSAO = '([^']+)'", open(os.path.join(raiz, f), encoding='utf-8').read()).group(1) for f in ('js/config.js', 'sw.js')]; ok(v[0] == v[1] and v[0] in vistos['casalmais'], 'a versão é a mesma no app e no sw.js, e aparece em Mais'); c.close()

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
