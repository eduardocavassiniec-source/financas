# Conferência do pacote 3 (22/12): nome de conta e cartão, contas por pessoa, avisos de
# data, Pagar fatura com data, fatura no Início, primeira fatura, à vista para parcelada
# e deslizar para trocar de mês.
# Precisa do servidor local vazio, no dia 22/12:
#   VAZIO=1 AGORA=2026-12-22T09:00:00 PORTA=8790 node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8790')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada10'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def pedir(corpo):
    corpo = dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo)
    req = urllib.request.Request(RAIZ + '/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def abas():
    return {k: v['linhas'] for k, v in pedir({'acao': 'ler', 'grupos': {}})['abas'].items()}

def lancs(nome):
    return sorted([l for l in abas()['lancamentos'] if l['nome'] == nome], key=lambda l: l['data'])

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

INTER, CARTAO, VR, NUBANK, FLASH = 'Inter', 'Inter Eduardo', 'VR', 'Nubank Geovana', 'Flash'

def semear():
    cfg = next(l for l in abas()['configuracoes'] if l['chave'] == 'data do ponto de partida')
    ops = [{'aba': 'configuracoes', 'tipo': 'alterar', 'chave': cfg['chave'], 'dados': dict(cfg, valor='2026-12-18'), 'fp': cfg['_fp'], 'grupo': 'g'}]
    def ins(aba, d):
        ops.append({'aba': aba, 'tipo': 'inserir', 'chave': d.get('codigo') or d['nome'], 'dados': d, 'grupo': 'g'})
    for n, t, d, s in [(INTER, 'conta corrente', 'Eduardo', 1200), (VR, 'VR', 'Eduardo', 0), (NUBANK, 'conta corrente', 'Geovana', 0), (FLASH, 'VR', 'Geovana', 0)]:
        ins('contas', {'nome': n, 'tipo': t, 'dono': d, 'saldoInicial': s, 'dataSaldo': '2026-12-18', 'ativa': 'sim'})
    ins('cartoes', {'nome': CARTAO, 'dono': 'Eduardo', 'limite': 15000, 'fechamento': 3, 'vencimento': 10, 'contaPaga': INTER, 'ativo': 'sim'})
    def compra(cod, data, nome, valor, fatura, **o):
        ins('lancamentos', dict({'codigo': cod, 'data': data, 'tipo': 'despesa', 'nome': nome, 'categoria': 'Compras', 'valor': valor, 'conta': CARTAO, 'destino': '',
            'fatura': fatura, 'deQuem': 'Eduardo', 'parteE': valor, 'parteG': 0, 'situacao': 'efetivado', 'parcela': '', 'compra': '', 'recorrencia': '', 'obs': ''}, **o))
    compra('LNOV', '2026-11-02', 'Padaria', 40, '2026-11')
    compra('LDEZ', '2026-11-20', 'Livraria', 500, '2026-12')
    compra('LJAN', '2026-12-10', 'Geladeira', 900, '2027-01')
    ins('lancamentos', {'codigo': 'LAJ', 'data': '2026-11-01', 'tipo': 'ajuste', 'nome': 'Ajuste do ponto de partida', 'categoria': '', 'valor': 860, 'conta': CARTAO, 'destino': '',
        'fatura': '2026-11', 'deQuem': '', 'parteE': '', 'parteG': '', 'situacao': 'efetivado', 'parcela': '', 'compra': '', 'recorrencia': '', 'obs': ''})
    r = pedir({'acao': 'gravar', 'ops': ops, 'grupos': {}})
    assert r['ok'] and not r['conflitos'], r

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, menos_movimento=False):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR',
                          timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light', reduced_motion='reduce' if menos_movimento else 'no-preference')
    ctx.clock.set_fixed_time('2026-12-22T15:00:00Z')
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' else None)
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
    return re.sub(r'\n\s*\n+', '\n', p.inner_text(sel))

def esperar_salvar(p):
    p.wait_for_timeout(1700)

def foto(p, nome, inteira=False):
    p.evaluate('document.activeElement && document.activeElement.blur()')
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)

# "Dezembro 2026": quando é o ano de hoje, ele está ali só para o leitor de tela.
def nome_do_mes(p):
    return ' '.join(p.inner_text('.mes-nav p').replace(' de ', ' ').replace('\nde ', ' ').split())

# As contas de falta pagar, uma por linha: "dia 10 Fatura Inter Eduardo R$ 300,00 venceu 10/12 Pagar".
# O ponto que separa as partes é do estilo, e não vem no texto.
def faltas(p):
    return [' '.join(e.inner_text().split()) for e in p.query_selector_all('.falta')]

# Dedo de verdade: passa pelo navegador, e não por eventos inventados na página.
def deslizar(p, x0, y0, x1, y1, passos=8, soltar=True):
    cdp = p.context.new_cdp_session(p)
    ponto = lambda x, y: [{'x': x, 'y': y}]
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': ponto(x0, y0)})
    for i in range(1, passos + 1):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': ponto(x0 + (x1 - x0) * i / passos, y0 + (y1 - y0) * i / passos)})
        p.wait_for_timeout(12)
    if soltar:
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        p.wait_for_timeout(450)
    return cdp

semear()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    c, edu = celular(nav)

    # ---------------------------------------------- ponto de partida e datas
    ir(edu, 'configuracoes'); edu.click('[data-acao="salvar-config"]'); edu.wait_for_timeout(900)
    ok(not edu.query_selector('.fundo-folha'), 'configurações: salvar sem mudar o ponto não oferece nada')
    ir(edu, 'configuracoes'); edu.fill('[data-campo="ponto"]', '2026-11-01'); edu.wait_for_timeout(200)
    edu.click('[data-acao="salvar-config"]'); edu.wait_for_timeout(1000)
    ok('4 contas começam depois do ponto de partida' in T(edu, '.folha'), 'ponto mudou: oferece acertar a data das contas')
    foto(edu, '01-datas-das-contas')
    edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    ok({x['dataSaldo'] for x in abas()['contas']} == {'2026-11-01'}, 'as quatro contas passam a começar em 01/11')
    ok([x['saldoInicial'] for x in abas()['contas'] if x['nome'] == INTER] == [1200], 'o saldo inicial fica como estava')

    # ------------------------------------------------ fatura no mês que passou
    ir(edu, 'inicio')
    dez = faltas(edu)
    ok(dez[0] == f'nov 10 Fatura {CARTAO} R$ 900,00 venceu 10/11 {INTER} Pagar' and dez[1] == f'dia 10 Fatura {CARTAO} R$ 500,00 venceu 10/12 {INTER} Pagar', f'dezembro: as duas faturas vencidas estão em falta pagar, a mais velha primeiro, com o Pagar ({dez[:2]})')
    foto(edu, '02-inicio-dezembro', True)
    edu.click('[data-acao="mes"][data-delta="-1"]'); edu.wait_for_timeout(300)
    ok(nome_do_mes(edu) == 'Novembro 2026', 'setas continuam trocando o mês')
    nov = faltas(edu)
    ok(nov == [f'dia 10 Fatura {CARTAO} R$ 900,00 venceu 10/11 {INTER} Pagar'], f'novembro: só a fatura que vence em novembro ({nov})')
    ok(edu.query_selector('.avisos') is None, 'novembro: a fatura está na lista e não se repete num aviso')
    gastos = T(edu, '[aria-label="Entrou e saiu"]') + T(edu, '[aria-label="Gastos por categoria"]')
    ok(gastos.count('R$ 540,00') >= 2 and 'R$ 1.440,00' not in gastos, 'novembro: a fatura não entra nos gastos do mês')
    foto(edu, '03-inicio-novembro', True)
    edu.click('.falta [data-acao="ver-fatura"]'); edu.wait_for_timeout(400)
    ok('Padaria' in T(edu, '.folha'), 'tocar na fatura mostra os lançamentos dela')
    edu.evaluate("document.querySelector('.fundo-folha').click()"); edu.wait_for_timeout(350)

    # --------------------------------------------------- pagar com a data certa
    edu.click('.falta [data-acao="pagar-fatura"]'); edu.wait_for_timeout(400)
    folha = T(edu, '.folha')
    ok('Quando pagou' in folha and '10/11/2026' in folha and 'venceu em 10/11' in folha, 'pagar: a fatura vencida já vem com a data do vencimento')
    ok(edu.input_value('.folha [data-folha="valor"]') == '900,00', 'pagar: o valor é o que falta')
    foto(edu, '04-pagar-fatura')
    edu.fill('.folha [data-folha="data"]', '2026-10-30'); edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(200)
    ok('O app começa em 01/11/2026' in T(edu, '.folha [data-folha="erro"]'), 'pagar: data antes do ponto de partida é recusada')
    edu.fill('.folha [data-folha="data"]', '2026-12-30'); edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(200)
    ok('até hoje' in T(edu, '.folha [data-folha="erro"]'), 'pagar: data futura é recusada')
    edu.fill('.folha [data-folha="data"]', '2026-11-09'); edu.wait_for_timeout(150)
    ok('09/11/2026' in T(edu, '.folha') and T(edu, '.folha [data-folha="erro"]').strip() == '', 'pagar: trocar a data mostra a nova e limpa o erro')
    edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    pg = lancs('Pagamento da fatura')
    ok([(l['data'], l['valor'], l['fatura'], l['conta'], l['destino']) for l in pg] == [('2026-11-09', 900, '2026-11', INTER, CARTAO)], 'pagar: grava na data escolhida')
    ok(edu.query_selector('.avisos') is None and not faltas(edu), 'novembro: paga, a fatura sai da lista')
    ir(edu, 'contas')
    ok('R$ 300,00' in T(edu, '.tela'), 'contas: o saldo de hoje da conta já desconta o pagamento')
    # Pagamento em parte: fica o que falta.
    ir(edu, 'inicio'); edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    edu.click('.falta [data-acao="pagar-fatura"]'); edu.wait_for_timeout(300)
    edu.fill('.folha [data-folha="valor"]', '200,00'); edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    t = faltas(edu)
    ok(t[0] == f'dia 10 Fatura {CARTAO} R$ 300,00 venceu 10/12 R$ 200,00 já pago {INTER} Pagar', f'fatura paga em parte: mostra o que falta e quanto já foi ({t[0]})')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    t = faltas(edu)
    ok(t == [f'dia 10 Fatura {CARTAO} R$ 900,00 fecha 03/01 {INTER}'], f'janeiro: a fatura aberta aparece com quando fecha, sem o Pagar ({t})')
    foto(edu, '05-inicio-janeiro', True)

    # ---------------------------------------------------- deslizar de mês
    ir(edu, 'inicio'); edu.click('[data-acao="mes"][data-delta="-1"]'); edu.wait_for_timeout(300)
    ok(nome_do_mes(edu) == 'Dezembro 2026', 'deslizar: começa em dezembro')
    deslizar(edu, 300, 500, 120, 510)
    ok(nome_do_mes(edu) == 'Janeiro 2027', 'deslizar para a esquerda: mês seguinte')
    deslizar(edu, 100, 500, 280, 495); deslizar(edu, 100, 500, 280, 495)
    ok(nome_do_mes(edu) == 'Novembro 2026', 'deslizar para a direita: mês anterior')
    ok(edu.evaluate("(() => { const t = document.querySelector('#app .papel'); return !t.style.transform && !t.className.includes('entra-'); })()"), 'deslizar: a tela termina no lugar')
    # Na borda, o navegador usa o gesto para voltar. Aqui vai só o evento, para conferir que o app não reage.
    edu.evaluate("""() => {
      const el = document.querySelector('#app > .tela'), toque = x => new Touch({ identifier: 1, target: el, clientX: x, clientY: 500 });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [toque(10)], bubbles: true, cancelable: true }));
      for (let x = 40; x <= 200; x += 40) el.dispatchEvent(new TouchEvent('touchmove', { touches: [toque(x)], bubbles: true, cancelable: true }));
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true, cancelable: true }));
    }"""); edu.wait_for_timeout(400)
    ok(nome_do_mes(edu) == 'Novembro 2026', 'gesto que começa na borda fica com o celular')
    deslizar(edu, 200, 500, 165, 500, passos=20)
    ok(nome_do_mes(edu) == 'Novembro 2026', 'arrasto curto e devagar volta ao lugar')
    # Lista comprida o bastante para rolar.
    edu.evaluate("document.querySelector('#app .papel').style.minHeight = '1600px'")
    deslizar(edu, 200, 700, 130, 400)
    ok(nome_do_mes(edu) == 'Novembro 2026', 'rolar para cima meio torto não troca o mês')
    ok(edu.evaluate('window.scrollY') > 50, 'e a tela rola normalmente')
    edu.evaluate('window.scrollTo(0, 0)'); edu.wait_for_timeout(200)
    deslizar(edu, 100, 300, 280, 340)
    ok(nome_do_mes(edu) == 'Outubro 2026' and not edu.query_selector('.puxador'), 'no topo, deslizar não chama o atualizar')
    deslizar(edu, 200, 200, 205, 420)
    ok(edu.query_selector('.puxador') is not None and nome_do_mes(edu) == 'Outubro 2026', 'puxar para baixo continua atualizando')
    edu.wait_for_timeout(1800)
    # O toque de quem só encosta continua valendo.
    edu.tap('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    edu.tap('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    ok(nome_do_mes(edu) == 'Dezembro 2026', 'as setas funcionam com o toque')
    ir(edu, 'lancamentos')
    deslizar(edu, 300, 500, 120, 500)
    ok(nome_do_mes(edu) == 'Janeiro 2027', 'Lançamentos: deslizar troca o mês')
    deslizar(edu, 100, 500, 290, 500)
    # Uma fileira que rola para os lados fica com o gesto.
    q = edu.evaluate("""() => { const f = document.querySelector('.quais > div'); f.style.cssText = 'display:flex;overflow-x:auto'; [...f.children].forEach(e => { e.style.flex = '0 0 150px'; });
        return f.getBoundingClientRect().top + 15; }""")
    deslizar(edu, 260, q, 90, q)
    ok(nome_do_mes(edu) == 'Dezembro 2026' and edu.evaluate("document.querySelector('.quais > div').scrollLeft") > 20, 'fileira que rola: rola, e o mês fica')
    ir(edu, 'contas'); antes = T(edu, '.tela'); deslizar(edu, 300, 500, 120, 500)
    ok(T(edu, '.tela') == antes, 'Contas: deslizar não faz nada')
    # Com folha aberta, o gesto é da folha.
    ir(edu, 'inicio'); edu.click('.falta [data-acao="pagar-fatura"]'); edu.wait_for_timeout(300)
    deslizar(edu, 300, 700, 120, 700)
    ok(nome_do_mes(edu) == 'Dezembro 2026' and edu.query_selector('.fundo-folha') is not None, 'com uma folha aberta, o mês não muda')
    edu.evaluate("document.querySelector('.fundo-folha').click()"); edu.wait_for_timeout(350)

    # -------------------------------------------------- contas por pessoa
    edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="conta"]')
    grupos = edu.eval_on_selector('select[data-campo="conta"]', "s => [...s.querySelectorAll('optgroup')].map(g => g.label + ': ' + [...g.children].map(o => o.textContent).join(' | '))")
    ok(grupos == [f'Eduardo (você): {INTER} · conta | {VR} | {CARTAO} · cartão', f'Geovana: {NUBANK} · conta | {FLASH} · VR'], f'Lançar: contas separadas por pessoa ({grupos})')
    edu.select_option('[data-campo="conta"]', FLASH); edu.wait_for_timeout(250)
    ok('VR da Geovana' in T(edu, 'label:has(select[data-campo="conta"])'), 'Lançar: embaixo do nome, o que ele não diz')
    foto(edu, '06-lancar-contas')
    # --------------------------------------------------- aviso de data
    ok(not edu.query_selector('.faixa-alerta'), 'Lançar: sem aviso com a data de hoje')
    edu.fill('[data-campo="data"]', '2026-10-30'); edu.wait_for_timeout(250)
    ok(f'{FLASH} começa em 01/11 no app' in T(edu, '.faixa-alerta'), 'Lançar: avisa quando a data é anterior à da conta')
    foto(edu, '07-aviso-de-data')
    edu.click('[data-acao="tipo"][data-valor="transferência"]'); edu.wait_for_timeout(250)
    ok(f'{INTER} começa em 01/11 no app' in T(edu, '.faixa-alerta'), 'Transferir: o mesmo aviso')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(400)

    # ------------------------------------------ compra nova com a fatura do banco
    ir(edu, 'inicio'); edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="valor"]')
    edu.fill('[data-campo="valor"]', '120000'); edu.fill('[data-campo="nome"]', 'Colchão')
    edu.click('.cat-op[data-nome="Compras"]'); edu.wait_for_timeout(150)
    edu.select_option('[data-campo="conta"]', CARTAO); edu.wait_for_timeout(150)
    edu.fill('[data-campo="data"]', '2026-04-01'); edu.wait_for_timeout(200)
    ok('na fatura de abr/2026' in T(edu, '.tela') and not edu.query_selector('[data-campo="fat1"]'), 'à vista: a fatura continua embaixo do cartão, sem campo novo')
    for _ in range(11): edu.click('[data-acao="parcelas"][data-delta="1"]')
    edu.wait_for_timeout(200)
    linha = 'label:has(select[data-campo="fat1"])'
    ok('Primeira fatura' in T(edu, linha) and 'abr/2026' in T(edu, linha) and 'R$ 100,00 cada' in T(edu, '[data-dica="parcelas"]'), 'parcelada: aparece a primeira fatura, pela data')
    opcoes = edu.eval_on_selector('select[data-campo="fat1"]', 's => [...s.options].map(o => o.textContent)')
    ok(opcoes == ['mar/2026', 'abr/2026 (pela data)', 'mai/2026', 'jun/2026'], f'primeira fatura: uma antes e duas depois ({opcoes})')
    edu.select_option('[data-campo="fat1"]', '2026-05'); edu.wait_for_timeout(200)
    ok('mai/2026\npela data seria abr/2026' in T(edu, linha), 'primeira fatura escolhida: mostra a do banco e a da data')
    foto(edu, '08-primeira-fatura', True)
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    w = lancs('Colchão')
    ok(len(w) == 12 and w[0]['fatura'] == '2026-05' and w[0]['data'] == '2026-04-01', 'grava 12 parcelas a partir da fatura escolhida, com a data da compra')
    ok([l['parcela'] for l in w if l['fatura'] == '2026-11'] == ['7/12'] and [l['parcela'] for l in w if l['fatura'] == '2026-12'] == ['8/12'], 'novembro fica com a 7/12 e dezembro com a 8/12, como no banco')
    # Editar a compra inteira mantém a escolha.
    edu.evaluate(f"location.hash = '#/lancamentos'"); edu.wait_for_timeout(400)
    edu.click('.lista [data-acao="abrir-item"]:has-text("Colchão")'); edu.wait_for_timeout(300)
    edu.click('.folha [data-acao="editar-compra"]'); edu.wait_for_timeout(500)
    ok('mai/2026' in T(edu, linha), 'editar a compra inteira: a fatura escolhida continua')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(400)

    # ------------------------------------------------ à vista vira parcelada
    ir(edu, 'lancamentos'); edu.click('.lista [data-acao="abrir-item"]:has-text("Geladeira")'); edu.wait_for_timeout(300)
    edu.click('.folha [data-acao="editar-linha"]'); edu.wait_for_timeout(500)
    ok('1x' in T(edu, '.passo'), 'editar à vista no cartão: o campo de parcelas aparece')
    edu.click('[data-acao="parcelas"][data-delta="1"]'); edu.click('[data-acao="parcelas"][data-delta="1"]'); edu.wait_for_timeout(250)
    tela = T(edu, '.tela')
    ok('Valor total da compra' in tela and 'vira 3 parcelas' in tela and 'R$ 300,00 cada' in tela, 'a tela diz que o valor é o total e em quantas parcelas vira')
    foto(edu, '09-a-vista-para-parcelada', True)
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    g = lancs('Geladeira')
    ok([(l['data'], l['parcela'], l['fatura'], l['valor']) for l in g] == [('2026-12-10', '1/3', '2027-01', 300), ('2027-01-10', '2/3', '2027-02', 300), ('2027-02-10', '3/3', '2027-03', 300)], 'grava as 3 parcelas')
    ok(g[0]['codigo'] == 'LJAN' and len({l['compra'] for l in g}) == 1 and g[0]['compra'], 'a compra original virou a primeira parcela')

    # ------------------------------------------------------- nomes novos
    novos = [('conta', INTER, 'Inter conta'), ('conta', VR, 'VR Eduardo'), ('conta', NUBANK, 'Nubank conta'), ('conta', FLASH, 'VR Geovana'), ('cartao', CARTAO, 'Inter cartão')]
    for rota, de, para in novos:
        ir(edu, 'cadastro'); edu.click(f'.item:has(.nome:text-is("{de}"))'); edu.wait_for_timeout(450)
        edu.fill('[data-campo="nome"]', para); edu.click('[data-acao="salvar-cadastro"]'); esperar_salvar(edu)
        rec = edu.query_selector('.recado')
        ok(not rec or 'não entrou' not in rec.inner_text(), f'trocar {de} por {para}: sem aviso de erro')
    a = abas()
    ok(sorted(x['nome'] for x in a['contas']) == sorted(n for r, _, n in novos if r == 'conta') and [x['nome'] for x in a['cartoes']] == ['Inter cartão'], 'planilha com os cinco nomes novos')
    ok({l['conta'] for l in a['lancamentos']} == {'Inter cartão', 'Inter conta'} and a['cartoes'][0]['contaPaga'] == 'Inter conta', 'lançamentos e conta que paga a fatura acompanham')
    ir(edu, 'problemas'); ok('Nenhum problema' in T(edu, '.tela'), 'nenhum problema na planilha')
    ir(edu, 'contas'); foto(edu, '10-contas-nomes-novos', True)
    edu.click('.barra .mais'); edu.wait_for_selector('[data-campo="conta"]')
    grupos = edu.eval_on_selector('select[data-campo="conta"]', "s => [...s.querySelectorAll('optgroup')].map(g => g.label + ': ' + [...g.children].map(o => o.textContent).join(' | '))")
    ok(grupos == ['Eduardo (você): Inter conta | VR Eduardo | Inter cartão', 'Geovana: Nubank conta | VR Geovana'], f'com os nomes novos, a lista não repete o tipo ({grupos})')
    edu.click('[data-acao="fechar"]'); edu.wait_for_timeout(300)
    ir(edu, 'lancamentos'); edu.click('[data-acao="filtrar"]'); edu.wait_for_timeout(350); foto(edu, '11-filtro-conta')
    edu.evaluate("document.querySelector('.fundo-folha').click()"); edu.wait_for_timeout(300)

    # ------------------------------------------------- aviso de conflito
    c2, geo = celular(nav, 'Geovana')
    ir(geo, 'cartao/' + urllib.request.quote('Inter cartão')); geo.fill('[data-campo="limite"]', '1.000,00')
    x = abas()['cartoes'][0]
    pedir({'acao': 'gravar', 'ops': [{'aba': 'cartoes', 'tipo': 'alterar', 'chave': x['nome'], 'dados': dict(x, limite=7000), 'fp': x['_fp'], 'grupo': 'z'}], 'grupos': {}})
    geo.click('[data-acao="salvar-cadastro"]'); esperar_salvar(geo)
    rec = geo.query_selector('.recado'); texto = rec.inner_text() if rec else ''
    ok('A mudança do cartão não entrou' in texto and 'Alguém' not in texto, f'conflito: diz o que não entrou, sem culpar ninguém ({texto})')
    foto(geo, '12-conflito')
    ir(geo, 'inicio')
    geo.click('[data-acao="visao"][data-valor="eu"]'); geo.wait_for_timeout(300)
    ok('Fatura' not in T(geo, '[aria-label="Falta pagar e receber"]'), 'visão Eu da Geovana: a fatura do Eduardo não aparece')
    c2.close()

    # --------------------------------------------------- ponto de partida
    ir(edu, 'ponto'); edu.click('[data-acao="proxima"]'); edu.wait_for_timeout(500)
    ok(not edu.query_selector('.fundo-folha'), 'ponto de partida: seguir com a mesma data não oferece nada')
    edu.click('[data-acao="proxima"]'); edu.click('[data-acao="proxima"]'); edu.wait_for_timeout(300)
    edu.select_option('[data-campo="cartao"]', 'Inter cartão'); edu.wait_for_timeout(150)
    edu.select_option('[data-campo="categoria"]', 'Compras'); edu.wait_for_timeout(150)
    edu.fill('[data-campo="dataCompra"]', '2026-08-15'); edu.wait_for_timeout(200)
    ok(edu.input_value('[data-campo="fat1"]') == '2026-09', 'parcelada antiga: a primeira fatura vem pela data')
    edu.select_option('[data-campo="fat1"]', '2026-10'); edu.wait_for_timeout(200)
    edu.fill('[data-campo="nome"]', 'Sofá'); edu.fill('[data-campo="total"]', '1000'); edu.fill('[data-campo="n"]', '10')
    foto(edu, '13-parcelada-antiga', True)
    edu.click('[data-acao="add-parcelada"]'); esperar_salvar(edu)
    s = lancs('Sofá')
    ok(len(s) == 10 and s[0]['fatura'] == '2026-10' and s[0]['data'] == '2026-08-15', 'parcelada antiga: grava a partir da fatura escolhida')
    ok(edu.query_selector('[data-campo="fat1"]') is None, 'parcelada antiga: o formulário volta limpo')
    ir(edu, 'inicio'); ir(edu, 'ponto')
    c.close()

    # ------------------------------------------------ 360, escuro, menos movimento
    c, p = celular(nav, 'Eduardo', 360, True, True)
    largura = lambda: p.evaluate('document.documentElement.scrollWidth')
    foto(p, '14-inicio-360-escuro', True); ok(largura() <= 360, '360: Início cabe na largura')
    deslizar(p, 280, 500, 110, 500)
    ok(nome_do_mes(p) == 'Janeiro 2027', 'menos movimento: deslizar troca o mês sem animar')
    ir(p, 'contas'); foto(p, '15-contas-360-escuro', True); ok(largura() <= 360, '360: Contas cabe na largura')
    ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Colchão")'); p.wait_for_timeout(300)
    p.click('.folha [data-acao="editar-compra"]'); p.wait_for_timeout(500)
    foto(p, '16-compra-360-escuro', True); ok(largura() <= 360, '360: Compra inteira cabe na largura')
    p.click('[data-acao="fechar"]'); p.wait_for_timeout(300)
    ir(p, 'inicio'); p.click('.mes-nav [data-delta="-1"]'); p.wait_for_timeout(250)
    p.click('.falta [data-acao="pagar-fatura"]'); p.wait_for_timeout(300); foto(p, '17-pagar-360-escuro')
    c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
