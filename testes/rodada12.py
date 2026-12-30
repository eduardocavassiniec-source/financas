# Conferência do pacote 5 (23/12): toda edição que a pessoa salva tem de chegar à planilha
# e aparecer na tela. Cada parte refaz, tela por tela, uma edição que sumia, voltava ou
# mudava outra coisa. Dados inventados. Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8792 node testes/servidor-local.js
# PARTE=conta,versoes,datas,estimada,termino,pressa,rascunho,lancamento,toque,dois,cartao,acerto,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8792')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada12'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'conta,versoes,datas,estimada,termino,pressa,rascunho,lancamento,toque,dois,cartao,acerto,textos').split(',')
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

# Um dicionário por mês: o saldo e o que entra, sai e é guardado.
def meses_da_tela(p):
    res = {}
    for b in p.query_selector_all('[data-acao="abrir-mes"]'):
        t = b.query_selector('.lin-mes-es').inner_text().replace('\xa0', ' ')
        parte = lambda nome: cent('R$ ' + re.search(nome + r'\s+([\d.]+,\d\d)', t).group(1)) if re.search(nome + r'\s', t) else 0
        res[b.get_attribute('data-mes')] = {'saldo': cent(b.query_selector('.num').inner_text()), 'entra': parte('entra'), 'sai': parte('sai'), 'guarda': parte('guarda')}
    return res


VAL = '[data-campo="valor"]'

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def atraso(ms):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/atraso', data=json.dumps({'ms': ms}).encode(), method='POST'))

def gravar(*ops):
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [dict(o, grupo='teste') for o in ops]})
    assert r['ok'] and not r['conflitos'], r['conflitos']

def alterar(aba, linha, **o):
    return {'aba': aba, 'tipo': 'alterar', 'chave': linha.get('codigo') or linha.get('nome') or linha.get('chave'), 'dados': dict(linha, **o), 'fp': linha['_fp']}

def regra(nome, dia, valor, conta, **o):
    r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria='Moradia', valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio='2026-11-' + dia, fim='',
             valorE='fixo', anterior='', lancadaAte='', obs='', automatica='não')
    r.update(o)
    return ins('recorrencias', r)

def do_mes(regra_op, data, **o):
    r = regra_op['dados']
    l = linha_lanc(data=data, nome=r['nome'], tipo=r['tipo'], categoria=r['categoria'], valor=r['valor'], conta=r['conta'], deQuem=r['deQuem'], recorrencia=r['codigo'])
    l.update(o)
    if 'valor' in o:
        l['parteE'] = l['parteG'] = round(o['valor'] / 2, 2)
    return ins('lancamentos', l)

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

def abrir_lanc(p, mes, nome, acao):
    mes_da_tela(p, mes)
    p.click(f'.lista [data-acao="abrir-item"]:has-text("{nome}")'); p.wait_for_timeout(350)
    p.click(f'.folha [data-acao="{acao}"]'); p.wait_for_timeout(500)

# Salvar uma recorrência. "desde": proximos, ultimo, comeco ou um mês; se o app não perguntar, segue.
def salvar_regra(p, desde='proximos', foto_nome=None):
    p.click('[data-acao="salvar"]'); p.wait_for_timeout(450)
    if p.query_selector('.folha [data-acao="desde"]'):
        if foto_nome: foto(p, foto_nome)
        botoes = p.query_selector_all('.folha [data-acao="desde"]')
        {'proximos': botoes[0], 'comeco': botoes[-1], 'ultimo': botoes[min(1, len(botoes) - 1)]}[desde].click()
        p.wait_for_timeout(300)
    salvar_e_esperar(p)

def abrir_regra(p, nome):
    ir(p, 'recorrencias/todas'); p.click(f'.lista .item:has-text("{nome}")'); p.wait_for_timeout(450)

def valores(ls, *campos):
    return [tuple(l[c] for c in campos) for l in ls]

# 1. O caso que abriu o pacote: conta no lugar do cartão, em toda porta de entrada.
def parte_conta(nav):
    c, p = celular(nav)
    # Lançada pelo app em outubro, antes do ponto. O script cria novembro e dezembro.
    gravar(regra('Assinatura', '17', 189.9, CARTAO, inicio='2026-10-17', deQuem='Eduardo', pctE='', obs='plano antigo'))
    pedir({'acao': 'ler', 'grupos': {}}); atualizar(p)
    ok(valores(lancs('Assinatura'), 'data', 'conta') == [('2026-11-17', CARTAO), ('2026-12-17', CARTAO)], f"o script lançou novembro e dezembro no cartão ({valores(lancs('Assinatura'), 'data', 'conta')})")
    abrir_lanc(p, '2026-11', 'Assinatura', 'mudar-adiante')
    escolher(p, 'conta', CE); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ls = lancs('Assinatura')
    ok(valores(ls, 'conta', 'fatura', 'situacao') == [(CE, '', 'efetivado')] * 2, f"daqui em diante, de novembro: os dois lançados saem da conta, sem fatura ({valores(ls, 'conta', 'fatura', 'situacao')})")
    nova = [r for r in recs('Assinatura') if r['inicio'] == '2026-11-17']
    ok(len(nova) == 1 and nova[0]['conta'] == CE and nova[0]['obs'] == 'plano antigo', f"a regra nova começa em 17/11, na conta, e guarda a observação ({nova and nova[0]['obs']!r})")
    # Segunda mudança a partir do mesmo mês: a regra já começa nele.
    abrir_lanc(p, '2026-11', 'Assinatura', 'mudar-adiante')
    escolher(p, 'conta', CARTAO); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ls = lancs('Assinatura')
    ok(valores(ls, 'conta', 'fatura') == [(CARTAO, '2026-12'), (CARTAO, '2027-01')], f"de volta para o cartão, a partir do mês em que a regra começa: cada um na sua fatura ({valores(ls, 'conta', 'fatura')})")
    ok(len(recs('Assinatura')) == 2, f"sem criar regra à toa ({len(recs('Assinatura'))})")
    # Pela tela da recorrência.
    abrir_regra(p, 'Assinatura'); escolher(p, 'conta', CE); salvar_regra(p, 'comeco', '01-desde-quando')
    ls = lancs('Assinatura')
    ok(valores(ls, 'conta', 'fatura') == [(CE, '')] * 2, f"pela tela da recorrência, desde o começo: os dois mudam ({valores(ls, 'conta', 'fatura')})")
    abrir_regra(p, 'Assinatura'); escolher(p, 'conta', CARTAO); salvar_regra(p, 'ultimo')
    ls = lancs('Assinatura')
    ok(valores(ls, 'conta') == [(CE,), (CARTAO,)], f"do último em diante: só dezembro muda ({valores(ls, 'conta')})")
    # O mês que a pessoa já tinha mudado sozinho continua como ela deixou.
    abrir_lanc(p, '2026-12', 'Assinatura', 'editar-linha'); tocar(p, VAL); p.keyboard.type('9990'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    abrir_lanc(p, '2026-12', 'Assinatura', 'mudar-adiante'); ok('189,90' in p.input_value(VAL), f"o formulário abre com o valor da recorrência, e não com o do mês ({p.input_value(VAL)})")
    escolher(p, 'categoria', 'Lazer'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ls = lancs('Assinatura')
    ok((ls[1]['valor'], ls[1]['categoria']) == (99.9, 'Lazer') and max(recs('Assinatura'), key=lambda r: r['inicio'])['valor'] == 189.9, f"o valor mudado só em dezembro fica, e a categoria nova entra ({ls[1]['valor']}, {ls[1]['categoria']})")
    ok(not abas_com_problema(p), 'nenhum problema na planilha')
    c.close()

def abas_com_problema(p):
    ir(p, 'problemas'); return 'Nenhum problema' not in T(p, '#app')

# 2. Depois de mudar "de agora em diante", a lista tem de mostrar uma Assinatura só.
def parte_versoes(nav):
    c, p = celular(nav)
    r = regra('Assinatura', '17', 189.9, CARTAO, lancadaAte='2026-12-17')
    gravar(r, do_mes(r, '2026-11-17', fatura='2026-12'), do_mes(r, '2026-12-17', fatura='2027-01')); atualizar(p)
    abrir_regra(p, 'Assinatura'); escolher(p, 'conta', CE); salvar_regra(p, 'proximos')
    ir(p, 'recorrencias/todas')
    ativas = p.query_selector_all('.grupo')[0].inner_text()
    ok(ativas.count('Assinatura') == 1 and CE in ativas.split('Assinatura')[1], f"em Ativas, só a que vale agora ({ativas.count('Assinatura')})")
    foto(p, '02-lista', True)
    ok(valores(lancs('Assinatura'), 'conta') == [(CARTAO,)] * 2, 'os dois já lançados ficam no cartão, como pedido')
    mes_da_tela(p, '2027-01'); t = T(p, '#app')
    ok(t.count('Assinatura') == 1, f"em janeiro, uma Assinatura só ({t.count('Assinatura')})")
    # Mudar o nome troca também o que já foi lançado.
    abrir_regra(p, 'Assinatura'); p.fill('[data-campo="nome"]', 'Clube do livro'); salvar_regra(p, 'comeco')
    ok(len(recs('Clube do livro')) >= 1, 'o nome novo está na regra')
    abrir_regra(p, 'Academia'); p.fill('[data-campo="nome"]', 'Natação'); salvar_regra(p, 'comeco')
    ok(len(lancs('Natação')) == 2 and not lancs('Academia') and len(recs('Natação')) == 1, f"nome novo desde o começo: os lançamentos acompanham, sem dividir a regra ({len(lancs('Natação'))}, {len(recs('Natação'))})")
    # Divisão e valor novos.
    abrir_regra(p, 'Aluguel'); tocar(p, '[data-campo="valor"]'); p.keyboard.type('250000'); p.fill('[data-campo="pct"]', '60'); salvar_regra(p, 'ultimo')
    ls = lancs('Aluguel')
    ok(valores(ls, 'valor', 'parteE', 'parteG') == [(2300, 1150, 1150), (2500, 1500, 1000)], f"valor e divisão do último em diante ({valores(ls, 'valor', 'parteE', 'parteG')})")
    ok(not abas_com_problema(p), 'nenhum problema na planilha')
    c.close()

# 3. O dia da recorrência não pode mudar sozinho.
def parte_datas(nav):
    c, p = celular(nav)
    r = regra('Condomínio', '10', 800, CE); r31 = regra('Seguro', '30', 90, CE, inicio='2026-10-31')
    r5 = regra('Luz do sítio', '17', 70, CE); rc = regra('Streaming', '20', 30, CARTAO, lancadaAte='2026-12-20')
    gravar(r, do_mes(r, '2026-11-10'), do_mes(r, '2026-12-08'), r31, r5, do_mes(r5, '2026-11-17'), do_mes(r5, '2026-12-17'),
           rc, do_mes(rc, '2026-11-20', fatura='2026-12'), do_mes(rc, '2026-12-20', fatura='2027-01')); atualizar(p)
    abrir_lanc(p, '2026-12', 'Condomínio', 'mudar-adiante'); tocar(p, VAL); p.keyboard.type('85000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    n = max(recs('Condomínio'), key=lambda x: x['inicio'])
    ok(n['inicio'] == '2026-12-10' and n['valor'] == 850, f"pago dia 8, vence dia 10: a regra nova continua no dia 10 ({n['inicio']})")
    ok(valores(lancs('Condomínio'), 'data', 'valor') == [('2026-11-10', 800), ('2026-12-08', 850)], f"e dezembro muda, na data em que foi pago ({valores(lancs('Condomínio'), 'data', 'valor')})")
    abrir_lanc(p, '2026-11', 'Seguro', 'mudar-adiante'); tocar(p, VAL); p.keyboard.type('9500'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    mes_da_tela(p, '2027-01'); t = T(p, '#app'); mes_da_tela(p, '2026-11'); t11 = T(p, '#app'); mes_da_tela(p, '2026-12'); t12 = T(p, '#app')
    dia = lambda t: re.search(r'(\d\d/\d\d)\n(?:(?!\d\d/\d\d).)*Seguro', t, re.S)
    ok(max(x['inicio'] for x in recs('Seguro')).endswith('-31'), f"mudada em novembro, que tem 30 dias, a do dia 31 continua no dia 31 ({[x['inicio'] for x in recs('Seguro')]})")
    ok(t11.count('Seguro') == 1 and t12.count('Seguro') == 1 and t.count('Seguro') == 1, f"e aparece uma vez por mês ({t11.count('Seguro')}, {t12.count('Seguro')}, {t.count('Seguro')})")
    # Vencimento de dia 16 para dia 5: janeiro não pode sumir.
    abrir_regra(p, 'Luz do sítio'); por_data(p, 'inicio', '2026-11-05'); salvar_regra(p, 'proximos')
    mes_da_tela(p, '2027-01'); t = T(p, '#app'); mes_da_tela(p, '2027-02')
    ok('Luz do sítio' in t and 'Luz do sítio' in T(p, '#app'), 'do dia 16 para o dia 5: janeiro continua na previsão')
    # Primeira data corrigida para antes: a pessoa esperava ver outubro... aqui, novembro.
    rx = regra('Jornal', '12', 25, CE, inicio='2026-12-12'); gravar(rx, do_mes(rx, '2026-12-12')); atualizar(p)
    abrir_regra(p, 'Jornal'); por_data(p, 'inicio', '2026-11-12'); salvar_regra(p, 'proximos')
    mes_da_tela(p, '2026-11')
    ok('Jornal' in T(p, '#app') and [x['inicio'] for x in recs('Jornal')] == ['2026-11-12'], f"primeira data para trás: novembro aparece ({[x['inicio'] for x in recs('Jornal')]})")
    ry = regra('Nuvem', '12', 10, CARTAO, inicio='2026-12-12', lancadaAte='2026-12-12'); gravar(ry, do_mes(ry, '2026-12-12', fatura='2027-01')); atualizar(p)
    abrir_regra(p, 'Nuvem'); por_data(p, 'inicio', '2026-11-12'); salvar_regra(p, 'proximos'); pedir({'acao': 'ler', 'grupos': {}})
    ok(valores(lancs('Nuvem'), 'data', 'fatura') == [('2026-11-12', '2026-12'), ('2026-12-12', '2027-01')], f"no cartão, o mês que faltava é lançado na fatura dele ({valores(lancs('Nuvem'), 'data', 'fatura')})")
    ok(not abas_com_problema(p), 'nenhum problema na planilha')
    c.close()

# 4. Valor que varia: o valor digitado tem de valer até o próximo pagamento.
def parte_estimada(nav):
    c, p = celular(nav)
    r = regra('Luz', '15', 200, CE, valorE='estimado')
    gravar(r, do_mes(r, '2026-11-15', valor=210), do_mes(r, '2026-12-15', valor=230)); atualizar(p)
    mes_da_tela(p, '2027-01'); ok('220,00' in p.inner_text('.lista [data-acao="abrir-item"]:has-text("Luz")').replace('\xa0', ' '), 'antes: a previsão é a média, 220')
    abrir_regra(p, 'Luz'); tocar(p, '[data-campo="valor"]'); p.keyboard.type('30000'); foto(p, '03-valor-varia'); salvar_regra(p, 'comeco')
    mes_da_tela(p, '2027-01'); t = p.inner_text('.lista [data-acao="abrir-item"]:has-text("Luz")').replace('\xa0', ' ')
    ok('300,00' in t, f'valor mudado para 300: janeiro passa a prever 300 ({t!r})')
    ok(valores(lancs('Luz'), 'valor') == [(210,), (230,)], 'o que foi pago de verdade não muda')
    abrir_lanc(p, '2027-02', 'Luz', 'mudar-adiante'); tocar(p, VAL); p.keyboard.type('35000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    mes_da_tela(p, '2027-01'); a = p.inner_text('.lista [data-acao="abrir-item"]:has-text("Luz")').replace('\xa0', ' '); mes_da_tela(p, '2027-02'); b = p.inner_text('.lista [data-acao="abrir-item"]:has-text("Luz")').replace('\xa0', ' ')
    ok('300,00' in a and '350,00' in b, f'daqui em diante, de fevereiro: 350, e janeiro fica em 300 ({a!r}, {b!r})')
    # Mudar só a conta não recomeça a média.
    r2 = regra('Água', '14', 100, CE, valorE='estimado'); gravar(r2, do_mes(r2, '2026-11-14', valor=120), do_mes(r2, '2026-12-14', valor=140)); atualizar(p)
    abrir_regra(p, 'Água'); escolher(p, 'conta', CG); salvar_regra(p, 'proximos')
    mes_da_tela(p, '2027-01'); t = p.inner_text('.lista [data-acao="abrir-item"]:has-text("Água")').replace('\xa0', ' ')
    ok('130,00' in t and CG in t, f'trocar só a conta mantém a média ({t!r})')
    c.close()

# 5. Data de fim e Encerrar: o que vinha depois tem de sumir.
def parte_termino(nav):
    c, p = celular(nav)
    r = regra('Curso', '17', 300, CE)
    gravar(r, do_mes(r, '2026-11-17')); atualizar(p)
    abrir_regra(p, 'Curso'); tocar(p, '[data-campo="valor"]'); p.keyboard.type('35000'); p.click('[data-acao="ate"][data-valor="data"]'); por_data(p, 'fim', '2026-12-10'); salvar_regra(p, 'proximos')
    mes_da_tela(p, '2026-12'); a = 'Curso' in T(p, '#app'); mes_da_tela(p, '2027-01')
    ok(not a and 'Curso' not in T(p, '#app'), 'valor e data de fim juntos: a data de fim vale')
    r = regra('Diarista', '18', 180, CE); gravar(r, do_mes(r, '2026-11-18'), do_mes(r, '2026-12-18')); atualizar(p)
    abrir_lanc(p, '2027-02', 'Diarista', 'mudar-mes'); tocar(p, VAL); p.keyboard.type('25000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    abrir_lanc(p, '2027-01', 'Diarista', 'encerrar'); p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p)
    mes_da_tela(p, '2027-02')
    ok('Diarista' not in T(p, '#app') and len(lancs('Diarista')) == 2, f"encerrada em janeiro: o mês de fevereiro que tinha sido mudado some ({len(lancs('Diarista'))})")
    c.close()

# 6. Duas mudanças seguidas, com a primeira ainda a caminho da planilha.
def parte_pressa(nav):
    c, p = celular(nav)
    atraso(1500)
    abrir_lanc(p, '2026-12', 'Pizzaria', 'editar-linha'); tocar(p, VAL); p.keyboard.type('10000'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(500)
    abrir_lanc(p, '2026-12', 'Pizzaria', 'editar-linha'); p.wait_for_timeout(2500)
    p.fill('[data-campo="obs"]', 'com amigos'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(2600)
    l = lancs('Pizzaria')[0]
    ok((l['valor'], l['obs']) == (100, 'com amigos'), f"lançamento mudado duas vezes seguidas: as duas entram ({l['valor']}, {l['obs']!r})")
    # Muda e apaga em seguida.
    abrir_lanc(p, '2026-12', 'Pizzaria', 'editar-linha'); tocar(p, VAL); p.keyboard.type('11000'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400)
    mes_da_tela(p, '2026-12'); p.click('.lista [data-acao="abrir-item"]:has-text("Pizzaria")'); p.wait_for_timeout(350); p.click('.folha [data-acao="apagar-linha"]'); p.wait_for_timeout(2600)
    p.click('.folha [data-acao="sim"]'); p.wait_for_timeout(2600)
    ok(not lancs('Pizzaria'), f"mudado e apagado em seguida: some da planilha ({len(lancs('Pizzaria'))})")
    # A recorrência aberta enquanto o script lança o mês dela.
    gravar(regra('Assinatura', '17', 189.9, CARTAO)); p.wait_for_timeout(200); 
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(2200)
    c.close()
    atraso(300)
    c, p = celular(nav)
    gravar(regra('Celular', '18', 59.9, CARTAO, lancadaAte='2026-11-18'))
    estado = recs('Celular')[0]
    atualizar(p); abrir_regra(p, 'Celular')
    gravar(alterar('recorrencias', recs('Celular')[0], lancadaAte='2026-12-18'))
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(1500)
    p.fill('[data-campo="obs"]', 'plano novo'); salvar_regra(p, 'proximos')
    r = recs('Celular')[0]
    ok((r['obs'], r['lancadaAte']) == ('plano novo', '2026-12-18'), f"o script marcou o mês enquanto a tela estava aberta: a mudança entra e a marca fica ({r['obs']!r}, {r['lancadaAte']})")
    # O gasto de um plano mudado, e o plano valendo em seguida.
    gravar(ins('planejados', dict(codigo='PVIAGEM', nome='Viagem de julho', categoria='Lazer', valor=5000, data='2027-07-10', conta=CE, parcelas=1, deQuem='Casal', pctE=50, obs='', ligado='não', lancamento='')))
    atualizar(p); atraso(1500)
    ir(p, 'plano/PVIAGEM'); p.click('.li:has-text("Viagem de julho")'); p.wait_for_timeout(400); tocar(p, '[data-campo="valor"]'); p.keyboard.type('700000'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(500)
    p.click('[data-acao="vamos-fazer"]'); p.wait_for_timeout(4500)
    x = abas()['planejados'][0]
    ok((x['valor'], x['ligado']) == (7000, 'sim'), f"gasto com valor novo e plano valendo em seguida: os dois ficam ({x['valor']}, {x['ligado']})")
    atraso(300)
    # A outra pessoa muda outra coisa na mesma linha.
    l = linha_lanc(data='2026-12-20', nome='Farmácia', categoria='Saúde', valor=50, conta=CE); gravar(ins('lancamentos', l)); atualizar(p)
    abrir_lanc(p, '2026-12', 'Farmácia', 'editar-linha')
    gravar(alterar('lancamentos', lancs('Farmácia')[0], obs='remédio da Geovana'))
    escolher(p, 'categoria', 'Compras'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p); p.wait_for_timeout(700)
    l = lancs('Farmácia')[0]
    ok((l['categoria'], l['obs']) == ('Compras', 'remédio da Geovana'), f"cada um mudou um campo da mesma linha: ficam os dois ({l['categoria']}, {l['obs']!r})")
    # Os dois mudam o mesmo campo: continua avisando, sem passar por cima.
    abrir_lanc(p, '2026-12', 'Farmácia', 'editar-linha')
    gravar(alterar('lancamentos', lancs('Farmácia')[0], valor=70, parteE=35, parteG=35))
    tocar(p, VAL); p.keyboard.type('6000'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(900)
    t = T(p, '.recado') if p.query_selector('.recado') else ''
    ok('não entrou' in t and lancs('Farmácia')[0]['valor'] == 70, f"os dois mudaram o valor: o app avisa e fica o que está na planilha ({t!r})")
    c.close()

# 7. Voltar sem salvar joga fora o que foi digitado, e a tela reabre com o que está gravado.
def parte_rascunho(nav):
    c, p = celular(nav)
    ir(p, 'cadastro'); p.click(f'.item:has-text("{CE}")'); p.wait_for_timeout(400)
    tocar(p, '[data-campo="saldoInicial"]'); p.keyboard.type('99900'); p.click('[data-acao="voltar"]'); p.wait_for_timeout(400)
    p.click(f'.item:has-text("{CE}")'); p.wait_for_timeout(400)
    ok(p.input_value('[data-campo="saldoInicial"]') == '3.200,00', f"conta: voltar sem salvar e reabrir mostra o saldo gravado ({p.input_value('[data-campo=saldoInicial]')})")
    p.click('[data-acao="voltar"]'); p.wait_for_timeout(300)
    gravar(alterar('contas', next(x for x in abas()['contas'] if x['nome'] == CE), saldoInicial=3500)); atualizar(p)
    ir(p, 'cadastro'); p.click(f'.item:has-text("{CE}")'); p.wait_for_timeout(400); p.click('[data-acao="salvar-cadastro"]'); salvar_e_esperar(p)
    s = next(x for x in abas()['contas'] if x['nome'] == CE)['saldoInicial']
    ok(s == 3500, f'conta mudada pela outra pessoa: abrir e salvar não desfaz ({s})')
    # Configurações e Ponto de partida guardam a mesma dívida.
    ir(p, 'configuracoes'); p.click('[data-acao="voltar"]'); p.wait_for_timeout(300)
    gravar(alterar('configuracoes', next(x for x in abas()['configuracoes'] if x['chave'] == 'dívida no ponto de partida'), valor=318.4)); atualizar(p)
    ir(p, 'configuracoes')
    ok(p.input_value('[data-campo="divida"]') == '318,40', f"Configurações reabre com a dívida gravada ({p.input_value('[data-campo=divida]')})")
    p.click('[data-acao="salvar-config"]'); salvar_e_esperar(p)
    ok(config('dívida no ponto de partida') == 318.4, f"e salvar não desfaz a dívida ({config('dívida no ponto de partida')})")
    ir(p, 'ponto'); p.wait_for_timeout(200); ir(p, 'mais')
    gravar(alterar('configuracoes', next(x for x in abas()['configuracoes'] if x['chave'] == 'data do ponto de partida'), valor='2026-11-05')); atualizar(p)
    ir(p, 'ponto'); p.click('[data-acao="proxima"]'); salvar_e_esperar(p)
    ok(config('data do ponto de partida') == '2026-11-05', f"Ponto de partida reaberto não volta a data antiga ({config('data do ponto de partida')})")
    # Dono que já estava marcado.
    ir(p, 'cadastro'); p.click(f'.item:has-text("{CARTAO}")'); p.wait_for_timeout(400); p.click('[data-acao="dono"][data-valor="Eduardo"]'); p.wait_for_timeout(200); p.click('[data-acao="salvar-cadastro"]'); salvar_e_esperar(p)
    ok(next(x for x in abas()['cartoes'])['contaPaga'] == CE, f"tocar no dono que já estava marcado não apaga a conta que paga a fatura ({abas()['cartoes'][0]['contaPaga']!r})")
    c.close()

# 8. Lançamento comum: só muda o que a pessoa mudou.
def parte_lancamento(nav):
    c, p = celular(nav)
    gravar(ins('lancamentos', linha_lanc(data='2026-12-21', nome='Padaria', categoria='Alimentação', valor=20, conta=CG, deQuem='Geovana', criadoPor='Geovana')),
           ins('lancamentos', linha_lanc(data='2026-12-22', nome='Mercadinho', categoria='Compras', valor=80, conta=CARTAO, fatura='2027-01')),
           ins('lancamentos', linha_lanc(data='2026-11-01', tipo='ajuste', nome='Ajuste do ponto de partida', valor=500, conta=CARTAO, fatura='2026-11')))
    atualizar(p)
    abrir_lanc(p, '2026-12', 'Mercadinho', 'editar-linha'); p.fill('[data-campo="nome"]', 'Pada'); p.type('[data-campo="nome"]', 'ria'); p.wait_for_timeout(250)
    if p.query_selector('[data-acao="sugestao"]'): p.click('[data-acao="sugestao"]')
    p.wait_for_timeout(250); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    l = [x for x in lancs('Padaria') if x['valor'] == 80][0]
    ok((l['conta'], l['categoria'], l['deQuem']) == (CARTAO, 'Compras', 'Casal'), f"trocar o nome por um já usado não troca conta, categoria nem de quem ({l['conta']}, {l['categoria']}, {l['deQuem']})")
    # Num novo, a conta escolhida antes do nome fica.
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.keyboard.type('1500'); escolher(p, 'conta', CARTAO)
    p.type('[data-campo="nome"]', 'Pizz'); p.wait_for_timeout(250); p.click('[data-acao="sugestao"]'); p.wait_for_timeout(250); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    l = [x for x in lancs('Pizzaria') if x['valor'] == 15]
    ok(l and (l[0]['conta'], l[0]['categoria']) == (CARTAO, 'Alimentação'), f"num lançamento novo, a sugestão de nome respeita a conta já escolhida ({l and l[0]['conta']})")
    abrir_lanc(p, '2026-11', 'Ajuste do ponto', 'editar-linha'); por_data(p, 'data', '2026-11-05'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    l = lancs('Ajuste do ponto de partida')[0]
    ok((l['data'], l['fatura']) == ('2026-11-05', '2026-11'), f"ajuste de fatura com a data mudada continua na fatura dele ({l['data']}, {l['fatura']})")
    # Compra parcelada com uma parcela corrigida à mão: mudar só o nome não refaz as outras.
    g = lancs('Geladeira'); gravar(alterar('lancamentos', g[2], valor=399, parteE=199.5, parteG=199.5, fatura='2027-03')); atualizar(p)
    abrir_lanc(p, '2026-12', 'Geladeira', 'editar-compra'); p.fill('[data-campo="nome"]', 'Geladeira nova'); escolher(p, 'categoria', 'Moradia'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    n = lancs('Geladeira nova')
    ok(len(n) == 12 and (n[2]['valor'], n[2]['fatura']) == (399, '2027-03') and [x['codigo'] for x in n] == [x['codigo'] for x in g] and {x['categoria'] for x in n} == {'Moradia'}, f"compra inteira com nome e categoria novos: as parcelas ficam como estavam ({len(n)}, {n and n[2]['valor']}, {n and n[2]['fatura']})")
    # O mês de uma recorrência não pode ir para outro mês.
    abrir_lanc(p, '2026-12', 'Academia', 'editar-linha'); por_data(p, 'data', '2026-11-30'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(500)
    ok('dezembro' in T(p, '#app') and p.query_selector(VAL) is not None, 'recorrência: data em outro mês é recusada, como no Confirmar')
    if p.query_selector('[data-acao="fechar"]'): p.click('[data-acao="fechar"]')
    salvar_e_esperar(p); mes_da_tela(p, '2026-12')
    ok(T(p, '#app').count('Academia') == 1, 'e dezembro não volta a ficar pendente')
    # Data levada para a frente, na conta: volta a esperar confirmação, como num lançamento novo.
    gravar(ins('lancamentos', linha_lanc(data='2026-12-18', nome='Dentista', categoria='Saúde', valor=250, conta=CE))); atualizar(p)
    abrir_lanc(p, '2026-12', 'Dentista', 'editar-linha'); por_data(p, 'data', '2027-01-20'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok(lancs('Dentista')[0]['situacao'] == 'previsto', f"na conta, data levada para a frente volta a ser previsto ({lancs('Dentista')[0]['situacao']})")
    c.close()

# 9. Dois celulares, ou o celular e o script, na mesma recorrência: nada em dobro.
def lancar(p, tipo):
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.click(f'[data-acao="tipo"][data-valor="{tipo}"]'); p.wait_for_timeout(300)

def parte_toque(nav):
    # O primeiro toque depois de digitar tem de valer, com o mouse e com o dedo.
    for jeito in ('click', 'tap'):
        loja = 'Loja ' + jeito
        gravar(ins('lancamentos', linha_lanc(data='2026-12-18', nome=loja, categoria='Alimentação', valor=90, conta=CE)))
        c, p = celular(nav)
        toque = getattr(p, jeito)
        abrir_lanc(p, '2026-12', loja, 'estornar'); digitar(p, VAL, '3000'); toque('[data-acao="mandou"][data-valor="nao"]'); p.wait_for_timeout(250)
        ok(p.get_attribute('[data-acao="mandou"][data-valor="nao"]', 'aria-pressed') == 'true', f'{jeito}: digitar o valor e tocar em Não vale de primeira')
        toque('[data-acao="salvar"]'); salvar_e_esperar(p)
        n = len(lancs(loja))
        lancar(p, 'despesa'); digitar(p, VAL, '4000'); p.click('[data-campo="nome"]'); p.keyboard.type(loja); toque('[data-acao="salvar"]'); salvar_e_esperar(p)
        l = [x for x in lancs(loja) if x['valor'] == 40]
        ok(len(lancs(loja)) == n + 1 and l[-1]['categoria'] == 'Alimentação', f'{jeito}: escrever um nome que já existe e tocar em Salvar grava de primeira ({len(lancs(loja)) - n})')
        lancar(p, 'despesa'); p.click('[data-campo="nome"]'); p.keyboard.type(loja); toque('[data-acao="dequem"][data-valor="Geovana"]'); p.wait_for_timeout(300)
        ok(p.get_attribute('[data-acao="dequem"][data-valor="Geovana"]', 'aria-pressed') == 'true' and p.get_attribute('.cat-op[aria-pressed="true"]', 'data-nome') == 'Alimentação', f'{jeito}: e o toque em De quem também, com a categoria do nome')
        p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
        c.close()

def parte_dois(nav):
    c, p = celular(nav)
    r = regra('Gás', '20', 60, CE); gravar(r); atualizar(p)
    mes_da_tela(p, '2026-12'); p.click('.lista [data-acao="abrir-item"]:has-text("Gás")'); p.wait_for_timeout(350); p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(350)
    gravar(do_mes(r, '2026-12-20')); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(1300)
    p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p)
    ok(len([x for x in lancs('Gás') if x['data'].startswith('2026-12')]) == 1, f"os dois confirmam o mesmo mês: fica um lançamento ({len(lancs('Gás'))})")
    # Planejado confirmado aqui e no outro celular.
    gravar(ins('planejados', dict(codigo='PSOFA', nome='Sofá', categoria='Moradia', valor=1500, data='2026-12-28', conta=CE, parcelas=1, deQuem='Casal', pctE=50, obs='', ligado='sim', lancamento='')))
    atualizar(p); mes_da_tela(p, '2026-12'); p.click('.lista [data-acao="abrir-item"]:has-text("Sofá")'); p.wait_for_timeout(350); p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(350)
    l = linha_lanc(data='2026-12-23', nome='Sofá', categoria='Moradia', valor=1500, conta=CE)
    gravar(ins('lancamentos', l), alterar('planejados', abas()['planejados'][0], lancamento=l['codigo'])); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(1300)
    p.click('.folha [data-acao="sim"]'); salvar_e_esperar(p)
    ok(len(lancs('Sofá')) == 1, f"planejado confirmado nos dois celulares: um lançamento só ({len(lancs('Sofá'))})")
    # "Mudar só este mês" aberto enquanto o mês é lançado: a mudança vale no que foi lançado.
    r = regra('Faxina', '29', 100, CE); gravar(r); atualizar(p)
    abrir_lanc(p, '2026-12', 'Faxina', 'mudar-mes'); gravar(do_mes(r, '2026-12-29', situacao='previsto')); p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(1300)
    tocar(p, VAL); p.keyboard.type('13000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok(valores(lancs('Faxina'), 'data', 'valor') == [('2026-12-29', 130)], f"mudar só este mês, com o mês lançado no meio: um só, com o valor novo ({valores(lancs('Faxina'), 'data', 'valor')})")
    c.close()

# 10. Cartão: o que muda e o que não muda.
def parte_cartao(nav):
    c, p = celular(nav)
    ir(p, 'cartao/' + CARTAO.replace(' ', '%20')); t = T(p, '#app')
    ok('fatura em que estão' in t, 'a tela do cartão diz que mudar o fechamento não mexe nas compras já lançadas')
    foto(p, '05-cartao', True)
    c.close()

# Quanto sobra à direita do "Não" até a beira da tela, e quanto a página passa da largura.
FOLGA = "(() => { const n = document.querySelector('[data-acao=mandou][data-valor=nao]').getBoundingClientRect(); return [innerWidth - n.right, document.documentElement.scrollWidth - innerWidth]; })()"

# 11. Acerto de ponta a ponta, e o "Recebi de volta" que já manda a parte do outro.
def parte_acerto(nav):
    def acertos():
        return sorted([l for l in abas()['lancamentos'] if l['tipo'] == 'acerto'], key=lambda l: l['_linha'])
    c, p = celular(nav)
    lancar(p, 'acerto'); digitar(p, VAL, '3240'); escolher(p, 'conta', CG); escolher(p, 'conta', CE)
    ok(p.input_value('[data-campo="destino"]') == CG, f"trocar de que conta sai inverte o sentido, sem deixar campo vazio ({p.input_value('[data-campo=destino]')!r})")
    por_data(p, 'data', '2026-11-17'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    a = acertos()[-1]
    ok((a['data'], a['valor'], a['conta'], a['destino'], a['situacao']) == ('2026-11-17', 32.4, CE, CG, 'efetivado'), f"o Acerto chega à planilha no sentido escolhido ({a['data']}, {a['valor']}, {a['conta']}, {a['destino']})")
    mes_da_tela(p, '2026-11'); ok('Acerto (Pix)' in T(p, '#app'), 'e aparece na lista de novembro')
    lancar(p, 'acerto'); digitar(p, VAL, '1000'); escolher(p, 'destino', ''); p.click('[data-acao="salvar"]'); p.wait_for_timeout(500)
    ok(p.query_selector('.erro-campo') is not None and p.query_selector(VAL) is not None and len(acertos()) == 1, 'faltando a conta que recebe, a tela avisa no campo e não finge que lançou')
    p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
    # Recebi de volta, do casal, com a parte dela já mandada.
    def volta(valor, conta, nome, mandou):
        lancar(p, 'receita'); p.click('[data-acao="volta"][data-valor="1"]'); p.wait_for_timeout(300); digitar(p, VAL, valor); p.fill('[data-campo="nome"]', nome); escolher(p, 'categoria', 'Alimentação')
        if conta: escolher(p, 'conta', conta)
        por_data(p, 'data', '2026-11-17'); p.click(f'[data-acao="mandou"][data-valor="{mandou}"]') if mandou else None; p.wait_for_timeout(250)
    volta('6480', None, 'Rateio da festa', ''); p.click('[data-acao="salvar"]'); p.wait_for_timeout(700)
    ok('Toque em Sim ou em Não.' in T(p, '#app') and not lancs('Rateio da festa'), 'sem responder, a tela pergunta de novo e não lança pela metade')
    p.click('[data-acao="mandou"][data-valor="nao"]'); p.wait_for_timeout(250); ok(not p.query_selector('.erro-campo'), 'respondeu, o aviso some')
    r = p.evaluate(FOLGA)
    ok(r[0] >= 13 and r[1] <= 0, f"os botões cabem na linha ({r})")
    ok('você fica devendo R$ 32,40' in T(p, '#app').replace('\xa0', ' '), 'com Não, a tela diz quanto fica devendo'); foto(p, '06-volta-nao')
    p.click('[data-acao="mandou"][data-valor="sim"]'); p.wait_for_timeout(250); foto(p, '07-volta-sim'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    a, l = acertos()[-1], lancs('Rateio da festa')
    ok(len(acertos()) == 2 and (a['data'], a['valor'], a['conta'], a['destino']) == ('2026-11-17', 32.4, CE, CG) and [x['valor'] for x in l] == [-64.8], f"com Sim, o acerto vai junto, na mesma data ({a['valor']}, {a['conta']}, {a['destino']}, {[x['valor'] for x in l]})")
    ok(not abas_com_problema(p), 'nenhum problema na planilha')
    # Divisão diferente de meio a meio: a parte do outro, e não a metade.
    volta('10000', None, 'Mercadão', 'sim'); p.click('[data-acao="divisao"]'); p.wait_for_timeout(300); p.click('[data-acao="atalho"][data-pct="70"]'); p.wait_for_timeout(300); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok(acertos()[-1]['valor'] == 30, f"70/30: o acerto é de 30, a parte dela ({acertos()[-1]['valor']})")
    # Só do Eduardo, ou no cartão: não pergunta.
    lancar(p, 'receita'); p.click('[data-acao="volta"][data-valor="1"]'); p.wait_for_timeout(300); digitar(p, VAL, '5000'); p.click('[data-acao="dequem"][data-valor="Eduardo"]'); p.wait_for_timeout(300)
    ok(not p.query_selector('[data-acao="mandou"]'), 'devolução só do Eduardo não pergunta nada'); p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
    # Estornar um gasto do casal pago na conta.
    abrir_lanc(p, '2026-12', 'Pizzaria', 'estornar'); p.click('[data-acao="mandou"][data-valor="sim"]'); p.wait_for_timeout(250); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok(acertos()[-1]['valor'] == 210 and acertos()[-1]['destino'] == CG, f"Estornar também pergunta ({acertos()[-1]['valor']})")
    c.close()
    # Num celular de 360 pontos, no escuro: a pergunta e os botões cabem.
    c, p = celular(nav, 'Eduardo', 360, True)
    volta('123456789', None, 'Rateio grande', 'sim'); p.evaluate("document.querySelector('[data-campo=mandou]').scrollIntoView({ block: 'center' })"); p.wait_for_timeout(200)
    r = p.evaluate(FOLGA)
    ok(r[0] >= 13 and r[1] <= 0, f"em 360 de largura também cabem ({r})"); foto(p, '08-volta-360')
    c.close()
    # No celular dela, com o dinheiro na conta dele.
    c, p = celular(nav, 'Geovana')
    volta('6000', CE, 'Ingresso', 'nao'); t = T(p, '#app').replace('\xa0', ' ')
    ok('O Eduardo já mandou a sua parte?' in t and 'o Eduardo fica devendo R$ 30,00' in t, 'no celular dela, a pergunta vem do lado dela')
    c.close()

def parte_textos(nav):
    c, p = celular(nav)
    vistos = {}
    for rota in ['recorrencias', 'recorrencias/todas', 'recorrencia/nova', 'mais', 'cadastro', 'configuracoes']:
        ir(p, rota); vistos[rota] = T(p, '#app')
    abrir_regra(p, 'Aluguel'); vistos['regra'] = T(p, '#app'); escolher(p, 'conta', CARTAO); p.click('[data-acao="salvar"]'); p.wait_for_timeout(450)
    if p.query_selector('.folha'): vistos['desde'] = T(p, '.folha')
    ok('desde' in vistos, 'ao salvar, o app pergunta a partir de quando vale')
    com_traco = [r for r, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--', t)]
    ok(not com_traco, f'nenhuma tela com travessão ({com_traco})')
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
