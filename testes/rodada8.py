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
    return cent(p.inner_text('.resumo .numero'))

# As barras dos meses, com o saldo que cada botão diz.
def barras(p):
    return {b.get_attribute('data-mes'): cent(b.get_attribute('aria-label')) for b in p.query_selector_all('.mes-col')}

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c, edu = celular(nav)

    # Início: uma barra por mês, o aviso e o saldo do fim do mês.
    meses = barras(edu)
    ok(len(meses) == 11 and [m for m, v in meses.items() if v < 0] == ['2027-07'] and meses['2027-07'] == -1014124, f'barras: 11 meses, até a última parcela, só julho negativo ({meses})')
    ok(edu.query_selector('.mes-col.neg[data-mes="2027-07"]') is not None and edu.evaluate("(() => { const f = document.querySelector('.faixa'), i = f.querySelector('.neg i'); return Math.abs(parseFloat(i.style.top) - parseFloat(getComputedStyle(f).getPropertyValue('--zero'))) < .2; })()"), 'barras: julho marcado, para baixo da linha do zero')
    avisos = T(edu, '[aria-label="Avisos"]')
    ok('Julho deve terminar negativo: -R$ 10.141,24' in avisos, f'aviso do mês negativo ({avisos[-120:]!r})')
    fim_dez = fim_do_mes_inicio(edu)
    ok(meses['2026-12'] == fim_dez, 'barras: dezembro com o mesmo valor do número grande')
    # Contas mostra o saldo das contas, sem o que falta gastar dos orçamentos, e diz por quê.
    ir(edu, 'contas')
    nota = T(edu, '[aria-label="Contas"]')
    ok('O Início mostra R$' in nota and 'orçamento' in nota, f'Contas: a nota do orçamento explica a diferença ({nota[-150:]!r})')
    ir(edu, 'inicio')
    edu.screenshot(path=f'{SAIDA}/01-inicio.png', full_page=True)

    # O aviso abre o mês, e "Mês a mês", em cima das barras, abre a tela.
    edu.click('[aria-label="Avisos"] [data-acao="ver-mes"]'); edu.wait_for_timeout(700)
    ok('Julho' in T(edu, '.mes-nav') and fim_do_mes_inicio(edu) == -1014124 and edu.get_attribute('.mes-col[data-mes="2027-07"]', 'aria-pressed') == 'true', 'o aviso abre julho no Início')
    mes(edu, -7)
    edu.click('.saldos .abre'); edu.wait_for_timeout(500)
    ok('Mês a mês' in T(edu, '.topo-volta'), '"Mês a mês", em cima das barras, abre a tela')
    casal = lista_meses(edu)
    ok(len(casal) == 11 and list(casal)[0] == '2026-12' and list(casal)[-1] == '2027-10', 'tela: de dezembro até a fatura da última parcela, em outubro')
    ok(casal['2026-12'] == fim_dez, 'o fim de dezembro na tela é o mesmo do Saldo do Início')
    ok(casal['2027-07'] == -1014124 and 'jul/2027mais apertado' in T(edu, '[aria-label="Saldo de cada mês"]'), 'julho negativo e marcado como o mais apertado')
    cab = T(edu, '.lt-cab')
    ok('Saldo de hoje, sem o VR' in T(edu, '[aria-label="Saldo de hoje"]') and 'fim de out/2027' in cab and cent(cab.split('fim de out/2027')[1]) == casal['2027-10'], 'em cima: hoje e o fim do último mês')
    plan = T(edu, '[aria-label="Planos"]')
    ok('Viagem de julho' in plan and 'Sofá' not in plan and 'Ver os meses com as simulações' in plan and 'Ver todos os planos' in plan, f'planos: só os que estão valendo, e os caminhos para os outros ({plan!r})')
    edu.screenshot(path=f'{SAIDA}/02-linha.png', full_page=True)

    # Tocar numa barra mostra o mês em cima.
    edu.click('[data-acao="lt-mes"][data-mes="2027-07"]'); edu.wait_for_timeout(300)
    cab = T(edu, '.lt-cab')
    ok('fim de jul/2027' in cab and cent(cab.split('fim de jul/2027')[1]) == casal['2027-07'], 'tocar em julho mostra julho em cima')
    ok(edu.get_attribute('[data-acao="lt-mes"][data-mes="2027-07"]', 'aria-pressed') == 'true', 'a barra tocada fica marcada')

    # A viagem volta para simulação, pelo plano: julho volta a ficar positivo e o aviso some.
    edu.click('[aria-label="Planos"] .pl:has-text("Viagem de julho")'); edu.wait_for_timeout(450); edu.click('[data-rota="plano-editar/PVIAGEM23"]'); edu.wait_for_timeout(450)
    edu.click('[data-acao="simular"]'); esperar_salvar(edu)
    ok(plano_na_planilha('PVIAGEM23')['ligado'] == 'não', 'voltar para simulação grava "não"')
    ir(edu, 'linha-do-tempo')
    sem = lista_meses(edu)
    ok(sem['2027-07'] - casal['2027-07'] == 10000000 and sem['2027-06'] == casal['2027-06'], 'sem a viagem, julho em diante sobe R$ 100.000,00')
    edu.screenshot(path=f'{SAIDA}/03-sem-viagem.png', full_page=True)
    ir(edu, 'inicio')
    ok('deve terminar negativo' not in (T(edu, '[aria-label="Avisos"]') if edu.query_selector('[aria-label="Avisos"]') else ''), 'sem a viagem, o aviso some')
    ir(edu, 'plano/PVIAGEM23'); edu.click('[data-acao="vamos-fazer"]'); esperar_salvar(edu); ir(edu, 'linha-do-tempo')
    ok(plano_na_planilha('PVIAGEM23')['ligado'] == 'sim' and lista_meses(edu) == casal, 'valendo de novo, volta ao que era')

    # Mês a mês: tocar abre o mês em detalhe, e dele se vai ao Início, com o mesmo saldo.
    edu.click('[data-acao="abrir-mes"][data-mes="2027-07"]'); edu.wait_for_timeout(600)
    ok('Julho' in T(edu, '.mes-nav') and cent(T(edu, '.resumo')) == casal['2027-07'], 'julho em detalhe com o mesmo saldo'); edu.click('[data-acao="ver-no-inicio"]'); edu.wait_for_timeout(600)
    saldo = T(edu, '.resumo')
    ok('Julho' in T(edu, '.mes-nav') and '2027' in T(edu, '.mes-nav') and 'Vocês devem fechar julho com' in saldo and cent(saldo) == casal['2027-07'], f'julho no Início com o mesmo saldo ({saldo!r})')
    ok(barras(edu) == casal and edu.get_attribute('.mes-col[data-mes="2027-07"]', 'aria-pressed') == 'true', 'em julho, as barras continuam iguais, com julho marcado')
    edu.screenshot(path=f'{SAIDA}/04-inicio-julho.png', full_page=True)
    mes(edu, -7)

    # Visão Eu: o Saldo do Início e a linha do tempo batem, e os dois somam o casal.
    edu.click('[data-acao="visao"][data-valor="eu"]'); edu.wait_for_timeout(400)
    fim_eu = fim_do_mes_inicio(edu)
    ir(edu, 'contas')
    ok('conta o que um deve ao outro como acertado' in T(edu, '[aria-label="Contas"]'), 'Eu: a nota do acerto, em Contas')
    ir(edu, 'linha-do-tempo')
    eu_edu = lista_meses(edu)
    ok(eu_edu['2026-12'] == fim_eu, 'Eu: o fim de dezembro é o mesmo do Saldo do Início')
    edu.click('.como-ler summary'); edu.wait_for_timeout(150)
    ok('Na visão Eu, do mês atual em diante, o que um deve ao outro entra como acertado' in T(edu, '.como-ler'), 'Eu: a nota embaixo do gráfico')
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
