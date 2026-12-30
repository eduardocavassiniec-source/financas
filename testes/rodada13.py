# Conferência do visual limpo (24/12): as barras dos meses, as abas, a busca, o Filtrar e o
# extrato em Lançamentos, o aviso do Acerto com o "Recebi", as cores do Lançar, o aviso do
# mês que fechou, o recado de quando os 20% são guardados e o tema do celular.
# Dados inventados. Precisa do servidor local vazio, no dia 23/12:
#   VAZIO=1 AGORA=2026-12-23T09:00:00 PORTA=8793 node testes/servidor-local.js
# PARTE=tipos,busca,filtrar,recebi,barras,lancar,fechou,guardou,largura,parado,tema roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8793')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada13'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'tipos,busca,filtrar,recebi,barras,lancar,fechou,guardou,largura,parado,tema').split(',')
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

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, hora='2026-12-23T15:00:00Z', parado=False, entrar=True):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo',
                          color_scheme='dark' if escuro else 'light', reduced_motion='reduce' if parado else 'no-preference')
    ctx.clock.set_fixed_time(hora)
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
    if entrar:
        p.wait_for_timeout(900)
        if p.query_selector('.boas-vindas'):
            p.click('[data-acao="comecar"]'); p.wait_for_timeout(400)
    return ctx, p

def ir(p, rota):
    p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(450)

# O texto numa linha só.
def T(p, sel):
    return ' '.join(p.inner_text(sel).replace('\xa0', ' ').split())

def tem(p, sel):
    return p.query_selector(sel) is not None

def salvar_e_esperar(p):
    p.wait_for_timeout(1700)

def atualizar(p):
    ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1500)

# O celular vai buscar a planilha, como quando a pessoa volta para o app.
def voltar_ao_app(p, ms=1300):
    p.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(ms)

def foto(p, nome, inteira=False):
    p.wait_for_timeout(250)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)

def cent(txt):
    m = re.search(r'([-\u2212]?)\s?R\$\s*([\d.]+),(\d\d)', txt)
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

def dinheiro(c):
    return ('-' if c < 0 else '') + 'R$ ' + f'{abs(c) / 100:,.2f}'.replace(',', ' ').replace('.', ',').replace(' ', '.')

VAL = '[data-campo="valor"]'

def hora(quando):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/agora', data=json.dumps({'agora': quando}).encode(), method='POST'))

def atraso(ms):
    urllib.request.urlopen(urllib.request.Request(RAIZ + '/__teste/atraso', data=json.dumps({'ms': ms}).encode(), method='POST'))

def gravar(*ops, quem='Eduardo'):
    r = pedir({'acao': 'gravar', 'quem': quem, 'grupos': {}, 'ops': [dict(o, grupo='teste') for o in ops]})
    assert r['ok'] and not r['conflitos'], r['conflitos']

def alterar(aba, linha, **o):
    return {'aba': aba, 'tipo': 'alterar', 'chave': linha.get('codigo') or linha.get('nome') or linha.get('chave'), 'dados': dict(linha, **o), 'fp': linha['_fp']}

def apagar(aba, linha):
    return {'aba': aba, 'tipo': 'apagar', 'chave': linha.get('codigo') or linha.get('nome'), 'fp': linha['_fp']}

def do_dia(data, nome, valor, conta, **o):
    return ins('lancamentos', linha_lanc(data=data, nome=nome, valor=valor, conta=conta, **o))

def mes(p, delta):
    for _ in range(abs(delta)):
        p.click(f'[data-acao="mes"][data-delta="{1 if delta > 0 else -1}"]'); p.wait_for_timeout(200)

def abas_da_lista(p):
    return [' '.join(b.inner_text().split()) for b in p.query_selector_all('.quais button')]

def itens(p, sel='.dias'):
    return [' '.join(e.inner_text().replace('\xa0', ' ').split()) for e in p.query_selector_all(sel + ' .item')]

def grupo(p, titulo):
    return p.query_selector(f'.grupo:has(> p.lbl:text-is("{titulo}"))')

def de_dezembro(filtro=lambda l: True):
    return [l for l in abas()['lancamentos'] if str(l['data']).startswith('2026-12') and filtro(l)]

def em_cent(v):
    return round(float(v) * 100)

# Um lançamento de cada tipo, além da semente.
def um_de_cada():
    gravar(do_dia('2026-12-20', 'Freela', 300, CE, tipo='receita', categoria='Salário', deQuem='Eduardo'),
           do_dia('2026-12-20', 'Pizzaria', -60, CE, categoria='Alimentação'),
           ins('contas', dict(nome='Reserva Eduardo', tipo='Reserva', dono='Eduardo', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')),
           do_dia('2026-12-20', 'Para a reserva', 250, CE, tipo='transferência', destino='Reserva Eduardo'),
           do_dia('2026-12-21', 'Acerto (Pix)', 90, CG, tipo='acerto', destino=CE),
           do_dia('2026-12-10', 'Pagamento da fatura', 400, CE, tipo='pagamento de fatura', destino=CARTAO, fatura='2026-12'),
           do_dia('2026-12-22', 'Ajuste de saldo', -12.5, CG, tipo='ajuste'),
           do_dia('2026-12-28', 'Show', 80, CG, categoria='Lazer', situacao='previsto'))

# 1. Cada tipo com a sua cara, e as três abas com as suas somas.
def parte_tipos(nav):
    um_de_cada()
    c, p = celular(nav); ir(p, 'lancamentos')
    entrou = sum(em_cent(l['valor']) for l in de_dezembro(lambda l: l['tipo'] == 'receita'))
    saiu = sum(em_cent(l['valor']) for l in de_dezembro(lambda l: l['tipo'] == 'despesa'))
    n = len(de_dezembro())
    ok(abas_da_lista(p) == [f'Tudo {n} itens', f'Entradas {dinheiro(entrou)}', f'Saídas {dinheiro(saiu)}'], f'as três abas, com quantos são e quanto entrou e saiu ({abas_da_lista(p)})')
    cara = lambda nome: p.evaluate("""n => { const e = [...document.querySelectorAll('.dias .item')].find(x => x.querySelector('.nome').textContent.includes(n)), b = e.querySelector('.bola');
        return [b.className, e.querySelector('.valor').textContent.replace(/\\u00a0/g, ' '), b.innerHTML]; }""", nome)
    v = {n: cara(n) for n in ('Freela', 'Aluguel', 'Para a reserva', 'Acerto (Pix)', 'Pagamento da fatura', 'Ajuste de saldo', 'Show')}
    ok(v['Freela'][:2] == ['bola receita', '+ R$ 300,00'] and v['Aluguel'][:2] == ['bola despesa', '\u2212 R$ 2.300,00'], f"receita com + e despesa com o sinal de menos, cada uma com a sua cor ({v['Freela'][:2]}, {v['Aluguel'][:2]})")
    ok([v[n][:2] for n in ('Para a reserva', 'Pagamento da fatura', 'Acerto (Pix)')] == [['bola contas', 'R$ 250,00'], ['bola contas', 'R$ 400,00'], ['bola contas', 'R$ 90,00']] and len({v[n][2] for n in ('Para a reserva', 'Pagamento da fatura', 'Acerto (Pix)')}) == 3, f"entre contas, sem sinal, e transferência, fatura e acerto com desenhos diferentes ({v['Acerto (Pix)'][:2]})")
    ok(v['Ajuste de saldo'][:2] == ['bola ajuste', '\u2212 R$ 12,50'] and v['Show'][0] == 'bola despesa vai', f"ajuste com a balança, previsto com o contorno pontilhado ({v['Ajuste de saldo'][:2]}, {v['Show'][:2]})")
    est = p.evaluate("""() => { const e = [...document.querySelectorAll('.dias .item')].find(x => x.querySelector('.bola.estorno')); return [e.querySelector('.nome').textContent, e.querySelector('.valor').textContent.replace(/\\u00a0/g, ' ')]; }""")
    ok(est == ['Pizzaria', '+ R$ 60,00'], f'estorno volta com + ({est})')
    fundos = p.evaluate("""() => ['receita', 'despesa', 'estorno', 'contas', 'ajuste'].map(t => { const b = document.querySelector('.dias .bola.' + t), s = getComputedStyle(b); return [s.backgroundColor + s.borderColor + s.color, b.innerHTML]; })""")
    ok(len({f[0] for f in fundos[:4]}) == 4 and len({f[1] for f in fundos}) == 5, 'entrou, saiu, voltou e entre contas têm cores diferentes, e os cinco tipos têm desenhos diferentes')
    # O total de cada dia fecha com os itens dele.
    pior = p.evaluate("""() => { const v = t => { const m = /([\\u2212-]?)\\s?R\\$\\s*([\\d.]+),(\\d\\d)/.exec(t.replace(/\\u00a0/g, ' ')); return (m[1] ? -1 : 1) * (+m[2].replace(/\\./g, '') * 100 + +m[3]); };
        let pior = 0, n = 0; document.querySelectorAll('.grupo').forEach(g => { const t = g.querySelector('.total-dia'); if (!t) return; n++;
            const soma = [...g.querySelectorAll('.item')].reduce((s, i) => i.querySelector('.bola.contas, .bola.ajuste') ? s : s + v(i.querySelector('.valor').textContent), 0); pior = Math.max(pior, Math.abs(soma - v(t.textContent))); }); return [n, pior]; }""")
    ok(pior[0] >= 1 and pior[1] == 0, f'o total de cada dia fecha com os itens ({pior})')
    foto(p, '01-tudo', True)
    p.click('.quais [data-grupo="entradas"]'); p.wait_for_timeout(250)
    v = itens(p); voltou = grupo(p, 'Voltou de um gasto')
    ok(all('+ R$' in x for x in v) and len(v) == len(de_dezembro(lambda l: l['tipo'] == 'receita')) + 1 and voltou and 'Pizzaria' in voltou.inner_text() and 'não soma aqui' in voltou.inner_text(), f'Entradas: só o que entrou, e à parte o que voltou de um gasto ({len(v)})')
    ok(p.get_attribute('.quais [data-grupo="entradas"]', 'aria-pressed') == 'true' and abas_da_lista(p)[1] == f'Entradas {dinheiro(entrou)}', 'a aba tocada fica marcada, e a soma não muda')
    foto(p, '02-entradas', True)
    p.click('.quais [data-grupo="saidas"]'); p.wait_for_timeout(250); v = itens(p)
    ok(len(v) == len(de_dezembro(lambda l: l['tipo'] == 'despesa')) and not [x for x in v if 'Freela' in x or 'Acerto' in x or 'reserva' in x], f'Saídas: só os gastos ({len(v)})')
    p.click('.quais [data-grupo="saidas"]'); p.wait_for_timeout(250)
    ok(len(itens(p)) == n and p.get_attribute('.quais [data-grupo=""]', 'aria-pressed') == 'true', 'tocar de novo na aba ligada volta para tudo')
    # Na visão Eu, a parte da pessoa, com o valor inteiro embaixo.
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300)
    meu = sum(em_cent(l['parteE']) for l in de_dezembro(lambda l: l['tipo'] == 'despesa'))
    ok(abas_da_lista(p)[2] == f'Saídas {dinheiro(meu)}' and any('Aluguel' in x and '\u2212 R$ 1.150,00' in x and 'sua parte de R$ 2.300,00' in x for x in itens(p)), f'na visão Eu, a soma é a parte da pessoa e o item diz de quanto ela é ({abas_da_lista(p)[2]})')
    # O filtro fica quando o mês muda, e a lista vazia diz por quê.
    p.click('[data-acao="visao"][data-valor="casal"]'); p.wait_for_timeout(250); p.click('.quais [data-grupo="entradas"]'); mes(p, -2)
    ok('Nada entrou em outubro.' in T(p, '.dias') and tem(p, '.nada [data-acao="limpar"]'), f"mês sem entradas: diz isso e oferece ver tudo ({T(p, '.dias')!r})")
    c.close()

# 2. A busca: sem acento, por nome, categoria ou valor, e nos outros meses.
def parte_busca(nav):
    um_de_cada()
    c, p = celular(nav); ir(p, 'lancamentos'); B = '.busca input'
    p.click(B); p.keyboard.type('pizz', delay=20); p.wait_for_timeout(250)
    ok(len(itens(p)) == 2 and all('Pizzaria' in x for x in itens(p)) and abas_da_lista(p) == ['Tudo 2 itens', 'Entradas R$ 0,00', 'Saídas R$ 360,00'], f'pizz: os dois da Pizzaria, e as abas somam só eles ({abas_da_lista(p)})')
    ok(p.evaluate("document.activeElement === document.querySelector('.busca input')"), 'o teclado continua aberto enquanto a lista muda')
    # A outra pessoa lança enquanto esta digita.
    gravar(do_dia('2026-12-23', 'Pizzaria da praça', 55, CG, categoria='Alimentação'), quem='Geovana'); voltar_ao_app(p)
    ok(len(itens(p)) == 3 and p.input_value(B) == 'pizz' and p.evaluate("document.activeElement === document.querySelector('.busca input')"), 'chegou um lançamento no meio da busca: entra na lista, e o campo fica com o texto e o cursor')
    for texto, nome in (('alimentacao', 'Mercado'), ('ALUG', 'Aluguel'), ('2300', 'Aluguel'), ('2.300,00', 'Aluguel'), ('conta geovana', 'Academia')):
        p.fill(B, texto); p.wait_for_timeout(200)
        ok(any(nome in x for x in itens(p)), f'busca por {texto!r} acha {nome}')
    p.fill(B, 'academia'); p.wait_for_timeout(600)
    ok('Também tem em' in T(p, '.noutros') and 'Novembro 1' in T(p, '.noutros'), f"diz em que outros meses tem ({T(p, '.noutros')!r})")
    foto(p, '03-busca')
    p.click('.noutros [data-mes="2026-11"]'); p.wait_for_timeout(500)
    ok('Novembro' in T(p, '.mes-nav') and p.input_value(B) == 'academia' and len(itens(p)) == 1, 'tocar no mês leva até ele, com a mesma busca')
    p.fill(B, 'xyz'); p.wait_for_timeout(250)
    ok('Nada com \u201Cxyz\u201D em novembro.' in T(p, '.dias'), f"sem resultado, diz o que procurou e onde ({T(p, '.dias')!r})")
    p.click('.nada [data-acao="limpar"]'); p.wait_for_timeout(250)
    ok(p.input_value(B) == '' and len(itens(p)) > 1, 'Ver tudo limpa a busca')
    p.fill(B, 'alu'); p.wait_for_timeout(200); p.click('[data-acao="limpar-busca"]'); p.wait_for_timeout(200)
    ok(p.input_value(B) == '' and not p.is_visible('[data-acao="limpar-busca"]'), 'o x da busca limpa e some')
    c.close()

# 3. A folha Filtrar e o extrato da conta.
def parte_filtrar(nav):
    um_de_cada()
    c, p = celular(nav); ir(p, 'lancamentos')
    p.click('[data-acao="filtrar"]'); p.wait_for_timeout(300)
    ok(T(p, '.folha [data-acao="ver"]') == f'Ver {len(de_dezembro())} lançamentos' and p.is_disabled('.folha [data-acao="nenhum"]'), 'a folha abre dizendo quantos aparecem')
    p.click('.folha [data-chave="categoria"][data-valor="Alimentação"]'); p.wait_for_timeout(150)
    n = len(de_dezembro(lambda l: l['categoria'] == 'Alimentação'))
    ok(T(p, '.folha [data-acao="ver"]') == f'Ver {n} lançamentos', f"o botão acompanha a escolha ({T(p, '.folha [data-acao=ver]')})")
    foto(p, '04-filtrar')
    p.click('.folha [data-acao="ver"]'); p.wait_for_timeout(350)
    ok(len(itens(p)) == n and T(p, '.etiquetas') == 'Alimentação' and T(p, '.filtrar') == 'Filtrar 1', f"aplicado: a etiqueta e o número no botão ({T(p, '.filtrar')!r})")
    p.click('.etiquetas [data-chave="categoria"]'); p.wait_for_timeout(250)
    ok(len(itens(p)) == len(de_dezembro()) and T(p, '.filtrar') == 'Filtrar', 'tocar na etiqueta tira o filtro')
    # Extrato: o que cada lançamento fez na conta, com transferência, acerto e fatura.
    p.click('[data-acao="filtrar"]'); p.wait_for_timeout(300); p.click(f'.folha [data-chave="conta"][data-valor="{CE}"]'); p.click('.folha [data-acao="ver"]'); p.wait_for_timeout(350)
    def efeito(l):
        v = em_cent(l['valor'])
        return (v if l['tipo'] in ('receita', 'ajuste') else -v) if l['conta'] == CE else v if l['destino'] == CE else 0
    ef = [efeito(l) for l in de_dezembro() if CE in (l['conta'], l['destino'])]
    ok(abas_da_lista(p) == [f'Tudo {len(ef)} itens', f'Entradas {dinheiro(sum(x for x in ef if x > 0))}', f'Saídas {dinheiro(-sum(x for x in ef if x < 0))}'], f'extrato da conta: o que entrou e saiu dela ({abas_da_lista(p)})')
    saldos = p.evaluate("""async n => { const { app } = await import('./js/app.js'), { R } = await import('./js/formato.js'); return R.saldoDaConta(app.ctx, n, '2026-12-31') - R.saldoDaConta(app.ctx, n, '2026-11-30'); }""", CE)
    ok(sum(ef) == saldos, f'e a diferença é quanto o saldo dela mudou no mês ({sum(ef)}, {saldos})')
    v = itens(p); acha = lambda nome: next((x for x in v if nome in x), '')
    ok('+ R$ 90,00' in acha('Acerto') and '\u2212 R$ 250,00' in acha('Para a reserva') and '\u2212 R$ 400,00' in acha('Pagamento da fatura') and '\u2212 R$ 2.300,00' in acha('Aluguel'), f"no extrato, transferência, acerto e fatura ganham sinal ({acha('Acerto')!r})")
    foto(p, '05-extrato', True)
    # Na visão Eu, o extrato continua com os valores inteiros, como no banco.
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300)
    ok(abas_da_lista(p)[2] == f'Saídas {dinheiro(-sum(x for x in ef if x < 0))}', 'na visão Eu, o extrato continua inteiro, como no banco')
    p.click('[data-acao="visao"][data-valor="casal"]'); p.wait_for_timeout(250)
    # Só entre contas, e Limpar.
    p.click('[data-acao="filtrar"]'); p.wait_for_timeout(300); p.click('.folha [data-acao="nenhum"]'); p.click('.folha [data-chave="grupo"]'); p.wait_for_timeout(100); p.click('.folha [data-acao="ver"]'); p.wait_for_timeout(350)
    ok(len(itens(p)) == 3 and T(p, '.etiquetas') == 'Entre contas', f'Só entre contas: transferência, acerto e fatura paga ({len(itens(p))})')
    p.click('[data-acao="filtrar"]'); p.wait_for_timeout(300); p.click('.folha [data-chave="categoria"][data-valor="Lazer"]'); p.wait_for_timeout(100)
    ok(T(p, '.folha [data-acao="ver"]') == 'Ver a lista vazia', 'escolha sem nada: o botão avisa antes')
    # Fechar a folha sem Ver não aplica nada.
    p.keyboard.press('Escape'); p.wait_for_timeout(300)
    if tem(p, '.fundo-folha'): p.evaluate("document.querySelector('.fundo-folha').click()"); p.wait_for_timeout(350)
    ok(len(itens(p)) == 3, 'fechar a folha sem Ver deixa a lista como estava')
    c.close()

# 4. O Acerto que chega para a outra pessoa, com o "Recebi".
def parte_recebi(nav):
    def linha(nome):
        return next(l for l in abas()['lancamentos'] if l['tipo'] == 'acerto' and l['nome'] == nome)
    c, e = celular(nav); c2, g = celular(nav, 'Geovana')
    ok(not tem(g, '.chegou'), 'sem acerto, nenhum aviso')
    # Ele lança pelo app; ela abre e vê.
    e.click('[data-acao="lancar"]'); e.wait_for_timeout(400); e.click('[data-acao="tipo"][data-valor="acerto"]'); e.wait_for_timeout(250); e.fill(VAL, '87,40'); e.fill('[data-campo="obs"]', 'Pix do mercado')
    e.select_option('[data-campo="conta"]', CE); e.wait_for_timeout(150); e.select_option('[data-campo="destino"]', CG); e.wait_for_timeout(150); e.click('[data-acao="salvar"]'); salvar_e_esperar(e)
    voltar_ao_app(g); t = T(g, '.chegou') if tem(g, '.chegou') else ''
    ok('O Eduardo mandou para você' in t and 'R$ 87,40' in t and f'na {CG}, hoje' in t and 'Recebi' in t, f'ela vê quanto chegou, em que conta e quando ({t!r})')
    ok(not tem(e, '.chegou') and not tem(e, '.soube'), 'no celular de quem mandou, nada ainda')
    foto(g, '06-chegou')
    antes, divida, saldo = linha('Acerto (Pix)'), T(g, '.divida .valor'), T(g, '.resumo')
    g.evaluate("(() => { const b = document.querySelector('[data-acao=recebi]'); b.click(); b.click(); })()"); g.wait_for_timeout(200)
    ok(not tem(g, '.chegou'), 'um toque, e o aviso sai na hora')
    aviso = T(g, '.recado') if tem(g, '.recado') else ''; salvar_e_esperar(g)
    depois = linha('Acerto (Pix)')
    ok(depois['obs'] == 'Pix do mercado. Geovana confirmou em 23/12/2026', f"na planilha, a confirmação entra na observação, uma vez só ({depois['obs']!r})")
    ok({k: v for k, v in depois.items() if k not in ('obs', '_fp') and v != antes[k]}.keys() <= {'alteradoPor', 'alteradoEm'}, 'e mais nada muda no lançamento')
    ok(aviso == 'O Eduardo vai ver que você recebeu' and not tem(g, '.chegou') and T(g, '.divida .valor') == divida and T(g, '.resumo') == saldo, f'o recado diz que o outro vai saber, e nem a dívida nem o saldo mudam ({aviso!r})')
    # Ele fica sabendo, toca em Ok e não vê de novo.
    voltar_ao_app(e); t = T(e, '.soube') if tem(e, '.soube') else ''
    ok('A Geovana recebeu os R$ 87,40' in t and 'confirmado em 23/12' in t, f'ele fica sabendo que ela recebeu ({t!r})')
    foto(e, '07-soube'); e.click('[data-acao="soube"]'); e.wait_for_timeout(300)
    ok(not tem(e, '.soube'), 'Ok tira o aviso')
    e.reload(); e.wait_for_selector('.divida'); e.wait_for_timeout(1200)
    ok(not tem(e, '.soube') and not tem(e, '.chegou'), 'e ele não volta quando o app abre de novo')
    # O que nasce junto de um "Recebi de volta" diz de que gasto é.
    gravar(do_dia('2026-12-22', 'Acerto (Pix)', 32.4, CE, tipo='acerto', destino=CG, obs='parte da Geovana em Rateio da festa'))
    voltar_ao_app(g); t = T(g, '.chegou') if tem(g, '.chegou') else ''
    ok(f'Rateio da festa, na {CG}, em 22/12' in t, f'o acerto de um reembolso diz de que gasto é ({t!r})')
    g.click('[data-acao="recebi"]'); g.wait_for_timeout(1300); salvar_e_esperar(g)
    ok(sorted(l['obs'] for l in abas()['lancamentos'] if l['tipo'] == 'acerto')[-1] == 'parte da Geovana em Rateio da festa. Geovana confirmou em 23/12/2026', 'e a confirmação entra depois do que já estava escrito')
    voltar_ao_app(e); ok('Rateio da festa, confirmado em 23/12' in (T(e, '.soube') if tem(e, '.soube') else ''), 'ele vê de que gasto era')
    # O que não vira aviso: o que ela mesma lançou, o do futuro, o de semanas atrás.
    gravar(do_dia('2026-12-23', 'Pix que ela lançou', 10, CE, tipo='acerto', destino=CG), quem='Geovana')
    gravar(do_dia('2026-12-30', 'Pix de semana que vem', 11, CE, tipo='acerto', destino=CG, situacao='previsto'))
    hora('2026-12-01T10:00:00'); gravar(do_dia('2026-12-01', 'Pix antigo', 12, CE, tipo='acerto', destino=CG)); hora('2026-12-23T09:00:00')
    voltar_ao_app(g); ok(not tem(g, '.chegou'), 'não avisa o que ela mesma lançou, o que ainda vai acontecer nem o de semanas atrás')
    # Ele apaga enquanto ela toca.
    gravar(do_dia('2026-12-23', 'Pix errado', 45, CE, tipo='acerto', destino=CG)); voltar_ao_app(g)
    ok('Pix errado' in T(g, '.chegou'), 'o nome que ele deu aparece no aviso')
    gravar(apagar('lancamentos', linha('Pix errado'))); g.click('[data-acao="recebi"]'); g.wait_for_timeout(1300); salvar_e_esperar(g); voltar_ao_app(g)
    ok(not [l for l in abas()['lancamentos'] if l['nome'] == 'Pix errado'] and not tem(g, '.chegou'), 'apagado por ele no meio do toque: some, e a planilha não ganha linha de volta')
    # Sem internet, a confirmação espera.
    gravar(do_dia('2026-12-23', 'Pix sem sinal', 46, CE, tipo='acerto', destino=CG)); voltar_ao_app(g); c2.set_offline(True)
    g.click('[data-acao="recebi"]'); g.wait_for_timeout(1500); ok(not tem(g, '.chegou') and not linha('Pix sem sinal')['obs'], 'sem internet, o aviso sai do celular e a planilha espera')
    c2.set_offline(False); voltar_ao_app(g, 2500)
    ok(linha('Pix sem sinal')['obs'] == 'Geovana confirmou em 23/12/2026', f"com a internet de volta, a confirmação chega ({linha('Pix sem sinal')['obs']!r})")
    c.close(); c2.close()
    # De Geovana para Eduardo, no escuro, em 360.
    gravar(do_dia('2026-12-23', 'Acerto (Pix)', 1234.56, CG, tipo='acerto', destino=CE), quem='Geovana')
    c, p = celular(nav, 'Eduardo', 360, True)
    ok('A Geovana mandou para você' in T(p, '.chegou') and 'R$ 1.234,56' in T(p, '.chegou') and p.evaluate('document.documentElement.scrollWidth') <= 360, 'do outro lado também, em 360 e no escuro'); foto(p, '08-chegou-escuro-360')
    c.close()

# 5. As barras: uma por mês, as mesmas em todos eles, com a do mês aberto em destaque e à vista.
BARRAS = """() => [...document.querySelectorAll('.mes-col')].map(b => { const r = b.getBoundingClientRect(), i = b.querySelector('i'), s = i.getBoundingClientRect();
    return { mes: b.dataset.mes, saldo: b.getAttribute('aria-label'), aberto: b.getAttribute('aria-pressed') === 'true', alto: Math.round(s.height * 10) / 10, topo: Math.round((s.top - r.top) * 10) / 10,
        cor: getComputedStyle(i).backgroundColor, a_vista: r.left >= -1 && r.right <= innerWidth + 1, toque: [r.width, r.height] }; })"""

def parte_barras(nav):
    c, p = celular(nav)
    barras = lambda: p.evaluate(BARRAS)
    b0 = barras(); meses = [b['mes'] for b in b0]
    ok(meses[0] == '2026-11' and meses[-1] == '2027-11' and len(meses) == 13, f'uma barra por mês, de nov/2026 à última parcela ({meses[0]} a {meses[-1]})')
    ok(min(b['toque'][0] for b in b0) >= 27 and min(b['toque'][1] for b in b0) >= 100, f"cada mês tem lugar para o dedo ({b0[0]['toque']})")
    forma, ruins, cores = [(b['alto'], b['topo']) for b in b0], [], set()
    for m in meses:
        p.click(f'.mes-col[data-mes="{m}"]'); p.wait_for_timeout(420); bs = barras(); abertas = [b for b in bs if b['aberto']]; cores |= {(b['aberto'], b['cor']) for b in bs}
        if [b['mes'] for b in abertas] != [m] or not abertas[0]['a_vista'] or [(b['alto'], b['topo']) for b in bs] != forma or cent(T(p, '.resumo .numero')) != cent(abertas[0]['saldo']): ruins.append((m, abertas))
    ok(not ruins, f'em todos os meses: as mesmas barras, a do mês aberto à vista, e o número grande é o dela ({ruins[:2]})')
    ok(len(cores) == 2 and len({k for _, k in cores}) == 2, f'o mês aberto tem uma cor, e os outros, a mesma cor clara ({sorted(cores)})')
    p.click('.mes-col[data-mes="2027-03"]'); p.wait_for_timeout(420); foto(p, '09-marco')
    ok('Março 2027' in T(p, '.mes-nav').replace(' de ', ' ') and 'Vocês devem fechar março com' in T(p, '.resumo') and 'que em fevereiro' in T(p, '.resumo'), f"tocar em março abre março ({T(p, '.resumo')!r})")
    ok('Contas de março' in T(p, '[aria-label="Falta pagar e receber"]'), 'e embaixo ficam as contas de março')
    # Mês antes do app, e mês depois da última parcela.
    ir(p, 'inicio'); mes(p, -5)
    ok('Outubro foi antes do app' in T(p, '.resumo') and len(barras()) == 13 and not [b for b in barras() if b['aberto']], 'outubro, antes do app: nenhum mês em destaque, com as barras no lugar')
    mes(p, 14); p.wait_for_timeout(300); a = [b for b in barras() if b['aberto']]
    ok(len(a) == 1 and a[0]['mes'] == '2027-12' and a[0]['a_vista'], f'dezembro de 2027, depois da última parcela: as barras vão até lá ({a})')
    c.close()
    # Mês que deve ficar negativo.
    gravar(ins('planejados', dict(codigo='PCASA', nome='Entrada do apartamento', categoria='Moradia', valor=30000, data='2027-02-10', conta=CE, parcelas=1, deQuem='Casal', pctE=50, obs='', ligado='sim', lancamento='')))
    c, p = celular(nav)
    zero = p.evaluate("parseFloat(getComputedStyle(document.querySelector('.faixa')).getPropertyValue('--zero'))"); sinal = lambda b: cent(b['saldo']) < 0
    v = p.evaluate("() => [...document.querySelectorAll('.mes-col')].map(b => [b.dataset.mes, b.classList.contains('neg'), parseFloat(b.querySelector('i').style.top), parseFloat(b.querySelector('i').style.height)])")
    certo = all(abs((topo if neg else topo + alto) - zero) < .2 for _, neg, topo, alto in v)
    ok([m for m, neg, *_ in v if neg] == [b['mes'] for b in barras() if sinal(b)] and v[3][0] == '2027-02' and v[3][1] and certo, f'os meses negativos descem da linha do zero, e os outros sobem dela ({v[2:4]}, zero em {zero})')
    ok('Fevereiro deve terminar negativo' in T(p, '.avisos'), 'e o aviso diz qual é o primeiro')
    p.click('.avisos [data-acao="ver-mes"]'); p.wait_for_timeout(420)
    ok(tem(p, '.mes-col.neg[data-mes="2027-02"][aria-pressed="true"]') and tem(p, '.resumo .numero.negativo') and cent(T(p, '.resumo .numero')) < 0, 'tocar no aviso leva até ele'); foto(p, '10-negativo')
    casal = {b.get_attribute('data-mes'): cent(b.get_attribute('aria-label')) for b in p.query_selector_all('.mes-col')}
    p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300); e = {b.get_attribute('data-mes'): cent(b.get_attribute('aria-label')) for b in p.query_selector_all('.mes-col')}; c.close()
    c, p = celular(nav, 'Geovana', 360, True); p.click('[data-acao="visao"][data-valor="eu"]'); p.wait_for_timeout(300); g = {b.get_attribute('data-mes'): cent(b.get_attribute('aria-label')) for b in p.query_selector_all('.mes-col')}
    ok(set(casal) == set(e) == set(g) and max(abs(e[m] + g[m] - casal[m]) for m in casal) <= 2, 'na visão Eu, os meses de cada um, e os dois somados dão os do casal')
    foto(p, '11-escuro-360'); c.close()
    # Meses que não cabem na tela: a faixa desliza até o que foi aberto, e a página não fica mais larga.
    gravar(do_dia('2029-06-10', 'Última do sofá', 300, CE, categoria='Compras', situacao='previsto'))
    for largura in (320, 390):
        c, p = celular(nav, largura=largura); ruins = []
        for m in ('2028-03', '2029-06', '2027-08', '2026-11'):
            p.evaluate("m => document.querySelector(`.mes-col[data-mes='${m}']`).click()", m); p.wait_for_timeout(450); bs = barras(); k = [b['aberto'] for b in bs].index(True)
            vizinhos = [b for b in bs[max(0, k - 1):k + 2] if not b['a_vista']]
            if bs[k]['mes'] != m or vizinhos or len(bs) != 32 or p.evaluate('document.documentElement.scrollWidth') > largura: ruins.append((m, vizinhos, len(bs)))
        ok(not ruins, f'{largura}, 32 meses: o mês aberto e os vizinhos ficam à vista ({ruins})'); c.close()

# 6. Lançar: a cor de cada tipo, as categorias em desenho e a volta na hora ao salvar.
def parte_lancar(nav):
    c, p = celular(nav)
    barra = lambda: p.eval_on_selector_all('meta[name="theme-color"]', 'e => e.map(x => x.content)')
    inicio = barra(); p.click('[data-acao="lancar"]'); p.wait_for_timeout(500)
    cores = {}
    for tipo in ('despesa', 'receita', 'transferência', 'acerto'):
        p.click(f'[data-acao="tipo"][data-valor="{tipo}"]'); p.wait_for_timeout(300)
        cores[tipo] = p.evaluate("getComputedStyle(document.querySelector('.tipos [aria-pressed=\"true\"]')).backgroundColor")
    ok(len({cores['despesa'], cores['receita'], cores['acerto']}) == 3 and cores['transferência'] == cores['acerto'], f'o tipo escolhido diz se o dinheiro sai, entra ou só muda de conta ({cores})')
    ok(T(p, '.de-para') in ('Da Geovana para o Eduardo', 'Do Eduardo para a Geovana'), f"no Acerto, de quem para quem ({T(p, '.de-para')!r})")
    p.click('[data-acao="tipo"][data-valor="despesa"]'); p.wait_for_timeout(300)
    cats = p.eval_on_selector_all('.cat-op:not(.nova)', 'e => e.map(x => x.dataset.nome)')
    ok(cats[0] == 'Alimentação', f'a categoria que eles mais lançam vem primeiro ({cats[:3]})')
    p.fill(VAL, '3590'); p.fill('[data-campo="nome"]', 'Padaria'); p.click(f'.cat-op[data-nome="{cats[-1]}"]'); p.wait_for_timeout(350)
    v = p.evaluate("() => { const e = document.querySelector('.cat-op[aria-pressed=true]').getBoundingClientRect(); return [e.left, e.right]; }")
    ok(v[0] >= 0 and v[1] <= 390, f'a categoria escolhida fica à vista na fileira ({v})')
    p.click('.cat-op[data-nome="Alimentação"]'); p.wait_for_timeout(200); p.select_option('[data-campo="conta"]', CE); p.wait_for_timeout(200); foto(p, '12-lancar')
    p.click('[data-acao="salvar"]'); p.wait_for_timeout(200)
    ok(tem(p, '.resumo') and T(p, '.recado') == 'Lançado' and barra() == inicio, 'salvar volta na hora para o Início, com o recado'); foto(p, '13-salvou')
    salvar_e_esperar(p); ok([l['valor'] for l in lancs('Padaria')] == [35.9], 'planilha: R$ 35,90')
    # Passear pelos tipos não deixa nada para trás: nem o "só meu" da receita, nem a conta e o valor do acerto.
    campo = lambda n: p.input_value(f'[data-campo="{n}"]')
    de_quem = lambda: T(p, '.tres [aria-pressed="true"]')
    p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.fill(VAL, '3590'); p.fill('[data-campo="nome"]', 'Feira'); p.select_option('[data-campo="conta"]', CARTAO); p.wait_for_timeout(200)
    p.click('[data-acao="tipo"][data-valor="receita"]'); p.wait_for_timeout(300); r = de_quem()
    p.click('[data-acao="tipo"][data-valor="despesa"]'); p.wait_for_timeout(300)
    ok(r == 'Eu' and de_quem() == 'Casal' and campo('nome') == 'Feira' and campo('valor') == 'R$ 35,90', f'da receita de volta para a despesa: o gasto volta a ser do casal ({r}, {de_quem()})')
    p.select_option('[data-campo="conta"]', CARTAO); p.wait_for_timeout(200); p.click('[data-acao="tipo"][data-valor="acerto"]'); p.wait_for_timeout(300); no_acerto = campo('conta'), campo('valor')
    p.click('[data-acao="tipo"][data-valor="despesa"]'); p.wait_for_timeout(300)
    ok(no_acerto[0] in (CE, CG) and no_acerto[1] == 'R$ 35,90' and campo('conta') == CARTAO and campo('nome') == 'Feira' and campo('valor') == 'R$ 35,90', f'do acerto de volta para a despesa: a conta e o nome de antes ({no_acerto}, {campo("conta")}, {campo("nome")})')
    p.click('[data-acao="fechar"]'); p.wait_for_timeout(400); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400)
    p.click('[data-acao="tipo"][data-valor="acerto"]'); p.wait_for_timeout(300); sugerido = campo('valor')
    p.click('[data-acao="tipo"][data-valor="transferência"]'); p.wait_for_timeout(300); v1 = campo('valor'), campo('conta')
    p.click('[data-acao="tipo"][data-valor="despesa"]'); p.wait_for_timeout(300)
    ok(sugerido != 'R$ 0,00' and v1 == ('R$ 0,00', CE) and (campo('valor'), campo('conta'), campo('nome'), de_quem()) == ('R$ 0,00', CE, '', 'Casal'), f'o valor que o app sugere no acerto não vai para os outros tipos ({sugerido}, {v1})')
    p.click('[data-acao="fechar"]'); p.wait_for_timeout(400)
    # Dois toques seguidos em Salvar: o segundo cai onde a tela seguinte tem o +, e não vale.
    p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.fill(VAL, '1000'); p.fill('[data-campo="nome"]', 'Café'); p.click('.cat-op[data-nome="Alimentação"]'); p.wait_for_timeout(150); p.select_option('[data-campo="conta"]', CE); p.wait_for_timeout(150)
    x, y = p.evaluate("(() => { const r = document.querySelector('[data-acao=salvar]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()")
    p.touchscreen.tap(x, y); no_mais = p.evaluate("([x, y]) => !!document.elementFromPoint(x, y).closest('[data-acao=lancar]')", [x, y]); p.touchscreen.tap(x, y); p.wait_for_timeout(300)
    ok(no_mais and tem(p, '.resumo') and not tem(p, '.fundo-folha') and '#/inicio' in p.url, f'dois toques seguidos em Salvar: volta para o Início e não abre outro lançamento ({no_mais}, {p.url[-12:]})')
    salvar_e_esperar(p); ok(len(lancs('Café')) == 1, 'e grava uma vez só')
    p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); ok(tem(p, '.tipos'), 'logo depois, o + volta a valer'); c.close()
    # Salvar com um campo faltando, num celular baixo e com a tela rolada: ela vai até o campo.
    for parado in (False, True):
        c, p = celular(nav, largura=360, parado=parado); p.set_viewport_size({'width': 360, 'height': 640}); p.click('[data-acao="lancar"]'); p.wait_for_timeout(500); vistos = []
        for nome, texto in (('valor', '1234'), ('nome', 'Zebra'), ('categoria', '')):
            p.evaluate('window.scrollTo(0, document.body.scrollHeight)'); p.wait_for_timeout(250); p.click('[data-acao="salvar"]'); p.wait_for_timeout(900)
            vistos.append((nome, p.evaluate("() => { const r = s => document.querySelector(s).getBoundingClientRect(), e = r('.erro-campo'); return e.top >= 0 && e.bottom <= r('.rodape-fixo').top; }")))
            if nome == 'valor' and not parado: foto(p, '18-sem-valor')
            if texto: p.fill(f'[data-campo="{nome}"]', texto)
        ok(all(v for _, v in vistos), f'salvar com um campo faltando{", sem movimento" if parado else ""}: a tela vai até ele ({vistos})'); c.close()

# 7. O mês que fechou: um aviso no Início, nos primeiros dias do mês seguinte, até o Ok, em cada celular.
def parte_fechou(nav):
    def abrir(quem='Eduardo', dia='2027-01-02', **o):
        hora(dia + 'T09:00:00'); return celular(nav, quem, hora=dia + 'T13:00:00Z', **o)
    diz = lambda p: T(p, '.fechou') if tem(p, '.fechou') else ''
    c, p = abrir(); t = diz(p)
    dez = p.evaluate("""async () => { const { app } = await import('./js/app.js'), { R } = await import('./js/formato.js'); return R.saldoPrevisto(app.ctx, '2026-12', null); }""")
    ok(t == f'Dezembro fechou com {dinheiro(dez)} nas contas Ok', f'2 de janeiro: o aviso do mês que fechou, com o saldo dele, e sem falar de guardar, porque ninguém guardou ({t!r})'); foto(p, '14-fechou')
    mes(p, -1); ok(not tem(p, '.fechou') and dinheiro(dez) in T(p, '.resumo'), 'em dezembro, o número grande já diz o mesmo, e o aviso não aparece'); mes(p, 1); ok(diz(p) == t, 'de volta a janeiro, ele continua lá')
    p.click('.fechou [data-acao="fechou"]'); p.wait_for_timeout(300); ok(not tem(p, '.fechou'), 'Ok tira o aviso')
    voltar_ao_app(p); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1200)
    ok(not tem(p, '.fechou'), 'e ele não volta neste celular'); c.close()
    c, p = abrir('Geovana'); ok(diz(p) == t, 'no celular dela também aparece'); c.close()
    # Com conta de dezembro esperando confirmação, o mês não fechou.
    a = next(l for l in lancs('Academia') if l['data'].startswith('2026-12')); gravar(apagar('lancamentos', a))
    c, p = abrir(); ok(not tem(p, '.fechou'), 'com uma conta de dezembro sem confirmar, não aparece')
    gravar(do_dia('2026-12-12', 'Academia', 110, CG, categoria='Saúde', recorrencia=a['recorrencia'])); voltar_ao_app(p, 2200)
    ok(tem(p, '.fechou'), 'confirmada a última, aparece'); c.close()
    c, p = abrir(dia='2027-01-10'); ok(tem(p, '.fechou'), 'no dia 10 ainda aparece'); c.close()
    c, p = abrir(dia='2027-01-11'); ok(not tem(p, '.fechou'), 'no dia 11 não aparece mais'); c.close()
    gravar(ins('contas', dict(nome='Reserva Eduardo', tipo='Reserva', dono='Eduardo', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')), ins('contas', dict(nome='Reserva Geovana', tipo='Reserva', dono='Geovana', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')),
           do_dia('2026-12-06', 'Guardar', 1000, CE, tipo='transferência', destino='Reserva Eduardo'), do_dia('2026-12-06', 'Guardar', 300, CG, tipo='transferência', destino='Reserva Geovana'))
    c, p = abrir(escuro=True, largura=320); t = diz(p)
    ok('Vocês guardaram R$ 1.300,00' in t and p.evaluate('document.documentElement.scrollWidth') <= 320, f'guardaram uma parte: diz quanto ({t!r})'); foto(p, '15-fechou-escuro'); c.close()
    gravar(do_dia('2026-12-31', 'Conserto do carro', 60000, CE, categoria='Transporte')); c, p = abrir(); ok(not tem(p, '.fechou'), 'mês que fechou negativo não tem aviso'); c.close()

# 8. O recado de quando os 20% do mês são guardados, e o que não entrou na planilha.
def parte_guardou(nav):
    gravar(ins('contas', dict(nome='Reserva Eduardo', tipo='Reserva', dono='Eduardo', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')), ins('contas', dict(nome='Reserva Geovana', tipo='Reserva', dono='Geovana', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')))
    c, p = celular(nav)
    def guardar(de, para, valor):
        ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400); p.click('[data-acao="tipo"][data-valor="transferência"]'); p.wait_for_timeout(250); p.fill(VAL, valor)
        p.select_option('[data-campo="conta"]', de); p.wait_for_timeout(150); p.select_option('[data-campo="destino"]', para); p.wait_for_timeout(150)
        p.evaluate("document.querySelectorAll('.recado').forEach(e => e.remove())"); p.click('[data-acao="salvar"]'); p.wait_for_selector('.recado', timeout=4000); t = T(p, '.recado'); p.wait_for_timeout(1200); return t
    t = guardar(CE, 'Reserva Eduardo', '400,00'); ok(t == 'Lançado', f'uma parte: o recado de sempre ({t!r})')
    t = guardar(CE, 'Reserva Eduardo', '600,00'); ok(t == 'Você já guardou os seus 20% de dezembro', f'completou os 20% dele ({t!r})')
    t = guardar(CE, 'Reserva Eduardo', '50,00'); ok(t == 'Lançado', f'o que passa disso não repete o recado ({t!r})')
    t = guardar(CG, 'Reserva Geovana', '800,00'); ok(t == 'Os dois já guardaram os 20% de dezembro', f'completou os dela também ({t!r})'); foto(p, '16-guardaram')
    # A mudança que não entrou: o "Salvo" não pode cobrir esse recado.
    l = lancs('Pizzaria')[0]; ir(p, 'lancamentos'); p.click('.lista [data-acao="abrir-item"]:has-text("Pizzaria")'); p.wait_for_timeout(300); p.click('.folha [data-acao="editar-linha"], .folha [data-acao="editar"]'); p.wait_for_timeout(450)
    gravar(alterar('lancamentos', l, valor=500, parteE=250, parteG=250), quem='Geovana'); p.fill(VAL, '99,00'); p.click('[data-acao="salvar"]'); p.wait_for_timeout(2600)
    ok('não entrou' in T(p, '.recado') and lancs('Pizzaria')[0]['valor'] == 500, f"os dois mudaram o mesmo valor: o recado que fica é o de que não entrou ({T(p, '.recado')!r})")
    c.close()

# 9. Nada passa da largura, no alto e no fim de cada tela, dos 320 aos 412 pontos.
ROTAS = ['inicio', 'lancamentos', 'contas', 'mais', 'linha-do-tempo', 'planos', 'recorrencias', 'recorrencias/todas', 'recorrencia/nova', 'plano-novo', 'plano-criar/juntar', 'configuracoes', 'cadastro', 'conta/nova', 'cartao/novo', 'categorias', 'categoria/Compras', 'divida', 'problemas', 'ponto']
def parte_largura(nav):
    um_de_cada(); gravar(do_dia('2026-12-23', 'Um lançamento com o nome bem comprido, para ver onde quebra', 123456.78, CE, categoria='Alimentação'), do_dia('2026-12-23', 'Acerto (Pix)', 98765.43, CG, tipo='acerto', destino=CE), quem='Geovana')
    for largura, escuro in ((320, False), (360, True), (412, False)):
        c, p = celular(nav, 'Eduardo', largura, escuro); passa = []
        for rota in ROTAS:
            ir(p, rota)
            for fim in (False, True):
                if fim: p.evaluate('window.scrollTo(0, document.body.scrollHeight)'); p.wait_for_timeout(200)
                x = p.evaluate('document.documentElement.scrollWidth - innerWidth')
                if x > 0: passa.append(f'{rota}{" (no fim)" if fim else ""} {x}px')
            p.evaluate('window.scrollTo(0, 0)')
        ok(not passa, f'{largura}{", escuro" if escuro else ""}: nada passa da largura em {len(ROTAS)} telas ({passa})')
        # Digitar um valor comprido encolhe o número, em vez de empurrar a tela para o lado.
        ir(p, 'inicio'); p.click('.barra .mais'); p.wait_for_selector(VAL); fora = []
        for digitos in ('99999', '999999', '9999999', '99999999', '999999999'):
            p.fill(VAL, digitos); p.wait_for_timeout(80)
            q = p.evaluate("(() => { const r = document.querySelector('.valor-grande .quanto'), f = [...r.querySelectorAll('.sinal, .espelho')].map(e => e.getBoundingClientRect()); return [document.documentElement.scrollWidth - innerWidth, Math.round(Math.min(...f.map(x => x.left))), Math.round(Math.max(...f.map(x => x.right)))]; })()")
            if q[0] > 0 or q[1] < 8 or q[2] > largura - 8: fora.append((digitos, q))
        ok(not fora, f'{largura}: no Lançar, de R$ 999,99 a R$ 9.999.999,99 o valor cabe na tela ({fora})')
        c.close()

# 10. Nada fica se mexendo sozinho, e "reduzir movimento" vale em tudo.
def parte_parado(nav):
    c, p = celular(nav); p.wait_for_timeout(1500); mexendo = {}
    for rota in ('inicio', 'lancamentos', 'contas', 'mais', 'linha-do-tempo'):
        ir(p, rota); p.wait_for_timeout(1400); n = p.evaluate("document.getAnimations().filter(a => a.playState === 'running').length")
        if n: mexendo[rota] = n
    ok(not mexendo, f'parada, a tela não gasta bateria com animação ({mexendo})')
    ir(p, 'inicio'); n = p.evaluate("(() => { document.querySelector('.mes-col[data-mes=\"2027-10\"]').click(); return document.getAnimations().filter(a => a.playState === 'running').length; })()"); p.wait_for_timeout(500)
    ok(n == 1 and p.evaluate("document.getAnimations().filter(a => a.playState === 'running').length") == 0, f'abrir um mês longe desliza a faixa uma vez, e ela para ({n})'); c.close()
    c, p = celular(nav, parado=True); ligadas = lambda: p.evaluate("document.getAnimations().filter(a => a.playState === 'running').length")
    p.click('.mes-col[data-mes="2027-10"]'); a = ligadas(); p.click('[data-acao="lancar"]'); p.wait_for_timeout(60); b = ligadas()
    p.wait_for_timeout(300); p.fill(VAL, '1000'); p.fill('[data-campo="nome"]', 'Café'); p.click('.cat-op[data-nome="Alimentação"]'); p.wait_for_timeout(150); p.select_option('[data-campo="conta"]', CE); p.wait_for_timeout(150); p.click('[data-acao="salvar"]'); p.wait_for_timeout(60); s = ligadas()
    p.wait_for_selector('.resumo'); ok(a == b == s == 0, f'reduzir movimento: trocar de mês, abrir o Lançar e salvar sem animação ({a}, {b}, {s})')
    salvar_e_esperar(p); ok(len(lancs('Café')) == 1, 'e tudo funciona igual'); c.close()

# 11. O claro e o escuro seguem o celular, a qualquer hora, com a barra do alto na cor da tela. E nada pintado de
# fundo, fora o tracejado da legenda do Mês a mês, que mostra como é a linha do que está previsto.
def parte_tema(nav):
    luz = lambda cor: max(int(n) for n in re.findall(r'\d+', cor)[:3])
    hexa = lambda cor: '#%02X%02X%02X' % tuple(int(n) for n in re.findall(r'\d+', cor)[:3])
    for quando, h in (('2026-12-23T18:26:00Z', '15h26'), ('2026-12-23T23:30:00Z', '20h30')):
        for escuro in (False, True):
            c, p = celular(nav, escuro=escuro, hora=quando); onde = f'{h}, celular no {"escuro" if escuro else "claro"}'
            v = p.evaluate("""() => { const e = (s, k) => getComputedStyle(document.querySelector(s))[k], m = [...document.querySelectorAll('meta[name="theme-color"]')].filter(x => matchMedia(x.media).matches);
                return { corpo: e('body', 'backgroundColor'), numero: e('.resumo .numero', 'color'), barra: m.map(x => x.content) }; }""")
            ok([hexa(v['corpo'])] == v['barra'] == ['#0D1719' if escuro else '#FFFFFF'] and (luz(v['numero']) > 200) == escuro, f'{onde}: a tela {"escura" if escuro else "clara"}, e a barra do alto na mesma cor ({v})')
            pintadas = []
            for rota in ROTAS:
                ir(p, rota); n = p.evaluate("() => [document.body, ...document.querySelectorAll('#app *')].filter(e => !e.matches('.cas-chave-linha') && /gradient|url/.test(getComputedStyle(e).backgroundImage)).length")
                if n: pintadas.append((rota, n))
            p.evaluate("location.hash = '#/inicio'"); p.wait_for_timeout(400); p.click('[data-acao="lancar"]'); p.wait_for_timeout(400)
            n = p.evaluate("() => [...document.querySelectorAll('#app *')].filter(e => !e.matches('.cas-chave-linha') && /gradient|url/.test(getComputedStyle(e).backgroundImage)).length")
            ok(not pintadas and not n, f'{onde}: nenhuma tela tem fundo pintado ({pintadas}, {n})'); foto(p, f'17-{h}-{"escuro" if escuro else "claro"}'); c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'), args=['--no-sandbox'])
    for parte in PARTES:
        hora('2026-12-23T09:00:00')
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
