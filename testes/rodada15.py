# Conferência do pacote 10 (24/12): em quem deve a quem, a compra parcelada do
# casal conta toda no dia em que foi feita, numa linha só, e a previsão de cada um continua
# esperando o mês de cada parcela. Dados inventados. Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8795 node testes/servidor-local.js
# PARTE=antiga,lancar,compensa,muda,troca,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8795')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada15'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'antiga,lancar,compensa,muda,troca,largura,textos').split(',')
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

def parcelas(nome, d0, f0, total, n):
    c = cod('C')
    return [ins('lancamentos', linha_lanc(data=mais_meses(d0[:7], k) + d0[7:], nome=nome, categoria='Compras', valor=round(total / n, 2), conta=CARTAO,
        fatura=mais_meses(f0, k), parcela=f'{k + 1}/{n}', compra=c)) for k in range(n)]

def semear():
    ops = []
    for l in abas()['configuracoes']:
        if l['chave'] == 'data do ponto de partida':
            ops.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'})
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 6200), (CG, 'conta corrente', 'Geovana', 5600), ('VR Eduardo', 'VR', 'Eduardo', 0), ('VR Geovana', 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    ops.append(ins('cartoes', dict(nome='Cartão Geovana', dono='Geovana', limite=8000, fechamento=3, vencimento=10, contaPaga=CG, ativo='sim')))
    ops.append(ins('lancamentos', linha_lanc(data='2026-12-12', nome='Mercado', categoria='Alimentação', valor=480, conta=CG)))
    ops.append(ins('lancamentos', linha_lanc(data='2026-12-19', nome='Pizzaria', categoria='Lazer', valor=120, conta=CE)))
    ops.extend(parcelas('Geladeira', '2026-11-14', '2026-12', 3000, 10))
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def celular(nav, pessoa='Eduardo', largura=390, escuro=False):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR',
                          timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time('2026-12-23T15:00:00Z')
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

# No Lançar, a categoria é um botão com desenho; nas outras telas, uma lista.
def escolher(p, campo, valor):
    if campo == 'categoria' and p.query_selector('.cat-op'): p.click(f'.cat-op[data-nome="{valor}"]')
    else: p.select_option(f'[data-campo="{campo}"]', valor)
    p.wait_for_timeout(200)

def por_data(p, campo, valor):
    p.evaluate("""([c, v]) => { const e = document.querySelector(`[data-campo="${c}"]`); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }""", [campo, valor]); p.wait_for_timeout(200)

def mes_da_tela(p, mes):
    p.evaluate("m => { location.hash = '#/lancamentos'; }", mes); p.wait_for_timeout(400)
    for _ in range(30):
        t = p.inner_text('.mes-nav p').lower()
        nomes = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
        atual = f"{t.split()[-1]}-{nomes.index(t.split()[0]) + 1:02d}"
        if atual == mes: return
        p.click(f'.mes-nav [data-delta="{1 if atual < mes else -1}"]'); p.wait_for_timeout(250)

# Abre o Lançar e preenche o básico. "teclas" é o valor em centavos.
def lancar(p, nome, teclas, conta, vezes=1, categoria='Compras', de_quem=None):
    ir(p, 'inicio'); p.click('.barra .mais'); p.wait_for_timeout(450)
    p.keyboard.type(teclas)
    p.fill('[data-campo="nome"]', nome); p.locator('[data-campo="nome"]').blur(); p.wait_for_timeout(150)
    escolher(p, 'categoria', categoria); escolher(p, 'conta', conta)
    for _ in range(vezes - 1): p.click('[data-acao="parcelas"][data-delta="1"]')
    if de_quem: p.click(f'[data-acao="dequem"][data-valor="{de_quem}"]'); p.wait_for_timeout(200)

def salvar(p):
    p.click('.rodape-fixo [data-acao="salvar"]'); salvar_e_esperar(p)

# O que o Início e a tela dizem: "Você deve ao Eduardo R$ 1.320,00".
def no_inicio(p):
    ir(p, 'inicio'); return re.sub(r'^(?:[GE] )+| (?:Acertar|Ver)$', '', T(p, '.divida').replace('\n', ' '))

def linhas_da_tela(p):
    ir(p, 'divida'); return [re.sub(r'\s+', ' ', e.inner_text().replace('\xa0', ' ')).strip() for e in p.query_selector_all('.lista .item')]

def linha(p, nome):
    achadas = [l for l in linhas_da_tela(p) if nome in l]
    return achadas[0] if len(achadas) == 1 else achadas

def previsao(p, *meses):
    return p.evaluate("""async meses => { const { app } = await import('./js/app.js'), { R } = await import('./js/formato.js');
        return meses.map(m => R.saldoPrevisto(app.ctx, m, app.pessoa)); }""", list(meses))

DEZ_A_MAR = ('2026-12', '2027-01', '2027-02', '2027-03')

# 1. A que já estava na planilha: 10x de R$ 300, de 14/11, com duas parcelas que já chegaram.
def parte_antiga(nav):
    c, e = celular(nav); c2, g = celular(nav, 'Geovana')
    # Metade de 3.000, mais metade de 120, menos metade de 480.
    ok(no_inicio(e) == 'A Geovana deve a você R$ 1.320,00', f'Início do Eduardo: a compra inteira conta ({no_inicio(e)!r})')
    ok(no_inicio(g) == 'Você deve ao Eduardo R$ 1.320,00', f'Início da Geovana: o mesmo número ({no_inicio(g)!r})')
    l = linha(e, 'Geladeira')
    ok(isinstance(l, str) and '10x' in l and 'você pagou, metade é dela' in l and '+ R$ 1.500,00' in l and '14/11' in l, f'uma linha só, com 10x, o valor inteiro e o dia da compra ({l})')
    foto(e, 'eduardo', True)
    l = linha(g, 'Geladeira')
    ok('ele pagou, metade é sua' in l and 'R$ 1.500,00' in l and '14/11' in l, f'na Geovana, a mesma linha ({l})'); foto(g, 'geovana', True)
    ok('a compra parcelada conta inteira no dia em que foi feita' in T(e, '#app'), 'a tela diz que a parcelada conta inteira')
    ir(e, 'divida'); e.click('.lista .item:has-text("Geladeira")'); e.wait_for_timeout(350)
    ok('Geladeira' in T(e, '.folha') and e.query_selector('.folha [data-acao="editar-compra"]') is not None, 'tocar na linha abre a compra, com Editar a compra inteira')
    # A previsão de cada um: a Geovana paga 150 por mês da geladeira, e não 1.200 agora.
    v = previsao(g, *DEZ_A_MAR); ok([a - b for a, b in zip(v, v[1:])] == [15000] * 3, f'o previsto da Geovana desce R$ 150 por mês ({v})')
    c.close(); c2.close()

# 2. Lançar uma parcelada pelo app, no cartão de cada um, e uma que é só de um.
def parte_lancar(nav):
    c, e = celular(nav); c2, g = celular(nav, 'Geovana')
    antes = previsao(g, *DEZ_A_MAR)
    lancar(e, 'Sofá', '240000', CARTAO, 12); salvar(e)
    ok(len(lancs('Sofá')) == 12, 'planilha: continua uma linha por parcela')
    ok(no_inicio(e) == 'A Geovana deve a você R$ 2.520,00', f'12x de R$ 200 somam R$ 1.200 na hora ({no_inicio(e)!r})')
    atualizar(g); ok(no_inicio(g) == 'Você deve ao Eduardo R$ 2.520,00', 'e chega igual à Geovana')
    depois = previsao(g, *DEZ_A_MAR)
    ok([a - d for a, d in zip(antes, depois)] == [10000, 20000, 30000, 40000], f'o previsto dela cai R$ 100 por mês, e não R$ 1.200 agora ({[a - d for a, d in zip(antes, depois)]})')
    lancar(g, 'Cama', '300000', 'Cartão Geovana', 6); salvar(g)
    ok(no_inicio(g) == 'Você deve ao Eduardo R$ 1.020,00', f'no cartão dela, desconta a metade inteira ({no_inicio(g)!r})')
    ok('você pagou, metade é dele' in linha(g, 'Cama') and '6x' in linha(g, 'Cama'), f"a linha da Cama ({linha(g, 'Cama')})")
    lancar(e, 'Tênis', '60000', CARTAO, 6, de_quem='Eduardo'); salvar(e); atualizar(e)
    ok(no_inicio(e) == 'A Geovana deve a você R$ 1.020,00' and linha(e, 'Tênis') == [], 'a que é só do Eduardo não entra')
    lancar(e, 'Vaso', '10000', CARTAO, 3); salvar(e)
    ok('metade é dela' in linha(e, 'Vaso') and re.search(r'R\$ (49,9[89]|50,0[01])', linha(e, 'Vaso')), f"centavo que sobra na parcela não atrapalha o texto ({linha(e, 'Vaso')})")
    c.close(); c2.close()

# 3. Compensar pagando a próxima, que é para o que o número serve.
def parte_compensa(nav):
    c, g = celular(nav, 'Geovana')
    lancar(g, 'Passagens', '264000', CG, categoria='Lazer'); salvar(g)
    ok(no_inicio(g) == 'Ninguém deve nada a ninguém R$ 0,00', f'pagar R$ 2.640 do casal zera os R$ 1.320 ({no_inicio(g)!r})')
    p = previsao(g, *DEZ_A_MAR)
    ok(p == [p[0]] * 4 and p[0] == 560000 - 48000 - 264000, f'e nada volta para o previsto dela nos meses seguintes ({p})')
    ir(g, 'divida'); ok(g.query_selector('[data-acao="acertar"]') is None, 'sem dívida, não há Pix para registrar')
    c.close()

# 4. Editar, apagar uma parcela, estornar e acertar.
def parte_muda(nav):
    c, e = celular(nav)
    ir(e, 'divida'); e.click('.lista .item:has-text("Geladeira")'); e.wait_for_timeout(350); e.click('.folha [data-acao="editar-compra"]'); e.wait_for_timeout(500)
    e.fill('[data-campo="valor"]', '200000'); e.dispatch_event('[data-campo="valor"]', 'input'); salvar(e)
    ok(no_inicio(e) == 'A Geovana deve a você R$ 820,00', f'mudar a compra para R$ 2.000 muda a dívida inteira ({no_inicio(e)!r})')
    ultima = lancs('Geladeira')[-1]
    gravar({'aba': 'lancamentos', 'tipo': 'apagar', 'chave': ultima['codigo'], 'dados': {}, 'fp': ultima['_fp']}); atualizar(e)
    ok(no_inicio(e) == 'A Geovana deve a você R$ 720,00', f'apagar uma parcela que ainda vem tira só a metade dela ({no_inicio(e)!r})')
    primeira = lancs('Geladeira')[0]
    gravar({'aba': 'lancamentos', 'tipo': 'apagar', 'chave': primeira['codigo'], 'dados': {}, 'fp': primeira['_fp']}); atualizar(e)
    ok(no_inicio(e) == 'A Geovana deve a você R$ 620,00' and '14/11' in linha(e, 'Geladeira'), f"sem a primeira parcela, a compra continua em 14/11 ({linha(e, 'Geladeira')})")
    gravar(ins('lancamentos', linha_lanc(data='2026-12-22', nome='Geladeira', categoria='Compras', valor=-1600, conta=CARTAO, fatura='2027-01', obs='estorno'))); atualizar(e)
    ok(no_inicio(e) == 'Você deve à Geovana R$ 180,00', f'o estorno da compra inteira tira tudo de uma vez ({no_inicio(e)!r})')
    ir(e, 'divida'); e.click('[data-acao="acertar"]'); e.wait_for_timeout(500)
    ok('180,00' in e.input_value('[data-campo="valor"]'), 'Registrar o Pix já vem com o valor'); salvar(e)
    ok(no_inicio(e).startswith('Ninguém deve nada a ninguém'), 'e o acerto zera')
    c.close()

# 5. Parcelada de antes do ponto de partida, e com data que ainda vai chegar.
def parte_troca(nav):
    gravar(*parcelas('TV', '2026-09-20', '2026-10', 2000, 10)); gravar(*parcelas('Tapete', '2026-12-28', '2027-01', 1000, 5))
    c, e = celular(nav)
    ok(no_inicio(e) == 'A Geovana deve a você R$ 1.320,00', f'a de antes de 01/11 e a de 28/12 não mexem hoje ({no_inicio(e)!r})')
    ok(linha(e, 'TV') == [] and linha(e, 'Tapete') == [], 'nem aparecem na lista')
    ir(e, 'ponto'); e.wait_for_timeout(300); ok(e.evaluate("fetch('./js/telas/ponto.js').then(r => r.text()).then(t => t.includes('Em quem deve a quem, nenhuma entra'))"), 'o ponto de partida explica a de antes da troca')
    c.close()

# 6. Cabe em telas estreitas, no claro e no escuro.
def parte_largura(nav):
    gravar(*parcelas('Móveis planejados do quarto e da sala', '2026-12-20', '2027-01', 36000, 48))
    for larg, escuro in ((320, False), (360, True), (412, False)):
        c, p = celular(nav, largura=larg, escuro=escuro); l = linha(p, 'Móveis planejados')
        ok(p.evaluate('document.documentElement.scrollWidth') <= larg and '48x' in l and 'R$ 18.000,00' in l, f'{larg}: a lista cabe ({l})')
        cortados = p.evaluate("() => [...document.querySelectorAll('.lista .valor, .lista .tag')].filter(e => e.getBoundingClientRect().right > innerWidth || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.innerText)")
        ok(not cortados, f'{larg}: nenhum valor nem etiqueta cortado ({cortados})'); foto(p, f'largura-{larg}', True); c.close()

# 7. Sem travessão, e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); ir(p, 'divida'); tela = T(p, '#app'); ir(p, 'mais'); mais = T(p, '#app')
    ok(not re.search('[\u2013\u2014\u2015]|--', tela), 'nenhum travessão na tela')
    ok(re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../js/config.js'), encoding='utf-8').read()).group(1) in mais, 'Mais mostra a versão nova')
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
