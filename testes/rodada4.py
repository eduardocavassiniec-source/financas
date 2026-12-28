# Conferência da quarta rodada (06/12): barra de gastos contra as receitas,
# recorrência que entra sozinha mantida nas mudanças, ajuste de fatura e de saldo,
# virada do mês com o app aberto, falta pagar na visão Eu e telas estreitas.
# Precisa do servidor local: node testes/servidor-local.js
import sys, os, re, json, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/rodada4'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
resultados, erros = [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def gravar(ops):
    corpo = {'chave': CHAVE, 'quem': 'Eduardo', 'acao': 'gravar', 'ops': ops}
    req = urllib.request.Request('http://localhost:8787/exec', data=json.dumps(corpo).encode(), method='POST', headers={'Content-Type': 'text/plain;charset=utf-8'})
    return json.loads(urllib.request.urlopen(req).read())

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def centavos(t):
    m = re.search(r'R\$\s*(-?[\d.]+,\d{2})', t)
    return int(m.group(1).replace('.', '').replace(',', '')) if m else None

def celular(nav, pessoa='Eduardo', largura=390, hora='2026-12-04T12:00:00Z'):
    ctx = nav.new_context(viewport={'width': largura, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                          locale='pt-BR', timezone_id='America/Sao_Paulo')
    ctx.clock.set_fixed_time(hora)
    p = ctx.new_page()
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.on('console', lambda m: erros.append(f'{pessoa} console: {m.text}') if m.type == 'error' else None)
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    p.wait_for_timeout(700)
    if p.query_selector('.boas-vindas'):
        p.click('[data-acao="comecar"]'); p.wait_for_timeout(400)
    return ctx, p

def linha_da_planilha(aba, filtro):
    linhas = teste('planilha')['abas'][aba]
    cab = linhas[0]
    for r in linhas[1:]:
        d = dict(zip(cab, r))
        if filtro(d): return d
    return None

def caixa(p, sel):
    return p.eval_on_selector(sel, 'e => { const r = e.getBoundingClientRect(); return {x: r.left, y: r.top, d: r.right, b: r.bottom, w: r.width, h: r.height}; }')

# O pedaço da tela que o texto ocupa, sem a sobra da linha.
def texto_de(p, sel):
    return p.eval_on_selector(sel, 'e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return {x: r.left, y: r.top, d: r.right, b: r.bottom, w: r.width, h: r.height}; }')

# O que já saiu, o previsto e o que entra, como a barra do mês diz para quem ouve a tela.
def entrou_e_saiu(p):
    return [centavos(t) for t in re.findall(r'R\$ ?[\d.]+,\d\d', p.get_attribute('[aria-label="Entrou e saiu"] .barra-mes', 'aria-label'))]

teste('semear')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome')

    # Barra de gastos contra as receitas: efetivado, previsto e livre somam as receitas.
    c, edu = celular(nav)
    saiu, previsto, receitas = entrou_e_saiu(edu)
    sobra = centavos(edu.inner_text('.entrou-saiu p:last-child'))
    ok(edu.query_selector('.barra-mes .ef') and edu.query_selector('.barra-mes .pr'), 'barra do mês: efetivado e previsto na barra')
    ok('Sobra, por enquanto' in edu.inner_text('.entrou-saiu') and saiu + previsto + sobra == receitas and receitas == centavos(edu.inner_text('.entrou-saiu p:first-child')),
       f'barra do mês: efetivado, previsto e o que sobra somam o que entra ({saiu} + {previsto} + {sobra} = {receitas})')
    gastos = saiu + previsto
    ok(gastos == centavos(edu.inner_text('[aria-label="Gastos por categoria"] .titulo-lado')), 'barra do mês: o mesmo total de Gastos do mês')
    pct_txt = edu.inner_text('.pct-receitas')
    ok(pct_txt == f'{gastos * 100 // receitas}% já tem destino' and '-texto' not in edu.get_attribute('.pct-receitas', 'class'),
       f'gastos: mostra a porcentagem do que entra ({pct_txt})')
    fundo_pr = edu.eval_on_selector('.cat-bloco .barra-dupla .pr', 'e => getComputedStyle(e).backgroundImage')
    ok(fundo_pr == 'none', 'categorias: o previsto é verde claro, sem listra')
    edu.screenshot(path=f'{SAIDA}/01-inicio.png')

    # Falta pagar na visão Eu: o valor que sai da conta, com a parte embaixo.
    edu.click('.mes-visao [data-acao="visao"][data-valor="eu"]'); edu.wait_for_timeout(400)
    internet = edu.inner_text('.falta:has-text("Internet")')
    ok('R$ 120,00' in internet and 'sua parte R$ 60,00' in internet, 'falta pagar, visão Eu: R$ 120,00 com "sua parte R$ 60,00"')
    ok('venceu 01/12' in internet and 'atrasado' in edu.get_attribute('.falta:has-text("Internet") .dia', 'class'), 'falta pagar: a conta atrasada diz quando venceu, com o dia em destaque')
    texto, botao = caixa(edu, '.falta:has-text("Internet") .texto'), caixa(edu, '.falta:has-text("Internet") > button:last-child')
    ok(texto['d'] <= botao['x'], 'falta pagar: o texto não encosta no botão')
    edu.screenshot(path=f'{SAIDA}/02-falta-eu.png')
    edu.click('.mes-visao [data-acao="visao"][data-valor="casal"]'); edu.wait_for_timeout(300)

    # Ajustar saldo mostra antes o que está atrasado na conta.
    edu.evaluate('location.hash = "#/contas"'); edu.wait_for_timeout(500)
    edu.click('[data-acao="ajustar-saldo"]'); edu.wait_for_selector('[data-folha="conta"]')
    edu.select_option('[data-folha="conta"]', 'Inter Eduardo'); edu.wait_for_timeout(200)
    ok('Internet' in edu.inner_text('[data-folha="atrasados"]'), 'ajustar saldo: avisa da Internet sem confirmação')
    edu.screenshot(path=f'{SAIDA}/03-ajustar-saldo.png')
    edu.click('[data-folha="atrasados"] [data-acao="confirmar-atrasado"]'); edu.wait_for_timeout(400)
    ok('Confirmar que pagou' in edu.inner_text('.folha'), 'ajustar saldo: o Confirmar abre a confirmação da Internet')
    edu.evaluate('document.querySelector(".fundo-folha").click()'); edu.wait_for_timeout(400)
    c.close()

    # Ajustar ao banco na fatura aberta: a recorrência que ainda vai cair fica fora.
    r = gravar([{'aba': 'recorrencias', 'tipo': 'inserir', 'chave': 'RSTREAMTS', 'grupo': 'r4a', 'dados': {
        'codigo': 'RSTREAMTS', 'nome': 'Streaming Teste', 'tipo': 'despesa', 'categoria': 'Assinaturas', 'conta': 'Nubank Eduardo',
        'deQuem': 'Casal', 'pctE': 50, 'frequencia': 'mensal', 'inicio': '2026-12-20', 'fim': '', 'valor': 39.9, 'valorE': 'fixo',
        'anterior': '', 'lancadaAte': '', 'automatica': '', 'obs': ''}}])
    ok(r.get('ok'), 'recorrência de teste no cartão gravada')
    c, edu = celular(nav)
    edu.evaluate('location.hash = "#/contas"'); edu.wait_for_timeout(500)
    sec = 'section[aria-label="Nubank Eduardo"]'
    edu.click(f'{sec} [data-acao="fatura-mes"][aria-label="Próxima fatura"]'); edu.wait_for_timeout(300)
    edu.click(f'{sec} [data-acao="ajustar-fatura"]'); edu.wait_for_selector('[data-folha="valor"]'); edu.wait_for_timeout(300)
    folha = edu.inner_text('.folha')
    ok('Fica fora da comparação' in folha and 'Streaming Teste em 20/12' in folha, 'ajustar fatura: avisa que o Streaming de 20/12 fica fora')
    edu.screenshot(path=f'{SAIDA}/04-ajustar-fatura.png')
    ate_hoje = centavos(folha.split('no app,')[1])
    edu.fill('[data-folha="valor"]', f'{ate_hoje // 100},{ate_hoje % 100:02d}')
    edu.click('.folha [data-acao="sim"]'); edu.wait_for_timeout(400)
    ok('já bate com o banco' in edu.inner_text('body'), 'ajustar fatura: digitar o total até hoje não cria ajuste')
    c.close()

    # Recorrência que entra sozinha: mudar daqui em diante mantém a marca.
    rec = teste('planilha')['abas']['recorrências']
    linha_vr, cod_vr = next((i + 1, rr[0]) for i, rr in enumerate(rec) if rr[1] == 'VR' and rr[4] == 'VR Eduardo')
    teste('editar', {'aba': 'recorrências', 'linha': linha_vr, 'coluna': 'entra sozinha', 'valor': 'sim'})
    c, edu = celular(nav)
    edu.evaluate('location.hash = "#/lancamentos"'); edu.wait_for_timeout(400)
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(400)
    item = '.item:has-text("VR Eduardo"):has-text("entra sozinha")'
    ok(edu.query_selector(item) is not None, 'janeiro: o VR do Eduardo aparece como "entra sozinha"')
    edu.click(item); edu.wait_for_selector('.folha [data-acao="mudar-adiante"]')
    edu.click('.folha [data-acao="mudar-adiante"]'); edu.wait_for_selector('[data-campo="valor"]'); edu.wait_for_timeout(300)
    edu.fill('[data-campo="valor"]', '95000'); edu.wait_for_timeout(200)
    edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(2500)
    nova = linha_da_planilha('recorrências', lambda d: d['anterior'] == cod_vr)
    ok(nova is not None and nova['entra sozinha'] == 'sim' and nova['valor'] == 950, f'mudar daqui em diante: a regra nova entra sozinha, com R$ 950 ({nova and nova["entra sozinha"]})')
    edu.evaluate('location.hash = "#/lancamentos"'); edu.wait_for_timeout(500)
    ok(edu.query_selector('.item:has-text("VR Eduardo"):has-text("entra sozinha")') is not None, 'janeiro: continua "entra sozinha" depois da mudança')

    # Mudar só este mês numa recorrência que entra sozinha: continua sem pedir confirmação.
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(400)
    edu.click('.item:has-text("VR Eduardo"):has-text("entra sozinha")'); edu.wait_for_selector('.folha [data-acao="mudar-mes"]')
    edu.click('.folha [data-acao="mudar-mes"]'); edu.wait_for_selector('[data-campo="valor"]'); edu.wait_for_timeout(300)
    edu.fill('[data-campo="valor"]', '92000'); edu.wait_for_timeout(200)
    edu.click('[data-acao="salvar"]'); edu.wait_for_timeout(2500)
    fev = linha_da_planilha('lançamentos', lambda d: str(d['data']).startswith('2027-02-02') and d['conta ou cartão'] == 'VR Eduardo')
    ok(fev is not None and fev['situação'] == 'efetivado' and fev['valor'] == 920, f'mudar só este mês: o VR de fevereiro fica efetivado ({fev and fev["situação"]})')
    edu.evaluate('location.hash = "#/inicio"'); edu.wait_for_timeout(500)
    linha = edu.query_selector('.falta:has-text("R$ 920,00")')
    ok(linha is not None and 'entra sozinha' in linha.inner_text() and linha.query_selector('.pilula') is None, 'fevereiro: o VR do Eduardo aparece nas entradas, "entra sozinha" e sem botão')
    c.close()

    # Perto das receitas (95%): porcentagem e "livre" em amarelo, e aviso no topo.
    c, edu = celular(nav)
    saiu, previsto, receitas = entrou_e_saiu(edu); gastos = saiu + previsto
    falta95 = receitas * 95 // 100 - gastos
    c.close()
    gravar([{'aba': 'lancamentos', 'tipo': 'inserir', 'chave': 'LPERTOTS', 'grupo': 'r4p', 'dados': {
        'codigo': 'LPERTOTS', 'data': '2026-12-21', 'tipo': 'despesa', 'nome': 'Perto Teste', 'categoria': 'Moradia', 'valor': falta95 / 100,
        'conta': 'Inter Eduardo', 'destino': '', 'fatura': '', 'deQuem': 'Eduardo', 'parteE': falta95 / 100, 'parteG': 0, 'situacao': 'previsto'}}])
    c, edu = celular(nav)
    ok(edu.inner_text('.pct-receitas') == '95% já tem destino' and 'perto-texto' in edu.get_attribute('.pct-receitas', 'class'), 'perto: "95% já tem destino" em amarelo')
    ok('Os gastos já chegam a 95% do que entra' in edu.inner_text('[aria-label="Avisos"]'), 'perto: aviso "Os gastos já chegam a 95% do que entra"')
    ok(edu.query_selector('.entrou-saiu .perto-texto') is not None, 'perto: o que sobra fica amarelo')
    edu.screenshot(path=f'{SAIDA}/05a-perto.png')
    c.close()
    gravar([{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': 'LPERTOTS', 'grupo': 'r4q', 'dados': {'codigo': 'LPERTOTS'}}])

    # Gastos passando das receitas: barra vermelha no fim, "a mais" e aviso só no mês atual.
    r = gravar([{'aba': 'lancamentos', 'tipo': 'inserir', 'chave': 'LGRANDETS', 'grupo': 'r4b', 'dados': {
        'codigo': 'LGRANDETS', 'data': '2026-12-20', 'tipo': 'despesa', 'nome': 'Reforma Teste', 'categoria': 'Moradia', 'valor': 20000,
        'conta': 'Inter Eduardo', 'destino': '', 'fatura': '', 'deQuem': 'Casal', 'parteE': 10000, 'parteG': 10000, 'situacao': 'previsto'}}])
    c, edu = celular(nav)
    saiu, previsto, receitas = entrou_e_saiu(edu); gastos = saiu + previsto
    ok('passa-texto' in edu.get_attribute('.pct-receitas', 'class') and int(edu.inner_text('.pct-receitas').split('%')[0]) > 100, 'passou: a porcentagem fica vermelha, acima de 100%')
    ok(edu.query_selector('.barra-mes .passa') is not None and 'Passou do que entrou' in edu.inner_text('.entrou-saiu .passa-texto'), 'barra do mês: o que passa das receitas fica vermelho, com "Passou do que entrou"')
    ok(centavos(edu.inner_text('.entrou-saiu .passa-texto')) == gastos - receitas, 'barra do mês: o que passou é gastos menos receitas')
    avisos = edu.inner_text('[aria-label="Avisos"]')
    ok('Os gastos do mês passam do que entra em R$' in avisos, 'aviso: "Os gastos do mês passam do que entra" no mês atual')
    edu.screenshot(path=f'{SAIDA}/05-passou.png')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(400)
    ok(edu.query_selector('[aria-label="Avisos"]') is None, 'avisos: em outro mês não aparecem os avisos de hoje')
    c.close()
    gravar([{'aba': 'lancamentos', 'tipo': 'apagar', 'chave': 'LGRANDETS', 'grupo': 'r4c', 'dados': {'codigo': 'LGRANDETS'}}])

    # Virada do mês com o app aberto.
    c, edu = celular(nav, hora='2027-01-01T02:50:00Z')
    ok('Dezembro' in edu.inner_text('.mes-nav'), 'virada: às 23h50 de 31/12 o Início mostra dezembro')
    c.clock.set_fixed_time('2027-01-01T03:10:00Z')
    edu.evaluate('document.dispatchEvent(new Event("visibilitychange"))'); edu.wait_for_timeout(500)
    ok('Janeiro' in edu.inner_text('.mes-nav') and '2027' in edu.inner_text('.mes-nav'), 'virada: depois da meia-noite, ao voltar ao app, mostra janeiro')
    c.close()
    c, edu = celular(nav, hora='2027-01-01T02:50:00Z')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.click('[data-acao="mes"][data-delta="1"]'); edu.wait_for_timeout(300)
    c.clock.set_fixed_time('2027-01-01T03:10:00Z')
    edu.evaluate('document.dispatchEvent(new Event("visibilitychange"))'); edu.wait_for_timeout(500)
    ok('Fevereiro' in edu.inner_text('.mes-nav') and '2027' in edu.inner_text('.mes-nav'), 'virada: quem estava olhando outro mês continua nele')
    c.close()

    # Telas estreitas (360) e números grandes.
    gravar([{'aba': 'contas', 'tipo': 'inserir', 'chave': 'Conta Grande Teste', 'grupo': 'r4d', 'dados': {
        'nome': 'Conta Grande Teste', 'tipo': 'conta corrente', 'dono': 'Eduardo', 'saldoInicial': 123456.78, 'dataSaldo': '2026-12-01', 'ativa': 'sim'}}])
    for largura in (360, 390):
        c, edu = celular(nav, largura=largura)
        n = texto_de(edu, '.resumo .numero')
        ok('longo' in edu.get_attribute('.resumo .numero', 'class') and n['h'] <= 60 and n['d'] <= largura - 16, f'{largura}: o número grande cabe numa linha, dentro da margem')
        alturas = edu.eval_on_selector_all('.vr-uso .lbl', 'es => es.map(e => e.getBoundingClientRect().height)')
        ok(alturas and max(alturas) <= 20, f'{largura}: as linhas do VR cabem numa linha só')
        edu.screenshot(path=f'{SAIDA}/06-saldo-{largura}.png')
        edu.evaluate('location.hash = "#/contas"'); edu.wait_for_timeout(500)
        ok(caixa(edu, '.topo h1')['h'] <= 40, f'{largura}: "Contas" numa linha só')
        ns = edu.eval_on_selector_all('[aria-label="Contas"] .conta', 'es => es.map(e => { const r = document.createRange(); r.selectNodeContents(e.querySelector(".nome")); return [r.getBoundingClientRect().right, e.querySelector(".hoje").getBoundingClientRect().left, e.querySelector(".hoje").getBoundingClientRect().right]; })')
        ok(len(ns) == 4 and all(a <= b for a, b, _ in ns), f'{largura}: em Contas, nenhum nome encosta no número')
        ok(len(set(round(d) for _, _, d in ns)) == 1, f'{largura}: em Contas, os números ficam alinhados')
        edu.screenshot(path=f'{SAIDA}/07-contas-{largura}.png')
        c.close()
    gravar([{'aba': 'contas', 'tipo': 'apagar', 'chave': 'Conta Grande Teste', 'grupo': 'r4e', 'dados': {'nome': 'Conta Grande Teste'}}])
    c, edu = celular(nav, largura=390)
    ok('longo' not in edu.get_attribute('.resumo .numero', 'class') and texto_de(edu, '.resumo .numero')['d'] <= 390 - 16, '390, números comuns: o número fica no tamanho cheio')
    c.close()
    nav.close()

for r in resultados: print(r)
for e in erros: print('erro:', e)
print(f'{sum(1 for r in resultados if r.startswith("ok"))} de {len(resultados)} conferências ok')
