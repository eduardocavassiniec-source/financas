# Conferência pelas telas, com dois celulares (Eduardo no Android, Geovana no iPhone)
# contra o script simulado. Precisa do servidor local: node testes/servidor-local.js
import sys, os, json, re, urllib.request
from playwright.sync_api import sync_playwright

BASE = 'http://localhost:8787/index.html?script=http://localhost:8787/exec'
SAIDA = sys.argv[1] if len(sys.argv) > 1 else '/tmp/conferencia'
os.makedirs(SAIDA, exist_ok=True)
CHAVE = 'chave de teste local'
erros, resultados, boas_vindas = [], [], []

def teste(api, corpo=None):
    req = urllib.request.Request('http://localhost:8787/__teste/' + api, data=json.dumps(corpo or {}).encode(), method='POST')
    return json.loads(urllib.request.urlopen(req).read())

def planilha():
    return teste('planilha')['abas']

def linhas(aba):
    a = planilha()[aba]
    cab = a[0]
    return [dict(zip(cab, r + [''] * (len(cab) - len(r)))) for r in a[1:] if any(v not in ('', None) for v in r)]

def ok(cond, texto):
    resultados.append(('ok  ' if cond else 'FALHOU ') + texto)

def celular(nav, pessoa, largura, altura):
    ctx = nav.new_context(viewport={'width': largura, 'height': altura}, device_scale_factor=2, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo')
    # O app usa o relógio do celular: fica preso no mesmo dia do servidor local.
    ctx.clock.set_fixed_time(os.environ.get('HORA_FIXA', '2026-12-04T12:00:00Z'))
    p = ctx.new_page()
    p.on('console', lambda m: erros.append(f'{pessoa} console {m.type}: {m.text}') if m.type in ('error',) else None)
    p.on('pageerror', lambda e: erros.append(f'{pessoa} erro: {e}'))
    p.goto(BASE)
    p.wait_for_selector('.entrada-tela')
    p.click(f'[data-acao="pessoa"][data-valor="{pessoa}"]')
    p.fill('[data-campo="chave"]', CHAVE)
    p.click('[data-acao="entrar"]')
    p.wait_for_selector('.divida')
    if pessoa == 'Geovana':
        # Primeira abertura dela: a tela de boas-vindas aparece e é fechada no Começar.
        p.wait_for_selector('.boas-vindas', timeout=8000)
        boas_vindas.append(p.inner_text('.boas-vindas'))
        p.click('[data-acao="comecar"]')
        p.wait_for_timeout(300)
    return ctx, p

def esperar_salvar(p):
    p.wait_for_function('() => !document.querySelector(".situacao.atencao") && !/Atualizando/.test(document.querySelector(".situacao")?.textContent || "x")', timeout=15000)
    p.wait_for_timeout(500)  # o app ignora toques por 350 ms depois de salvar

def atualizar(p):
    p.evaluate('import("./js/dados.js").then(d => d.sincronizar())')
    p.wait_for_timeout(900)

def ir(p, rota):
    p.evaluate(f'location.hash = "#/{rota}"')
    p.wait_for_timeout(300)

def divida_texto(p):
    ir(p, 'inicio')
    return p.inner_text('.divida .valor')

def foto(p, nome, cheia=False):
    p.wait_for_timeout(200)
    p.screenshot(path=f'{SAIDA}/{nome}.png', full_page=cheia)

def lancar(p, valor_digitos, nome, categoria=None, conta=None, data=None, parcelas=1, dequem=None):
    p.click('.barra .mais')
    p.wait_for_selector('[data-campo="valor"]')
    p.keyboard.type(valor_digitos)
    p.fill('[data-campo="nome"]', nome)
    p.dispatch_event('[data-campo="nome"]', 'change')
    if conta: p.select_option('[data-campo="conta"]', conta)
    if categoria: p.click(f'.cat-op[data-nome="{categoria}"]')
    if data:
        p.fill('[data-campo="data"]', data)
        p.dispatch_event('[data-campo="data"]', 'change')
    for _ in range(parcelas - 1):
        p.click('[data-acao="parcelas"][data-delta="1"]')
    if dequem: p.click(f'[data-acao="dequem"][data-valor="{dequem}"]')
    p.click('[data-acao="salvar"]')
    p.wait_for_selector('.barra')

def abrir_item(p, nome, mes=None):
    ir(p, 'lancamentos')
    if mes:
        p.evaluate(f'import("./js/app.js")')
    p.click(f'.item:has(.nome:text-is("{nome}"))')
    p.wait_for_selector('.folha')

with sync_playwright() as pw:
    nav = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    cE, edu = celular(nav, 'Eduardo', 412, 915)
    cG, geo = celular(nav, 'Geovana', 390, 844)
    ok(divida_texto(edu) == 'R$ 1.867,50', 'dívida de partida e lançamentos semeados, com a parcelada inteira: R$ 1.867,50 nos dois celulares')
    ok(divida_texto(geo) == 'R$ 1.867,50' and 'Você deve ao Eduardo' in geo.inner_text('.divida'), 'na Geovana aparece "Você deve ao Eduardo"')

    # Caso 1: parcelada lançada com atraso, no C6 da Geovana, comprada em 03/12.
    lancar(geo, '120000', 'Loja de Móveis', categoria='Compras', conta='C6 Geovana', data='2026-12-03', parcelas=6)
    esperar_salvar(geo)
    ps = [l for l in linhas('lançamentos') if l['nome'] == 'Loja de Móveis']
    faturas = sorted(l['fatura'][:7] for l in ps)
    ok(len(ps) == 6 and faturas[0] == '2026-12' and faturas[-1] == '2027-05', f'caso 1: 6 parcelas de dez/2026 a mai/2027 ({faturas[0]} a {faturas[-1]})')
    ok(all(abs(l['valor'] - 200) < 0.001 and abs(l['parte Eduardo'] - 100) < 0.001 for l in ps), 'caso 1: R$ 200 por parcela, R$ 100 de cada um')
    atualizar(edu)
    ok(divida_texto(edu) == 'R$ 1.267,50', 'caso 1: a compra inteira entra na dívida, e não só a parcela de 03/12 (1.867,50 menos 600)')

    # Caso 2: compra no dia do fechamento do C6 (05/12) vai para a fatura de jan/2027.
    lancar(geo, '5000', 'Padaria', categoria='Alimentação', conta='C6 Geovana', data='2026-12-05')
    esperar_salvar(geo)
    pad = [l for l in linhas('lançamentos') if l['nome'] == 'Padaria'][0]
    ok(pad['fatura'].startswith('2027-01'), 'caso 2: compra em 05/12, dia do fechamento, na fatura de jan/2027')

    # Caso 3: estorno de R$ 10 no Uber (C6 Geovana, dos dois).
    ir(geo, 'lancamentos')
    geo.click('.item:has(.nome:text-is("Uber"))')
    geo.click('.folha [data-acao="estornar"]')
    geo.wait_for_selector('[data-campo="valor"]')
    geo.fill('[data-campo="valor"]', '1000')
    geo.dispatch_event('[data-campo="valor"]', 'input')
    foto(geo, '01-estorno')
    geo.click('[data-acao="salvar"]')
    esperar_salvar(geo)
    est = [l for l in linhas('lançamentos') if l['nome'] == 'Uber' and l['valor'] < 0]
    ok(len(est) == 1 and abs(est[0]['valor'] + 10) < 0.001 and abs(est[0]['parte Eduardo'] + 5) < 0.001, 'caso 3: estorno gravado como despesa de -R$ 10, -R$ 5 de cada')
    atualizar(edu)
    ok(divida_texto(edu) == 'R$ 1.272,50', 'caso 3: estorno devolve R$ 5 na dívida (1.267,50 mais 5)')

    # Caso 7: correção à mão na planilha (valor do Carrefour de 400 para 450).
    carrefour = [l for l in linhas('lançamentos') if l['nome'] == 'Carrefour'][0]
    teste('editar', {'aba': 'lançamentos', 'codigo': carrefour['código'], 'coluna': 'valor', 'valor': 450})
    atualizar(edu)
    car2 = [l for l in linhas('lançamentos') if l['nome'] == 'Carrefour'][0]
    ok(abs(car2['parte Geovana'] - 225) < 0.001 and car2['alterado por'] == 'Eduardo', 'caso 7: partes refeitas pela planilha (225 e 225) e carimbo do Eduardo')
    ok(divida_texto(edu) == 'R$ 1.297,50', 'caso 7: a correção à mão entra na dívida do app (1.272,50 mais 25)')

    # Caso 8: linha com problema (parte errada à mão) fica fora e aparece no aviso.
    teste('editar', {'aba': 'lançamentos', 'codigo': carrefour['código'], 'coluna': 'parte Eduardo', 'valor': 100})
    atualizar(edu)
    ir(edu, 'inicio')
    tem_aviso = '1 linha da planilha' in edu.inner_text('#app')
    foto(edu, '02-linha-com-problema')
    ok(tem_aviso, 'caso 8: aviso de 1 linha com problema no topo')
    ok(divida_texto(edu) == 'R$ 1.072,50', 'caso 8: o Carrefour com problema sai da dívida (1.297,50 menos 225)')
    ir(edu, 'problemas')
    foto(edu, '03-problemas')
    edu.click('.item')
    edu.wait_for_selector('.folha')
    edu.click('.folha [data-acao="editar-linha"]')
    edu.wait_for_selector('[data-campo="valor"]')
    foto(edu, '04-corrigir')
    edu.click('[data-acao="salvar"]')
    esperar_salvar(edu)
    ok(divida_texto(edu) == 'R$ 1.297,50' and '1 linha da planilha' not in edu.inner_text('#app'), 'caso 8: corrigida pelo app, volta para as contas')

    # Caso 9: os dois mudando a Feira ao mesmo tempo.
    atualizar(geo)
    for p in (edu, geo):
        ir(p, 'lancamentos')
        p.click('.item:has(.nome:text-is("Feira"))')
        p.click('.folha [data-acao="editar-linha"]')
        p.wait_for_selector('[data-campo="valor"]')
    edu.fill('[data-campo="valor"]', '50000'); edu.dispatch_event('[data-campo="valor"]', 'input')
    geo.fill('[data-campo="valor"]', '48000'); geo.dispatch_event('[data-campo="valor"]', 'input')
    edu.click('[data-acao="salvar"]')
    esperar_salvar(edu)
    geo.click('[data-acao="salvar"]')
    geo.wait_for_selector('.recado:has-text("A mudança do lançamento não entrou")', timeout=10000)
    foto(geo, '05-conflito')
    feira = [l for l in linhas('lançamentos') if l['nome'] == 'Feira'][0]
    ok(abs(feira['valor'] - 500) < 0.001, 'caso 9: fica o valor do Eduardo (500), sem sobrescrever')
    ir(geo, 'lancamentos')
    ok('R$ 500,00' in geo.inner_text('.item:has(.nome:text-is("Feira"))'), 'caso 9: a Geovana vê a versão que ficou na planilha')

    # Caso 4: acerto pela tela de quem deve a quem.
    atualizar(geo)
    ir(geo, 'divida')
    geo.click('[data-acao="acertar"]')
    geo.wait_for_selector('[data-campo="valor"]')
    foto(geo, '06-acerto')
    geo.click('[data-acao="salvar"]')
    esperar_salvar(geo)
    ok(divida_texto(geo) == 'R$ 0,00', 'caso 4: o acerto zera a dívida')

    # Confirmar o previsto atrasado (Internet) e pagar a fatura do Nubank.
    atualizar(edu)
    ir(edu, 'inicio')
    edu.click('.falta:has-text("Internet") .meio'); edu.click('.folha [data-acao="confirmar"]')
    edu.wait_for_selector('.folha [data-folha="valor"]')
    edu.fill('.folha [data-folha="valor"]', '119,90')
    edu.click('.folha [data-acao="sim"]')
    esperar_salvar(edu)
    net = [l for l in linhas('lançamentos') if l['nome'] == 'Internet']
    ok(len(net) == 1 and abs(net[0]['valor'] - 119.9) < 0.001 and net[0]['situação'] == 'efetivado', 'confirmar previsto: Internet vira linha efetivada com o valor de verdade')
    ok('Internet' not in edu.inner_text('[aria-label="Falta pagar e receber"]'), 'confirmar previsto: a conta atrasada sai de falta pagar')
    ir(edu, 'contas')
    edu.click('[data-acao="pagar"][data-cartao="Nubank Eduardo"]')
    edu.wait_for_selector('.folha [data-acao="sim"]')
    edu.click('.folha [data-acao="sim"]')
    esperar_salvar(edu)
    ok('paga' in edu.inner_text('section[aria-label="Nubank Eduardo"]') or 'Fatura de janeiro' in edu.inner_text('section[aria-label="Nubank Eduardo"]'), 'pagar fatura: a fatura de dez/2026 do Nubank fica paga')

    # Caso 6: Luz só neste mês (250) e Aluguel daqui em diante (2.700 a partir de janeiro).
    ir(edu, 'lancamentos')
    edu.click('.item:has(.nome:text-is("Luz"))')
    edu.click('.folha [data-acao="mudar-mes"]')
    edu.wait_for_selector('[data-campo="valor"]')
    edu.fill('[data-campo="valor"]', '25000'); edu.dispatch_event('[data-campo="valor"]', 'input')
    edu.click('[data-acao="salvar"]')
    esperar_salvar(edu)
    luz = [l for l in linhas('lançamentos') if l['nome'] == 'Luz']
    ok(len(luz) == 1 and abs(luz[0]['valor'] - 250) < 0.001 and luz[0]['situação'] == 'previsto', 'caso 6: Luz de dezembro vira linha prevista de R$ 250')
    edu.click('[data-acao="mes"][data-delta="1"]')
    edu.wait_for_timeout(200)
    ok('R$ 210,00' in edu.inner_text('.item:has(.nome:text-is("Luz"))'), 'caso 6: Luz de janeiro continua pela média (R$ 210)')
    edu.click('.item:has(.nome:text-is("Aluguel"))')
    edu.click('.folha [data-acao="mudar-adiante"]')
    edu.wait_for_selector('[data-campo="valor"]')
    edu.fill('[data-campo="valor"]', '270000'); edu.dispatch_event('[data-campo="valor"]', 'input')
    foto(edu, '07-daqui-em-diante')
    edu.click('[data-acao="salvar"]')
    esperar_salvar(edu)
    recs = [r for r in linhas('recorrências') if r['nome'] == 'Aluguel']
    velha = [r for r in recs if r['fim']]
    nova = [r for r in recs if r['anterior']]
    ok(len(recs) == 2 and velha and nova and velha[0]['fim'][:10] == '2027-01-09' and abs(nova[0]['valor'] - 2700) < 0.001, 'caso 6: regra velha termina em 09/01 e a nova de R$ 2.700 começa em 10/01')
    edu.click('[data-acao="mes"][data-delta="-1"]')
    edu.wait_for_timeout(200)
    ok('R$ 2.500,00' in edu.inner_text('.item:has(.nome:text-is("Aluguel"))'), 'caso 6: dezembro continua R$ 2.500')

    # Caso 10: previsão individual em fevereiro, com dívida em aberto.
    lancar(edu, '30000', 'Jantar', categoria='Lazer', conta='Inter Eduardo')
    esperar_salvar(edu)
    ir(edu, 'inicio')
    edu.click('[data-acao="visao"][data-valor="eu"]')
    edu.click('[data-acao="mes"][data-delta="1"]'); edu.click('[data-acao="mes"][data-delta="1"]')
    edu.wait_for_timeout(300)
    saldo_edu = edu.inner_text('[aria-label="Saldo"]')
    foto(edu, '08-eu-fevereiro', cheia=True)
    ok('Você deve fechar fevereiro com' in saldo_edu, 'caso 10: em fevereiro, o Início mostra o saldo previsto para o fim do mês')
    ok(divida_texto(edu) != 'R$ 0,00', 'caso 10: há dívida em aberto (o jantar de hoje)')
    resultados.append('info saldo do Eduardo em fevereiro, visão Eu: ' + ' '.join(saldo_edu.split()))

    # Sem internet: lança, fica "não salvo" e vai quando volta.
    cG.set_offline(True)
    lancar(geo, '2500', 'Sorvete', categoria='Lazer', conta='Nubank Geovana', dequem='Geovana')
    geo.wait_for_timeout(1200)
    ir(geo, 'lancamentos')
    foto(geo, '09-sem-internet')
    pendente = 'não salvo' in geo.inner_text('.item:has(.nome:text-is("Sorvete"))')
    ok(pendente and not [l for l in linhas('lançamentos') if l['nome'] == 'Sorvete'], 'sem internet: aparece na hora, marcado como não salvo')
    cG.set_offline(False)
    geo.evaluate('window.dispatchEvent(new Event("online"))')
    geo.wait_for_timeout(1500)
    ok(len([l for l in linhas('lançamentos') if l['nome'] == 'Sorvete']) == 1, 'sem internet: volta a conexão e salva sozinho, uma vez só')

    # Ponto de partida: a tela abre e mostra as faturas da troca.
    ir(edu, 'ponto')
    edu.wait_for_selector('.etapas')
    foto(edu, '10-ponto')
    nav.close()

print('\n'.join(resultados))
print('\n'.join(erros) if erros else 'sem erros no console')
