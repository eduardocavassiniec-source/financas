# Conferência do pacote 4 (23/12): gráfico Mês a mês, campos de valor pelos centavos,
# contas de reserva, apagar recorrência e Recebi de volta. Dados inventados.
# Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8791 node testes/servidor-local.js
# PARTE=valor,teclado,grafico,meses,reserva,recorrencia,volta,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8791')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada11'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'valor,teclado,grafico,meses,reserva,recorrencia,volta,textos').split(',')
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

def config(rotulo):
    return next(l['valor'] for l in abas()['configuracoes'] if l['chave'] == rotulo)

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
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 3200), (CG, 'conta corrente', 'Geovana', 2600), ('VR Eduardo', 'VR', 'Eduardo', 0), ('VR Geovana', 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    def rec(nome, dia, valor, conta, categoria, **o):
        r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria=categoria, valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio='2026-11-' + dia, fim='',
                 valorE='fixo', anterior='', lancadaAte='', obs='', automatica='não')
        r.update(o)
        ops.append(ins('recorrencias', r))
        for m in ('2026-11', '2026-12'):
            ops.append(ins('lancamentos', linha_lanc(data=f'{m}-{dia}', nome=nome, tipo=r['tipo'], categoria=categoria, valor=valor, conta=conta, deQuem=r['deQuem'], recorrencia=r['codigo'])))
    rec('Salário E', '05', 5000, CE, 'Salário', tipo='receita', deQuem='Eduardo', pctE='')
    rec('Salário G', '05', 4000, CG, 'Salário', tipo='receita', deQuem='Geovana', pctE='')
    rec('Aluguel', '10', 2300, CE, 'Moradia')
    rec('Academia', '12', 110, CG, 'Saúde')
    rec('Mercado', '15', 2900, CG, 'Alimentação')
    ops.append(ins('lancamentos', linha_lanc(data='2026-12-19', nome='Pizzaria', categoria='Alimentação', valor=420, conta=CE)))
    ops.append(ins('lancamentos', linha_lanc(data='2027-07-05', nome='Viagem', categoria='Lazer', valor=5200, conta=CE, situacao='previsto')))
    ops.extend(parcelas('Geladeira', '2026-11-14', '2026-12', 4800, 12))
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

def dinheiro(c):
    return ('-' if c < 0 else '') + 'R$ ' + f'{abs(c) / 100:,.2f}'.replace(',', ' ').replace('.', ',').replace(' ', '.')

# Digita no teclado, tecla por tecla, e devolve o que o campo mostrou a cada uma.
def digitar(p, sel, teclas):
    vistos = []
    for t in teclas:
        p.keyboard.press('Backspace' if t == '<' else t)
        vistos.append(p.input_value(sel))
    return vistos

# Toque de dedo num ponto do campo: 0 é a ponta esquerda e 1, a direita.
def tocar(p, sel, onde=0.5):
    e = p.query_selector(sel); e.scroll_into_view_if_needed(); p.wait_for_timeout(120)
    b = e.bounding_box()
    p.touchscreen.tap(b['x'] + 3 + (b['width'] - 6) * onde, b['y'] + b['height'] / 2); p.wait_for_timeout(200)

# Arrasta o dedo para o lado, de um ponto a outro da tela.
def deslizar(p, x0, y, x1):
    cdp = p.context.new_cdp_session(p)
    toque = lambda tipo, pontos: cdp.send('Input.dispatchTouchEvent', {'type': tipo, 'touchPoints': pontos})
    toque('touchStart', [{'x': x0, 'y': y}])
    for i in range(1, 9):
        toque('touchMove', [{'x': x0 + (x1 - x0) * i / 8, 'y': y}]); p.wait_for_timeout(16)
    toque('touchEnd', []); p.wait_for_timeout(500)

def cursor(p, sel):
    return p.evaluate('s => { const e = document.querySelector(s); return [e.selectionStart, e.selectionEnd, e.value.length]; }', sel)

def saldo_hoje(p):
    ir(p, 'inicio'); return cent(re.search(r'Hoje há (-?R\$\s*[\d.,]+)', p.inner_text('.resumo .sub')).group(1))

def fim_do_mes(p):
    ir(p, 'inicio'); return cent(p.inner_text('.resumo .numero'))

# O que Contas diz sobre o fim do mês do Início.
def nota_da_previsao(p):
    ir(p, 'contas'); e = p.query_selector('[aria-label="Contas"] > p.lbl'); t = ' '.join(e.inner_text().split()) if e else ''
    ir(p, 'inicio'); return t

# O valor do Lançar com o sinal que aparece do lado de fora do campo: "+ R$ 50,00".
def com_sinal(p, visto=None):
    s = p.query_selector('.valor-grande .sinal'); return (s.inner_text() + ' ' if s else '') + (visto or p.input_value(VAL))

# Um dicionário por mês: o saldo e o que entra, sai e é guardado.
def meses_da_tela(p):
    res = {}
    for b in p.query_selector_all('[data-acao="abrir-mes"]'):
        t = b.query_selector('.lin-mes-es').inner_text().replace('\xa0', ' ')
        parte = lambda nome: cent('R$ ' + re.search(nome + r'\s+([\d.]+,\d\d)', t).group(1)) if re.search(nome + r'\s', t) else 0
        res[b.get_attribute('data-mes')] = {'saldo': cent(b.query_selector('.num').inner_text()), 'entra': parte('entra'), 'sai': parte('sai'), 'guarda': parte('guarda')}
    return res

def fecha(meses, partida):
    ant, pior = partida, 0
    for m in meses.values():
        pior = max(pior, abs(ant + m['entra'] - m['sai'] - m['guarda'] - m['saldo'])); ant = m['saldo']
    return pior

def geometria(p):
    g = p.evaluate("""() => [...document.querySelectorAll('.lt-cascata .lt-col')].map(c => {
        const r = s => { const e = c.querySelector(s); return e && e.getBoundingClientRect(); };
        const e = r('.cas-entra'), s = r('.cas-sai'), d = r('.cas-ponto'), k = r('.cas-guarda');
        return { eTopo: e.top, sTopo: s.top, base: (k || s).bottom, ponto: d.top + d.height / 2, eAlto: e.height, sAlto: s.height + (k ? k.height : 0) };
      })""")
    erro = 0
    for c in g:
        if c['eAlto'] > 2: erro = max(erro, abs(c['eTopo'] - c['sTopo']))
        if c['sAlto'] > 2: erro = max(erro, abs(c['base'] - c['ponto']))
    return erro

VAL = '[data-campo="valor"]'

def parte_valor(nav):
    c, p = celular(nav)
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(500)
    ok(p.evaluate('document.activeElement.dataset.campo') == 'valor' and p.input_value(VAL) == 'R$ 0,00', 'Lançar abre no valor, em R$ 0,00')
    v = digitar(p, VAL, '20121')
    ok(v == ['R$ 0,02', 'R$ 0,20', 'R$ 2,01', 'R$ 20,12', 'R$ 201,21'], f'Lançar: 2 0 1 2 1 vira R$ 201,21 ({v})')
    tocar(p, VAL, 0.05)
    ok(cursor(p, VAL) == [9, 9, 9], f'tocar na ponta esquerda deixa o cursor no fim ({cursor(p, VAL)})')
    v = digitar(p, VAL, '<<<5000')
    ok(v[2] == 'R$ 0,20' and v[-1] == 'R$ 2.050,00', f'apaga do fim e continua dali ({v})')
    for _ in range(9): p.keyboard.press('Backspace')
    ok(p.input_value(VAL) == 'R$ 0,00', 'apagar tudo volta para R$ 0,00')
    digitar(p, VAL, '12')
    for _ in range(3): p.keyboard.press('ArrowLeft')
    ok(digitar(p, VAL, '7<')  == ['R$ 1,27', 'R$ 0,12'], 'com o cursor no meio, o número entra no fim e o apagar tira o último')
    digitar(p, VAL, '999999999999999')
    ok(len(re.sub(r'\D', '', p.input_value(VAL))) <= 11, f'para em 11 números ({p.input_value(VAL)})')
    p.evaluate("""() => { const e = document.activeElement, d = new DataTransfer(); d.setData('text', '1.234,56');
        e.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }""")
    ok(p.input_value(VAL) == 'R$ 1.234,56', 'colar 1.234,56')
    p.keyboard.press('Control+a'); p.keyboard.type('4590')
    p.fill('[data-campo="nome"]', 'Padaria'); p.click('.cat-op[data-nome="Alimentação"]'); p.select_option('[data-campo="conta"]', CE); p.wait_for_timeout(200)
    ok(p.input_value(VAL) == 'R$ 45,90', 'marcar tudo e digitar troca o valor, e a tela redesenhada continua com ele')
    # Porcentagem: número comum, que abre marcado.
    p.click('[data-acao="divisao"]'); p.wait_for_timeout(350)
    tocar(p, '.folha [data-folha="pct"]'); p.keyboard.type('60')
    ok(p.input_value('.folha [data-folha="pct"]') == '60', f"porcentagem: o primeiro toque marca o que havia, e 60 continua 60 ({p.input_value('.folha [data-folha=pct]')})")
    p.click('.folha [data-acao="usar-pct"]'); p.wait_for_timeout(350)
    p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    l = lancs('Padaria')
    ok(len(l) == 1 and [l[0]['valor'], l[0]['parteE'], l[0]['parteG']] == [45.9, 27.54, 18.36], 'planilha: R$ 45,90, divididos em 60 e 40')

    # Campo preenchido: o primeiro toque marca tudo; o segundo corrige o fim.
    ir(p, 'recorrencias/todas'); p.click('text=Academia'); p.wait_for_timeout(500)
    tocar(p, VAL, 0.9)
    ok(cursor(p, VAL)[:2] == [0, 6], f'campo com 110,00: o primeiro toque marca tudo ({cursor(p, VAL)})')
    v = digitar(p, VAL, '20121<')
    ok(v == ['0,02', '0,20', '2,01', '20,12', '201,21', '20,12'], f'digitar troca o 110,00 inteiro ({v})')
    ir(p, 'inicio'); p.wait_for_timeout(200)
    if p.query_selector('.folha [data-acao="sair"]'): p.click('.folha [data-acao="sair"]'); p.wait_for_timeout(300)
    ir(p, 'recorrencias/todas'); p.click('text=Academia'); p.wait_for_timeout(500)
    if p.input_value(VAL) == '110,00':
        tocar(p, VAL, 0.9); tocar(p, VAL, 0.1)
        ok(digitar(p, VAL, '<<') == ['11,00', '1,10'], 'segundo toque: apaga só os últimos números')
    else: ok(False, f'a recorrência voltou com outro valor ({p.input_value(VAL)})')
    p.evaluate('history.back()'); p.wait_for_timeout(400)
    if p.query_selector('.folha'): p.click('.folha [data-acao="sair"]'); p.wait_for_timeout(300)

    # Estorno: o sinal fica, mesmo digitando por cima ou apagando tudo.
    ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Pizzaria")'); p.wait_for_timeout(350)
    p.click('.folha [data-acao="estornar"]'); p.wait_for_timeout(500)
    ok(com_sinal(p) == '+ R$ 420,00', f'estorno abre com o valor da compra, entrando ({com_sinal(p)})')
    tocar(p, VAL)
    v = digitar(p, VAL, '5000')
    ok(v[0] == 'R$ 0,05' and com_sinal(p) == '+ R$ 50,00', f'digitar por cima mantém o sinal ({v}, {com_sinal(p)})')
    digitar(p, VAL, '<<<<300')
    ok(com_sinal(p) == '+ R$ 3,00', f'apagar até o zero e digitar de novo também ({com_sinal(p)})')
    digitar(p, VAL, '0')
    p.click('[data-acao="mandou"][data-valor="nao"]'); p.wait_for_timeout(200); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok([l['valor'] for l in lancs('Pizzaria')] == [420, -30], f"planilha: estorno de -30 ({[l['valor'] for l in lancs('Pizzaria')]})")

    # Saldo que pode ser negativo: o botão faz o sinal.
    ir(p, 'contas'); p.click('[data-acao="ajustar-saldo"]'); p.wait_for_timeout(400)
    S = '.folha [data-folha="valor"]'
    tocar(p, S); digitar(p, S, '3550'); p.click('.folha [data-sinal]'); p.wait_for_timeout(150)
    ok(p.input_value(S) == '-35,50' and p.get_attribute('.folha [data-sinal]', 'aria-pressed') == 'true', f'negativo: 35,50 vira -35,50 ({p.input_value(S)})')
    ok(digitar(p, S, '0<') == ['-355,00', '-35,50'], 'depois do botão, continua digitando no fim')
    v = digitar(p, S, '<<<<99')
    ok(v[3] == '' and v[-1] == '-0,99', f'apagar tudo deixa vazio e o botão continua ligado ({v})')
    foto(p, '01-negativo')
    p.click('.folha [data-sinal]')
    ok(p.input_value(S) == '0,99', 'tocar de novo tira o sinal')
    p.click('.folha [data-sinal]'); digitar(p, S, '<<'); p.click('.folha [data-sinal]')
    ok(digitar(p, S, '12') [-1] == '0,12', 'com o campo vazio, o botão também vale')
    p.keyboard.press('Escape'); p.wait_for_timeout(200)
    c.close()

    c, p = celular(nav)
    # Dias do cartão e todos os campos de dinheiro no mesmo jeito.
    ir(p, 'cartao/' + CARTAO.replace(' ', '%20'))
    F = '[data-campo="fechamento"]'
    tocar(p, F); p.keyboard.type('15')
    ok(p.input_value(F) == '15', f'dia de fechamento: 15 no lugar do 3 ({p.input_value(F)})')
    L = '[data-campo="limite"]'
    ok(p.input_value(L) == '10.000,00', f'limite aparece com ponto e vírgula ({p.input_value(L)})')
    p.evaluate("location.hash = '#/inicio'"); p.wait_for_timeout(500)
    soltos = []
    for rota in ['recorrencia/nova', 'plano-criar/juntar', 'conta/nova', 'cartao/novo', 'configuracoes', 'ponto']:
        c2, q = celular(nav); ir(q, rota)
        soltos += [f'{rota}: {x}' for x in q.evaluate("""() => [...document.querySelectorAll('input[inputmode="decimal"]')].map(e => e.dataset.campo || e.dataset.folha)""")]
        c2.close()
    ok(sorted(set(x.split(': ')[1] for x in soltos)) == ['divisao', 'guardaE', 'guardaG', 'pct'], f'fora as porcentagens, todo campo com vírgula é de valor ({soltos})')
    c.close()

# O teclado do Android não manda teclas: ele entrega o texto pronto e, em seguida,
# põe o cursor onde ele acha que ficou (Input.insertText faz esse caminho). Para
# apagar, marca o último caractere e apaga a marca, sem avisar antes (beforeinput).
def parte_teclado(nav):
    c, p = celular(nav)
    cdp = c.new_cdp_session(p)
    def entregar(sel, teclas, espera=30):
        vistos = []
        for t in teclas:
            if t == '<':
                p.evaluate("""s => { const e = document.querySelector(s); if (e.selectionStart === e.selectionEnd) e.setSelectionRange(Math.max(0, e.selectionStart - 1), e.selectionStart); document.execCommand('delete'); }""", sel)
            else: cdp.send('Input.insertText', {'text': t})
            if espera: p.wait_for_timeout(espera)
            vistos.append(p.input_value(sel))
        return vistos
    fim = lambda sel: (lambda x: x[0] == x[1] == x[2])(cursor(p, sel))
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(500)
    v = entregar(VAL, '20121')
    ok(v == ['R$ 0,02', 'R$ 0,20', 'R$ 2,01', 'R$ 20,12', 'R$ 201,21'] and fim(VAL), f'Android, Lançar: 2 0 1 2 1 vira R$ 201,21, com o cursor no fim ({v}, {cursor(p, VAL)})')
    v = entregar(VAL, '<<5')
    ok(v == ['R$ 20,12', 'R$ 2,01', 'R$ 20,15'] and fim(VAL), f'Android: apaga do fim e continua dali ({v}, {cursor(p, VAL)})')
    v = entregar(VAL, '98765', 0)
    ok(v[-1] == 'R$ 2.015.987,65', f'Android: rápido, sem esperar entre os números ({v[-1]})')
    v = entregar(VAL, '<' * 9)
    ok(v[-1] == 'R$ 0,00' and entregar(VAL, '7') == ['R$ 0,07'], f'Android: apaga até o zero e recomeça ({v})')
    ir(p, 'inicio'); p.wait_for_timeout(200)
    if p.query_selector('.folha [data-acao="sair"]'): p.click('.folha [data-acao="sair"]'); p.wait_for_timeout(300)
    ir(p, 'recorrencias/todas'); p.click('text=Academia'); p.wait_for_timeout(500)
    tocar(p, VAL, 0.9)
    v = entregar(VAL, '20121<')
    ok(v == ['0,02', '0,20', '2,01', '20,12', '201,21', '20,12'] and fim(VAL), f'Android, campo com 110,00: digitar troca o valor inteiro ({v}, {cursor(p, VAL)})')
    tocar(p, VAL, 0.1); v = entregar(VAL, '3')
    ok(v == ['201,23'], f'Android: tocar de novo e digitar continua no fim ({v})')
    p.evaluate("document.activeElement.blur()"); p.wait_for_timeout(500); tocar(p, VAL, 0.5)
    ok(entregar(VAL, '<') == [''] and entregar(VAL, '45') == ['0,04', '0,45'], 'Android: tudo marcado, apagar limpa o campo e digitar recomeça')
    ir(p, 'contas')
    if p.query_selector('.folha [data-acao="sair"]'): p.click('.folha [data-acao="sair"]'); p.wait_for_timeout(300)
    ir(p, 'contas'); p.click('[data-acao="ajustar-saldo"]'); p.wait_for_timeout(400)
    S = '.folha [data-folha="valor"]'
    tocar(p, S); entregar(S, '3550'); p.click('.folha [data-sinal]'); p.wait_for_timeout(150)
    v = entregar(S, '0<')
    ok(v == ['-355,00', '-35,50'] and fim(S), f'Android: com o negativo ligado, continua no fim ({v}, {cursor(p, S)})')
    c.close()

def parte_grafico(nav):
    c, p = celular(nav)
    n = lambda sel: len(p.query_selector_all(sel))
    ditos = [b.get_attribute('aria-label') for b in p.query_selector_all('.mes-col')]
    ok(len(ditos) == 13 and [d.split(':')[0] for d in ditos if 'previsto' not in d] == ['Novembro de 2026'], f'Início: 13 barras, de nov/2026 à última parcela, em nov/2027, e só novembro já aconteceu ({ditos[:2]})')
    ok(T(p, '.saldos .abre') == 'Mês a mês' and p.get_attribute('.mes-col[data-mes="2026-12"]', 'aria-pressed') == 'true' and n('.mes-col[aria-pressed="true"]') == 1, 'Início: "Mês a mês" em cima das barras, com dezembro marcado')
    altos = p.eval_on_selector_all('.mes-col i', 'es => es.map(e => e.getBoundingClientRect().height)'); saldos = [cent(d) for d in ditos]
    ok(max(abs(a - s / max(saldos) * max(altos)) for a, s in zip(altos, saldos)) < .6, f'a altura de cada barra é proporcional ao saldo do mês ({[round(a) for a in altos]})')
    fim = fim_do_mes(p)
    foto(p, '02-inicio', True)
    p.click('.saldos .abre'); p.wait_for_timeout(500)
    m = meses_da_tela(p)
    ok(list(m)[0] == '2026-11' and list(m)[-1] == '2027-11' and len(m) == 13, 'tela: de nov/2026 a nov/2027')
    ok(fecha(m, 580000) <= 1, f'cada mês fecha: começa no anterior, mais entra, menos sai, menos guarda (diferença {fecha(m, 580000)})')
    ok(m['2026-11'] == {'saldo': 949000, 'entra': 900000, 'sai': 531000, 'guarda': 0}, f"novembro com o que aconteceu ({m['2026-11']})")
    ok(m['2026-12']['guarda'] == 180000 and m['2026-12']['saldo'] == fim, f"dezembro: falta guardar 20% de 9.000, e o fim do mês é o do Início ({m['2026-12']})")
    ok(m['2027-07']['sai'] - m['2027-06']['sai'] == 520000, 'julho sai R$ 5.200,00 a mais, da viagem')
    ok(geometria(p) <= 1.5, f'as barras encontram o ponto do saldo (erro de {geometria(p):.1f}px)')
    ok(T(p, '.cas-legenda') == 'saldo\nprevisto' and T(p, '.lt-esg').split('\n')[::2] == ['entra', 'sai', 'guarda'], 'as cores do entra, do sai e do guarda, com os valores em cima, e a legenda da linha embaixo')
    ok('já aconteceu' in T(p, '[data-acao="abrir-mes"][data-mes="2026-11"]') and n('.lin-mes .tag:text-is("já aconteceu")') == 1, 'novembro marcado como já aconteceu')
    ok(p.evaluate("(() => { const r = document.querySelector('.lt-rola'); return r.scrollWidth <= r.clientWidth + 1; })()"), '13 meses cabem sem deslizar')
    foto(p, '03-mes-a-mes', True)
    p.click('[data-acao="lt-mes"][data-mes="2026-11"]'); p.wait_for_timeout(250)
    cab = T(p, '.lt-cab')
    ok('fim de nov/2026' in cab and 'previsto' not in cab and cent(cab) == 949000, f'tocar em novembro mostra o que foi ({cab!r})')
    p.click('[data-acao="lt-mes"][data-mes="2027-02"]'); p.wait_for_timeout(250)
    ok('fim de fev/2027, previsto' in T(p, '.lt-cab'), 'num mês futuro, diz que é previsto')
    p.click('[data-acao="abrir-mes"][data-mes="2026-11"]'); p.wait_for_timeout(500)
    ok('Fechou com' in T(p, '.resumo') and cent(T(p, '.resumo .numero')) == 949000, 'novembro em detalhe, com o mesmo saldo'); p.click('[data-acao="ver-no-inicio"]'); p.wait_for_timeout(500)
    ok('Novembro' in T(p, '.mes-nav') and 'Vocês fecharam novembro com' in T(p, '.resumo') and cent(T(p, '.resumo .numero')) == 949000, 'abrir novembro leva ao Início de novembro, com o mesmo saldo')

    # Visão Eu: os dois somados dão o casal.
    ir(p, 'inicio'); p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300); p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300)
    ir(p, 'linha-do-tempo'); e = meses_da_tela(p)
    c2, g_ = celular(nav, 'Geovana'); g_.click('[data-acao="visao"][data-valor="eu"]'); g_.wait_for_timeout(300); ir(g_, 'linha-do-tempo'); g = meses_da_tela(g_); c2.close()
    ok(all(abs(e[k]['saldo'] + g[k]['saldo'] - m[k]['saldo']) <= 2 for k in m if k in e and k in g), 'Eduardo mais Geovana dá o casal em todo mês')
    ok([e['2027-01']['guarda'], g['2027-01']['guarda']] == [100000, 80000], f"guarda de cada um: 20% de 5.000 e de 4.000 ({e['2027-01']['guarda']}, {g['2027-01']['guarda']})")
    p.click('.como-ler summary'); p.wait_for_timeout(150); nota = T(p, '.como-ler')
    ok('do mês atual em diante, o que um deve ao outro entra como acertado' in nota and 'o que você guarda' in nota, 'Eu: a nota do acerto e do que a pessoa guarda')
    c.close()

    # Compra em 24x: o gráfico passa de 15 meses e desliza dentro dele.
    r = pedir({'acao': 'gravar', 'ops': parcelas('Sofá', '2026-12-08', '2027-01', 2400, 24), 'grupos': {}}); assert not r['conflitos']
    for escuro, larg in ((False, 390), (True, 360)):
        c, p = celular(nav, 'Eduardo', larg, escuro)
        ok(p.evaluate('document.documentElement.scrollWidth') <= larg, f'{larg}: o Início cabe na largura, com 26 meses')
        foto(p, f'04-inicio-26-meses-{larg}', True)
        ir(p, 'linha-do-tempo')
        ok(len(p.query_selector_all('.lt-cascata .lt-col')) == 26, f'{larg}: 26 meses, até dez/2028')
        r = p.evaluate("""() => { const r = document.querySelector('.lt-rola'), a = r.getBoundingClientRect(), d = r.querySelector('[data-mes="2026-12"]').getBoundingClientRect();
            return { passa: r.scrollWidth - r.clientWidth, pagina: document.documentElement.scrollWidth, dezVisivel: d.left >= a.left && d.right <= a.right, largura: d.width }; }""")
        ok(r['passa'] > 100 and r['pagina'] <= larg and r['dezVisivel'] and r['largura'] >= 20, f'{larg}: o gráfico desliza, a página não, e abre com dezembro à vista ({r})')
        ok(geometria(p) <= 1.5, f'{larg}: as barras encontram o ponto do saldo')
        foto(p, f'05-mes-a-mes-26-meses-{larg}', True)
        rola = "document.querySelector('.lt-rola').scrollLeft"
        b = p.query_selector('.lt-rola').bounding_box(); de = p.evaluate(rola)
        deslizar(p, larg - 60, b['y'] + 60, 60)
        ok(p.evaluate(rola) - de > 80 and p.evaluate('location.hash') == '#/linha-do-tempo', f'{larg}: arrastar o dedo desliza o gráfico e fica na mesma tela ({de:.0f} para {p.evaluate(rola):.0f})')
        p.evaluate("document.querySelector('.lt-rola').scrollLeft = 9999"); p.wait_for_timeout(200)
        antes = p.evaluate("document.querySelector('.lt-rola').scrollLeft")
        p.click('[data-acao="lt-mes"][data-mes="2028-10"]'); p.wait_for_timeout(300)
        ok(abs(p.evaluate("document.querySelector('.lt-rola').scrollLeft") - antes) <= 2, f'{larg}: tocar num mês não faz o gráfico voltar para o começo')
        c.close()

    # Sem parcela nem gasto futuro: dois meses; com o ponto de partida em dezembro, um.
    ops = [{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': l['codigo'], 'fp': l['_fp'], 'grupo': 'x'} for l in abas()['lancamentos'] if l['compra'] or l['data'] > '2026-12-31']
    assert not pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})['conflitos']
    c, p = celular(nav)
    ir(p, 'linha-do-tempo'); m = meses_da_tela(p)
    ok(list(m) == ['2026-11', '2026-12'] and geometria(p) <= 1.5, f'sem gasto futuro que não seja recorrência, o gráfico para no mês atual ({list(m)})')
    foto(p, '06-dois-meses', True); ir(p, 'inicio'); foto(p, '07-inicio-dois-meses', True)
    c.close()
    cfg = next(l for l in abas()['configuracoes'] if l['chave'] == 'data do ponto de partida')
    pedir({'acao': 'gravar', 'ops': [{'aba': 'configuracoes', 'tipo': 'alterar', 'chave': cfg['chave'], 'dados': dict(cfg, valor='2026-12-01'), 'fp': cfg['_fp'], 'grupo': 'y'}], 'grupos': {}})
    c, p = celular(nav)
    ir(p, 'linha-do-tempo'); m = meses_da_tela(p)
    ok(list(m) == ['2026-12'], f'um mês só ({list(m)})')
    foto(p, '08-um-mes', True)
    c.close()

# Quanto sobra entre os nomes de meses vizinhos (negativo quando um encosta no outro).
VAO = """sel => { const r = [...document.querySelectorAll(sel + ' .lt-rotulo')].filter(e => e.textContent.trim()).map(e => { const g = document.createRange(); g.selectNodeContents(e.firstChild); return g.getBoundingClientRect(); });
    let m = 99; for (let i = 1; i < r.length; i++) m = Math.min(m, r[i].left - r[i - 1].right); return m; }"""

def parte_meses(nav):
    plano = dict(codigo='PLANOLONGE', nome='Gasto lá na frente', categoria='Compras', valor=300, conta=CE, parcelas=1, deQuem='Casal', pctE=50, ligado='sim', lancamento='', obs='')
    fp = ''
    for n, data in ((14, '2027-12-05'), (15, '2028-01-05'), (16, '2028-02-05'), (50, '2030-12-05')):
        dados = dict(plano, data=data)
        op = dict(ins('planejados', dados), tipo='alterar', fp=fp) if fp else ins('planejados', dados)
        r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [op]}); assert not r['conflitos'], r
        fp = next(x['_fp'] for x in abas()['planejados'] if x['codigo'] == 'PLANOLONGE')
        c, p = celular(nav, 'Eduardo', 360, n == 50)
        r = p.evaluate("""() => { const b = [...document.querySelectorAll('.mes-col')].map(e => e.getBoundingClientRect()), d = document.querySelector('.mes-col[aria-pressed="true"]').getBoundingClientRect();
            return { meses: b.length, pagina: document.documentElement.scrollWidth, larg: Math.min(...b.map(x => x.width)), alt: Math.min(...b.map(x => x.height)), casa: d.left >= 0 && d.right <= 360,
                vao: Math.min(...b.slice(1).map((x, i) => x.left - b[i].right)) }; }""")
        ok(r['meses'] == n and r['pagina'] <= 360 and r['larg'] >= 24 and r['alt'] >= 40 and r['vao'] >= -.5 and r['casa'], f'{n} meses, 360: no Início, cada mês tem o seu botão, do tamanho de um dedo, e dezembro está à vista ({r})')
        vao = p.evaluate("""() => { const r = [...document.querySelectorAll('.mes-col > span')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); });
            return Math.min(...r.slice(1).map((x, i) => x.left - r[i].right)); }""")
        ok(vao >= 2, f'{n} meses, 360: os nomes dos meses não se encostam no Início ({vao:.1f}px)')
        foto(p, f'40-inicio-{n}-meses', True)
        ir(p, 'linha-do-tempo')
        r = p.evaluate("(() => { const r = document.querySelector('.lt-rola'); return r.scrollWidth - r.clientWidth; })()")
        ok((r <= 1) == (n <= 15), f'{n} meses, 360: na tela, {"cabe" if n <= 15 else "desliza"} ({r}px a mais)')
        ok(p.evaluate(VAO, '.lt-cascata') >= 2 and geometria(p) <= 1.5, f"{n} meses, 360: nomes separados e barras no ponto do saldo ({p.evaluate(VAO, '.lt-cascata'):.1f}px)")
        m = meses_da_tela(p)
        ok(len(m) == n and fecha(m, 580000) <= 1, f'{n} meses: cada mês fecha com o anterior')
        foto(p, f'41-mes-a-mes-{n}-meses', True)
        if n <= 15:
            p.set_viewport_size({'width': 390, 'height': 844}); p.wait_for_timeout(300)
            r = p.evaluate("(() => { const r = document.querySelector('.lt-rola'); return r.scrollWidth - r.clientWidth; })()")
            ok(r <= 1 and p.evaluate(VAO, '.lt-cascata') >= 2, f"{n} meses, 390: cabe, com os nomes separados ({r}px a mais, {p.evaluate(VAO, '.lt-cascata'):.1f}px)")
        c.close()

def parte_reserva(nav):
    c, p = celular(nav)
    antes = saldo_hoje(p), fim_do_mes(p)
    nota = nota_da_previsao(p)
    ok(nota == f'O Início mostra {dinheiro(antes[1])} porque também tira R$ 1.800,00 que vocês ainda vão guardar.', f'Contas: a nota diz quanto falta guardar ({nota!r})')
    ir(p, 'conta/nova')
    p.fill('[data-campo="nome"]', 'Emergência'); p.click('[data-acao="tipo"][data-valor="Reserva"]'); p.wait_for_timeout(200)
    ok('Para a reserva de emergência e os investimentos' in T(p, '#app') and not p.query_selector('[data-sinal]'), 'cadastro: o tipo Reserva se explica')
    foto(p, '10-conta-reserva')
    p.click('[data-acao="salvar-cadastro"]'); salvar_e_esperar(p)
    nova = next((x for x in abas()['contas'] if x['nome'] == 'Emergência'), None)
    ok(nova and [nova['tipo'], nova['dono'], nova['saldoInicial'] or 0] == ['Reserva', 'Eduardo', 0], f'planilha: conta do tipo Reserva ({nova})')
    ir(p, 'cadastro')
    ok('Emergência\nReserva · Eduardo' in T(p, '#app'), 'em Contas e cartões, a lista mostra a conta com o tipo Reserva')
    ir(p, 'contas')
    ok('Emergência' not in T(p, '#app'), 'a reserva não aparece em Contas')
    ok((saldo_hoje(p), fim_do_mes(p)) == antes and 'Emergência' not in T(p, '#app'), 'nem muda o Saldo do Início')
    # Transferir para ela.
    p.click('[data-acao="lancar"]'); p.wait_for_timeout(400)
    ok('Emergência' not in p.inner_html('[data-campo="conta"]'), 'na despesa, a reserva não é opção')
    p.click('[data-acao="tipo"][data-valor="transferência"]'); p.wait_for_timeout(300)
    p.select_option('[data-campo="conta"]', CE); p.wait_for_timeout(200)
    ok('Emergência' in p.inner_html('[data-campo="destino"]'), 'em Transferir, é')
    p.select_option('[data-campo="destino"]', 'Emergência'); p.wait_for_timeout(200)
    tocar(p, VAL); digitar(p, VAL, '60000'); foto(p, '11-transferir')
    p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok((saldo_hoje(p), fim_do_mes(p)) == (antes[0] - 60000, antes[1]), 'guardei 600: sai do saldo de hoje, e o fim do mês continua, porque já contava')
    nota = nota_da_previsao(p)
    ok('R$ 1.200,00 que vocês ainda vão guardar' in nota, f'a nota passa para o que falta ({nota!r})')
    ir(p, 'linha-do-tempo'); m = meses_da_tela(p)
    ok(m['2026-12']['guarda'] == 180000 and fecha(m, 580000) <= 1, f"dezembro guarda 600 que foram mais 1.200 que faltam ({m['2026-12']})")
    r = T(p, '[aria-label="Saldo de cada mês"]')
    ok(re.search(r'guarda\s+1\.800,00', r), 'na lista, o guarda aparece com nome próprio')
    # Mudar a porcentagem.
    ir(p, 'configuracoes')
    tocar(p, '[data-campo="guardaE"]'); p.keyboard.type('30'); tocar(p, '[data-campo="guardaG"]'); p.keyboard.type('0')
    foto(p, '12-configuracoes', True)
    p.click('[data-acao="salvar-config"]'); salvar_e_esperar(p)
    ok([config('quanto o Eduardo guarda (% das receitas)'), config('quanto a Geovana guarda (% das receitas)')] == [30, 0], 'planilha: 30 e 0')
    ok(fim_do_mes(p) == antes[1] + 180000 - 150000, 'com 30 e 0, a previsão tira R$ 1.500,00')
    ir(p, 'configuracoes'); tocar(p, '[data-campo="guardaE"]'); p.keyboard.type('130'); p.click('[data-acao="salvar-config"]'); p.wait_for_timeout(300)
    ok('vai de 0 a 100' in T(p, '#app'), 'porcentagem acima de 100 é recusada')
    c.close()
    # Conta corrente usada como poupança, que passa a ser Reserva: basta trocar o tipo.
    pedir({'acao': 'gravar', 'grupos': {}, 'ops': [ins('contas', dict(nome='Cofrinho', tipo='conta corrente', dono='Geovana', saldoInicial=0, dataSaldo='2026-11-01', ativa='não')),
        ins('lancamentos', linha_lanc(data='2026-12-20', nome='Cofrinho', tipo='transferência', valor=700, conta=CG, destino='Cofrinho'))]})
    c, p = celular(nav, 'Geovana')
    ir(p, 'linha-do-tempo'); a = meses_da_tela(p)['2026-12']
    ir(p, 'conta/Cofrinho'); p.click('[data-acao="tipo"][data-valor="Reserva"]'); p.wait_for_timeout(200); p.click('[data-acao="ativo"]'); p.wait_for_timeout(200)
    p.click('[data-acao="salvar-cadastro"]'); salvar_e_esperar(p)
    ir(p, 'linha-do-tempo'); d = meses_da_tela(p)['2026-12']
    ok(a['sai'] - d['sai'] == 70000 and d['guarda'] - a['guarda'] == 70000 and a['saldo'] == d['saldo'], f'trocar o tipo passa os 700 de sai para guarda, sem mudar o saldo ({a}, {d})')
    ir(p, 'contas'); ok('Cofrinho' not in T(p, '#app'), 'e a conta some da tela Contas')
    ok(not [x for x in (T(p, '#app'),) if 'problema' in x], 'nenhum aviso de problema na planilha')
    c.close()
    # Quem só tem reserva não vê um cartão de saldo vazio.
    ops = [{'aba': 'contas', 'tipo': 'alterar', 'chave': x['nome'], 'dados': dict(x, ativa='não'), 'fp': x['_fp'], 'grupo': 'z'} for x in abas()['contas'] if x['tipo'] != 'Reserva']
    pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    c, p = celular(nav)
    ok('Sem conta corrente cadastrada' in T(p, '.resumo') and p.query_selector('.resumo .numero') is None and p.query_selector('.mes-col') is None, 'só com reservas em uso, o Início não mostra saldo vazio nem as barras dos meses')
    ir(p, 'contas'); ok('Nenhuma conta corrente ou VR' in T(p, '#app'), 'e Contas diz que não há conta corrente ou VR')
    c.close()

def parte_recorrencia(nav):
    c, p = celular(nav)
    antes = saldo_hoje(p)
    ir(p, 'recorrencias/todas'); p.click('text=Academia'); p.wait_for_timeout(500)
    p.click('[data-acao="apagar-rec"]'); p.wait_for_timeout(400)
    t = T(p, '.folha')
    ok('Apagar Academia?' in t and 'Ela criou 2 lançamentos, de 12/11/2026 a 12/12/2026, somando R$ 220,00.' in t, f'a pergunta diz o que ela criou ({t!r})')
    foto(p, '20-apagar-recorrencia')
    p.click('.folha [data-acao="fechar-folha"]'); p.wait_for_timeout(300)
    ok(len(recs('Academia')) == 1, 'Cancelar não apaga nada')
    p.click('[data-acao="apagar-rec"]'); p.wait_for_timeout(400); p.click('.folha [data-acao="tudo"]'); p.wait_for_timeout(1500)
    ok(not recs('Academia') and not lancs('Academia'), 'com os lançamentos: a planilha fica sem a regra e sem os dois')
    ok('Recorrência apagada' in T(p, '.recado') and 'Academia' not in T(p, '#app'), 'volta para a lista, com o recado')
    p.click('.recado button'); salvar_e_esperar(p)
    ok(len(recs('Academia')) == 1 and len(lancs('Academia')) == 2, 'Desfazer põe a regra e os dois lançamentos de volta')
    ok(saldo_hoje(p) == antes, 'e o saldo volta a ser o mesmo')

    # Pelo mês previsto, deixando os lançamentos.
    ir(p, 'inicio'); p.click('.mes-nav [data-delta="1"]'); p.wait_for_timeout(300)
    p.click('.falta [data-acao="abrir-item"]:has-text("Academia")'); p.wait_for_timeout(400)
    ok('Apagar a recorrência' in T(p, '.folha') and 'Encerrar a recorrência a partir daqui' in T(p, '.folha'), 'no mês previsto, dá para encerrar ou apagar')
    p.click('.folha [data-acao="apagar-rec"]'); p.wait_for_timeout(400); p.click('.folha [data-acao="so-regra"]'); salvar_e_esperar(p)
    ok(not recs('Academia') and len(lancs('Academia')) == 2, 'deixando os lançamentos: some só a regra')
    ok('Academia' not in T(p, '#app'), 'e janeiro fica sem a previsão dela')
    ir(p, 'lancamentos'); p.click('.mes-nav [data-delta="-1"]'); p.wait_for_timeout(300); p.click('.lista [data-acao="abrir-item"]:has-text("Academia")'); p.wait_for_timeout(350)
    ok('Editar' in T(p, '.folha') and 'recorrência' not in T(p, '.folha').lower(), f"o lançamento que ficou abre como um comum ({T(p, '.folha')!r})")
    p.keyboard.press('Escape'); p.wait_for_timeout(300)

    # Regra mudada "daqui em diante": as duas partes vão juntas.
    velha = recs('Mercado')[0]
    pedir({'acao': 'gravar', 'grupos': {}, 'ops': [{'aba': 'recorrencias', 'tipo': 'alterar', 'chave': velha['codigo'], 'dados': dict(velha, fim='2026-12-31'), 'fp': velha['_fp'], 'grupo': 'm'},
        dict(ins('recorrencias', dict(codigo='RMERCADO2', nome='Mercado', tipo='despesa', categoria='Alimentação', valor=3000, conta=CG, deQuem='Casal', pctE=50, frequencia='mensal', inicio='2027-01-15', fim='',
             valorE='fixo', anterior=velha['codigo'], lancadaAte='', obs='', automatica='não')), grupo='m')]})
    atualizar(p)
    ir(p, 'recorrencias/todas'); p.click('.item:has-text("Mercado"):has-text("3.000")'); p.wait_for_timeout(500)
    p.click('[data-acao="apagar-rec"]'); p.wait_for_timeout(400)
    ok('Ela criou 2 lançamentos' in T(p, '.folha'), 'regra mudada no meio: conta os lançamentos das duas partes')
    p.click('.folha [data-acao="tudo"]'); salvar_e_esperar(p)
    ok(not recs('Mercado') and not lancs('Mercado'), 'e apaga as duas partes')

    # Sem internet: apaga, desfaz e apaga de novo; ao voltar, a planilha recebe.
    c.set_offline(True)
    ir(p, 'recorrencias/todas'); p.click('text=Aluguel'); p.wait_for_timeout(400); p.click('[data-acao="apagar-rec"]'); p.wait_for_timeout(400); p.click('.folha [data-acao="tudo"]'); p.wait_for_timeout(500)
    p.click('.recado button'); p.wait_for_timeout(500)
    ok('Aluguel' in T(p, '#app'), 'sem internet: Desfazer funciona na hora')
    p.click('text=Aluguel'); p.wait_for_timeout(400); p.click('[data-acao="apagar-rec"]'); p.wait_for_timeout(400); p.click('.folha [data-acao="tudo"]'); p.wait_for_timeout(500)
    ok(len(recs('Aluguel')) == 1, 'enquanto isso a planilha não mudou')
    c.set_offline(False); atualizar(p); salvar_e_esperar(p)
    ok(not recs('Aluguel') and not lancs('Aluguel'), 'com a internet de volta, a planilha fica sem ela')
    ok(T(p, '#app').find('não foi salva') < 0 and T(p, '#app').find('conflito') < 0, 'sem aviso de conflito')

    # Sem internet: muda o valor, apaga e desfaz. A mudança que ainda não tinha saído do celular volta junto.
    c.set_offline(True)
    ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Pizzaria")'); p.wait_for_timeout(350)
    p.click('.folha [data-acao="editar"], .folha [data-acao="editar-linha"]'); p.wait_for_timeout(500)
    tocar(p, VAL); digitar(p, VAL, '39990'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(600)
    ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Pizzaria")'); p.wait_for_timeout(350)
    p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(400); p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(400)
    ok('Pizzaria' not in T(p, '.lista'), 'sem internet: o gasto editado some ao apagar')
    p.click('.recado button'); p.wait_for_timeout(500)
    ok('399,90' in T(p, '#app'), 'Desfazer traz de volta com o valor editado')
    c.set_offline(False); atualizar(p); salvar_e_esperar(p)
    ok([l['valor'] for l in lancs('Pizzaria')] == [399.9], f"e a planilha fica com ele, uma vez só ({[l['valor'] for l in lancs('Pizzaria')]})")
    c.close()

def parte_volta(nav):
    c, p = celular(nav)
    antes = saldo_hoje(p)
    entrou = lambda: cent(p.inner_text('.entrou-saiu p:first-child strong')); gastos = lambda: cent(p.inner_text('[aria-label="Gastos por categoria"] .titulo-lado .num'))
    rec_antes, g_antes = entrou(), gastos()
    p.click('[data-acao="lancar"]'); p.wait_for_timeout(400)
    ok(p.query_selector('[data-acao="volta"]') is None, 'em Despesa, as opções de Receita não aparecem')
    p.click('[data-acao="tipo"][data-valor="receita"]'); p.wait_for_timeout(300)
    ok(p.get_attribute('[data-acao="volta"][data-valor=""]', 'aria-pressed') == 'true', 'Receita começa em Dinheiro novo')
    p.click('[data-acao="volta"][data-valor="1"]'); p.wait_for_timeout(300)
    ok(digitar(p, VAL, '18000')[-1] == 'R$ 180,00', 'Recebi de volta: digita o valor sem sinal')
    ok(p.get_attribute('[data-acao="tipo"][data-valor="receita"]', 'aria-pressed') == 'true', 'Receita continua marcada')
    p.click('[data-acao="salvar"]'); p.wait_for_timeout(300)
    ok(p.query_selector('.folha') is None and not lancs('Racha da pizza'), 'sem nome e categoria, não salva')
    p.fill('[data-campo="nome"]', 'Racha da pizza'); p.click('.cat-op[data-nome="Alimentação"]'); p.wait_for_timeout(250)
    ok(p.query_selector('.cat-op[data-nome="Salário"]') is None, 'a categoria é de gasto')
    p.click('[data-acao="mandou"][data-valor="nao"]'); p.wait_for_timeout(250)
    foto(p, '30-recebi-de-volta', True)
    p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    l = lancs('Racha da pizza')
    ok(len(l) == 1 and [l[0]['tipo'], l[0]['valor'], l[0]['parteE'], l[0]['parteG'], l[0]['deQuem'], l[0]['conta']] == ['despesa', -180, -90, -90, 'Casal', CE], f'planilha: despesa de -180, metade de cada um ({l})')
    ok(saldo_hoje(p) == antes + 18000, 'o dinheiro entrou na conta')
    ok(entrou() == rec_antes and gastos() == g_antes - 18000, 'os gastos do mês caem 180 e as receitas não mudam')
    ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Racha da pizza")'); p.wait_for_timeout(350)
    p.click('.folha [data-acao="editar"], .folha [data-acao="editar-linha"]'); p.wait_for_timeout(500)
    ok(com_sinal(p) == '+ R$ 180,00', f'ao editar, aparece como o estorno que é ({com_sinal(p)})')
    tocar(p, VAL); digitar(p, VAL, '20000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok([x['valor'] for x in lancs('Racha da pizza')] == [-200], 'editar o valor mantém o sinal na planilha')
    c.close()

def parte_textos(nav):
    c, p = celular(nav)
    vistos = {}
    for rota in ['inicio', 'lancamentos', 'contas', 'mais', 'linha-do-tempo', 'mes', 'planos', 'recorrencias', 'recorrencias/todas', 'recorrencia/nova', 'plano-novo', 'plano-criar/juntar', 'configuracoes', 'cadastro', 'conta/nova', 'cartao/novo', 'categorias', 'categoria/Compras', 'divida', 'problemas', 'ponto']:
        ir(p, rota); vistos[rota] = T(p, '#app')
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.click('[data-acao="tipo"][data-valor="receita"]'); p.wait_for_timeout(200); p.click('[data-acao="volta"][data-valor="1"]'); p.wait_for_timeout(200)
    vistos['lancar'] = T(p, '#app')
    com_traco = [r for r, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--', t)]
    ok(not com_traco, f'nenhuma tela com travessão ({com_traco})')
    ok(not [r for r, t in vistos.items() if 'róximos 12 meses' in t], 'nenhuma tela fala em Próximos 12 meses')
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
