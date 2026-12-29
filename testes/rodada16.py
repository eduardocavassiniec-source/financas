# Conferência do pacote 11 (24/12): as entradas previstas de volta aos meses que ainda vêm,
# com o Confirmar, e a barra do VR, que tem o tamanho do que entrou e é comida por cada
# gasto. Dados inventados. Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8796 node testes/servidor-local.js
# PARTE=entradas,atual,confirmar,barra,extras,comida,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8796')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada16'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'entradas,atual,confirmar,barra,extras,comida,largura,textos').split(',')
HOJE = '2026-12-23'
resultados, erros = [], []

def pedir(corpo):
    corpo = dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo)
    req = urllib.request.Request(RAIZ + '/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def abas():
    return {k: v['linhas'] for k, v in pedir({'acao': 'ler', 'grupos': {}})['abas'].items()}

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

CE, CG, VE, VG, CARTAO = 'Conta Eduardo', 'Conta Geovana', 'VR Eduardo', 'VR Geovana', 'Cartão Eduardo'
conta_de, regras = {'n': 0}, {}

def cod(prefixo):
    conta_de['n'] += 1
    return prefixo + 'TESTE' + str(conta_de['n']).zfill(3)

def ins(aba, d):
    return {'aba': aba, 'tipo': 'inserir', 'chave': d.get('codigo') or d.get('nome'), 'dados': d, 'grupo': 'semente'}

def lanc(**o):
    l = dict(codigo=cod('L'), tipo='despesa', destino='', fatura='', deQuem='Casal', situacao='efetivado', parcela='', compra='', recorrencia='', obs='', categoria='')
    l.update(o)
    if l['tipo'] in ('despesa', 'receita'):
        e = round(l['valor'] * {'Casal': .5, 'Eduardo': 1, 'Geovana': 0}[l['deQuem']], 2)
        l.setdefault('parteE', e); l.setdefault('parteG', round(l['valor'] - e, 2))
    else:
        l['parteE'] = l['parteG'] = l['deQuem'] = ''
    return ins('lancamentos', l)

def rec(chave, **o):
    r = dict(codigo=cod('R'), tipo='despesa', deQuem='Casal', pctE=50, frequencia='mensal', fim='', valorE='fixo', anterior='', lancadaAte='', obs='', automatica='não')
    r.update(o); regras[chave] = r['codigo']
    return ins('recorrencias', r)

def gravar(ops):
    r = pedir({'acao': 'gravar', 'ops': [dict(o, grupo='teste') for o in ops], 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def gasto_vr(conta, data, valor, nome='Mercado'):
    return lanc(data=data, nome=nome, categoria='Alimentação', valor=valor, conta=conta)

def entra_vr(conta, data, valor, nome='VR', recorrencia=''):
    return lanc(data=data, nome=nome, tipo='receita', categoria='VR', valor=valor, conta=conta, deQuem='Eduardo' if conta == VE else 'Geovana', recorrencia=recorrencia)

# Dois salários e dois VR, um deles entrando sozinho. Em dezembro o VR do Eduardo tem três
# gastos (300, 200 e 100 de 800) e o da Geovana, nenhum.
def semear():
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST'))
    hora(HOJE + 'T09:00:00')
    ops = []
    for l in abas()['configuracoes']:
        if l['chave'] == 'data do ponto de partida':
            ops.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'})
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 6200), (CG, 'conta corrente', 'Geovana', 5600), (VE, 'VR', 'Eduardo', 0), (VG, 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    ops += [rec('salE', nome='Salário', tipo='receita', categoria='Salário', conta=CE, deQuem='Eduardo', pctE='', inicio='2026-12-05', valor=5400, valorE='estimado'),
            rec('salG', nome='Salário', tipo='receita', categoria='Salário', conta=CG, deQuem='Geovana', pctE='', inicio='2026-12-28', valor=4300),
            rec('vrE', nome='VR', tipo='receita', categoria='VR', conta=VE, deQuem='Eduardo', pctE='', inicio='2026-12-02', valor=800),
            rec('vrG', nome='VR', tipo='receita', categoria='VR', conta=VG, deQuem='Geovana', pctE='', inicio='2026-12-02', valor=700, automatica='sim', lancadaAte='2026-12-02'),
            rec('alug', nome='Aluguel', categoria='Moradia', conta=CE, inicio='2027-01-10', valor=2900),
            rec('plano', nome='Plano de saúde', categoria='Saúde', conta=CG, inicio='2027-01-08', valor=890)]
    ops += [lanc(data='2026-12-05', nome='Salário', tipo='receita', categoria='Salário', valor=5400, conta=CE, deQuem='Eduardo', recorrencia=regras['salE']),
            entra_vr(VE, '2026-12-02', 800, recorrencia=regras['vrE']), entra_vr(VG, '2026-12-02', 700, recorrencia=regras['vrG']),
            gasto_vr(VE, '2026-12-04', 300), gasto_vr(VE, '2026-12-11', 200), gasto_vr(VE, '2026-12-19', 100, 'Padaria')]
    gravar(ops)

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, dia=HOJE, parado=False):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR',
                          timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light', reduced_motion='reduce' if parado else 'no-preference')
    ctx.clock.set_fixed_time(dia + 'T15:00:00Z')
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

def outro_dia(p, dia):
    hora(dia + 'T09:00:00'); p.context.clock.set_fixed_time(dia + 'T15:00:00Z'); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(900)

def ir(p, rota):
    p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(450)

def atualizar(p):
    ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1500)

def visao(p, qual):
    p.click(f'.mes-visao [data-acao="visao"][data-valor="{qual}"]'); p.wait_for_timeout(350)

def mes(p, delta):
    for _ in range(abs(delta)): p.click(f'.mes-nav [data-delta="{1 if delta > 0 else -1}"]'); p.wait_for_timeout(300)

def T(p, sel):
    return re.sub(r'\s*\n\s*', '\n', p.inner_text(sel)).replace('\xa0', ' ')

def fechar(p):
    p.evaluate("document.querySelector('.fundo-folha').click()"); p.wait_for_timeout(350)

def foto(p, nome, inteira=False):
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)

def cent(txt):
    m = re.search(r'([-\u2212]?)\s*R\$\s*([\d.]+),(\d\d)', txt.replace('\xa0', ' '))
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

# Um bloco do que falta: o título, o total e as linhas, cada uma numa frase só.
# "qual" é Receber ou Pagar.
def bloco(p, qual):
    b = p.query_selector(f'[data-falta="{qual}"]')
    if not b: return None
    return {'titulo': b.query_selector('h2').inner_text(), 'total': cent(b.query_selector('.titulo-lado .num').inner_text()),
            'linhas': [' '.join(e.inner_text().split()) for e in b.query_selector_all('.falta')],
            'botoes': [e.inner_text() for e in b.query_selector_all('.falta .pilula')]}

def ordem(p):
    return [e.inner_text() for e in p.query_selector_all('.faltam h2')]

# 1. As entradas que ainda vão chegar, num mês que ainda vem.
def parte_entradas(nav):
    c, p = celular(nav)
    mes(p, 1); b, pagar = bloco(p, 'Receber'), bloco(p, 'Pagar')
    ok(ordem(p) == ['Entradas de janeiro', 'Contas de janeiro'], f'janeiro: as entradas voltam, antes das contas ({ordem(p)})')
    ok(b and b['linhas'] == [f'dia 2 VR R$ 800,00 {VE} Confirmar', f'dia 2 VR R$ 700,00 entra sozinha {VG}', f'dia 5 Salárioestimado R$ 5.400,00 {CE} Confirmar', f'dia 28 Salário R$ 4.300,00 {CG} Confirmar'],
       f'os dois salários e os dois VR, na ordem do dia, cada um com a conta dele ({b and b["linhas"]})')
    entra = cent(T(p, '[aria-label="Entrou e saiu"] .entrou-saiu p:first-child'))
    ok(b['total'] == 1120000 == entra, f"o total das entradas é o mesmo do Deve entrar ({b['total']}, {entra})")
    ok(b['botoes'] == ['Confirmar'] * 3, f"quem espera confirmação tem o botão; o que entra sozinho, não ({b['botoes']})")
    ok(pagar['titulo'] == 'Contas de janeiro' and pagar['botoes'] == [] and pagar['total'] == 379000, f'as contas do mês que vem continuam como estavam, sem botão ({pagar})'); foto(p, 'janeiro', True)
    # Na visão Eu, só o que entra para a pessoa.
    visao(p, 'eu'); b = bloco(p, 'Receber')
    ok(b['linhas'] == [f'dia 2 VR R$ 800,00 {VE} Confirmar', f'dia 5 Salárioestimado R$ 5.400,00 {CE} Confirmar'] and b['total'] == 620000, f"visão Eu: só o VR e o salário do Eduardo ({b['linhas']})")
    visao(p, 'casal'); mes(p, 2)
    b = bloco(p, 'Receber'); ok(b and b['titulo'] == 'Entradas de março' and len(b['linhas']) == 4 and b['total'] == 1120000, f"março também, três meses à frente ({b and b['titulo']})")
    # Tocar na linha abre o lançamento, com as opções de sempre.
    p.click('[data-falta="Receber"] .falta:has-text("4.300,00") .meio'); p.wait_for_timeout(350); t = T(p, '.folha')
    ok('Confirmar a entrada' in t and 'Mudar só este mês' in t and 'recebeu' not in t, f'tocar na linha abre o lançamento, e o Confirmar fala do que ainda vai entrar ({t[:120]!r})')
    fechar(p); mes(p, -4)
    ok(bloco(p, 'Receber') is None and bloco(p, 'Pagar') is None, 'novembro, que já passou, não lista entradas')
    c.close()

# 2. No mês de hoje, o que entra sozinho aparece até o dia dele.
def parte_atual(nav):
    gravar([rec('vale', nome='Vale', tipo='receita', categoria='Salário', conta=CG, deQuem='Geovana', pctE='', inicio='2026-12-27', valor=250, automatica='sim', lancadaAte='2026-12-23')])
    c, p = celular(nav); b = bloco(p, 'Receber')
    ok(ordem(p) == ['Falta receber'] and b['linhas'] == [f'dia 27 Vale R$ 250,00 entra sozinha {CG}', f'dia 28 Salário R$ 4.300,00 {CG} Recebi'],
       f'dezembro: o que ainda vai entrar, também o que entra sozinho ({b["linhas"]})')
    entra = T(p, '[aria-label="Entrou e saiu"] .entrou-saiu p:first-child small:first-of-type')
    ok(cent(entra) == b['total'] == 455000, f"o total é o mesmo do que ainda não entrou ({b['total']}, {entra!r})")
    outro_dia(p, '2026-12-27'); b = bloco(p, 'Receber')
    ok(b['linhas'] == [f'dia 28 Salário R$ 4.300,00 recebe amanhã {CG} Recebi'], f"no dia dele, o que entra sozinho sai da lista, porque entrou ({b['linhas']})")
    outro_dia(p, '2026-12-30'); b = bloco(p, 'Receber')
    ok(b['linhas'] == [f'dia 28 Salário R$ 4.300,00 era para 28/12 {CG} Recebi'], f"o que esperava confirmação continua, atrasado ({b['linhas']})")
    c.close()

# 3. Confirmar antes, com outro valor: fica na lista até o dia, sem botão.
def parte_confirmar(nav):
    c, p = celular(nav); mes(p, 1)
    p.click(f'[data-falta="Receber"] .falta:has-text("{VE}") .pilula'); p.wait_for_timeout(400); t = T(p, '.folha')
    ok('Confirmar a entrada' in t and 'Quando entra' in t and 'recebeu' not in t and 'entrou' not in t, f'a folha fala do que ainda vai entrar ({t!r})')
    ok(p.input_value('.folha [data-folha="valor"]') == '800,00' and p.input_value('.folha [data-folha="data"]') == '2027-01-02', 'com o valor e a data da recorrência')
    foto(p, 'confirmar'); p.fill('.folha [data-folha="valor"]', '83550'); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(1700)
    b = bloco(p, 'Receber')
    ok(b['linhas'][0] == f'dia 2 VR R$ 700,00 entra sozinha {VG}' or b['linhas'][0] == f'dia 2 VR R$ 835,50 já confirmada {VE}', 'as do mesmo dia vêm primeiro')
    ok(f'dia 2 VR R$ 835,50 já confirmada {VE}' in b['linhas'] and b['total'] == 1123550 and b['botoes'] == ['Confirmar'] * 2, f"a confirmada fica na lista, com o valor novo, sem botão, e o total acompanha ({b})")
    linha = [l for l in abas()['lancamentos'] if l['nome'] == 'VR' and l['data'] == '2027-01-02']
    ok(len(linha) == 1 and linha[0]['situacao'] == 'efetivado' and linha[0]['valor'] == 835.5 and linha[0]['recorrencia'] == regras['vrE'], f'e vira um lançamento só, no dia dela ({linha})')
    ir(p, 'inicio'); mes(p, -1); ok('200,00' in T(p, f'.vr-uso:has-text("{VE}") strong'), f"o saldo do VR de hoje não muda antes do dia ({T(p, '.vrs')!r})")
    # A despesa confirmada antes também: "Quando sai".
    mes(p, 1); p.click('[data-falta="Pagar"] .falta:has-text("Aluguel") .meio'); p.wait_for_timeout(350)
    ok('Confirmar a conta' in T(p, '.folha'), 'numa conta que ainda vai vencer, a folha diz Confirmar a conta')
    p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(350); ok('Quando sai' in T(p, '.folha') and 'pagou' not in T(p, '.folha'), 'e pergunta quando sai'); fechar(p)
    # No dia, o crédito novo zera a sobra.
    outro_dia(p, '2027-01-02'); ok('835,50' in T(p, f'.vr-uso:has-text("{VE}") strong') and 'nada gasto ainda' in T(p, f'.vr-uso:has-text("{VE}")'), f"em 02/01 o VR vale o que foi confirmado, sem a sobra ({T(p, '.vrs')!r})")
    # No mês de hoje a folha continua falando do que já aconteceu.
    p.click('[data-falta="Receber"] .falta:has-text("4.300,00") .meio'); p.wait_for_timeout(350); p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(350); t = T(p, '.folha')
    ok('Confirmar que recebeu' in t and 'Quando entrou' in t, f'na entrada de hoje, a folha é a de sempre ({t[:60]!r})')
    c.close()

# As medidas da barra de uma conta: o verde e cada pedaço, em centésimos da largura.
def medidas(p, conta):
    return p.evaluate("""c => { const b = [...document.querySelectorAll('.barra-vr')].find(x => x.dataset.conta === c), t = b.getBoundingClientRect(), r = b.querySelector('.resta');
        const m = e => { const q = e.getBoundingClientRect(); return [Math.round((q.left - t.left) / t.width * 1000) / 10, Math.round(q.width / t.width * 1000) / 10]; };
        return { rotulo: b.getAttribute('aria-label'), verde: r ? m(r) : null, pedacos: [...b.querySelectorAll('i')].map(e => [m(e)[0], m(e)[1], e.className]), cresce: [...b.querySelectorAll('i')].map(e => +e.style.flexGrow), largura: Math.round(t.width) }; }""", conta)

def texto_vr(p, conta):
    return ' '.join(T(p, f'.vr-uso:has(.barra-vr[data-conta="{conta}"])').split())

# 4. A barra tem o tamanho do que entrou, e cada pedaço é um gasto.
def parte_barra(nav):
    c, p = celular(nav, parado=True); m = medidas(p, VE)
    ok(texto_vr(p, VE) == f'{VE} R$ 200,00 gastou R$ 600,00 de R$ 800,00', f'diz quanto resta, quanto foi gasto e de quanto ({texto_vr(p, VE)!r})')
    ok(m['rotulo'] == '75% usado' and abs(m['verde'][1] - 25) < 1 and m['verde'][0] == 0, f'o verde é o que resta, um quarto da barra ({m})')
    ok(m['cresce'] == [10000, 20000, 30000], f"um pedaço por gasto, do mais novo, ao lado do verde, para o mais antigo ({m['cresce']})")
    ok(abs(m['pedacos'][0][1] - 12.5) < 1.2 and abs(m['pedacos'][2][1] - 37.5) < 1.2 and abs(sum(m['pedacos'][-1][:2]) - 100) < .3, f"cada um do tamanho do gasto, até o fim da barra ({m['pedacos']})")
    g = medidas(p, VG)
    ok(g['pedacos'] == [] and g['verde'] == [0, 100] and texto_vr(p, VG) == f'{VG} R$ 700,00 nada gasto ainda', f'sem gasto, a barra é toda verde ({g}, {texto_vr(p, VG)!r})')
    ok(T(p, '[aria-label="VR"] h2') == 'VR até 02/01', 'o título diz até quando vale'); p.query_selector('[aria-label="VR"]').scroll_into_view_if_needed(); foto(p, 'barra')
    # Mais um gasto: o verde encolhe e o pedaço novo entra ao lado dele.
    gravar([gasto_vr(VE, '2026-12-22', 80, 'Feira')]); atualizar(p); ir(p, 'inicio'); m = medidas(p, VE)
    ok(m['cresce'] == [8000, 10000, 20000, 30000] and abs(m['verde'][1] - 15) < 1, f'gasto novo: mais um pedaço, e o verde fica com 15% ({m})')
    # Estorno: devolve o último pedaço, e não aumenta o crédito.
    gravar([lanc(data='2026-12-22', nome='Feira', categoria='Alimentação', valor=-80, conta=VE, obs='estorno')]); atualizar(p); ir(p, 'inicio'); m = medidas(p, VE)
    ok(m['cresce'] == [10000, 20000, 30000] and texto_vr(p, VE).endswith('gastou R$ 600,00 de R$ 800,00'), f'estorno: o pedaço some e o verde volta ({m})')
    # Passou do crédito: o que passou fica vermelho, e o saldo, negativo.
    gravar([gasto_vr(VE, '2026-12-23', 300, 'Ceia')]); atualizar(p); ir(p, 'inicio'); m = medidas(p, VE)
    ok(m['verde'] is None and m['cresce'] == [10000, 20000, 10000, 20000, 30000] and m['pedacos'][0][2] == 'passou' and m['rotulo'] == '100% usado', f'passou: sem verde, e os R$ 100 a mais em vermelho ({m})')
    ok('100,00' in texto_vr(p, VE) and p.query_selector('.vr-uso strong.negativo') is not None, f'o saldo aparece negativo ({texto_vr(p, VE)!r})'); p.query_selector('[aria-label="VR"]').scroll_into_view_if_needed(); foto(p, 'passou')
    # Muitos gastos: os mais antigos se juntam, e a conta continua certa.
    gravar([gasto_vr(VG, f'2026-12-{3 + k // 4:02d}', 5 + k % 7, 'Café') for k in range(60)]); atualizar(p); ir(p, 'inicio'); g = medidas(p, VG)
    soma = sum(5 + k % 7 for k in range(60)) * 100
    ok(sum(g['cresce']) == soma and len(g['cresce']) < 42 and min(x[1] for x in g['pedacos']) * g['largura'] / 100 >= 1.9, f"60 gastos: os antigos viram um pedaço só, nenhum some ({len(g['cresce'])} pedaços)")
    ok(abs(g['verde'][1] - (70000 - soma) / 700) < 1.2, f"e o verde continua sendo o que resta ({g['verde']}, {(70000 - soma) / 700:.1f}%)")
    # Em Contas, a mesma barra.
    ir(p, 'contas'); ok(medidas(p, VE)['cresce'] == [10000, 20000, 10000, 20000, 30000] and texto_vr(p, VE).endswith('gastou R$ 900,00 de R$ 800,00'), 'Contas mostra a mesma barra'); foto(p, 'contas')
    c.close()

# 5. Cesta, vale ou outro crédito soma ao que havia. O VR do mês zera a sobra do Eduardo
# (parte entradas) e, desde o pacote 17, soma à da Geovana.
def parte_extras(nav):
    gravar([gasto_vr(VG, '2026-12-10', 500), entra_vr(VG, '2026-12-20', 350, 'Cesta')])
    c, p = celular(nav, 'Geovana', parado=True)
    ok(texto_vr(p, VG) == f'{VG} R$ 550,00 gastou R$ 500,00 de R$ 1.050,00', f'a cesta soma: 700 mais 350, menos os 500 gastos ({texto_vr(p, VG)!r})')
    ok(abs(medidas(p, VG)['verde'][1] - 550 / 10.5) < 1, 'e a barra cresce com ela'); ok(T(p, '[aria-label="VR"] h2') == 'VR até 02/01', 'a data continua sendo a do VR de janeiro')
    ir(p, 'contas'); p.click(f'.vr-uso:has-text("{VG}")'); p.wait_for_timeout(400)
    ok('Cesta' in T(p, '#app') and 'Padaria' not in T(p, '#app'), 'tocar na barra em Contas abre os lançamentos dela, com a cesta'); foto(p, 'extras'); ir(p, 'inicio')
    outro_dia(p, '2027-01-02')
    ok(texto_vr(p, VG) == f'{VG} R$ 1.250,00 nada gasto ainda, com R$ 550,00 de dezembro', f'em 02/01 o VR do mês soma à sobra, e a barra recomeça cheia ({texto_vr(p, VG)!r})')
    # Um extra antes do VR do mês soma ao mês dele: só o dia do VR recomeça a barra.
    gravar([gasto_vr(VG, '2027-01-05', 650), entra_vr(VG, '2027-02-01', 90, 'Vale')]); outro_dia(p, '2027-02-01')
    ok(texto_vr(p, VG).startswith(f'{VG} R$ 690,00 gastou R$ 650,00 de R$ 1.340,00, com R$ 550,00 de dezembro'), f'na véspera do VR, o vale soma ao que havia ({texto_vr(p, VG)!r})')
    outro_dia(p, '2027-02-02'); ok(' R$ 1.390,00 nada gasto ainda, com R$ 690,00 de janeiro' in texto_vr(p, VG), f'e no dia do VR a sobra passa, com o vale junto ({texto_vr(p, VG)!r})')
    c.close()

GUARDADO = "c => localStorage.getItem('financas:vr:' + c)"
CARA = "c => { const b = [...document.querySelectorAll('.barra-vr')].find(x => x.dataset.conta === c), v = b.querySelector('b'); return { novo: +b.dataset.novo, verde: !!v, animando: v ? v.getAnimations().length : 0 }; }"

def ate_o_vr(p):
    p.evaluate("""document.querySelector('[aria-label="VR"]').scrollIntoView({ block: 'center' })"""); p.wait_for_timeout(200)

# 6. Os gastos comem a barra na frente da pessoa, uma vez cada.
def parte_comida(nav):
    c, p = celular(nav); v = p.evaluate(CARA, VE)
    ok(v == {'novo': 60000, 'verde': True, 'animando': 0} and p.evaluate(GUARDADO, VE) is None, f'fora da tela, a barra espera ({v})')
    ok(p.evaluate(CARA, VG) == {'novo': 0, 'verde': False, 'animando': 0}, 'a barra sem gasto não tem o que comer')
    ate_o_vr(p); v = p.evaluate(CARA, VE); ok(v['animando'] == 1, f'chegando à tela, os gastos começam a comer ({v})')
    q = p.evaluate("""c => { const b = [...document.querySelectorAll('.barra-vr')].find(x => x.dataset.conta === c), v = b.querySelector('b'), a = v.getAnimations()[0], t = b.getBoundingClientRect(), r = b.querySelector('.resta').getBoundingClientRect();
        a.pause(); const { delay, duration } = a.effect.getTiming(), onde = [0, .2, .33, .53, .66, .86, 1].map(k => { a.currentTime = delay + duration * Math.min(k, .999); return Math.round((v.getBoundingClientRect().right - t.left) / t.width * 1000) / 10; });
        a.currentTime = delay; a.play(); return { onde, duration, fim: Math.round((r.right - t.left) / t.width * 1000) / 10 }; }""", VE)
    ok(q['onde'][0] >= 100 and all(a >= b for a, b in zip(q['onde'], q['onde'][1:])) and abs(q['onde'][-1] - q['fim']) < 1 and q['duration'] == 510, f'o verde começa inteiro e encolhe uma mordida por gasto, até o que resta ({q})')
    p.wait_for_timeout(1300); v = p.evaluate(CARA, VE)
    ok(not v['verde'] and p.evaluate(GUARDADO, VE) == '2026-12-02|60000', f'no fim fica a barra de sempre, e o celular guarda o que já mostrou ({v}, {p.evaluate(GUARDADO, VE)})')
    ir(p, 'contas'); v = p.evaluate(CARA, VE); ok(v == {'novo': 0, 'verde': False, 'animando': 0}, f'em outra tela, não repete ({v})')
    ir(p, 'inicio'); ok(p.evaluate(CARA, VE)['novo'] == 0, 'nem voltando ao Início')
    # Só o gasto novo é comido da próxima vez.
    gravar([gasto_vr(VE, '2026-12-23', 80, 'Feira')]); atualizar(p); ir(p, 'inicio'); v = p.evaluate(CARA, VE)
    ok(v['novo'] == 8000 and v['verde'], f'gasto novo: só ele falta mostrar ({v})')
    ate_o_vr(p); q = p.evaluate("""c => { const b = [...document.querySelectorAll('.barra-vr')].find(x => x.dataset.conta === c), v = b.querySelector('b'), a = v.getAnimations()[0], t = b.getBoundingClientRect();
        a.pause(); a.currentTime = 0; const x = Math.round((v.getBoundingClientRect().right - t.left) / t.width * 1000) / 10; a.play(); return [x, a.effect.getTiming().duration]; }""", VE)
    ok(abs(q[0] - 25) < 1.2 and q[1] == 170, f'e a mordida começa de onde a barra estava, em 25% ({q})'); p.wait_for_timeout(1000)
    ok(p.evaluate(GUARDADO, VE) == '2026-12-02|68000', 'o celular guarda de novo')
    # Estorno não anima, e o crédito novo recomeça.
    gravar([lanc(data='2026-12-23', nome='Feira', categoria='Alimentação', valor=-80, conta=VE, obs='estorno')]); atualizar(p); ir(p, 'inicio')
    ok(p.evaluate(CARA, VE) == {'novo': 0, 'verde': False, 'animando': 0} and p.evaluate(GUARDADO, VE) == '2026-12-02|60000', f'estorno: a barra volta sem mordida ({p.evaluate(GUARDADO, VE)})')
    gravar([entra_vr(VE, '2027-01-02', 800, recorrencia=regras['vrE']), gasto_vr(VE, '2027-01-03', 120)]); outro_dia(p, '2027-01-03'); v = p.evaluate(CARA, VE)
    ok(v['novo'] == 12000 and v['verde'], f'com o VR de janeiro, conta só os gastos dele ({v})'); c.close()
    # Quem pediu menos movimento no celular não vê a animação.
    c, p = celular(nav, 'Geovana', parado=True, dia='2027-01-03'); v = p.evaluate(CARA, VE)
    ok(not v['verde'] and p.evaluate(GUARDADO, VE) == '2027-01-02|12000', f'com menos movimento, a barra já aparece comida ({v}, {p.evaluate(GUARDADO, VE)})'); c.close()

# 7. Cabe em telas estreitas, no claro e no escuro, com nomes compridos.
def parte_largura(nav):
    gravar([gasto_vr(VG, f'2026-12-{3 + k:02d}', 12.5, 'Café') for k in range(20)])
    for larg, escuro in ((320, False), (320, True), (360, True), (390, False), (412, False)):
        c, p = celular(nav, largura=larg, escuro=escuro, parado=True); foto(p, f'inicio-{larg}-{"escuro" if escuro else "claro"}', True)
        for onde in ('dezembro', 'janeiro'):
            if onde == 'janeiro': mes(p, 1)
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg, f'{larg}, {onde}: nada passa da largura')
            contas = p.evaluate("() => [...document.querySelectorAll('.falta.entra .onde')].map(e => [e.innerText, e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= e.closest('.meio').getBoundingClientRect().right + 1])")
            ok(contas and all(x[1] for x in contas), f'{larg}, {onde}: nas entradas, a conta aparece inteira ({contas})')
            # O ponto que separa nunca sobra no começo de uma linha: ele fica fora da margem, escondido.
            soltos = p.evaluate("() => [...document.querySelectorAll('.falta .quanto > span')].filter(e => { const t = e.closest('.texto').getBoundingClientRect().left, x = e.getBoundingClientRect().left + 5; return x > t - 9 && x < t + 3; }).map(e => e.innerText)")
            ok(not soltos, f'{larg}, {onde}: nenhum ponto solto no começo da linha ({soltos})')
            foto(p, f'{onde}-{larg}-{"escuro" if escuro else "claro"}', True)
        c.close()

# 8. Sem travessão, e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); telas = T(p, '#app'); mes(p, 1); telas += T(p, '#app'); p.click('[data-falta="Receber"] .pilula'); p.wait_for_timeout(300); telas += T(p, '.folha'); fechar(p)
    ir(p, 'contas'); telas += T(p, '#app'); ir(p, 'mais'); mais = T(p, '#app')
    ok(not re.search('[\u2013\u2014\u2015]|--', telas), 'nenhum travessão nas telas')
    ok(re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../js/config.js'), encoding='utf-8').read()).group(1) in mais, 'Mais mostra a versão nova')
    c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for parte in PARTES:
        semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            ok(False, f'{parte} parou no meio: {str(e)[:300]}')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
