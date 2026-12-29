# Conferência do pacote 17 (29/12): as médias de Alimentação, Transporte e Farmácia, o mês
# que não vem, o mês em detalhe, o período do Mês a mês e o VR que acumula. Dados inventados. Precisa do
# servidor local vazio, no dia 29/12:
#   VAZIO=1 AGORA=2026-12-29T09:00:00 PORTA=8799 node testes/servidor-local.js
# PARTE=medias,transporte,salario,conta,detalhe,eu,vr,periodo,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8799')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada22'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'medias,transporte,salario,conta,detalhe,eu,vr,periodo,largura,textos').split(',')
resultados, erros = [], []

def pedir(corpo):
    corpo = dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo)
    req = urllib.request.Request(RAIZ + '/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def abas():
    return {k: v['linhas'] for k, v in pedir({'acao': 'ler', 'grupos': {}})['abas'].items()}

def lancs(nome):
    return sorted([l for l in abas()['lancamentos'] if l['nome'] == nome], key=lambda l: l['data'])

def recs(nome):
    return [r for r in abas()['recorrencias'] if r['nome'] == nome]

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

CE, CG, VR, CARTAO = 'Conta Eduardo', 'Conta Geovana', 'VR Geovana', 'Cartão Eduardo'
conta_de = {'n': 0}

def cod(prefixo):
    conta_de['n'] += 1
    return prefixo + 'TESTE' + str(conta_de['n']).zfill(3)

def linha_lanc(**o):
    l = dict(codigo=cod('L'), tipo='despesa', destino='', fatura='', deQuem='Casal', situacao='efetivado', parcela='', compra='', recorrencia='', obs='', categoria='')
    l.update(o)
    if l['tipo'] in ('despesa', 'receita'):
        e = round(l['valor'] * {'Casal': .5, 'Eduardo': 1, 'Geovana': 0}[l['deQuem']], 2)
        l.setdefault('parteE', e); l.setdefault('parteG', round(l['valor'] - e, 2))
    else:
        l['parteE'] = l['parteG'] = l['deQuem'] = ''
    return l

def ins(aba, d):
    return {'aba': aba, 'tipo': 'inserir', 'chave': d.get('codigo') or d.get('nome'), 'dados': d, 'grupo': 'semente'}

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, quando='2026-12-29T15:00:00Z'):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR',
                          timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time(quando)
    p = ctx.new_page()
    p.set_default_timeout(6000)
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' and 'ERR_INTERNET_DISCONNECTED' not in m.text else None)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(900)
    if p.query_selector('.boas-vindas'):
        p.click('[data-acao="comecar"]'); p.wait_for_timeout(400)
    return ctx, p

def ir(p, rota):
    p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(450)

def T(p, sel):
    return re.sub(r'\s*\n\s*', '\n', p.inner_text(sel)).replace('\xa0', ' ')

def foto(p, nome, inteira=False):
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)

def cent(txt):
    m = re.search(r'(-?)R\$\s*([\d.]+),(\d\d)', txt)
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def gravar(*ops):
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [dict(o, grupo='teste') for o in ops]})
    assert r['ok'] and not r['conflitos'], r['conflitos']

def gasto(nome, data, valor, categoria, conta=CE, **o): return ins('lancamentos', linha_lanc(nome=nome, data=data, valor=valor, categoria=categoria, conta=conta, **o))

def regra(nome, dia, valor, categoria, conta=CE, **o):
    r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria=categoria, valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio=dia, fim='', valorE='fixo', anterior='', lancadaAte='', automatica='não', obs='')
    r.update(o)
    if r['deQuem'] != 'Casal': r['pctE'] = ''
    return r

# Novembro completo: Mercado 1.000 (800 no VR), Alimentação 500, Transporte 340, Farmácia 90
# e, também em Transporte, um seguro de 258, que não entra na média. O salário dele varia: 5.000 e 6.200.
def semear(fator=1):
    f = fator
    ops = [{'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'} for l in abas()['configuracoes'] if l['chave'] == 'data do ponto de partida']
    tem = [c['nome'] for c in abas()['categorias']]
    ops += [ins('categorias', dict(nome=n, tipo='despesa', ativa='sim')) for n in ('Mercado', 'Farmácia', 'Transporte', 'Alimentação') if n not in tem]
    ops += [ins('contas', dict(nome=n, tipo=t, dono=d, saldoInicial=s * f, dataSaldo='2026-11-01', ativa='sim')) for n, t, d, s in ((CE, 'conta corrente', 'Eduardo', 6000), (CG, 'conta corrente', 'Geovana', 4000), (VR, 'VR', 'Geovana', 0))]
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    sal, dela, vr = regra('Salário', '2026-11-05', 6000 * f, 'Salário', tipo='receita', deQuem='Eduardo', valorE='estimado'), regra('Salário', '2026-11-05', 5000 * f, 'Salário', CG, tipo='receita', deQuem='Geovana'), regra('VR', '2026-11-02', 900 * f, 'VR', VR, tipo='receita', deQuem='Geovana', automatica='sim')
    aluguel, luz, cinema = regra('Aluguel', '2026-11-10', 2000 * f, 'Moradia'), regra('Luz', '2026-11-15', 110 * f, 'Moradia', valorE='estimado'), regra('IPVA', '2027-01-20', 900 * f, 'Transporte', frequencia='anual')
    ops += [ins('recorrencias', r) for r in (sal, dela, vr, aluguel, luz, cinema)]
    for r, nov, dez in ((sal, 5000, 6200), (dela, 5000, 5000), (vr, 900, 900), (aluguel, 2000, 2000), (luz, 120, 140)):
        ops += [gasto(r['nome'], f'2026-{m}-{r["inicio"][8:]}', v * f, r['categoria'], r['conta'], tipo=r['tipo'], deQuem=r['deQuem'], recorrencia=r['codigo']) for m, v in (('11', nov), ('12', dez))]
    ops += [gasto('Supermercado', '2026-11-06', 800 * f, 'Mercado', VR), gasto('Feira', '2026-11-21', 200 * f, 'Mercado'), gasto('Restaurante', '2026-11-13', 500 * f, 'Alimentação'),
            gasto('Combustível', '2026-11-07', 160 * f, 'Transporte'), gasto('Combustível', '2026-11-21', 180 * f, 'Transporte', CG), gasto('Seguro', '2026-11-20', 258 * f, 'Transporte'), gasto('Remédio', '2026-11-19', 90 * f, 'Farmácia', CG),
            gasto('Feira', '2026-12-05', 300 * f, 'Mercado'), gasto('Combustível', '2026-12-06', 100 * f, 'Transporte'), gasto('Uber', '2026-12-08', 30 * f, 'Transporte')]
    ops += [gasto('Sofá', d, 250 * f, 'Compras', CARTAO, fatura=m, parcela=f'{k + 1}/5', compra='CSOFA') for k, (d, m) in enumerate((('2026-12-12', '2027-01'), ('2027-01-12', '2027-02'), ('2027-02-12', '2027-03'), ('2027-03-12', '2027-04'), ('2027-04-12', '2027-05')))]
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def salvar_e_esperar(p): p.wait_for_timeout(1700)
def atualizar(p): ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1500)
def limpar(): urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST'))
def limpo(s): return re.sub(r'\s*\n\s*', '\n', s).replace('\xa0', ' ')
def recado(p): return T(p, '.recado') if p.query_selector('.recado') else ''
def no_mes(p, m, rota='inicio'): ir(p, 'inicio'); p.evaluate("m => import('./js/app.js').then(a => { a.app.mes = m; a.app.render(false); })", m); p.wait_for_timeout(300); (ir(p, rota) if rota != 'inicio' else None)
def categoria(p, nome):
    e = p.query_selector(f'.cat-bloco[data-nome="{nome}"]')
    return limpo(e.inner_text()) if e else ''

# O mês em detalhe como está na tela: { parte: centavos }, com o sinal dela.
def partes(p): return {limpo(s.query_selector('span').inner_text()): soltos(s.query_selector('.num').inner_text()) for s in p.query_selector_all('.ma-parte > summary')}
def soltos(t):
    m = re.search(r'([+\u2212-]?)\s*([\d.]+),(\d\d)', t.replace('\xa0', ' '))
    return (-1 if m.group(1) in ('\u2212', '-') else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))
def comeca(p): return soltos(p.query_selector_all('[aria-label="A soma do mês"] > div > .ma-linha .num')[0].inner_text().replace('R$', ''))
def fecha(p): return cent(T(p, '.resumo .numero'))
def abrir(p, parte): p.click(f'.ma-parte[data-parte$="{parte}"] > summary'); p.wait_for_timeout(200); return limpo(p.inner_text(f'.ma-parte[data-parte$="{parte}"] .ma-itens'))
def lista_meses(p): return {b.get_attribute('data-mes'): cent(b.inner_text()) for b in p.query_selector_all('.lin-mes')}
def soma_fecha(p): return abs(comeca(p) + sum(partes(p).values()) - fecha(p)) <= 1

# 1. As médias novas nos gastos do mês, na tela da categoria e em Contas.
def parte_medias(nav):
    c, p = celular(nav); no_mes(p, '2027-01'); foto(p, 'inicio-janeiro', True)
    ok([categoria(p, n) for n in ('Mercado', 'Alimentação', 'Farmácia')] == ['Mercado\nR$ 1.000,00\nprevisto pela média', 'Alimentação\nR$ 500,00\nprevisto pela média', 'Farmácia\nR$ 90,00\nprevisto pela média'], 'janeiro: as três categorias pela média')
    p.click('.cat-bloco[data-nome="Alimentação"]'); p.wait_for_timeout(500); t = T(p, '[aria-label="Previsto pela média"]')
    ok(t.startswith('Previsto pela média\nPor enquanto, a média é o gasto de novembro'), f'Alimentação diz de onde vem ({t!r})')
    ir(p, 'contas'); t = T(p, '[aria-label="Contas"]').replace('\n', ' ')
    # Dezembro: Mercado 700 (140 fora do VR), Alimentação 500, Transporte 210 e Farmácia 90.
    ok('R$ 940,00 de Mercado, Alimentação, Transporte e Farmácia, previstos pela média' in t, f'Contas explica com os quatro ({t[-260:]!r})'); foto(p, 'contas')
    ir(p, 'linha-do-tempo'); p.click('.como-ler summary'); ok('já conta Mercado, Alimentação, Transporte e Farmácia previstos pela média, menos o que costuma ser pago com VR' in T(p, '.como-ler'), 'e o Mês a mês também'); c.close()

# 2. Transporte pela média, sem o seguro e sem a recorrência (o IPVA).
def parte_transporte(nav):
    c, p = celular(nav); t = categoria(p, 'Transporte'); ok(t == 'Transporte\nR$ 340,00\nR$ 210,00 previsto pela média', f'dezembro: 130 gastos e o que falta para a média ({t!r})')
    p.click('.cat-bloco[data-nome="Transporte"]'); p.wait_for_timeout(500); t = T(p, '[aria-label="Previsto pela média"]'); foto(p, 'transporte-dezembro', True)
    ok(t.startswith('Previsto pela média\nR$ 210,00 ainda a gastar em dezembro\nR$ 130,00 já gastos\nmédia R$ 340,00'), f'a tela da categoria conta o combustível e o Uber ({t!r})')
    ok('O seguro e as recorrências ficam fora da média.' in t, 'e diz o que fica fora')
    ok(cent(T(p, '.resumo .numero')) == 34000, 'e o total do alto é o da categoria inteira')
    ok('três meses completos' not in T(p, '.tela'), 'sem prometer outra média para depois')
    no_mes(p, '2027-01'); ok(categoria(p, 'Transporte') == 'Transporte\nR$ 1.240,00\nR$ 340,00 previsto pela média', f'janeiro: com o IPVA ({categoria(p, "Transporte")!r})')
    p.click('.cat-bloco[data-nome="Transporte"]'); p.wait_for_timeout(500); t = T(p, '[aria-label="Previsto pela média"]'); ok('R$ 340,00 ainda a gastar em janeiro\nPor enquanto' in t, f'sem nada lançado, o valor e de onde ele vem ({t!r})')
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [gasto('Posto da esquina', '2026-12-28', 260, 'Transporte'), gasto('Seguro do carro', '2026-12-28', 400, 'Transporte')]}); assert r['ok']
    atualizar(p); no_mes(p, '2026-12'); ok(categoria(p, 'Transporte') == 'Transporte\nR$ 790,00\nR$ 50,00 acima da média', f'passou da média, sem contar o seguro ({categoria(p, "Transporte")!r})'); c.close()

# 3. O salário que não vem em janeiro.
def parte_salario(nav):
    c, p = celular(nav); no_mes(p, '2027-01', 'mes'); antes = partes(p); jan = fecha(p); ir(p, 'linha-do-tempo'); meses = lista_meses(p); no_mes(p, '2027-01')
    linha = lambda: next(limpo(e.inner_text()) for e in p.query_selector_all('[data-falta="Receber"] .falta') if CE in e.inner_text())
    ok('R$ 5.600,00' in linha(), f'antes, a média de 5.000 e 6.200 ({linha()!r})')
    abre = lambda: (next(e for e in p.query_selector_all('[data-falta="Receber"] .falta .meio') if CE in e.inner_text()).click(), p.wait_for_timeout(400))
    abre(); botoes = [limpo(b.inner_text()) for b in p.query_selector_all('.folha .opcao')]; ok(botoes[0] == 'Não vem este mês' and 'Mudar só este mês' in botoes, f'a folha tem a opção, em primeiro ({botoes})'); foto(p, 'folha-salario')
    p.click('.folha [data-acao="nao-vem"]'); p.wait_for_timeout(500); ok('Salário não vem em janeiro' in recado(p) and 'Desfazer' in recado(p), f'um toque, com Desfazer ({recado(p)!r})')
    ok('não vem este mês' in linha() and 'R$' not in linha(), f'o Início diz que não vem ({linha()!r})'); foto(p, 'salario-nao-vem')
    p.click('.recado [data-acao], .recado button'); p.wait_for_timeout(1800); ok('R$ 5.600,00' in linha() and not [l for l in lancs('Salário') if l['data'] > '2027'], 'Desfazer volta ao previsto, e a planilha fica como estava')
    abre(); p.click('.folha [data-acao="nao-vem"]'); salvar_e_esperar(p); l = [l for l in lancs('Salário') if l['data'] > '2027']
    ok(len(l) == 1 and (l[0]['data'], l[0]['valor'], l[0]['parteE'], l[0]['situacao'], l[0]['conta']) == ('2027-01-05', 0, 0, 'efetivado', CE), f'na planilha, uma linha em zero ({l})')
    ir(p, 'mes'); d = partes(p); ok(d['Salário'] == 500000 and d['Reserva'] == -100000 and fecha(p) == jan - 560000 + 112000, f'janeiro perde o salário e a reserva dele ({d})'); foto(p, 'mes-sem-salario', True)
    ir(p, 'linha-do-tempo'); novo = lista_meses(p); ok({m: meses[m] - novo[m] for m in novo} == {m: 0 if m < '2027' else 448000 for m in novo}, 'os outros meses só carregam a diferença de janeiro')
    no_mes(p, '2027-01', 'recorrencias'); ok('não vem este mês' in T(p, '.rec-mes') and 'R$ 0,00' not in T(p, '.rec-mes'), 'as recorrências do mês dizem o mesmo'); foto(p, 'recorrencias-janeiro', True)
    no_mes(p, '2027-01', 'lancamentos'); ok('não vem este mês' in T(p, '.lancamentos'), 'e a lista dos lançamentos')
    # Passado o dia 5, o zero não puxa a média: fevereiro continua com 5.600.
    ir(p, 'inicio'); hora('2027-01-08T09:00:00'); c.clock.set_fixed_time('2027-01-08T15:00:00Z'); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1200); no_mes(p, '2027-02')
    ok('R$ 5.600,00' in linha(), f'depois do dia 5, fevereiro continua igual ({linha()!r})')
    no_mes(p, '2027-01', 'recorrencias'); p.click('.falta .meio:has-text("não vem este mês")'); p.wait_for_timeout(400); ok('Desfazer a confirmação deste mês' in T(p, '.folha'), 'e dá para voltar atrás depois'); p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(300)
    ok('com R$ 5.600,00 em 05/01/2027' in T(p, '.folha'), f'com o valor previsto ({T(p, ".folha")!r})'); p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p); ok(not [l for l in lancs('Salário') if l['data'] > '2027'], 'a linha em zero sai da planilha'); c.close(); hora('2026-12-29T09:00:00')

# 4. A conta que não tem num mês, a anual e o mês que já foi mudado.
def parte_conta(nav):
    c, p = celular(nav); no_mes(p, '2027-01', 'recorrencias')
    def marca(nome):
        p.click(f'.falta .meio:has-text("{nome}")'); p.wait_for_timeout(400); t = [limpo(b.inner_text()) for b in p.query_selector_all('.folha .opcao')][0]; p.click('.folha [data-acao="nao-vem"]'); p.wait_for_timeout(500); r = recado(p); p.wait_for_timeout(1500); return t, r.split('\n')[0]
    ok(marca('Luz') == ('Não tem este mês', 'Luz fica sem cobrança em janeiro'), 'a conta de luz'); ok(marca('IPVA') == ('Não tem este ano', 'IPVA fica sem cobrança em 2027'), 'a anual fala do ano')
    ok([(l['valor'], l['data']) for n in ('Luz', 'IPVA') for l in lancs(n) if l['data'] > '2027'] == [(0, '2027-01-15'), (0, '2027-01-20')], 'as duas em zero na planilha')
    t = T(p, '.rec-mes'); ok('não tem este mês' in t and 'não tem este ano' in t, 'e a tela diz isso'); foto(p, 'contas-em-zero', True)
    no_mes(p, '2027-01', 'mes'); ok(partes(p)['Contas recorrentes'] == -200000, 'sobra o aluguel no mês'); no_mes(p, '2027-02', 'mes'); ok(partes(p)['Contas recorrentes'] == -213000, 'fevereiro continua com a luz de 130')
    # Num mês que alguém já mudou, e ficou previsto, a opção também aparece.
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [gasto('Aluguel', '2027-02-10', 2100, 'Moradia', situacao='previsto', recorrencia=recs('Aluguel')[0]['codigo'])]}); assert r['ok']
    atualizar(p); no_mes(p, '2027-02', 'recorrencias'); ok(marca('Aluguel') == ('Não tem este mês', 'Aluguel fica sem cobrança em fevereiro'), 'mês já mudado também aceita')
    l = [l for l in lancs('Aluguel') if l['data'] > '2027']; ok(len(l) == 1 and (l[0]['valor'], l[0]['parteE'], l[0]['parteG'], l[0]['situacao']) == (0, 0, 0, 'efetivado'), f'na mesma linha ({l})')
    p.click('.falta .meio:has-text("Aluguel")'); p.wait_for_timeout(400); ok('Não tem este mês' not in T(p, '.folha'), 'e, depois de marcado, a opção some'); c.close()

# 5. O mês em detalhe, do casal.
def parte_detalhe(nav):
    c, p = celular(nav); ir(p, 'linha-do-tempo'); meses = lista_meses(p); p.click('.lin-mes[data-mes="2027-01"]'); p.wait_for_timeout(600)
    ok(p.evaluate('location.hash') == '#/mes' and 'Janeiro' in T(p, '.mes-nav') and fecha(p) == meses['2027-01'], 'tocar em janeiro abre o mês em detalhe, com o mesmo saldo'); foto(p, 'mes-fechado', True)
    ok(partes(p) == {'Salário': 1060000, 'Contas recorrentes': -303000, 'Faturas de cartão': -25000, 'Gastos pela média': -113000, 'Reserva': -212000}, f'as partes ({partes(p)})')
    ok(comeca(p) == meses['2026-12'] and soma_fecha(p), 'começa onde dezembro acaba, e a soma fecha')
    ok(abrir(p, 'Gastos pela média') == 'Mercado\nmédia de R$ 1.000,00, com R$ 800,00 no VR\n200,00\nAlimentação\nmédia de R$ 500,00\n500,00\nTransporte\nmédia de R$ 340,00\n340,00\nFarmácia\nmédia de R$ 90,00\n90,00', 'os quatro da média, com o que vai no VR')
    ok(abrir(p, 'Faturas de cartão') == 'Cartão Eduardo\n10/01 · 1 lançamento\n250,00', 'a fatura, com o vencimento'); ok(abrir(p, 'Reserva') == 'Falta guardar\n20% do que o Eduardo recebe\n1.120,00\nFalta guardar\n20% do que a Geovana recebe\n1.000,00', 'a reserva de cada um')
    ok(abrir(p, 'Salário').count('05/01 · Conta') == 2, 'os dois salários'); foto(p, 'mes-aberto', True)
    ok(T(p, '[aria-label="VR"]') == 'VR\nfora do saldo, porque não paga conta nem fatura\nVeio de dezembro, no da Geovana\n340,00\nEntra\n900,00\nMercado, pela média\n\u2212 800,00\nDeve sobrar\nR$ 440,00', f'o VR à parte, com a sobra que passa ({T(p, "[aria-label=VR]")!r})')
    # Cada item abre o que ele é.
    p.click('.ma-item:has-text("Cartão Eduardo")'); p.wait_for_timeout(400); ok('Fatura de jan/2027' in T(p, '.folha') and 'Sofá' in T(p, '.folha'), 'a fatura abre os lançamentos dela'); p.click('.folha [data-acao="fechar-folha"], .fundo', force=True) if p.query_selector('.folha [data-acao="fechar-folha"]') else p.mouse.click(195, 30); p.wait_for_timeout(400)
    p.click('.ma-item:has-text("Transporte")'); p.wait_for_timeout(500); ok('Transporte' in T(p, 'h1'), 'Transporte abre a categoria'); p.click('[data-acao="voltar"]'); p.wait_for_timeout(500)
    ok(p.evaluate('location.hash') == '#/mes' and p.evaluate("[...document.querySelectorAll('.ma-parte')].filter(d => d.open).length") == 4, 'a volta encontra as partes abertas')
    p.click('.ma-parte[data-parte$="Salário"] .ma-item:has-text("Conta Eduardo")'); p.wait_for_timeout(400); ok('Não vem este mês' in T(p, '.folha'), 'o salário abre a folha dele'); p.click('.folha [data-acao="nao-vem"]'); p.wait_for_timeout(600)
    ok(partes(p)['Salário'] == 500000 and soma_fecha(p), 'e o mês muda ali mesmo'); p.wait_for_timeout(1200)
    # De um mês para o outro, até depois do fim do gráfico, e antes do começo.
    for _ in range(3): p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300)
    ok('Abril' in T(p, '.mes-nav') and fecha(p) == fecha_na_lista(p, '2027-04') and soma_fecha(p), 'as setas trocam de mês')
    for _ in range(4): p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300)
    ok('Agosto' in T(p, '.mes-nav') and soma_fecha(p) and 'Faturas de cartão' not in partes(p), 'depois do último gasto lançado, a conta segue')
    no_mes(p, '2026-11', 'mes'); t = T(p, '#app'); ok('Fechou com' in t and 'Deve' not in t and 'Gastos pela média' not in t and soma_fecha(p), 'novembro mostra o que aconteceu')
    ok('Entrou\n900,00\nGasto\n\u2212 800,00\nSobrou\nR$ 100,00' in T(p, '[aria-label="VR"]'), 'e o VR do mês que passou'); foto(p, 'mes-novembro', True)
    p.click('[data-acao="ver-no-inicio"]'); p.wait_for_timeout(500); ok(p.evaluate('location.hash') == '#/inicio' and 'Novembro' in T(p, '.mes-nav'), 'o botão leva ao Início do mês')
    no_mes(p, '2026-10', 'mes'); ok('O Mês a mês não tem outubro.' in T(p, '#app'), 'antes do começo, a tela diz que não tem')
    no_mes(p, '2026-12', 'mes'); ok(soma_fecha(p), f'dezembro, em andamento, fecha ({partes(p)})'); t = abrir(p, 'Gastos pela média') if p.query_selector('.ma-parte[data-parte$="Gastos pela média"]:not([open])') else T(p, '.ma-parte[data-parte$="Gastos pela média"] .ma-itens')
    ok('Mercado\nfaltam R$ 700,00 da média de R$ 1.000,00, com R$ 560,00 no VR\n140,00' in t, f'com o que falta da média ({t!r})'); foto(p, 'mes-dezembro', True); c.close()

def fecha_na_lista(p, m): ir(p, 'linha-do-tempo'); v = lista_meses(p)[m]; ir(p, 'mes'); return v

# 6. A visão Eu de cada um: as duas somam a do casal.
def parte_eu(nav):
    saldos = {}
    for quem in ('Eduardo', 'Geovana'):
        c, p = celular(nav, quem); p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300)
        for m in ('2026-11', '2026-12', '2027-01', '2027-03'):
            no_mes(p, m, 'mes'); ok(soma_fecha(p), f'{quem}, {m}: a soma fecha ({partes(p)})'); saldos[quem, m] = fecha(p)
        no_mes(p, '2027-01', 'mes'); [d.click() or p.wait_for_timeout(80) for d in p.query_selector_all('.ma-parte:not([open]) > summary')]; foto(p, f'eu-{quem.lower()}', True); t = T(p, '[aria-label="A soma do mês"]')
        if quem == 'Eduardo':
            ok('a sua parte da média de R$ 1.000,00' in t and 'sua parte de R$ 2.000,00' in t and '20% do que você recebe' in t and 'VR' not in partes(p) and not p.query_selector('[aria-label="VR"]'), f'Eduardo: a parte dele, e sem o VR dela ({t!r})')
        else:
            ok('Mercado\nsai do seu VR, e a parte do Eduardo volta para você\n+ 300,00' in t and p.query_selector('[aria-label="VR"]'), f'Geovana: o VR dela paga a parte dele ({t!r})')
        no_mes(p, '2026-12', 'mes'); [d.click() or p.wait_for_timeout(80) for d in p.query_selector_all('.ma-parte:not([open]) > summary')]; t = T(p, '[aria-label="A soma do mês"]'); ok(('O que a Geovana deve a você hoje' if quem == 'Eduardo' else 'O que você deve ao Eduardo hoje') in t, f'{quem}: a dívida de hoje, em dezembro ({t!r})'); c.close()
    c, p = celular(nav)
    for m in ('2026-11', '2026-12', '2027-01', '2027-03'):
        no_mes(p, m, 'mes'); ok(abs(saldos['Eduardo', m] + saldos['Geovana', m] - fecha(p)) <= 2, f'{m}: os dois somam o casal')
    c.close()

# 7. O VR da Geovana passa de um mês para o outro, e o do Eduardo zera.
def quadro_vr(p): return {limpo(l.query_selector('span').inner_text()): soltos(l.query_selector('.num').inner_text().replace('R$', '')) for l in p.query_selector_all('[aria-label="VR"] .ma-linha')}
def fecha_vr(p): v = list(quadro_vr(p).values()); return sum(v[:-1]) == v[-1]
def barra_vr(p, conta): return ' '.join(T(p, f'.vr-uso:has(.barra-vr[data-conta="{conta}"])').split())
def parte_vr(nav):
    dele = 'VR Eduardo'; r = regra('VR dele', '2026-12-02', 800, 'VR', dele, tipo='receita', deQuem='Eduardo', automatica='sim')
    gravar(ins('contas', dict(nome=dele, tipo='VR', dono='Eduardo', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')), ins('recorrencias', r), gasto('VR dele', '2026-12-02', 800, 'VR', dele, tipo='receita', deQuem='Eduardo', recorrencia=r['codigo']),
           gasto('Padaria', '2026-12-09', 500, 'Compras', dele, deQuem='Eduardo'), ins('lancamentos', linha_lanc(tipo='ajuste', nome='Ajuste', data='2026-12-03', valor=60, conta=VR)))
    c, p = celular(nav, 'Geovana')
    def dia(d): ir(p, 'inicio'); hora(d + 'T09:00:00'); c.clock.set_fixed_time(d + 'T15:00:00Z'); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(900)
    ok(barra_vr(p, VR).startswith(f'{VR} R$ 960,00 nada gasto ainda') and 'de novembro' not in T(p, '[aria-label="VR"]') and barra_vr(p, dele).startswith(f'{dele} R$ 300,00 gastou R$ 500,00 de R$ 800,00'), f"em dezembro, como era ({T(p, '[aria-label=VR]')!r})")
    no_mes(p, '2027-01', 'mes'); q = quadro_vr(p); ok(list(q)[:2] == ['Veio de dezembro, no da Geovana', 'Entra'] and q['Entra'] == 170000 and fecha_vr(p), f'no casal, a linha diz de quem é a sobra, e a do Eduardo não entra ({q})'); foto(p, 'vr-mes', True); casal = q
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300); no_mes(p, '2026-12', 'mes'); dez = quadro_vr(p); ok(dez['Ajuste do saldo'] == 6000 and 'Veio de novembro' not in dez and fecha_vr(p), f'dezembro conta o ajuste, e novembro não passa ({dez})')
    antes = dez['Deve sobrar']
    for m, nome in (('2027-01', 'dezembro'), ('2027-02', 'janeiro'), ('2027-03', 'fevereiro')):
        no_mes(p, m, 'mes'); q = quadro_vr(p); ok(q.get('Veio de ' + nome) == antes and fecha_vr(p), f'{m} começa com o que deve sobrar em {nome} ({q})'); antes = q['Deve sobrar']
    ok(casal['Veio de dezembro, no da Geovana'] == dez['Deve sobrar'], 'e o casal mostra a mesma sobra'); p.click('[data-acao="visao"][data-valor="casal"]'); p.wait_for_timeout(300)
    dia('2027-01-02'); ok(barra_vr(p, VR).startswith(f'{VR} R$ 1.860,00 nada gasto ainda, com R$ 960,00 de dezembro') and barra_vr(p, dele).startswith(f'{dele} R$ 800,00 nada gasto ainda') and 'com R$' not in barra_vr(p, dele), f"no dia do crédito, a dela soma e a dele zera ({T(p, '[aria-label=VR]')!r})")
    ir(p, 'contas'); ok('com R$ 960,00 de dezembro' in barra_vr(p, VR), 'Contas diz o mesmo'); no_mes(p, '2027-01', 'mes'); ok(quadro_vr(p)['Veio de dezembro, no da Geovana'] == 96000 and fecha_vr(p), 'e o mês em detalhe parte do que sobrou de verdade')
    no_mes(p, '2026-12', 'mes'); q = quadro_vr(p); ok(q['Sobrou'] == 96000 + 30000 and fecha_vr(p), f'dezembro, já fechado ({q})')
    gravar(gasto('Mercado', '2027-01-05', 260, 'Mercado', VR)); dia('2027-01-08'); ok(barra_vr(p, VR).startswith(f'{VR} R$ 1.600,00 gastou R$ 260,00 de R$ 1.860,00, com R$ 960,00 de dezembro') and T(p, '.vr-uso:has(.barra-vr[data-conta="VR Geovana"]) [role=img]') == '' and p.get_attribute(f'.barra-vr[data-conta="{VR}"]', 'aria-label') == '14% usado', f'o gasto come a barra inteira, com a sobra ({barra_vr(p, VR)!r})'); foto(p, 'vr-inicio', True)
    dia('2027-02-02'); ok('R$ 2.500,00 nada gasto ainda, com R$ 1.600,00 de janeiro' in barra_vr(p, VR), f'e em fevereiro passa de novo ({barra_vr(p, VR)!r})'); c.close(); hora('2026-12-29T09:00:00')
    # Tela estreita, com valor alto: o texto da sobra vai para a linha de baixo, sem partir.
    gravar(ins('lancamentos', linha_lanc(tipo='ajuste', nome='Ajuste', data='2026-12-04', valor=100000, conta=VR))); hora('2027-01-02T09:00:00'); c, p = celular(nav, largura=320, quando='2027-01-02T15:00:00Z')
    l = p.query_selector(f'.vr-uso:has(.barra-vr[data-conta="{VR}"]) .lbl'); ok('com R$ 100.960,00 de dezembro' in T(p, '[aria-label="VR"]') and l.evaluate('e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth') and p.evaluate('document.documentElement.scrollWidth') <= 320, 'em 320 de largura, cabe'); foto(p, 'vr-320', True); c.close(); hora('2026-12-29T09:00:00')

# 8. O período do Mês a mês.
def parte_periodo(nav):
    c, p = celular(nav); ir(p, 'linha-do-tempo'); tudo = lista_meses(p); cols = lambda: [e.get_attribute('data-mes') for e in p.query_selector_all('.lt-col')]; marcado = lambda: T(p, '.periodos [aria-pressed="true"]')
    toca = lambda v: (p.click(f'[data-acao="lt-periodo"][data-valor="{v}"]'), p.wait_for_timeout(350)); soma = lambda: T(p, '[aria-label="Período"] .lt-esg') if p.query_selector('[aria-label="Período"] .lt-esg') else ''
    ok(list(tudo) == ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'] and marcado() == 'Tudo' and not soma(), f'abre com tudo ({list(tudo)})')
    toca('3'); tres = lista_meses(p); ok(cols() == list(tres) == ['2026-12', '2027-01', '2027-02'] and all(tres[m] == tudo[m] for m in tres), '3 meses, de agora em diante, com os mesmos saldos')
    x = p.evaluate("import('./js/app.js').then(({ app }) => import('./js/formato.js').then(({ R }) => { const s = { entra: 0, sai: 0, guarda: 0 }; ['2026-12', '2027-01', '2027-02'].forEach(m => { const e = R.entraESai(app.ctx, m, null); Object.keys(s).forEach(k => { s[k] += e[k]; }); }); return s; }))")
    t = soma().split('\n'); ok([cent(v) for v in t[1::2]] == [x['entra'], x['sai'], x['guarda']] and 'de dez/2026 a fev/2027, somados' in T(p, '[aria-label="Período"]'), f'e a soma do período ({t})'); foto(p, 'periodo-3', True)
    ok(p.query_selector_all('.lin-mes .tag.alerta').__len__() == 1 and 'fim de fev/2027' in T(p, '.lt-cab'), 'o mais apertado e o mês do alto são do período')
    p.click('.lt-col[data-mes="2027-01"]'); p.wait_for_timeout(250); ok('fim de jan/2027' in T(p, '.lt-cab'), 'tocar no gráfico continua valendo')
    toca('6'); ok(cols() == list(tudo)[1:], f'6 meses param no último que existe ({cols()})'); toca('escolher'); ok(cols()[0] == '2026-12' and p.query_selector_all('[data-periodo]').__len__() == 2, 'Escolher abre o De e o Até, a partir deste mês')
    p.select_option('[data-periodo="ltDe"]', '2026-11'); p.wait_for_timeout(300); p.select_option('[data-periodo="ltAte"]', '2027-01'); p.wait_for_timeout(300); ok(cols() == ['2026-11', '2026-12', '2027-01'], f'de novembro a janeiro ({cols()})'); foto(p, 'periodo-escolher', True)
    p.select_option('[data-periodo="ltDe"]', '2027-03'); p.wait_for_timeout(300); ok(cols() == ['2027-03'] and p.input_value('[data-periodo="ltAte"]') == '2027-03' and 'mar/2027' in T(p, '[aria-label="Período"] .lbl:not(label .lbl)'), 'começo depois do fim: o fim acompanha')
    p.select_option('[data-periodo="ltAte"]', '2027-01'); p.wait_for_timeout(300); ok(cols() == ['2027-01'], 'e o contrário também')
    p.click('.lin-mes'); p.wait_for_timeout(500); p.click('[data-acao="voltar"]'); p.wait_for_timeout(500); ok(cols() == ['2027-01'] and marcado() == 'Escolher', 'a volta do mês guarda o período'); toca(''); ok(lista_meses(p) == tudo, 'Tudo volta ao inteiro')
    ir(p, 'inicio'); ok(p.query_selector_all('.mes-col').__len__() > 3, 'o gráfico do Início não muda'); c.close()

# 9. Celular estreito, valor alto e tema escuro.
def parte_largura(nav):
    limpar(); semear(fator=100)
    for larg, quem in ((320, 'Geovana'), (360, 'Eduardo'), (430, 'Eduardo')):
        c, p = celular(nav, quem, largura=larg, escuro=larg == 360); (p.click('[data-acao="visao"][data-valor="eu"]'), p.wait_for_timeout(300)) if larg == 320 else None
        def cabe(tela):
            passa = p.evaluate("() => [...document.querySelectorAll('#app .cartao *')].filter(e => (e.getBoundingClientRect().right > innerWidth + 1 || (e.matches('.pilula, .ma-linha .num') && e.scrollWidth > e.clientWidth + 1)) && !e.closest('.lt-rola') && !e.closest('.oculto')).length")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not passa, f'{larg}: {tela} cabe ({passa})'); foto(p, f'largura-{larg}-{tela}', True)
        ir(p, 'linha-do-tempo'); p.click('[data-valor="escolher"]'); p.wait_for_timeout(300); cabe('periodo')
        no_mes(p, '2027-01', 'mes'); [d.click() or p.wait_for_timeout(80) for d in p.query_selector_all('.ma-parte > summary')]; cabe('mes')
        altos = p.evaluate("[...document.querySelectorAll('.ma-parte > summary, .ma-item, .periodos .pilula')].every(e => e.getBoundingClientRect().height >= 44)"); ok(altos, f'{larg}: tudo que se toca tem altura de dedo')
        no_mes(p, '2027-01', 'categoria/Transporte'); cabe('categoria'); no_mes(p, '2027-01'); cabe('inicio'); c.close()

# 10. Sem travessão, sem palavra de programa, com a versão nova e com o arquivo novo guardado.
def parte_textos(nav):
    c, p = celular(nav); vistos = {}
    for quem in ('casal', 'eu'):
        no_mes(p, '2027-01'); p.click(f'[data-acao="visao"][data-valor="{quem}"]'); p.wait_for_timeout(300)
        for m in ('2026-10', '2026-11', '2026-12', '2027-01'):
            no_mes(p, m, 'mes'); [d.click() or p.wait_for_timeout(60) for d in p.query_selector_all('.ma-parte:not([open]) > summary')]; vistos[quem + m] = T(p, '#app')
        for tela in ('linha-do-tempo', 'contas', 'categoria/Transporte', 'mais'): ir(p, tela); vistos[quem + tela] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null|object', t)]; ok(not ruins, f'nenhum travessão nem palavra de programa ({ruins})')
    raiz = os.path.join(os.path.dirname(__file__), '..'); v = [re.search(r"VERSAO = '([^']+)'", open(os.path.join(raiz, f), encoding='utf-8').read()).group(1) for f in ('js/config.js', 'sw.js')]; ok(v[0] == v[1] and v[0] in vistos['casalmais'], 'a versão é a mesma no app e no sw.js, e aparece em Mais')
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
