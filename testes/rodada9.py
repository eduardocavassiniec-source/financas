# Conferência do pacote 2 (07/12): entra e sai na linha do tempo, em cascata.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada9'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def pedir(corpo):
    corpo = dict(corpo, chave=CHAVE, quem='Eduardo')
    req = urllib.request.Request('http://localhost:8787/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def linhas(aba):
    a = teste('planilha')['abas'][aba]
    return [dict(zip(a[0], r)) for r in a[1:] if any(v not in ('', None) for v in r)]

def plano_na_planilha(codigo):
    return next((l for l in linhas('planejados') if l['código'] == codigo), None)

def celular(nav, pessoa='Eduardo', largura=390, escuro=False):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                          locale='pt-BR', timezone_id='America/Sao_Paulo', color_scheme='dark' if escuro else 'light')
    ctx.clock.set_fixed_time('2026-12-04T12:00:00Z')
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

def mes(p, delta):
    for _ in range(abs(delta)):
        p.click(f'[data-acao="mes"][data-delta="{1 if delta > 0 else -1}"]'); p.wait_for_timeout(250)

def fechar_folha(p):
    p.evaluate("document.querySelector('.fundo-folha') && document.querySelector('.fundo-folha').click()"); p.wait_for_timeout(350)

def atualizar(p):
    ir(p, 'mais'); p.click('[data-acao="atualizar"]'); p.wait_for_timeout(1800)

def esperar_salvar(p):
    p.wait_for_timeout(1700)

# Texto da tela com uma quebra de linha só entre os pedaços.
def T(p, sel):
    return re.sub(r'\n\s*\n+', '\n', p.inner_text(sel))

def fim_do_mes(p):
    return T(p, '.resumo .numero')

def grupo(p, titulo):
    g = p.query_selector(f'.grupo:has(> p.lbl:text-is("{titulo}"))')
    return re.sub(r'\n\s*\n+', '\n', g.inner_text()) if g else ''

teste('semear')
teste('script-antigo', {'ligado': False})

def plano(cod, nome, cat, valor, data, conta, n, quem, ligado):
    return {'aba': 'planejados', 'tipo': 'inserir', 'chave': cod, 'grupo': 'gp', 'dados': {'codigo': cod, 'nome': nome, 'categoria': cat, 'valor': valor, 'data': data,
            'conta': conta, 'parcelas': n, 'deQuem': quem, 'pctE': 50 if quem == 'Casal' else '', 'obs': '', 'ligado': ligado, 'lancamento': ''}}
r = pedir({'acao': 'gravar', 'ops': [
    plano('PVIAGEM23', 'Viagem de julho', 'Lazer', 100000, '2027-07-10', 'Inter Eduardo', 1, 'Casal', 'sim'),
    plano('PSOFA2345', 'Sofá', 'Compras', 4500, '2027-03-20', 'Nubank Eduardo', 6, 'Casal', 'sim'),
    {'aba': 'orcamentos', 'tipo': 'inserir', 'chave': 'OALIMENT1', 'grupo': 'gp', 'dados': {'codigo': 'OALIMENT1', 'categoria': 'Alimentação', 'dono': 'Casal', 'limite': 1500, 'desde': '2026-12', 'ate': ''}}]})
ok(r.get('ok') and r.get('aplicados') == ['gp'], 'semeado: viagem e sofá ligados, orçamento de Alimentação')

def cent(txt):
    m = re.search(r'(-?)R\$\s*([\d.]+),(\d\d)', txt)
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

def todos_cent(txt):
    return [(-1 if a else 1) * (int(b.replace('.', '')) * 100 + int(c)) for a, b, c in re.findall(r'(-?)R\$\s*([\d.]+),(\d\d)', txt)]

# Os valores da lista de meses, que aparecem sem o R$.
def centavos_soltos(txt):
    return [int(b.replace('.', '')) * 100 + int(c) for b, c in re.findall(r'([\d.]+),(\d\d)', txt)]

def meses_da_lista(p):
    res = []
    for b in p.query_selector_all('[data-acao="abrir-mes"]'):
        saldo = cent(b.query_selector('.num').inner_text())
        entra, sai = centavos_soltos(b.query_selector('.lin-mes-es').inner_text())
        res.append((b.get_attribute('data-mes'), saldo, entra, sai))
    return res

# O primeiro mês começa no saldo de partida das contas da visão.
def fecha(p, rotulo, partida):
    meses = meses_da_lista(p)
    anterior, pior = partida, 0
    for mes_, saldo, entra, sai in meses:
        pior = max(pior, abs(anterior + entra - sai - saldo))
        anterior = saldo
    ok(len(meses) == 11 and pior <= 1, f'{rotulo}: em todo mês, o saldo anterior mais o que entra menos o que sai dá o saldo (diferença máxima {pior} centavo)')
    return meses

def geometria(p, rotulo):
    g = p.evaluate("""() => [...document.querySelectorAll('.lt-cascata .lt-col')].map(c => {
        const r = s => c.querySelector(s).getBoundingClientRect();
        const e = r('.cas-entra'), s = r('.cas-sai'), d = r('.cas-ponto');
        return { eTopo: e.top, eBase: e.bottom, sTopo: s.top, sBase: s.bottom, ponto: d.top + d.height / 2, eAlto: e.height, sAlto: s.height };
      })""")
    erro = 0
    for i, c in enumerate(g):
        if c['eAlto'] > 2: erro = max(erro, abs(c['eTopo'] - c['sTopo']))
        if c['sAlto'] > 2: erro = max(erro, abs(c['sBase'] - c['ponto']))
        if i and c['eAlto'] > 2: erro = max(erro, abs(c['eBase'] - g[i - 1]['ponto']))
    ok(len(g) == 11 and erro <= 1.5, f'{rotulo}: cada mês sobe do saldo anterior, desce até o ponto do saldo (erro máximo {erro:.1f}px)')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c, edu = celular(nav)

    # As barras do Início têm os mesmos meses, só com o saldo.
    ok(len(edu.query_selector_all('.mes-col')) == 11 and edu.query_selector('.cas-barra') is None, 'Início: as barras têm os mesmos 11 meses')

    ir(edu, 'linha-do-tempo')
    ok(len(edu.query_selector_all('.lt-cascata .lt-col')) == 11 and len(edu.query_selector_all('.lt-cascata .cas-entra')) == 11
       and len(edu.query_selector_all('.lt-cascata .cas-sai')) == 11 and len(edu.query_selector_all('.lt-cascata .cas-ponto')) == 11, 'cascata: 11 meses, cada um com entra, sai e o ponto do saldo')
    ok(edu.query_selector('.lt-cascata .cas-linha polyline') is not None and T(edu, '.cas-legenda') == 'saldo\nprevisto' and T(edu, '.lt-esg').split('\n')[::2] == ['entra', 'sai'], 'cascata: a linha do saldo com a legenda, e as cores do entra e do sai com os valores em cima')
    ok(not edu.is_visible('.como-ler p'), 'a explicação fica fechada até alguém tocar em "Como ler este gráfico"')
    edu.click('.como-ler summary'); edu.wait_for_timeout(150)
    nota = T(edu, '.como-ler p')
    ok('Cada mês começa no saldo do anterior' in nota and 'a compra no cartão conta no mês em que a fatura é paga' in nota.lower() and 'não batem com os de Entrou e saiu, no Início' in nota, 'a nota explica a cascata e a diferença com o Entrou e saiu do Início')
    meses = fecha(edu, 'Casal', 1171250)
    geometria(edu, 'Casal')
    # Em cima, o último mês com o que entra e sai; tocar em julho mostra julho.
    ult = meses[-1]
    cab = T(edu, '.lt-cab')
    ok('fim de out/2027' in cab and todos_cent(cab) == [ult[1], ult[2], ult[3]], f'em cima: saldo, entra e sai do último mês ({cab!r})')
    edu.click('[data-acao="lt-mes"][data-mes="2027-07"]'); edu.wait_for_timeout(300)
    jul = next(m for m in meses if m[0] == '2027-07')
    cab = T(edu, '.lt-cab')
    ok('fim de jul/2027' in cab and todos_cent(cab) == [jul[1], jul[2], jul[3]] and jul[3] > jul[2], 'tocar em julho: o saldo e o que sai a mais por causa da viagem')
    ok('julho de 2027, previsto: entra' in (edu.get_attribute('[data-acao="lt-mes"][data-mes="2027-07"]', 'aria-label') or ''), 'cada mês do gráfico se descreve para o leitor de tela')
    edu.screenshot(path=f'{SAIDA}/01-cascata.png', full_page=True)

    # A viagem de volta à simulação tira os R$ 100.000 da saída de julho.
    ir(edu, 'plano-editar/PVIAGEM23'); edu.click('[data-acao="simular"]'); esperar_salvar(edu); ir(edu, 'linha-do-tempo')
    jul2 = next(m for m in meses_da_lista(edu) if m[0] == '2027-07')
    ok(jul[3] - jul2[3] == 10000000 and jul2[2] == jul[2], 'sem a viagem, julho sai R$ 100.000,00 a menos')
    fecha(edu, 'Casal sem a viagem', 1171250)
    ir(edu, 'plano/PVIAGEM23'); edu.click('[data-acao="vamos-fazer"]'); esperar_salvar(edu); ir(edu, 'linha-do-tempo')

    # Visão Eu das duas pessoas.
    edu.click('[data-acao="visao"][data-valor="eu"]'); edu.wait_for_timeout(400)
    edu.click('.como-ler summary'); edu.wait_for_timeout(150)
    ok('o que um deve ao outro entra como acertado' in T(edu, '.como-ler'), 'Eu: a nota do acerto')
    fecha(edu, 'Eduardo', 700010)
    geometria(edu, 'Eduardo')
    edu.screenshot(path=f'{SAIDA}/02-cascata-eu.png', full_page=True)
    edu.click('[data-acao="visao"][data-valor="casal"]'); edu.wait_for_timeout(300)
    c.close()
    c, geo = celular(nav, 'Geovana')
    geo.click('[data-acao="visao"][data-valor="eu"]'); geo.wait_for_timeout(300)
    ir(geo, 'linha-do-tempo')
    fecha(geo, 'Geovana', 471240)
    c.close()

    # Escuro, 360.
    c, p = celular(nav, 'Eduardo', 360, True)
    ir(p, 'linha-do-tempo')
    ok(p.evaluate('document.documentElement.scrollWidth') <= 360, '360: a tela cabe na largura')
    larguras = p.evaluate("[...document.querySelectorAll('.lt-cascata .cas-barra')].map(b => b.getBoundingClientRect().width)")
    ok(all(0 < w <= 24 for w in larguras), f'360: barras de até 24px ({sorted(set(round(w) for w in larguras))})')
    linhas = p.evaluate("[...document.querySelectorAll('.lin-mes-es')].map(e => Math.round(e.getBoundingClientRect().height))")
    ok(max(linhas) <= 22, f'360: entra e sai de cada mês numa linha só ({sorted(set(linhas))})')
    geometria(p, '360 escuro')
    p.screenshot(path=f'{SAIDA}/03-cascata-escuro-360.png', full_page=True)
    c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
