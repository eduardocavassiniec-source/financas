# A tela Conferir: o que está diferente entre o app e o banco, do aviso no Início até o que cada
# botão grava na planilha. O script de verdade lê uma Pluggy de mentira (testes/pluggy-falsa.js),
# guarda o extrato cifrado e manda para o app. Bancos, nomes e valores são inventados. Precisa do
# servidor local vazio, no dia 29/12, que é quando o banco é ligado:
#   VAZIO=1 AGORA=2026-12-29T08:00:00 PORTA=8798 node testes/servidor-local.js
# PARTE=inicio,lancar roda só essas partes.
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

PORTA = os.environ.get('PORTA', '8798')
RAIZ = f'http://localhost:{PORTA}'
BASE = f'{RAIZ}/index.html?script={RAIZ}/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada21'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
PARTES = os.environ.get('PARTE', 'inicio,lancar,parcelada,naolancar,entra,vezes,pendencia,transferencia,corrigir,parcelas,certo,sumiu,perguntas,juntei,juntar,inteiro,parou,esperando,doisceis,antigo,geovana,largura,textos').split(',')
CHROME = os.environ.get('CHROME_INTEIRO') or os.environ.get('CHROME', '/usr/bin/google-chrome')
resultados, erros = [], []

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def mandar(caminho, corpo=None):
    req = urllib.request.Request(RAIZ + caminho, data=json.dumps(corpo or {}).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    r = json.loads(urllib.request.urlopen(req).read())
    assert r.get('ok') or caminho == '/exec', r
    return r

def pedir(corpo): return mandar('/exec', dict({'chave': CHAVE, 'quem': 'Eduardo'}, **corpo))
def abas(quem='Eduardo'): return {k: v['linhas'] for k, v in pedir({'quem': quem, 'acao': 'ler', 'grupos': {'conferencia': {}}})['abas'].items()}

CE, KE, RE, CG, KG = 'Conta Eduardo', 'Cartão Eduardo', 'Cofre Eduardo', 'Conta Geovana', 'Cartão Geovana'
BANCO = {'Eduardo': 'Banco Azul', 'Geovana': 'Banco Verde'}
conta_de = {'n': 0}

def cod(prefixo):
    conta_de['n'] += 1
    return prefixo + 'TESTE' + str(conta_de['n']).zfill(3)

# "08/01" é de 2027, e "29/12", de 2026.
def dia(d): return ('2026' if d[3:] in ('11', '12') else '2027') + '-' + d[3:] + '-' + d[:2]

def gasto(nome, valor, data='05/01', **o):
    l = dict(codigo=cod('L'), data=dia(data), tipo='despesa', nome=nome, categoria='Alimentação', valor=valor, conta=CE, destino='', fatura='', deQuem='Casal', situacao='efetivado', parcela='', compra='', recorrencia='', obs='')
    l.update(o)
    if l['conta'] in (KE, KG) and not l['fatura']: l['fatura'] = fatura_de(l['data'], 3 if l['conta'] == KE else 5)
    e = round(l['valor'] * {'Casal': .5, 'Eduardo': 1, 'Geovana': 0}.get(l['deQuem'], 0), 2)
    l.setdefault('parteE', e); l.setdefault('parteG', round(l['valor'] - e, 2))
    if l['tipo'] not in ('despesa', 'receita'): l['parteE'] = l['parteG'] = l['deQuem'] = ''
    return l

def somar_mes(mes, n):
    t = int(mes[:4]) * 12 + int(mes[5:7]) - 1 + n
    return f'{t // 12}-{t % 12 + 1:02d}'
def fatura_de(data, fecha): return data[:7] if int(data[8:]) <= fecha else somar_mes(data[:7], 1)

# Uma compra parcelada no cartão, com uma linha por parcela.
def parcelada(nome, total, n, data, **o):
    compra, cada, ls = cod('C'), round(total / n, 2), []
    for i in range(n):
        d = somar_mes(dia(data)[:7], i) + dia(data)[7:]
        ls.append(gasto(nome, cada, conta=KE, parcela=f'{i + 1}/{n}', compra=compra, fatura=somar_mes(fatura_de(dia(data), 3), i), **o))
        ls[-1]['data'] = d
    return ls

def regra(nome, valor, data, conta=CE, **o):
    r = dict(codigo=cod('R'), nome=nome, tipo='despesa', categoria='Moradia', valor=valor, conta=conta, deQuem='Casal', pctE=50, frequencia='mensal', inicio=dia(data), fim='', valorE='fixo', anterior='', lancadaAte='', automatica='não', obs='')
    r.update(o)
    if r['deQuem'] != 'Casal': r['pctE'] = ''
    return r

def ins(aba, d): return {'aba': aba, 'tipo': 'inserir', 'chave': d.get('codigo') or d['nome'], 'dados': d, 'grupo': 'g'}

def gravar(quem, *ops):
    r = pedir({'quem': quem, 'acao': 'gravar', 'grupos': {}, 'ops': list(ops)})
    assert r['ok'] and not r['conflitos'], r
    return r

def lancar(quem, *ls): return gravar(quem, *[ins('lancamentos', l) for x in ls for l in (x if isinstance(x, list) else [x])])
def lancs(**o): return [l for l in abas()['lancamentos'] if all(l.get(k) == v for k, v in o.items())]
def decisoes(quem='Eduardo'): return [(l, json.loads(l['dados'])) for l in abas(quem).get('conferencia', []) if l['tipo'] == 'decisão']

def semear():
    ops = [dict(aba='configuracoes', tipo='alterar', chave=l['chave'], dados=dict(l, valor='2026-11-01'), fp=l['_fp'], grupo='g') for l in abas()['configuracoes'] if l['chave'] == 'data do ponto de partida']
    ops += [ins('contas', dict(nome=n, tipo=t, dono=d, saldoInicial=s, dataSaldo='2026-11-01', ativa='sim')) for n, t, d, s in ((CE, 'conta corrente', 'Eduardo', 5000), (RE, 'Reserva', 'Eduardo', 1000), ('Poupança Eduardo', 'Reserva', 'Eduardo', 0), (CG, 'conta corrente', 'Geovana', 4000))]
    ops += [ins('cartoes', dict(nome=n, dono=d, limite=8000, fechamento=f, vencimento=10, contaPaga=c, ativo='sim')) for n, d, f, c in ((KE, 'Eduardo', 3, CE), (KG, 'Geovana', 5, CG))]
    gravar('Eduardo', *ops)

# O banco de uma pessoa: na primeira vez, é ligado pelo menu da planilha. Cada movimento é
# (conta ou cartao, dia, valor com o sinal da Pluggy, texto).
def banco(*movs, quem='Eduardo', **o): return mandar('/__teste/banco', dict({'quem': quem, 'nome': BANCO[quem], 'movimentos': [[m[0], dia(m[1]), *m[2:]] for m in movs]}, **o))['alertas']
def manha(d='08/01'): mandar('/__teste/manha', {'agora': dia(d) + 'T09:20:00'})
def em_parcelas(n, total, comprada, vez=1): return {'creditCardMetadata': {'installmentNumber': vez, 'totalInstallments': n, 'totalAmount': total, 'purchaseDate': dia(comprada) + 'T15:00:00.000Z'}}

def celular(nav, pessoa='Eduardo', largura=390, escuro=False, hoje='08/01', altura=844):
    ctx = nav.new_context(viewport={'width': largura, 'height': altura}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time(dia(hoje) + 'T15:00:00Z')
    # O convite dos avisos e as boas-vindas não são deste roteiro.
    ctx.add_init_script("try { localStorage.setItem('financas:avisosDepois', '1'); localStorage.setItem('financas:boasVindas:Geovana', '1'); } catch (e) {}")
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
    p.wait_for_timeout(500)
    return ctx, p

def ir(p, rota): p.evaluate(f"location.hash = '#/{rota}'"); p.wait_for_timeout(400)
def conferir(p): ir(p, 'conferir'); p.wait_for_selector('.conferir'); p.wait_for_timeout(150)
def T(p, sel): return re.sub(r'\s*\n\s*', '\n', p.inner_text(sel)).replace('\xa0', ' ') if p.query_selector(sel) else ''
def recado(p): return T(p, '.recado span')
def foto(p, nome, inteira=False): p.wait_for_timeout(300); p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=inteira)
FOLHA = '.fundo-folha:not(.saindo) .folha'
def folha(p): return T(p, FOLHA)
def fechar(p): p.evaluate("import('./js/app.js').then(a => a.app.fecharFolha())"); p.wait_for_timeout(320)
# Os campos da folha: { rótulo: 'valor | ajuda' }.
def campos(p): return p.evaluate('''s => Object.fromEntries([...document.querySelectorAll(s + ' .campo')].map(c => { const v = c.querySelector('.val'), i = c.querySelector('input'), t = x => x.textContent.replace(/\\u00a0/g, ' ').trim();
  return [t(c.querySelector('.rot')), i ? i.value : [...v.children].filter(e => !/SELECT/.test(e.tagName)).map(t).filter(Boolean).join(' | ')]; }))''', FOLHA)
# O que está na tela: { grupo: ['dia 7 | nome | valor | conta | botão', ...] }.
def grupos(p): return p.evaluate('''() => Object.fromEntries([...document.querySelectorAll('.conferir section.cartao')].map(s => [s.querySelector('h2').textContent,
  [...s.querySelectorAll('.falta')].map(f => f.innerText.replace(/\\u00a0/g, ' ').replace(/^(\\S+)\\s*\\n\\s*(\\d+)/, '$1 $2').split(/\\s*\\n\\s*/).join(' | '))]))''')
def titulo(p): return T(p, '.conferir .resumo')
def tocar(p, texto, botao=''):
    p.evaluate("document.querySelectorAll('.recado').forEach(e => e.remove())")
    p.locator('.conferir .falta', has_text=texto).first.locator(botao and f'button:has-text("{botao}")' or 'xpath=.').click(); p.wait_for_timeout(650 if botao else 350)
def apertar(p, texto):
    p.locator(FOLHA + ' button', has_text=re.compile('^' + re.escape(texto) + '$')).first.click(); p.wait_for_timeout(700)
def escolher(p, campo, valor): p.select_option(f'{FOLHA} [data-folha="{campo}"]', valor); p.wait_for_timeout(120)
def desfazer(p): p.click('.recado-acao'); p.wait_for_timeout(800)
def mostra(x): return json.dumps(x, ensure_ascii=False)

# 1. Sem banco ligado, nada aparece nem carrega. Ligado, o Início avisa e leva para a tela.
def parte_inicio(nav):
    c, p = celular(nav, hoje='29/12'); pedidos = []; p.on('request', lambda r: pedidos.append(r.url))
    ir(p, 'mais'); ok('Conferir' not in T(p, '#app'), 'sem banco ligado, Mais não mostra a conferência')
    ir(p, 'conferir'); t = T(p, '#app'); ok('Nenhum banco ligado ainda' in t, f'e a tela, aberta pelo endereço, diz isso ({t!r})')
    ir(p, 'inicio'); p.wait_for_timeout(1800); ok(not [u for u in pedidos if u.endswith('js/conferir.js')], 'as contas da comparação nem são baixadas'); c.close()
    lancar('Eduardo', gasto('Mercado', 210.3, '10/12', conta=KE))
    a = banco(('conta', '05/01', -136.08, 'CIA DE LUZ E FORCA'), ('cartao', '06/01', 87.4, 'MERCADINHO DA PRACA'))[-1]; ok(a.startswith('Banco ligado'), f'o banco é ligado pelo menu ({a!r})')
    manha(); c, p = celular(nav); p.wait_for_timeout(2200)
    t = T(p, '.avisos'); ok(t == '2 diferenças com o Banco Azul para conferir', f'o Início avisa quantas diferenças há ({t!r})'); foto(p, 'inicio')
    ir(p, 'mais'); t = T(p, '[data-rota="conferir"]'); ok(t == 'Conferir com o banco\nBanco Azul, 2 diferenças', f'Mais mostra a linha com a conta ({t!r})')
    ir(p, 'inicio'); p.click('.avisos .aviso'); p.wait_for_selector('.conferir'); ok(p.evaluate('location.hash') == '#/conferir', 'o aviso leva para a tela Conferir')
    t = titulo(p); ok(t == 'Banco Azul, conferido hoje\n2 diferenças\nO resto bate com o banco', f'no alto, o banco, o dia e quantas ({t!r})')
    g = grupos(p); ok(g == {'Falta no app': ['dia 6 | Mercadinho da Praca | R$ 87,40 | Banco Azul, cartão | Lançar', 'dia 5 | Cia de Luz e Forca | R$ 136,08 | Banco Azul, conta | Lançar']}, f'as duas em Falta no app, a mais nova em cima ({mostra(g)})')
    ok('Nada muda no app sem o seu toque.' in T(p, '.conferir'), 'embaixo, o aviso de que nada muda sem toque'); foto(p, 'conferir', True)
    p.click('[data-acao="voltar"]'); p.wait_for_timeout(400); ok(p.evaluate('location.hash') == '#/inicio', 'a seta volta para o Início')
    p.click('[data-acao="mes"][data-delta="-1"]'); p.wait_for_timeout(300); ok('Banco Azul' not in T(p, '#app'), 'nos outros meses, o Início não fala disso'); c.close()
    c, p = celular(nav, 'Geovana'); p.wait_for_timeout(2000); t = T(p, '#app'); ir(p, 'mais'); ok('Banco Azul' not in t + T(p, '#app') and not abas('Geovana').get('conferencia'), 'a Geovana não vê nada do banco do Eduardo, nem recebe'); c.close()

# 2. Lançar: a folha preenchida, o que falta escolher, o que a planilha recebe e o Desfazer.
def parte_lancar(nav):
    lancar('Eduardo', gasto('Conta de luz', 150.1, '05/12', categoria='Moradia'), gasto('Mercado', 210.3, '10/12', conta=KE), gasto('Padaria', 18.5, '12/12', deQuem='Eduardo', conta=KE))
    banco(('conta', '05/01', -136.08, 'CIA DE LUZ E FORCA'), ('cartao', '06/01', 87.4, 'MERCADINHO DA PRACA')); manha(); c, p = celular(nav); conferir(p)
    tocar(p, 'Cia de Luz'); f = campos(p); t = folha(p); foto(p, 'folha-lancar')
    ok(t.startswith('Cia de Luz e Forca\nNo extrato: CIA DE LUZ E FORCA') and 'Não lançar tira da lista e não avisa de novo.' in t, f'a folha diz o que está no extrato ({t[:80]!r})')
    ok(f['Nome'] == 'Cia de Luz e Forca' and f['Valor'] == 'R$ 136,08' and f['Data'] == '05/01' and f['Conta'] == CE and f['De quem'] == 'Casal | sugestão, dá para mudar', f'com valor, dia e conta do banco ({mostra(f)})')
    if f['Categoria'] == 'Escolha':
        apertar(p, 'Lançar'); ok('Escolha a categoria' in folha(p) and not lancs(nome='Cia de Luz e Forca'), f'sem categoria, não lança e diz o que falta ({T(p, FOLHA + " .erro-texto")!r})')
    p.fill(FOLHA + ' [data-folha="nome"]', 'Conta'); p.wait_for_timeout(200); s = T(p, FOLHA + ' .sugestoes'); ok('Conta de luz' in s and 'Moradia' in s, f'ao digitar o nome, aparecem os já usados ({s!r})')
    p.click(FOLHA + ' [data-acao="sugestao"]'); p.wait_for_timeout(200); f = campos(p); ok(f['Nome'] == 'Conta de luz' and f['Categoria'].startswith('Moradia') and folha(p).startswith('Conta de luz'), f'e o escolhido traz a categoria ({mostra(f)})')
    apertar(p, 'Lançar'); l = lancs(nome='Conta de luz', data='2027-01-05'); ok(len(l) == 1 and (l[0]['valor'], l[0]['conta'], l[0]['categoria'], l[0]['deQuem'], l[0]['parteE'], l[0]['parteG'], l[0]['situacao'], l[0]['criadoPor']) == (136.08, CE, 'Moradia', 'Casal', 68.04, 68.04, 'efetivado', 'Eduardo'), f'a planilha recebe o lançamento inteiro ({l})')
    ok(recado(p) == 'Lançado' and titulo(p).split('\n')[1] == '1 diferença' and not decisoes(), f'a linha sai da lista, sem decisão guardada, porque bate sozinha ({recado(p)!r}, {titulo(p)!r})')
    desfazer(p); ok(titulo(p).split('\n')[1] == '2 diferenças' and not lancs(nome='Conta de luz', data='2027-01-05') and recado(p) == 'Voltou para a lista', f'Desfazer apaga o lançamento, e ela volta ({recado(p)!r})')
    tocar(p, 'Mercadinho'); f = campos(p); ok(f['Cartão'] == KE and f['Categoria'] == 'Alimentação | sugestão, dá para mudar' and 'Fatura' not in f, f'no cartão, a categoria sai do histórico ({mostra(f)})')
    escolher(p, 'deQuem', 'Eduardo'); escolher(p, 'categoria', 'Compras'); f = campos(p); ok(f['De quem'] == 'Eu' and f['Categoria'] == 'Compras', f'o que foi mudado deixa de ser sugestão ({mostra(f)})')
    apertar(p, 'Lançar'); l = lancs(nome='Mercadinho da Praca'); ok(len(l) == 1 and (l[0]['valor'], l[0]['conta'], l[0]['fatura'], l[0]['categoria'], l[0]['deQuem'], l[0]['parteE'], l[0]['parteG']) == (87.4, KE, '2027-02', 'Compras', 'Eduardo', 87.4, 0), f'gravado com o que foi escolhido e a fatura certa ({l})')
    t = titulo(p); ok(t == 'Banco Azul, conferido hoje\n1 diferença\nO resto bate com o banco', f'({t!r})'); c.close()

NENHUMA = 'Banco Azul, conferido hoje\nNenhuma diferença\nO app bate com o banco'
def quantas(p): return titulo(p).split('\n')[1]

# 3. Compra parcelada: entra inteira, com todas as parcelas.
def parte_parcelada(nav):
    lancar('Eduardo', gasto('Mercado', 210.3, '10/12', conta=KE)); banco(('cartao', '05/01', 160, 'LOJA DE ESPORTE 01/04', em_parcelas(4, 640, '05/01'))); manha(); c, p = celular(nav); conferir(p)
    g = grupos(p); ok(g == {'Falta no app': ['dia 5 | Loja de Esporte | R$ 640,00 em 4x | Banco Azul, cartão | Lançar']}, f'a linha mostra o total e as vezes ({mostra(g)})')
    tocar(p, 'Loja de Esporte'); f = campos(p); ok(f['Valor'] == 'R$ 640,00 | 4x de R$ 160,00' and f['Data'] == '05/01', f'a folha também ({mostra(f)})'); foto(p, 'folha-parcelada')
    p.fill(FOLHA + ' [data-folha="nome"]', 'Tênis'); escolher(p, 'categoria', 'Compras'); apertar(p, 'Lançar'); ls = sorted(lancs(nome='Tênis'), key=lambda l: l['parcela'])
    ok([(l['parcela'], l['valor'], l['data'], l['fatura'], l['situacao']) for l in ls] == [(f'{i + 1}/4', 160, f'2027-0{i + 1}-05', f'2027-0{i + 2}', 'efetivado') for i in range(4)] and len({l['compra'] for l in ls}) == 1, f'as quatro parcelas vão para a planilha, cada uma na sua fatura ({[(l["parcela"], l["valor"], l["data"], l["fatura"]) for l in ls]})')
    ok(titulo(p) == NENHUMA and not decisoes(), f'e tudo bate ({titulo(p)!r})'); foto(p, 'nenhuma'); desfazer(p); ok(not lancs(nome='Tênis') and quantas(p) == '1 diferença', 'Desfazer tira as quatro'); c.close()

# 4. Não lançar: sai, não volta nem no dia seguinte, e dá para voltar atrás depois.
def parte_naolancar(nav):
    banco(('conta', '05/01', -30, 'TARIFA BANCARIA'), ('conta', '06/01', -15.9, 'ASSINATURA DE TESTE')); manha(); c, p = celular(nav); conferir(p)
    ok(not p.query_selector('.resolvidos'), 'sem nada resolvido, o atalho não aparece')
    tocar(p, 'Tarifa'); apertar(p, 'Não lançar'); d = decisoes(); ok(quantas(p) == '1 diferença' and recado(p) == 'Não vai para o app' and [x['tipo'] for _, x in d] == ['ignora'] and not lancs(nome='Tarifa Bancaria'), f'a linha sai, e só a decisão é guardada ({recado(p)!r}, {d})')
    desfazer(p); ok(quantas(p) == '2 diferenças' and not decisoes(), 'Desfazer, na hora, põe de volta')
    tocar(p, 'Tarifa'); apertar(p, 'Não lançar'); manha('09/01'); c.clock.set_fixed_time('2027-01-09T15:00:00Z'); p.reload(); p.wait_for_selector('.conferir'); p.wait_for_timeout(900)
    ok(grupos(p) == {'Falta no app': ['dia 6 | Assinatura de Teste | R$ 15,90 | Banco Azul, conta | Lançar']}, f'no dia seguinte ela não volta ({mostra(grupos(p))})')
    p.click('.resolvidos'); p.wait_for_timeout(350); t = folha(p); ok(t == 'O que já foi resolvido\nDesfazer põe de volta na lista, se ainda houver diferença.\ndia\n5\nTarifa Bancaria, R$ 30,00\nnão lançar\nDesfazer', f'a lista do que já foi resolvido ({t!r})'); foto(p, 'resolvidos')
    apertar(p, 'Desfazer'); ok(quantas(p) == '2 diferenças' and recado(p) == 'Desfeito' and not decisoes(), f'e ela volta para a lista ({recado(p)!r}, {quantas(p)!r})'); desfazer(p); ok(quantas(p) == '1 diferença' and len(decisoes()) == 1, 'até o Desfazer tem Desfazer'); c.close()

# 5. Dinheiro que entra: Pix, salário, estorno no cartão e devolução na conta.
def parte_entra(nav):
    lancar('Eduardo', gasto('Mercado do mês', 87.4, '02/01', conta=KE, deQuem='Eduardo'), gasto('Presente', 50, '02/01', categoria='Lazer'))
    banco(('cartao', '02/01', 87.4, 'MERCADINHO DA PRACA'), ('cartao', '06/01', -87.4, 'MERCADINHO DA PRACA'), ('conta', '02/01', -50, 'PIX ENVIADO LOJA DE FLORES'), ('conta', '04/01', 50, 'DEVOLUCAO PIX LOJA DE FLORES'), ('conta', '05/01', 3000, 'FOPAG EMPRESA EXEMPLO'), ('conta', '06/01', 250, 'PIX RECEBIDO JOAO DA SILVA')); manha(); c, p = celular(nav); conferir(p); foto(p, 'entra', True)
    g = grupos(p); ok(g == {'Falta no app': ['dia 6 | Joao da Silva | + R$ 250,00 | Banco Azul, conta | Lançar', 'dia 6 | Mercado do mês | + R$ 87,40 | Banco Azul, cartão | Lançar', 'dia 5 | Salário | + R$ 3.000,00 | Banco Azul, conta | Lançar', 'dia 4 | Presente | + R$ 50,00 | Banco Azul, conta | Lançar']}, f'o que entra leva o sinal de mais, e o estorno o nome da compra ({mostra(g)})')
    tocar(p, 'Joao'); f = campos(p); ok(f['Valor'] == '+ R$ 250,00' and f['Entra em'] == CE and f['De quem'] == 'Eu | sugestão, dá para mudar', f'o Pix que chegou é receita minha ({mostra(f)})'); escolher(p, 'categoria', 'Salário'); apertar(p, 'Lançar'); l = lancs(valor=250); ok(len(l) == 1 and (l[0]['tipo'], l[0]['conta'], l[0]['deQuem'], l[0]['parteE']) == ('receita', CE, 'Eduardo', 250), f'({l})')
    tocar(p, 'Salário'); f = campos(p); ok('Nome' not in f and f['Categoria'] == 'Salário | sugestão, dá para mudar', f'o salário já vem pronto ({mostra(f)})'); apertar(p, 'Lançar'); l = lancs(nome='Salário', valor=3000); ok(len(l) == 1 and l[0]['tipo'] == 'receita' and l[0]['deQuem'] == 'Eduardo', f'({l})')
    tocar(p, 'Mercado do mês'); f = campos(p); ok('Nome' not in f and f['Valor'] == '+ R$ 87,40 | voltou' and f['Cartão'] == KE and f['De quem'].startswith('Eu'), f'o estorno vem com o jeito da compra ({mostra(f)})'); apertar(p, 'Lançar'); l = lancs(nome='Mercado do mês', valor=-87.4); ok(len(l) == 1 and (l[0]['tipo'], l[0]['conta'], l[0]['fatura'], l[0]['obs'], l[0]['parteE'], l[0]['parteG']) == ('despesa', KE, '2027-02', 'estorno', -87.4, 0), f'e entra negativo na fatura ({l})')
    tocar(p, 'Presente'); apertar(p, 'Lançar'); l = lancs(nome='Presente', valor=-50); ok(len(l) == 1 and (l[0]['tipo'], l[0]['conta'], l[0]['parteE'], l[0]['parteG']) == ('despesa', CE, -25, -25) and not lancs(tipo='acerto'), f'a devolução na conta desfaz o gasto dos dois, sem inventar acerto ({l})')
    ok(titulo(p) == NENHUMA and not decisoes(), f'e tudo bate sozinho ({titulo(p)!r}, {decisoes()})'); c.close()

# 6. A mesma compra várias vezes no dia: junta ou uma por uma.
def parte_vezes(nav):
    banco(*[('conta', '06/01', -4.5, 'FICHA DA MAQUINA')] * 3); manha(); c, p = celular(nav); conferir(p)
    g = grupos(p); ok(g == {'Falta no app': ['dia 6 | Ficha da Maquina, 3 vezes | R$ 13,50 | Banco Azul, conta | Lançar']}, f'três iguais viram uma linha só ({mostra(g)})')
    tocar(p, 'Ficha'); f, t = campos(p), folha(p); ok(f['Valor'] == 'R$ 13,50 | os 3 somados' and 'No extrato: FICHA DA MAQUINA, 3 vezes: R$ 4,50 + R$ 4,50 + R$ 4,50' in t, f'({mostra(f)}, {t[:90]!r})'); foto(p, 'folha-vezes')
    escolher(p, 'categoria', 'Transporte'); apertar(p, 'Lançar'); d = decisoes(); ok(len(lancs(valor=13.5)) == 1 and [x['tipo'] for _, x in d] == ['junta'] and titulo(p) == NENHUMA, f'Lançar faz um lançamento com a soma, ligado aos três ({d}, {titulo(p)!r})')
    desfazer(p); ok(not lancs(valor=13.5) and not decisoes() and quantas(p) == '1 diferença', 'Desfazer tira os dois')
    tocar(p, 'Ficha'); apertar(p, 'Lançar um por um'); ok('Escolha a categoria' in folha(p) and not lancs(valor=4.5), 'um por um também pede a categoria'); escolher(p, 'categoria', 'Transporte'); apertar(p, 'Lançar um por um')
    ok(len(lancs(valor=4.5, categoria='Transporte')) == 3 and not decisoes() and titulo(p) == NENHUMA and recado(p) == '3 lançamentos feitos', f'e faz três ({recado(p)!r}, {titulo(p)!r})'); desfazer(p); ok(not lancs(valor=4.5), 'Desfazer tira os três'); c.close()

# 7. A conta do mês que ainda espera o Paguei.
def parte_pendencia(nav):
    r = regra('Internet', 120, '05/01'); gravar('Eduardo', ins('recorrencias', r)); banco(('conta', '06/01', -119.9, 'FIBRA RAPIDA TELECOM')); manha(); c, p = celular(nav); conferir(p)
    g = grupos(p); ok(g == {'Falta no app': ['dia 6 | Internet | R$ 119,90 | Banco Azul, conta | Paguei']}, f'a linha já é a conta do mês ({mostra(g)})')
    tocar(p, 'Internet'); f = campos(p); ok(f == {'Valor': 'R$ 119,90 | previsto R$ 120,00', 'Data': '06/01 | vence 05/01', 'Conta': CE}, f'a folha mostra o previsto e o que saiu ({mostra(f)})'); foto(p, 'folha-paguei')
    apertar(p, 'Paguei'); l = lancs(recorrencia=r['codigo']); ok(len(l) == 1 and (l[0]['valor'], l[0]['data'], l[0]['situacao'], l[0]['nome']) == (119.9, '2027-01-06', 'efetivado', 'Internet') and titulo(p) == NENHUMA and recado(p) == 'Confirmado', f'Paguei confirma o mês, com o valor e o dia do banco ({l}, {recado(p)!r})')
    desfazer(p); ok(not lancs(recorrencia=r['codigo'], situacao='efetivado') and quantas(p) == '1 diferença', f'Desfazer volta a esperar ({lancs(recorrencia=r["codigo"])})')
    tocar(p, 'Internet'); apertar(p, 'Não é essa conta'); f = campos(p); ok(f.get('Nome') == 'Fibra Rapida Telecom' and 'Não lançar' in folha(p), f'não sendo ela, vira um lançamento à parte ({mostra(f)})'); escolher(p, 'categoria', 'Moradia'); apertar(p, 'Lançar'); ok(len(lancs(nome='Fibra Rapida Telecom', recorrencia='')) == 1 and not lancs(recorrencia=r['codigo'], situacao='efetivado'), 'e a do mês continua esperando'); c.close()

# 8. Dinheiro que muda de lugar: guardar, pagar a fatura e o acerto dos dois.
def parte_transferencia(nav):
    lancar('Eduardo', gasto('Mercado', 210.3, '10/12', conta=KE)); banco(('conta', '05/01', -400, 'PIX ENVIADO COFRE EDUARDO'), ('conta', '07/01', -210.3, 'PAGAMENTO DE FATURA CARTAO'), ('conta', '06/01', 300, 'PIX RECEBIDO GEOVANA EXEMPLO')); manha(); c, p = celular(nav); conferir(p); g = grupos(p)
    ok(g == {'Falta no app': ['dia 7 | Pagamento da fatura | R$ 210,30 | Banco Azul, conta | Lançar', 'dia 6 | Acerto (Pix) | + R$ 300,00 | Banco Azul, conta | Lançar', 'dia 5 | Transferência | R$ 400,00 | Banco Azul, conta | Lançar']}, f'cada um já com o que é ({mostra(g)})')
    tocar(p, 'Pagamento da fatura'); f = campos(p); ok(f == {'Valor': 'R$ 210,30', 'Data': '07/01', 'Sai da conta': CE, 'Fatura': f'{KE}, jan/2027 | sugestão, dá para mudar'} and 'Mudar mais coisas' not in folha(p), f'o pagamento vai para a fatura que vence ({mostra(f)})'); foto(p, 'folha-fatura')
    escolher(p, 'fatura', KE + '|2027-02'); ok(campos(p)['Fatura'] == f'{KE}, fev/2027', 'dá para trocar a fatura'); escolher(p, 'fatura', KE + '|2027-01'); apertar(p, 'Lançar'); l = lancs(tipo='pagamento de fatura'); ok(len(l) == 1 and (l[0]['valor'], l[0]['conta'], l[0]['destino'], l[0]['fatura'], l[0]['data']) == (210.3, CE, KE, '2027-01', '2027-01-07'), f'({l})')
    tocar(p, 'Acerto'); f = campos(p); ok(f == {'Valor': '+ R$ 300,00', 'Data': '06/01', 'Sai de': CG, 'Entra em': CE}, f'o Pix da Geovana é um acerto ({mostra(f)})'); foto(p, 'folha-acerto'); apertar(p, 'Lançar'); l = lancs(tipo='acerto'); ok(len(l) == 1 and (l[0]['valor'], l[0]['conta'], l[0]['destino']) == (300, CG, CE), f'({l})')
    tocar(p, 'Transferência'); f = campos(p); ok(f == {'Valor': 'R$ 400,00', 'Data': '05/01', 'De': CE, 'Para': RE + ' | sugestão, dá para mudar'}, f'o que foi para o cofre é transferência ({mostra(f)})'); apertar(p, 'Lançar'); l = lancs(tipo='transferência'); ok(len(l) == 1 and (l[0]['valor'], l[0]['conta'], l[0]['destino']) == (400, CE, RE), f'({l})')
    ok(titulo(p) == NENHUMA and not decisoes(), f'e tudo bate sozinho ({titulo(p)!r})'); c.close()

# 9. Está diferente: a folha mostra como está e como vai ficar, e só o toque muda.
def parte_corrigir(nav):
    lancar('Eduardo', gasto('Cinema', 62.9, '30/12', categoria='Lazer'), gasto('Farmácia', 89.9, '05/01', categoria='Saúde', parteE=62.93, parteG=26.97), gasto('Mercado', 120, '06/01', conta=KE), gasto('Padaria', 33.3, '03/01', conta=KE), gasto('Uber', 18, '06/01', conta=KE))
    banco(('conta', '05/01', -62.9, 'CINEMA EXEMPLO'), ('conta', '05/01', -98.9, 'FARMACIA EXEMPLO'), ('conta', '06/01', -120, 'MERCADO EXEMPLO'), ('cartao', '03/01', 33.3, 'PADARIA EXEMPLO', {'creditCardMetadata': {'billId': 'fev'}}), ('cartao', '06/01', 18, 'UBER TRIP'), faturas=[['fev', '2027-02-10']]); manha(); c, p = celular(nav); conferir(p); foto(p, 'diferentes', True)
    g = grupos(p); ok(g == {'Está diferente': ['dia 6 | Mercado, R$ 120,00 | App: cartão | Banco: conta | Corrigir', 'dia 5 | Cinema, R$ 62,90 | App: 30/12 | Banco: 05/01 | Corrigir', 'dia 5 | Farmácia | App: R$ 89,90 | Banco: R$ 98,90 | Corrigir', 'dia 3 | Padaria, R$ 33,30 | App: fatura de jan/2027 | Banco: fatura de fev/2027 | Corrigir']}, f'cada linha mostra só o que muda ({mostra(g)})')
    tocar(p, 'Cinema'); f = campos(p); t = folha(p); ok(f == {'Data no app': '30/12/2026', 'Vai ficar': '05/01/2027'} and t.startswith('Cinema\nNo extrato: CINEMA EXEMPLO, R$ 62,90'), f'({mostra(f)}, {t[:70]!r})'); foto(p, 'folha-corrigir'); apertar(p, 'Corrigir'); l = lancs(nome='Cinema'); ok(len(l) == 1 and l[0]['data'] == '2027-01-05' and recado(p) == 'Corrigido' and quantas(p) == '3 diferenças', f'a data muda ({l}, {recado(p)!r})')
    desfazer(p); ok(lancs(nome='Cinema')[0]['data'] == '2026-12-30' and quantas(p) == '4 diferenças', 'Desfazer volta a data de antes')
    tocar(p, 'Farmácia'); f = campos(p); ok(f == {'Valor no app': 'R$ 89,90', 'Vai ficar': 'R$ 98,90 | com a mesma divisão'}, f'({mostra(f)})'); apertar(p, 'Corrigir'); l = lancs(nome='Farmácia'); ok(len(l) == 1 and (l[0]['valor'], l[0]['parteE'], l[0]['parteG'], l[0]['deQuem']) == (98.9, 69.23, 29.67, 'Casal'), f'o valor muda e a divisão de 70/30 continua ({l})')
    tocar(p, 'Mercado'); f = campos(p); ok(f == {'Conta no app': KE, 'Vai ficar': CE}, f'({mostra(f)})'); apertar(p, 'Corrigir'); l = lancs(nome='Mercado'); ok(len(l) == 1 and (l[0]['conta'], l[0]['fatura'], l[0]['valor']) == (CE, '', 120), f'passa do cartão para a conta, sem fatura ({l})')
    tocar(p, 'Padaria'); f = campos(p); ok(f == {'Fatura no app': 'jan/2027', 'Vai ficar': 'fev/2027'}, f'({mostra(f)})'); apertar(p, 'Corrigir'); l = lancs(nome='Padaria'); ok(len(l) == 1 and (l[0]['fatura'], l[0]['data']) == ('2027-02', '2027-01-03'), f'a compra do dia do fechamento vai para a fatura do banco ({l})')
    ok(grupos(p) == {'Está diferente': ['dia 5 | Cinema, R$ 62,90 | App: 30/12 | Banco: 05/01 | Corrigir']}, f'só sobra a que foi desfeita ({mostra(grupos(p))})')
    tocar(p, 'Cinema'); apertar(p, 'Abrir o lançamento'); ok('Cinema' in folha(p) and 'Editar' in folha(p), f'dá para abrir o lançamento ({folha(p)[:60]!r})'); fechar(p); c.close()

# 10. Parcelas: o número delas é outro, ou a compra foi lançada em pedaços e falta um.
def parte_parcelas(nav):
    lancar('Eduardo', parcelada('Sofá', 1200, 10, '05/01', categoria='Compras'), parcelada('Livros', 150, 3, '06/01', categoria='Compras'), parcelada('Panela', 90, 3, '06/01', categoria='Moradia'))
    banco(('cartao', '05/01', 100, 'LOJA DE MOVEIS 01/12', em_parcelas(12, 1200, '05/01')), ('cartao', '06/01', 100, 'LOJA VIRTUAL 01/03', em_parcelas(3, 300, '06/01'))); manha(); c, p = celular(nav); conferir(p); foto(p, 'parcelas', True)
    g = grupos(p); ok(g == {'Está diferente': ['dia 6 | Loja Virtual, 3x: faltam R$ 60,00 | App: R$ 240,00, em 2 lançamentos | Banco: R$ 300,00 | Corrigir', 'dia 5 | Sofá, R$ 1.200,00 | App: 10x | Banco: 12x | Corrigir']}, f'({mostra(g)})')
    tocar(p, 'Sofá'); f = campos(p); ok(f == {'Parcelas no app': '10x', 'Vai ficar': '12x | R$ 100,00 cada'}, f'({mostra(f)})'); foto(p, 'folha-vezes-outras'); apertar(p, 'Corrigir'); ls = sorted(lancs(nome='Sofá'), key=lambda l: int(l['parcela'].split('/')[0])); ok(len(ls) == 12 and all(l['valor'] == 100 and l['categoria'] == 'Compras' for l in ls) and ls[0]['fatura'] == '2027-02' and ls[-1]['fatura'] == '2028-01' and len({l['compra'] for l in ls}) == 1, f'a compra passa a ter 12 parcelas ({[(l["parcela"], l["valor"], l["fatura"]) for l in ls]})')
    desfazer(p); ok(sorted(l['valor'] for l in lancs(nome='Sofá')) == [120] * 10, 'Desfazer volta às 10')
    tocar(p, 'Loja Virtual'); f, t = campos(p), folha(p); ok(f['Valor'] == 'R$ 60,00 | 3x de R$ 20,00' and f['Cartão'] == KE and 'App: R$ 240,00, em 2 lançamentos. Banco: R$ 300,00.' in t, f'o que falta já vem preenchido ({mostra(f)}, {t[:130]!r})'); foto(p, 'folha-falta')
    p.fill(FOLHA + ' [data-folha="nome"]', 'Copos'); 
    if f['Categoria'] == 'Escolha': escolher(p, 'categoria', 'Moradia')
    apertar(p, 'Lançar o que falta'); ls = lancs(nome='Copos'); ok(sorted((l['parcela'], l['valor']) for l in ls) == [('1/3', 20), ('2/3', 20), ('3/3', 20)], f'({[(l["parcela"], l["valor"]) for l in ls]})')
    g = grupos(p); ok(list(g) == ['Está diferente'] and len(g['Está diferente']) == 1 and 'Sofá' in g['Está diferente'][0], f'e a compra fica inteira ({mostra(g)})'); c.close()

# 11. Está certo assim: sai da lista e não volta no dia seguinte.
def parte_certo(nav):
    lancar('Eduardo', gasto('Farmácia', 89.9, '03/01', categoria='Saúde'), gasto('Feira', 41, '02/01')); banco(('conta', '03/01', -98.9, 'FARMACIA EXEMPLO')); manha(); c, p = celular(nav); conferir(p)
    ok(list(grupos(p)) == ['Está diferente', 'Não achei no banco'], f'({mostra(grupos(p))})')
    tocar(p, 'Farmácia'); ok('Está certo assim tira da lista e não avisa de novo.' in folha(p), 'a folha explica'); apertar(p, 'Está certo assim'); ok(recado(p) == 'Fica como está' and lancs(nome='Farmácia')[0]['valor'] == 89.9, f'o lançamento não muda ({recado(p)!r})')
    tocar(p, 'Feira'); apertar(p, 'Está certo assim'); d = [x for _, x in decisoes()]; ok(titulo(p) == NENHUMA and sorted(x['tipo'] for x in d) == ['certo', 'junta'], f'({titulo(p)!r}, {d})')
    manha('09/01'); c.clock.set_fixed_time('2027-01-09T15:00:00Z'); p.reload(); p.wait_for_selector('.conferir'); p.wait_for_timeout(900); ok(titulo(p) == NENHUMA, f'no dia seguinte, nada volta ({titulo(p)!r})')
    p.click('.resolvidos'); p.wait_for_timeout(350); t = folha(p); ok('Farmácia, R$ 89,90\né a mesma compra' in t and 'Feira, R$ 41,00\nestá certo assim' in t, f'as duas estão entre as resolvidas ({t!r})'); foto(p, 'resolvidos-2'); fechar(p); c.close()

# 12. Não achei no banco: editar, apagar, o que foi lançado em dobro e o que ainda é cedo.
def parte_sumiu(nav):
    lancar('Eduardo', gasto('Feira', 41, '02/01'), gasto('Uber', 23, '03/01', categoria='Transporte'), gasto('Uber', 23, '03/01', categoria='Transporte'), gasto('Açougue', 70, '07/01'), parcelada('Geladeira', 900, 9, '01/01', categoria='Compras'))
    banco(('conta', '03/01', -23, 'UBER TRIP'), ('conta', '02/01', -70, 'QUITANDA EXEMPLO')); manha(); c, p = celular(nav); conferir(p); foto(p, 'sumiu', True)
    g = grupos(p); ok(g.get('Não achei no banco') == ['dia 3 | Uber | R$ 23,00 | Banco Azul, conta | no app há 2 iguais | Ver', 'dia 2 | Feira | R$ 41,00 | Banco Azul, conta | Ver', 'dia 1 | Geladeira | R$ 900,00 em 9x | Banco Azul, cartão | Ver'], f'o de ontem ainda espera, o lançado em dobro diz que há dois ({mostra(g)})')
    tocar(p, 'Uber'); t = folha(p); ok('No app há dois iguais, e o banco mostra um só. Este pode ter sido lançado em dobro.' in t, f'({t!r})'); foto(p, 'folha-dobro'); apertar(p, 'Apagar'); t = folha(p); ok('Apagar este lançamento?' in t, f'apagar pergunta antes ({t!r})'); p.click(FOLHA + ' .botao.perigo'); p.wait_for_timeout(800); ok(len(lancs(nome='Uber')) == 1 and 'Uber' not in mostra(grupos(p)), f'e sai um só ({mostra(grupos(p))})')
    tocar(p, 'Geladeira'); t = folha(p); ok('Editar a compra inteira' in t and 'Apagar a compra inteira' in t and 'O banco já mostrou os movimentos até 08/01' in t, f'a parcelada é tratada inteira ({t!r})'); apertar(p, 'Apagar a compra inteira'); ok('com 9 parcelas' in folha(p), f'({folha(p)!r})'); fechar(p)
    tocar(p, 'Feira'); foto(p, 'folha-sumiu'); apertar(p, 'Editar'); ok(p.evaluate('location.hash').startswith('#/editar/') and p.input_value('[data-campo="nome"]') == 'Feira', 'Editar abre o lançamento'); p.fill('[data-campo="valor"]', '7000'); p.click('.rodape-fixo .botao'); p.wait_for_timeout(1200)
    ok(p.evaluate('location.hash') == '#/conferir' and 'Feira' not in mostra(grupos(p)), f'e, salvo, volta para a lista, onde já bate ({p.evaluate("location.hash")}, {mostra(grupos(p))})'); c.close()

# 13. É a mesma compra? Sim junta, Não separa e tenta outra combinação.
def parte_perguntas(nav):
    lancar('Eduardo', gasto('Presente', 30, '04/01', categoria='Lazer'), gasto('Papelaria', 20, '04/01'), gasto('Doce', 20, '04/01'), gasto('Remédio', 98.9, '05/01', categoria='Saúde')); banco(('conta', '04/01', -50, 'LOJINHA CENTRAL'), ('conta', '05/01', -89.9, 'DROGARIA EXEMPLO')); manha(); c, p = celular(nav); conferir(p); foto(p, 'perguntas', True)
    g = grupos(p); ok(g.get('É a mesma compra?') == ['dia 5 | App: Remédio, R$ 98,90 | Banco: Drogaria Exemplo, R$ 89,90 | Sim | Não', 'dia 4 | App: Presente R$ 30,00 + Papelaria R$ 20,00 | Banco: Lojinha Central, R$ 50,00 | Sim | Não'] and quantas(p) == '3 diferenças', f'({mostra(g)}, {quantas(p)!r})')
    tocar(p, 'Remédio', 'Sim'); f = campos(p); ok(f == {'Valor no app': 'R$ 98,90', 'Vai ficar': 'R$ 89,90 | com a mesma divisão'} and [x['tipo'] for _, x in decisoes()] == ['junta'], f'Sim junta e já mostra o que falta acertar ({mostra(f)})'); foto(p, 'pergunta-corrigir'); apertar(p, 'Corrigir'); ok(lancs(nome='Remédio')[0]['valor'] == 89.9 and 'Remédio' not in mostra(grupos(p)), f'({mostra(grupos(p))})')
    tocar(p, 'Papelaria', 'Não'); g = grupos(p); ok(g.get('É a mesma compra?', [''])[0].startswith('dia 4 | App: Presente R$ 30,00 + Doce R$ 20,00') and recado(p) == 'Então são duas', f'Não tenta a outra soma possível ({mostra(g)}, {recado(p)!r})')
    tocar(p, 'Doce', 'Sim'); g = grupos(p); ok('É a mesma compra?' not in g and list(g) == ['Não achei no banco'] and 'Papelaria' in g['Não achei no banco'][0], f'Sim fecha a soma, e a papelaria fica sem par ({mostra(g)})'); c.close()

# 14. O que foi somado sozinho: aparece em Juntei, fora da conta, e dá para desfazer.
def parte_juntei(nav):
    lancar('Eduardo', gasto('Cinema', 40, '05/01', categoria='Lazer', conta=KE), gasto('Pipoca', 22, '05/01', categoria='Lazer', conta=KE), gasto('Almoço', 55, '04/01')); banco(('cartao', '05/01', 62, 'CENTRO DE LAZER'), ('conta', '04/01', -30, 'BAR EXEMPLO'), ('conta', '04/01', -25, 'CAFE EXEMPLO')); manha(); c, p = celular(nav); conferir(p); foto(p, 'juntei', True)
    g = grupos(p); ok(titulo(p) == NENHUMA and g == {'Juntei': ['dia 5 | App: Cinema R$ 40,00 + Pipoca R$ 22,00 | Banco: Centro de Lazer, R$ 62,00 | Desfazer', 'dia 4 | App: Almoço, R$ 55,00 | Banco: Bar Exemplo R$ 30,00 + Cafe Exemplo R$ 25,00 | Desfazer']}, f'as duas somas batem, uma para cada lado ({titulo(p)!r}, {mostra(g)})')
    tocar(p, 'Cinema', 'Desfazer'); g = grupos(p); ok(quantas(p) == '3 diferenças' and g['Falta no app'] == ['dia 5 | Centro de Lazer | R$ 62,00 | Banco Azul, cartão | Lançar'] and len(g['Não achei no banco']) == 2 and len(g['Juntei']) == 1 and recado(p) == 'Separei', f'separadas, a do banco falta no app, e as do app ficam sem par ({mostra(g)}, {recado(p)!r})')
    p.wait_for_timeout(300); p.click('.resolvidos'); p.wait_for_timeout(350); ok('não é a mesma compra' in folha(p), f'({folha(p)!r})'); apertar(p, 'Desfazer'); ok(titulo(p) == NENHUMA and len(grupos(p)['Juntei']) == 2, f'e dá para juntar de novo ({mostra(grupos(p))})'); c.close()

# 15. Juntar à mão: escolher do outro lado, com a soma à vista.
def parte_juntar(nav):
    lancar('Eduardo', gasto('Carne', 80, '02/01'), gasto('Carvão', 25, '03/01'), gasto('Gelo', 10, '30/12')); banco(('conta', '06/01', -120, 'EMPORIO EXEMPLO'), ('conta', '07/01', -9, 'BANCA EXEMPLO')); manha(); c, p = celular(nav); conferir(p)
    tocar(p, 'Emporio'); apertar(p, 'Já está no app'); t = folha(p); ok(t.startswith('Qual é a mesma compra?\nNo banco: Emporio Exemplo, R$ 120,00, 06/01') and 'Pode escolher mais de um.' in t and p.is_disabled(FOLHA + ' [data-acao="juntar"]'), f'({t!r})'); foto(p, 'folha-juntar')
    for nome, texto in (('Carne', 'Faltam R$ 40,00 para fechar com R$ 120,00.'), ('Carvão', 'Faltam R$ 15,00 para fechar com R$ 120,00.'), ('Gelo', 'Faltam R$ 5,00 para fechar com R$ 120,00.')):
        p.locator(FOLHA + ' .opcao', has_text=nome).click(); p.wait_for_timeout(100); ok(texto in folha(p), f'{nome}: {texto} ({T(p, FOLHA + " [data-folha=soma]")!r})')
    foto(p, 'folha-juntar-3'); apertar(p, 'Juntar'); t = folha(p); ok([x['tipo'] for _, x in decisoes()] == ['junta'] and 'R$ 115,00, em 3 lançamentos' in t, f'juntou os três e mostra o que falta ({t!r})'); foto(p, 'folha-juntar-falta'); apertar(p, 'Está certo assim'); g = grupos(p); ok(list(g) == ['Falta no app'] and 'Banca' in g['Falta no app'][0], f'({mostra(g)})'); c.close()

# 16. O lançamento inteiro, para mudar o que a folha não mostra.
def parte_inteiro(nav):
    banco(('conta', '05/01', -200, 'OFICINA EXEMPLO'), ('conta', '06/01', -90, 'LOJA EXEMPLO')); manha(); c, p = celular(nav); conferir(p); tocar(p, 'Oficina'); escolher(p, 'categoria', 'Transporte'); p.fill(FOLHA + ' [data-folha="nome"]', 'Conserto'); apertar(p, 'Mudar mais coisas')
    ok(p.evaluate('location.hash') == '#/lancar' and p.input_value('[data-campo="nome"]') == 'Conserto' and '200,00' in p.input_value('[data-campo="valor"]'), f'abre o Lançar com o que já estava na folha ({p.evaluate("location.hash")})'); foto(p, 'inteiro', True)
    p.fill('[data-campo="valor"]', '18000'); p.fill('[data-campo="obs"]', 'o resto foi gorjeta'); p.click('.rodape-fixo .botao'); p.wait_for_timeout(1200); l = lancs(nome='Conserto'); d = [x for _, x in decisoes()]
    ok(len(l) == 1 and (l[0]['valor'], l[0]['categoria'], l[0]['obs'], l[0]['data']) == (180, 'Transporte', 'o resto foi gorjeta', '2027-01-05'), f'({l})'); ok(p.evaluate('location.hash') == '#/conferir' and list(grupos(p)) == ['Falta no app'] and 'Loja Exemplo' in grupos(p)['Falta no app'][0] and [(x['tipo'], x['aceita'], x['dif']) for x in d] == [('junta', True, 2000)], f'volta para a lista, e o valor diferente não vira outra diferença ({mostra(grupos(p))}, {d})')
    tocar(p, 'Loja Exemplo'); apertar(p, 'Mudar mais coisas'); p.go_back(); p.wait_for_timeout(500); ok(p.evaluate('location.hash') == '#/conferir' and quantas(p) == '1 diferença' and not lancs(nome='Loja Exemplo'), 'desistir no meio não lança nada'); c.close()

# 17. A conferência parou: diz por quê e o que fazer, no Início, em Mais e na tela.
def parte_parou(nav):
    banco(('conta', '05/01', -30, 'PADARIA EXEMPLO')); manha(); c, p = celular(nav); p.wait_for_timeout(1500)
    def ver(oque, no_inicio, em_mais, na_tela):
        ir(p, 'inicio'); p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1500); a = T(p, '.avisos'); ir(p, 'mais'); m = T(p, '[data-rota="conferir"]'); conferir(p); t = T(p, '.conferir .faixa-alerta')
        ok(no_inicio in a and em_mais in m and na_tela in t and ('conferido até' in titulo(p)) == ('parou' in no_inicio and 'não sabe' not in oque), f'{oque} ({a!r}, {m!r}, {t!r}, {titulo(p)!r})'); foto(p, 'parou-' + re.sub(r'\W+', '-', oque)[:22], True); ir(p, 'inicio')
    banco(item={'status': 'LOGIN_ERROR'}); manha('09/01'); c.clock.set_fixed_time('2027-01-09T15:00:00Z'); ver('o banco pediu autorização', 'A conferência com o Banco Azul parou em 08/01', 'Banco Azul, parou em 08/01', 'A conferência parou em 08/01. O Banco Azul pediu a autorização de novo. Renove a conexão em meu.pluggy.ai.')
    ok('1 diferença com o Banco Azul para conferir' in T(p, '.avisos'), 'as diferenças de antes continuam lá')
    banco(item={'status': 'UPDATED'}, vencida=True); manha('10/01'); c.clock.set_fixed_time('2027-01-10T15:00:00Z'); ver('a chave venceu', 'parou em 08/01', 'parou em 08/01', 'O Client Secret venceu. Gere outro em meu.pluggy.ai, em Acesso à API, e ligue o banco de novo pelo menu da planilha.')
    conferir(p); h = p.get_attribute('.conferir .faixa-alerta a', 'href'); ok(h == 'https://meu.pluggy.ai' and p.get_attribute('.conferir .faixa-alerta a', 'rel') == 'noopener', f'o endereço abre por fora do app ({h})')
    banco(vencida=False, item={'consentExpiresAt': '2027-01-18T12:00:00.000Z'}); manha('11/01'); c.clock.set_fixed_time('2027-01-11T15:00:00Z'); ver('a autorização vai vencer', 'A autorização do Banco Azul vence em 18/01', 'Banco Azul, 1 diferença', 'A autorização do Banco Azul vence em 18/01. Renove em meu.pluggy.ai para a conferência não parar.')
    banco(item={'consentExpiresAt': '2027-12-01T12:00:00.000Z'}); mandar('/__teste/manha', {'agora': '2027-01-15T09:20:00', 'parado': True}); c.clock.set_fixed_time('2027-01-15T15:00:00Z'); ver('o banco não manda nada', 'parou em 11/01', 'parou em 11/01', 'O Banco Azul não mandou mais nada depois desse dia.')
    manha('16/01'); c.clock.set_fixed_time('2027-01-16T15:00:00Z'); p.reload(); p.wait_for_timeout(1500); ok('parou' not in T(p, '#app'), 'voltou a ler: o aviso some'); c.clock.set_fixed_time('2027-01-20T15:00:00Z'); ver('a planilha não lê', 'parou em 16/01', 'parou em 16/01', 'A planilha não leu mais o banco depois desse dia.');
    # A aba do extrato foi apagada: com uma conta só, ele se acha sozinho; com duas, pede para ligar de novo.
    banco(semAba=True); manha('21/01'); c.clock.set_fixed_time('2027-01-21T15:00:00Z'); ir(p, 'inicio'); p.reload(); p.wait_for_timeout(1500); conferir(p); ok('parou' not in T(p, '#app') and 'Padaria Exemplo' in T(p, '.conferir'), f'a aba apagada voltou sozinha ({titulo(p)!r})')
    gravar('Eduardo', ins('contas', dict(nome='Outra conta', tipo='conta corrente', dono='Eduardo', saldoInicial=0, dataSaldo='2026-11-01', ativa='sim')), ins('cartoes', dict(nome='Outro cartão', dono='Eduardo', limite=1, fechamento=3, vencimento=10, contaPaga=CE, ativo='sim')))
    banco(semAba=True); manha('22/01'); c.clock.set_fixed_time('2027-01-22T15:00:00Z'); ver('não sabe mais qual é a conta', 'parou em 22/01', 'parou em 22/01', 'Não achei no app a conta do Banco Azul. Ligue o banco de novo pelo menu da planilha.')
    conferir(p); ok(titulo(p) == 'Banco Azul', f'e não diz que está tudo certo ({titulo(p)!r})'); c.close()

# 18. O aviso do celular abre a tela antes de a leitura do dia chegar.
def parte_esperando(nav):
    banco(); manha('07/01'); c, p = celular(nav, hoje='07/01'); conferir(p); ok(quantas(p) == 'Nenhuma diferença', f'ontem estava tudo certo ({titulo(p)!r})')
    ir(p, 'inicio'); banco(('conta', '07/01', -30, 'PADARIA EXEMPLO')); manha('08/01'); c.clock.set_fixed_time('2027-01-08T15:00:00Z'); mandar('/__teste/atraso', {'ms': 2500}); p.reload(); p.wait_for_selector('.divida')
    p.evaluate("endereco => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'abrir', endereco } }))", RAIZ + '/#/conferir'); p.wait_for_timeout(700); t = T(p, '#app')
    ok('Nenhuma' not in t and p.query_selector('.girador') and p.evaluate('location.hash') == '#/conferir', f'enquanto a leitura não chega, espera em vez de dizer que não há nada ({t!r})'); foto(p, 'esperando'); p.wait_for_selector('.conferir .falta'); ok(quantas(p) == '1 diferença' and 'conferido hoje' in titulo(p), f'e a diferença nova aparece ({titulo(p)!r})')
    # Antes das 9h a planilha não tem nada novo: a espera acaba com o que já havia, e sem internet também.
    ir(p, 'inicio'); lancar('Eduardo', gasto('Padaria', 30, '07/01')); manha('09/01'); mandar('/__teste/atraso', {'ms': 50}); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(900); conferir(p); ok(quantas(p) == 'Nenhuma diferença', f'({titulo(p)!r})'); ir(p, 'inicio')
    c.clock.set_fixed_time('2027-01-10T10:00:00Z'); mandar('/__teste/atraso', {'ms': 1500}); p.reload(); p.wait_for_selector('.divida'); ir(p, 'conferir'); espera = p.query_selector('.girador.verde') is not None; p.wait_for_timeout(2200); ok(espera and titulo(p) == 'Banco Azul, conferido ontem\nNenhuma diferença\nO app bate com o banco', f'sem nada novo, a espera acaba ({espera}, {titulo(p)!r})')
    mandar('/__teste/atraso', {'ms': 50}); ir(p, 'inicio'); p.route('**/exec', lambda r: (p.wait_for_timeout(700), r.abort('internetdisconnected'))[1]); p.evaluate("import('./js/dados.js').then(d => { d.sincronizar(); })"); ir(p, 'conferir'); p.wait_for_timeout(1500); ok(titulo(p) == 'Banco Azul, conferido ontem\nNenhuma diferença\nO app bate com o banco' and 'Sem conexão' in T(p, '#app'), f'nem fica esperando quando a internet cai ({T(p, "#app")!r})'); p.unroute('**/exec')
    banco(('conta', '09/01', -30, 'PADARIA EXEMPLO')); manha('10/01'); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_selector('.conferir .falta')
    c.set_offline(True); c.clock.set_fixed_time('2027-01-11T15:00:00Z'); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(900); p.evaluate("import('./js/app.js').then(a => a.app.render(true))"); p.wait_for_timeout(300); t = T(p, '#app'); ok('Banco Azul, conferido ontem' in t and 'Sem conexão com a planilha' in t and '1 diferença' in t, f'sem internet, mostra o que já tem e de quando é ({t!r})'); c.close()

# 19. O outro celular resolveu com a folha aberta, e o que é decidido sem internet.
def parte_doisceis(nav):
    banco(('conta', '05/01', -30, 'PADARIA EXEMPLO'), ('conta', '06/01', -45, 'LIVRARIA EXEMPLO')); manha(); c, p = celular(nav); conferir(p); tocar(p, 'Padaria'); escolher(p, 'categoria', 'Alimentação'); lancar('Geovana', gasto('Pão', 30, '05/01')); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(900)
    ok('Padaria' in folha(p), 'a folha aberta não some sozinha'); apertar(p, 'Lançar'); ok(recado(p) == 'Isto já foi resolvido.' and len(lancs(valor=30)) == 1 and quantas(p) == '1 diferença' and not folha(p), f'o que o outro já lançou não entra duas vezes ({recado(p)!r}, {quantas(p)!r})')
    c.set_offline(True); tocar(p, 'Livraria'); apertar(p, 'Não lançar'); ok(titulo(p) == NENHUMA and not decisoes(), f'sem internet, a linha sai na hora ({titulo(p)!r})'); ir(p, 'inicio'); ir(p, 'conferir'); ok(quantas(p) == 'Nenhuma diferença', 'e continua fora ao voltar'); c.set_offline(False); p.evaluate("import('./js/dados.js').then(d => d.sincronizar())"); p.wait_for_timeout(1500); ok([x['tipo'] for _, x in decisoes()] == ['ignora'], f'com a internet, a decisão chega na planilha ({decisoes()})'); c.close()

# 20. Tela nova com o script de antes: nada aparece e nada quebra.
def parte_antigo(nav):
    lancar('Eduardo', gasto('Mercado', 100, '05/01')); mandar('/__teste/script-antigo', {'ligado': True, 'sem': ['conferencia']}); mandar('/__teste/manha', {'agora': '2027-01-08T09:20:00'}); c, p = celular(nav); p.wait_for_timeout(1500); t = T(p, '#app'); ir(p, 'mais'); ok('onferir' not in t + T(p, '#app') and 'Atualizar agora' in T(p, '#app'), 'com o script antigo, o app não fala da conferência'); ir(p, 'conferir'); ok('Nenhum banco ligado ainda' in T(p, '#app'), 'nem a tela quebra')
    ir(p, 'inicio'); p.click('[data-acao="lancar"]'); p.wait_for_selector('[data-campo="valor"]'); p.fill('[data-campo="valor"]', '1234'); p.fill('[data-campo="nome"]', 'Mercado'); p.wait_for_timeout(200); p.click('.rodape-fixo .botao'); p.wait_for_timeout(1000); ok(len(lancs(nome='Mercado')) == 2, f'e lançar continua funcionando ({[l["valor"] for l in lancs(nome="Mercado")]})'); c.close()

# 21. A Geovana: o banco dela, e o cartão que ela não lança no app fica fora.
def parte_geovana(nav):
    lancar('Geovana', gasto('Fatura do cartão', 800, '10/12', conta=CG, deQuem='Geovana', categoria='Compras')); banco(('conta', '10/12', -800, 'PAGAMENTO CARTAO CREDITO'), ('cartao', '05/01', 59.9, 'LOJA EXEMPLO'), ('conta', '05/01', -35, 'PIX ENVIADO MARIA EXEMPLO'), quem='Geovana'); banco(('conta', '05/01', -30, 'PADARIA EXEMPLO')); manha()
    c, p = celular(nav, 'Geovana'); p.wait_for_timeout(1800); t = T(p, '.avisos'); ok(t == '1 diferença com o Banco Verde para conferir', f'ela vê só o banco dela ({t!r})'); conferir(p); g = grupos(p); ok(g == {'Falta no app': ['dia 5 | Maria Exemplo | R$ 35,00 | Banco Verde, conta | Lançar']}, f'e a compra no cartão que ela não usa no app não aparece ({mostra(g)})')
    tocar(p, 'Maria'); escolher(p, 'categoria', 'Compras'); escolher(p, 'deQuem', 'Geovana'); apertar(p, 'Lançar'); l = lancs(nome='Maria Exemplo'); ok(len(l) == 1 and (l[0]['conta'], l[0]['deQuem'], l[0]['parteG'], l[0]['criadoPor']) == (CG, 'Geovana', 35, 'Geovana'), f'({l})'); c.close()

# 22. Celulares estreitos e tema escuro: tudo cabe, e o dedo acerta os botões.
def parte_largura(nav):
    lancar('Eduardo', gasto('Cinema com nome bem comprido para testar', 62.9, '30/12'), gasto('Presente de aniversário', 1030, '04/01'), gasto('Papelaria', 20, '04/01'), gasto('Doce', 20, '04/01'), gasto('Feira', 41, '02/01'), gasto('Almoço de domingo', 1040, '05/01', conta=KE), gasto('Sobremesa', 22, '05/01', conta=KE)); gravar('Eduardo', ins('recorrencias', regra('Internet da casa inteira', 120, '05/01')))
    banco(('conta', '05/01', -62.9, 'CINEMA COM NOME BEM COMPRIDO'), ('conta', '04/01', -1050, 'LOJINHA CENTRAL DO BAIRRO'), ('cartao', '05/01', 1062, 'RESTAURANTE EXEMPLO DA ESQUINA'), ('conta', '05/01', -119.9, 'FIBRA RAPIDA'), ('conta', '07/01', -12345.67, 'EMPRESA COM RAZAO SOCIAL COMPRIDA LTDA'), ('cartao', '06/01', 160, 'LOJA DE ESPORTE 01/10', em_parcelas(10, 1600, '06/01'))); manha()
    for larg, escuro in ((320, False), (360, True), (430, False)):
        c, p = celular(nav, largura=larg, escuro=escuro); conferir(p)
        def cabe(oque):
            r = p.evaluate('l => [document.documentElement.scrollWidth, [...document.querySelectorAll(".conferir *, .folha *")].filter(e => e.getClientRects().length && e.getBoundingClientRect().right > l + 1).map(e => e.className || e.tagName), [...document.querySelectorAll(".conferir button, .folha button, .folha label.campo")].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map(e => e.textContent.trim())]', larg)
            ok(r[0] <= larg and not r[1] and not r[2], f'{larg}: {oque} cabe na tela, com botões para o dedo ({r})')
        cabe('a lista'); foto(p, f'lista-{larg}', True)
        for nome, texto in (('lancar', 'Empresa com'), ('parcelada', 'Loja de Esporte'), ('paguei', 'Internet'), ('corrigir', 'Cinema'), ('sumiu', 'Feira')): tocar(p, texto); cabe('a folha ' + nome); foto(p, f'folha-{nome}-{larg}'); fechar(p)
        tocar(p, 'Empresa com'); apertar(p, 'Já está no app'); cabe('Juntar'); foto(p, f'folha-juntar-{larg}'); c.close()

# 23. Os textos, a versão e o que fica guardado para abrir sem internet.
def parte_textos(nav):
    lancar('Eduardo', gasto('Cinema', 62.9, '30/12'), gasto('Feira', 41, '02/01')); banco(('conta', '05/01', -62.9, 'CINEMA EXEMPLO'), ('conta', '07/01', -30, 'PADARIA EXEMPLO')); manha(); c, p = celular(nav); p.wait_for_timeout(1500); vistos = {'inicio': T(p, '#app')}; ir(p, 'mais'); vistos['mais'] = T(p, '#app'); conferir(p); vistos['tela'] = T(p, '#app')
    for t in ('Padaria', 'Cinema', 'Feira'): tocar(p, t); vistos[t] = folha(p); fechar(p)
    tocar(p, 'Padaria'); apertar(p, 'Já está no app'); vistos['juntar'] = folha(p); fechar(p); tocar(p, 'Padaria'); apertar(p, 'Não lançar'); vistos['recado'] = recado(p); p.click('.resolvidos'); p.wait_for_timeout(350); vistos['resolvidos'] = folha(p); fechar(p)
    ruins = [k for k, t in vistos.items() if not t or re.search('[\u2013\u2014\u2015]|--|undefined|NaN|null|\\bjson\\b|\\bscript\\b', t)]; ok(not ruins, f'nenhum travessão nem palavra de programa ({ruins})')
    v = [re.search(r"(?:VERSAO|VERSAO_DO_SCRIPT) = '([^']+)'", open(os.path.join(os.path.dirname(__file__), '..', f), encoding='utf-8').read()).group(1) for f in ('js/config.js', 'sw.js', 'script/servidor.js')]; ok(v[0] == v[1] and v[2] <= v[0] and v[0] in vistos['mais'], f'a versão é a mesma no app e no sw.js, a do script não é mais nova, e a do app aparece em Mais ({v})')
    ok(p.evaluate("navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => caches.keys()).then(k => caches.open(k[0])).then(c => Promise.all(['js/conferir.js', 'js/conferencia.js', 'js/telas/conferir.js'].map(a => c.match(a)))).then(r => r.every(Boolean))"), 'os arquivos novos ficam guardados no celular'); c.close()

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    for parte in PARTES:
        mandar('/__teste/semear'); mandar('/__teste/rede', {}); mandar('/__teste/script-antigo', {'ligado': False}); mandar('/__teste/atraso', {'ms': 120}); semear()
        try:
            globals()['parte_' + parte](nav)
        except Exception as e:
            t = e.__traceback__
            while t.tb_next and 'rodada' in t.tb_next.tb_frame.f_code.co_filename: t = t.tb_next
            ok(False, f'{parte} parou no meio: {str(e)[:900]} (linha {t.tb_lineno})')
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
