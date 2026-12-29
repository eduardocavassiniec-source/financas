# Conferência do Mercado previsto pela média (24/12): no Início, na tela da categoria, em
# Contas e no Mês a mês, nas visões Casal e Eu. Dados inventados. Precisa do servidor
# local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8797 node testes/servidor-local.js
# PARTE=inicio,categoria,compra,eu,vr,orcamento,vazio,largura,textos roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8797')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada17'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'inicio,categoria,compra,eu,vr,orcamento,vazio,largura,textos').split(',')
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

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def gravar(*ops):
    r = pedir({'acao': 'gravar', 'grupos': {}, 'ops': [dict(o, grupo='teste') for o in ops]})
    assert r['ok'] and not r['conflitos'], r['conflitos']

def compra(data, valor, conta=CE, nome='Supermercado', **o):
    return ins('lancamentos', linha_lanc(data=data, nome=nome, categoria='Mercado', valor=valor, conta=conta, **o))

# Novembro completo com R$ 1.000,00 de Mercado, R$ 800,00 no VR. Dezembro com R$ 300,00.
def semear(novembro=True, fator=1):
    ops = []
    for l in abas()['configuracoes']:
        if l['chave'] == 'data do ponto de partida':
            ops.append({'aba': 'configuracoes', 'tipo': 'alterar', 'chave': l['chave'], 'dados': dict(l, valor='2026-11-01'), 'fp': l['_fp'], 'grupo': 'semente'})
    for nome, tipo, dono, s in [(CE, 'conta corrente', 'Eduardo', 6200), (CG, 'conta corrente', 'Geovana', 5600), ('VR Eduardo', 'VR', 'Eduardo', 0), ('VR Geovana', 'VR', 'Geovana', 0)]:
        ops.append(ins('contas', dict(nome=nome, tipo=tipo, dono=dono, saldoInicial=s * fator, dataSaldo='2026-11-01', ativa='sim')))
    ops.append(ins('cartoes', dict(nome=CARTAO, dono='Eduardo', limite=10000, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    ops.append(ins('categorias', dict(nome='Mercado', tipo='despesa', ativa='sim')))
    if novembro:
        ops += [compra('2026-11-06', 800 * fator, 'VR Geovana'), compra('2026-11-21', 200 * fator, CE, 'Feira')]
    ops += [compra('2026-12-05', 300 * fator, 'VR Geovana'), ins('lancamentos', linha_lanc(data='2026-12-19', nome='Pizzaria', categoria='Lazer', valor=120, conta=CE)),
            ins('lancamentos', linha_lanc(data='2027-03-10', nome='Viagem', categoria='Lazer', valor=500, conta=CE, situacao='previsto'))]
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def limpar():
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/semear', data=b'{}', method='POST'))

def mes(p, m):
    p.click(f'.mes-col[data-mes="{m}"]'); p.wait_for_timeout(400)

def numero(p): return cent(T(p, '.topo .numero'))
def gastos(p, nome='Mercado'):
    e = p.query_selector(f'.cat-bloco[data-nome="{nome}"]')
    return re.sub(r'\s*\n\s*', '\n', e.inner_text()).replace('\xa0', ' ') if e else ''
def cartao(p): return T(p, '[aria-label="Previsto pela média"]')

# 1. No Início: o previsto pela média no mês em andamento e nos que vêm.
def parte_inicio(nav):
    c, p = celular(nav); foto(p, 'inicio-dezembro', True)
    ok('R$ 1.000,00' in gastos(p) and 'R$ 700,00 previsto pela média' in gastos(p), f'dezembro: 300 gastos e 700 previstos ({gastos(p)!r})')
    ok(cent(T(p, '[aria-label="Gastos por categoria"] .titulo-lado .num')) == 112000, 'o total dos gastos do mês conta o previsto')
    larguras = p.evaluate("() => [...document.querySelectorAll('.cat-bloco[data-nome=Mercado] .barra-dupla > span')].map(e => parseFloat(e.style.width))")
    ok(abs(larguras[0] - 30) < .2 and abs(larguras[1] - 70) < .2, f'a barra cheia tem 30% e a clara, 70% ({larguras})')
    # Contas: 5880 e 5600. Dos 700 que faltam, 20% saem da conta.
    ok(numero(p) == 1148000 - 14000, f'o saldo de dezembro desconta só 140 ({numero(p)})')
    mes(p, '2027-01'); foto(p, 'inicio-janeiro', True)
    ok(gastos(p) == 'Mercado\nR$ 1.000,00\nprevisto pela média', f'janeiro: tudo previsto ({gastos(p)!r})')
    ok(numero(p) == 1148000 - 34000, f'o saldo de janeiro desconta mais 200 ({numero(p)})')
    mes(p, '2026-11'); ok('média' not in gastos(p) and 'R$ 1.000,00' in gastos(p), 'novembro mostra só o que foi gasto')
    ir(p, 'linha-do-tempo'); p.click('.como-ler summary')
    ok('Mercado previsto pela média, menos o que costuma ser pago com VR' in T(p, '.como-ler'), 'o Mês a mês explica'); foto(p, 'mes-a-mes', True)
    ir(p, 'contas'); t = T(p, '[aria-label="Contas"]')
    ok('R$ 11.340,00 porque também tira R$ 140,00 de Mercado, previsto pela média.' in t.replace('\n', ' '), f'Contas explica a diferença ({t[-160:]!r})'); c.close()

# 2. A tela da categoria.
def parte_categoria(nav):
    c, p = celular(nav); p.click('.cat-bloco[data-nome="Mercado"]'); p.wait_for_timeout(400); foto(p, 'categoria-dezembro', True); t = cartao(p)
    ok('R$ 700,00 ainda a gastar em dezembro' in t and 'R$ 300,00 já gastos' in t and 'média R$ 1.000,00' in t, f'quanto falta, quanto já foi e a média ({t!r})')
    ok('a média é o gasto de novembro, o único mês completo' in t and 'Do saldo previsto, saem R$ 140,00' in t, 'de onde vem e o que sai do saldo')
    ok('Supermercado' in T(p, '[aria-label="Por nome"]'), 'o detalhe por nome segue com o que foi lançado')
    p.click('[data-acao="mes-mais"], [aria-label="Próximo mês"]'); p.wait_for_timeout(400); foto(p, 'categoria-janeiro', True)
    ok('Tudo previsto' in T(p, '.no-topo') and 'ainda a gastar' not in cartao(p), 'janeiro: o total no alto é a média, sem repetir')
    ok('Nenhum gasto lançado nesta categoria ainda.' in T(p, '#app'), 'sem compra lançada, a lista diz isso')
    ir(p, 'categoria/Lazer'); ok(not p.query_selector('[aria-label="Previsto pela média"]'), 'as outras categorias não mudam'); c.close()

# 3. Lançar uma compra desconta do previsto; passar da média avisa sem alarme.
def parte_compra(nav):
    c, p = celular(nav); gravar(compra('2026-12-22', 450)); atualizar(p); ir(p, 'inicio')
    ok('R$ 1.000,00' in gastos(p) and 'R$ 250,00 previsto pela média' in gastos(p), f'a compra de 450 desconta ({gastos(p)!r})')
    gravar(compra('2026-12-23', 400)); atualizar(p); ir(p, 'inicio')
    ok('R$ 1.150,00' in gastos(p) and 'R$ 150,00 acima da média' in gastos(p), f'passou da média ({gastos(p)!r})')
    p.click('.cat-bloco[data-nome="Mercado"]'); p.wait_for_timeout(400); foto(p, 'passou', True); ok('R$ 150,00 acima da média' in cartao(p) and 'saldo' not in cartao(p), f'a tela da categoria também ({cartao(p)!r})')
    c.close()

# 4. Visão Eu: a parte de cada um, e as duas somam a do casal.
def parte_eu(nav):
    soma = saldo = 0
    for quem in ('Eduardo', 'Geovana'):
        c, p = celular(nav, quem); p.click('.topo >> text=Eu'); p.wait_for_timeout(400)
        ok('R$ 350,00 previsto pela média' in gastos(p), f'{quem}: a parte dele no que falta ({gastos(p)!r})'); saldo += numero(p)
        p.click('.cat-bloco[data-nome="Mercado"]'); p.wait_for_timeout(400); foto(p, 'eu-' + quem.lower(), True); soma += cent(T(p, '.no-topo .numero'))
        ok('é a sua parte do que falta' in cartao(p) and 'média dos dois R$ 1.000,00' in cartao(p), f'{quem}: a tela diz que é a parte dele'); c.close()
    ok(soma == 100000 and saldo == 1134000, f'as duas visões somam a do casal ({soma}, {saldo})')

# 5. Mês inteiro no VR: aparece nos gastos e não mexe no saldo.
def parte_vr(nav):
    feira = [l for l in abas()['lancamentos'] if l['nome'] == 'Feira'][0]
    gravar({'aba': 'lancamentos', 'tipo': 'apagar', 'chave': feira['codigo'], 'fp': feira['_fp']})
    c, p = celular(nav); ok('R$ 500,00 previsto pela média' in gastos(p) and numero(p) == 1168000, f'o saldo não muda ({gastos(p)!r}, {numero(p)})')
    p.click('.cat-bloco[data-nome="Mercado"]'); p.wait_for_timeout(400); ok('O saldo previsto não diminui' in cartao(p), 'e a tela diz por quê')
    ir(p, 'contas'); ok('previsto pela média' not in T(p, '[aria-label="Contas"]'), 'Contas não fala do que não tirou'); c.close()

# 6. Com orçamento ligado em Mercado, o que falta não sai duas vezes do saldo.
def parte_orcamento(nav):
    gravar(ins('orcamentos', dict(codigo=cod('O'), categoria='Mercado', dono='Casal', limite=1200, desde='2026-12', ate='')))
    c, p = celular(nav); ok(numero(p) == 1134000, f'o saldo é o mesmo ({numero(p)})')
    ok('R$ 700,00 previsto pela média' in gastos(p) and '25% do orçamento de R$ 1.200,00' in gastos(p), f'as duas linhas aparecem ({gastos(p)!r})'); foto(p, 'com-orcamento', True); c.close()

# 7. Sem nenhum mês completo, nada aparece. Quando o mês vira, a média aparece sozinha.
def parte_vazio(nav):
    limpar(); semear(novembro=False); c, p = celular(nav)
    ok(gastos(p) == 'Mercado\nR$ 300,00', f'sem mês completo com Mercado, só o que foi gasto ({gastos(p)!r})')
    ir(p, 'categoria/Mercado'); ok('A previsão aparece quando terminar o primeiro mês com gasto aqui.' in cartao(p) and 'R$' not in cartao(p), 'e a tela da categoria diz quando a média começa, sem valor')
    ir(p, 'inicio'); c.clock.set_fixed_time('2027-01-02T15:00:00Z'); hora('2027-01-02T12:00:00'); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1200)
    ok(gastos(p) == 'Mercado\nR$ 300,00\nprevisto pela média', f'em janeiro, dezembro entrou na média ({gastos(p)!r})'); c.close(); hora('2026-12-23T09:00:00')

# 8. Celular estreito, valor alto e tema escuro.
def parte_largura(nav):
    limpar(); semear(fator=100)
    for larg in (320, 360, 430):
        c, p = celular(nav, largura=larg, escuro=larg == 360)
        for tela in ('inicio', 'categoria/Mercado', 'contas', 'linha-do-tempo'):
            ir(p, tela)
            passa = p.evaluate("() => [...document.querySelectorAll('#app .cartao *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.lt-rola')).length")
            ok(p.evaluate('document.documentElement.scrollWidth') <= larg and not passa, f'{larg}: {tela} cabe'); foto(p, f'largura-{larg}-{tela.split("/")[0]}', True)
        c.close()

# 9. Sem travessão, e com a versão nova.
def parte_textos(nav):
    c, p = celular(nav); telas = ''
    for tela in ('inicio', 'categoria/Mercado', 'contas', 'linha-do-tempo', 'mais'): ir(p, tela); telas += T(p, '#app')
    ok(not re.search('[\u2013\u2014\u2015]|--', telas), 'nenhum travessão nas telas')
    ok(re.search(r"VERSAO = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '../js/config.js'), encoding='utf-8').read()).group(1) in telas, 'Mais mostra a versão nova')
    c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for parte in PARTES:
        limpar(); semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            ok(False, f'{parte} parou no meio: {str(e)[:300]}')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
