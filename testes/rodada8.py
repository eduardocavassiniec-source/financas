# Conferência da segunda etapa, parte 3 (07/12): linha do tempo.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada8'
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
    return T(p, '[aria-label="Saldo"] .lin .fim')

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
    plano('PSOFA2345', 'Sofá', 'Compras', 4500, '2027-03-20', 'Nubank Eduardo', 6, 'Casal', 'não'),
    plano('PVELHO001', 'Presente', 'Compras', 200, '2026-11-28', 'Nubank Geovana', 1, 'Geovana', 'não'),
    {'aba': 'orcamentos', 'tipo': 'inserir', 'chave': 'OALIMENT1', 'grupo': 'gp', 'dados': {'codigo': 'OALIMENT1', 'categoria': 'Alimentação', 'dono': 'Casal', 'limite': 1500, 'desde': '2026-12', 'ate': ''}}]})
ok(r.get('ok') and r.get('aplicados') == ['gp'], 'semeado: viagem ligada, sofá desligado e orçamento de Alimentação')

def cent(txt):
    m = re.search(r'(-?)R\$\s*([\d.]+),(\d\d)', txt)
    return (-1 if m.group(1) else 1) * (int(m.group(2).replace('.', '')) * 100 + int(m.group(3)))

def lista_meses(p):
    return {b.get_attribute('data-mes'): cent(b.inner_text()) for b in p.query_selector_all('[data-acao="abrir-mes"]')}

def fim_do_mes_inicio(p):
    return cent(p.inner_text('[aria-label="Saldo"] .lin .fim'))

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c, edu = celular(nav)

    # Início: o quadro logo depois do Resumo, o aviso e o saldo do fim do mês.
    ordem = edu.evaluate("""() => ['Resumo do mês', 'Mês a mês, abrir a linha do tempo', 'Gastos por categoria']
        .map(n => [...document.querySelectorAll('.tela > *')].findIndex(e => e.getAttribute('aria-label') === n))""")
    ok(ordem[0] >= 0 and ordem[0] < ordem[1] < ordem[2], f'Início: o quadro Mês a mês vem logo depois do Resumo ({ordem})')
    quadro = T(edu, '.quadro-ano')
    ok('Mês a mês' in quadro and 'Mês mais apertado: julho de 2027, -R$ 10.141,24, contando 1 planejado ligado' in quadro, f'quadro: o mês mais apertado ({quadro!r})')
    ok(len(edu.query_selector_all('.quadro-ano .lt-col')) == 11 and len(edu.query_selector_all('.quadro-ano .lt-barra.neg')) == 1, 'quadro: 11 barras, até a última parcela, uma negativa')
    avisos = T(edu, '[aria-label="Avisos"]')
    ok('Julho de 2027 termina com saldo previsto negativo: -R$ 10.141,24' in avisos, f'aviso do mês negativo ({avisos[-120:]!r})')
    ok('O fim do mês já tira o que falta gastar dos orçamentos.' in T(edu, '[aria-label="Saldo"]'), 'Saldo: a nota do orçamento')
    fim_dez = fim_do_mes_inicio(edu)
    edu.screenshot(path=f'{SAIDA}/01-inicio.png', full_page=True)

    # O aviso abre a linha do tempo.
    edu.click('[aria-label="Avisos"] [data-rota="linha-do-tempo"]'); edu.wait_for_timeout(500)
    ok('Mês a mês' in T(edu, '.topo-volta'), 'o aviso abre a tela Mês a mês')
    casal = lista_meses(edu)
    ok(len(casal) == 11 and list(casal)[0] == '2026-12' and list(casal)[-1] == '2027-10', 'tela: de dezembro até a fatura da última parcela, em outubro')
    ok(casal['2026-12'] == fim_dez, 'o fim de dezembro na tela é o mesmo do Saldo do Início')
    ok(casal['2027-07'] == -1014124 and 'jul/2027mais apertado' in T(edu, '[aria-label="Saldo de cada mês"]'), 'julho negativo e marcado como o mais apertado')
    cab = T(edu, '.lt-cab')
    ok('Saldo de hoje, sem o VR' in cab and 'fim de out/2027' in cab and cent(cab.split('fim de out/2027')[1]) == casal['2027-10'], 'em cima: hoje e o fim do último mês')
    plan = T(edu, '[aria-label="Gastos planejados"]')
    ok('Viagem de julho' in plan and 'Sofá' in plan and 'Presente' not in plan, 'planejados: os que pesam nestes meses, sem o desligado que passou da data')
    edu.screenshot(path=f'{SAIDA}/02-linha.png', full_page=True)

    # Tocar numa barra mostra o mês em cima.
    edu.click('[data-acao="lt-mes"][data-mes="2027-07"]'); edu.wait_for_timeout(300)
    cab = T(edu, '.lt-cab')
    ok('fim de jul/2027' in cab and cent(cab.split('fim de jul/2027')[1]) == casal['2027-07'], 'tocar em julho mostra julho em cima')
    ok(edu.get_attribute('[data-acao="lt-mes"][data-mes="2027-07"]', 'aria-pressed') == 'true', 'a barra tocada fica marcada')

    # Desligar a viagem aqui mesmo: julho volta a ficar positivo e o aviso some.
    edu.click('.lt-plan [data-acao="ligar"][data-codigo="PVIAGEM23"]'); esperar_salvar(edu)
    ok(plano_na_planilha('PVIAGEM23')['ligado'] == 'não', 'desligar na linha do tempo grava "não"')
    sem = lista_meses(edu)
    ok(sem['2027-07'] - casal['2027-07'] == 10000000 and sem['2027-06'] == casal['2027-06'], 'sem a viagem, julho em diante sobe R$ 100.000,00')
    edu.screenshot(path=f'{SAIDA}/03-sem-viagem.png', full_page=True)
    ir(edu, 'inicio')
    ok('termina com saldo previsto negativo' not in (T(edu, '[aria-label="Avisos"]') if edu.query_selector('[aria-label="Avisos"]') else ''), 'sem a viagem, o aviso some')
    ir(edu, 'linha-do-tempo')
    edu.click('.lt-plan [data-acao="ligar"][data-codigo="PVIAGEM23"]'); esperar_salvar(edu)
    ok(plano_na_planilha('PVIAGEM23')['ligado'] == 'sim' and lista_meses(edu) == casal, 'ligar de novo volta ao que era')

    # Mês a mês: tocar abre o mês no Início, com o mesmo saldo.
    edu.click('[data-acao="abrir-mes"][data-mes="2027-07"]'); edu.wait_for_timeout(600)
    saldo = T(edu, '[aria-label="Saldo"]')
    ok('Julho 2027' in T(edu, '.mes-nav') and 'previsto para o fim de jul/2027' in saldo and cent(saldo) == casal['2027-07'], f'julho no Início com o mesmo saldo ({saldo!r})')
    ok(edu.query_selector('.quadro-ano') is None, 'num mês que não é o atual, sem o quadro Mês a mês')
    ok('O previsto já tira o que falta gastar dos orçamentos.' in saldo, 'julho: a nota do orçamento')
    edu.screenshot(path=f'{SAIDA}/04-inicio-julho.png', full_page=True)
    mes(edu, -7)

    # Visão Eu: o Saldo do Início e a linha do tempo batem, e os dois somam o casal.
    edu.click('[data-acao="visao"][data-valor="eu"]'); edu.wait_for_timeout(400)
    fim_eu = fim_do_mes_inicio(edu)
    ok('conta o que um deve ao outro como acertado' in T(edu, '[aria-label="Saldo"]'), 'Eu: a nota do acerto')
    ir(edu, 'linha-do-tempo')
    eu_edu = lista_meses(edu)
    ok(eu_edu['2026-12'] == fim_eu, 'Eu: o fim de dezembro é o mesmo do Saldo do Início')
    ok('Na visão Eu, do mês atual em diante, o que um deve ao outro entra como acertado' in T(edu, '[aria-label="Saldo mês a mês"]'), 'Eu: a nota embaixo do gráfico')
    edu.screenshot(path=f'{SAIDA}/05-linha-eu.png', full_page=True)
    edu.click('[data-acao="visao"][data-valor="casal"]'); edu.wait_for_timeout(300)
    c.close()

    c, geo = celular(nav, 'Geovana')
    geo.click('[data-acao="visao"][data-valor="eu"]'); geo.wait_for_timeout(300)
    ir(geo, 'linha-do-tempo')
    eu_geo = lista_meses(geo)
    dif = max(abs(eu_edu[m] + eu_geo[m] - casal[m]) for m in casal)
    ok(dif <= 2, f'Eduardo mais Geovana dá o casal em todos os meses (diferença máxima {dif} centavos)')
    geo.screenshot(path=f'{SAIDA}/06-linha-geovana.png', full_page=True)
    c.close()

    # Escuro, 360: nada passa da largura.
    c, p = celular(nav, 'Eduardo', 360, True)
    ok(p.evaluate('document.documentElement.scrollWidth') <= 360, '360: o Início cabe na largura')
    p.screenshot(path=f'{SAIDA}/07-inicio-escuro-360.png', full_page=True)
    ir(p, 'linha-do-tempo')
    ok(p.evaluate('document.documentElement.scrollWidth') <= 360, '360: a linha do tempo cabe na largura')
    larguras = p.evaluate("[...document.querySelectorAll('.lt-cascata .cas-barra')].map(b => b.getBoundingClientRect().width)")
    ok(len(larguras) == 22 and all(0 < w <= 24 for w in larguras), f'barras de até 24px ({sorted(set(round(w) for w in larguras))})')
    p.screenshot(path=f'{SAIDA}/08-linha-escuro-360.png', full_page=True)
    c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
