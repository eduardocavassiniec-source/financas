# O que dá para fazer ao editar: Repete todo mês, despesa ou receita, a fatura da compra à
# vista, a conta do pagamento de fatura e o caminho para a recorrência completa. E os erros
# de quem edita: o centavo que mudava de lado, o "Desfazer" que apagava, a observação que
# sumia. Dados inventados. Precisa do servidor local vazio, no dia 28/12:
#   VAZIO=1 AGORA=2026-12-28T09:00:00 PORTA=8798 node testes/servidor-local.js
# PARTE=caso,mao,conta,tipo,fatura,pagamento,completa,apagar,centavo,compra,anual,semrede,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8798')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada19'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'caso,mao,conta,tipo,fatura,pagamento,completa,apagar,centavo,compra,anual,semrede,largura,textos').split(',')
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

CE, CE2, CG, CARTAO = 'Conta Eduardo', 'Outra Eduardo', 'Conta Geovana', 'Cartão Eduardo'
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

def fatura_de(data):
    return mais_meses(data[:7], 1 if int(data[8:]) >= 3 else 0)

def avulso(nome, data, valor, conta, codigo, **o):
    return ins('lancamentos', linha_lanc(**dict(dict(codigo=codigo, nome=nome, data=data, valor=valor, conta=conta, categoria='Saúde', fatura=fatura_de(data) if conta == CARTAO else ''), **o)))

# Hoje é 28/12. A Academia foi lançada no cartão como compra comum; o Filmes (cartão), o
# Aluguel e a Luz (conta) e o VR (entra sozinho) já são recorrentes.
def semear():
    ops = []
    for l in abas()['configuracoes']:
        if l['chave'] == 'data do ponto de partida':
            ops.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'})
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 6200), (CE2, 'conta corrente', 'Eduardo', 900), (CG, 'conta corrente', 'Geovana', 5600), ('VR Geovana', 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    al = regra('Aluguel', '10', 1800, CE); lu = regra('Luz', '20', 180, CG, valorE='estimado'); se = regra('Seguro', '30', 150, CE, desde='2026-12', categoria='Transporte', fim='2027-06-30')
    vr = regra('VR', '01', 700, 'VR Geovana', tipo='receita', deQuem='Geovana', categoria='VR', automatica='sim', lancadaAte='2026-12-28')
    fi = regra('Filmes', '06', 44.9, CARTAO, categoria='Assinaturas', lancadaAte='2026-12-28')
    ops += [al, lu, se, vr, fi]
    for r, datas in [(al, ['2026-11-10', '2026-12-10']), (lu, ['2026-11-20']), (vr, ['2026-11-01', '2026-12-01']), (fi, ['2026-11-06', '2026-12-06'])]:
        ops += [feito(r, d, fatura=fatura_de(d) if r is fi else '') for d in datas]
    ops += [avulso('Academia', '2026-12-12', 99.9, CARTAO, 'LCARTAO'), avulso('Dentista', '2026-11-13', 120, CE, 'LCONTA'), avulso('Padaria', '2026-12-13', 77.77, CE, 'LCENT', parteE=38.89, parteG=38.88),
            avulso('Freela', '2026-12-14', 700, CE, 'LTROCA', deQuem='Casal'), avulso('Pagamento da fatura', '2026-12-10', 500, CE, 'LPAGA', tipo='pagamento de fatura', categoria='', destino=CARTAO, fatura='2026-12')]
    ops += [avulso('TV', f'{mais_meses("2026-12", k)}-19', 100, CARTAO, f'LTV{k}', categoria='Compras', parcela=f'{k + 1}/3', compra='CTV') for k in range(3)]
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, quando='2026-12-28T15:00:00Z'):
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

# Toque de dedo num ponto do campo: 0 é a ponta esquerda e 1, a direita. O campo vai para o
# meio da tela antes, porque rente à borda de baixo ele fica atrás da barra do Salvar.
def tocar(p, sel, onde=0.5):
    e = p.query_selector(sel); e.evaluate("e => e.scrollIntoView({ block: 'center' })"); p.wait_for_timeout(120)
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


def recado(p): return T(p, '.recado span') if p.query_selector('.recado span') else ''
def lanc(codigo): return next((l for l in abas()['lancamentos'] if l['codigo'] == codigo), None)
def opcoes(p): return [e.inner_text().strip() for e in p.query_selector_all('.opcoes-folha .opcao')]
def campo(p, rotulo): return re.sub(r'\s+', ' ', p.locator(f'.papel .campo:has(.rot:text-is("{rotulo}"))').inner_text().replace('\xa0', ' ')).strip()

# Abre a folha do lançamento tocando nele na lista do mês.
def abrir(p, nome, mes=0, qual=0):
    ir(p, 'inicio'); ir(p, 'lancamentos')
    hoje = p.evaluate("import('./js/app.js').then(a => a.app.mes)")
    while hoje != mais_meses('2026-12', mes):
        p.click(f'.mes-nav [data-delta="{1 if hoje < mais_meses("2026-12", mes) else -1}"]'); p.wait_for_timeout(250); hoje = p.evaluate("import('./js/app.js').then(a => a.app.mes)")
    p.locator(f'[data-acao="abrir-item"]:has-text("{nome}")').nth(qual).click(); p.wait_for_selector('.folha .cabeca-item'); p.wait_for_timeout(250)

def editar(p, nome, acao='editar-linha', **k):
    abrir(p, nome, **k); p.click(f'.folha [data-acao="{acao}"]'); p.wait_for_selector(VAL); p.wait_for_timeout(300)

def salvar(p):
    p.click('[data-acao="salvar"]'); p.wait_for_timeout(250); r = recado(p); salvar_e_esperar(p); return r

def ligar(p): tocar(p, '[data-acao="repete"]'); p.wait_for_timeout(400)

# 1. O pedido dele: uma compra do cartão que passa a se repetir.
def parte_caso(nav):
    c, p = celular(nav); editar(p, 'Academia'); foto(p, 'editar', True)
    ok(p.get_attribute('[data-acao="repete"]', 'aria-checked') == 'false', 'o Repete todo mês aparece ao editar a compra do cartão, desligado')
    ligar(p); t = T(p, '.papel')
    ok('Primeira vez' in t and 'Sem fim' in t and 'O valor varia' in t and 'na fatura de jan/2027' in t and not p.query_selector('[data-acao="parcelas"]') and 'depois deste' not in t, 'ligado, traz o até quando e o valor que varia, e as parcelas saem')
    foto(p, 'editar-repete', True); r = salvar(p); ok(r == 'Salvo, e agora repete todo mês', f'o recado diz o que aconteceu ({r!r})')
    rec, l = recs('Academia'), lancs('Academia')
    ok(len(rec) == 1 and rec[0]['inicio'] == '2026-12-12' and rec[0]['conta'] == CARTAO and rec[0]['valor'] == 99.9 and not rec[0]['fim'], 'a recorrência nasce na data, no cartão e com o valor dele')
    ok(len(l) == 1 and l[0]['codigo'] == 'LCARTAO' and l[0]['recorrencia'] == rec[0]['codigo'] and l[0]['fatura'] == '2027-01', 'dezembro continua com um lançamento só, o mesmo de antes')
    ir(p, 'recorrencias'); ok('Academia' in T(p, '.rec-mes section[aria-label="Entram sozinhas"]'), 'aparece nas recorrências de dezembro, entre as que entram sozinhas')
    p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); ok('Academia' in T(p, '.rec-mes'), 'e nas de janeiro')
    hora('2027-01-13T09:00:00'); atualizar(p); ok([x['data'] for x in lancs('Academia')] == ['2026-12-12', '2027-01-12'], 'em janeiro, a rotina lança o mês, uma vez só')
    c.close()

# 2. Lançado à mão nos outros meses: o app pergunta antes, para nada ficar em dobro.
def parte_mao(nav):
    for resposta in ('sim', 'nao'):
        urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST')); semear()
        gravar(avulso('Academia', '2026-11-12', 99.9, CARTAO, 'LNOV'), avulso('ACADEMIA', '2027-01-14', 109.9, CARTAO, 'LJAN'))
        c, p = celular(nav); editar(p, 'Academia', mes=-1); ligar(p)
        ok('depois deste' not in T(p, '.papel'), 'os meses que já têm lançamento não contam como os que vão entrar'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400); t = T(p, '.folha')
        ok('Estes também fazem parte?' in t and '12/12/2026' in t and '14/01/2027' in t and 'R$ 109,90' in t and not recs('Academia'), f'pergunta antes de gravar ({t!r})'); foto(p, 'pergunta')
        p.click(f'.folha [data-acao="{resposta}"]'); salvar_e_esperar(p); atualizar(p)
        rec = recs('Academia')[0]['codigo']; l = [(x['data'], x['recorrencia'] == rec, x['valor']) for x in sorted([x for x in abas()['lancamentos'] if x['nome'].lower() == 'academia'], key=lambda x: (x['data'], x['recorrencia']))]
        if resposta == 'sim': ok(l == [('2026-11-12', True, 99.9), ('2026-12-12', True, 99.9), ('2027-01-14', True, 109.9)], f'Sim: os três viram meses dela, sem mudar data nem valor ({l})')
        else: ok(l == [('2026-11-12', True, 99.9), ('2026-12-12', False, 99.9), ('2026-12-12', True, 99.9), ('2027-01-14', False, 109.9)], f'Não: os outros ficam avulsos, e a recorrência lança dezembro ({l})')
        c.close()

# 3. Na conta: o que passou espera confirmação, e a que entra sozinha entra.
def parte_conta(nav):
    c, p = celular(nav); editar(p, 'Dentista', mes=-1); ligar(p)
    ok('o mês depois deste vai pedir confirmação' in T(p, '.papel'), 'avisa que dezembro vai pedir confirmação'); tocar(p, '[data-acao="ate"][data-valor="vezes"]'); p.wait_for_timeout(300)
    p.fill('[data-campo="vezes"]', '5'); ok('13/03/2027' in T(p, '[data-dica="fim"]') and 'R$ 600,00' in T(p, '[data-dica="fim"]'), 'o número de vezes conta a partir do lançamento editado')
    salvar(p); ir(p, 'recorrencias'); p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); t = T(p, '.rec-mes section[aria-label="Falta confirmar"]'); ok('Dentista' in t and '2/5' in t, f'dezembro espera confirmação, como 2 de 5 ({t!r})')
    ok(len(lancs('Dentista')) == 1 and recs('Dentista')[0]['fim'] == '2027-03-13', 'a planilha tem um lançamento e a data de fim'); c.close()
    c, p = celular(nav, 'Geovana'); ok('Dentista' in (ir(p, 'recorrencias') or T(p, '.rec-mes')), 'a Geovana vê também'); c.close()

# 4. Despesa que era receita.
def parte_tipo(nav):
    c, p = celular(nav); editar(p, 'Freela'); ok([e.inner_text() for e in p.query_selector_all('.tipos button')] == ['Despesa', 'Receita'], 'ao editar, dá para trocar entre despesa e receita')
    p.click('[data-acao="tipo"][data-valor="receita"]'); p.wait_for_timeout(300); ok('Entra em' in T(p, '.papel') and p.get_attribute('[data-acao="dequem"][data-valor="Eduardo"]', 'aria-pressed') == 'true', 'como receita, fica com o dono da conta')
    p.click('[data-acao="salvar"]'); p.wait_for_timeout(300); ok('Escolha a categoria' in T(p, '.erro-campo'), 'pede a categoria de receita')
    p.click('[data-acao="categoria"][data-nome="Salário"]'); foto(p, 'tipo', True); salvar(p); l = lanc('LTROCA')
    ok((l['tipo'], l['categoria'], l['deQuem'], l['parteE'], l['parteG'], l['valor']) == ('receita', 'Salário', 'Eduardo', 700, 0, 700), 'grava como receita dele'); ir(p, 'problemas'); ok('LTROCA' not in T(p, '#app') and 'Freela' not in T(p, '#app'), 'sem linha com problema'); c.close()
    c, p = celular(nav)
    for nome, m in (('TV', 0), ('Filmes', 0)):
        editar(p, nome, mes=m); ok(not p.query_selector('.tipos') and not p.query_selector('[data-acao="repete"]'), f'{nome}: parcela e mês de recorrência não trocam de tipo nem ganham outro Repete')
    c.close()

# 5. A fatura da compra à vista.
def parte_fatura(nav):
    c, p = celular(nav); editar(p, 'Academia'); ok('jan/2027 pela data da compra' in campo(p, 'Fatura'), f'mostra a fatura ({campo(p, "Fatura")!r})')
    p.select_option('[data-campo="fat1"]', '2027-02'); p.wait_for_timeout(300); ok('fev/2027 pela data seria jan/2027' in campo(p, 'Fatura'), 'dá para passar para a seguinte'); salvar(p); ok(lanc('LCARTAO')['fatura'] == '2027-02', 'grava a escolhida')
    editar(p, 'Academia'); ok('fev/2027' in campo(p, 'Fatura'), 'na volta, mostra a que está gravada'); p.fill('[data-campo="nome"]', 'Academia do bairro'); salvar(p); ok(lanc('LCARTAO')['fatura'] == '2027-02', 'mudar o nome não mexe na fatura')
    cartao = [x for x in abas()['cartoes']][0]; gravar(alterar('cartoes', cartao, fechamento=20)); atualizar(p); editar(p, 'TV'); ok('na fatura de jan/2027' in T(p, '.papel'), 'com outro dia de fechamento, a parcela mostra a fatura em que está'); c.close()

# 6. A conta de onde saiu o pagamento da fatura.
def parte_pagamento(nav):
    c, p = celular(nav); editar(p, 'Pagamento da fatura'); contas = p.eval_on_selector_all('[data-campo="conta"] option', 'l => l.map(e => e.value).filter(Boolean)')
    ok(contas == [CE, CE2], f'só as contas do dono do cartão, sem VR ({contas})'); p.select_option('[data-campo="conta"]', CE2); p.wait_for_timeout(300); foto(p, 'pagamento', True); salvar(p); l = lanc('LPAGA')
    ok((l['conta'], l['destino'], l['fatura'], l['valor']) == (CE2, CARTAO, '2026-12', 500), 'só a conta muda'); c.close()

# 7. Do mês para a recorrência inteira.
def parte_completa(nav):
    c, p = celular(nav); abrir(p, 'Filmes'); ok(opcoes(p) == ['Editar só este mês', 'Mudar a recorrência daqui em diante', 'Abrir a recorrência completa', 'Estornar', 'Apagar este mês'], f'a folha do mês no cartão ({opcoes(p)})'); foto(p, 'folha')
    p.click('.folha [data-acao="ver-regra"]'); p.wait_for_selector('[data-campo="inicio"]'); ok(p.input_value('[data-campo="nome"]') == 'Filmes' and p.query_selector('[data-acao="ate"]'), 'abre o formulário dela, com o dia e o fim')
    p.fill('[data-campo="inicio"]', '2026-11-09'); p.dispatch_event('[data-campo="inicio"]', 'change'); p.wait_for_timeout(300); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400); p.locator('.folha .opcao', has_text='Só os próximos').click(); salvar_e_esperar(p)
    r = sorted(recs('Filmes'), key=lambda x: x['inicio']); ok([x['inicio'] for x in r] == ['2026-11-06', '2027-01-09'], f'o dia novo vale de janeiro em diante ({[x["inicio"] for x in r]})')
    abrir(p, 'Filmes'); p.click('.folha [data-acao="ver-regra"]'); p.wait_for_selector('[data-campo="inicio"]'); ok(p.input_value('[data-campo="inicio"]') == '2027-01-09', 'num mês da versão antiga, abre a que vale hoje')
    abrir(p, 'Aluguel', mes=1); ok('Abrir a recorrência completa' in opcoes(p), 'o mês previsto também leva até ela'); c.close()

# 8. Apagar e desfazer dizem o que fazem.
def parte_apagar(nav):
    c, p = celular(nav)
    def tirar(nome, rotulo, titulo, **k):
        abrir(p, nome, **k); ok(opcoes(p)[-1] == rotulo, f'{nome}: {opcoes(p)[-1]!r}'); p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(300); ok(titulo in T(p, '.folha'), f'{nome}: a pergunta diz o que acontece ({T(p, ".folha")!r})'); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(300)
        r = recado(p); salvar_e_esperar(p); atualizar(p); return r
    tirar('Filmes', 'Apagar este mês', 'Este mês sai e não volta'); ir(p, 'recorrencias'); ok('Filmes' not in T(p, '.rec-mes'), 'no cartão, dezembro saiu e não voltou')
    r = tirar('Aluguel', 'Desfazer a confirmação deste mês', 'volta a esperar confirmação'); ir(p, 'recorrencias'); ok(r == 'Voltou a esperar confirmação' and 'Aluguel' in T(p, '.rec-mes section[aria-label="Falta confirmar"]'), f'na conta, voltou a pedir ({r!r})')
    abrir(p, 'Seguro'); p.click('.folha [data-acao="mudar-mes"]'); p.wait_for_selector(VAL); p.fill(VAL, 'R$ 99,00'); salvar(p)
    r = tirar('Seguro', 'Desfazer a mudança deste mês', 'com R$ 150,00 em 30/12/2026'); ir(p, 'recorrencias'); ok('150,00' in T(p, '.rec-mes') and '99,00' not in T(p, '.rec-mes'), 'o mês mudado volta ao valor da recorrência')
    tirar('VR', 'Apagar este mês', 'Este mês sai e não volta'); ok([x['data'] for x in lancs('VR')] == ['2026-11-01'], 'o VR que entra sozinho sai de vez')
    editar(p, 'Filmes', mes=-1); ok('Apagar este mês' in T(p, '.papel'), 'o botão do formulário diz o mesmo'); p.click('[data-acao="apagar"]'); p.wait_for_timeout(400); p.click('.recado-acao'); salvar_e_esperar(p); ok(len(lancs('Filmes', '2026-11')) == 1, 'e o Desfazer traz de volta'); c.close()

# 9. O centavo.
def parte_centavo(nav):
    c, p = celular(nav)
    for k in range(3):
        editar(p, 'Padaria'); ok('Metade para cada' in T(p, '.papel'), 'a tela diz metade para cada'); p.fill('[data-campo="nome"]', f'Padaria {k}'); salvar(p)
    l = lanc('LCENT'); ok((l['parteE'], l['parteG']) == (38.89, 38.88), f'três vezes salvo, o centavo fica onde estava ({l["parteE"]}, {l["parteG"]})')
    abrir(p, 'Padaria'); p.click('.folha [data-acao="estornar"]'); p.wait_for_selector(VAL); p.wait_for_timeout(300); p.click('[data-acao="mandou"][data-valor="nao"]'); p.wait_for_timeout(200); salvar(p)
    e = [x for x in abas()['lancamentos'] if x['nome'].startswith('Padaria') and x['valor'] < 0][0]; ok((e['parteE'], e['parteG']) == (-38.89, -38.88), 'o estorno devolve as mesmas partes'); c.close()

# 10. A parcelada que volta a 1x, e a observação do "daqui em diante".
def parte_compra(nav):
    c, p = celular(nav); editar(p, 'TV', 'editar-compra')
    for _ in range(2): p.click('[data-acao="parcelas"][data-delta="-1"]'); p.wait_for_timeout(200)
    salvar(p); l = lancs('TV'); ok(len(l) == 1 and (l[0]['valor'], l[0]['parcela'], l[0]['compra']) == (300, '', ''), 'vira uma compra à vista de R$ 300,00'); abrir(p, 'TV'); ok(opcoes(p) == ['Editar', 'Estornar', 'Apagar'], f'sem os botões de parcela ({opcoes(p)})')
    editar(p, 'Aluguel', 'mudar-adiante'); p.fill('[data-campo="obs"]', 'contrato novo'); salvar(p); ok(lancs('Aluguel', '2026-12')[0]['obs'] == 'contrato novo' and lancs('Aluguel', '2026-11')[0]['obs'] == '', 'a observação fica no mês tocado, e não no de antes'); c.close()

# 11. Mensal com fim que vira anual.
def parte_anual(nav):
    c, p = celular(nav); abrir(p, 'Seguro'); p.click('.folha [data-acao="ver-regra"]'); p.wait_for_selector('[data-acao="freq"]'); gravar(feito({'dados': recs('Seguro')[0]}, '2026-12-28')); atualizar(p); abrir(p, 'Seguro'); p.click('.folha [data-acao="ver-regra"]'); p.wait_for_selector('[data-acao="freq"]')
    tocar(p, '[data-acao="ate"][data-valor="data"]'); tocar(p, '[data-acao="freq"][data-valor="anual"]'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400); t = T(p, '#app')
    ok('Na anual, a próxima vez seria em 30/12/2027, depois do fim, em 30/06/2027' in t and recs('Seguro')[0]['frequencia'] == 'mensal', 'avisa e não grava'); foto(p, 'anual')
    tocar(p, '[data-acao="ate"][data-valor=""]'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(500)
    if p.query_selector('.folha .opcao'): p.locator('.folha .opcao').first.click()
    salvar_e_esperar(p); ok(any(r['frequencia'] == 'anual' and not r['fim'] for r in recs('Seguro')), 'sem fim, grava como anual'); c.close()

# 12. Sem internet: grava no celular e vai depois, sem repetir nada.
def parte_semrede(nav):
    c, p = celular(nav); c.set_offline(True); editar(p, 'Academia'); ligar(p); salvar(p); ir(p, 'recorrencias'); ok('Academia' in T(p, '.rec-mes') and not recs('Academia'), 'sem internet, já aparece no celular')
    c.set_offline(False); atualizar(p); p.wait_for_timeout(800); ok(len(recs('Academia')) == 1 and len(lancs('Academia')) == 1, 'com internet, vai uma recorrência e um lançamento'); c.close()

# 13. Nada cortado nas telas mudadas, no claro e no escuro.
def parte_largura(nav):
    gravar(avulso('Plano odontológico da família inteira', '2026-11-20', 12345.67, CARTAO, 'LLONGO'), avulso('Plano odontológico da família inteira', '2026-12-20', 12345.67, CARTAO, 'LLONGO2'))
    for larg, escuro in ((320, False), (360, True), (412, False)):
        c, p = celular(nav, largura=larg, escuro=escuro)
        def cabe(onde):
            ruins = p.evaluate("() => [...document.querySelectorAll('.tela *, .folha *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.fileira, .espelho, .medida') && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className + ' ' + (e.innerText || '').slice(0, 30)).slice(0, 5)")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not ruins, f'{larg} {onde}: cabe na tela ({ruins})')
        editar(p, 'Plano', mes=-1); cabe('editar'); ligar(p); cabe('repetindo'); foto(p, f'largura-{larg}', True); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400); cabe('pergunta'); foto(p, f'largura-{larg}-pergunta'); p.evaluate("import('./js/app.js').then(a => a.app.fecharFolha())"); p.wait_for_timeout(300)
        editar(p, 'Pagamento da fatura', mes=0); cabe('pagamento'); abrir(p, 'Filmes'); cabe('folha'); f = p.query_selector('.folha'); ok(f.evaluate('e => e.scrollHeight <= e.clientHeight + 1 || getComputedStyle(e).overflowY !== "visible"'), f'{larg}: a folha cabe ou rola'); c.close()

# 14. Sem travessão, sem palavra de programa e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); vistos = {}
    editar(p, 'Dentista', mes=-1); ligar(p); vistos['repete'] = T(p, '#app'); editar(p, 'Academia'); vistos['editar'] = T(p, '#app'); editar(p, 'Pagamento da fatura'); vistos['pagamento'] = T(p, '#app'); abrir(p, 'Filmes'); vistos['folha'] = T(p, '.folha'); p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(300); vistos['apagar'] = T(p, '.folha'); ir(p, 'mais'); vistos['mais'] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null', t)]
    ok(not ruins, f'nenhum travessão nem palavra de programa nas telas ({ruins})')
    ok(re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../js/config.js'), encoding='utf-8').read()).group(1) in vistos['mais'], 'Mais mostra a versão nova'); c.close()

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
