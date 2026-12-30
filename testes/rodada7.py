# Conferência da segunda etapa, parte 2 (06/12): os gastos planejados, que desde o pacote 20
# são planos com um gasto só. A história é a mesma de antes, contada nas telas de agora.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada7'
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

# Uma conta de falta pagar, numa linha só: "dia 6 Geladeira planejado R$ 3.000,00 ...".
# Passando de cinco, as mais distantes abrem em "Ver as outras".
def falta_de(p, nome):
    if p.query_selector('[data-acao="falta-tudo"]'): p.click('[data-acao="falta-tudo"]'); p.wait_for_timeout(250)
    f = p.query_selector(f'.falta:has(.nome:has-text("{nome}"))')
    return ' '.join(f.inner_text().split()) if f else ''

def grupo(p, titulo):
    g = p.query_selector(f'.grupo:has(> p.lbl:text-is("{titulo}"))') or p.query_selector(f'.gp[aria-label="{titulo}"]')
    return re.sub(r'\n\s*\n+', '\n', g.inner_text()) if g else ''

# A linha de um plano na lista, e o caminho até ele.
def linha_do_plano(p, nome):
    l = p.query_selector(f'.pl:has-text("{nome}")')
    return re.sub(r'\n\s*\n+', '\n', l.inner_text()) if l else ''

def simular(p, codigo):
    ir(p, 'plano-editar/' + codigo); p.click('[data-acao="simular"]'); esperar_salvar(p)

def vamos_fazer(p, codigo):
    ir(p, 'plano/' + codigo); p.click('[data-acao="vamos-fazer"]'); esperar_salvar(p)

def por_data(p, valor):
    p.fill('[data-campo="data"]', valor); p.wait_for_timeout(250)

teste('semear')
teste('script-antigo', {'ligado': False})

def plano(cod, nome, cat, valor, data, conta, n, quem, ligado):
    return {'aba': 'planejados', 'tipo': 'inserir', 'chave': cod, 'grupo': 'gp', 'dados': {'codigo': cod, 'nome': nome, 'categoria': cat, 'valor': valor, 'data': data,
            'conta': conta, 'parcelas': n, 'deQuem': quem, 'pctE': 50 if quem == 'Casal' else '', 'obs': '', 'ligado': ligado, 'lancamento': ''}}
r = pedir({'acao': 'gravar', 'ops': [
    plano('PGELADEIR', 'Geladeira', 'Compras', 3000, '2026-12-06', 'Inter Eduardo', 1, 'Casal', 'sim'),
    plano('PSOFA2345', 'Sofá', 'Compras', 4500, '2026-12-20', 'Nubank Eduardo', 6, 'Casal', 'sim'),
    plano('PVIAGEM23', 'Viagem de julho', 'Lazer', 16000, '2027-07-10', 'Inter Eduardo', 1, 'Casal', 'não'),
    plano('PPRESENTE', 'Presente da mãe', 'Compras', 200, '2026-11-28', 'Nubank Geovana', 1, 'Geovana', 'não')]})
ok(r.get('ok') and r.get('aplicados') == ['gp'], 'quatro planejados gravados na aba planejados')
ok(plano_na_planilha('PGELADEIR')['criado por'] == 'Eduardo', 'planilha: o planejado gravado pelo app ganha carimbo')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')
    c, edu = celular(nav)

    # Mais e a lista.
    ir(edu, 'mais')
    ok('2 valendo, 2 simulações' in T(edu, '[data-rota="planos"]') and 'Planejados' not in T(edu, '.tela'), 'Mais: Planos com 2 valendo e 2 simulações, no lugar de Planejados')
    edu.click('[data-rota="planos"]'); edu.wait_for_timeout(450)
    lig, des = grupo(edu, 'Valendo'), grupo(edu, 'Simulações')
    ok('Geladeira\nOrganizar · 1 gasto\nR$ 3.000,00\nem 06/12/2026' in lig and 'Sofá\nOrganizar · 1 gasto\nR$ 4.500,00\nem 20/12/2026' in lig, f'lista: os ligados viraram planos valendo ({lig!r})')
    ok('Viagem de julho' in des and 'Presente da mãedata passou' in des and 'data passou' not in lig, f'lista: os desligados viraram simulações, o que passou da data marcado ({des!r})')
    edu.screenshot(path=f'{SAIDA}/01-planos.png', full_page=True)
    edu.click('.pl:has-text("Sofá")'); edu.wait_for_timeout(450)
    ok('Já saiu\nR$ 0,00\nde R$ 4.500,00 previstos' in T(edu, '.resumo') and 'Falta pagar\nSofá\nR$ 4.500,00, em 6x, em 20/12/2026\nConfirmar' in T(edu, '.tela'), f'o sofá por dentro, com as parcelas ({T(edu, ".tela")!r})')

    # Início: aviso, falta pagar, categorias e saldo do fim do mês.
    ir(edu, 'inicio')
    gel, sofa = falta_de(edu, 'Geladeira'), falta_de(edu, 'Sofá')
    ok(gel.startswith('dia 6 Geladeira') and 'R$ 3.000,00 para daqui a 2 dias Inter Eduardo' in gel, f'falta pagar: a geladeira, perto da data, na conta ({gel!r})')
    ok('Geladeira' not in (T(edu, '[aria-label="Avisos"]') if edu.query_selector('[aria-label="Avisos"]') else ''), 'Início: o que está em falta pagar não se repete nos avisos')
    ok(sofa.startswith('dia 20 Sofá') and 'plano' in sofa and 'R$ 4.500,00 Nubank Eduardo, em 6x' in sofa, f'falta pagar: o sofá inteiro, com as parcelas ({sofa!r})')
    ok('R$ 4.050,00' in T(edu, '.cat-bloco[data-nome="Compras"]'), 'categorias: Compras soma a geladeira e a primeira parcela do sofá')
    fim_com = fim_do_mes(edu)
    edu.screenshot(path=f'{SAIDA}/02-inicio.png', full_page=True)

    # Lançamentos: a marca de plano.
    ir(edu, 'lancamentos')
    prev = ' '.join(grupo(edu, 'Ainda vai acontecer').split())
    ok(re.search(r'Geladeira ?plano 06/12 · Inter Eduardo \u2212 R\$ 3\.000,00', prev), f'Lançamentos: a geladeira com a marca de plano ({prev[-260:]!r})')
    ok(re.search(r'Sofá ?1/6 ?plano no cartão, 20/12 · Nubank Eduardo \u2212 R\$ 750,00', prev), 'Lançamentos: a primeira parcela do sofá, no cartão')

    # Contas: o sofá nas faturas, sem mexer no limite.
    ir(edu, 'contas')
    nub = T(edu, '[aria-label="Nubank Eduardo"]')
    ok(edu.query_selector('[aria-label="Nubank Eduardo"] [aria-label="Próximas faturas, com tudo o que está previsto"]') is not None and 'jan/2027, aberta\nR$ 2.053,20' in nub and 'fev/2027\nR$ 1.094,90' in nub, f'Contas: as parcelas do sofá nas próximas faturas ({nub!r})')
    limite = re.search(r'Limite livre\s+(R\$ [\d.,]+)', nub).group(1)

    # O sofá volta para simulação: sai das faturas e o limite não muda.
    simular(edu, 'PSOFA2345')
    ok(plano_na_planilha('PSOFA2345')['ligado'] == 'não', 'voltar para simulação grava "não" na planilha')
    ir(edu, 'contas')
    nub2 = T(edu, '[aria-label="Nubank Eduardo"]')
    ok('jan/2027, aberta\nR$ 1.303,20' in nub2 and re.search(r'Limite livre\s+(R\$ [\d.,]+)', nub2).group(1) == limite, 'sofá em simulação: fatura de janeiro sem ele, limite igual')
    vamos_fazer(edu, 'PSOFA2345')
    ok(plano_na_planilha('PSOFA2345')['ligado'] == 'sim', '"Vamos fazer" grava "sim"')

    # A viagem valendo: julho ganha o gasto. De volta à simulação, ele sai.
    vamos_fazer(edu, 'PVIAGEM23')
    ok(plano_na_planilha('PVIAGEM23')['ligado'] == 'sim' and plano_na_planilha('PVIAGEM23')['alterado por'] == 'Eduardo', 'a viagem valendo grava "sim" com carimbo')
    ir(edu, 'inicio'); mes(edu, 7)
    ok('R$ 16.000,00' in T(edu, '.cat-bloco[data-nome="Lazer"]') and falta_de(edu, 'Viagem de julho').startswith('dia 10 Viagem de julho'),
       'julho: a viagem em Lazer e em falta pagar')
    edu.screenshot(path=f'{SAIDA}/03-julho-com-viagem.png', full_page=True)
    mes(edu, -7)
    simular(edu, 'PVIAGEM23')
    ir(edu, 'inicio')
    ok(fim_do_mes(edu) == fim_com, 'a viagem em simulação não mexe no saldo de dezembro')

    # Apagar o que passou da data, e desfazer.
    ir(edu, 'planos'); edu.click('.pl:has-text("Presente da mãe")'); edu.wait_for_timeout(400); edu.click('[data-rota="plano-editar/PPRESENTE"]'); edu.wait_for_timeout(400)
    edu.click('[data-acao="apagar"]'); edu.wait_for_timeout(300)
    ok('Apagar Presente da mãe?' in T(edu, '.folha'), 'apagar pergunta antes')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(500)
    ok(edu.evaluate('location.hash') == '#/planos' and not linha_do_plano(edu, 'Presente da mãe'), 'apagado, volta para a lista, já sem ele')
    edu.click('.recado-acao'); esperar_salvar(edu)
    ok(plano_na_planilha('PPRESENTE') is not None and 'Presente da mãe' in T(edu, '.tela'), 'desfazer devolve o planejado apagado')

    # Mudar a data, no formulário do gasto.
    edu.click('.pl:has-text("Presente da mãe")'); edu.wait_for_timeout(400)
    ok('Presente da mãedata passou\nem 28/11/2026, só da Geovana' in T(edu, '.tela') or 'Presente da mãedata passou\nem 28/11/2026' in T(edu, '.tela'), f'por dentro, o gasto diz que a data passou ({T(edu, ".tela")!r})')
    edu.click('.li:has-text("Presente da mãe")'); edu.wait_for_timeout(400)
    ok('28/11/2026\nessa data já passou' in T(edu, '.tela'), 'e o formulário também')
    edu.screenshot(path=f'{SAIDA}/04-mudar-data.png')
    por_data(edu, '2026-12-28')
    ok('essa data já passou' not in T(edu, '.tela'), 'com outra data, o aviso some')
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    ok(str(plano_na_planilha('PPRESENTE')['data'])[:10] == '2026-12-28', 'planilha: data nova do presente')
    ir(edu, 'planos')
    ok('data passou' not in grupo(edu, 'Simulações'), 'com a data nova, a lista não marca mais o presente')

    # Um plano novo com um gasto, pelo formulário.
    edu.click('[data-rota="plano-novo"]'); edu.wait_for_timeout(400); edu.click('[data-rota="plano-criar/organizar"]'); edu.wait_for_timeout(400)
    edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(300)
    ok('Falta o nome.' in T(edu, '.tela'), 'formulário: avisa o que falta')
    edu.fill('[data-campo="nome"]', 'Cadeira'); edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(700)
    edu.click('.ad:has-text("Adicionar gasto")'); edu.wait_for_timeout(400)
    edu.fill('[data-campo="nome"]', 'Cadeira')
    edu.fill('[data-campo="valor"]', '850,00')
    edu.select_option('[data-campo="categoria"]', 'Compras'); edu.wait_for_timeout(200)
    edu.select_option('[data-campo="quando"]', 'data'); edu.wait_for_timeout(200)
    por_data(edu, '2026-12-15')
    edu.select_option('[data-campo="conta"]', 'Nubank Eduardo'); edu.wait_for_timeout(200)
    edu.fill('[data-campo="parcelas"]', '3'); edu.wait_for_timeout(150)
    ok('R$ 283,33 cada, a primeira na fatura de jan/2027' in ' '.join(T(edu, '[data-dica="parcelas"]').split()), 'formulário: no cartão, a dica das parcelas')
    edu.select_option('[data-campo="conta"]', 'Inter Eduardo'); edu.wait_for_timeout(200)
    ok(edu.query_selector('[data-campo="parcelas"]') is None, 'formulário: numa conta, sem parcelas')
    edu.screenshot(path=f'{SAIDA}/05-novo.png', full_page=True)
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    cad, pl = next((l for l in linhas('planejados') if l['nome'] == 'Cadeira'), None), next((l for l in linhas('planos') if l['nome'] == 'Cadeira'), None)
    ok(cad is not None and cad['valor estimado'] == 850 and cad['parcelas'] == 1 and cad['de quem'] == 'Casal' and cad['criado por'] == 'Eduardo' and pl['situação'] == 'simulação' and cad['plano'] == pl['código'],
       f'planilha: a cadeira, num plano em simulação ({cad}, {pl})')
    ir(edu, 'planos')
    ok('Cadeira\nOrganizar · 1 gasto\nR$ 850,00\nem 15/12/2026' in grupo(edu, 'Simulações'), f'lista: a cadeira nas simulações ({linha_do_plano(edu, "Cadeira")!r})')

    # Editar o sofá: 10 parcelas.
    ir(edu, 'gasto/PSOFA2345/PSOFA2345')
    edu.fill('[data-campo="parcelas"]', '10'); edu.wait_for_timeout(150)
    ok('R$ 450,00 cada' in T(edu, '[data-dica="parcelas"]'), 'editar: a dica acompanha as parcelas')
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    ok(plano_na_planilha('PSOFA2345')['parcelas'] == 10 and plano_na_planilha('PSOFA2345')['ligado'] == 'sim', 'planilha: o sofá em 10 parcelas, ainda valendo')

    # Confirmar a geladeira, na conta, antes da data: vale hoje.
    ir(edu, 'inicio')
    edu.click('.falta [data-acao="confirmar"][data-codigo="~p~PGELADEIR~1"]'); edu.wait_for_timeout(400)
    folha = T(edu, '.folha')
    ok('Confirmar que pagou' in folha and 'Hoje, 04/12/2026' in folha and 'planejado para 06/12' in folha, 'confirmar a geladeira: data de hoje, com a planejada embaixo')
    edu.screenshot(path=f'{SAIDA}/06-confirmar-geladeira.png')
    edu.fill('.folha [data-folha="valor"]', '2.890,00')
    edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    gel = [l for l in linhas('lançamentos') if l['nome'] == 'Geladeira']
    ok(len(gel) == 1 and gel[0]['valor'] == 2890 and str(gel[0]['data'])[:10] == '2026-12-04' and gel[0]['situação'] == 'efetivado' and gel[0]['parte Eduardo'] == 1445,
       f'planilha: o lançamento da geladeira ({gel})')
    ok(plano_na_planilha('PGELADEIR')['lançamento'] == (gel[0]['código'] if gel else '?') and gel[0]['plano'] == 'PGELADEIR', 'planilha: o gasto guarda o código do lançamento, e o lançamento, o do gasto')
    falta = T(edu, '[aria-label="Falta pagar e receber"]')
    ok('Geladeira' not in falta, 'falta pagar: a geladeira saiu')

    # Confirmar o sofá pela parcela em Lançamentos: 5 parcelas de verdade.
    ir(edu, 'lancamentos')
    edu.click('[data-acao="abrir-item"][data-codigo="~p~PSOFA2345~1"]'); edu.wait_for_timeout(400)
    folha = T(edu, '.folha')
    ok('Esta é a parcela 1/10, de R$ 450,00.' in folha and 'Confirmar a compra' in folha, 'parcela planejada abre a folha do gasto')
    edu.screenshot(path=f'{SAIDA}/07-folha-gasto.png')
    edu.click('.folha [data-acao="confirmar"]'); edu.wait_for_timeout(400)
    edu.fill('.folha [data-folha="valor"]', '4.200,00')
    edu.fill('.folha [data-folha="parcelas"]', '5'); edu.wait_for_timeout(150)
    ok('R$ 840,00 cada, a primeira na fatura de jan/2027' in T(edu, '.folha [data-folha="dica"]'), 'confirmar a compra: a dica das parcelas')
    edu.screenshot(path=f'{SAIDA}/08-confirmar-sofa.png')
    edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    sofa = sorted([l for l in linhas('lançamentos') if l['nome'] == 'Sofá'], key=lambda l: l['parcela'])
    ok(len(sofa) == 5 and all(l['valor'] == 840 for l in sofa) and [str(l['fatura'])[:7] for l in sofa] == ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05']
       and len({l['compra'] for l in sofa}) == 1, f'planilha: as cinco parcelas do sofá ({[(l["parcela"], l["fatura"], l["valor"]) for l in sofa]})')
    ok(plano_na_planilha('PSOFA2345')['lançamento'] == (sofa[0]['compra'] if sofa else '?'), 'planilha: o gasto guarda o código da compra')

    # A lista com o que já terminou.
    ir(edu, 'planos')
    feitos = grupo(edu, 'Terminados')
    ok('Sofá\nOrganizar · 1 gasto\nR$ 4.500,00\nsaiu R$ 4.200,00' in feitos and 'Geladeira\nOrganizar · 1 gasto\nR$ 3.000,00\nsaiu R$ 2.890,00' in feitos, f'lista: os terminados, com o previsto e o que saiu ({feitos!r})')
    edu.screenshot(path=f'{SAIDA}/09-planos-depois.png', full_page=True)
    edu.click('.pl:has-text("Geladeira")'); edu.wait_for_timeout(400)
    ok('Já saiu\nR$ 2.890,00\nde R$ 3.000,00 previstos' in T(edu, '.resumo') and 'Já aconteceu\nGeladeira\nprevisto R$ 3.000,00, saiu R$ 110,00 a menos\nR$ 2.890,00' in T(edu, '.tela'), f'por dentro, o previsto e o que saiu ({T(edu, ".tela")!r})')
    edu.click('[data-acao="gasto-feito"]'); edu.wait_for_timeout(300)
    ok('Lançado em 04/12/2026 por R$ 2.890,00. O previsto era R$ 3.000,00.' in T(edu, '.folha'), f'folha do lançado: o lançado e o previsto ({T(edu, ".folha")!r})')
    edu.click('.folha [data-acao="ver"]'); edu.wait_for_timeout(400)
    ok('Geladeira' in T(edu, '.folha') and edu.query_selector('.folha [data-acao="apagar-linha"]') is not None, 'Ver o lançamento abre o lançamento')

    # Apagar o lançamento da geladeira: o gasto volta a esperar confirmação.
    edu.click('.folha [data-acao="apagar-linha"]'); edu.wait_for_timeout(300)
    edu.click('.folha [data-acao="sim"]'); esperar_salvar(edu)
    ir(edu, 'inicio')
    ok(falta_de(edu, 'Geladeira').startswith('dia 6 Geladeira'), 'lançamento apagado: a geladeira volta para falta pagar')

    # Linha com problema na planilha: vai para a lista de problemas e abre no formulário.
    r = pedir({'acao': 'gravar', 'ops': [plano('PRUIM0001', 'Bicicleta', 'Lazer', 1200, '2027-02-10', 'Itaú', 1, 'Eduardo', 'não')]})
    atualizar(edu); ir(edu, 'problemas')
    prob = T(edu, '.tela')
    ok('Bicicleta' in prob and 'aba planejados' in prob and 'conta ou cartão "Itaú" que não existe' in prob, 'problemas: o planejado com conta que não existe')
    edu.click('.item:has-text("Bicicleta")'); edu.wait_for_timeout(400)
    ok('Na planilha: conta ou cartão "Itaú" que não existe.' in T(edu, '.tela'), 'o planejado com problema abre no formulário, com o motivo')
    edu.select_option('[data-campo="conta"]', 'Inter Eduardo'); edu.wait_for_timeout(200)
    edu.click('[data-acao="salvar"]'); esperar_salvar(edu)
    ok(plano_na_planilha('PRUIM0001')['conta ou cartão'] == 'Inter Eduardo' and not plano_na_planilha('PRUIM0001')['plano'], 'corrigido pelo app, e continua sozinho')
    ir(edu, 'problemas')
    ok('Bicicleta' not in T(edu, '.tela'), 'problemas: a bicicleta saiu da lista')
    c.close()

    # A Geovana vê o que o Eduardo planejou; na visão Eu, só o que é das contas dela.
    c, geo = celular(nav, 'Geovana')
    ok(falta_de(geo, 'Geladeira').startswith('dia 6 Geladeira'), 'Geovana, visão Casal: a geladeira em falta pagar')
    geo.click('[data-acao="visao"][data-valor="eu"]'); geo.wait_for_timeout(400)
    ok('Geladeira' not in T(geo, '[aria-label="Falta pagar e receber"]'), 'Geovana, visão Eu: a geladeira é da conta do Eduardo')
    geo.click('[data-acao="visao"][data-valor="casal"]'); geo.wait_for_timeout(300)
    ir(geo, 'planos')
    ok('Presente da mãe' in T(geo, '.tela') and 'Cadeira' in T(geo, '.tela'), 'Geovana: a mesma lista')
    c.close()

    # Escuro, 360: as telas de um gasto só.
    c, p = celular(nav, 'Eduardo', 360, True)
    ir(p, 'planos'); p.wait_for_timeout(300); p.screenshot(path=f'{SAIDA}/10-planos-escuro-360.png', full_page=True)
    ir(p, 'gasto/PSOFA2345/PSOFA2345'); p.wait_for_timeout(300)
    ok('já virou lançamento, e mudar aqui não mexe no que foi lançado' in T(p, '.tela'), 'formulário do que já virou lançamento: com o aviso')
    p.screenshot(path=f'{SAIDA}/11-form-lancado-escuro-360.png', full_page=True)
    ir(p, 'gasto/PVIAGEM23/PVIAGEM23')
    p.fill('[data-campo="valor"]', '12.000,00')
    por_data(p, '2027-03-10')
    p.select_option('[data-campo="conta"]', 'Nubank Eduardo'); p.wait_for_timeout(200)
    p.fill('[data-campo="parcelas"]', '10'); p.wait_for_timeout(150)
    caixa = p.query_selector('[data-campo="parcelas"]').bounding_box()
    ok(caixa['width'] >= 56 and caixa['x'] + caixa['width'] <= 360, f'360: a caixa das parcelas aparece inteira ({caixa})')
    p.screenshot(path=f'{SAIDA}/11-form-cartao-escuro-360.png', full_page=True)
    ir(p, 'inicio'); p.click('.falta [data-acao="confirmar"][data-codigo="~p~PGELADEIR~1"]'); p.wait_for_timeout(400)
    p.screenshot(path=f'{SAIDA}/12-confirmar-escuro-360.png')
    fechar_folha(p)
    c.close()

    # Script da parte 1, sem a aba de planejados: a tela avisa e não deixa mexer.
    teste('script-antigo', {'ligado': True, 'sem': ['planejados', 'planos']})
    c, p = celular(nav, 'Eduardo')
    ir(p, 'planejados')
    t = T(p, '.tela')
    ok('versão nova do script' in t and p.query_selector('[data-rota="plano-novo"]') is None and p.query_selector('.pl') is None and 'Nenhum plano ainda.' in t,
       'script da parte 1: o endereço antigo abre os planos, que avisam e não deixam criar')
    p.screenshot(path=f'{SAIDA}/13-script-antigo.png', full_page=True)
    ir(p, 'inicio')
    ok(p.query_selector('[aria-label="Entrou e saiu"]') is not None, 'script da parte 1: o Início abre normalmente')
    c.close()
    teste('script-antigo', {'ligado': False})

    # Cópia da parte 1 guardada no celular, sem a aba de planejados: o app abre e completa.
    c, p = celular(nav, 'Eduardo')
    p.evaluate("""() => new Promise((ok, falha) => {
      const r = indexedDB.open('financas-casal', 1);
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction('estado', 'readwrite'), s = tx.objectStore('estado');
        const g = s.get('estado');
        g.onsuccess = () => { const e = g.result; delete e.servidor.planejados; e.abasDoScript = (e.abasDoScript || []).filter(a => a !== 'planejados'); s.put(e, 'estado'); };
        tx.oncomplete = () => { db.close(); ok(); };
        tx.onerror = () => falha(tx.error);
      };
    })""")
    p.reload(); p.wait_for_selector('.divida'); p.wait_for_timeout(1800)
    ok('Geladeira' in T(p, '[aria-label="Falta pagar e receber"]'), 'cópia da parte 1 no celular: depois de atualizar, os planejados aparecem')
    c.close()
    nav.close()

print('\n'.join(resultados))
print(f'{sum(r.startswith("ok") for r in resultados)} de {len(resultados)} conferências ok')
print('\n'.join(erros) or 'sem erros na página')
