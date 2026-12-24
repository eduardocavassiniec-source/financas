# Conferência do pacote 8 (24/12): repetição com número de vezes, na conta e no cartão. O número
# digitado, a data em que acaba, a que já começou, qual é a vez de cada mês, quantas faltam e a
# contagem depois de mudar no meio. Dados inventados. Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8794 node testes/servidor-local.js
# PARTE=lancar,comecou,sozinha,cartao,data,erros,regra,meio,receita,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8794')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada14'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'lancar,comecou,sozinha,cartao,data,erros,regra,meio,receita,largura,textos').split(',')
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
    ir(p, 'recorrencias'); p.click(f'.lista .item:has-text("{nome}")'); p.wait_for_timeout(450)

def valores(ls, *campos):
    return [tuple(l[c] for c in campos) for l in ls]

def rec(nome):
    return recs(nome)[0]

# Abre o Lançar e preenche o básico. "teclas" é o valor em centavos.
def lancar(p, nome, teclas, conta=None, categoria='Moradia', tipo=None):
    ir(p, 'inicio'); p.click('.barra .mais'); p.wait_for_timeout(450)
    if tipo: p.click(f'[data-acao="tipo"][data-valor="{tipo}"]'); p.wait_for_timeout(350)
    p.keyboard.type(teclas)
    p.fill('[data-campo="nome"]', nome); p.locator('[data-campo="nome"]').blur(); p.wait_for_timeout(150)
    escolher(p, 'categoria', categoria)
    if conta: escolher(p, 'conta', conta)

def ate(p, valor):
    p.click(f'[data-acao="ate"][data-valor="{valor}"]'); p.wait_for_timeout(500)

def repetir(p, vezes):
    p.click('[data-acao="repete"]'); p.wait_for_timeout(500); ate(p, 'vezes')
    tocar(p, '[data-campo="vezes"]'); p.keyboard.type(str(vezes)); p.wait_for_timeout(120)

def salvar(p):
    p.click('.rodape-fixo [data-acao="salvar"]'); salvar_e_esperar(p)

def resumo(p):
    return T(p, '.resumo-fim').replace('\n', ' ')

# A etiqueta com a vez, na lista de um mês: "5/24", ou nada.
def vez_na_lista(p, mes, nome):
    mes_da_tela(p, mes)
    e = p.query_selector(f'.lista .item:has-text("{nome}")')
    if not e: return None
    t = [x.inner_text() for x in e.query_selector_all('.tag') if '/' in x.inner_text()]
    return t[0] if t else ''

def na_lista_de_regras(p, nome):
    ir(p, 'recorrencias'); return T(p, f'.lista .item:has-text("{nome}")')

# 1. O caso da Geovana: 24 vezes, fora do cartão.
def parte_lancar(nav):
    c, p = celular(nav, 'Geovana')
    lancar(p, 'Curso', '35000', CG)
    ok(p.query_selector('.ate-quando') is None, 'sem repetir, o Lançar não pergunta até quando')
    p.click('[data-acao="repete"]'); p.wait_for_timeout(200)
    ok(p.get_attribute('[data-acao="ate"][data-valor=""]', 'aria-pressed') == 'true' and p.query_selector('.resumo-fim') is None, 'repetir começa sem fim, como era')
    ok('Valor de cada vez' in T(p, '.valor-grande') and 'Primeira vez' in T(p, '.papel'), 'o valor é o de cada vez, e a data é a da primeira')
    ate(p, 'vezes'); tocar(p, '[data-campo="vezes"]'); p.keyboard.type('24'); p.wait_for_timeout(120)
    ok(p.input_value('[data-campo="vezes"]') == '24', f"tocar no número e digitar 24 troca o que estava lá ({p.input_value('[data-campo=\"vezes\"]')})")
    ok(resumo(p) == 'A última é em 23/11/2028. No total, R$ 8.400,00.', f'o resumo diz a última e o total ({resumo(p)!r})')
    ok(p.evaluate("document.querySelector('.ate-quando').getBoundingClientRect().bottom <= document.querySelector('.rodape-fixo').getBoundingClientRect().top"), 'o Até quando inteiro fica à vista, em cima do Salvar')
    foto(p, 'lancar-24')
    p.click('[data-acao="vezes"][data-delta="1"]'); p.wait_for_timeout(150)
    ok(p.input_value('[data-campo="vezes"]') == '25' and '23/12/2028' in resumo(p), 'o botão + soma uma vez, no primeiro toque depois de digitar')
    p.click('[data-acao="vezes"][data-delta="-1"]'); p.wait_for_timeout(150)
    tocar(p, VAL); p.keyboard.type('40000'); p.wait_for_timeout(120)
    ok('R$ 9.600,00' in resumo(p), f'mudar o valor refaz o total na hora ({resumo(p)!r})')
    salvar(p)
    r, l = rec('Curso'), lancs('Curso')
    ok((r['inicio'], r['fim'], r['valor'], r['conta'], r['automatica']) == ('2026-12-23', '2028-11-23', 400, CG, 'não'), f"planilha: a regra vai de 23/12/2026 a 23/11/2028 ({r['inicio']}, {r['fim']}, {r['valor']})")
    ok(valores(l, 'data', 'valor', 'situacao') == [('2026-12-23', 400, 'efetivado')], f'planilha: só a primeira virou lançamento ({valores(l, "data", "valor", "situacao")})')
    ok(vez_na_lista(p, '2026-12', 'Curso') == '1/24' and vez_na_lista(p, '2027-01', 'Curso') == '2/24', 'na lista, dezembro é 1/24 e janeiro é 2/24')
    p.click('.lista .item:has-text("Curso")'); p.wait_for_timeout(350)
    ok('2 de 24 vezes' in T(p, '.folha'), 'a folha do mês diz 2 de 24 vezes'); foto(p, 'folha')
    p.click('.folha [data-acao="confirmar"]'); p.wait_for_timeout(400); p.keyboard.press('Escape'); ir(p, 'inicio')
    ok(vez_na_lista(p, '2028-11', 'Curso') == '24/24' and vez_na_lista(p, '2028-12', 'Curso') is None, 'novembro de 2028 é 24/24, e em dezembro ela não aparece mais')
    t = na_lista_de_regras(p, 'Curso')
    ok('faltam 23 de 24' in t and 'próxima 23/01' in t, f'em Recorrências, faltam 23 de 24 e a próxima é a de janeiro, porque a de hoje já entrou ({t!r})')
    c.close()

# 2. A que já começou antes do app: só conta, sem virar lançamento, e o que falta pagar aparece.
def parte_comecou(nav):
    c, p = celular(nav, 'Geovana')
    lancar(p, 'Consórcio', '35000', CG); repetir(p, 24); por_data(p, 'data', '2026-08-10')
    ok('Dezembro é a 5ª de 24. Depois dela, faltam 19.' in resumo(p) and '10/07/2028' in resumo(p), f'o resumo diz em qual está ({resumo(p)!r})')
    ok('O app começa em 01/11' in T(p, '.faixa-alerta'), 'avisa que as de antes do ponto de partida só entram na contagem')
    foto(p, 'ja-comecou'); salvar(p)
    ok(not lancs('Consórcio') and rec('Consórcio')['inicio'] == '2026-08-10', f"nada foi lançado em agosto, fora do que o app cuida ({valores(lancs('Consórcio'), 'data')})")
    ir(p, 'inicio'); t = T(p, '.faltam')
    ok('4/24' in t and '5/24' in t and '6/24' not in t, 'no Falta pagar, novembro é a 4/24 e dezembro é a 5/24')
    p.click('.falta:has-text("5/24") [data-acao="confirmar"]'); p.wait_for_timeout(400); p.click('.folha .botao:not(.perigo)'); salvar_e_esperar(p)
    l = lancs('Consórcio')
    ok(len(l) == 1 and l[0]['data'][:7] == '2026-12' and vez_na_lista(p, '2026-12', 'Consórcio') == '5/24', f"paga, continua sendo a 5/24 ({valores(l, 'data', 'valor')})")
    ok('faltam 20 de 24' in na_lista_de_regras(p, 'Consórcio'), 'em Recorrências, faltam 20 de 24: as 19 que vêm e a de novembro, que ninguém confirmou')
    # Começou depois do ponto de partida: a primeira vira lançamento, na data dela.
    lancar(p, 'Terapia', '20000', CG); repetir(p, 6); por_data(p, 'data', '2026-11-20')
    ok(p.query_selector('.faixa-alerta') is None and 'Dezembro é a 2ª de 6' in resumo(p), 'depois do ponto de partida não há aviso'); salvar(p)
    ok(valores(lancs('Terapia'), 'data', 'situacao') == [('2026-11-20', 'efetivado')], 'e a primeira entra em 20/11')
    c.close()

# 3. Débito automático: entra sozinha, do Lançar mesmo.
def parte_sozinha(nav):
    c, p = celular(nav, 'Geovana')
    lancar(p, 'Seguro', '9000', CG); repetir(p, 24)
    ok(p.get_attribute('[data-acao="automatica"]', 'aria-checked') == 'false', 'Entra sozinha começa desligada')
    p.click('[data-acao="estimado"]'); p.wait_for_timeout(150)
    ok(p.query_selector('[data-acao="automatica"]') is None and 'Dá perto de' in resumo(p), 'com valor que varia, ela precisa de confirmação, e o total é aproximado')
    p.click('[data-acao="estimado"]'); p.wait_for_timeout(150); p.click('[data-acao="automatica"]'); p.wait_for_timeout(150); salvar(p)
    r = rec('Seguro'); ok((r['automatica'], r['lancadaAte']) == ('sim', '2026-12-23'), f"planilha: entra sozinha, já lançada até hoje ({r['automatica']}, {r['lancadaAte']})")
    p.click('.lista .item:has-text("Seguro")') if vez_na_lista(p, '2027-01', 'Seguro') == '2/24' else ok(False, 'janeiro é 2/24'); p.wait_for_timeout(350)
    ok(p.query_selector('.folha .cabeca-item') is not None, 'a de janeiro abre a folha dela'); p.keyboard.press('Escape')
    # O valor da primeira apagado de propósito não volta na rotina do script.
    pedir({'acao': 'gravar', 'grupos': {}, 'ops': [{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': lancs('Seguro')[0]['codigo'], 'fp': lancs('Seguro')[0]['_fp'], 'grupo': 'x'}]})
    hora('2027-02-24T09:00:00'); pedir({'acao': 'ler', 'grupos': {}})
    feitos = valores(lancs('Seguro'), 'data'); hora('2026-12-23T09:00:00')
    ok(('2026-12-23',) not in feitos, f'a primeira, apagada, não volta ({feitos})')
    c.close()

# 4. No cartão, a repetição tem número de vezes, e a compra parcelada continua como era.
def parte_cartao(nav):
    c, p = celular(nav)
    lancar(p, 'Revista', '3000', CARTAO)
    ok('Parcelas' in T(p, '.papel'), 'no cartão, sem repetir, aparecem as parcelas')
    repetir(p, 12)
    ok('Parcelas' not in T(p, '.papel') and p.query_selector('[data-acao="automatica"]') is None, 'repetindo, some o campo de parcelas, e no cartão ela já entra sozinha')
    salvar(p); r = rec('Revista')
    ok((r['fim'], r['lancadaAte']) == ('2027-11-23', '2026-12-23') and vez_na_lista(p, '2026-12', 'Revista') == '1/12', f"12 vezes no cartão, até {r['fim']}")
    lancar(p, 'Fogão', '120000', CARTAO, 'Compras')
    for _ in range(2): p.click('[data-acao="parcelas"][data-delta="1"]'); p.wait_for_timeout(120)
    ok(p.query_selector('[data-acao="repete"]') is None, 'compra parcelada não repete'); salvar(p)
    ok([l['parcela'] for l in lancs('Fogão')] == ['1/3', '2/3', '3/3'] and not recs('Fogão'), 'e continua virando três parcelas')
    c.close()

# 5. Até uma data, e a passagem de um jeito para o outro.
def parte_data(nav):
    c, p = celular(nav)
    lancar(p, 'Natação', '15000', CE); repetir(p, 10); ate(p, 'data')
    ok('23/09/2027' in T(p, '.data-fim') and 'São 10 vezes' in resumo(p), f'de 10 vezes para data, vem a data da décima ({resumo(p)!r})')
    por_data(p, 'fim', '2027-06-30')
    ok('São 7 vezes, a última em 23/06/2027' in resumo(p), f'até 30/06 são 7 vezes ({resumo(p)!r})'); foto(p, 'ate-data')
    ate(p, 'vezes'); ok(p.input_value('[data-campo="vezes"]') == '7', 'e de volta para número de vezes, 7'); ate(p, 'data'); por_data(p, 'fim', '2027-06-30')
    salvar(p); ok(rec('Natação')['fim'] == '2027-06-30', 'a data escolhida é a que vai para a planilha')
    ok(vez_na_lista(p, '2027-01', 'Natação') == '', 'quem escolheu uma data que não é a de uma das vezes não vê contagem')
    lancar(p, 'Sem prazo', '5000', CE); p.click('[data-acao="repete"]'); p.wait_for_timeout(150); ate(p, 'vezes'); ate(p, ''); salvar(p)
    ok(rec('Sem prazo')['fim'] == '' and vez_na_lista(p, '2027-01', 'Sem prazo') == '', 'Sem fim continua sem data de fim e sem contagem')
    c.close()

# 6. O que falta preencher aparece no próprio campo.
def parte_erros(nav):
    c, p = celular(nav)
    lancar(p, 'Errada', '5000', CE); repetir(p, 1); p.click('.rodape-fixo [data-acao="salvar"]'); p.wait_for_timeout(500)
    ok('vai de 2 a 480' in T(p, '.ate-quando .erro-campo') and not recs('Errada'), 'uma vez só não é repetição: o aviso aparece no campo'); foto(p, 'erro')
    p.click('[data-acao="vezes"][data-delta="1"]'); p.wait_for_timeout(200)
    ok(p.query_selector('.erro-campo') is None and p.input_value('[data-campo="vezes"]') == '2', 'o + arruma e o aviso some')
    tocar(p, '[data-campo="vezes"]'); p.keyboard.press('Backspace'); p.wait_for_timeout(100); p.click('.rodape-fixo [data-acao="salvar"]'); p.wait_for_timeout(500)
    ok(p.query_selector('.ate-quando .erro-campo') is not None, 'campo vazio também avisa')
    ate(p, 'data'); por_data(p, 'fim', ''); p.click('.rodape-fixo [data-acao="salvar"]'); p.wait_for_timeout(500)
    ok('Escolha a data em que termina' in T(p, '.ate-quando'), 'sem a data, avisa')
    por_data(p, 'fim', '2026-12-01'); p.click('.rodape-fixo [data-acao="salvar"]'); p.wait_for_timeout(500)
    ok('antes da primeira data' in T(p, '.ate-quando') and not recs('Errada'), 'data de fim antes da primeira avisa')
    por_data(p, 'fim', '2027-03-23'); salvar(p); ok(rec('Errada')['fim'] == '2027-03-23', 'corrigida, salva')
    c.close()

# 7. No formulário da recorrência, em Mais.
def parte_regra(nav):
    c, p = celular(nav)
    abrir_regra(p, 'Aluguel'); ok(p.get_attribute('[data-acao="ate"][data-valor=""]', 'aria-pressed') == 'true', 'a que não tem fim abre em Sem fim')
    ate(p, 'vezes'); tocar(p, '[data-campo="vezes"]'); p.keyboard.type('30'); p.wait_for_timeout(120)
    ok('10/04/2029' in resumo(p) and 'Dezembro é a 2ª de 30' in resumo(p), f'30 vezes desde novembro ({resumo(p)!r})'); foto(p, 'formulario', True)
    salvar_regra(p); ok(rec('Aluguel')['fim'] == '2029-04-10' and len(lancs('Aluguel')) == 2, 'salva a data de fim e não mexe no que já foi lançado')
    ok('faltam 28 de 30' in na_lista_de_regras(p, 'Aluguel') and vez_na_lista(p, '2026-11', 'Aluguel') == '1/30', 'e a contagem aparece na lista e nos meses já lançados')
    abrir_regra(p, 'Aluguel'); ok(p.input_value('[data-campo="vezes"]') == '30', 'ao abrir de novo, está em 30 vezes')
    por_data(p, 'inicio', '2026-11-05'); ok('05/04/2029' in resumo(p), 'mudar o dia muda o dia da última'); salvar_regra(p)
    ok(any(r['fim'] == '2029-04-05' for r in recs('Aluguel')) and vez_na_lista(p, '2029-04', 'Aluguel') == '30/30' and vez_na_lista(p, '2029-05', 'Aluguel') is None, 'e continuam sendo 30')
    abrir_regra(p, 'Aluguel'); ate(p, ''); salvar_regra(p)
    ok(all(r['fim'] == '' or r['fim'] < '2027' for r in recs('Aluguel')) and vez_na_lista(p, '2027-01', 'Aluguel') == '', 'Sem fim tira a data e a contagem')
    ir(p, 'recorrencias'); p.click('[data-acao="nova"]'); p.wait_for_timeout(400); p.fill('[data-campo="nome"]', 'Aparelho'); tocar(p, VAL); p.keyboard.type('25000')
    escolher(p, 'categoria', 'Saúde'); escolher(p, 'conta', CG); ate(p, 'vezes'); tocar(p, '[data-campo="vezes"]'); p.keyboard.type('18'); p.wait_for_timeout(100)
    ok('R$ 4.500,00' in resumo(p), 'recorrência nova em Mais também conta e soma'); salvar_regra(p); ok(rec('Aparelho')['fim'] == '2028-05-23', f"e salva o fim ({rec('Aparelho')['fim']})")
    c.close()

# 8. Mudar no meio do caminho não recomeça a contagem.
def parte_meio(nav):
    c, p = celular(nav, 'Geovana')
    a, b = regra('Curso', '17', 300, CG, fim='2028-10-17'), regra('Luz do ateliê', '18', 100, CG, valorE='estimado', fim='2027-10-18')
    gravar(a, do_mes(a, '2026-11-17'), do_mes(a, '2026-12-17'), b, do_mes(b, '2026-11-18'), do_mes(b, '2026-12-18')); atualizar(p)
    abrir_lanc(p, '2027-03', 'Curso', 'mudar-adiante'); tocar(p, VAL); p.keyboard.type('33000'); p.click('[data-acao="salvar"]'); salvar_e_esperar(p)
    ok(len(recs('Curso')) == 2 and [vez_na_lista(p, m, 'Curso') for m in ('2026-12', '2027-02', '2027-03', '2028-10')] == ['2/24', '4/24', '5/24', '24/24'], 'valor novo a partir de março: março é a 5/24, e a última continua a 24/24')
    ir(p, 'recorrencias'); velha, nova = [p.query_selector_all('.lista .item:has-text("Curso")')[i] for i in (0, 1)]
    ok('faltam' in velha.inner_text() or 'faltam' in nova.inner_text(), 'a lista diz quantas faltam')
    viva = next(r for r in recs('Curso') if r['valor'] == 330); p.evaluate(f"location.hash = '#/recorrencia/{viva['codigo']}'"); p.wait_for_timeout(450)
    ok(p.input_value('[data-campo="vezes"]') == '24' and 'No total' not in resumo(p), 'a versão nova abre em 24 vezes ao todo, sem somar um total com o valor errado')
    tocar(p, '[data-campo="vezes"]'); p.keyboard.type('3'); p.wait_for_timeout(100); p.click('[data-acao="salvar"]'); p.wait_for_timeout(400)
    ok('Já foram 4 vezes' in T(p, '#app'), 'menos vezes do que já passou não salva')
    tocar(p, '[data-campo="vezes"]'); p.keyboard.type('12'); p.wait_for_timeout(100); salvar_regra(p)
    ok(vez_na_lista(p, '2027-10', 'Curso') == '12/12' and vez_na_lista(p, '2027-11', 'Curso') is None, 'de 24 para 12 vezes: acaba em outubro')
    antiga = next(r for r in recs('Curso') if r['valor'] == 300); p.evaluate(f"location.hash = '#/recorrencia/{antiga['codigo']}'"); p.wait_for_timeout(450)
    ok(p.get_attribute('[data-acao="ate"][data-valor="data"]', 'aria-pressed') == 'true' and '16/03/2027' in T(p, '.data-fim'), 'a versão antiga abre com a data em que parou')
    abrir_regra(p, 'Luz do ateliê'); tocar(p, VAL); p.keyboard.type('15000'); salvar_regra(p)
    ok([vez_na_lista(p, m, 'Luz do ateliê') for m in ('2026-12', '2027-01', '2027-10')] == ['2/12', '3/12', '12/12'], 'no valor que varia, a média recomeça e a contagem não')
    ok(len(set(l['codigo'] for l in lancs('Curso'))) == 2, 'e nenhum mês foi lançado de novo')
    c.close()

# 9. Receita também: um pagamento que entra em 6 vezes, e o crédito do VR.
def parte_receita(nav):
    c, p = celular(nav)
    lancar(p, 'Venda do carro', '100000', CE, 'Salário', 'receita'); repetir(p, 6)
    ok('R$ 6.000,00' in resumo(p), 'receita em 6 vezes soma o total'); salvar(p); ok(rec('Venda do carro')['tipo'] == 'receita' and rec('Venda do carro')['fim'] == '2027-05-23', 'e salva como receita')
    lancar(p, 'VR E', '80000', 'VR Eduardo', 'VR', 'receita'); p.click('[data-acao="repete"]'); p.wait_for_timeout(200)
    ok(p.get_attribute('[data-acao="automatica"]', 'aria-checked') == 'true', 'o VR já vem marcado para entrar sozinho'); salvar(p); ok(rec('VR E')['automatica'] == 'sim' and rec('VR E')['fim'] == '', 'e vai assim para a planilha, sem fim')
    c.close()

# 10. Cabe em telas estreitas, no claro e no escuro.
def parte_largura(nav):
    for larg, escuro in ((320, False), (360, True), (412, False)):
        c, p = celular(nav, largura=larg, escuro=escuro)
        lancar(p, 'Móveis planejados do quarto', '12345600', CE); repetir(p, 480); por_data(p, 'data', '2026-08-31')
        largos = p.evaluate("() => [...document.querySelectorAll('.ate-quando *')].filter(e => e.getClientRects().length && (e.getBoundingClientRect().right > innerWidth + .5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')).map(e => e.className || e.tagName)")
        ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not largos, f'{larg}: o Até quando cabe na tela ({largos})')
        altos = p.evaluate("() => [...document.querySelectorAll('.ate-quando button, .quantas label')].map(e => Math.round(Math.min(e.getBoundingClientRect().height, e.getBoundingClientRect().width)))")
        ok(min(altos) >= 44, f'{larg}: os botões têm pelo menos 44 de altura ({min(altos)})')
        p.evaluate("document.querySelector('.ate-quando').scrollIntoView({ block: 'center' })"); foto(p, f'largura-{larg}'); ate(p, 'data'); foto(p, f'largura-{larg}-data')
        ok(p.evaluate('document.documentElement.scrollWidth') <= larg, f'{larg}: com a data também'); p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
        gravar(regra('Plano odontológico da família', '25', 1234.56, CG, fim='2028-10-25')); atualizar(p); ir(p, 'recorrencias')
        ok(p.evaluate('document.documentElement.scrollWidth') <= larg and 'faltam 24 de 24' in T(p, '#app'), f'{larg}: a lista de recorrências cabe'); foto(p, f'lista-{larg}')
        c.close(); urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST')); semear()

# 11. Sem travessão, e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav)
    lancar(p, 'Texto', '1000', CE); repetir(p, 24); vistos = {'lançar': T(p, '#app')}
    ate(p, 'data'); vistos['data'] = T(p, '#app'); p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
    abrir_regra(p, 'Aluguel'); vistos['regra'] = T(p, '#app'); ir(p, 'recorrencias'); vistos['lista'] = T(p, '#app'); ir(p, 'mais'); vistos['mais'] = T(p, '#app')
    ruins = [k for k, t in vistos.items() if re.search('[\u2013\u2014\u2015]|--', t)]
    ok(not ruins, f'nenhuma tela com travessão ({ruins})')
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
