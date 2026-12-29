# Recorrências do mês: o que falta confirmar, o que já foi e o que entra sozinho, o Paguei
# num toque com Desfazer, a que aparece em dobro e os meses que ficaram para trás. Dados
# inventados. Precisa do servidor local vazio, no dia 24/12:
#   VAZIO=1 AGORA=2026-12-24T09:00:00 PORTA=8798 node testes/servidor-local.js
# PARTE=mes,toque,previsto,dobro,meses,inicio,todas,dois,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8798')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada18'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'mes,toque,previsto,dobro,meses,inicio,todas,dois,largura,textos').split(',')
resultados, erros = [], []

def pedir(corpo):
    corpo = dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo)
    req = urllib.request.Request(RAIZ + '/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def abas():
    return {k: v['linhas'] for k, v in pedir({'acao': 'ler', 'grupos': {}})['abas'].items()}

def lancs(nome, mes=''):
    return sorted([l for l in abas()['lancamentos'] if l['nome'] == nome and l['data'].startswith(mes)], key=lambda l: l['data'])

def recs(nome):
    return [r for r in abas()['recorrencias'] if r['nome'] == nome]

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

CE, CG, CARTAO = 'Conta Eduardo', 'Conta Geovana', 'Cartão Eduardo'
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

def mais_meses(mes, k):
    a, m = int(mes[:4]), int(mes[5:7]) - 1 + k
    return f'{a + m // 12}-{m % 12 + 1:02d}'

RECS = {}

def regra(nome, dia, valor, conta, desde='2026-11', **o):
    r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria='Moradia', valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio=f'{desde}-{dia}', fim='',
             valorE='fixo', anterior='', lancadaAte='', automatica='não', obs='')
    r.update(o)
    if r['deQuem'] != 'Casal': r['pctE'] = ''
    if r['tipo'] == 'receita' and 'categoria' not in o: r['categoria'] = 'Salário'
    RECS[r['codigo']] = r
    return ins('recorrencias', r)

def feito(r, data, **o):
    d = r['dados']
    return ins('lancamentos', linha_lanc(**dict(dict(data=data, nome=d['nome'], tipo=d['tipo'], categoria=d['categoria'], valor=d['valor'], conta=d['conta'], deQuem=d['deQuem'], recorrencia=d['codigo'], fatura='2027-01' if d['conta'] == CARTAO else ''), **o)))

# Hoje é 24/12. Dezembro: 5 confirmadas, 3 faltando (Luz, Seguro e a Internet nova) e 3 que
# entram sozinhas. Novembro ficou com a Academia para trás.
def semear():
    ops = []
    for l in abas()['configuracoes']:
        if l['chave'] == 'data do ponto de partida':
            ops.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'})
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 6200), (CG, 'conta corrente', 'Geovana', 5600), ('VR Geovana', 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    se = regra('Salário', '05', 5000, CE, tipo='receita', deQuem='Eduardo'); sg = regra('Salário', '05', 4500, CG, tipo='receita', deQuem='Geovana')
    al = regra('Aluguel', '10', 1800, CE); lu = regra('Luz', '20', 180, CG, valorE='estimado'); ac = regra('Academia', '08', 99.9, CG, deQuem='Geovana', categoria='Saúde')
    i1 = regra('Internet', '16', 110, CE, deQuem='Eduardo'); i2 = regra('Internet', '15', 110, CE, desde='2026-12')
    sc = regra('Seguro do carro', '28', 150, CE, desde='2026-12', deQuem='Eduardo', categoria='Transporte', fim='2027-09-28')
    vr = regra('VR', '01', 700, 'VR Geovana', tipo='receita', deQuem='Geovana', categoria='VR', automatica='sim', lancadaAte='2026-12-24')
    nf = regra('Filmes', '06', 44.9, CARTAO, categoria='Assinaturas', lancadaAte='2026-12-24'); mu = regra('Música', '27', 34.9, CARTAO, desde='2026-12', categoria='Assinaturas')
    ops += [se, sg, al, lu, ac, i1, i2, sc, vr, nf, mu]
    for r, datas in [(se, ['2026-11-05', '2026-12-05']), (sg, ['2026-11-05', '2026-12-05']), (al, ['2026-11-10', '2026-12-10']), (i1, ['2026-11-16', '2026-12-16']), (ac, ['2026-12-08']),
                     (vr, ['2026-11-01', '2026-12-01']), (nf, ['2026-11-06', '2026-12-06'])]:
        ops += [feito(r, d) for d in datas]
    ops.append(feito(lu, '2026-11-20', valor=187.4))
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, quando='2026-12-24T15:00:00Z'):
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

def salvar_e_esperar(p):
    p.wait_for_timeout(1700)

def atualizar(p):
    ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1500)

def foto(p, nome, inteira=False):
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)

def cent(txt):
    m = re.search(r'(-?)R\$\s*([\d.]+),(\d\d)', txt)
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

# Toque de dedo num ponto do campo: 0 é a ponta esquerda e 1, a direita.
def tocar(p, sel, onde=0.5):
    e = p.query_selector(sel); e.scroll_into_view_if_needed(); p.wait_for_timeout(120)
    b = e.bounding_box()
    p.touchscreen.tap(b['x'] + 3 + (b['width'] - 6) * onde, b['y'] + b['height'] / 2); p.wait_for_timeout(200)

VAL = '[data-campo="valor"]'

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def gravar(*ops):
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [dict(o, grupo='teste') for o in ops]})
    assert r['ok'] and not r['conflitos'], r['conflitos']

def alterar(aba, linha, **o):
    return {'aba': aba, 'tipo': 'alterar', 'chave': linha.get('codigo') or linha.get('nome') or linha.get('chave'), 'dados': dict(linha, **o), 'fp': linha['_fp']}


MES = '.rec-mes'
def parte_da_tela(p, titulo):
    s = p.query_selector(f'{MES} section[aria-label="{titulo}"]')
    return [re.sub(r'\s+', ' ', e.inner_text().replace('\xa0', ' ')).strip() for e in s.query_selector_all('.falta')] if s else []

def alto(p): return re.sub(r'\s*\n\s*', ' | ', T(p, f'{MES} .resumo'))
def avisos(p): return [e.inner_text().replace('\xa0', ' ').strip() for e in p.query_selector_all('.avisos .aviso')]
def botao(nome, resto=''): return f'.falta:has-text("{nome}"){resto} [data-acao="confirmar"]'
def desfazer(p): p.click('.recado-acao'); p.wait_for_timeout(500)
def recado(p): return T(p, '.recado span')

# 1. O mês separado, na visão dos dois e na de cada um.
def parte_mes(nav):
    c, p = celular(nav); ir(p, 'recorrencias')
    ok(alto(p) == 'Confirmadas em dezembro | 5 de 8 | Falta pagar R$ 447,40', f'o alto conta as confirmadas e soma o que falta ({alto(p)!r})')
    f = parte_da_tela(p, 'Falta confirmar')
    ok(len(f) == 3 and f[0].startswith('dia 15 Internet') and 'venceu 15/12' in f[0] and 'Casal · Conta Eduardo' in f[0] and f[0].endswith('Paguei'), f'falta confirmar, na ordem do dia ({f})')
    ok('estimado' in f[1] and '187,40' in f[1] and '1/10' in f[2] and 'venceu' not in f[2] and '150,00' in f[2], f'a Luz vem com a média, e o Seguro com 1/10 ({f[1:]})')
    k = parte_da_tela(p, 'Confirmadas')
    ok([x.split()[0] for x in k] == ['Salário', 'Salário', 'Academia', 'Aluguel', 'Internet'] and '+ R$ 5.000,00' in k[0] and '16/12 · Eduardo · Conta Eduardo' in k[4], f'confirmadas, com a data e o valor ({k})')
    s = parte_da_tela(p, 'Entram sozinhas')
    ok(len(s) == 3 and '01/12' in s[0] and '06/12' in s[1] and s[2].startswith('dia 27 Música'), f'as que entram sozinhas ficam à parte e fora da conta ({s})')
    ok(not p.query_selector(f'{MES} section[aria-label="Entram sozinhas"] [data-acao="confirmar"], {MES} section[aria-label="Confirmadas"] [data-acao="confirmar"]'), 'só o que falta tem botão')
    foto(p, 'mes', True)
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300)
    ok('3 de 5' in alto(p) and '260,00' in alto(p), f'na visão Eu, só as contas dele ({alto(p)})')
    c.close(); c, g = celular(nav, 'Geovana'); ir(g, 'recorrencias'); g.click('[data-acao="visao"][data-valor="eu"]'); g.wait_for_timeout(300)
    ok('2 de 3' in alto(g) and avisos(g) == ['Novembro ainda tem 1 sem confirmar'], f'na da Geovana, as dela, sem o aviso da Internet, que não passa pelas contas dela ({alto(g)}, {avisos(g)})')
    g.click('.certa:has-text("Academia") .meio'); g.wait_for_timeout(350)
    ok('Desfazer a confirmação deste mês' in T(g, '.folha'), 'tocar numa confirmada abre o que dá para fazer com ela')
    c.close()

# 2. O Paguei num toque: valor e dia previstos, um lançamento só, e Desfazer.
def parte_toque(nav):
    c, p = celular(nav); ir(p, 'recorrencias')
    p.click(botao('Seguro')); p.wait_for_timeout(300)
    ok(recado(p) == 'Seguro do carro, pago em 24/12' and '6 de 8' in alto(p), f'adiantada: vale hoje ({recado(p)!r}, {alto(p)})')
    salvar_e_esperar(p); l = lancs('Seguro do carro')
    ok(len(l) == 1 and l[0]['data'] == '2026-12-24' and l[0]['valor'] == 150 and l[0]['situacao'] == 'efetivado' and l[0]['parteE'] == 150 and l[0]['recorrencia'], f'planilha: um lançamento, com as partes ({l})')
    desfazer(p); salvar_e_esperar(p)
    ok(lancs('Seguro do carro') == [] and '5 de 8' in alto(p) and len(parte_da_tela(p, 'Falta confirmar')) == 3, f'desfazer tira da planilha e volta a pedir ({alto(p)})')
    # Desfazer antes de a gravação chegar à planilha.
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/atraso', data=b'{"ms": 1500}', method='POST'))
    p.click(botao('Seguro')); p.wait_for_timeout(200); desfazer(p); p.wait_for_timeout(5200)
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/atraso', data=b'{"ms": 300}', method='POST'))
    ok(lancs('Seguro do carro') == [] and '5 de 8' in alto(p), f'desfazer com a gravação no caminho também tira ({len(lancs("Seguro do carro"))})')
    # Dois toques seguidos no mesmo lugar: a linha de baixo sobe, e não pode ir junto.
    b = p.query_selector(botao('Internet')).bounding_box(); x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
    p.touchscreen.tap(x, y); p.wait_for_timeout(90); p.touchscreen.tap(x, y); p.wait_for_timeout(300)
    ok('6 de 8' in alto(p) and p.query_selector('.folha') is None, f'dois toques rápidos confirmam uma só ({alto(p)})')
    ok(recado(p) == 'Internet, pago em 15/12', f'atrasada: vale o dia em que venceu ({recado(p)!r})')
    p.wait_for_timeout(500); p.click(botao('Luz')); p.wait_for_timeout(400)
    ok('Confirmar que pagou' in T(p, '.folha') and p.input_value('.folha [data-folha="valor"]') == '187,40', 'a que varia pergunta o valor')
    p.fill('.folha [data-folha="valor"]', ''); p.keyboard.type('20150'); p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p)
    ok(lancs('Luz', '2026-12')[0]['valor'] == 201.5 and '7 de 8' in alto(p), f'e grava o que foi digitado ({alto(p)})')
    p.click(botao('Seguro')); salvar_e_esperar(p)
    ok('8 de 8 | Nada esperando confirmação' in alto(p) and parte_da_tela(p, 'Falta confirmar') == [], f'com tudo confirmado, a parte do que falta some ({alto(p)})'); foto(p, 'tudo', True)
    # Tocar na linha, e não no botão, continua abrindo valor e data.
    p.click('.certa:has-text("Seguro") .meio'); p.wait_for_timeout(350); p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(300); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(500)
    p.click('.falta:has-text("Seguro") .meio'); p.wait_for_timeout(350); p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(350)
    ok(p.query_selector('.folha [data-folha="data"]') is not None, 'tocar na linha deixa mudar o valor e a data antes de confirmar')
    c.close()

# 3. O mês que já estava na planilha como previsto: muda a linha, e desfazer devolve a mesma linha.
def parte_previsto(nav):
    r = [x for x in recs('Seguro do carro')][0]
    gravar(ins('lancamentos', linha_lanc(data='2026-12-26', nome='Seguro do carro', categoria='Transporte', valor=170, conta=CE, deQuem='Eduardo', recorrencia=r['codigo'], situacao='previsto', obs='com reajuste')))
    antes = {k: v for k, v in lancs('Seguro do carro')[0].items() if k in ('codigo', 'data', 'valor', 'situacao', 'obs', 'parteE', 'parteG')}
    c, p = celular(nav); ir(p, 'recorrencias'); ok('170,00' in parte_da_tela(p, 'Falta confirmar')[2], 'o mês corrigido à mão aparece com o valor dele')
    p.click(botao('Seguro')); salvar_e_esperar(p); l = lancs('Seguro do carro')
    ok(len(l) == 1 and l[0]['codigo'] == antes['codigo'] and l[0]['situacao'] == 'efetivado' and l[0]['data'] == '2026-12-24' and l[0]['valor'] == 170, f'confirma na mesma linha ({l})')
    desfazer(p); salvar_e_esperar(p); l = lancs('Seguro do carro')
    ok(len(l) == 1 and {k: l[0][k] for k in antes} == antes, f'desfazer deixa a linha como era ({l})')
    c.close()

# 4. Em dobro: o aviso, tirar cada uma, desfazer e "são duas mesmo".
def parte_dobro(nav):
    c, p = celular(nav); ir(p, 'recorrencias'); antes = (recs('Internet'), lancs('Internet'))
    ok(avisos(p)[0] == 'Internet aparece 2 vezes em dezembro', f'o aviso ({avisos(p)})')
    limpa = lambda ls: sorted([{k: v for k, v in l.items() if k not in ('_fp', '_linha', 'alteradoEm', 'alteradoPor', 'criadoEm', 'criadoPor')} for l in ls], key=lambda l: l['codigo'])
    def abrir(): p.click('[data-acao="dobro"]'); p.wait_for_timeout(400)
    abrir(); t = T(p, '.folha')
    ok('somando R$ 220,00' in t and 'Casal' in t and 'falta confirmar' in t and 'confirmada' in t and 'desde 15/12' in t and 'desde 16/11' in t and 'São duas contas mesmo' in t, f'as duas, com a diferença entre elas ({t!r})'); foto(p, 'dobro')
    p.click('.dobro .falta:has-text("desde 16/11") [data-acao="tirar"]'); p.wait_for_timeout(300)
    ok(recado(p) == 'Internet do dia 16 saiu' and avisos(p) == ['Novembro ainda tem 1 sem confirmar'] and '4 de 7' in alto(p), f'tirar a antiga ({recado(p)!r}, {alto(p)})')
    salvar_e_esperar(p); velha = [r for r in recs('Internet') if r['deQuem'] == 'Eduardo']
    ok(velha[0]['fim'] == '2026-11-30' and [l['data'] for l in lancs('Internet')] == ['2026-11-16'], f"planilha: acaba em novembro, e a de 16/12 sai ({velha[0]['fim']}, {[l['data'] for l in lancs('Internet')]})")
    desfazer(p); salvar_e_esperar(p)
    ok(limpa(recs('Internet')) == limpa(antes[0]) and limpa(lancs('Internet')) == limpa(antes[1]) and '5 de 8' in alto(p), 'desfazer devolve a regra e o lançamento iguais ao que eram')
    abrir(); p.click('.dobro .falta:has-text("desde 15/12") [data-acao="tirar"]'); salvar_e_esperar(p)
    ok([r['deQuem'] for r in recs('Internet')] == ['Eduardo'] and recs('Internet')[0]['fim'] == '' and len(lancs('Internet')) == 2, 'tirar a nova apaga a regra dela e não mexe na outra')
    desfazer(p); salvar_e_esperar(p); ok(limpa(recs('Internet')) == limpa(antes[0]), 'e desfazer traz a regra de volta')
    abrir(); p.click('.folha [data-acao="certo"]'); p.wait_for_timeout(400)
    ok(avisos(p) == ['Novembro ainda tem 1 sem confirmar'] and len(recs('Internet')) == 2, 'são duas mesmo: o aviso some e nada muda')
    ir(p, 'inicio'); ok(not any('aparece' in a for a in avisos(p)), 'some do Início também')
    p.reload(); p.wait_for_timeout(1200); ir(p, 'recorrencias'); ok(not any('aparece' in a for a in avisos(p)), 'e não volta ao abrir o app de novo')
    # Duas entradas de mesmo nome da mesma pessoa: a frase muda.
    gravar(regra('Salário', '20', 900, CE, desde='2026-12', tipo='receita', deQuem='Eduardo')); atualizar(p); ir(p, 'recorrencias')
    ok('Salário aparece 2 vezes em dezembro' in avisos(p), f'o Salário dela não conta como dobro do dele ({avisos(p)})'); abrir()
    ok('São duas entradas mesmo' in T(p, '.folha'), 'e nas entradas a frase é outra')
    c.close()

# 5. Os outros meses: o que ficou para trás, o que ainda vem e o que veio antes do app.
def parte_meses(nav):
    c, p = celular(nav); ir(p, 'recorrencias'); p.click('.aviso:has-text("Novembro")'); p.wait_for_timeout(350)
    ok('Confirmadas em novembro | 5 de 6' in alto(p) and 'venceu 08/11' in parte_da_tela(p, 'Falta confirmar')[0] and avisos(p) == [], f'o aviso leva ao mês ({alto(p)}, {avisos(p)})')
    p.click(botao('Academia')); salvar_e_esperar(p)
    ok(lancs('Academia')[0]['data'] == '2026-11-08' and '6 de 6' in alto(p), 'confirmar ali grava no mês certo')
    p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); ok(avisos(p) == ['Internet aparece 2 vezes em dezembro'], 'e o aviso de novembro some')
    p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300)
    ok(alto(p).startswith('Previstas em janeiro | 11 | Para pagar R$ ') and 'receber R$ 10.200,00' in alto(p), f'janeiro só mostra o que vem ({alto(p)})')
    ok(len(parte_da_tela(p, 'Vão pedir confirmação')) == 8 and len(parte_da_tela(p, 'Entram sozinhas')) == 3 and [e.get_attribute('aria-label') for e in p.query_selector_all(f'{MES} [data-acao="confirmar"]')] == ['Confirmar: Salário'] * 2, 'só as entradas que esperam têm botão, o Confirmar'); foto(p, 'janeiro', True)
    p.click(botao('Salário')); p.wait_for_timeout(350); ok('Confirmar a entrada' in T(p, '.folha') and 'Quando entra' in T(p, '.folha') and p.input_value('.folha [data-folha="data"]') == '2027-01-05', 'e ele pergunta o valor e o dia, em vez de gravar no toque'); p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p)
    ok(lancs('Salário', '2027-01')[0]['situacao'] == 'efetivado' and len(parte_da_tela(p, 'Confirmadas')) == 1 and len(parte_da_tela(p, 'Vão pedir confirmação')) == 7, 'a confirmada vai para Confirmadas'); foto(p, 'janeiro-confirmada', True)
    for _ in range(3): p.click('.mes-nav [data-delta="-1"]'); p.wait_for_timeout(200)
    ok('Nenhuma recorrência em outubro' in T(p, MES) and 'ponto de partida' in T(p, MES), 'antes do ponto de partida, a tela explica')
    # Quatro meses para trás (novembro já foi confirmado): três avisos, e o último junta os mais antigos.
    c.close(); hora('2027-04-24T09:00:00'); c, p = celular(nav, quando='2027-04-24T15:00:00Z'); ir(p, 'recorrencias'); a = [x for x in avisos(p) if 'aparece' not in x]
    ok(len(a) == 3 and a[0].startswith('Março ainda tem') and a[1].startswith('Fevereiro') and a[2] == 'Outros 2 meses também têm, desde dez/2026', f'muitos meses para trás cabem em três avisos ({a})')
    hora('2026-12-24T09:00:00'); c.close()

# 6. No Início: a linha que leva, o aviso e o mesmo Paguei.
def parte_inicio(nav):
    c, p = celular(nav); ir(p, 'inicio')
    ok(T(p, '.leva').replace('\n', ' ') == 'Recorrências de dezembro 5 de 8 confirmadas' and 'Internet aparece 2 vezes em dezembro' in avisos(p), f"a linha e o aviso ({T(p, '.leva')!r}, {avisos(p)})")
    p.click(botao('Seguro')); p.wait_for_timeout(300)
    ok(recado(p) == 'Seguro do carro, pago em 24/12' and '6 de 8' in T(p, '.leva') and p.query_selector('.folha') is None, 'o Paguei do Início confirma num toque')
    p.wait_for_timeout(500); foto(p, 'inicio', True); desfazer(p); ok('5 de 8' in T(p, '.leva'), 'e desfaz')
    p.click(botao('Luz')); p.wait_for_timeout(350); ok('valor estimado pela média' in T(p, '.folha'), 'a que varia abre a folha'); p.click('.fundo-folha', position={'x': 10, 'y': 10}); p.wait_for_timeout(400)
    p.click('.aviso:has-text("Internet aparece")'); p.wait_for_timeout(350); ok('Tirar esta' in T(p, '.folha'), 'o aviso abre as duas ali mesmo'); p.click('.fundo-folha', position={'x': 10, 'y': 10}); p.wait_for_timeout(400)
    p.click('.leva'); p.wait_for_timeout(450); ok('Confirmadas em dezembro' in alto(p), 'a linha leva para as recorrências do mês')
    p.click('.topo-volta [data-acao="voltar"]'); p.wait_for_timeout(450); ok(p.query_selector('.divida') is not None, 'e voltar traz ao Início')
    p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); ok(p.query_selector('.leva[data-rota="recorrencias"]') is None and 'Recorrências de' not in T(p, '#app'), 'no mês que ainda vem, a linha não aparece')
    ir(p, 'mais'); ok('5 de 8 confirmadas em dezembro' in T(p, '[data-rota="recorrencias"]'), 'em Mais, a mesma conta'); p.click('[data-rota="recorrencias"]'); p.wait_for_timeout(450)
    ok('Confirmadas em dezembro' in alto(p), f'e abre em dezembro, mesmo com o Início em janeiro ({alto(p)})')
    c.close()

# 7. A lista de todas as regras continua no lugar, um toque adiante.
def parte_todas(nav):
    c, p = celular(nav); ir(p, 'mais'); p.click('[data-rota="recorrencias"]'); p.wait_for_timeout(450); p.click('text=Ver todas'); p.wait_for_timeout(450)
    ok('Todas as recorrências' in T(p, '.topo-volta') and len(p.query_selector_all('.lista .item')) == 11, 'Ver todas mostra as regras')
    p.click('.lista .item:has-text("Aluguel")'); p.wait_for_timeout(450); p.fill('[data-campo="obs"]', 'com IPTU'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok('Todas as recorrências' in T(p, '.topo-volta') and recs('Aluguel')[0]['obs'] == 'com IPTU', 'salvar uma regra volta para a lista')
    p.click('[data-acao="nova"]'); p.wait_for_timeout(450); ok('Nova recorrência' in T(p, '.topo-volta'), 'Nova continua ali')
    for _ in range(2): p.click('.topo-volta [data-acao="voltar"]'); p.wait_for_timeout(450)
    ok(p.query_selector(MES) is not None, 'voltar duas vezes chega ao mês')
    # Deslizar troca o mês aqui, e não na lista de todas.
    deslizar = """async dx => { const e = document.querySelector('#app .cartao, #app .grupo'), r = e.getBoundingClientRect(), y = r.y + 20; let x = 200;
        const t = (tipo) => { const q = new Touch({ identifier: 1, target: e, clientX: x, clientY: y }); e.dispatchEvent(new TouchEvent(tipo, { touches: tipo === 'touchend' ? [] : [q], changedTouches: [q], bubbles: true, cancelable: true })); };
        t('touchstart'); for (let i = 0; i < 8; i++) { x += dx / 8; t('touchmove'); await new Promise(ok => setTimeout(ok, 16)); } t('touchend'); await new Promise(ok => setTimeout(ok, 400)); }"""
    p.evaluate(deslizar, -150); ok('janeiro' in alto(p), f'deslizar passa para o mês seguinte ({alto(p)})')
    ir(p, 'recorrencias/todas'); p.evaluate(deslizar, 150); ir(p, 'recorrencias'); ok('janeiro' in alto(p), 'na lista de todas, deslizar não muda o mês')
    c.close()

# 8. Os dois celulares ao mesmo tempo, e sem internet.
def reler(p): atualizar(p); ir(p, 'recorrencias')

def parte_dois(nav):
    c, e = celular(nav); c2, g = celular(nav, 'Geovana'); ir(e, 'recorrencias'); ir(g, 'recorrencias')
    e.click(botao('Internet')); salvar_e_esperar(e)
    g.click(botao('Internet')); g.wait_for_timeout(2500)
    ok(len(lancs('Internet', '2026-12')) == 2, f"os dois confirmam a mesma: um lançamento só dela ({[l['data'] for l in lancs('Internet', '2026-12')]})")
    # Confirmar, desfazer e confirmar de novo, sem esperar a planilha: fica um só.
    reler(e); e.click(botao('Seguro')); e.wait_for_timeout(100); desfazer(e); e.click(botao('Seguro')); salvar_e_esperar(e)
    ok(len(lancs('Seguro do carro')) == 1 and '7 de 8' in alto(e), f"confirmar, desfazer e confirmar de novo: um só ({len(lancs('Seguro do carro'))}, {alto(e)})")
    # O lançamento de dezembro foi para novembro: dezembro volta a pedir, e confirma com outro código.
    l = lancs('Seguro do carro')[0]; gravar(alterar('lancamentos', l, data='2026-11-28')); reler(e)
    e.click(botao('Seguro')); salvar_e_esperar(e); ok([x['data'] for x in lancs('Seguro do carro')] == ['2026-11-28', '2026-12-24'], 'o código já usado em outro mês não atrapalha')
    gravar(*[{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': x['codigo'], 'fp': x['_fp']} for x in lancs('Seguro do carro')]); reler(e)
    # Os dois digitam valores diferentes na que varia: vale o primeiro, e o segundo fica sabendo.
    reler(g)
    for quem, valor in ((e, '20000'), (g, '21000')): quem.click(botao('Luz')); quem.wait_for_timeout(350); quem.fill('.folha [data-folha="valor"]', ''); quem.keyboard.type(valor)
    e.click('.folha [data-acao="sim"]'); salvar_e_esperar(e); g.click('.folha [data-acao="sim"]'); g.wait_for_timeout(1500)
    ok([x['valor'] for x in lancs('Luz', '2026-12')] == [200], f"valores diferentes: um lançamento só ({[x['valor'] for x in lancs('Luz', '2026-12')]}, {recado(g) if g.query_selector('.recado') else ''!r})")
    c.set_offline(True); e.click(botao('Seguro')); e.wait_for_timeout(700)
    ok('8 de 8' in alto(e) and 'esperando' in T(e, MES), f'sem internet confirma no celular e avisa que falta salvar ({alto(e)})')
    c.set_offline(False); e.wait_for_timeout(300); reler(e); ok(len(lancs('Seguro do carro')) == 1, 'e chega à planilha quando a internet volta')
    c.close(); c2.close()

# 9. Cabe em telas estreitas, no claro e no escuro, com nome comprido e valor grande.
def parte_largura(nav):
    gravar(regra('Plano odontológico da família inteira', '23', 12345.67, CG, desde='2026-12', fim='2028-11-23'), regra('Aluguel da garagem do prédio vizinho', '11', 23456.78, CG, desde='2026-12', tipo='receita', categoria='Salário'))
    r = [x for x in abas()['recorrencias'] if x['nome'].startswith('Aluguel da')][0]; gravar(feito({'dados': r}, '2026-12-11'))
    for larg, escuro in ((320, False), (360, True), (412, False)):
        c, p = celular(nav, largura=larg, escuro=escuro)
        for rota in ('recorrencias', 'inicio'):
            ir(p, rota)
            ruins = p.evaluate("() => [...document.querySelectorAll('.falta .num, .falta .tag, .falta .botao-borda, .leva > *, .resumo .numero')].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth - 8 || r.left < 0; }).map(e => e.innerText)")
            baixos = p.evaluate("() => [...document.querySelectorAll('.rec-mes .papel button, .leva')].filter(e => e.offsetHeight < 40).map(e => e.innerText + e.offsetHeight)")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not ruins and not baixos, f'{larg} {rota}: nada cortado nem baixo demais para o dedo ({ruins} {baixos})')
            cortes = p.evaluate("() => [...document.querySelectorAll('.rec-mes .quanto, .leva > span:first-child, .resumo .sub, .aviso span')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.innerText)")
            ok(not cortes, f'{larg} {rota}: o prazo e os avisos aparecem inteiros ({cortes})')
            foto(p, f'largura-{larg}-{rota}', True)
        ir(p, 'recorrencias'); p.click('[data-acao="dobro"]'); p.wait_for_timeout(400); f = p.query_selector('.folha')
        ok(f.evaluate('e => e.scrollWidth <= e.clientWidth'), f'{larg}: a folha das duas cabe'); foto(p, f'largura-{larg}-dobro'); c.close()

# 10. Sem travessão, sem erro de concordância no singular, e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); vistos = {}
    ir(p, 'recorrencias'); vistos['mes'] = T(p, '#app'); p.click('[data-acao="dobro"]'); p.wait_for_timeout(350); vistos['folha'] = T(p, '.folha'); p.click('.fundo-folha', position={'x': 10, 'y': 10}); p.wait_for_timeout(300)
    p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); vistos['futuro'] = T(p, '#app'); ir(p, 'recorrencias/todas'); vistos['todas'] = T(p, '#app'); ir(p, 'inicio'); vistos['inicio'] = T(p, '#app'); ir(p, 'mais'); vistos['mais'] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null', t)]
    ok(not ruins, f'nenhum travessão nem palavra de programa nas telas ({ruins})')
    ok(re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../js/config.js'), encoding='utf-8').read()).group(1) in vistos['mais'], 'Mais mostra a versão nova')
    c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for parte in PARTES:
        urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST'))
        semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            ok(False, f'{parte} parou no meio: {str(e)[:300]}')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
